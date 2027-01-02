# Block read protocol (`rblock`)

Specification for the **preenfm3 firmware**. Status: implemented by the firmware
(console version 13) and by the web console (`src/serial/blockRead.ts`).

## Goal

Let the web console read a file or the firmware in small blocks, asking for each
one, instead of receiving everything in a single stream.

`pull <path>` and `firmware dump` stream the whole content at once. In Chrome on
macOS this loses data: Chrome always enables the `PARMRK` tty flag, and macOS
then drops bytes once about 1 KB is waiting to be read. Measured on a Mac:

| Transfer | Without `PARMRK` | With `PARMRK` (Chrome) |
| --- | --- | --- |
| `firmware dump` (1.87 MB) | complete, CRC correct | bytes missing every time |
| `pull` (1.87 MB) | complete | about 23 % of the bytes missing |
| `dump 21` (2 KB), reader 50 ms late | not tested | about 1,000 bytes received, the rest lost |

Linux and Windows are not expected to lose data this way: Linux pauses the
device when its queue is full, and Windows has no `PARMRK`.

The web page cannot change this flag, and neither a larger browser buffer nor
hardware flow control helps. The firmware is not at fault, but only the protocol
can limit how much data is in flight.

## Summary of the firmware work

1. Add the command `rblock <offset> <length> <target>`.
2. Report `console version 13` in `status` (or the next free number: tell the
   web console which one).
3. Keep `pull` and `firmware dump` unchanged: older consoles use them.

## Request

One text line ending with `\n`, like every other command:

```
rblock <offset> <length> <target>
```

| Field | Meaning |
| --- | --- |
| `offset` | First byte to read, decimal, from 0. |
| `length` | Number of bytes wanted, decimal, **1 to 1024**. |
| `target` | `firmware`, `shot`, `dump <n>`, `ls <path>`, or an SD card path starting with `0:/`. Everything up to the end of the line, so a path may contain spaces. |

`firmware` means exactly the bytes that `firmware dump` sends as its body, in
the same order and with the same total size.

The other targets return the reply of a normal command, without its final `OK`:

| Target | Content |
| --- | --- |
| `dump <n>` | Preset (1 to 6) or user table (21 to 26, 31 to 34): the body of `dump <n>`, without the `D …` header line. |
| `shot` | The 153,600 bytes of `ps`, without the `SHOT …` header line. |
| `ls <path>` | The text of `ls <path>`. The path must be absolute (`0:/…`). |

The first firmwares with console version 13 do not have them and answer
`ERR args`. The console then uses the normal command.

## Reply

```
B <offset> <count> <total> <crc>\n
<count raw bytes>
OK\n
```

| Field | Meaning |
| --- | --- |
| `offset` | Same value as in the request. |
| `count` | Bytes that follow: `min(length, total - offset)`. |
| `total` | Full size of the target in bytes. |
| `crc` | CRC-32 of the `count` bytes: 8 uppercase hex digits. |

- The CRC is the one used for `FIRMWARE.CRC` and `firmware dump` (zlib:
  reflected polynomial `0xEDB88320`, init and final XOR `0xFFFFFFFF`).
- `OK\n` follows the last raw byte directly, with no newline in between.
- If `offset >= total`, which includes an empty file, this is not an error:
  reply with `count` 0, no raw bytes, and CRC `00000000`.

### Errors

A single line, and nothing else:

| Reply | When |
| --- | --- |
| `ERR args` | Missing or invalid number, `length` outside 1 to 1024, unknown target. |
| `ERR open fr=<n>` | The file cannot be opened (`n` is the FatFs result). Keep the wording `pull` already uses if it differs. |
| `ERR read fr=<n>` | Seek or read failed. |
| `ERR busy` | The command cannot run now. |

## Rules

1. **Read the block into RAM before sending the header.** The CRC comes first,
   and a read error can then still be reported as a plain `ERR` line.
2. **Nothing may be inserted in the reply.** Hold back `E …` and `N …`
   notifications between the start of `B` and the end of `OK\n`.
3. **Send nothing until the next request.** No read-ahead on the wire.
4. **Flush the reply at once**, without waiting for more data. If its size is a
   multiple of the USB packet size (64 bytes at full speed), end the transfer
   with a zero-length packet, or the host may wait for more.
5. **Stateless for the console.** Any offset, in any order, and the same block
   may be requested again. There is no open, close or cancel command: to cancel,
   the console simply stops asking.
6. **Other commands may arrive between two blocks** and must work normally.

## Performance

A 1.87 MB firmware takes about 4,200 requests, so the time per block matters.
Aim for under 2 ms, and always reply within 1 second.

Opening the file and seeking for every block would be slow, above all near the
end of a large file. Suggested approach: keep the last file open and reuse it
when the path is the same; skip the seek when the offset follows on from the
previous block. Close that file:

- when another path is requested;
- before any command that writes, renames or deletes on the SD card, or flashes
  the firmware;
- before the synth itself writes to the SD card;
- after about 2 seconds without `rblock`.

## What the web console does

- Choose the method from the browser and the `console version`. The firmware
  does not need to know which one it is connected to:

  | Browser | Firmware | Method |
  | --- | --- | --- |
  | Chromium (Chrome, Edge…) on macOS | supports `rblock` | `rblock` |
  | Chromium on macOS | older | `pull` / `firmware dump`, with a message advising to update the firmware |
  | Firefox, or Linux and Windows | any | `pull` / `firmware dump`, which are faster |

- Accept `?rblock=1` in the page address to force `rblock` on any computer, for
  testing. It still needs a firmware that supports it.
- Request **448 bytes** per block. `PARMRK` makes macOS store every `0xFF` byte
  twice, and erased flash is all `0xFF`: 448 bytes can take 896, plus the header
  and `OK`, which still fits in about 1,000 bytes.
- Wait for the whole reply, check `offset`, `count` and `crc`, then ask for the
  next block.
- On a bad CRC or a timeout, discard what is buffered and request the same block
  again, up to 3 times.
- Stop with an error if `total` changes during a transfer.

## Examples

`0:/samples/hi.txt` contains `hello` and a newline (6 bytes):

```
> rblock 0 448 0:/samples/hi.txt
< B 0 6 6 363A3020
< hello
< OK
```

Here the line break after `hello` is the sixth byte of the file.

Reading at the end of the same file:

```
> rblock 6 448 0:/samples/hi.txt
< B 6 0 6 00000000
< OK
```

Last block of a 1,871,684-byte firmware (the CRC is made up):

```
> rblock 1871296 448 firmware
< B 1871296 388 1871684 5A0C91E7
< <388 raw bytes>OK
```

## Checks for the firmware

- [ ] The examples above give the same replies (apart from the made-up CRC).
- [ ] All blocks of `firmware` put together are identical to the body of
      `firmware dump`, and their CRC matches its `C` line.
- [ ] All blocks of a large file are identical to the file read on a computer.
- [ ] Lengths 1, 448 and 1024 work. 0 and 1025 return `ERR args`.
- [ ] Replies whose total size is a multiple of 64 bytes arrive immediately.
- [ ] Requesting the same block twice gives the same reply.
- [ ] A missing file returns `ERR open`, and the next command still works.
- [ ] Turning a knob on the synth during a transfer never corrupts a block.
- [ ] After a transfer stops halfway, `del`, `rename` and `push` work on the
      same file.
- [ ] Playing notes during a transfer causes no audio dropouts.
- [ ] `pull` and `firmware dump` still behave as before.

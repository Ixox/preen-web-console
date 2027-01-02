import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOCK_READ_BYTES, chooseDownloadMode, losesSerialData, parseBlockHeader } from '../blockRead';
import { Preenfm3Serial, TransferCancelledError } from '../Preenfm3Serial';
import { crc32Hex } from '../../utils/crc32';

const enc = new TextEncoder();
const dec = new TextDecoder();
const CHROME_MAC = { userAgentData: { platform: 'macOS' } };

describe('losesSerialData', () => {
  it('is true only for Chromium on macOS', () => {
    expect(losesSerialData(CHROME_MAC)).toBe(true);
    expect(losesSerialData({ userAgentData: { platform: 'Linux' } })).toBe(false);
    expect(losesSerialData({ userAgentData: { platform: 'Windows' } })).toBe(false);
    // Firefox on a Mac has no userAgentData.
    expect(losesSerialData({ platform: 'MacIntel' })).toBe(false);
  });
});

describe('chooseDownloadMode', () => {
  it.each([
    [13, true, false, 'blocks'],
    [12, true, false, 'unsafe'],
    [null, true, false, 'unsafe'],
    [13, false, false, 'stream'],
    [13, false, true, 'blocks'],
    [12, false, true, 'stream'],
  ] as const)('version %s, lossy %s, forced %s → %s', (version, lossy, forced, mode) => {
    expect(chooseDownloadMode(version, lossy, forced)).toBe(mode);
  });
});

describe('parseBlockHeader', () => {
  it('parses a header and rejects anything else', () => {
    expect(parseBlockHeader('B 448 12 460 0A1B2C3D')).toEqual({
      offset: 448,
      count: 12,
      total: 460,
      crc: '0A1B2C3D',
    });
    expect(parseBlockHeader('B 448 12 460')).toBeNull();
    expect(parseBlockHeader('OK')).toBeNull();
  });
});

class FakeBlockPort {
  readable!: ReadableStream<Uint8Array>;
  writable!: WritableStream<Uint8Array>;
  private ctrl!: ReadableStreamDefaultController<Uint8Array>;
  version = 13;
  file: Uint8Array = new Uint8Array(0);
  /** Content of the `dump`, `ls` and `shot` targets; refused when absent. */
  targets: Record<string, Uint8Array> = {};
  commands: string[] = [];
  /** Alter the reply to the nth `rblock` (1-based). */
  tamper: (reply: Uint8Array, n: number) => Uint8Array = (reply) => reply;
  onBlock: (n: number) => void = () => undefined;
  private blocks = 0;

  private text(s: string): void {
    this.ctrl.enqueue(enc.encode(s));
  }

  private onLine(line: string): void {
    this.commands.push(line);
    const match = /^rblock (\d+) (\d+) (.+)$/.exec(line);
    if (match) {
      const special = /^(dump |ls |shot$)/.test(match[3]);
      if (special && !this.targets[match[3]]) {
        this.text('ERR args\n');
        return;
      }
      const source = this.targets[match[3]] ?? this.file;
      this.blocks += 1;
      this.onBlock(this.blocks);
      if (match[3] === '0:/missing') {
        this.text('ERR open fr=4\n');
        return;
      }
      const offset = Number(match[1]);
      const body = source.slice(offset, offset + Number(match[2]));
      const head = enc.encode(`B ${offset} ${body.length} ${source.length} ${crc32Hex(body)}\n`);
      const reply = Uint8Array.from([...head, ...body, 79, 75, 10]);
      this.ctrl.enqueue(this.tamper(reply, this.blocks));
    } else if (line === 'status') {
      this.text(`firmware v1.99h\nconsole version ${this.version}\nOK\n`);
    } else if (line === 'dump 21') {
      this.text(`D 21 ${(this.file.length - 4) / 4} wave\n`);
      this.ctrl.enqueue(this.file.slice());
      this.text('OK\n');
    } else if (line === 'pwd') {
      this.text('0:/samples\nOK\n');
    } else if (line === 'ls 0:/old') {
      this.text('dir 0:/old\nf B.WAV 20\nOK\n');
    } else if (line.startsWith('pull ')) {
      this.text(`PULL ${this.file.length}\n`);
      this.ctrl.enqueue(this.tamper(this.file.slice(), 1));
      this.text('OK\n');
    } else {
      this.text('OK\n');
    }
  }

  open(): Promise<void> {
    this.readable = new ReadableStream<Uint8Array>({
      start: (c) => {
        this.ctrl = c;
      },
    });
    this.writable = new WritableStream<Uint8Array>({
      write: (chunk) => this.onLine(dec.decode(chunk).trimEnd()),
    });
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
  setSignals(): Promise<void> {
    return Promise.resolve();
  }
}

describe('Preenfm3Serial block downloads', () => {
  let port: FakeBlockPort;
  let client: Preenfm3Serial;

  async function connect(browser: object = CHROME_MAC, search = ''): Promise<void> {
    vi.stubGlobal('navigator', {
      ...browser,
      serial: {
        requestPort: async () => port,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    vi.stubGlobal('window', { isSecureContext: true, location: { search } });
    await client.connect(true);
    await vi.advanceTimersByTimeAsync(100);
    port.commands = [];
  }

  /** Attach the handlers before the timers run, then wait for the outcome. */
  async function settle<T>(promise: Promise<T>): Promise<T> {
    promise.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(30000);
    return promise;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    port = new FakeBlockPort();
    // Every byte value, newlines included, and a short last block.
    port.file = Uint8Array.from({ length: BLOCK_READ_BYTES * 20 + 33 }, (_, i) => (i * 7) & 0xff);
    client = new Preenfm3Serial();
  });

  afterEach(async () => {
    await client.disconnect();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('pulls a file in blocks and reports the mode and progress', async () => {
    await connect();
    const modes: unknown[] = [];
    client.on('download', (mode) => modes.push(mode));
    const progress: number[] = [];

    const bytes = await settle(client.pullFile('0:/my file.wav', (loaded) => progress.push(loaded)));

    expect(bytes).toEqual(port.file);
    expect(port.commands).toHaveLength(21);
    expect(port.commands[1]).toBe('rblock 448 448 0:/my file.wav');
    expect(progress[progress.length - 1]).toBe(port.file.length);
    expect(modes).toEqual(['blocks', null]);
    expect(client.isBusy).toBe(false);
  });

  it('dumps the firmware in blocks with its version and CRC', async () => {
    await connect();
    const dump = await settle(client.dumpFirmware());
    expect(dump).toEqual({ bytes: port.file, version: 'v1.99h', crc: crc32Hex(port.file) });
    expect(port.commands[0]).toBe('rblock 0 448 firmware');
  });

  it('reads an empty file', async () => {
    await connect();
    port.file = new Uint8Array(0);
    expect(await settle(client.pullFile('0:/empty'))).toHaveLength(0);
  });

  it.each([
    ['loses body bytes', (r: Uint8Array) => Uint8Array.from([...r.slice(0, 50), ...r.slice(90)])],
    ['loses the header', (r: Uint8Array) => r.slice(30)],
    ['is never received', () => new Uint8Array(0)],
    [
      'is corrupted',
      (r: Uint8Array) => {
        const copy = r.slice();
        copy[100] ^= 1;
        return copy;
      },
    ],
  ])('asks again when a block %s', async (_name, damage) => {
    await connect();
    port.tamper = (reply, n) => (n === 3 ? damage(reply) : reply);

    expect(await settle(client.pullFile('0:/a.wav'))).toEqual(port.file);
    expect(port.commands.filter((c) => c.startsWith('rblock 896 '))).toHaveLength(2);
  });

  it('gives up after three retries, and the console still works', async () => {
    await connect();
    port.tamper = (reply) => reply.slice(0, 60);

    await expect(settle(client.pullFile('0:/a.wav'))).rejects.toThrow('timeout');
    expect(port.commands).toHaveLength(4);
    expect(client.activeDownload).toBeNull();
    expect(await settle(client.runTextCommand('status', true))).toContainEqual(['firmware', 'v1.99h']);
  });

  it('does not retry when the device refuses', async () => {
    await connect();
    await expect(settle(client.pullFile('0:/missing'))).rejects.toThrow('ERR open fr=4');
    expect(port.commands).toHaveLength(1);
  });

  function tableBytes(name: string, samples: number[]): Uint8Array {
    return Uint8Array.from([
      ...enc.encode(name),
      ...new Uint8Array(Float32Array.from(samples).buffer),
    ]);
  }

  it('reads user tables in blocks, without the download notice', async () => {
    await connect();
    const modes: unknown[] = [];
    client.on('download', (mode) => modes.push(mode));

    port.targets['dump 21'] = tableBytes('wav1', Array.from({ length: 512 }, (_, i) => i / 512));
    const wave = await settle(client.dumpUserTable(21));
    expect(wave).toMatchObject({ target: 21, kind: 'wave', name: 'wav1' });
    expect(wave.samples).toHaveLength(512);
    expect(wave.samples[256]).toBe(0.5);

    port.targets['dump 31'] = tableBytes('env1', Array(64).fill(0.25));
    expect(await settle(client.dumpUserTable(31))).toMatchObject({ target: 31, kind: 'env' });

    expect(port.commands[0]).toBe('rblock 0 448 dump 21');
    expect(port.commands).not.toContain('dump 21');
    expect(modes).toEqual([]);
  });

  it('falls back to the normal dump when a table cannot be read in blocks', async () => {
    await connect();
    port.file = tableBytes('wav1', Array(512).fill(0.5));
    expect((await settle(client.dumpUserTable(21))).samples).toHaveLength(512);
    expect(port.commands).toEqual(['rblock 0 448 dump 21', 'dump 21']);
  });

  it('reads a preset in blocks', async () => {
    await connect();
    port.targets['dump 2'] = new Uint8Array(new Uint16Array([0, 11, 1, 8, 1164, 6]).buffer);
    expect(await settle(client.dumpPreset(2))).toEqual({
      timbre: 2,
      records: [
        { ordinal: 0, step: 11 },
        { ordinal: 1, step: 8 },
        { ordinal: 1164, step: 6 },
      ],
    });
    expect(port.commands).toEqual(['rblock 0 448 dump 2']);
  });

  it('takes the connect-time screenshot in blocks', async () => {
    // White on the first pixel, black elsewhere.
    const shot = new Uint8Array(240 * 320 * 2);
    shot.fill(0xff, 0, 2);
    port.targets.shot = shot;
    await connect();
    await vi.advanceTimersByTimeAsync(5000);

    const image = client.getSnapshot().screenshot;
    expect(image?.width).toBe(240);
    expect(Array.from(image!.rgba.slice(0, 8))).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
  });

  it('lists a folder in blocks, or normally when refused', async () => {
    await connect();
    port.targets['ls 0:/samples'] = enc.encode('dir 0:/samples\nd SUB/\nf A.WAV 10\n');
    expect(await settle(client.listDir('0:/samples'))).toEqual([
      { name: 'SUB', size: 0, isDir: true },
      { name: 'A.WAV', size: 10, isDir: false },
    ]);
    expect(await settle(client.listDir('0:/old'))).toEqual([{ name: 'B.WAV', size: 20, isDir: false }]);
    expect(port.commands).toEqual(['rblock 0 448 ls 0:/samples', 'rblock 0 448 ls 0:/old', 'ls 0:/old']);
  });

  it('completes the path of a typed ls and prints the listing', async () => {
    await connect();
    port.targets['ls 0:/samples'] = enc.encode('dir 0:/samples\nf A.WAV 10\n');
    port.targets['ls 0:/samples/Sub'] = enc.encode('dir 0:/samples/Sub\n');
    client.clearLog();

    await settle(client.runTextCommand('ls'));
    await settle(client.runTextCommand('ls Sub'));

    expect(client.getSnapshot().log.map((entry) => entry.text)).toEqual([
      'pfm3 > ls',
      'dir 0:/samples',
      'f A.WAV 10',
      'OK',
      'pfm3 > ls Sub',
      'dir 0:/samples/Sub',
      'OK',
    ]);
  });

  it('cancels between two blocks', async () => {
    await connect();
    port.onBlock = (n) => {
      if (n === 5) expect(client.requestCancel()).toBe(true);
    };
    await expect(settle(client.pullFile('0:/a.wav'))).rejects.toBeInstanceOf(TransferCancelledError);
    expect(port.commands).toHaveLength(5);

    port.onBlock = () => undefined;
    expect(await settle(client.pullFile('0:/a.wav'))).toEqual(port.file);
  });

  it('stops when the connection closes', async () => {
    await connect();
    port.onBlock = (n) => {
      if (n === 5) void client.disconnect();
    };
    await expect(settle(client.pullFile('0:/a.wav'))).rejects.toThrow();
    expect(port.commands).toHaveLength(5);
  });

  it('keeps streaming in other browsers', async () => {
    await connect({ platform: 'MacIntel' });
    expect(await settle(client.pullFile('0:/a.wav'))).toEqual(port.file);
    expect(port.commands).toEqual(['pull 0:/a.wav']);
  });

  it('uses blocks anywhere with ?rblock=1', async () => {
    await connect({}, '?rblock=1');
    expect(await settle(client.pullFile('0:/a.wav'))).toEqual(port.file);
    expect(port.commands[0]).toBe('rblock 0 448 0:/a.wav');
  });

  it('streams with older firmware and explains a timeout', async () => {
    port.version = 12;
    await connect();
    port.tamper = (reply) => reply.slice(0, 1000);
    const modes: unknown[] = [];
    client.on('download', (mode) => modes.push(mode));

    await expect(settle(client.pullFile('0:/a.wav'))).rejects.toThrow('Update the preenfm3 firmware');
    expect(port.commands).toEqual(['pull 0:/a.wav']);
    expect(modes).toEqual(['unsafe', null]);
  });
});

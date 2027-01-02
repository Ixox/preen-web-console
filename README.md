# Preenfm3 Web Console

A browser-based console and editor for the
[preenfm3](https://github.com/Ixox/preenfm3) FM synthesizer, talking to the
hardware over USB (Web Serial).

Edit patches on screen as you play: every change is sent to the synth as you
turn the knob, and the timbres are synced automatically as soon as you are
connected.

From the same page you can also manage the preenfm3's content directly:
oscillator waveforms and envelope curves, samples, Scala scale files, DX7 SysEx,
patch banks and firmware images - and even flash a new firmware or bootloader.

> The whole preenfm3 engine editor comes from
> **[pvig/preen-web-ui](https://github.com/pvig/preen-web-ui)**. This repository
> is a fork that adds the USB-console transport, the SD card, sample and
> firmware tooling and the live console dashboard on top of it. Credit for the
> editor itself goes to its author.

![Preenfm3 Web Console](doc/images/preen-web-console.png)

## What you can do with it

### Console & connection
- Connect to the preenfm3 over USB, pick a port, disconnect.
- See the six timbre preset cards, select the active one, watch live meters
  (L/R), status and stats. Timbres are synced automatically on connect and on
  every timbre change.
- Type console commands in the built-in prompt (with history), watch the log,
  enable `log all`.
- Grab a screenshot of the device screen and download it as PNG.
- Run an SD card write benchmark to check the card speed.
- Switch UI language (EN/FR), dark/light theme, fonts and layout width.

### Patch editor

The complete patch editor (algorithms, operators, modulations and arpeggiator)
comes from the original [pvig/preen-web-ui](https://github.com/pvig/preen-web-ui)
project.

<img src="doc/images/pfm3-patch-editor.png" alt="Patch editor" width="420">

### User curves
- Dump, edit and push **user oscillator waveforms** and **envelope curves**,
  alongside the built-in waveforms, with FFT display.

<img src="doc/images/pfm3-osc-editor.png" alt="User curves editor" width="420">

### SD card
- Browse the card in four sections and **push, pull, rename or delete** files:
  - **Banks** - `.bnk` patches (`0:/pfm3`)
  - **Firmware** - `.bin` images (`0:/`)
  - **DX7 SysEx** - `.syx` banks (`0:/pfm3/DX7`)
  - **Scala** - `.scl` scales (`0:/pfm3/scala`)
- Multi-select for pull and delete, with a local backup before deleting.

<img src="doc/images/pfm3-bank-management.png" alt="SD card file management" width="420">

### Samples & Rompler

Samples are for the new **PreenSamp** engine.

- Manage the sample folder (`0:/samples`): list, rename, delete, create it.
- **Rompler editor** for the PreenSamp engine: import a WAV (mono/stereo), see
  per-channel plots, drag-select, normalize, ramp up/down, cut/keep, convert to
  mono 32 kHz 16-bit, preview in the browser and push the sample to the device.

<img src="doc/images/pfm3-sample-editor.png" alt="Sample editor" width="420">

### Firmware
- **Flash a new firmware** (`.bin`): the file is uploaded to the card with a
  CRC sidecar, then the bootloader flashes it.
- **Dump the installed firmware** back to your computer.
- **Flash the bootloader** itself through the STM32 ROM DFU (WebUSB).

## Requirements

### Browser
Use a **desktop** browser that supports Web Serial:

| Browser | Console | DFU flashing (WebUSB) |
|---|---|---|
| Chrome, Chromium, Edge | Yes | Yes |
| Firefox 151 or later | Yes | No |
| Safari | No | No |

Mobile browsers will not work.

**On macOS**, Chrome and Edge lose data on large downloads from the synth. The
console works around it with slower transfers, which need a firmware with console
version 13 or later. Firefox is not affected.

The page must be served from a **secure context**: `https://` or
`http://localhost`.

### Preenfm3
- **USB must be enabled on the device** (the console runs over USB).
- **Bootloader 1.10 or newer** and **firmware 2.00 or newer** to take advantage
  of everything described above.

## Run it

```sh
git clone https://github.com/Ixox/preen-web-ui.git
cd preen-web-ui
npm install
npm run dev
```

Open the printed URL (default `http://localhost:5173`) in Chrome or Edge.

Then, in the **Preenfm3** tab:

1. Plug the preenfm3 in over USB and power it on.
2. Click **Connect** and pick the serial port. (Chromium may need the device
   unplugged/replugged once so the port shows up.)
3. The timbres are loaded automatically as soon as you are connected; click a
   timbre card to switch the one you are editing.
4. Edit: changes are sent live. Save on the device itself, or use the SD card
   tab to manage `.bnk` files.

### Production build

```sh
npm run build     # type-check + bundle into dist/
npm run preview   # serve the build locally
```

The app is a static single-page app: any web server can host `dist/`.
See [doc/docker_deployment.md](doc/docker_deployment.md) for the Docker image
and nginx setup.

## Development

```sh
npm test          # Vitest
npm run lint      # ESLint
npm run build     # tsc + vite build
```

Stack: React 19, TypeScript, Vite, Zustand (+ Immer), styled-components, MUI,
D3, i18next, Vitest.

The UI never speaks the wire protocol directly: screens and stores call semantic
methods on a `BaseSynthClient`, and the active backend encodes them. This
repository ships two backends sharing that seam: MIDI/NRPN (`src/midi`) and the
USB console (`src/serial`); the console one is selected in
[`src/config.ts`](src/config.ts).

Documentation:

- [doc/architecture.md](doc/architecture.md): structure, screens, stores, backend seam
- [doc/midi_separation.md](doc/midi_separation.md): MIDI vs console design
- [doc/adding_a_protocol.md](doc/adding_a_protocol.md): adding a new backend
- [doc/docker_deployment.md](doc/docker_deployment.md): build and deployment

## License

MIT. See [LICENSE](LICENSE).

## Credits

- [pvig](https://github.com/pvig/preen-web-ui) for the original web editor this project is built on, and all the enhancement in the preenfm3 engine.
- [joegiralt](https://github.com/joegiralt/chimera) for the alternate Chimera firmware, and for the ideas he suggested on the forum.
- **dx100** (forum user) for the motivation he gave back, with his modification to add the MSFA engine to the preenfm2 firmware.

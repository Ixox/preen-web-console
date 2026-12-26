import { describe, expect, it, beforeEach } from 'vitest';
import { Preenfm3Serial } from '../Preenfm3Serial';

const enc = new TextEncoder();
const dec = new TextDecoder();

class FakeConsolePort {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  private ctrl!: ReadableStreamDefaultController<Uint8Array>;
  private pending: number[] = [];
  /** Sent in answer to `pc`, after the SHOT header. */
  shotBytes: number[] = [];

  constructor() {
    this.readable = new ReadableStream<Uint8Array>({
      start: (c) => {
        this.ctrl = c;
      },
    });
    this.writable = new WritableStream<Uint8Array>({
      write: (chunk) => this.onWrite(chunk),
    });
  }

  private push(s: string): void {
    this.ctrl.enqueue(enc.encode(s));
  }

  private onWrite(chunk: Uint8Array): void {
    for (const byte of chunk) this.pending.push(byte);
    const text = dec.decode(new Uint8Array(this.pending));
    const nl = text.indexOf('\n');
    if (nl === -1) return;
    const line = text.slice(0, nl);
    this.pending = this.pending.slice(nl + 1);

    if (line === 'pc') {
      this.push('SHOT 240 320 rgb565rle\n');
      this.ctrl.enqueue(new Uint8Array(this.shotBytes));
    } else if (line === 'status') {
      this.push('firmware 3.0\nOK\n');
    } else {
      this.push('OK\n');
    }
  }

  open(): Promise<void> {
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
  setSignals(): Promise<void> {
    return Promise.resolve();
  }
  getInfo() {
    return { usbVendorId: 0x0483, usbProductId: 0x5723 };
  }
}

function installSerial(port: FakeConsolePort): void {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      serial: {
        requestPort: async () => port,
        getPorts: async () => [port],
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { isSecureContext: true },
  });
}

const tick = (ms = 50) => new Promise((r) => setTimeout(r, ms));

describe('Preenfm3Serial broken screenshot', () => {
  let port: FakeConsolePort;
  beforeEach(() => {
    port = new FakeConsolePort();
    installSerial(port);
  });

  it('reports a zero RLE count and keeps answering commands', async () => {
    // One good packet, then a zero count followed by the rest of the image.
    port.shotBytes = [1, 0, 0, 0, 0, 0, 255, 0, 0, 10, 79, 75, 10];
    const client = new Preenfm3Serial();

    await client.connect(true);
    await tick(800);

    const log = () => client.getSnapshot().log.map((entry) => entry.text);
    expect(log()).toContain('Screenshot failed: bad RLE count (packet 2, pixel 1)');
    expect(client.getSnapshot().busy).toBe(false);

    const lines = await client.runTextCommand('status', true);
    expect(lines).toEqual([['firmware', '3.0']]);

    await client.disconnect();
  });
});

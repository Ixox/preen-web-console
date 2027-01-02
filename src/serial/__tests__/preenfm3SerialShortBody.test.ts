import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Preenfm3Serial } from '../Preenfm3Serial';

const enc = new TextEncoder();
const dec = new TextDecoder();

class FakeConsolePort {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  private ctrl!: ReadableStreamDefaultController<Uint8Array>;
  private pending: number[] = [];
  openOptions: unknown = null;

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

    if (line === 'dump 1') {
      // Two of the four announced records: 8 bytes are missing.
      this.push('D 1 4 preset\n');
      this.ctrl.enqueue(new Uint8Array(8));
    } else if (line === 'dump 21') {
      this.push('D 21 1024 wave\n');
      this.ctrl.enqueue(new Uint8Array(100));
    } else if (line === 'pull 0:/a.bin') {
      this.push('PULL 100\n');
      this.ctrl.enqueue(new Uint8Array(10));
    } else if (line === 'firmware dump') {
      this.push('FW 100 3.0\n');
      this.ctrl.enqueue(new Uint8Array(10));
    } else if (line === 'status') {
      this.push('firmware 3.0\nOK\n');
    } else {
      this.push('OK\n');
    }
  }

  open(options: unknown): Promise<void> {
    this.openOptions = options;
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

describe('Preenfm3Serial short binary body', () => {
  let port: FakeConsolePort;
  let client: Preenfm3Serial;

  beforeEach(async () => {
    vi.useFakeTimers();
    port = new FakeConsolePort();
    installSerial(port);
    client = new Preenfm3Serial();
    await client.connect(true);
    await vi.advanceTimersByTimeAsync(100);
  });

  afterEach(async () => {
    await client.disconnect();
    vi.useRealTimers();
  });

  it('opens the port with a buffer larger than the browser default', () => {
    expect(port.openOptions).toEqual({ baudRate: 115200, bufferSize: 65536 });
  });

  it.each([
    ['preset dump', () => client.dumpPreset(1)],
    ['user table dump', () => client.dumpUserTable(21)],
    ['file pull', () => client.pullFile('0:/a.bin')],
    ['firmware dump', () => client.dumpFirmware()],
  ])('fails only the %s and keeps answering commands', async (_name, run) => {
    const failed = expect(run()).rejects.toThrow('timeout');
    // Queued behind the broken transfer: its reply must not be eaten as body.
    const status = client.runTextCommand('status', true);

    await vi.advanceTimersByTimeAsync(40000);

    await failed;
    expect(await status).toEqual([['firmware', '3.0']]);
    expect(client.isConnected).toBe(true);
    expect(client.isBusy).toBe(false);
  });
});

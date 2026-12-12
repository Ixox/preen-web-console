import { describe, expect, it, beforeEach } from 'vitest';
import { getPreenfm3Serial, Preenfm3Serial } from '../Preenfm3Serial';

const enc = new TextEncoder();
const dec = new TextDecoder();

class FakePort {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  private ctrl!: ReadableStreamDefaultController<Uint8Array>;

  constructor() {
    this.readable = new ReadableStream<Uint8Array>({
      start: (c) => {
        this.ctrl = c;
      },
    });
    this.writable = new WritableStream<Uint8Array>({
      write: (chunk) => this.onWrite(dec.decode(chunk).trim()),
    });
  }

  onWrite(cmd: string): void {
    if (cmd === 'status') this.push('firmware v1.99\nconsole version 9\nOK\n');
    else if (cmd === 'stats') this.push('cpu 12\nOK\n');
    else if (cmd === 'pc' || cmd === 'ps') this.push('ERR busy\n');
    else if (cmd.startsWith('dump')) this.push('D 10 1 text\nT 1 PFM3 Foo\nOK\n');
    else if (cmd === 'slow') {
      // Two progress lines, then the terminator, 60 ms apart.
      setTimeout(() => this.push('progress 1\n'), 30);
      setTimeout(() => this.push('progress 2\n'), 90);
      setTimeout(() => this.push('OK\n'), 150);
    } else if (cmd === 'forever') {
      // Keeps talking well past the idle timeout.
      let n = 0;
      const beat = setInterval(() => {
        n += 1;
        this.push(`tick ${n}\n`);
        if (n === 12) {
          clearInterval(beat);
          this.push('OK\n');
        }
      }, 40);
    } else if (cmd === 'silent') {
      // Never answers.
    }
  }

  push(s: string): void {
    this.ctrl.enqueue(enc.encode(s));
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

function installSerial(port: FakePort): void {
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

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe('Preenfm3Serial', () => {
  beforeEach(() => installSerial(new FakePort()));

  it('connects and runs t/u/d without closing', async () => {
    const client = new Preenfm3Serial();
    const logs: string[] = [];
    client.on('log', (e) => logs.push(`${e.level}:${e.text}`));
    await client.connect(true);
    await tick();
    expect(logs.some((l) => l.includes('closed'))).toBe(false);
    expect(logs.some((l) => l.includes('failed'))).toBe(false);
    expect(client.isConnected).toBe(true);
    await client.disconnect();
  });

  it('stays connected when a consumer unmounts (unsubscribe only)', async () => {
    const client = new Preenfm3Serial();
    let off = client.on('log', () => undefined);
    await client.connect(true);
    await tick();

    // Simulate a React remount: unsubscribe, then resubscribe (no dispose).
    off();
    off = client.on('log', () => undefined);

    expect(client.isConnected).toBe(true);
    const snap = client.getSnapshot();
    expect(snap.connected).toBe(true);
    expect(snap.log.some((e) => e.text.startsWith('Connected'))).toBe(true);

    // A command issued after the remount must still succeed.
    const logs: string[] = [];
    client.on('log', (e) => logs.push(`${e.level}:${e.text}`));
    await client.runTextCommand('status', false);
    expect(logs.some((l) => l.includes('closed'))).toBe(false);
    expect(logs.some((l) => l.includes('failed'))).toBe(false);

    off();
    await client.disconnect();
  });

  it('labels the connection with the console protocol version', async () => {
    const client = new Preenfm3Serial();
    await client.connect(true);
    await tick(60);
    // The status reply arrives right after the port opens.
    expect(client.consoleProtocolVersion).toBe(9);
    expect(client.getSnapshot().connectionLabel).toBe(
      'Connected to preenfm3 console version 9',
    );
    await client.disconnect();
    expect(client.consoleProtocolVersion).toBeNull();
  });

  it('asks for a firmware upgrade when status has no console version', async () => {
    const client = new Preenfm3Serial();
    // Old firmware: `status` has no `console version` line.
    const port = new FakePort();
    port.onWrite = (cmd: string) => {
      if (cmd === 'status') port.push('firmware v1.03\nOK\n');
      else if (cmd === 'stats') port.push('cpu 1\nOK\n');
      else if (cmd.startsWith('dump')) port.push('D 10 1 text\nOK\n');
    };
    installSerial(port);

    await client.connect(true);
    await tick(60);
    expect(client.consoleProtocolVersion).toBeNull();
    expect(client.getSnapshot().connectionLabel).toBe(
      'Old console version, upgrade your firmware',
    );
    expect(client.getSnapshot().connectionLevel).toBe('err');
    await client.disconnect();
  });

  it('getPreenfm3Serial returns a stable singleton', () => {
    expect(getPreenfm3Serial()).toBe(getPreenfm3Serial());
  });

  it('streams each line into the log before the command completes', async () => {
    const client = new Preenfm3Serial();
    const logs: string[] = [];
    client.on('log', (e) => logs.push(e.text));
    await client.connect(true);
    await tick();

    const running = client.runTextCommand('slow', false);
    // Grab the log while the command is still in flight: everything after the
    // echo of `slow` must be its own streamed output.
    await tick(100);
    const inFlight = logs.slice(logs.indexOf('pfm3 > slow'));
    await running;

    expect(inFlight).toContain('progress 1');
    expect(inFlight).toContain('progress 2');
    expect(inFlight).not.toContain('OK');
    expect(logs.filter((l) => l === 'progress 1')).toHaveLength(1);
    expect(logs).toContain('OK');
    await client.disconnect();
  });

  it('does not time out while the device keeps answering', async () => {
    const client = new Preenfm3Serial();
    const logs: string[] = [];
    client.on('log', (e) => logs.push(`${e.level}:${e.text}`));
    await client.connect(true);
    await tick();

    await client.runTextCommand('forever', false);
    expect(logs.filter((l) => l === ':tick 12')).toHaveLength(1);
    expect(logs.some((l) => l.includes('failed'))).toBe(false);
    await client.disconnect();
  });

  it('still times out when the device stays silent', async () => {
    const client = new Preenfm3Serial();
    const logs: string[] = [];
    client.on('log', (e) => logs.push(`err:${e.text}`));
    await client.connect(true);
    await tick();

    await client.runTextCommand('silent', false);
    expect(logs.some((l) => l.includes('timeout'))).toBe(true);
    await client.disconnect();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Preenfm3Serial } from '../Preenfm3Serial';

const enc = new TextEncoder();
const dec = new TextDecoder();
const REBOOTING = 'Device is rebooting to flash the firmware. Reconnect when it is back.';

class FakeFlashPort {
  readable!: ReadableStream<Uint8Array>;
  writable!: WritableStream<Uint8Array>;
  private ctrl!: ReadableStreamDefaultController<Uint8Array>;
  onFlash: () => void = () => undefined;

  push(s: string): void {
    this.ctrl.enqueue(enc.encode(s));
  }

  open(): Promise<void> {
    this.readable = new ReadableStream<Uint8Array>({
      start: (c) => {
        this.ctrl = c;
      },
    });
    this.writable = new WritableStream<Uint8Array>({
      write: (chunk) => {
        if (dec.decode(chunk).trim() === 'firmware flash') this.onFlash();
        else this.push('OK\n');
      },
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

describe('Preenfm3Serial firmware flash', () => {
  let port: FakeFlashPort;
  let client: Preenfm3Serial;
  let unplug: () => void;

  const logs = () => client.getSnapshot().log.map((entry) => entry.text);

  beforeEach(async () => {
    vi.useFakeTimers();
    port = new FakeFlashPort();
    let onDisconnect: ((event: unknown) => void) | null = null;
    unplug = () => onDisconnect?.({ target: port });
    vi.stubGlobal('navigator', {
      serial: {
        requestPort: async () => port,
        addEventListener: (_type: string, listener: (event: unknown) => void) => {
          onDisconnect = listener;
        },
        removeEventListener: () => {
          onDisconnect = null;
        },
      },
    });
    vi.stubGlobal('window', { isSecureContext: true });
    client = new Preenfm3Serial();
    await client.connect(true);
    await vi.advanceTimersByTimeAsync(100);
    client.clearLog();
  });

  afterEach(async () => {
    await client.disconnect();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('succeeds on `OK flashing`, then expects the disconnect', async () => {
    port.onFlash = () => port.push('OK flashing\n');

    await client.flashFirmware();
    unplug();
    await vi.advanceTimersByTimeAsync(100);

    expect(logs()).toEqual([REBOOTING]);
    expect(client.isConnected).toBe(false);
  });

  it('succeeds when the device resets before its reply is read', async () => {
    port.onFlash = () => unplug();

    await client.flashFirmware();

    expect(logs()).toEqual([REBOOTING]);
    expect(client.isBusy).toBe(false);
  });

  it('handles the typed command the same way', async () => {
    port.onFlash = () => unplug();

    await client.runTextCommand('firmware flash');

    expect(logs()).toEqual(['pfm3 > firmware flash', REBOOTING]);
  });

  it('rejects when the device refuses, and a later unplug is reported', async () => {
    port.onFlash = () => port.push('ERR bad crc\n');

    await expect(client.flashFirmware()).rejects.toThrow('ERR bad crc');
    unplug();

    expect(logs()).toEqual(['Firmware flash failed: ERR bad crc', 'Device disconnected.']);
  });

  it('rejects when the device does not answer', async () => {
    const failed = expect(client.flashFirmware()).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(11000);
    await failed;

    expect(logs()).toEqual(['Firmware flash failed: timeout']);
    expect(client.isBusy).toBe(false);
  });

  it('rejects when already disconnected', async () => {
    await client.disconnect();
    await expect(client.flashFirmware()).rejects.toThrow('not connected');
  });

  it('reports an unplug again after reconnecting', async () => {
    port.onFlash = () => unplug();
    await client.flashFirmware();
    await vi.advanceTimersByTimeAsync(100);
    await client.connect(true);
    await vi.advanceTimersByTimeAsync(100);
    client.clearLog();

    unplug();

    expect(logs()).toEqual(['Device disconnected.']);
  });
});

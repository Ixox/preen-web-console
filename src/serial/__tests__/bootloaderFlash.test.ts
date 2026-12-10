import { describe, expect, it } from 'vitest';
import {
  describeBootloaderFlashError,
  flashBootloader,
  MAX_BOOTLOADER_BYTES,
  validateBootloaderFile,
} from '../bootloaderFlash';
import { makeFakeDfuDevice } from './fakeDfuDevice';

describe('validateBootloaderFile', () => {
  it('accepts a small .bin file', () => {
    expect(validateBootloaderFile('p3_boot_1.03.bin', 50 * 1024)).toBeNull();
  });

  it('accepts a file just under 128 KB', () => {
    expect(validateBootloaderFile('boot.bin', MAX_BOOTLOADER_BYTES - 1)).toBeNull();
  });

  it('rejects a file of exactly 128 KB', () => {
    expect(validateBootloaderFile('boot.bin', MAX_BOOTLOADER_BYTES)).toMatch(/too large/);
  });

  it('rejects a non-bin suffix', () => {
    expect(validateBootloaderFile('boot.hex', 1024)).toMatch(/\.bin/);
  });

  it('explains that a .dfu file is a combined image', () => {
    expect(validateBootloaderFile('pfm3_1.03.dfu', 1024)).toMatch(/combined/);
  });

  it('rejects an empty file', () => {
    expect(validateBootloaderFile('boot.bin', 0)).toMatch(/empty/);
  });
});

describe('describeBootloaderFlashError', () => {
  it('maps NotFoundError to a DFU hint', () => {
    const err = Object.assign(new Error('nope'), { name: 'NotFoundError' });
    expect(describeBootloaderFlashError(err)).toMatch(/DFU mode/);
  });

  it('maps SecurityError to a udev hint', () => {
    const err = Object.assign(new Error('denied'), { name: 'SecurityError' });
    expect(describeBootloaderFlashError(err)).toMatch(/udev/);
  });
});

describe('flashBootloader', () => {
  it('opens, erases, writes and restarts, then closes the device', async () => {
    const events: string[] = [];
    const device = makeFakeDfuDevice(events);

    const steps: string[] = [];
    await flashBootloader(new Uint8Array(1024), {
      requestDevice: async () => {
        events.push('request');
        return device;
      },
      onStep: (step) => steps.push(step),
    });

    expect(events[0]).toBe('request');
    expect(steps).toEqual(['connect', 'erase', 'write', 'restart']);
    expect(events).toContain('erase:0x08000000');
    expect(events).toContain('setAddress:0x08000000');
    expect(events).toContain('write');
    expect(events).toContain('manifest');
    expect(events[events.length - 1]).toBe('close');
  });

  it('uses an already-selected device without asking for one again', async () => {
    const events: string[] = [];
    const device = makeFakeDfuDevice(events);

    const steps: string[] = [];
    await flashBootloader(new Uint8Array(1024), {
      device,
      requestDevice: async () => {
        throw new Error('requestDevice must not be called');
      },
      onStep: (step) => steps.push(step),
    });

    expect(steps).toEqual(['erase', 'write', 'restart']);
    expect(events[events.length - 1]).toBe('close');
  });
});

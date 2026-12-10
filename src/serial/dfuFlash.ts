import { DfuSeDevice, requestDfuDevice } from './dfuse';
import type { USBDevice } from './webUsb';

export type DfuFlashStep = 'connect' | 'erase' | 'write' | 'restart';

export interface DfuFlashHooks {
  /** Already-selected DFU device (picked in a previous user gesture). */
  device?: USBDevice;
  /** Defaults to {@link requestDfuDevice}; injectable for tests. */
  requestDevice?: () => Promise<USBDevice>;
  onStep?: (step: DfuFlashStep) => void;
  onProgress?: (loaded: number, total: number) => void;
}

/**
 * Write a raw image at `address` through the STM32 ROM DFU: connect, erase the
 * sectors covering `[address, address + length)`, write the image, reboot.
 *
 * Sectors are 128 KB and the erase starts at the sector containing `address`,
 * so writing at `0x08020000` leaves the bootloader at `0x08000000` untouched.
 */
export async function flashImageOverDfu(
  bin: Uint8Array,
  address: number,
  hooks: DfuFlashHooks = {},
): Promise<void> {
  const { device: preselected, requestDevice = requestDfuDevice, onStep, onProgress } = hooks;

  let device = preselected;
  if (!device) {
    onStep?.('connect');
    device = await requestDevice();
  }
  const dfu = new DfuSeDevice(device);

  try {
    await dfu.open();

    onStep?.('erase');
    await dfu.erase(address, bin.length, onProgress);

    onStep?.('write');
    await dfu.write(bin, address, onProgress);

    onStep?.('restart');
    await dfu.leave();
  } finally {
    await dfu.close();
  }
}

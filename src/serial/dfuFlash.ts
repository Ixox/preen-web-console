import { DfuSeDevice, requestDfuDevice } from './dfuse';
import type { USBDevice } from './webUsb';

export type DfuFlashStep = 'connect' | 'erase' | 'write' | 'restart';

export interface DfuImage {
  /** Absolute flash address of the image. */
  address: number;
  data: Uint8Array;
  /** Human label, used in error messages. */
  label: string;
}

export interface DfuFlashHooks {
  /** Already-selected DFU device (picked in a previous user gesture). */
  device?: USBDevice;
  /** Defaults to {@link requestDfuDevice}; injectable for tests. */
  requestDevice?: () => Promise<USBDevice>;
  onStep?: (step: DfuFlashStep) => void;
  /** Called before each image is erased and written. */
  onImage?: (image: DfuImage, index: number, count: number) => void;
  onProgress?: (loaded: number, total: number) => void;
}

/**
 * Write images at their addresses through the STM32 ROM DFU, in one session:
 * connect, then for each image erase the sectors covering it and write it, then
 * reboot.
 *
 * Sectors are 128 KB and the erase starts at the sector containing `address`,
 * so writing at `0x08020000` leaves the bootloader at `0x08000000` untouched.
 */
export async function flashImagesOverDfu(
  images: readonly DfuImage[],
  hooks: DfuFlashHooks = {},
): Promise<void> {
  const { device: preselected, requestDevice = requestDfuDevice, onStep, onImage, onProgress } = hooks;

  let device = preselected;
  if (!device) {
    onStep?.('connect');
    device = await requestDevice();
  }
  const dfu = new DfuSeDevice(device);

  try {
    await dfu.open();

    for (const [index, image] of images.entries()) {
      onImage?.(image, index, images.length);

      onStep?.('erase');
      await dfu.erase(image.address, image.data.length, onProgress);

      onStep?.('write');
      await dfu.write(image.data, image.address, onProgress);
    }

    onStep?.('restart');
    await dfu.leave();
  } finally {
    await dfu.close();
  }
}

/** Single-image convenience wrapper. */
export async function flashImageOverDfu(
  bin: Uint8Array,
  address: number,
  hooks: DfuFlashHooks = {},
): Promise<void> {
  await flashImagesOverDfu([{ address, data: bin, label: 'image' }], hooks);
}
import { BOOTLOADER_ADDRESS } from './bootloaderFlash';
import { flashImagesOverDfu, type DfuFlashHooks, type DfuImage } from './dfuFlash';

/** Start of the application region; the bootloader is below. */
export const FIRMWARE_ADDRESS = 0x0802_0000;

/**
 * Start of flash bank 2. Some STM32H743 revisions cannot write past it through
 * the ROM DFU (the write stalls forever), so an upgrade image must stay below.
 */
export const FIRST_BANK_END = 0x0810_0000;

/** Largest image that can be written at {@link FIRMWARE_ADDRESS} safely. */
export const MAX_UPGRADE_IMAGE_BYTES = FIRST_BANK_END - FIRMWARE_ADDRESS;

export interface UpgradeImages {
  bootloader: Uint8Array;
  /** The minimal firmware: small enough to fit in the first flash bank. */
  firmware: Uint8Array;
}

/** Returns an error message, or null when the image can be written safely. */
export function validateUpgradeImage(
  label: string,
  address: number,
  size: number,
): string | null {
  if (size === 0) return `The ${label} image is empty.`;
  if (address + size > FIRST_BANK_END) {
    return (
      `The ${label} image would cross 0x08100000 (bank 2), which some STM32H743 ` +
      'revisions cannot flash over DFU. Use an image smaller than 896 KB.'
    );
  }
  return null;
}

/**
 * V1 → V2 upgrade: replace the bootloader and write the minimal firmware, both
 * inside the first flash bank, in a single DFU session. The minimal firmware
 * brings the console up; the real firmware is then flashed from the console,
 * which goes through the SD card and the bootloader instead of the ROM DFU.
 */
export async function upgradeV1ToV2(
  images: UpgradeImages,
  hooks: DfuFlashHooks = {},
): Promise<void> {
  const bootloader: DfuImage = {
    address: BOOTLOADER_ADDRESS,
    data: images.bootloader,
    label: 'bootloader',
  };
  const firmware: DfuImage = {
    address: FIRMWARE_ADDRESS,
    data: images.firmware,
    label: 'minimal firmware',
  };

  for (const image of [bootloader, firmware]) {
    const problem = validateUpgradeImage(image.label, image.address, image.data.length);
    if (problem) throw new Error(problem);
  }

  await flashImagesOverDfu([bootloader, firmware], hooks);
}
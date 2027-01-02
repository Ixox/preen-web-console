import { crc32Hex } from '../utils/crc32';

export interface FirmwareFlashClient {
  pushFile(
    remotePath: string,
    bytes: Uint8Array,
    onProgress?: (loaded: number, total: number) => void,
  ): Promise<void>;
  flashFirmware(): Promise<void>;
}

export type FlashStep = 'crc' | 'bin' | 'crcFile' | 'flash';

export const FIRMWARE_BIN_PATH = '0:/FIRMWARE.BIN';
export const FIRMWARE_CRC_PATH = '0:/FIRMWARE.CRC';

/**
 * Upload the firmware image and its CRC sidecar, without flashing yet.
 *
 * Steps: compute the CRC-32 sidecar, upload `0:/FIRMWARE.BIN`, upload
 * `0:/FIRMWARE.CRC`. The caller then confirms before calling
 * {@link startFirmwareFlash}.
 */
export async function uploadFirmware(
  client: FirmwareFlashClient,
  bin: Uint8Array,
  onStep?: (step: FlashStep) => void,
  onProgress?: (loaded: number, total: number) => void,
): Promise<void> {
  onStep?.('crc');
  const crcBytes = new TextEncoder().encode(crc32Hex(bin));

  onStep?.('bin');
  if (onProgress) {
    await client.pushFile(FIRMWARE_BIN_PATH, bin, onProgress);
  } else {
    await client.pushFile(FIRMWARE_BIN_PATH, bin);
  }

  onStep?.('crcFile');
  await client.pushFile(FIRMWARE_CRC_PATH, crcBytes);
}

/**
 * Send `firmware flash`. The client treats the reset into the bootloader as a
 * success, so a rejection is a genuine failure (refused or no answer).
 */
export async function startFirmwareFlash(
  client: FirmwareFlashClient,
  onStep?: (step: FlashStep) => void,
): Promise<void> {
  onStep?.('flash');
  await client.flashFirmware();
}

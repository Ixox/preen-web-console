import {
  type AvailableFirmware,
  parseFirmwareListing,
  pickLatestBootloader,
  pickLatestFirmware,
} from './availableFirmware';

/** Folder served next to the app, filled with firmware images at deploy time. */
export const FIRMWARE_DIR = 'bin';

function firmwareDirUrl(): string {
  return `${import.meta.env.BASE_URL}${FIRMWARE_DIR}/`;
}

/** Names of the `.bin` files currently served from `bin/`, empty on failure. */
export async function listFirmwareFiles(): Promise<string[]> {
  try {
    const res = await fetch(firmwareDirUrl(), { cache: 'no-cache' });
    if (!res.ok) return [];
    return parseFirmwareListing(await res.json());
  } catch {
    return [];
  }
}

/** Highest firmware version available in `bin/`, or null when there is none. */
export async function loadLatestFirmware(): Promise<AvailableFirmware | null> {
  return pickLatestFirmware(await listFirmwareFiles());
}

/** Highest bootloader version available in `bin/`, or null when there is none. */
export async function loadLatestBootloader(): Promise<AvailableFirmware | null> {
  return pickLatestBootloader(await listFirmwareFiles());
}

export async function fetchFirmwareBytes(fw: AvailableFirmware): Promise<Uint8Array> {
  const res = await fetch(`${firmwareDirUrl()}${fw.file}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Public URL of an image in `bin/`, for a direct browser download. */
export function firmwareFileUrl(fw: AvailableFirmware): string {
  return `${firmwareDirUrl()}${fw.file}`;
}

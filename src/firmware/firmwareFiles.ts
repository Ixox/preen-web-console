import {
  type AvailableFirmware,
  parseFirmwareListing,
  pickLatestBootloader,
  pickLatestFirmware,
} from './availableFirmware';

/** Folder served next to the app, filled with firmware images at deploy time. */
export const FIRMWARE_DIR = 'bin';

/** Minimal V2 firmware: just enough to bring the console up after a V1 upgrade. */
export const MIN_FIRMWARE_FILE = 'p3_firmware_min.bin';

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
  return fetchImage(fw.file);
}

async function fetchImage(file: string): Promise<Uint8Array> {
  const res = await fetch(`${firmwareDirUrl()}${file}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export type UpgradeSources =
  | { ok: true; bootloaderFile: string; bootloader: Uint8Array; firmware: Uint8Array }
  | { ok: false; missing: string[] };

/**
 * Images needed by the V1 → V2 upgrade: the newest bootloader plus the fixed
 * minimal firmware. Both are fetched up front so the dialog knows whether it
 * can start before asking for DFU mode.
 */
export async function loadUpgradeSources(): Promise<UpgradeSources> {
  const missing: string[] = [];
  const latest = pickLatestBootloader(await listFirmwareFiles());

  let bootloader: Uint8Array | null = null;
  if (!latest) {
    missing.push('p3_boot_x_yy.bin');
  } else {
    try {
      bootloader = await fetchImage(latest.file);
    } catch {
      missing.push(latest.file);
    }
  }

  let firmware: Uint8Array | null = null;
  try {
    firmware = await fetchImage(MIN_FIRMWARE_FILE);
  } catch {
    missing.push(MIN_FIRMWARE_FILE);
  }

  if (!bootloader || !firmware || !latest) return { ok: false, missing };
  return { ok: true, bootloaderFile: latest.file, bootloader, firmware };
}
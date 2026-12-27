import {
  type AvailableFirmware,
  type FirmwareListingEntry,
  findJt8000Variant,
  parseFirmwareEntries,
  pickLatestBootloader,
  pickLatestFirmware,
  pickLatestSmallFirmware,
} from './availableFirmware';

/** Folder served next to the app, filled with firmware images at deploy time. */
export const FIRMWARE_DIR = 'bin';

function firmwareDirUrl(): string {
  return `${import.meta.env.BASE_URL}${FIRMWARE_DIR}/`;
}

/** Files currently served from `bin/` with their date, empty on failure. */
export async function listFirmwareEntries(): Promise<FirmwareListingEntry[]> {
  try {
    const res = await fetch(firmwareDirUrl(), { cache: 'no-cache' });
    if (!res.ok) return [];
    return parseFirmwareEntries(await res.json());
  } catch {
    return [];
  }
}

/** Names of the `.bin` files currently served from `bin/`, empty on failure. */
export async function listFirmwareFiles(): Promise<string[]> {
  return (await listFirmwareEntries()).map((entry) => entry.name);
}

/** Attach the listing date to the picked image, for the button label. */
function withMtime(
  fw: AvailableFirmware | null,
  entries: readonly FirmwareListingEntry[],
): AvailableFirmware | null {
  if (!fw) return null;
  const match = entries.find((entry) => entry.name === fw.file);
  return { ...fw, mtime: match?.mtime ?? null };
}

/** Highest firmware version available in `bin/`, plus its JT8000 build. */
export async function loadLatestFirmware(): Promise<{
  standard: AvailableFirmware | null;
  jt8000: AvailableFirmware | null;
}> {
  const entries = await listFirmwareEntries();
  const names = entries.map((entry) => entry.name);
  const latest = pickLatestFirmware(names);
  return {
    standard: withMtime(latest, entries),
    jt8000: withMtime(latest && findJt8000Variant(latest, names), entries),
  };
}

/** Highest bootloader version available in `bin/`, or null when there is none. */
export async function loadLatestBootloader(): Promise<AvailableFirmware | null> {
  const entries = await listFirmwareEntries();
  return withMtime(
    pickLatestBootloader(entries.map((entry) => entry.name)),
    entries,
  );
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
  | {
      ok: true;
      bootloaderFile: string;
      bootloader: Uint8Array;
      firmwareFile: string;
      firmware: Uint8Array;
    }
  | { ok: false; missing: string[] };

/**
 * Images needed by the V1 → V2 upgrade: the newest bootloader plus the newest
 * `_small` firmware, just enough to bring the console up. Both are fetched up front so the dialog knows whether it
 * can start before asking for DFU mode.
 */
export async function loadUpgradeSources(): Promise<UpgradeSources> {
  const missing: string[] = [];
  const latest = await loadLatestBootloader();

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
  const small = pickLatestSmallFirmware(await listFirmwareFiles());
  if (!small) {
    missing.push('p3_x_yy_small.bin');
  } else {
    try {
      firmware = await fetchImage(small.file);
    } catch {
      missing.push(small.file);
    }
  }

  if (!bootloader || !firmware || !latest || !small) return { ok: false, missing };
  return { ok: true, bootloaderFile: latest.file, bootloader, firmwareFile: small.file, firmware };
}
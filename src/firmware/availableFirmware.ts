/**
 * Firmware and bootloader images shipped next to the app (`bin/`). The folder
 * is not in git: it is filled on the machine that serves the app, and the
 * browser lists it at runtime, so a new image shows up without rebuilding
 * anything.
 *
 * Names follow the release convention `<kind>_<major>_<minor>.bin`:
 * `p3_1_99.bin` is an application firmware, `p3_boot_1_10.bin` a bootloader.
 */

export interface AvailableFirmware {
  file: string;
  major: number;
  minor: number;
  /** Last modification time of the file, in epoch milliseconds. */
  mtime?: number | null;
}

const FIRMWARE_FILE_RE = /^p3_(\d+)_(\d+)\.bin$/i;
const BOOTLOADER_FILE_RE = /^p3_boot_(\d+)_(\d+)\.bin$/i;

function parseVersionedFile(re: RegExp, name: string): AvailableFirmware | null {
  const match = re.exec(name);
  if (!match) return null;
  return { file: name, major: Number(match[1]), minor: Number(match[2]) };
}

export function parseFirmwareFile(name: string): AvailableFirmware | null {
  return parseVersionedFile(FIRMWARE_FILE_RE, name);
}

export function parseBootloaderFile(name: string): AvailableFirmware | null {
  return parseVersionedFile(BOOTLOADER_FILE_RE, name);
}

/** Highest `major`, then highest `minor`. Compared numerically, not as text. */
function pickLatest(
  names: readonly string[],
  parse: (name: string) => AvailableFirmware | null,
): AvailableFirmware | null {
  let latest: AvailableFirmware | null = null;
  for (const name of names) {
    const fw = parse(name);
    if (!fw) continue;
    if (
      !latest ||
      fw.major > latest.major ||
      (fw.major === latest.major && fw.minor > latest.minor)
    ) {
      latest = fw;
    }
  }
  return latest;
}

export function pickLatestFirmware(names: readonly string[]): AvailableFirmware | null {
  return pickLatest(names, parseFirmwareFile);
}

export function pickLatestBootloader(names: readonly string[]): AvailableFirmware | null {
  return pickLatest(names, parseBootloaderFile);
}

export function formatFirmwareVersion(fw: AvailableFirmware): string {
  return `${fw.major}.${fw.minor}`;
}

/** Localised date of the image ("12 décembre 2026"), or null when unknown. */
export function formatFirmwareDate(
  mtime: number | null | undefined,
  locale: string,
): string | null {
  if (!mtime || !Number.isFinite(mtime)) return null;
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(mtime));
  } catch {
    return new Date(mtime).toISOString().slice(0, 10);
  }
}

/** Version plus its date when known: "1.99 (12 décembre 2026)". */
export function formatFirmwareLabel(fw: AvailableFirmware, locale: string): string {
  const version = formatFirmwareVersion(fw);
  const date = formatFirmwareDate(fw.mtime, locale);
  return date ? `${version} (${date})` : version;
}

interface AutoindexEntry {
  name?: unknown;
  type?: unknown;
  mtime?: unknown;
}

export interface FirmwareListingEntry {
  name: string;
  /** Epoch milliseconds, null when the listing carries no usable date. */
  mtime: number | null;
}

/**
 * Accepts what nginx `autoindex_format json` returns (`[{ name, type, mtime }]`)
 * as well as a plain array of names.
 */
export function parseFirmwareEntries(data: unknown): FirmwareListingEntry[] {
  if (!Array.isArray(data)) return [];
  const entries: FirmwareListingEntry[] = [];
  for (const entry of data) {
    if (typeof entry === 'string') {
      entries.push({ name: entry, mtime: null });
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const { name, type, mtime } = entry as AutoindexEntry;
    if (typeof name !== 'string') continue;
    if (type !== undefined && type !== 'file') continue;
    const parsed = typeof mtime === 'string' ? Date.parse(mtime) : NaN;
    entries.push({ name, mtime: Number.isFinite(parsed) ? parsed : null });
  }
  return entries;
}

/** File names only, from {@link parseFirmwareEntries}. */
export function parseFirmwareListing(data: unknown): string[] {
  return parseFirmwareEntries(data).map((entry) => entry.name);
}
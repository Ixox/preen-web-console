/**
 * Firmware and bootloader images shipped next to the app (`bin/`). The folder
 * is not in git: it is filled on the machine that serves the app, and the
 * browser lists it at runtime, so a new image shows up without rebuilding
 * anything.
 *
 * Names follow the release convention `<kind>_<major>_<minor>[letter].bin`:
 * `p3_1_99.bin` is an application firmware, `p3_boot_1_10.bin` a bootloader.
 * A letter marks a revision of a version: `p3_1_99b.bin` is newer than
 * `p3_1_99.bin`. The `_small` suffix (`p3_1_99_small.bin`) is the minimal build
 * of a version, only used by the V1 → V2 upgrade.
 */

export interface AvailableFirmware {
  file: string;
  major: number;
  minor: number;
  /** Lowercase revision letter, empty when the name has none. */
  revision: string;
  /** Last modification time of the file, in epoch milliseconds. */
  mtime?: number | null;
}

const FIRMWARE_FILE_RE = /^p3_(\d+)_(\d+)([a-z]?)\.bin$/i;
const SMALL_FIRMWARE_FILE_RE = /^p3_(\d+)_(\d+)([a-z]?)_small\.bin$/i;
const BOOTLOADER_FILE_RE = /^p3_boot_(\d+)_(\d+)([a-z]?)\.bin$/i;

function parseVersionedFile(re: RegExp, name: string): AvailableFirmware | null {
  const match = re.exec(name);
  if (!match) return null;
  return {
    file: name,
    major: Number(match[1]),
    minor: Number(match[2]),
    revision: match[3].toLowerCase(),
  };
}

export function parseFirmwareFile(name: string): AvailableFirmware | null {
  return parseVersionedFile(FIRMWARE_FILE_RE, name);
}

export function parseBootloaderFile(name: string): AvailableFirmware | null {
  return parseVersionedFile(BOOTLOADER_FILE_RE, name);
}

export type FirmwareVersion = Pick<AvailableFirmware, 'major' | 'minor' | 'revision'>;

/** Version reported by the device (`v1.99g`), or null when it is not readable. */
export function parseFirmwareVersion(text: string): FirmwareVersion | null {
  const match = /^\s*v?(\d+)\.(\d+)([a-z]?)(?![a-z0-9])/i.exec(text);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), revision: match[3].toLowerCase() };
}

/** True when `a` is a later version than `b`. */
export function isNewerVersion(a: FirmwareVersion, b: FirmwareVersion): boolean {
  if (a.major !== b.major) return a.major > b.major;
  if (a.minor !== b.minor) return a.minor > b.minor;
  return a.revision > b.revision;
}

/**
 * True on the `_small` build, which reports the same version as the full one.
 * BYOS is its only engine. `engines` is the list from `status`, or the engines
 * in use when the firmware is too old to report it.
 */
export function isMinimalFirmware(engines: readonly string[]): boolean {
  return engines.length > 0 && engines.every((engine) => engine.trim().toUpperCase() === 'BYOS');
}

/** True when `latest` should be offered to a device reporting `version` and `engines`. */
export function shouldOfferFirmware(
  latest: FirmwareVersion,
  version: string,
  engines: readonly string[],
): boolean {
  if (isMinimalFirmware(engines)) return true;
  const current = parseFirmwareVersion(version);
  return current !== null && isNewerVersion(latest, current);
}

/**
 * Highest `major`, then highest `minor` (both compared numerically, not as
 * text), then highest revision letter.
 */
function pickLatest(
  names: readonly string[],
  parse: (name: string) => AvailableFirmware | null,
): AvailableFirmware | null {
  let latest: AvailableFirmware | null = null;
  for (const name of names) {
    const fw = parse(name);
    if (!fw) continue;
    if (!latest || isNewerVersion(fw, latest)) latest = fw;
  }
  return latest;
}

export function pickLatestFirmware(names: readonly string[]): AvailableFirmware | null {
  return pickLatest(names, parseFirmwareFile);
}

export function pickLatestBootloader(names: readonly string[]): AvailableFirmware | null {
  return pickLatest(names, parseBootloaderFile);
}

export function pickLatestSmallFirmware(names: readonly string[]): AvailableFirmware | null {
  return pickLatest(names, (name) => parseVersionedFile(SMALL_FIRMWARE_FILE_RE, name));
}

/** Engines built into the firmware, in display order. */
export const FIRMWARE_ENGINES = ['preenFM3', 'preenSamp', 'preenWave', 'DX7', '909', 'TB-303', 'JT-8000', 'BYOS'] as const;

export function formatFirmwareVersion(fw: AvailableFirmware): string {
  return `${fw.major}.${fw.minor}${fw.revision}`;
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
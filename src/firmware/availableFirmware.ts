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

interface AutoindexEntry {
  name?: unknown;
  type?: unknown;
}

/**
 * Accepts what nginx `autoindex_format json` returns (`[{ name, type, … }]`)
 * as well as a plain array of names.
 */
export function parseFirmwareListing(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  const names: string[] = [];
  for (const entry of data) {
    if (typeof entry === 'string') {
      names.push(entry);
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const { name, type } = entry as AutoindexEntry;
    if (typeof name !== 'string') continue;
    if (type !== undefined && type !== 'file') continue;
    names.push(name);
  }
  return names;
}
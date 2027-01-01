import type { DirEntry } from '../serial/preenfm3Parse';

/** Which files a panel lists: PreenFM banks, firmware images, DX7 SysEx or Scala scales. */
export type SdFileKindId = 'all' | 'banks' | 'firmware' | 'dx7' | 'scala';

export interface SdFileKind {
  id: SdFileKindId;
  /** Device folder holding the files. */
  dir: string;
  /** Extension, lowercase, including the dot. */
  ext: string;
  /** Translation key for the sub-menu tab label. */
  labelKey: string;
  /** Server folder with files to copy to the card, if any. */
  library?: string;
}

/** Whole card: directories and files, no extension filter. */
export const ALL_KIND: SdFileKind = {
  id: 'all',
  dir: '0:/',
  ext: '',
  labelKey: 'sdcard.tabAll',
};

/** PreenFM patch banks. */
export const BANKS_KIND: SdFileKind = {
  id: 'banks',
  dir: '0:/pfm3',
  ext: '.bnk',
  labelKey: 'sdcard.tabBanks',
  library: 'banks',
};

/** Firmware images, at the root of the card (the bootloader's update file). */
export const FIRMWARE_KIND: SdFileKind = {
  id: 'firmware',
  dir: '0:/',
  ext: '.bin',
  labelKey: 'sdcard.tabFirmware',
  library: 'firmware',
};

/** DX7 SysEx banks, in the firmware's own dx7 folder. */
export const DX7_KIND: SdFileKind = {
  id: 'dx7',
  dir: '0:/pfm3/DX7',
  ext: '.syx',
  labelKey: 'sdcard.tabDx7',
  library: 'dx7',
};

/** Scala scale files, in the firmware's scala folder. */
export const SCALA_KIND: SdFileKind = {
  id: 'scala',
  dir: '0:/pfm3/scala',
  ext: '.scl',
  labelKey: 'sdcard.tabScala',
  library: 'scala',
};

/** Every SD-card section, in tab order. */
export const SD_KINDS: SdFileKind[] = [
  ALL_KIND,
  BANKS_KIND,
  FIRMWARE_KIND,
  DX7_KIND,
  SCALA_KIND,
];

/** True when `name` ends with `ext` (case-insensitive). */
export function isKindName(name: string, ext: string): boolean {
  return name.trim().toLowerCase().endsWith(ext.toLowerCase());
}

/** Keep only regular files with `ext`, sorted by name. */
export function filterKindFiles(entries: DirEntry[], ext: string): DirEntry[] {
  return entries
    .filter((entry) => !entry.isDir && isKindName(entry.name, ext))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Absolute device path for a file name (handles a directory that ends in `/`). */
export function kindPath(kind: SdFileKind, name: string): string {
  const dir = kind.dir.endsWith('/') ? kind.dir : `${kind.dir}/`;
  return `${dir}${name.trim()}`;
}

export type SdNameCheck =
  | { ok: true; name: string }
  | { ok: false; error: 'empty' | 'path' | 'extension' };

/** Longest file-name base the device accepts (FatFs runs with LFN off). */
export const MAX_BASE_LEN = 8;
/** Longest extension the device accepts. */
export const MAX_EXT_LEN = 3;

/**
 * True when `name` is a plain 8.3 name: a base of at most 8 characters, an
 * extension of at most 3, no spaces. The firmware's FatFs has long file names
 * disabled, so anything else would be silently truncated or rejected.
 */
export function is83Name(name: string): boolean {
  const trimmed = name.trim();
  if (/\s/.test(trimmed)) return false;
  const dot = trimmed.lastIndexOf('.');
  if (dot <= 0) return false;
  const base = trimmed.slice(0, dot);
  const ext = trimmed.slice(dot + 1);
  return base.length > 0 && base.length <= MAX_BASE_LEN && ext.length > 0 && ext.length <= MAX_EXT_LEN;
}

/**
 * Validate a file name typed by the user: no directory separators, and the
 * extension must match the panel's kind. The name is returned trimmed and
 * otherwise unchanged (the firmware file system is case-sensitive but the
 * editor keeps whatever the user typed).
 */
export function validateKindName(input: string, ext: string): SdNameCheck {
  const name = input.trim();
  if (!name) return { ok: false, error: 'empty' };
  if (/[\\/]/.test(name)) return { ok: false, error: 'path' };
  if (!isKindName(name, ext)) return { ok: false, error: 'extension' };
  return { ok: true, name };
}

export type PushNameCheck = { ok: true } | { ok: false; error: 'extension' | 'name' };

/**
 * Pre-flight check for an uploaded file: the extension must match the panel's
 * kind and the name must be 8.3, since a batch is refused whole when one file
 * would be mangled by the device.
 */
export function checkPushName(name: string, ext: string): PushNameCheck {
  if (!isKindName(name, ext)) return { ok: false, error: 'extension' };
  if (!is83Name(name)) return { ok: false, error: 'name' };
  return { ok: true };
}

/** Split `NAME.EXT` into its base and extension (extension keeps no dot). */
export function splitName(name: string): { base: string; ext: string } {
  const trimmed = name.trim();
  const dot = trimmed.lastIndexOf('.');
  if (dot <= 0) return { base: trimmed, ext: '' };
  return { base: trimmed.slice(0, dot), ext: trimmed.slice(dot + 1) };
}

export type BaseNameCheck =
  | { ok: true; name: string }
  | { ok: false; error: 'empty' | 'path' | 'length' | 'chars' };

/**
 * Validate a file-name BASE typed by the user. The extension is added by the
 * caller, so a dot is rejected here; the base must fit the device's 8.3 limit
 * (8 characters, no spaces).
 */
export function validateBaseName(input: string): BaseNameCheck {
  const base = input.trim();
  if (!base) return { ok: false, error: 'empty' };
  if (/[\\/]/.test(base)) return { ok: false, error: 'path' };
  if (base.includes('.')) return { ok: false, error: 'chars' };
  if (/\s/.test(base)) return { ok: false, error: 'chars' };
  if (base.length > MAX_BASE_LEN) return { ok: false, error: 'length' };
  return { ok: true, name: base };
}

/** Capacity reported by the `sdsize` console command. */
export interface SdSizeInfo {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
}

const SIZE_UNITS: Record<string, number> = {
  B: 1,
  KB: 1024,
  MB: 1024 * 1024,
  GB: 1024 * 1024 * 1024,
};

/** "59.4 GB" → bytes, or null when the token is not a size. */
export function parseSizeToken(value: string, unit: string): number | null {
  const amount = Number(value);
  const factor = SIZE_UNITS[unit.toUpperCase()];
  if (!Number.isFinite(amount) || factor === undefined) return null;
  return Math.round(amount * factor);
}

/**
 * Parse the reply of `sdsize`:
 * `SDSIZE volume 59.4 GB used 63.7 MB free 59.3 GB (99.8% free)`.
 */
export function parseSdSize(lines: readonly string[]): SdSizeInfo | null {
  for (const line of lines) {
    const match = /^SDSIZE volume\s+([\d.]+)\s*(\w+)\s+used\s+([\d.]+)\s*(\w+)\s+free\s+([\d.]+)\s*(\w+)/i.exec(
      line.trim(),
    );
    if (!match) continue;
    const totalBytes = parseSizeToken(match[1], match[2]);
    const usedBytes = parseSizeToken(match[3], match[4]);
    const freeBytes = parseSizeToken(match[5], match[6]);
    if (totalBytes === null || usedBytes === null || freeBytes === null) return null;
    return { totalBytes, usedBytes, freeBytes };
  }
  return null;
}

/** Bytes → whole megabytes, the unit the SD card screen reports in. */
export function toMegabytes(bytes: number): number {
  return Math.round(bytes / (1024 * 1024));
}

/** Short capacity for display: `157 MB`, `59.4 GB`. */
export function formatCapacity(bytes: number, language?: string): string {
  const mb = toMegabytes(bytes);
  if (mb < 1024) return `${mb.toLocaleString(language)} MB`;
  return `${(mb / 1024).toLocaleString(language, { maximumFractionDigits: 1 })} GB`;
}

/** Root of the device volume. */
export const SD_ROOT = '0:/';

/** Normalise a device path: `0:/a/b/` → `0:/a/b`, root stays `0:/`. */
export function normalizeSdPath(path: string): string {
  const trimmed = path.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '0:') return SD_ROOT;
  return trimmed;
}

/** Segments below the root: `0:/a/b` → ['a', 'b']. */
export function sdPathSegments(path: string): string[] {
  const rest = normalizeSdPath(path).replace(/^0:\/?/, '');
  return rest ? rest.split('/').filter(Boolean) : [];
}

/** Absolute path for a child entry: `0:/a` + `b` → `0:/a/b`. */
export function sdChildPath(dir: string, name: string): string {
  const base = normalizeSdPath(dir);
  return base === SD_ROOT ? `${SD_ROOT}${name}` : `${base}/${name}`;
}

/** Parent of a path, or null at the root. */
export function sdParentPath(path: string): string | null {
  const segments = sdPathSegments(path);
  if (segments.length === 0) return null;
  segments.pop();
  return segments.length === 0 ? SD_ROOT : `${SD_ROOT}${segments.join('/')}`;
}

/** Breadcrumb from the root: `0:/a/b` → [{name:'0:', path:'0:/'}, …]. */
export function sdBreadcrumb(path: string): { name: string; path: string }[] {
  const crumbs = [{ name: '0:', path: SD_ROOT }];
  const segments = sdPathSegments(path);
  segments.forEach((name, i) => {
    crumbs.push({ name, path: `${SD_ROOT}${segments.slice(0, i + 1).join('/')}` });
  });
  return crumbs;
}

/**
 * Files offered by the server to copy to the SD card. Each folder (`banks/`…)
 * is bind-mounted on the server like `bin/`, and listed at runtime.
 */
import { checkPushName } from '../screens/sdCardHelpers';

export interface LibraryFile {
  name: string;
  /** Bytes, null when the listing does not tell. */
  size: number | null;
  /** Name of the `.txt` file that describes it, if any. */
  noteFile: string | null;
  /** Content of that file, e.g. `PFM3: 64 patches`. */
  note: string | null;
}

const baseName = (name: string) => name.slice(0, name.lastIndexOf('.')).toUpperCase();

/**
 * Files with `ext` from an nginx `autoindex_format json` listing, sorted by
 * name. Names that are not 8.3 are left out: the card cannot hold them.
 */
export function parseLibraryListing(data: unknown, ext: string): LibraryFile[] {
  if (!Array.isArray(data)) return [];
  const files: LibraryFile[] = [];
  const notes = new Map<string, string>();
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    const { name, type, size } = entry as Record<string, unknown>;
    if (typeof name !== 'string' || type !== 'file') continue;
    if (/\.txt$/i.test(name)) notes.set(baseName(name), name);
    if (!checkPushName(name, ext).ok) continue;
    files.push({ name, size: typeof size === 'number' ? size : null, noteFile: null, note: null });
  }
  for (const file of files) file.noteFile = notes.get(baseName(file.name)) ?? null;
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

function folderUrl(folder: string): string {
  return `${import.meta.env.BASE_URL}${folder}/`;
}

/** Engine named before the colon of a note: `PFM3: 64 patches` → `PFM3`. */
export function noteEngine(note: string | null): string | null {
  return /^([^:\n]+):/.exec(note ?? '')?.[1].trim() ?? null;
}

async function fetchNote(folder: string, file: LibraryFile): Promise<LibraryFile> {
  if (!file.noteFile) return file;
  try {
    const res = await fetch(`${folderUrl(folder)}${encodeURIComponent(file.noteFile)}`, {
      cache: 'no-cache',
    });
    return res.ok ? { ...file, note: (await res.text()).trim() || null } : file;
  } catch {
    return file;
  }
}

/** Files of a server folder with their notes, empty on failure. */
export async function listLibrary(folder: string, ext: string): Promise<LibraryFile[]> {
  try {
    const res = await fetch(folderUrl(folder), { cache: 'no-cache' });
    if (!res.ok) return [];
    const files = parseLibraryListing(await res.json(), ext);
    return await Promise.all(files.map((file) => fetchNote(folder, file)));
  } catch {
    return [];
  }
}

export async function fetchLibraryFile(folder: string, name: string): Promise<File> {
  const res = await fetch(`${folderUrl(folder)}${encodeURIComponent(name)}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return new File([await res.arrayBuffer()], name);
}

/**
 * Release announcements shown in the news popup. Files live in `news/` at the
 * root of the site, named `announce_DD_MM_YYYY.md` (plus
 * `_2`, `_3`… for more on the same day), and are bind-mounted on the server
 * (like `bin/`), so a new note does not need a rebuild.
 */

export interface NewsEntry {
  /** File name, e.g. `announce_11_12_2026.md`. */
  file: string;
  /** Publication date, epoch milliseconds (UTC midnight). */
  date: number;
}

const SEEN_LS_KEY = 'preenFM3_last_news_seen';

const NEWS_FILE_RE = /^announce_(\d{2})_(\d{2})_(\d{4})(?:_(\d+))?\.md$/i;

export function parseNewsDate(fileName: string): number | null {
  const match = NEWS_FILE_RE.exec(fileName);
  if (!match) return null;
  const [, day, month, year] = match;
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const time = Date.UTC(y, m - 1, d);
  return Number.isFinite(time) ? time : null;
}

/** Rank among the notes of one day; the unsuffixed file is the first. */
function newsNumber(fileName: string): number {
  return Number(NEWS_FILE_RE.exec(fileName)?.[4] ?? 1);
}

/** Newest first; files that do not match the naming scheme are ignored. */
export function sortNews(files: readonly string[]): NewsEntry[] {
  return files
    .map((file) => ({ file, date: parseNewsDate(file) }))
    .filter((entry): entry is NewsEntry => entry.date !== null)
    .sort((a, b) => b.date - a.date || newsNumber(b.file) - newsNumber(a.file));
}

/** True when the newest announcement came out after the last one closed. */
export function hasUnseenNews(entries: readonly NewsEntry[], seen: string | null): boolean {
  if (entries.length === 0) return false;
  const newest = entries[0].file;
  if (seen === null || parseNewsDate(seen) === null) return true;
  return newest !== seen && sortNews([newest, seen])[0].file === newest;
}

export function loadSeenNews(): string | null {
  try {
    return localStorage.getItem(SEEN_LS_KEY);
  } catch {
    return null;
  }
}

export function saveSeenNews(file: string): void {
  try {
    localStorage.setItem(SEEN_LS_KEY, file);
  } catch {
    /* ignore */
  }
}

export interface NewsBlock {
  type: 'heading' | 'bullet' | 'text';
  text: string;
}

export interface NewsContent {
  /** First heading of the note, empty when it does not start with one. */
  title: string;
  blocks: NewsBlock[];
}

/**
 * Minimal Markdown: headings, bullets, paragraphs and inline emphasis. Lines
 * wrapped in the source are joined back into one block.
 */
export function parseNews(markdown: string): NewsContent {
  let title = '';
  const blocks: NewsBlock[] = [];
  /** Block that the next plain line continues, if any. */
  let open: NewsBlock | null = null;

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    // Horizontal rules and code fences carry no meaning here.
    if (!line || /^([-*_])\1{2,}$/.test(line) || line.startsWith('```')) {
      open = null;
      continue;
    }

    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      if (!title && blocks.length === 0) title = inline(heading[1].trim());
      else blocks.push({ type: 'heading', text: heading[1].trim() });
      open = null;
      continue;
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    if (!bullet && open) {
      open.text += ` ${line}`;
      continue;
    }
    open = bullet ? { type: 'bullet', text: bullet[1] } : { type: 'text', text: line };
    blocks.push(open);
  }

  return { title, blocks: blocks.map((block) => ({ ...block, text: inline(block.text) })) };
}

/** Firmware version named in a title ("v1.99g"), or null. */
export function newsVersion(title: string): string | null {
  const match = /\bv?(\d+\.\d+[a-z]?)\b/i.exec(title);
  return match ? `v${match[1]}` : null;
}

function inline(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<!\w)[*_]([^*_]+)[*_](?!\w)/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

/** "11/12/2026" — locale independent, matching the file name. */
export function formatNewsDate(date: number): string {
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

function newsDirUrl(): string {
  return `${import.meta.env.BASE_URL}news/`;
}

/** File names listed by the server (nginx autoindex JSON), newest first. */
export async function listNews(): Promise<NewsEntry[]> {
  try {
    const res = await fetch(newsDirUrl(), { cache: 'no-cache' });
    if (!res.ok) return [];
    return sortNews(parseListing(await res.json()));
  } catch {
    return [];
  }
}

interface AutoindexEntry {
  name?: unknown;
  type?: unknown;
}

/** Accepts nginx `autoindex_format json` as well as a plain array of names. */
function parseListing(data: unknown): string[] {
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

export async function fetchNews(file: string): Promise<string> {
  const res = await fetch(`${newsDirUrl()}${file}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

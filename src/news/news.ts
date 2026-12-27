/**
 * Release announcements shown in the console. Files live in `news/` at the
 * root of the site, named `announce_DD_MM_YYYY.md` (plus
 * `_2`, `_3`… for more on the same day), and are bind-mounted on the server
 * (like `bin/`), so a new note does not need a rebuild.
 */

export interface NewsEntry {
  /** File name, e.g. `announce_11_12_2026.md`. */
  file: string;
  /** Publication date, epoch milliseconds (UTC midnight). */
  date: number;
  /** Markdown body, empty until fetched. */
  markdown: string;
}

/** How many announcements the console prints on load. */
export const NEWS_ON_STARTUP = 3;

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
export function sortNews(files: readonly string[]): { file: string; date: number }[] {
  return files
    .map((file) => ({ file, date: parseNewsDate(file) }))
    .filter((entry): entry is { file: string; date: number } => entry.date !== null)
    .sort((a, b) => b.date - a.date || newsNumber(b.file) - newsNumber(a.file));
}

export interface NewsLine {
  text: string;
  /** `title` lines are headings, rendered in blue. */
  level: 'title' | '';
}

/**
 * Minimal Markdown → console lines: headings, bullets, inline emphasis.
 * Blank lines become empty entries so paragraphs breathe; runs of blanks and
 * leading/trailing ones are collapsed to a single separator.
 */
export function markdownToLogLines(markdown: string): NewsLine[] {
  const lines: NewsLine[] = [];
  const blank = () => {
    if (lines.length > 0 && lines[lines.length - 1].text !== '') {
      lines.push({ text: '', level: '' });
    }
  };

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      blank();
      continue;
    }
    // Horizontal rules and code fences carry no meaning in a log line.
    if (/^([-*_])\1{2,}$/.test(line) || line.startsWith('```')) continue;

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blank();
      lines.push({ text: heading[2].trim(), level: 'title' });
      blank();
      continue;
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    const text = bullet ? `• ${bullet[1]}` : line;
    lines.push({ text: inline(text), level: '' });
  }

  while (lines.length > 0 && lines[lines.length - 1].text === '') lines.pop();
  return lines;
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
export async function listNews(): Promise<{ file: string; date: number }[]> {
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

/** The newest announcements, with their Markdown loaded. */
export async function loadLatestNews(count = NEWS_ON_STARTUP): Promise<NewsEntry[]> {
  const files = (await listNews()).slice(0, count);
  const loaded: NewsEntry[] = [];
  for (const { file, date } of files) {
    try {
      loaded.push({ file, date, markdown: await fetchNews(file) });
    } catch {
      /* skip an unreadable announcement */
    }
  }
  return loaded;
}

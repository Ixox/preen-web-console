/** First console version whose firmware answers `rblock`. */
export const BLOCK_READ_MIN_VERSION = 13;
/**
 * Bytes per `rblock`. macOS holds about 1 KB and Chrome's PARMRK flag doubles
 * every 0xFF, so the whole reply must stay under that even if it is all 0xFF.
 */
export const BLOCK_READ_BYTES = 448;

/**
 * How downloads run: `stream` (`pull`, `firmware dump`), `blocks` (`rblock`),
 * or `unsafe`: streaming where data gets lost, as the firmware has no `rblock`.
 */
export type DownloadMode = 'stream' | 'blocks' | 'unsafe';

interface BrowserInfo {
  /** Only Chromium browsers expose it, which rules out Firefox. */
  userAgentData?: { platform?: string };
}

/** Chromium on macOS loses serial data: see doc/block_read_protocol.md. */
export function losesSerialData(nav: unknown): boolean {
  return (nav as BrowserInfo | undefined)?.userAgentData?.platform === 'macOS';
}

export function chooseDownloadMode(
  consoleVersion: number | null,
  lossy: boolean,
  forced: boolean,
): DownloadMode {
  const supported = consoleVersion !== null && consoleVersion >= BLOCK_READ_MIN_VERSION;
  if (supported && (lossy || forced)) return 'blocks';
  return lossy ? 'unsafe' : 'stream';
}

export interface BlockHeader {
  offset: number;
  count: number;
  total: number;
  crc: string;
}

/** Parse `B <offset> <count> <total> <crc>`. */
export function parseBlockHeader(line: string): BlockHeader | null {
  const match = /^B (\d+) (\d+) (\d+) ([0-9A-F]{8})$/.exec(line);
  if (!match) return null;
  return {
    offset: Number(match[1]),
    count: Number(match[2]),
    total: Number(match[3]),
    crc: match[4],
  };
}

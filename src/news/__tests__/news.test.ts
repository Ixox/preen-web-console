import { describe, expect, it } from 'vitest';
import {
  formatNewsDate,
  hasUnseenNews,
  newsVersion,
  parseNews,
  parseNewsDate,
  sortNews,
} from '../news';

describe('parseNewsDate', () => {
  it('parses announce_DD_MM_YYYY.md', () => {
    expect(parseNewsDate('announce_11_12_2026.md')).toBe(Date.UTC(2026, 11, 11));
  });

  it('is case insensitive on the extension', () => {
    expect(parseNewsDate('announce_01_02_2026.MD')).toBe(Date.UTC(2026, 1, 1));
  });

  it('rejects other names and impossible months', () => {
    expect(parseNewsDate('news.md')).toBeNull();
    expect(parseNewsDate('announce_11_13_2026.md')).toBeNull();
    expect(parseNewsDate('announce_1_12_2026.md')).toBeNull();
  });
});

describe('sortNews', () => {
  it('puts the newest first and ignores unmatched files', () => {
    expect(
      sortNews([
        'announce_09_12_2026.md',
        'announce_11_12_2026.md',
        'readme.txt',
        'announce_01_12_2026.md',
      ]).map((entry) => entry.file),
    ).toEqual([
      'announce_11_12_2026.md',
      'announce_09_12_2026.md',
      'announce_01_12_2026.md',
    ]);
  });

  it('orders the notes of one day by their number', () => {
    expect(
      sortNews([
        'announce_11_12_2026_2.md',
        'announce_11_12_2026.md',
        'announce_11_12_2026_10.md',
      ]).map((e) => e.file),
    ).toEqual([
      'announce_11_12_2026_10.md',
      'announce_11_12_2026_2.md',
      'announce_11_12_2026.md',
    ]);
  });

  it('sorts across years', () => {
    expect(
      sortNews(['announce_31_12_2025.md', 'announce_01_01_2026.md']).map((e) => e.file),
    ).toEqual(['announce_01_01_2026.md', 'announce_31_12_2025.md']);
  });
});

describe('formatNewsDate', () => {
  it('renders DD/MM/YYYY in UTC', () => {
    expect(formatNewsDate(Date.UTC(2026, 11, 11))).toBe('11/12/2026');
    expect(formatNewsDate(Date.UTC(2026, 0, 5))).toBe('05/01/2026');
  });
});

describe('hasUnseenNews', () => {
  const entries = sortNews(['announce_11_12_2026.md', 'announce_01_01_2027.md']);

  it('is true on a first visit', () => {
    expect(hasUnseenNews(entries, null)).toBe(true);
    expect(hasUnseenNews(entries, 'garbage')).toBe(true);
  });

  it('is true when a newer note was added', () => {
    expect(hasUnseenNews(entries, 'announce_11_12_2026.md')).toBe(true);
    expect(
      hasUnseenNews(sortNews(['announce_01_01_2027.md', 'announce_01_01_2027_2.md']), 'announce_01_01_2027.md'),
    ).toBe(true);
  });

  it('is false once the newest was seen, even if it is removed later', () => {
    expect(hasUnseenNews(entries, 'announce_01_01_2027.md')).toBe(false);
    expect(hasUnseenNews(entries, 'announce_02_01_2027.md')).toBe(false);
  });

  it('is false without any news', () => {
    expect(hasUnseenNews([], null)).toBe(false);
  });
});

describe('parseNews', () => {
  it('takes the first heading as title and keeps the others', () => {
    expect(parseNews('# News\n\nIntro\n\n### Section\n- item')).toEqual({
      title: 'News',
      blocks: [
        { type: 'text', text: 'Intro' },
        { type: 'heading', text: 'Section' },
        { type: 'bullet', text: 'item' },
      ],
    });
  });

  it('joins wrapped lines, and splits on blank lines and bullets', () => {
    expect(parseNews('- one\n  more\n- two\n\nlast\nline').blocks).toEqual([
      { type: 'bullet', text: 'one more' },
      { type: 'bullet', text: 'two' },
      { type: 'text', text: 'last line' },
    ]);
  });

  it('strips inline markup, across wrapped lines too', () => {
    expect(parseNews('**bold\nword** `code` [site](https://x.org)').blocks).toEqual([
      { type: 'text', text: 'bold word code site (https://x.org)' },
    ]);
  });

  it('drops rules and code fences, and accepts CRLF', () => {
    expect(parseNews('a\r\n---\r\n```\r\nb').blocks).toEqual([
      { type: 'text', text: 'a' },
      { type: 'text', text: 'b' },
    ]);
  });
});

describe('newsVersion', () => {
  it('finds the firmware version', () => {
    expect(newsVersion('preenFM3 firmware v1.99g')).toBe('v1.99g');
    expect(newsVersion('preenFM3 — version 1.99 (v2.00 Beta)')).toBe('v1.99');
    expect(newsVersion('Hello')).toBeNull();
  });
});

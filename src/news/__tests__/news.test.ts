import { describe, expect, it } from 'vitest';
import { formatNewsDate, markdownToLogLines, parseNewsDate, sortNews } from '../news';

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

describe('markdownToLogLines', () => {
  it('turns headings into title lines', () => {
    expect(markdownToLogLines('# News')).toEqual([{ text: 'News', level: 'title' }]);
  });

  it('keeps bullets as bulleted lines', () => {
    expect(markdownToLogLines('- one\n* two')).toEqual([
      { text: '• one', level: '' },
      { text: '• two', level: '' },
    ]);
  });

  it('keeps one blank line between blocks, drops rules and fences', () => {
    expect(markdownToLogLines('a\n\n\n---\n```\nb\n```')).toEqual([
      { text: 'a', level: '' },
      { text: '', level: '' },
      { text: 'b', level: '' },
    ]);
  });

  it('surrounds headings with a single blank line', () => {
    expect(markdownToLogLines('intro\n\n## Section\n\n- one')).toEqual([
      { text: 'intro', level: '' },
      { text: '', level: '' },
      { text: 'Section', level: 'title' },
      { text: '', level: '' },
      { text: '• one', level: '' },
    ]);
  });

  it('adds the blank lines even when the file has none around a heading', () => {
    expect(markdownToLogLines('intro\n## Section\nbody')).toEqual([
      { text: 'intro', level: '' },
      { text: '', level: '' },
      { text: 'Section', level: 'title' },
      { text: '', level: '' },
      { text: 'body', level: '' },
    ]);
  });

  it('never starts or ends with a blank line', () => {
    const lines = markdownToLogLines('\n\n# Title\n\nbody\n\n');
    expect(lines[0].text).toBe('Title');
    expect(lines[lines.length - 1].text).toBe('body');
  });

  it('strips inline emphasis and code ticks', () => {
    expect(markdownToLogLines('**bold** and `code`')).toEqual([
      { text: 'bold and code', level: '' },
    ]);
  });

  it('flattens links to "label (url)"', () => {
    expect(markdownToLogLines('[docs](https://x.test)')).toEqual([
      { text: 'docs (https://x.test)', level: '' },
    ]);
  });
});

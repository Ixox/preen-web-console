import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLibraryFile, listLibrary, noteEngine, parseLibraryListing } from '../serverLibrary';

const file = (name: string, size = 131072) => ({ name, type: 'file', size });

afterEach(() => vi.unstubAllGlobals());

describe('parseLibraryListing', () => {
  it('keeps the files with the extension, sorted', () => {
    const data = [file('PADS.BNK'), file('bass.bnk', 10), file('README.TXT'), { name: 'OLD.BNK', type: 'directory' }];
    expect(parseLibraryListing(data, '.bnk')).toEqual([
      { name: 'bass.bnk', size: 10, noteFile: null, note: null },
      { name: 'PADS.BNK', size: 131072, noteFile: null, note: null },
    ]);
  });

  it('finds the note of a file whatever the case', () => {
    const [drums, pads] = parseLibraryListing(
      [file('PADS.BNK'), file('DRUMS.BNK'), file('drums.txt', 16), file('OTHER.txt', 3)],
      '.bnk',
    );
    expect(drums.noteFile).toBe('drums.txt');
    expect(pads.noteFile).toBeNull();
  });

  it('leaves out the names that the card cannot hold', () => {
    expect(parseLibraryListing([file('JT8000B_old.BNK'), file('A B.BNK')], '.bnk')).toEqual([]);
  });

  it('ignores anything that is not a listing', () => {
    for (const data of [null, {}, 'x', [null, 3]]) expect(parseLibraryListing(data, '.bnk')).toEqual([]);
  });
});

describe('noteEngine', () => {
  it('reads the name before the colon', () => {
    expect(noteEngine('PFM3: 64 patches')).toBe('PFM3');
    expect(noteEngine('Just a text')).toBeNull();
    expect(noteEngine('Just a text\nlater: x')).toBeNull();
    expect(noteEngine(null)).toBeNull();
  });
});

describe('listLibrary and fetchLibraryFile', () => {
  it('returns an empty list when the folder is not served', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 200 }));
    expect(await listLibrary('banks', '.bnk')).toEqual([]);
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    expect(await listLibrary('banks', '.bnk')).toEqual([]);
  });

  it('reads the notes, and ignores one that fails', async () => {
    const listing = ['A.BNK', 'A.txt', 'B.BNK', 'B.txt'].map((name) => file(name));
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/')) return Response.json(listing);
      if (url.endsWith('A.txt')) return new Response('909: 18 patches\n');
      return new Response('', { status: 404 });
    });
    const files = await listLibrary('banks', '.bnk');
    expect(files.map((f) => f.note)).toEqual(['909: 18 patches', null]);
  });

  it('downloads a file, and reports an HTTP error', async () => {
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array([1, 2, 3])));
    const got = await fetchLibraryFile('banks', 'PADS.BNK');
    expect([got.name, got.size]).toEqual(['PADS.BNK', 3]);
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    await expect(fetchLibraryFile('banks', 'PADS.BNK')).rejects.toThrow('HTTP 404');
  });
});

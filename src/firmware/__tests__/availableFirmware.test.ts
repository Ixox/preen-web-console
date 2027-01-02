import { describe, expect, it } from 'vitest';
import {
  formatFirmwareDate,
  formatFirmwareLabel,
  formatFirmwareVersion,
  isMinimalFirmware,
  isNewerVersion,
  parseFirmwareVersion,
  parseFirmwareEntries,
  parseBootloaderFile,
  parseFirmwareFile,
  parseFirmwareListing,
  pickLatestBootloader,
  pickLatestFirmware,
  pickLatestSmallFirmware,
  shouldOfferFirmware,
} from '../availableFirmware';

describe('parseFirmwareFile', () => {
  it('parses a release image', () => {
    expect(parseFirmwareFile('p3_1_99.bin')).toEqual({ file: 'p3_1_99.bin', major: 1, minor: 99, revision: '' });
  });

  it('is case insensitive', () => {
    expect(parseFirmwareFile('P3_2_4.BIN')).toEqual({ file: 'P3_2_4.BIN', major: 2, minor: 4, revision: '' });
  });

  it('parses a revision letter, lowercased', () => {
    expect(parseFirmwareFile('P3_1_99C.bin')).toEqual({
      file: 'P3_1_99C.bin',
      major: 1,
      minor: 99,
      revision: 'c',
    });
  });

  it('rejects bootloader images', () => {
    expect(parseFirmwareFile('p3_boot_1_10.bin')).toBeNull();
  });

  it('rejects anything that is not a p3 release', () => {
    expect(parseFirmwareFile('firmware.bin')).toBeNull();
    expect(parseFirmwareFile('p3_1_99.txt')).toBeNull();
    expect(parseFirmwareFile('p3_1.bin')).toBeNull();
    expect(parseFirmwareFile('p3_1_99 (1).bin')).toBeNull();
  });
});

describe('parseBootloaderFile', () => {
  it('parses a bootloader image', () => {
    expect(parseBootloaderFile('p3_boot_1_10.bin')).toEqual({
      file: 'p3_boot_1_10.bin',
      major: 1,
      minor: 10,
      revision: '',
    });
  });

  it('rejects application firmware', () => {
    expect(parseBootloaderFile('p3_1_99.bin')).toBeNull();
    expect(parseBootloaderFile('p3_boot.bin')).toBeNull();
  });
});

describe('pickLatestFirmware', () => {
  it('returns null when nothing matches', () => {
    expect(pickLatestFirmware([])).toBeNull();
    expect(pickLatestFirmware(['p3_boot_1_10.bin', 'readme.txt'])).toBeNull();
  });

  it('picks the highest version', () => {
    expect(pickLatestFirmware(['p3_1_99.bin', 'p3_1_10.bin', 'p3_2_0.bin'])?.file).toBe(
      'p3_2_0.bin',
    );
  });

  it('compares minors numerically, not as text', () => {
    expect(pickLatestFirmware(['p3_1_99.bin', 'p3_1_100.bin'])?.file).toBe('p3_1_100.bin');
  });

  it('ranks revision letters between two minors', () => {
    expect(pickLatestFirmware(['p3_1_99b.bin', 'p3_1_99.bin'])?.file).toBe('p3_1_99b.bin');
    expect(pickLatestFirmware(['p3_1_99b.bin', 'P3_1_99C.bin'])?.file).toBe('P3_1_99C.bin');
    expect(pickLatestFirmware(['p3_1_99c.bin', 'p3_1_100.bin'])?.file).toBe('p3_1_100.bin');
  });

  it('ignores bootloader images even when their version is higher', () => {
    expect(pickLatestFirmware(['p3_1_99.bin', 'p3_boot_9_9.bin'])?.file).toBe('p3_1_99.bin');
  });
});

describe('pickLatestSmallFirmware', () => {
  it('picks the highest _small version only', () => {
    const names = ['p3_1_99b_small.bin', 'P3_1_99_small.bin', 'p3_2_0.bin', 'p3_boot_9_9.bin'];
    expect(pickLatestSmallFirmware(names)?.file).toBe('p3_1_99b_small.bin');
  });

  it('returns null without a _small image', () => {
    expect(pickLatestSmallFirmware(['p3_1_99.bin', 'p3_firmware_min.bin'])).toBeNull();
  });

  it('is never offered as a regular firmware', () => {
    expect(pickLatestFirmware(['p3_1_99_small.bin'])).toBeNull();
  });
});

describe('pickLatestBootloader', () => {
  it('returns null when nothing matches', () => {
    expect(pickLatestBootloader([])).toBeNull();
    expect(pickLatestBootloader(['p3_1_99.bin', 'readme.txt'])).toBeNull();
  });

  it('picks the highest bootloader version', () => {
    expect(pickLatestBootloader(['p3_boot_1_10.bin', 'p3_boot_1_9.bin'])?.file).toBe(
      'p3_boot_1_10.bin',
    );
  });

  it('ignores application firmware', () => {
    expect(pickLatestBootloader(['p3_boot_1_10.bin', 'p3_9_9.bin'])?.file).toBe(
      'p3_boot_1_10.bin',
    );
  });
});

describe('formatFirmwareVersion', () => {
  it('keeps the revision letter', () => {
    expect(formatFirmwareVersion(parseFirmwareFile('p3_1_99b.bin')!)).toBe('1.99b');
  });

  it('renders major.minor', () => {
    expect(formatFirmwareVersion({ file: 'p3_1_99.bin', major: 1, minor: 99, revision: '' })).toBe('1.99');
    expect(formatFirmwareVersion({ file: 'p3_2_0.bin', major: 2, minor: 0, revision: '' })).toBe('2.0');
  });
});

describe('parseFirmwareListing', () => {
  it('reads an nginx autoindex listing', () => {
    expect(
      parseFirmwareListing([
        { name: 'p3_1_99.bin', type: 'file', size: 1263724 },
        { name: 'sub', type: 'directory' },
      ]),
    ).toEqual(['p3_1_99.bin']);
  });

  it('reads a plain array of names', () => {
    expect(parseFirmwareListing(['p3_1_99.bin', 'p3_1_98.bin'])).toEqual([
      'p3_1_99.bin',
      'p3_1_98.bin',
    ]);
  });

  it('survives anything else', () => {
    expect(parseFirmwareListing(null)).toEqual([]);
    expect(parseFirmwareListing({ name: 'x' })).toEqual([]);
    expect(parseFirmwareListing([null, 42, { size: 1 }])).toEqual([]);
  });
});

describe('parseFirmwareEntries', () => {
  it('keeps the nginx modification date', () => {
    expect(
      parseFirmwareEntries([
        { name: 'p3_1_99.bin', type: 'file', mtime: 'Sat, 12 Dec 2026 10:00:00 GMT' },
      ]),
    ).toEqual([{ name: 'p3_1_99.bin', mtime: Date.parse('Sat, 12 Dec 2026 10:00:00 GMT') }]);
  });

  it('reports a missing or unparsable date as null', () => {
    expect(parseFirmwareEntries(['p3_1_99.bin'])).toEqual([
      { name: 'p3_1_99.bin', mtime: null },
    ]);
    expect(parseFirmwareEntries([{ name: 'a.bin', mtime: 'nope' }])).toEqual([
      { name: 'a.bin', mtime: null },
    ]);
  });
});

describe('formatFirmwareDate', () => {
  const mtime = Date.UTC(2026, 11, 12, 10, 0, 0);

  it('renders a localised long date', () => {
    expect(formatFirmwareDate(mtime, 'fr')).toBe('12 décembre 2026');
    expect(formatFirmwareDate(mtime, 'en')).toBe('December 12, 2026');
  });

  it('returns null without a date', () => {
    expect(formatFirmwareDate(null, 'en')).toBeNull();
    expect(formatFirmwareDate(undefined, 'en')).toBeNull();
  });
});

describe('formatFirmwareLabel', () => {
  it('appends the date in parentheses', () => {
    expect(
      formatFirmwareLabel(
        { file: 'p3_1_99.bin', major: 1, minor: 99, revision: '', mtime: Date.UTC(2026, 11, 12, 10) },
        'fr',
      ),
    ).toBe('1.99 (12 décembre 2026)');
  });

  it('falls back to the bare version without a date', () => {
    expect(formatFirmwareLabel({ file: 'p3_1_99.bin', major: 1, minor: 99, revision: '' }, 'fr')).toBe('1.99');
  });
});

describe('parseFirmwareVersion', () => {
  it('reads what the device reports', () => {
    expect(parseFirmwareVersion('v1.99g')).toEqual({ major: 1, minor: 99, revision: 'g' });
    expect(parseFirmwareVersion('2.10')).toEqual({ major: 2, minor: 10, revision: '' });
    expect(parseFirmwareVersion('v1.99G small')).toEqual({ major: 1, minor: 99, revision: 'g' });
  });

  it('returns null for anything else', () => {
    expect(parseFirmwareVersion('')).toBeNull();
    expect(parseFirmwareVersion('unknown')).toBeNull();
    expect(parseFirmwareVersion('v1.99beta')).toBeNull();
  });
});

describe('isNewerVersion', () => {
  const v = (text: string) => parseFirmwareVersion(text)!;

  it('compares major, minor, then revision', () => {
    expect(isNewerVersion(v('2.0'), v('1.99g'))).toBe(true);
    expect(isNewerVersion(v('1.100'), v('1.99g'))).toBe(true);
    expect(isNewerVersion(v('1.99g'), v('1.99f'))).toBe(true);
    expect(isNewerVersion(v('1.99a'), v('1.99'))).toBe(true);
  });

  it('is false for the same or an older version', () => {
    expect(isNewerVersion(v('1.99g'), v('1.99g'))).toBe(false);
    expect(isNewerVersion(v('1.99f'), v('1.99g'))).toBe(false);
  });
});

describe('isMinimalFirmware', () => {
  it('is true when BYOS is the only engine in use', () => {
    expect(isMinimalFirmware(Array(6).fill('BYOS'))).toBe(true);
  });

  it('is false with any other engine, or before the presets are known', () => {
    expect(isMinimalFirmware(['BYOS', 'PFM3', 'BYOS'])).toBe(false);
    expect(isMinimalFirmware([])).toBe(false);
  });
});

describe('shouldOfferFirmware', () => {
  const latest = { major: 1, minor: 99, revision: 'g' };
  const full = Array(6).fill('PFM3');
  const minimal = Array(6).fill('BYOS');

  it('offers a later version only', () => {
    expect(shouldOfferFirmware(latest, 'v1.99f', full)).toBe(true);
    expect(shouldOfferFirmware(latest, 'v1.99g', full)).toBe(false);
    expect(shouldOfferFirmware(latest, 'unknown', full)).toBe(false);
  });

  it('offers the full firmware to a minimal one of the same version', () => {
    expect(shouldOfferFirmware(latest, 'v1.99g', minimal)).toBe(true);
  });
});

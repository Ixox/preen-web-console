import { describe, expect, it } from 'vitest';
import {
  formatFirmwareDate,
  formatFirmwareLabel,
  formatFirmwareVersion,
  parseFirmwareEntries,
  parseBootloaderFile,
  parseFirmwareFile,
  parseFirmwareListing,
  pickLatestBootloader,
  pickLatestFirmware,
} from '../availableFirmware';

describe('parseFirmwareFile', () => {
  it('parses a release image', () => {
    expect(parseFirmwareFile('p3_1_99.bin')).toEqual({ file: 'p3_1_99.bin', major: 1, minor: 99 });
  });

  it('is case insensitive', () => {
    expect(parseFirmwareFile('P3_2_4.BIN')).toEqual({ file: 'P3_2_4.BIN', major: 2, minor: 4 });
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

  it('ignores bootloader images even when their version is higher', () => {
    expect(pickLatestFirmware(['p3_1_99.bin', 'p3_boot_9_9.bin'])?.file).toBe('p3_1_99.bin');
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
  it('renders major.minor', () => {
    expect(formatFirmwareVersion({ file: 'p3_1_99.bin', major: 1, minor: 99 })).toBe('1.99');
    expect(formatFirmwareVersion({ file: 'p3_2_0.bin', major: 2, minor: 0 })).toBe('2.0');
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
        { file: 'p3_1_99.bin', major: 1, minor: 99, mtime: Date.UTC(2026, 11, 12, 10) },
        'fr',
      ),
    ).toBe('1.99 (12 décembre 2026)');
  });

  it('falls back to the bare version without a date', () => {
    expect(formatFirmwareLabel({ file: 'p3_1_99.bin', major: 1, minor: 99 }, 'fr')).toBe('1.99');
  });
});

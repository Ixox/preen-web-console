import { describe, expect, it } from 'vitest';
import { applySdBenchEvent, emptySdBenchSummary, parseSdBenchLine } from '../sdBench';

describe('parseSdBenchLine', () => {
  it('reads the start line', () => {
    expect(
      parseSdBenchLine('SDBENCH start: 3072 KB, chunk 4.0 KB, file 0:/SB3F2A1C.BIN'),
    ).toEqual({ kind: 'start', totalKb: 3072, chunkKb: 4, file: '0:/SB3F2A1C.BIN' });
  });

  it('reads a write progress line', () => {
    expect(parseSdBenchLine('W 128 KB/3072 KB in 118 ms (1085 KB/s)')).toEqual({
      kind: 'progress',
      dir: 'write',
      doneKb: 128,
      totalKb: 3072,
      ms: 118,
      rateKb: 1085,
    });
  });

  it('reads a read progress line with the vs-write delta', () => {
    expect(parseSdBenchLine('R 3072 KB/3072 KB in 2540 ms (1209 KB/s, +96 vs write)')).toEqual({
      kind: 'progress',
      dir: 'read',
      doneKb: 3072,
      totalKb: 3072,
      ms: 2540,
      rateKb: 1209,
      vsWrite: 96,
    });
  });

  it('reads a negative vs-write delta', () => {
    expect(
      parseSdBenchLine('R 128 KB/3072 KB in 140 ms (900 KB/s, -12 vs write)')?.kind,
    ).toBe('progress');
    const event = parseSdBenchLine('R 128 KB/3072 KB in 140 ms (900 KB/s, -12 vs write)');
    expect(event && 'vsWrite' in event ? event.vsWrite : null).toBe(-12);
  });

  it('reads the per-pass summary lines', () => {
    expect(parseSdBenchLine('SDBENCH write 3072 KB in 2760 ms (1113 KB/s)')).toEqual({
      kind: 'phase',
      dir: 'write',
      kb: 3072,
      ms: 2760,
      rateKb: 1113,
    });
    expect(parseSdBenchLine('SDBENCH read 3072 KB in 2540 ms (1209 KB/s)')?.kind).toBe('phase');
  });

  it('reads the read summary with its vs-write delta', () => {
    expect(parseSdBenchLine('SDBENCH read 3072 KB in 2540 ms (1209 KB/s, +96 vs write)')).toEqual({
      kind: 'phase',
      dir: 'read',
      kb: 3072,
      ms: 2540,
      rateKb: 1209,
      vsWrite: 96,
    });
  });

  it('reads the crc line', () => {
    expect(parseSdBenchLine('SDBENCH crc ok, chunk 4.0 KB')).toEqual({
      kind: 'crc',
      ok: true,
      chunkKb: 4,
    });
  });

  it('reads the worst-chunk line', () => {
    expect(
      parseSdBenchLine(
        'SDBENCH worst chunk: write 9 ms, read 7 ms; slow chunks (>=40 ms): 0 write, 2 read',
      ),
    ).toEqual({ kind: 'worst', writeMs: 9, readMs: 7, slowWrite: 0, slowRead: 2 });
  });

  it('turns an ERR line into an error event', () => {
    expect(parseSdBenchLine('ERR open fr=5')).toEqual({ kind: 'error', message: 'ERR open fr=5' });
    expect(parseSdBenchLine('ERR busy')?.kind).toBe('error');
  });

  it('ignores everything else', () => {
    expect(parseSdBenchLine('OK')).toBeNull();
    expect(parseSdBenchLine('')).toBeNull();
    expect(parseSdBenchLine('SDBENCH scan 0 ms')).toBeNull();
  });
});

describe('applySdBenchEvent', () => {
  it('accumulates rates, crc, chunk and worst chunk', () => {
    let summary = emptySdBenchSummary();
    const lines = [
      'SDBENCH start: 3072 KB, chunk 4.0 KB, file 0:/SB3F2A1C.BIN',
      'SDBENCH write 3072 KB in 2760 ms (1113 KB/s)',
      'R 3072 KB/3072 KB in 2540 ms (1209 KB/s, +96 vs write)',
      'SDBENCH read 3072 KB in 2540 ms (1209 KB/s)',
      'SDBENCH crc ok, chunk 4.0 KB',
      'SDBENCH worst chunk: write 9 ms, read 7 ms; slow chunks (>=40 ms): 0 write, 0 read',
    ];
    for (const line of lines) {
      const event = parseSdBenchLine(line);
      if (event && event.kind !== 'error') summary = applySdBenchEvent(summary, event);
    }

    expect(summary.writeRateKb).toBe(1113);
    expect(summary.readRateKb).toBe(1209);
    expect(summary.vsWrite).toBe(96);
    expect(summary.crcOk).toBe(true);
    expect(summary.chunkKb).toBe(4);
    expect(summary.worst?.writeMs).toBe(9);
    expect(summary.worst?.slowRead).toBe(0);
  });

  it('keeps the delta from a negative read summary', () => {
    let summary = emptySdBenchSummary();
    for (const line of [
      'SDBENCH write 3072 KB in 2760 ms (1113 KB/s)',
      'SDBENCH read 3072 KB in 3300 ms (929 KB/s, -184 vs write)',
    ]) {
      const event = parseSdBenchLine(line);
      if (event && event.kind !== 'error') summary = applySdBenchEvent(summary, event);
    }
    expect(summary.readRateKb).toBe(929);
    expect(summary.vsWrite).toBe(-184);
  });
});

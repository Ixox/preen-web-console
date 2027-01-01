import { describe, expect, it } from 'vitest';
import { engineLogo } from '../engineLogos';

describe('engineLogo', () => {
  it('has a different logo for each engine', () => {
    const logos = ['PFM3', 'WAVE', 'SAMP', 'YDX7', 'R909', 'B303', 'JP8K'].map(engineLogo);
    expect(logos.every(Boolean)).toBe(true);
    expect(new Set(logos).size).toBe(7);
  });

  it('accepts the legacy engine names', () => {
    expect(engineLogo('PSAM')).toBe(engineLogo('SAMP'));
  });

  it('accepts the names used in the bank descriptions', () => {
    for (const [name, field] of [
      ['909', 'R909'],
      ['TB-303', 'B303'],
      ['DX7', 'YDX7'],
      ['JT8000', 'JP8K'],
      ['JT-8000', 'JP8K'],
      ['preenWave', 'WAVE'],
      ['preenFM3', 'PFM3'],
    ]) {
      expect(engineLogo(name)).toBe(engineLogo(field));
    }
  });

  it('returns null without a logo', () => {
    for (const field of ['BYOS', '', null, undefined]) expect(engineLogo(field)).toBeNull();
  });
});

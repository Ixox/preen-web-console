import { normalizeEngine } from './tabs';
import b303 from '../assets/engines/b303.svg';
import jp8k from '../assets/engines/jp8k.svg';
import pfm3 from '../assets/engines/pfm3.svg';
import r909 from '../assets/engines/r909.svg';
import samp from '../assets/engines/samp.svg';
import wave from '../assets/engines/wave.svg';
import ydx7 from '../assets/engines/ydx7.svg';

/** Logos by engine name, as reported in the preset `field`. */
const ENGINE_LOGOS: Record<string, string> = {
  B303: b303,
  JP8K: jp8k,
  PFM3: pfm3,
  R909: r909,
  SAMP: samp,
  WAVE: wave,
  YDX7: ydx7,
};

/** Names used in the bank descriptions, without their punctuation. */
const LOGO_ALIASES: Record<string, string> = {
  '303': 'B303',
  TB303: 'B303',
  '909': 'R909',
  TR909: 'R909',
  DX7: 'YDX7',
  JP8000: 'JP8K',
  JT8000: 'JP8K',
};

/** Logo of a preset `field`, or `null` for an engine without one. */
export function engineLogo(field?: string | null): string | null {
  const name = field?.toUpperCase().replace(/[^A-Z0-9]/g, '') ?? '';
  const engine = normalizeEngine(field) ?? LOGO_ALIASES[name] ?? name;
  return ENGINE_LOGOS[engine] ?? null;
}

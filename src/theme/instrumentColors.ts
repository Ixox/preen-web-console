/**
 * Default colours of the six instruments on the preenfm3 screen. The synth lets
 * the user change them, but the console protocol does not report them yet.
 */
const INSTRUMENT_COLORS = [
  { background: '#4a59ef', text: '#ffffff' },
  { background: '#31cbce', text: '#000000' },
  { background: '#398e39', text: '#000000' },
  { background: '#ce7518', text: '#000000' },
  { background: '#c64539', text: '#000000' },
  { background: '#e730ce', text: '#000000' },
] as const;

/** Colour of instrument `num` (1-6). */
export function instrumentColor(num: number): { background: string; text: string } {
  return INSTRUMENT_COLORS[num - 1] ?? INSTRUMENT_COLORS[0];
}

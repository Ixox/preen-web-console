export type AppScreen =
  | 'preenfm3'
  | 'banks'
  | 'user'
  | 'patch'
  | 'modulations'
  | 'arp'
  | 'samples'
  | 'rompler'
  | 'wavetable'
  | 'effects'
  | 'tools';

export type EngineId = 'PFM3' | 'SAMP' | 'WAVE';

/** Engine assumed when no preset field is available (e.g. MIDI mode). */
export const DEFAULT_ENGINE: EngineId = 'PFM3';

export interface TabMeta {
  id: AppScreen;
  labelKey: string;
  /** Always visible, regardless of engine (the Preenfm3 console). */
  always?: boolean;
  /** Only available in MIDI mode (hidden in console mode). */
  midiOnly?: boolean;
  /** Only available in console mode once connected (hidden in MIDI mode). */
  consoleOnly?: boolean;
  /** Rendered on the right of the bar, next to the hamburger menu. */
  alignRight?: boolean;
  /** Uses the starfield "plunge" movement. */
  plunge?: boolean;
  /** Stays mounted across tab switches to preserve state. */
  keepMounted?: boolean;
}

/** Order in which tabs are displayed. */
export const TAB_ORDER: AppScreen[] = [
  'preenfm3',
  'banks',
  'patch',
  'modulations',
  'arp',
  'user',
  'samples',
  'rompler',
  'wavetable',
  'tools',
];

export const TAB_META: Record<AppScreen, TabMeta> = {
  preenfm3: { id: 'preenfm3', labelKey: 'nav.preenfm3', always: true },
  banks: { id: 'banks', labelKey: 'nav.banks', consoleOnly: true, alignRight: true },
  user: { id: 'user', labelKey: 'nav.user' },
  patch: { id: 'patch', labelKey: 'nav.patch', plunge: true },
  modulations: { id: 'modulations', labelKey: 'nav.modulations', plunge: true },
  arp: { id: 'arp', labelKey: 'nav.arp', plunge: true },
  samples: { id: 'samples', labelKey: 'nav.manage' },
  rompler: { id: 'rompler', labelKey: 'nav.edit' },
  wavetable: { id: 'wavetable', labelKey: 'nav.wavetable' },
  effects: { id: 'effects', labelKey: 'nav.effects' },
  tools: { id: 'tools', labelKey: 'nav.tools', midiOnly: true, keepMounted: true },
};

/**
 * Engine → tabs association. This is the single place to edit which tabs are
 * shown for each instrument engine. Add a new engine by adding an entry here
 * (and an `EngineId` above). Add a new tab by adding it to `TAB_ORDER` and
 * `TAB_META`, then referencing it in the relevant engine arrays.
 */
export const ENGINE_TABS: Record<EngineId, AppScreen[]> = {
  PFM3: ['patch', 'modulations', 'arp', 'user'],
  SAMP: ['samples', 'rompler'],
  WAVE: ['wavetable'],
};

/**
 * Legacy engine names still reported by older firmware builds, or by builds
 * that report the descriptor key instead of its display name. They map onto
 * the current engine id so the tabs keep working after a rename.
 */
const ENGINE_ALIASES: Record<string, EngineId> = {
  PSAM: 'SAMP',
  ROMP: 'SAMP',
  PREENSAMP: 'SAMP',
  PREENSAMPLER: 'SAMP',
  SAMPLER: 'SAMP',
  PREENWAVE: 'WAVE',
  PREENFM3: 'PFM3',
  PREENFM: 'PFM3',
};

/** Normalize a preset `field` value into a known engine id, or `null`. */
export function normalizeEngine(field?: string | null): EngineId | null {
  const engine = field?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!engine) return null;
  if (engine in ENGINE_TABS) return engine as EngineId;
  if (engine in ENGINE_ALIASES) return ENGINE_ALIASES[engine];
  // Some builds report a truncated or suffixed name ("SAMP1", "PREENSAMP"):
  // fall back to the longest known name that prefixes it.
  const known: Record<string, EngineId> = {
    ...ENGINE_ALIASES,
    PFM3: 'PFM3',
    SAMP: 'SAMP',
    WAVE: 'WAVE',
  };
  let best: EngineId | null = null;
  let bestLen = 0;
  for (const [name, id] of Object.entries(known)) {
    if (engine.startsWith(name) && name.length > bestLen) {
      best = id;
      bestLen = name.length;
    }
  }
  return best;
}

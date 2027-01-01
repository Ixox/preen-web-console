import { describe, it, expect } from 'vitest';
import { visibleTabsFor } from '../useVisibleTabs';
import type { AppScreen } from '../tabs';

const ids = (tabs: { id: AppScreen }[]): AppScreen[] => tabs.map((t) => t.id);

describe('visibleTabsFor', () => {
  it('shows the PFM3 tabs when connected with a PFM3 instrument', () => {
    expect(
      ids(
        visibleTabsFor({
          consoleMode: true,
          connected: true,
          presetField: 'PFM3',
          midiConnected: false,
        }),
      ),
    ).toEqual(['preenfm3', 'banks', 'patch', 'modulations', 'arp', 'user']);
  });

  it('shows only the console tab when disconnected', () => {
    expect(
      ids(
        visibleTabsFor({
          consoleMode: true,
          connected: false,
          presetField: 'PFM3',
          midiConnected: false,
        }),
      ),
    ).toEqual(['preenfm3']);
  });

  it('shows the console, Banks and PreenSamp tabs for a SAMP instrument', () => {
    expect(
      ids(
        visibleTabsFor({
          consoleMode: true,
          connected: true,
          presetField: 'SAMP',
          midiConnected: false,
        }),
      ),
    ).toEqual(['preenfm3', 'banks', 'samples', 'rompler']);
  });

  it('still recognises the legacy PSAM and ROMP engine names', () => {
    for (const presetField of ['PSAM', 'ROMP']) {
      expect(
        ids(
          visibleTabsFor({
            consoleMode: true,
            connected: true,
            presetField,
            midiConnected: false,
          }),
        ),
      ).toEqual(['preenfm3', 'banks', 'samples', 'rompler']);
    }
  });

  it('recognises other spellings of the sampler engine name', () => {
    for (const presetField of ['samp', 'Samp ', 'PREENSAMP', 'preensamp', 'PSAM1']) {
      expect(
        ids(
          visibleTabsFor({
            consoleMode: true,
            connected: true,
            presetField,
            midiConnected: false,
          }),
        ),
      ).toEqual(['preenfm3', 'banks', 'samples', 'rompler']);
    }
  });

  it('shows the wavetable tab for a WAVE instrument', () => {
    for (const presetField of ['WAVE', 'wave ', 'PREENWAVE']) {
      expect(
        ids(
          visibleTabsFor({
            consoleMode: true,
            connected: true,
            presetField,
            midiConnected: false,
          }),
        ),
      ).toEqual(['preenfm3', 'banks', 'wavetable']);
    }
  });

  it('keeps PFM3 tabs for the long firmware name', () => {
    for (const presetField of ['PFM3', 'PREENFM3']) {
      expect(
        ids(
          visibleTabsFor({
            consoleMode: true,
            connected: true,
            presetField,
            midiConnected: false,
          }),
        ),
      ).toEqual(['preenfm3', 'banks', 'patch', 'modulations', 'arp', 'user']);
    }
  });

  it('shows the console and Banks tabs for an unknown engine once connected', () => {
    expect(
      ids(
        visibleTabsFor({
          consoleMode: true,
          connected: true,
          presetField: 'UNKNOWN',
          midiConnected: false,
        }),
      ),
    ).toEqual(['preenfm3', 'banks']);
  });

  it('hides Banks in MIDI mode', () => {
    expect(
      ids(
        visibleTabsFor({
          consoleMode: false,
          connected: false,
          presetField: null,
          midiConnected: true,
        }),
      ),
    ).not.toContain('banks');
  });

  it('assumes PFM3 in MIDI mode and adds the MIDI-only tabs', () => {
    expect(
      ids(
        visibleTabsFor({
          consoleMode: false,
          connected: false,
          presetField: null,
          midiConnected: true,
        }),
      ),
    ).toEqual(['preenfm3', 'patch', 'modulations', 'arp', 'user', 'tools']);
  });

  it('shows the console plus MIDI-only tabs in MIDI mode without an output', () => {
    expect(
      ids(
        visibleTabsFor({
          consoleMode: false,
          connected: false,
          presetField: null,
          midiConnected: false,
        }),
      ),
    ).toEqual(['preenfm3', 'tools']);
  });
});

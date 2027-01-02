import { memo, useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { usePreenfm3Serial } from '../../serial/usePreenfm3Serial';
import type { LogEntry } from '../../serial/Preenfm3Serial';
import { readEngines, type KV } from '../../serial/preenfm3Parse';
import { useSynthStore } from '../../stores/synthStore';
import { useUIStore } from '../../stores/uiStore';
import { engineLogo } from '../../navigation/engineLogos';
import {
  formatFirmwareVersion,
  shouldOfferFirmware,
  type AvailableFirmware,
} from '../../firmware/availableFirmware';
import { loadLatestFirmware } from '../../firmware/firmwareFiles';
import { instrumentColor } from '../../theme/instrumentColors';
import { FlashFirmwareModal } from './FlashFirmwareModal';
import { NewsModal } from './NewsModal';
import {
  hasUnseenNews,
  listNews,
  loadSeenNews,
  saveSeenNews,
  type NewsEntry,
} from '../../news/news';

const SHOT_W = 240;
const SHOT_H = 320;
/** Backing scale of the on-page screenshot, so that it stays sharp when enlarged. */
const SHOT_SCALE = 4;

/** How many command lines the console input remembers. */
const COMMAND_HISTORY_MAX = 50;

const Page = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px;
  color: ${(p) => p.theme.colors.text};
  font-family: var(--app-font-family);
`;

const Presets = styled.div`
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 760px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @media (max-width: 520px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`;

const PresetCard = styled.button<{ $active: boolean; $color: string }>`
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  min-height: 84px;
  height: auto;
  padding: 10px;
  text-align: left;
  color: inherit;
  font: inherit;
  background: ${(p) => (p.$active ? p.theme.colors.panelHover : p.theme.colors.panel)};
  border: 2px solid ${(p) => (p.$active ? p.$color : p.theme.colors.border)};
  border-radius: 12px;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;

  &:hover {
    border-color: ${(p) => p.$color};
  }
`;

const PresetTop = styled.span`
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
`;

const PresetLogo = styled.img`
  flex: none;
  width: 38px;
  height: 38px;
`;

const PresetText = styled.span`
  flex: 1 1 auto;
  min-width: 0;
`;

const PresetNum = styled.span<{ $background: string; $color: string }>`
  flex: none;
  align-self: flex-start;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  font-size: 17px;
  font-weight: 700;
  line-height: 1;
  color: ${(p) => p.$color};
  background: ${(p) => p.$background};
`;

const PresetName = styled.span`
  display: block;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.2;
  overflow-wrap: anywhere;
`;

const PresetField = styled.span`
  display: block;
  margin-top: 2px;
  font-size: 13px;
  color: ${(p) => p.theme.colors.textMuted};
`;

const MeterTrack = styled.span`
  display: block;
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.35);
  overflow: hidden;
`;

/** The gradient spans the whole track; the level uncovers it from the left. */
const MeterFill = styled.span`
  display: block;
  height: 100%;
  background: linear-gradient(to right, #3ad16b 55%, #f0c64a 78%, #ff5a5a 100%);
  transition: clip-path 0.12s linear;
`;

const DeviceBar = styled.section`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 24px;
  padding: 10px 12px 10px 18px;
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 12px;
`;

const LEVEL_COLORS = { ok: '#7ddc8b', err: '#ff7f7f', muted: '#8a97a8' } as const;

const ConnLabel = styled.div<{ $level: keyof typeof LEVEL_COLORS }>`
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  font-weight: 600;

  &::before {
    content: '';
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: ${(p) => LEVEL_COLORS[p.$level]};
  }
`;

const Stat = styled.div`
  display: flex;
  align-items: baseline;
  gap: 7px;
  white-space: nowrap;
  color: ${(p) => p.theme.colors.textMuted};

  strong {
    font-weight: 600;
    color: ${(p) => p.theme.colors.text};
    font-variant-numeric: tabular-nums;
  }
`;

const Hint = styled.div`
  color: ${(p) => p.theme.colors.textMuted};
  font-size: 13px;
`;

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  margin-left: auto;
`;

const Button = styled.button`
  font: inherit;
  color: ${(p) => p.theme.colors.text};
  background: ${(p) => p.theme.colors.button};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
  min-height: 40px;
  padding: 0 16px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${(p) => p.theme.colors.buttonHover};
    border-color: ${(p) => p.theme.colors.borderHover};
  }

  &:disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }
`;

const PrimaryButton = styled(Button)`
  color: ${(p) => (p.theme.name === 'dark' ? '#0d1625' : '#ffffff')};
  background: ${(p) => p.theme.colors.primary};
  border-color: ${(p) => p.theme.colors.primary};

  &:hover:not(:disabled) {
    background: ${(p) => p.theme.colors.primaryHover};
  }
`;

const GhostButton = styled(Button)`
  padding: 0 12px;
  color: ${(p) => p.theme.colors.textMuted};
  background: transparent;
  border-color: transparent;

  &:hover:not(:disabled) {
    color: ${(p) => p.theme.colors.text};
  }
`;

const AutoLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: ${(p) => p.theme.colors.textMuted};
  cursor: pointer;
  user-select: none;
`;

const Main = styled.main`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 322px;
  gap: 18px;

  @media (max-width: 860px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Panel = styled.section`
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 12px;
  overflow: hidden;
`;

const PanelHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px 6px 18px;

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
`;

/** Takes the height of the row; its content scrolls and never stretches it. */
const LogBox = styled.div`
  position: relative;
  flex: 1 1 auto;
  min-height: max(380px, calc(34vh + 160px));
  background: #0d1625;
  font-family: var(--app-font-digit);
  font-size: 14px;
  line-height: 1.5;
  cursor: text;

  @media (max-width: 860px) {
    min-height: calc(28vh + 200px);
  }
`;

/** Scrollable log lines plus the inline prompt. */
const LogScroll = styled.div`
  position: absolute;
  inset: 0;
  overflow: auto;
  padding: 14px 16px 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

/** Prompt line, inline with the log: `pfm3>` plus an invisible input. */
const PromptRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding-bottom: 10px;
`;

const PromptLabel = styled.span`
  color: #7ddc8b;
  white-space: nowrap;
`;

const PromptInput = styled.input`
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  padding: 0;
  font: inherit;
  color: #d7e0ea;
  caret-color: #d7e0ea;
  background: transparent;
  border: none;
  outline: none;

  &::placeholder {
    color: #5a6572;
  }

  &:disabled {
    cursor: not-allowed;
  }
`;

/** Log colours. The log has a black background in both themes. */
const LOG_GREEN = '#7ddc8b';
const LOG_YELLOW = '#f0c66a';
const LOG_RED = '#ff7f7f';
const LOG_DEBUG = '#8a97a8';
const LOG_TEXT = '#d7e0ea';
const LOG_LIGHT_BLUE = '#90cdf4';
const LOG_BLUE = '#4299e1';
const LOG_CYAN = '#4fd1c5';

/**
 * Colour a log line: commands are green, directory listings get their own
 * blues/cyan, everything else follows its level.
 */
function logLineColor(text: string, level: LogEntry['level']): string {
  if (text.startsWith('pfm3 > ') || text.startsWith('> ')) return LOG_GREEN;
  // Directory listings are logged without the `< ` prefix.
  if (text.startsWith('dir ')) return LOG_CYAN;
  if (text.startsWith('d ')) return LOG_BLUE;
  if (text.startsWith('f ')) return LOG_LIGHT_BLUE;
  if (level === 'ok') return LOG_GREEN;
  if (level === 'warn') return LOG_YELLOW;
  if (level === 'err') return LOG_RED;
  if (level === 'debug') return LOG_DEBUG;
  return LOG_TEXT;
}

const LogLine = styled.span<{ $color: string }>`
  display: block;
  /* An empty line is a paragraph separator: keep its height. */
  min-height: 1.45em;
  color: ${(p) => p.$color};
`;

const Footer = styled.footer`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 20px;
  font-size: 0.8rem;
  color: ${(p) => p.theme.colors.textMuted};
`;

const NewsLink = styled.button`
  min-height: 32px;
  padding: 0 4px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: ${(p) => p.theme.colors.primary};
  background: transparent;
  border: none;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`;

const ScreenBox = styled.div`
  flex: 1 1 auto;
  display: flex;
  justify-content: center;
  padding: 12px 10px;
  background: #000;
`;

const Canvas = styled.canvas`
  display: block;
  width: 300px;
  max-width: 100%;
  height: auto;
  align-self: flex-start;
`;

function valueOf(lines: KV[], key: string): string | undefined {
  return lines.find(([k]) => k === key)?.[1];
}

// Memoized so the 4 Hz meter poll (which re-renders the parent) does not
// re-diff the log lines unless their data actually changes. The prompt is
// rendered by the parent, inside the same scroll container.
const ConsoleLog = memo(function ConsoleLog({ log }: { log: LogEntry[] }) {
  return (
    <>
      {log.map((entry, i) => (
        <LogLine key={i} $color={logLineColor(entry.text, entry.level)}>
          {entry.text}
        </LogLine>
      ))}
    </>
  );
});

export function Preenfm3Console() {
  const { t, i18n } = useTranslation();
  const selectedTimbre = useSynthStore((s) => s.selectedTimbre);
  const setSelectedTimbre = useSynthStore((s) => s.setSelectedTimbre);
  const pullMeters = useUIStore((s) => s.liveMetersEnabled);
  const setPullMeters = useUIStore((s) => s.setLiveMetersEnabled);
  const {
    state,
    connect,
    disconnect,
    runTextCommand,
    loadPresets,
    takeScreenshot,
    clearLog,
    pollMeters,
    clearMeters,
    dumpTarget,
  } = usePreenfm3Serial();

  const [cmd, setCmd] = useState('');
  // Command history: newest last, capped at 50 entries.
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1); // -1 = editing a fresh line
  const historyDraftRef = useRef('');
  const [flashOpen, setFlashOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const refocusRef = useRef(false);
  const logScrollRef = useRef<HTMLDivElement | null>(null);
  const shotRef = useRef<HTMLCanvasElement | null>(null);
  const [news, setNews] = useState<NewsEntry[]>([]);
  const [newsOpen, setNewsOpen] = useState(false);
  const [latestFirmware, setLatestFirmware] = useState<AvailableFirmware | null>(null);

  const {
    connected,
    busy,
    serialAvailable,
    connectionLabel,
    connectionLevel,
    log,
    status,
    presets,
    screenshot,
    meters,
  } = state;

  // The popup opens by itself until the newest announcement has been closed once.
  useEffect(() => {
    let cancelled = false;
    void listNews().then((entries) => {
      if (cancelled) return;
      setNews(entries);
      if (hasUnseenNews(entries, loadSeenNews())) setNewsOpen(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const closeNews = useCallback(() => {
    if (news.length > 0) saveSeenNews(news[0].file);
    setNewsOpen(false);
  }, [news]);

  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    void loadLatestFirmware().then((fw) => {
      if (!cancelled) setLatestFirmware(fw);
    });
    return () => {
      cancelled = true;
    };
  }, [connected]);

  const firmware = valueOf(status, 'firmware');
  const engines = readEngines(status);
  const newFirmware =
    connected &&
    latestFirmware &&
    shouldOfferFirmware(
      latestFirmware,
      firmware ?? '',
      engines.length > 0 ? engines : presets.map((preset) => preset.field),
    )
      ? latestFirmware
      : null;
  const deviceStats: [string, string | undefined][] = [
    [t('console.firmware'), firmware],
    [t('console.engines'), engines.join(', ')],
  ];

  // Poll `dump 13` every 250 ms while enabled, mounted and connected.
  // Self-scheduled so a slow reply never piles up requests.
  useEffect(() => {
    if (!connected || !pullMeters) {
      clearMeters();
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const loop = async () => {
      if (cancelled) return;
      await pollMeters();
      if (!cancelled) timer = setTimeout(loop, 250);
    };
    void loop();
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [connected, pullMeters, pollMeters, clearMeters]);

  const dbByNum = new Map<number, number>();
  if (connected) {
    for (const m of meters) dbByNum.set(m.num, m.db);
  }

  // Draw screenshot into canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !screenshot) return;
    const shot = document.createElement('canvas');
    shot.width = screenshot.width;
    shot.height = screenshot.height;
    const shotCtx = shot.getContext('2d');
    const ctx = canvas.getContext('2d');
    if (!shotCtx || !ctx) return;
    const image = shotCtx.createImageData(screenshot.width, screenshot.height);
    image.data.set(screenshot.rgba);
    shotCtx.putImageData(image, 0, 0);
    shotRef.current = shot;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(shot, 0, 0, canvas.width, canvas.height);
  }, [screenshot]);

  const disabled = !connected || busy;

  // The input is disabled while a command runs, which drops the focus; restore
  // it when the console is idle again so the next line can be typed directly.
  useEffect(() => {
    if (!disabled && refocusRef.current) {
      refocusRef.current = false;
      inputRef.current?.focus();
    }
  }, [disabled]);

  // Keep the newest line and the prompt in view.
  useEffect(() => {
    const el = logScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log]);

  // Clicking anywhere in the log focuses the prompt, unless the click ended a
  // text selection: leaving mouse events alone is what keeps the log copyable.
  const handleLogClick = (e: React.MouseEvent) => {
    if (e.target === inputRef.current) return;
    if (window.getSelection()?.toString()) return;
    inputRef.current?.focus();
  };

  const submit = () => {
    const value = cmd.trim();
    if (!value) return;
    // Remember the line (skip a repeat of the previous one), newest last.
    const history = historyRef.current;
    if (history[history.length - 1] !== value) {
      history.push(value);
      if (history.length > COMMAND_HISTORY_MAX) history.shift();
    }
    historyIndexRef.current = -1;
    historyDraftRef.current = '';
    setCmd('');
    // Keep the caret in the command line across the busy round-trip.
    refocusRef.current = true;
    inputRef.current?.focus();
    const lower = value.toLowerCase();
    const dumpMatch = /^(?:dump|d)\s+(\d+)$/.exec(lower);
    if (lower === 'pc' || lower === 'compressed' || lower === 'c') {
      void takeScreenshot(true);
    } else if (lower === 'ps' || lower === 'shot' || lower === 'p') {
      void takeScreenshot(false);
    } else if (lower === 'dump 10' || lower === 'd 10') {
      // Preset-name list has a dedicated parsed view.
      void loadPresets(value, true);
    } else if (dumpMatch) {
      // Route through the binary decoders so the body is consumed and shown as
      // "<N bytes of binary>" instead of being read as text.
      void dumpTarget(Number(dumpMatch[1])).catch(() => undefined);
    } else {
      void runTextCommand(value, false);
    }
  };

  // The saved image keeps the native size of the device screen.
  const downloadPng = () => {
    const canvas = shotRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'preenfm3.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };

  const displayPresets = connected && presets.length
    ? presets
    : Array.from({ length: 6 }, (_, i) => ({ num: String(i + 1), field: '', name: '' }));

  return (
    <Page>
      <DeviceBar aria-label={t('console.device')}>
        <ConnLabel $level={connectionLevel} title={connectionLabel}>
          {connected && connectionLevel === 'ok' ? t('console.connected') : connectionLabel}
        </ConnLabel>
        {connected ? (
          deviceStats.map(([label, value]) =>
            value ? (
              <Stat key={label}>
                {label} <strong>{value}</strong>
              </Stat>
            ) : null,
          )
        ) : (
          <Hint>{t('console.requiresV2')}</Hint>
        )}
        <Bar>
          {connected ? (
            <>
              <AutoLabel>
                <input
                  type="checkbox"
                  checked={pullMeters}
                  onChange={(e) => setPullMeters(e.target.checked)}
                />
                {t('console.liveMeters')}
              </AutoLabel>
              <Button onClick={() => void disconnect()}>{t('console.disconnect')}</Button>
              {newFirmware && (
                <PrimaryButton
                  onClick={() => setFlashOpen(true)}
                  disabled={disabled}
                  title={t('console.newFirmwareHint', {
                    version: `v${formatFirmwareVersion(newFirmware)}`,
                  })}
                >
                  {t('console.newFirmware')}
                </PrimaryButton>
              )}
            </>
          ) : (
            <>
              <Button onClick={() => void connect(false)} disabled={!serialAvailable}>
                {t('console.showAllPorts')}
              </Button>
              <PrimaryButton onClick={() => void connect(true)} disabled={!serialAvailable}>
                {t('console.connect')}
              </PrimaryButton>
            </>
          )}
        </Bar>
      </DeviceBar>

      <Presets aria-label={t('console.instruments')}>
        {displayPresets.map((preset) => {
          const num = Number(preset.num);
          // No reading for this instrument means -60 dB (empty).
          const db = dbByNum.get(num) ?? -60;
          const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
          const logo = engineLogo(preset.field);
          const color = instrumentColor(num);
          const active = num === selectedTimbre;
          return (
            <PresetCard
              key={preset.num}
              $active={active}
              $color={color.background}
              aria-pressed={active}
              onClick={() => setSelectedTimbre(num)}
            >
              <PresetTop>
                {logo && <PresetLogo src={logo} alt="" />}
                <PresetText>
                  {preset.name || preset.field ? (
                    <PresetName>{preset.name || preset.field}</PresetName>
                  ) : null}
                  {preset.field ? <PresetField>{preset.field}</PresetField> : null}
                </PresetText>
                <PresetNum $background={color.background} $color={color.text}>
                  {preset.num}
                </PresetNum>
              </PresetTop>
              <MeterTrack>
                <MeterFill style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }} />
              </MeterTrack>
            </PresetCard>
          );
        })}
      </Presets>

      <Main className="Preenfm3Console__Main">
        <Panel className="Preenfm3Console__Panel">
          <PanelHeader>
            <h2>{t('console.log')}</h2>
            <GhostButton onClick={clearLog}>{t('console.clear')}</GhostButton>
          </PanelHeader>
          <LogBox onClick={handleLogClick}>
            <LogScroll ref={logScrollRef}>
              <ConsoleLog log={log} />
              <PromptRow>
                <PromptLabel>pfm3 &gt;</PromptLabel>
                <PromptInput
                  aria-label={t('console.command')}
                  ref={inputRef}
                  value={cmd}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={!connected}
                  onChange={(e) => {
                    setCmd(e.target.value);
                    // Typing leaves history browsing mode.
                    historyIndexRef.current = -1;
                    historyDraftRef.current = e.target.value;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submit();
                      return;
                    }
                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                      const history = historyRef.current;
                      if (history.length === 0) return;
                      e.preventDefault();
                      let index = historyIndexRef.current;
                      if (e.key === 'ArrowUp') {
                        if (index === -1) {
                          // Start browsing: keep the half-typed line for later.
                          historyDraftRef.current = cmd;
                          index = history.length - 1;
                        } else if (index > 0) {
                          index -= 1;
                        }
                      } else if (index === -1) {
                        return;
                      } else if (index < history.length - 1) {
                        index += 1;
                      } else {
                        // Past the newest entry: back to the draft line.
                        historyIndexRef.current = -1;
                        setCmd(historyDraftRef.current);
                        return;
                      }
                      historyIndexRef.current = index;
                      setCmd(history[index]);
                    }
                  }}
                />
              </PromptRow>
            </LogScroll>
          </LogBox>
        </Panel>

        <Panel className="Preenfm3Console__Panel">
          <PanelHeader>
            <h2>{t('console.screen')}</h2>
            <div>
              <GhostButton onClick={() => void takeScreenshot(true)} disabled={disabled}>
                {t('console.refresh')}
              </GhostButton>
              <GhostButton onClick={downloadPng} disabled={!screenshot}>
                {t('console.savePng')}
              </GhostButton>
            </div>
          </PanelHeader>
          <ScreenBox>
            <Canvas ref={canvasRef} width={SHOT_W * SHOT_SCALE} height={SHOT_H * SHOT_SCALE} />
          </ScreenBox>
        </Panel>
      </Main>

      <Footer>
        <span>
            {t('common.deployedOn', 'v{{version}} deployed on', { version: __APP_VERSION__ })}{' '}
            {new Date(__APP_BUILD_TIME__).toLocaleString(i18n.language, {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
            {__APP_BUILD_NUMBER__ ? ` - build ${__APP_BUILD_NUMBER__}` : ''}
        </span>
        {news.length > 0 && (
          <NewsLink type="button" onClick={() => setNewsOpen(true)}>
            {t('news.heading')}
          </NewsLink>
        )}
      </Footer>

      {flashOpen && <FlashFirmwareModal onClose={() => setFlashOpen(false)} />}
      {newsOpen && <NewsModal entries={news} onClose={closeNews} />}
    </Page>
  );
}

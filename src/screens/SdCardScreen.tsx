import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SdBenchmarkMenu } from './SdBenchmarkMenu';
import { SdFilePanel } from './SdFilePanel';
import {
  BANKS_KIND,
  SD_KINDS,
  SD_ROOT,
  formatCapacity,
  type SdFileKind,
  type SdSizeInfo,
} from './sdCardHelpers';
import { usePreenfm3Serial } from '../serial/usePreenfm3Serial';
import { useSerialConnection } from '../serial/useSerialConnection';

/** Fills the window under the navigation bar; the file list scrolls inside. */
const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: max(320px, calc(100dvh - 72px));

  @media (max-width: 900px) {
    max-height: none;
  }
`;

const TopBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
`;

const Usage = styled.div`
  margin-left: auto;
  font-size: 0.82rem;
  color: ${(p) => p.theme.colors.textMuted};
  font-variant-numeric: tabular-nums;
`;

const Tabs = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
`;

const Tab = styled.button<{ $active: boolean }>`
  min-width: 0;
  padding: 6px 14px;
  font-size: 0.85rem;
  font-weight: ${(p) => (p.$active ? 600 : 500)};
  color: ${(p) => (p.$active ? p.theme.colors.background : p.theme.colors.textMuted)};
  background: ${(p) => (p.$active ? p.theme.colors.primary : 'transparent')};
  border: 1px solid ${(p) => (p.$active ? p.theme.colors.primary : 'transparent')};
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;

  &:hover:not(:disabled) {
    color: ${(p) => (p.$active ? p.theme.colors.background : p.theme.colors.text)};
    background: ${(p) => (p.$active ? p.theme.colors.primary : p.theme.colors.buttonHover)};
  }
`;

interface SdCardScreenProps {
  onSdBenchmark: () => void;
  onTransferBenchmark: () => void;
}

/** SD card tab: banks, firmware, DX7 SysEx and Scala files, one sub-menu each. */
export function SdCardScreen({ onSdBenchmark, onTransferBenchmark }: SdCardScreenProps) {
  const { t, i18n } = useTranslation();
  const [kind, setKind] = useState<SdFileKind>(BANKS_KIND);
  const connected = useSerialConnection();
  const { sdSize } = usePreenfm3Serial();
  const [size, setSize] = useState<SdSizeInfo | null>(null);
  /** Folder browsed by the whole-card section; reset when leaving it. */
  const [explorePath, setExplorePath] = useState(SD_ROOT);

  // `sdsize` once per visit (and on reconnect); the card rarely changes.
  useEffect(() => {
    if (!connected) {
      setSize(null);
      return;
    }
    let alive = true;
    void sdSize().then((info) => {
      if (alive) setSize(info);
    });
    return () => {
      alive = false;
    };
  }, [connected, sdSize]);

  const refreshSize = useCallback(() => {
    if (!connected) return;
    void sdSize().then(setSize);
  }, [connected, sdSize]);

  return (
    <Container>
      <TopBar>
        <Tabs role="tablist">
          {SD_KINDS.map((k) => (
            <Tab
              key={k.id}
              type="button"
              role="tab"
              aria-selected={kind.id === k.id}
              $active={kind.id === k.id}
              onClick={() => setKind(k)}
            >
              {t(k.labelKey)}
            </Tab>
          ))}
        </Tabs>
        <Usage>
          {size
            ? t('sdcard.usage', {
                used: formatCapacity(size.usedBytes, i18n.language),
                total: formatCapacity(size.totalBytes, i18n.language),
              })
            : null}
        </Usage>
        <SdBenchmarkMenu onSdBenchmark={onSdBenchmark} onTransferBenchmark={onTransferBenchmark} />
      </TopBar>

      {/* Keyed so switching sub-menu remounts the panel and reloads its list. */}
      <SdFilePanel
        key={kind.id}
        kind={kind}
        onChanged={refreshSize}
        path={kind.id === 'all' ? explorePath : undefined}
        onNavigate={kind.id === 'all' ? setExplorePath : undefined}
      />
    </Container>
  );
}

export default SdCardScreen;

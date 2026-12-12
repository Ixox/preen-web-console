import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SdFilePanel } from './SdFilePanel';
import {
  BANKS_KIND,
  SD_KINDS,
  SD_ROOT,
  toMegabytes,
  type SdFileKind,
  type SdSizeInfo,
} from './sdCardHelpers';
import { usePreenfm3Serial } from '../serial/usePreenfm3Serial';
import { useSerialConnection } from '../serial/useSerialConnection';

/** Panel width, shared with the App layout that hosts the SD benchmark button. */
export const SD_CARD_PANEL_WIDTH = 720;

const Container = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
  margin: auto;
  width: min(${SD_CARD_PANEL_WIDTH}px, 100%);
`;

/** File list takes the space right of the vertical sub-menu. */
const PanelSlot = styled.div`
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

/** Card capacity, right aligned above the panel and its action buttons. */
const SizeLine = styled.div`
  display: flex;
  justify-content: center;
  gap: 14px;
  font-size: 0.82rem;
  color: ${(p) => p.theme.colors.textMuted};
  font-variant-numeric: tabular-nums;
`;

const SizeValue = styled.span`
  color: ${(p) => p.theme.colors.text};
`;

/** Sub-menu on the left, one entry per line. */
const Tabs = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 0 0 auto;
  min-width: 118px;
  padding: 4px;
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
`;

const Tab = styled.button<{ $active: boolean }>`
  min-width: 0;
  padding: 8px 10px;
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

/** SD card tab: banks, firmware, DX7 SysEx and Scala files, one sub-menu each. */
export function SdCardScreen() {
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
      <Tabs role="tablist" aria-orientation="vertical">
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

      <PanelSlot>
        {size ? (
          <SizeLine>
            <span>
              {t('sdcard.size', 'Size')}{' '}
              <SizeValue>{toMegabytes(size.totalBytes).toLocaleString(i18n.language)} MB</SizeValue>
            </span>
            <span>
              {t('sdcard.used', 'Used')}{' '}
              <SizeValue>{toMegabytes(size.usedBytes).toLocaleString(i18n.language)} MB</SizeValue>
              {size.totalBytes > 0
                ? ` (${((size.usedBytes / size.totalBytes) * 100).toLocaleString(i18n.language, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })} %)`
                : null}
            </span>
          </SizeLine>
        ) : null}
        {/* Keyed so switching sub-menu remounts the panel and reloads its list. */}
        <SdFilePanel
          key={kind.id}
          kind={kind}
          onChanged={refreshSize}
          path={kind.id === 'all' ? explorePath : undefined}
          onNavigate={kind.id === 'all' ? setExplorePath : undefined}
        />
      </PanelSlot>
    </Container>
  );
}

export default SdCardScreen;

import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SdFilePanel } from './SdFilePanel';
import { BANKS_KIND, SD_KINDS, type SdFileKind } from './sdCardHelpers';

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
  const { t } = useTranslation();
  const [kind, setKind] = useState<SdFileKind>(BANKS_KIND);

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
        {/* Keyed so switching sub-menu remounts the panel and reloads its list. */}
        <SdFilePanel key={kind.id} kind={kind} />
      </PanelSlot>
    </Container>
  );
}

export default SdCardScreen;

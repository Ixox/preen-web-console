import styled from 'styled-components';

/** Styles shared by the two panes of the SD card screen. */

export const Panel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
  padding: 12px 16px 16px;
`;

export const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
`;

export const Title = styled.div`
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 1rem;
  font-weight: 600;
  color: ${(p) => p.theme.colors.text};
`;

export const Count = styled.span`
  font-family: var(--app-font-digit);
  font-size: 0.9rem;
  font-weight: 700;
  color: ${(p) => p.theme.colors.textMuted};
`;

export const HeaderActions = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
`;

export const ActionButton = styled.button`
  background: ${(p) => p.theme.colors.button};
  color: ${(p) => p.theme.colors.text};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 6px;
  padding: 7px 14px;
  font-size: 0.85rem;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;

  &:hover:not(:disabled) {
    background: ${(p) => p.theme.colors.buttonHover};
    border-color: ${(p) => p.theme.colors.borderHover};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

/** Scrolls on its own, so that the action buttons stay visible. */
export const FileList = styled.div`
  flex: 0 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 6px;

  @media (max-width: 900px) {
    max-height: 60dvh;
  }

  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 6px;
  user-select: none;
`;

/** As many columns as fit, filled from top to bottom, with a line between them. */
export const FileColumns = styled.div`
  columns: 300px;
  column-gap: 25px;
  column-rule: 1px solid ${(p) => p.theme.colors.controlBorder};
`;

export const FileRow = styled.button<{ $selected: boolean }>`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 30px;
  margin-bottom: 2px;
  break-inside: avoid;
  padding: 0 10px;
  font-size: 0.85rem;
  text-align: left;
  color: ${(p) => p.theme.colors.text};
  background: ${(p) => (p.$selected ? p.theme.colors.buttonHover : 'transparent')};
  border: none;
  border-radius: 4px;
  cursor: pointer;

  &:hover {
    background: ${(p) => (p.$selected ? p.theme.colors.buttonHover : p.theme.colors.panel)};
  }
`;

export const FileName = styled.span`
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--app-font-digit);
`;

export const Size = styled.span<{ $selected?: boolean }>`
  color: ${(p) => (p.$selected ? p.theme.colors.text : p.theme.colors.textMuted)};
`;

export const Empty = styled.div`
  column-span: all;
  padding: 20px 14px;
  font-size: 0.85rem;
  color: ${(p) => p.theme.colors.textMuted};
  text-align: center;
`;

export const ErrorLine = styled.div`
  font-size: 0.8rem;
  color: #ff7f7f;
`;

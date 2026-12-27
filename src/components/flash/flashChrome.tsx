import type { ReactNode } from 'react';
import styled from 'styled-components';
import { type StepStatus, stepIcon } from './flashState';

export type { StepStatus } from './flashState';

/**
 * Presentational shell shared by the flash dialogs (firmware over the console,
 * bootloader and firmware over DFU): overlay, step list, progress bar, footer
 * buttons. Behaviour stays in each dialog.
 */

export const ORANGE = '#f0932b';
export const GREEN = '#37b24d';
export const RED = '#ff7f7f';

export const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
`;

export const Modal = styled.div`
  width: min(560px, 92vw);
  max-height: 90vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
  font-family: var(--app-font-family);
`;

export const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px;
  font-size: 1.15rem;
  font-weight: 600;
  border-bottom: 1px solid ${(p) => p.theme.colors.border};
`;

export const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  font-size: 1rem;
`;

export const Hint = styled.div`
  font-size: 0.95rem;
  line-height: 1.5;
  color: ${(p) => p.theme.colors.textMuted};

  code {
    color: ${(p) => p.theme.colors.text};
  }
`;

export const StepItem = styled.li`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

export const StepList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

export const Step = styled.div<{ $status: StepStatus }>`
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 1.05rem;
  font-weight: ${(p) => (p.$status === 'pending' ? 400 : 600)};
  color: ${(p) =>
    p.$status === 'error'
      ? RED
      : p.$status === 'active'
        ? ORANGE
        : p.$status === 'done'
          ? GREEN
          : p.theme.colors.textMuted};
`;

export const StepIcon = styled.span<{ $status: StepStatus }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 50%;
  font-size: 0.85rem;
  border: 2px solid
    ${(p) =>
      p.$status === 'error'
        ? RED
        : p.$status === 'active'
          ? ORANGE
          : p.$status === 'done'
            ? GREEN
            : p.theme.colors.border};
  color: ${(p) =>
    p.$status === 'error'
      ? RED
      : p.$status === 'active'
        ? ORANGE
        : p.$status === 'done'
          ? GREEN
          : p.theme.colors.textMuted};
`;

export const StepDetail = styled.div`
  margin-left: 36px;
  font-size: 0.9rem;
  font-weight: 400;
  color: ${(p) => p.theme.colors.textMuted};
  overflow-wrap: anywhere;
`;

export const ProgressTrack = styled.div`
  height: 10px;
  border-radius: 5px;
  overflow: hidden;
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
`;

// No width transition: progress updates arrive faster than it can run. The
// width is an inline style so each value does not generate a new CSS class.
export const ProgressFill = styled.div.attrs<{ $pct: number }>((p) => ({
  style: { width: `${p.$pct}%` },
}))`
  height: 100%;
  border-radius: 5px;
  background: ${(p) => p.theme.colors.primary};
`;

export const ProgressRow = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.9rem;
  color: ${(p) => p.theme.colors.textMuted};
  font-variant-numeric: tabular-nums;
`;

export const StatusLine = styled.div<{ $ok: boolean }>`
  font-size: 1rem;
  line-height: 1.45;
  color: ${(p) => (p.$ok ? GREEN : RED)};
`;

export const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
  padding: 14px 18px;
  border-top: 1px solid ${(p) => p.theme.colors.border};
`;

export const Button = styled.button`
  font: inherit;
  font-size: 1rem;
  color: ${(p) => p.theme.colors.text};
  background: ${(p) => p.theme.colors.button};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 6px;
  padding: 9px 16px;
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

export const CloseButton = styled(Button)`
  padding: 5px 12px;
  font-size: 0.95rem;
`;

/** Icon + label row for one entry of a {@link StepList}. */
export function StepRow({
  status,
  index,
  children,
}: {
  status: StepStatus;
  index: number;
  children: ReactNode;
}) {
  return (
    <Step $status={status}>
      <StepIcon $status={status}>{stepIcon(status, index)}</StepIcon>
      {children}
    </Step>
  );
}

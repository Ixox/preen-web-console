import styled from 'styled-components';
import { ActionButton } from '../../screens/sdFileStyles';

export const Muted = styled.span`
  font-size: 0.8rem;
  color: ${(p) => p.theme.colors.textMuted};
`;

export const DangerButton = styled(ActionButton)`
  color: #ff7f7f;
  border-color: #7a2f2f;

  &:hover:not(:disabled) {
    background: #3a1d1d;
  }
`;

export const WarningLine = styled.div`
  font-size: 0.8rem;
  color: ${(p) => p.theme.colors.textNotice};
`;

export const StatusLine = styled.div<{ $ok: boolean }>`
  font-size: 0.8rem;
  color: ${(p) => (p.$ok ? '#37b24d' : '#ff7f7f')};
`;

export const TextInput = styled.input`
  box-sizing: border-box;
  padding: 6px 10px;
  font: inherit;
  font-family: var(--app-font-digit);
  color: ${(p) => p.theme.colors.text};
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.controlBorder};
  border-radius: 6px;

  &:focus {
    outline: none;
    border-color: ${(p) => p.theme.colors.primary};
  }
`;

export const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
`;

export const Modal = styled.div`
  width: min(420px, 90vw);
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  color: ${(p) => p.theme.colors.text};
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
  overflow: hidden;
`;

export const ModalHeader = styled.div`
  padding: 14px 16px;
  font-size: 0.95rem;
  font-weight: 600;
  border-bottom: 1px solid ${(p) => p.theme.colors.border};
`;

export const ModalBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  font-size: 0.85rem;
  line-height: 1.5;
  overflow-y: auto;
`;

export const ModalActions = styled.div`
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  padding: 12px 16px;
  border-top: 1px solid ${(p) => p.theme.colors.border};
`;

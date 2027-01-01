import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { controlButton } from '../theme/controls';

const Wrapper = styled.div`
  position: relative;
`;

const MenuButton = styled.button`
  ${controlButton}
  white-space: nowrap;
`;

const Menu = styled.div`
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  padding: 4px;
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
`;

const MenuItem = styled.button`
  padding: 8px 12px;
  font: inherit;
  font-size: 0.85rem;
  text-align: left;
  white-space: nowrap;
  color: ${(p) => p.theme.colors.text};
  background: transparent;
  border: none;
  border-radius: 5px;
  cursor: pointer;

  &:hover {
    background: ${(p) => p.theme.colors.buttonHover};
  }
`;

interface Props {
  onSdBenchmark: () => void;
  onTransferBenchmark: () => void;
}

/** The two SD card benchmarks, behind one button. */
export function SdBenchmarkMenu({ onSdBenchmark, onTransferBenchmark }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const choose = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <Wrapper ref={ref}>
      <MenuButton type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {t('sdcard.benchmarks')} ▾
      </MenuButton>
      {open && (
        <Menu>
          <MenuItem type="button" onClick={() => choose(onSdBenchmark)}>
            {t('sdcard.benchmark')}
          </MenuItem>
          <MenuItem type="button" onClick={() => choose(onTransferBenchmark)}>
            {t('sdcard.transferBenchmark')}
          </MenuItem>
        </Menu>
      )}
    </Wrapper>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { Trans, useTranslation } from 'react-i18next';
import { getPreenfm3Serial } from '../../serial/Preenfm3Serial';
import { startFirmwareFlash, uploadFirmware } from '../../serial/firmwareFlash';
import { type AvailableFirmware, formatFirmwareVersion } from '../../firmware/availableFirmware';
import { fetchFirmwareBytes, loadLatestFirmware } from '../../firmware/firmwareFiles';

/** Firmware must fit the application region (1920 KB). */
export const MAX_FIRMWARE_BYTES = 1920 * 1024;

const ORANGE = '#f0932b';
const GREEN = '#37b24d';
const RED = '#ff7f7f';

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
`;

const Modal = styled.div`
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

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px;
  font-size: 1.15rem;
  font-weight: 600;
  border-bottom: 1px solid ${(p) => p.theme.colors.border};
`;

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  font-size: 1rem;
`;

const Hint = styled.div`
  font-size: 0.95rem;
  line-height: 1.5;
  color: ${(p) => p.theme.colors.textMuted};

  code {
    color: ${(p) => p.theme.colors.text};
  }
`;

const StepList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const StepItem = styled.li`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const Step = styled.div<{ $status: 'pending' | 'active' | 'done' | 'error' }>`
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

const StepIcon = styled.span<{ $status: 'pending' | 'active' | 'done' | 'error' }>`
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

const StepDetail = styled.div`
  margin-left: 36px;
  font-size: 0.9rem;
  font-weight: 400;
  color: ${(p) => p.theme.colors.textMuted};
  overflow-wrap: anywhere;
`;

const ProgressTrack = styled.div`
  height: 10px;
  border-radius: 5px;
  overflow: hidden;
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
`;

const ProgressFill = styled.div<{ $pct: number }>`
  height: 100%;
  width: ${(p) => p.$pct}%;
  border-radius: 5px;
  background: ${(p) => p.theme.colors.primary};
  transition: width 0.12s linear;
`;

const ProgressRow = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.9rem;
  color: ${(p) => p.theme.colors.textMuted};
  font-variant-numeric: tabular-nums;
`;

const StatusLine = styled.div<{ $ok: boolean }>`
  font-size: 1rem;
  line-height: 1.45;
  color: ${(p) => (p.$ok ? GREEN : RED)};
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
  padding: 14px 18px;
  border-top: 1px solid ${(p) => p.theme.colors.border};
`;

const Button = styled.button`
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

const CloseButton = styled(Button)`
  padding: 5px 12px;
  font-size: 0.95rem;
`;

type Phase = 'file' | 'uploading' | 'ready' | 'flashing' | 'done';
type StepKey = 'file' | 'update' | 'flash';

const STEPS: { key: StepKey; labelKey: string }[] = [
  { key: 'file', labelKey: 'firmwareFlash.stepFile' },
  { key: 'update', labelKey: 'firmwareFlash.stepPrepare' },
  { key: 'flash', labelKey: 'firmwareFlash.stepReady' },
];

const PHASE_INDEX: Record<Phase, number> = { file: 0, uploading: 1, ready: 2, flashing: 2, done: 3 };

function formatSpeed(bytesPerSec: number): string {
  return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
}

export function FlashFirmwareModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [phase, setPhase] = useState<Phase>('file');
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [bundled, setBundled] = useState<AvailableFirmware | null>(null);
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });
  const [speed, setSpeed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorStep, setErrorStep] = useState<StepKey | null>(null);
  const [flashing, setFlashing] = useState(false);
  const [bytesReady, setBytesReady] = useState(false);

  const busy = phase === 'uploading' || flashing;

  useEffect(() => {
    let alive = true;
    void loadLatestFirmware().then((fw) => {
      if (alive) setBundled(fw);
    });
    return () => {
      alive = false;
    };
  }, []);

  const pickFile = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const runUpload = useCallback(async (bytes: Uint8Array, size: number) => {
    setPhase('uploading');
    setError(null);
    setErrorStep(null);
    setProgress({ loaded: 0, total: size });
    setSpeed(0);

    let sampleTime = performance.now();
    let sampleLoaded = 0;

    try {
      await uploadFirmware(
        getPreenfm3Serial(),
        bytes,
        undefined,
        (loaded, total) => {
          const now = performance.now();
          const dt = now - sampleTime;
          if (dt >= 200) {
            setSpeed(((loaded - sampleLoaded) * 1000) / dt);
            sampleLoaded = loaded;
            sampleTime = now;
          }
          setProgress({ loaded, total });
        },
      );
      setBytesReady(true);
      setPhase('ready');
    } catch (e) {
      setError((e as Error).message);
      setErrorStep('update');
      setPhase('file');
    }
  }, []);

  const selectFile = useCallback(
    (name: string, bytes: Uint8Array) => {
      if (bytes.byteLength > MAX_FIRMWARE_BYTES) {
        setError(
          t('firmwareFlash.tooLarge', {
            size: (bytes.byteLength / 1024).toFixed(0),
            max: MAX_FIRMWARE_BYTES / 1024,
          }),
        );
        setErrorStep('file');
        setFile(null);
        setBytesReady(false);
        return;
      }

      setError(null);
      setErrorStep(null);
      setFile({ name, size: bytes.byteLength });
      setBytesReady(false);
      void runUpload(bytes, bytes.byteLength);
    },
    [runUpload, t],
  );

  const onFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const chosen = e.target.files?.[0];
      e.target.value = '';
      if (!chosen) return;

      if (!/\.bin$/i.test(chosen.name)) {
        setError(t('firmwareFlash.wrongExtension'));
        setErrorStep('file');
        setFile(null);
        setBytesReady(false);
        return;
      }

      void chosen.arrayBuffer().then((buffer) => {
        selectFile(chosen.name, new Uint8Array(buffer));
      });
    },
    [selectFile, t],
  );

  const selectBundled = useCallback(async () => {
    if (!bundled) return;
    setError(null);
    setErrorStep(null);
    try {
      selectFile(bundled.file, await fetchFirmwareBytes(bundled));
    } catch (e) {
      setError(t('firmwareFlash.bundledFailed', { msg: (e as Error).message }));
      setErrorStep('file');
      setFile(null);
      setBytesReady(false);
    }
  }, [bundled, selectFile, t]);

  const startFlash = useCallback(async () => {
    if (!bytesReady) return;
    setFlashing(true);
    setError(null);
    setErrorStep(null);
    try {
      await startFirmwareFlash(getPreenfm3Serial());
      setPhase('done');
    } catch (e) {
      setError((e as Error).message);
      setErrorStep('flash');
    } finally {
      setFlashing(false);
    }
  }, [bytesReady]);

  const phaseIndex = PHASE_INDEX[phase];
  const errorIndex = errorStep ? STEPS.findIndex((s) => s.key === errorStep) : -1;

  const stepStatus = (i: number): 'pending' | 'active' | 'done' | 'error' => {
    if (errorIndex >= 0) {
      if (i === errorIndex) return 'error';
      if (i < errorIndex) return 'done';
      return 'pending';
    }
    if (i < phaseIndex) return 'done';
    if (i === phaseIndex) return 'active';
    return 'pending';
  };

  const stepIcon = (i: number): string => {
    const status = stepStatus(i);
    if (status === 'done') return '✓';
    if (status === 'error') return '✕';
    if (status === 'active') return '…';
    return String(i + 1);
  };

  const pct = progress.total > 0 ? Math.min(100, (progress.loaded / progress.total) * 100) : 0;
  const showProgress = phase === 'uploading' && progress.total > 0;

  const primaryAction = (() => {
    if (phase === 'done') {
      return { label: t('firmwareFlash.close'), onClick: onClose, disabled: false };
    }
    if (phase === 'uploading') {
      return { label: t('firmwareFlash.updating'), onClick: () => {}, disabled: true };
    }
    return {
      label: flashing ? t('firmwareFlash.flashing') : t('firmwareFlash.flash'),
      onClick: () => void startFlash(),
      disabled: flashing || !bytesReady,
    };
  })();

  return (
    <Overlay onClick={() => !busy && onClose()}>
      <Modal onClick={(e) => e.stopPropagation()}>
        <Header>
          <span>{t('firmwareFlash.title')}</span>
          <CloseButton type="button" onClick={onClose} disabled={busy}>
            {t('firmwareFlash.close')}
          </CloseButton>
        </Header>

        <Body>
          <Hint>
            <Trans i18nKey="firmwareFlash.hint" components={{ code: <code /> }} />
          </Hint>

          <StepList>
            {STEPS.map((def, i) => (
              <StepItem key={def.key}>
                <Step $status={stepStatus(i)}>
                  <StepIcon $status={stepStatus(i)}>{stepIcon(i)}</StepIcon>
                  {t(def.labelKey)}
                </Step>
                {def.key === 'file' && file ? (
                  <StepDetail>
                    {t('firmwareFlash.fileDetail', {
                      name: file.name,
                      size: (file.size / 1024).toFixed(1),
                    })}
                  </StepDetail>
                ) : null}
                {def.key === 'update' && phase !== 'file' && file ? (
                  <StepDetail>
                    {phase === 'uploading'
                      ? t('firmwareFlash.uploadingDetail', {
                          loaded: (progress.loaded / 1024).toFixed(0),
                          total: (file.size / 1024).toFixed(0),
                        })
                      : t('firmwareFlash.uploadedDetail')}
                  </StepDetail>
                ) : null}
              </StepItem>
            ))}
          </StepList>

          {showProgress ? (
            <>
              <ProgressTrack>
                <ProgressFill $pct={pct} />
              </ProgressTrack>
              <ProgressRow>
                <span>
                  {t('firmwareFlash.progress', {
                    pct: pct.toFixed(0),
                    loaded: (progress.loaded / 1024).toFixed(1),
                    total: (progress.total / 1024).toFixed(1),
                  })}
                </span>
                <span>{formatSpeed(speed)}</span>
              </ProgressRow>
            </>
          ) : null}

          {phase === 'done' ? <StatusLine $ok>{t('firmwareFlash.done')}</StatusLine> : null}
          {error ? <StatusLine $ok={false}>{error}</StatusLine> : null}
        </Body>

        <Actions>
          {phase === 'file' ? (
            <>
              <Button type="button" onClick={pickFile}>
                {t('firmwareFlash.fromFile')}
              </Button>
              {bundled ? (
                <Button type="button" onClick={() => void selectBundled()}>
                  {t('firmwareFlash.bundled', { version: formatFirmwareVersion(bundled) })}
                </Button>
              ) : null}
            </>
          ) : (
            <Button type="button" onClick={primaryAction.onClick} disabled={primaryAction.disabled}>
              {primaryAction.label}
            </Button>
          )}
        </Actions>

        <input
          ref={inputRef}
          type="file"
          accept=".bin,application/octet-stream"
          style={{ display: 'none' }}
          onChange={onFileChange}
        />
      </Modal>
    </Overlay>
  );
}

export default FlashFirmwareModal;

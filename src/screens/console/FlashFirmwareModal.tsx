import { useCallback, useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { getPreenfm3Serial } from '../../serial/Preenfm3Serial';
import { startFirmwareFlash, uploadFirmware } from '../../serial/firmwareFlash';
import {
  type AvailableFirmware,
  FIRMWARE_ENGINES,
  formatFirmwareLabel,
} from '../../firmware/availableFirmware';
import { fetchFirmwareBytes, loadLatestFirmware } from '../../firmware/firmwareFiles';
import {
  Actions,
  Body,
  Button,
  CloseButton,
  Header,
  Hint,
  Modal,
  Overlay,
  ProgressFill,
  ProgressRow,
  ProgressTrack,
  StatusLine,
  StepDetail,
  StepItem,
  StepList,
  StepRow,
} from '../../components/flash/flashChrome';
import { formatSpeed, stepStatus } from '../../components/flash/flashState';

/** Firmware must fit the application region (1920 KB). */
export const MAX_FIRMWARE_BYTES = 1920 * 1024;

const SourceActions = styled(Actions)`
  flex-direction: column;
  align-items: stretch;
`;

const FirmwareChoice = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
`;

const EngineLine = styled.div`
  font-size: 0.9rem;
  color: ${(p) => p.theme.colors.textMuted};
`;

type Phase = 'file' | 'uploading' | 'ready' | 'flashing' | 'done';
type StepKey = 'file' | 'update' | 'flash';

const STEPS: { key: StepKey; labelKey: string }[] = [
  { key: 'file', labelKey: 'firmwareFlash.stepFile' },
  { key: 'update', labelKey: 'firmwareFlash.stepPrepare' },
  { key: 'flash', labelKey: 'firmwareFlash.stepReady' },
];

const PHASE_INDEX: Record<Phase, number> = { file: 0, uploading: 1, ready: 2, flashing: 2, done: 3 };

export function FlashFirmwareModal({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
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

  const selectBundled = useCallback(async (fw: AvailableFirmware) => {
    setError(null);
    setErrorStep(null);
    try {
      selectFile(fw.file, await fetchFirmwareBytes(fw));
    } catch (e) {
      setError(t('firmwareFlash.bundledFailed', { msg: (e as Error).message }));
      setErrorStep('file');
      setFile(null);
      setBytesReady(false);
    }
  }, [selectFile, t]);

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
                <StepRow status={stepStatus(i, phaseIndex, errorIndex)} index={i}>
                  {t(def.labelKey)}
                </StepRow>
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

        {phase === 'file' ? (
          <SourceActions>
            <Button type="button" onClick={pickFile}>
              {t('firmwareFlash.fromFile')}
            </Button>
            {bundled ? (
              <FirmwareChoice>
                <EngineLine>
                  {t('firmwareFlash.engines', { engines: FIRMWARE_ENGINES.join(', ') })}
                </EngineLine>
                <Button type="button" onClick={() => void selectBundled(bundled)}>
                  {t('firmwareFlash.bundled', { version: formatFirmwareLabel(bundled, i18n.language) })}
                </Button>
              </FirmwareChoice>
            ) : null}
          </SourceActions>
        ) : (
          <Actions>
            <Button type="button" onClick={primaryAction.onClick} disabled={primaryAction.disabled}>
              {primaryAction.label}
            </Button>
          </Actions>
        )}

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

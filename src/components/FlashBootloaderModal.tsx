import { useCallback, useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  describeBootloaderFlashError,
  flashBootloader,
  validateBootloaderFile,
} from '../serial/bootloaderFlash';
import { isWebUsbSupported, requestDfuDevice } from '../serial/dfuse';
import type { USBDevice } from '../serial/webUsb';
import { type AvailableFirmware, formatFirmwareLabel } from '../firmware/availableFirmware';
import { fetchFirmwareBytes, loadLatestBootloader } from '../firmware/firmwareFiles';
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
} from './flash/flashChrome';
import { formatSpeed, stepStatus } from './flash/flashState';

type Phase = 'file' | 'dfu' | 'flash' | 'done';
type StepKey = 'file' | 'dfu' | 'flash';

const STEPS: { key: StepKey; labelKey: string }[] = [
  { key: 'file', labelKey: 'bootloaderFlash.stepFile' },
  { key: 'dfu', labelKey: 'bootloaderFlash.stepDfu' },
  { key: 'flash', labelKey: 'bootloaderFlash.stepFlash' },
];

const PHASE_INDEX: Record<Phase, number> = { file: 0, dfu: 1, flash: 2, done: 3 };

export function FlashBootloaderModal({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [phase, setPhase] = useState<Phase>('file');
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [bundled, setBundled] = useState<AvailableFirmware | null>(null);
  const [device, setDevice] = useState<USBDevice | null>(null);
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });
  const [speed, setSpeed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorStep, setErrorStep] = useState<StepKey | null>(null);
  const [flashing, setFlashing] = useState(false);
  const [bytesReady, setBytesReady] = useState(false);
  const bytesRef = useRef<Uint8Array | null>(null);

  const webUsb = isWebUsbSupported();
  const busy = flashing;

  useEffect(() => {
    let alive = true;
    void loadLatestBootloader().then((fw) => {
      if (alive) setBundled(fw);
    });
    return () => {
      alive = false;
    };
  }, []);

  const pickFile = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const acceptBytes = useCallback((name: string, bytes: Uint8Array) => {
    const problem = validateBootloaderFile(name, bytes.byteLength);
    if (problem) {
      setError(problem);
      setErrorStep('file');
      setFile(null);
      bytesRef.current = null;
      setBytesReady(false);
      return;
    }
    setError(null);
    setErrorStep(null);
    setFile({ name, size: bytes.byteLength });
    bytesRef.current = bytes;
    setBytesReady(true);
    setPhase('dfu');
  }, []);

  const onFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const chosen = e.target.files?.[0];
      e.target.value = '';
      if (!chosen) return;

      // Read the file now so the Flash click can start the transfer immediately.
      void chosen.arrayBuffer().then((buffer) => {
        acceptBytes(chosen.name, new Uint8Array(buffer));
      });
    },
    [acceptBytes],
  );

  const selectBundled = useCallback(async () => {
    if (!bundled) return;
    setError(null);
    setErrorStep(null);
    try {
      acceptBytes(bundled.file, await fetchFirmwareBytes(bundled));
    } catch (e) {
      setError(t('bootloaderFlash.bundledFailed', { msg: (e as Error).message }));
      setErrorStep('file');
      setFile(null);
      bytesRef.current = null;
      setBytesReady(false);
    }
  }, [acceptBytes, bundled, t]);

  const selectDfu = useCallback(async () => {
    setError(null);
    setErrorStep(null);
    try {
      // requestDevice() must run inside the click handler.
      const selected = await requestDfuDevice();
      setDevice(selected);
      setPhase('flash');
    } catch (e) {
      setError(describeBootloaderFlashError(e));
      setErrorStep('dfu');
    }
  }, []);

  const startFlash = useCallback(async () => {
    if (!device || !bytesRef.current) return;
    const bytes = bytesRef.current;
    setFlashing(true);
    setError(null);
    setErrorStep(null);
    setProgress({ loaded: 0, total: bytes.length });
    setSpeed(0);

    let sampleTime = performance.now();
    let sampleLoaded = 0;

    try {
      await flashBootloader(bytes, {
        device,
        onProgress: (loaded, total) => {
          const now = performance.now();
          const dt = now - sampleTime;
          if (dt >= 200) {
            setSpeed(((loaded - sampleLoaded) * 1000) / dt);
            sampleLoaded = loaded;
            sampleTime = now;
          }
          setProgress({ loaded, total });
        },
      });
      setPhase('done');
    } catch (e) {
      setError(describeBootloaderFlashError(e));
      setErrorStep('flash');
    } finally {
      setFlashing(false);
    }
  }, [device]);

  const phaseIndex = PHASE_INDEX[phase];
  const errorIndex = errorStep ? STEPS.findIndex((s) => s.key === errorStep) : -1;

  const pct = progress.total > 0 ? Math.min(100, (progress.loaded / progress.total) * 100) : 0;
  const showProgress = flashing && progress.total > 0;

  const action = (() => {
    if (phase === 'file' || errorStep === 'file') {
      return { label: t('bootloaderFlash.choose'), onClick: pickFile, disabled: false };
    }
    if (phase === 'dfu' || errorStep === 'dfu') {
      return {
        label: t('bootloaderFlash.selectDfu'),
        onClick: () => void selectDfu(),
        disabled: !webUsb,
      };
    }
    if (phase === 'flash' || errorStep === 'flash') {
      return {
        label: flashing ? t('bootloaderFlash.flashing') : t('bootloaderFlash.flash'),
        onClick: () => void startFlash(),
        disabled: flashing || !bytesReady,
      };
    }
    return { label: t('bootloaderFlash.close'), onClick: onClose, disabled: false };
  })();

  const showFileChoices = phase === 'file' && !errorStep;

  return (
    <Overlay onClick={() => !busy && onClose()}>
      <Modal onClick={(e) => e.stopPropagation()}>
        <Header>
          <span>{t('bootloaderFlash.title')}</span>
          <CloseButton type="button" onClick={onClose} disabled={busy}>
            {t('bootloaderFlash.close')}
          </CloseButton>
        </Header>

        <Body>
          <Hint>
            <Trans
              i18nKey="bootloaderFlash.hint"
              components={{ strong: <strong />, code: <code /> }}
            />
          </Hint>

          {!webUsb ? (
            <StatusLine $ok={false}>{t('bootloaderFlash.noWebUsb')}</StatusLine>
          ) : null}

          <StepList>
            {STEPS.map((def, i) => (
              <StepItem key={def.key}>
                <StepRow status={stepStatus(i, phaseIndex, errorIndex)} index={i}>
                  {t(def.labelKey)}
                </StepRow>
                {def.key === 'file' && file ? (
                  <StepDetail>
                    {t('bootloaderFlash.fileDetail', {
                      name: file.name,
                      size: (file.size / 1024).toFixed(1),
                    })}
                  </StepDetail>
                ) : null}
                {def.key === 'dfu' && device ? (
                  <StepDetail>
                    {t('bootloaderFlash.deviceDetail', {
                      vendorId: device.vendorId.toString(16).padStart(4, '0'),
                      productId: device.productId.toString(16).padStart(4, '0'),
                    })}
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
                  {t('bootloaderFlash.progress', {
                    pct: pct.toFixed(0),
                    loaded: (progress.loaded / 1024).toFixed(1),
                    total: (progress.total / 1024).toFixed(1),
                  })}
                </span>
                <span>{formatSpeed(speed)}</span>
              </ProgressRow>
            </>
          ) : null}

          {phase === 'done' ? <StatusLine $ok>{t('bootloaderFlash.done')}</StatusLine> : null}
          {error ? <StatusLine $ok={false}>{error}</StatusLine> : null}
        </Body>

        <Actions>
          {showFileChoices ? (
            <>
              <Button type="button" onClick={pickFile}>
                {t('bootloaderFlash.fromFile')}
              </Button>
              {bundled ? (
                <Button type="button" onClick={() => void selectBundled()}>
                  {t('bootloaderFlash.bundled', { version: formatFirmwareLabel(bundled, i18n.language) })}
                </Button>
              ) : null}
            </>
          ) : (
            <Button type="button" onClick={action.onClick} disabled={action.disabled}>
              {action.label}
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

export default FlashBootloaderModal;

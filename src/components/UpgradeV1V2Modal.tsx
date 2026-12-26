import { useCallback, useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { describeBootloaderFlashError } from '../serial/bootloaderFlash';
import { isWebUsbSupported, requestDfuDevice } from '../serial/dfuse';
import { upgradeV1ToV2 } from '../serial/dfuUpgrade';
import type { USBDevice } from '../serial/webUsb';
import { type UpgradeSources, loadUpgradeSources } from '../firmware/firmwareFiles';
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

type Phase = 'intro' | 'dfu' | 'flash' | 'done';
type StepKey = 'ready' | 'dfu' | 'flash';

const STEPS: { key: StepKey; labelKey: string }[] = [
  { key: 'ready', labelKey: 'upgradeV1V2.stepReady' },
  { key: 'dfu', labelKey: 'upgradeV1V2.stepDfu' },
  { key: 'flash', labelKey: 'upgradeV1V2.stepFlash' },
];

const PHASE_INDEX: Record<Phase, number> = { intro: 0, dfu: 1, flash: 2, done: 3 };

const IMAGE_KEYS = ['upgradeV1V2.imageBootloader', 'upgradeV1V2.imageFirmware'];

export function UpgradeV1V2Modal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [sources, setSources] = useState<UpgradeSources | null>(null);
  const [phase, setPhase] = useState<Phase>('intro');
  const [device, setDevice] = useState<USBDevice | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });
  const [speed, setSpeed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorStep, setErrorStep] = useState<StepKey | null>(null);
  const [flashing, setFlashing] = useState(false);

  const webUsb = isWebUsbSupported();
  const ready = sources?.ok === true;
  const busy = flashing;

  useEffect(() => {
    let alive = true;
    void loadUpgradeSources().then((found) => {
      if (alive) setSources(found);
    });
    return () => {
      alive = false;
    };
  }, []);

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
    if (!device || !sources?.ok) return;
    setFlashing(true);
    setError(null);
    setErrorStep(null);
    setImageIndex(0);
    setProgress({ loaded: 0, total: 0 });
    setSpeed(0);

    let sampleTime = performance.now();
    let sampleLoaded = 0;

    try {
      await upgradeV1ToV2(
        { bootloader: sources.bootloader, firmware: sources.firmware },
        {
          device,
          onImage: (_image, index) => {
            setImageIndex(index);
            sampleTime = performance.now();
            sampleLoaded = 0;
          },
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
        },
      );
      setPhase('done');
    } catch (e) {
      setError(describeBootloaderFlashError(e));
      setErrorStep('flash');
    } finally {
      setFlashing(false);
    }
  }, [device, sources]);

  const phaseIndex = PHASE_INDEX[phase];
  const errorIndex = errorStep ? STEPS.findIndex((s) => s.key === errorStep) : -1;

  const pct = progress.total > 0 ? Math.min(100, (progress.loaded / progress.total) * 100) : 0;
  const showProgress = flashing && progress.total > 0;

  const action = (() => {
    if (phase === 'intro' || errorStep === 'ready') {
      return {
        label: t('upgradeV1V2.go'),
        onClick: () => {
          setError(null);
          setErrorStep(null);
          setPhase('dfu');
        },
        disabled: !ready,
      };
    }
    if (phase === 'dfu' || errorStep === 'dfu') {
      return {
        label: t('upgradeV1V2.selectDfu'),
        onClick: () => void selectDfu(),
        disabled: !webUsb,
      };
    }
    if (phase === 'flash' || errorStep === 'flash') {
      return {
        label: flashing ? t('upgradeV1V2.flashing') : t('upgradeV1V2.flash'),
        onClick: () => void startFlash(),
        disabled: flashing || !device,
      };
    }
    return { label: t('upgradeV1V2.close'), onClick: onClose, disabled: false };
  })();

  return (
    <Overlay onClick={() => !busy && onClose()}>
      <Modal onClick={(e) => e.stopPropagation()}>
        <Header>
          <span>{t('upgradeV1V2.title')}</span>
          <CloseButton type="button" onClick={onClose} disabled={busy}>
            {t('upgradeV1V2.close')}
          </CloseButton>
        </Header>

        <Body>
          {phase === 'done' ? (
            <StatusLine $ok>{t('upgradeV1V2.done')}</StatusLine>
          ) : (
            <>
              <Hint>
                <Trans
                  i18nKey="upgradeV1V2.hint"
                  components={{ strong: <strong />, code: <code />, br: <br /> }}
                />
              </Hint>

            {!webUsb ? (
              <StatusLine $ok={false}>{t('upgradeV1V2.noWebUsb')}</StatusLine>
            ) : null}

            {sources && !sources.ok ? (
              <StatusLine $ok={false}>
                {t('upgradeV1V2.missingImages', { names: sources.missing.join(', ') })}
              </StatusLine>
            ) : null}

            <StepList>
              {STEPS.map((def, i) => (
                <StepItem key={def.key}>
                  <StepRow status={stepStatus(i, phaseIndex, errorIndex)} index={i}>
                    {t(def.labelKey)}
                  </StepRow>
                  {def.key === 'ready' && sources?.ok ? (
                    <StepDetail>{t('upgradeV1V2.readyDetail')}</StepDetail>
                  ) : null}
                  {def.key === 'dfu' && device ? (
                    <StepDetail>
                      {t('upgradeV1V2.deviceDetail', {
                        vendorId: device.vendorId.toString(16).padStart(4, '0'),
                        productId: device.productId.toString(16).padStart(4, '0'),
                      })}
                    </StepDetail>
                  ) : null}
                  {def.key === 'flash' && phase !== 'intro' ? (
                    <StepDetail>
                      {t(IMAGE_KEYS[imageIndex] ?? IMAGE_KEYS[0])}
                      {sources?.ok
                        ? `: ${imageIndex === 0 ? sources.bootloaderFile : sources.firmwareFile}`
                        : null}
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
                    {t('upgradeV1V2.progress', {
                      pct: pct.toFixed(0),
                      loaded: (progress.loaded / 1024).toFixed(1),
                      total: (progress.total / 1024).toFixed(1),
                    })}
                  </span>
                  <span>{formatSpeed(speed)}</span>
                </ProgressRow>
              </>
            ) : null}

            {error ? <StatusLine $ok={false}>{error}</StatusLine> : null}
            </>
          )}
        </Body>

        <Actions>
          <Button type="button" onClick={action.onClick} disabled={action.disabled}>
            {action.label}
          </Button>
          {phase === 'intro' ? (
            <Button type="button" onClick={onClose}>
              {t('upgradeV1V2.close')}
            </Button>
          ) : null}
        </Actions>
      </Modal>
    </Overlay>
  );
}

export default UpgradeV1V2Modal;
import { useCallback, useState } from 'react';
import styled from 'styled-components';
import { Trans, useTranslation } from 'react-i18next';
import { DownloadNotice } from '../../components/DownloadNotice';
import { getPreenfm3Serial, TransferCancelledError } from '../../serial/Preenfm3Serial';
import { crc32Hex } from '../../utils/crc32';

/** Benchmark payload: 3 MB. */
export const TRANSFER_BENCHMARK_BYTES = 3 * 1024 * 1024;
/** Remote file used for the benchmark (deleted afterwards). */
export const TRANSFER_BENCHMARK_PATH = '0:/dummy.bin';

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
`;

const Modal = styled.div`
  width: min(460px, 92vw);
  display: flex;
  flex-direction: column;
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
  overflow: hidden;
  font-family: var(--app-font-family);
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  font-size: 0.95rem;
  font-weight: 600;
  border-bottom: 1px solid ${(p) => p.theme.colors.border};
`;

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  font-size: 0.85rem;
`;

const PhaseLine = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
`;

const PhaseLabel = styled.span`
  color: ${(p) => p.theme.colors.text};
`;

const Speed = styled.span`
  color: ${(p) => p.theme.colors.primary};
  font-variant-numeric: tabular-nums;
`;

const ProgressTrack = styled.div`
  height: 8px;
  border-radius: 4px;
  overflow: hidden;
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
`;

const ProgressFill = styled.div<{ $pct: number }>`
  height: 100%;
  width: ${(p) => p.$pct}%;
  border-radius: 4px;
  background: ${(p) => p.theme.colors.primary};
  transition: width 0.12s linear;
`;

const Percent = styled.div`
  font-size: 0.78rem;
  color: ${(p) => p.theme.colors.textMuted};
  text-align: right;
  font-variant-numeric: tabular-nums;
`;

const ResultBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-radius: 6px;
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
  font-size: 0.95rem;
  font-weight: 600;
`;

const ResultRow = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 12px;
`;

const ResultValue = styled.span`
  color: ${(p) => p.theme.colors.primary};
  font-variant-numeric: tabular-nums;
`;

const Hint = styled.div`
  font-size: 0.8rem;
  color: ${(p) => p.theme.colors.textMuted};
`;

const IntroText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 0.9rem;
  line-height: 1.5;
  color: ${(p) => p.theme.colors.textMuted};

  p {
    margin: 0;
  }

  strong {
    color: ${(p) => p.theme.colors.text};
  }
`;

const StatusLine = styled.div<{ $ok: boolean }>`
  font-size: 0.82rem;
  color: ${(p) => (p.$ok ? '#37b24d' : '#ff7f7f')};
`;

const Actions = styled.div`
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  padding: 12px 16px;
  border-top: 1px solid ${(p) => p.theme.colors.border};
`;

const Button = styled.button`
  font: inherit;
  color: ${(p) => p.theme.colors.text};
  background: ${(p) => p.theme.colors.button};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 6px;
  padding: 7px 12px;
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

type Phase = 'intro' | 'writing' | 'reading' | 'deleting' | 'done' | 'error';

interface TransferResult {
  writeBytesPerSec: number;
  readBytesPerSec: number;
  deleteError: string | null;
  sentCrc: string;
  receivedCrc: string;
  crcOk: boolean;
}

const PHASE_KEY: Record<Phase, string> = {
  intro: 'transferBenchmark.phaseIntro',
  writing: 'transferBenchmark.phaseWriting',
  reading: 'transferBenchmark.phaseReading',
  deleting: 'transferBenchmark.phaseDeleting',
  done: 'transferBenchmark.phaseDone',
  error: 'transferBenchmark.phaseError',
};

function formatSpeed(bytesPerSec: number): string {
  return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
}

/** Build a 3 MB payload of random bytes, using the platform RNG. */
function makePayload(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  const CHUNK = 65536;
  for (let offset = 0; offset < size; offset += CHUNK) {
    const view = bytes.subarray(offset, Math.min(offset + CHUNK, size));
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(view);
    } else {
      for (let i = 0; i < view.length; i += 1) view[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytes;
}

export function FileTransferBenchmarkModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('intro');
  const [progress, setProgress] = useState({ loaded: 0, total: TRANSFER_BENCHMARK_BYTES });
  const [speed, setSpeed] = useState(0);
  const [result, setResult] = useState<TransferResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    const serial = getPreenfm3Serial();
    const payload = makePayload(TRANSFER_BENCHMARK_BYTES);
    const sentCrc = crc32Hex(payload);

    // Sliding-window sampling for the live speed readout.
    let sampleTime = performance.now();
    let sampleLoaded = 0;
    let lastUiUpdate = 0;

    const makeProgressHandler =
      (total: number) =>
      (loaded: number): void => {
        const now = performance.now();
        const dt = now - sampleTime;
        if (dt >= 200) {
          const instant = ((loaded - sampleLoaded) * 1000) / dt;
          sampleLoaded = loaded;
          sampleTime = now;
          if (instant >= 0) setSpeed(instant);
        }
        if (now - lastUiUpdate >= 100 || loaded >= total) {
          lastUiUpdate = now;
          setProgress({ loaded, total });
        }
      };

    // Always remove the benchmark file, including after a cancel.
    const cleanup = async (): Promise<string | null> => {
      setPhase('deleting');
      setProgress({ loaded: 0, total: 1 });
      setSpeed(0);
      try {
        await serial.deleteFile(TRANSFER_BENCHMARK_PATH);
        return null;
      } catch (e) {
        return (e as Error).message;
      }
    };

    try {
      // ── Write ────────────────────────────────────────────────────────────
      setPhase('writing');
      setProgress({ loaded: 0, total: payload.length });
      setSpeed(0);
      sampleTime = performance.now();
      sampleLoaded = 0;

      const writeStart = performance.now();
      await serial.pushFile(
        TRANSFER_BENCHMARK_PATH,
        payload,
        makeProgressHandler(payload.length),
      );
      const writeElapsed = (performance.now() - writeStart) / 1000;
      const writeBytesPerSec = writeElapsed > 0 ? payload.length / writeElapsed : 0;

      // ── Read ─────────────────────────────────────────────────────────────
      setPhase('reading');
      setProgress({ loaded: 0, total: payload.length });
      setSpeed(0);
      sampleTime = performance.now();
      sampleLoaded = 0;

      const readStart = performance.now();
      const readBack = await serial.pullFile(
        TRANSFER_BENCHMARK_PATH,
        makeProgressHandler(payload.length),
      );
      const readElapsed = (performance.now() - readStart) / 1000;
      const readBytesPerSec = readElapsed > 0 ? readBack.length / readElapsed : 0;
      const receivedCrc = crc32Hex(readBack);
      const crcOk = receivedCrc === sentCrc;

      // ── Cleanup ──────────────────────────────────────────────────────────
      const deleteError = await cleanup();

      setResult({ writeBytesPerSec, readBytesPerSec, deleteError, sentCrc, receivedCrc, crcOk });
      setPhase('done');
    } catch (e) {
      if (e instanceof TransferCancelledError) {
        await cleanup();
        onClose();
        return;
      }
      setError((e as Error).message);
      setPhase('error');
    }
  }, [onClose]);

  const busy = phase === 'writing' || phase === 'reading' || phase === 'deleting';
  const pct =
    phase === 'deleting'
      ? 100
      : progress.total > 0
        ? Math.min(100, (progress.loaded / progress.total) * 100)
        : 0;

  return (
    <Overlay onClick={() => !busy && onClose()}>
      <Modal onClick={(e) => e.stopPropagation()}>
        <Header>
          <span>{t('transferBenchmark.title')}</span>
        </Header>

        <Body>
          {phase === 'intro' ? (
            <IntroText>
              <p>
                <Trans
                  i18nKey="transferBenchmark.intro"
                  components={{ strong: <strong /> }}
                />
              </p>
              <p>
                <Trans
                  i18nKey="transferBenchmark.expect"
                  components={{ strong: <strong /> }}
                />
              </p>
            </IntroText>
          ) : (
            <>
              <PhaseLine>
                <PhaseLabel>
                  {t(PHASE_KEY[phase], { path: TRANSFER_BENCHMARK_PATH })}
                </PhaseLabel>
                {busy ? <Speed>{formatSpeed(speed)}</Speed> : null}
              </PhaseLine>

              <ProgressTrack>
                <ProgressFill $pct={pct} />
              </ProgressTrack>
              <Percent>
                {phase === 'done'
                  ? '100 %'
                  : t('transferBenchmark.progress', {
                      pct: pct.toFixed(0),
                      loaded: (progress.loaded / (1024 * 1024)).toFixed(1),
                      total: (progress.total / (1024 * 1024)).toFixed(1),
                    })}
              </Percent>

              <DownloadNotice sticky />

              {phase === 'done' && result ? (
                <ResultBox>
                  <ResultRow>
                    <span>{t('transferBenchmark.writeSpeed')}</span>
                    <ResultValue>{formatSpeed(result.writeBytesPerSec)}</ResultValue>
                  </ResultRow>
                  <ResultRow>
                    <span>{t('transferBenchmark.readSpeed')}</span>
                    <ResultValue>{formatSpeed(result.readBytesPerSec)}</ResultValue>
                  </ResultRow>
                  <ResultRow>
                    <span>{t('transferBenchmark.crc')}</span>
                    <ResultValue>
                      {result.sentCrc} / {result.receivedCrc}
                    </ResultValue>
                  </ResultRow>
                  <StatusLine $ok={result.crcOk}>
                    {result.crcOk
                      ? t('transferBenchmark.crcOk')
                      : t('transferBenchmark.crcFailed')}
                  </StatusLine>
                </ResultBox>
              ) : null}

              {phase === 'done' && result?.deleteError ? (
                <StatusLine $ok={false}>
                  {t('transferBenchmark.deleteFailed', {
                    path: TRANSFER_BENCHMARK_PATH,
                    msg: result.deleteError,
                  })}
                </StatusLine>
              ) : null}

              {phase === 'done' && !result?.deleteError ? (
                <Hint>
                  {t('transferBenchmark.deleted', { path: TRANSFER_BENCHMARK_PATH })}
                </Hint>
              ) : null}

              {phase === 'error' && error ? <StatusLine $ok={false}>{error}</StatusLine> : null}
            </>
          )}
        </Body>

        <Actions>
          {phase === 'intro' ? (
            <>
              <Button type="button" onClick={() => void run()}>
                {t('transferBenchmark.go')}
              </Button>
              <Button type="button" onClick={onClose}>
                {t('transferBenchmark.close')}
              </Button>
            </>
          ) : phase === 'writing' || phase === 'reading' ? (
            <Button
              type="button"
              onClick={() => {
                getPreenfm3Serial().requestCancel();
              }}
            >
              {t('transferBenchmark.cancel')}
            </Button>
          ) : (
            <Button type="button" onClick={onClose} disabled={busy}>
              {busy ? t('transferBenchmark.deleting') : t('transferBenchmark.close')}
            </Button>
          )}
        </Actions>
      </Modal>
    </Overlay>
  );
}

export default FileTransferBenchmarkModal;

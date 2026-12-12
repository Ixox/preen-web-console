import { useCallback, useRef, useState } from 'react';
import styled from 'styled-components';
import { getPreenfm3Serial } from '../../serial/Preenfm3Serial';
import {
  applySdBenchEvent,
  emptySdBenchSummary,
  parseSdBenchLine,
  type SdBenchProgress,
  type SdBenchSummary,
} from './sdBench';

const GREEN = '#37b24d';
const RED = '#ff7f7f';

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
  width: min(520px, 92vw);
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

const IntroText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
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
  font-size: 1rem;
  font-weight: 600;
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

const Tail = styled.pre`
  margin: 0;
  max-height: 132px;
  overflow: hidden;
  padding: 8px 10px;
  background: #000;
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 6px;
  font-family: var(--app-font-digit);
  font-size: 10.5px;
  line-height: 1.4;
  color: #d7e0ea;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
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

const StatusLine = styled.div<{ $ok: boolean }>`
  font-size: 0.82rem;
  color: ${(p) => (p.$ok ? GREEN : RED)};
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

type Phase = 'intro' | 'running' | 'done' | 'error';

/** How many raw lines the live tail keeps. */
const TAIL_LINES = 8;

function formatRate(kbPerSec: number): string {
  return `${Math.round(kbPerSec)} KB/s`;
}

export function SDBenchmarkModal({ onClose }: { onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [progress, setProgress] = useState<SdBenchProgress | null>(null);
  const [summary, setSummary] = useState<SdBenchSummary>(emptySdBenchSummary);
  const [tail, setTail] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);

  const run = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setPhase('running');
    setProgress(null);
    setSummary(emptySdBenchSummary());
    setTail([]);
    setError(null);

    let acc = emptySdBenchSummary();
    let failed = false;

    try {
      await getPreenfm3Serial().runStreaming('sdbench', (line) => {
        setTail((prev) => [...prev, line].slice(-TAIL_LINES));
        const event = parseSdBenchLine(line);
        if (!event) return;
        if (event.kind === 'error') {
          failed = true;
          setError(event.message);
          return;
        }
        acc = applySdBenchEvent(acc, event);
        setSummary(acc);
        if (event.kind === 'progress') setProgress(event);
      });
      setPhase(failed ? 'error' : 'done');
    } catch (e) {
      setError((e as Error).message);
      setPhase('error');
    } finally {
      runningRef.current = false;
    }
  }, []);

  const pct =
    progress && progress.totalKb > 0
      ? Math.min(100, (progress.doneKb / progress.totalKb) * 100)
      : 0;
  const busy = phase === 'running';

  return (
    <Overlay onClick={() => !busy && onClose()}>
      <Modal onClick={(e) => e.stopPropagation()}>
        <Header>
          <span>SD benchmark</span>
        </Header>

        <Body>
          {phase === 'intro' ? (
            <IntroText>
              <p>
                Writes then reads <strong>3 MB</strong> on the SD card and measures the sustained
                throughput. The firmware does the I/O, so the figure is the card, not the USB
                link.
              </p>
            </IntroText>
          ) : (
            <>
              <PhaseLine>
                <PhaseLabel>
                  {phase === 'running'
                    ? progress
                      ? progress.dir === 'write'
                        ? 'Writing'
                        : 'Reading'
                      : 'Starting…'
                    : phase === 'done'
                      ? 'Benchmark complete'
                      : 'Benchmark failed'}
                </PhaseLabel>
                {phase === 'running' && progress ? (
                  <Speed>{formatRate(progress.rateKb)}</Speed>
                ) : null}
              </PhaseLine>

              {phase === 'running' ? (
                <>
                  <ProgressTrack>
                    <ProgressFill $pct={pct} />
                  </ProgressTrack>
                  <Percent>
                    {progress
                      ? `${progress.doneKb} / ${progress.totalKb} KB`
                      : '—'}
                  </Percent>
                  <Tail>{tail.join('\n')}</Tail>
                </>
              ) : null}

              {phase === 'done' ? (
                <ResultBox>
                  <ResultRow>
                    <span>Write:</span>
                    <ResultValue>
                      {summary.writeRateKb !== null ? formatRate(summary.writeRateKb) : '—'}
                    </ResultValue>
                  </ResultRow>
                  <ResultRow>
                    <span>Read:</span>
                    <ResultValue>
                      {summary.readRateKb !== null ? formatRate(summary.readRateKb) : '—'}
                    </ResultValue>
                  </ResultRow>
                  {summary.worst ? (
                    <ResultRow>
                      <span>Worst chunk:</span>
                      <ResultValue>
                        {summary.worst.writeMs} ms write / {summary.worst.readMs} ms read
                      </ResultValue>
                    </ResultRow>
                  ) : null}
                  {summary.worst ? (
                    <ResultRow>
                      <span>Slow chunks:</span>
                      <ResultValue>
                        {summary.worst.slowWrite} write / {summary.worst.slowRead} read
                      </ResultValue>
                    </ResultRow>
                  ) : null}
                  {summary.chunkKb !== null ? (
                    <ResultRow>
                      <span>Chunk:</span>
                      <ResultValue>{summary.chunkKb} KB</ResultValue>
                    </ResultRow>
                  ) : null}
                  {summary.crcOk !== null ? (
                    <StatusLine $ok={summary.crcOk}>
                      {summary.crcOk ? 'CRC verification successful' : 'CRC verification failed'}
                    </StatusLine>
                  ) : null}
                </ResultBox>
              ) : null}

              {phase === 'error' && error ? <StatusLine $ok={false}>{error}</StatusLine> : null}
            </>
          )}
        </Body>

        <Actions>
          {phase === 'intro' ? (
            <>
              <Button type="button" onClick={() => void run()}>
                Go !
              </Button>
              <Button type="button" onClick={onClose}>
                Close
              </Button>
            </>
          ) : (
            <Button type="button" onClick={onClose} disabled={busy}>
              {busy ? 'Running…' : 'Close'}
            </Button>
          )}
        </Actions>
      </Modal>
    </Overlay>
  );
}

export default SDBenchmarkModal;

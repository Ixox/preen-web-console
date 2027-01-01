import { useMemo } from 'react';
import styled from 'styled-components';

const WIDTH = 640;
const HEIGHT = 300;
const PADDING = 12;
/** One point every 4 samples of a 2048-sample frame. */
const STEP = 4;

const Svg = styled.svg`
  display: block;
  width: 100%;
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 6px;
`;

const Frame = styled.path`
  fill: none;
  stroke: ${(p) => p.theme.colors.primary};
  stroke-width: 1.3;
  stroke-linejoin: round;
`;

/** Paths of the frames, the last one (at the back) first. */
function stackPaths(frames: Float64Array[]): string[] {
  const count = frames.length;
  const depth = count > 1 ? 1 : 0;
  const shiftX = 110 * depth;
  const shiftY = 150 * depth;
  const amplitude = (HEIGHT - 2 * PADDING - shiftY) / 2;
  const width = WIDTH - 2 * PADDING - shiftX;
  return frames
    .map((frame, f) => {
      const back = count > 1 ? f / (count - 1) : 0;
      const x0 = PADDING + back * shiftX;
      const y0 = HEIGHT - PADDING - amplitude - back * shiftY;
      let path = '';
      for (let i = 0; i <= frame.length; i += STEP) {
        // The end of a frame joins its start.
        const x = x0 + (i / frame.length) * width;
        const y = y0 - frame[i % frame.length] * amplitude;
        path += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      return path;
    })
    .reverse();
}

/** All the frames of a wavetable, the first one in front. */
export function WavetableStack({ frames, label }: { frames: Float64Array[]; label: string }) {
  const paths = useMemo(() => stackPaths(frames), [frames]);
  return (
    <Svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
      {paths.map((d, i) => (
        <Frame key={i} d={d} strokeOpacity={0.35 + (0.65 * (i + 1)) / paths.length} />
      ))}
    </Svg>
  );
}

import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { getPreenfm3Serial } from '../serial/Preenfm3Serial';
import type { DownloadMode } from '../serial/blockRead';

const Notice = styled.div`
  color: #e5c07b;
  font-size: 0.8rem;
  line-height: 1.4;
`;

/**
 * Shown while a download uses, or would need, the Chrome on macOS workaround.
 * With `sticky` it stays once the download has ended.
 */
export function DownloadNotice({ sticky = false }: { sticky?: boolean }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<DownloadMode | null>(() => getPreenfm3Serial().activeDownload);

  useEffect(
    () =>
      getPreenfm3Serial().on('download', (next) =>
        setMode((current) => (sticky ? (next ?? current) : next)),
      ),
    [sticky],
  );

  if (mode !== 'blocks' && mode !== 'unsafe') return null;
  return (
    <Notice role="status">
      {mode === 'blocks' ? t('downloadNotice.blocks') : t('downloadNotice.unsafe')}
    </Notice>
  );
}

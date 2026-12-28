import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchNews, formatNewsDate, markdownToLogLines, type NewsLine } from '../../news/news';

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
  width: min(760px, 92vw);
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 8px;
  overflow: hidden;
  font-family: var(--app-font-family);
`;

const Header = styled.div`
  padding: 14px 16px;
  font-size: 0.95rem;
  font-weight: 600;
  color: ${(p) => p.theme.colors.text};
  border-bottom: 1px solid ${(p) => p.theme.colors.border};
`;

/** Same look as the main console log: dark in both themes. */
const NewsConsole = styled.div`
  flex: 1 1 auto;
  min-height: 160px;
  margin: 16px;
  padding: 10px;
  overflow: auto;
  background: #0d1625;
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 6px;
  font-family: var(--app-font-digit);
  font-size: 14px;
  line-height: 1.4;
  color: #d7e0ea;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

const Line = styled.span<{ $level: NewsLine['level'] | 'err' }>`
  display: block;
  min-height: 1.45em;
  color: ${(p) =>
    p.$level === 'title' ? '#90cdf4' : p.$level === 'err' ? '#ff7f7f' : 'inherit'};
`;

const Actions = styled.div`
  display: flex;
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

  &:hover {
    background: ${(p) => p.theme.colors.buttonHover};
    border-color: ${(p) => p.theme.colors.borderHover};
  }
`;

interface NewsModalProps {
  file: string;
  date: number;
  onClose: () => void;
}

export function NewsModal({ file, date, onClose }: NewsModalProps) {
  const { t } = useTranslation();
  const [lines, setLines] = useState<NewsLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchNews(file).then(
      (markdown) => {
        if (!cancelled) setLines(markdownToLogLines(markdown));
      },
      (e: unknown) => {
        if (!cancelled) setError((e as Error).message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const title = t('news.title', { date: formatNewsDate(date) });

  return (
    <Overlay onClick={onClose}>
      <Modal role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <Header>{title}</Header>
        <NewsConsole>
          {error !== null ? (
            <Line $level="err">{t('news.loadError', { error })}</Line>
          ) : lines === null ? (
            <Line $level="">{t('news.loading')}</Line>
          ) : (
            lines.map((line, i) => (
              <Line key={i} $level={line.level}>
                {line.text}
              </Line>
            ))
          )}
        </NewsConsole>
        <Actions>
          <Button type="button" autoFocus onClick={onClose}>
            {t('news.close')}
          </Button>
        </Actions>
      </Modal>
    </Overlay>
  );
}

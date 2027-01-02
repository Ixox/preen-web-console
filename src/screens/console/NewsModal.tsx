import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  fetchNews,
  formatNewsDate,
  newsVersion,
  parseNews,
  type NewsContent,
  type NewsEntry,
} from '../../news/news';

/** Above the sticky navigation bar. */
const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(6, 10, 18, 0.72);
`;

const Modal = styled.div`
  width: min(880px, 100%);
  height: min(660px, 100%);
  display: flex;
  flex-direction: column;
  color: ${(p) => p.theme.colors.text};
  background: ${(p) => p.theme.colors.panel};
  border: 1px solid ${(p) => p.theme.colors.border};
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
  font-family: var(--app-font-family);
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px 8px 24px;
  border-bottom: 1px solid ${(p) => p.theme.colors.border};

  h2 {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
  }
`;

const IconButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  color: inherit;
  background: transparent;
  border: none;
  border-radius: 8px;
  cursor: pointer;

  &:hover {
    background: ${(p) => p.theme.colors.button};
  }
`;

const Content = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  display: flex;

  @media (max-width: 760px) {
    flex-direction: column;
  }
`;

const List = styled.div`
  flex: 0 0 210px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  overflow: auto;
  background: ${(p) => p.theme.colors.background};

  @media (max-width: 760px) {
    flex: 0 0 auto;
    max-height: 30%;
  }
`;

const ListItem = styled.button<{ $active: boolean }>`
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 0 12px;
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  color: inherit;
  background: ${(p) => (p.$active ? p.theme.colors.button : 'transparent')};
  border: none;
  border-radius: 8px;
  cursor: pointer;

  &:hover {
    background: ${(p) => p.theme.colors.button};
  }
`;

const ListDate = styled.span`
  font-size: 13px;
  font-weight: 400;
  color: ${(p) => p.theme.colors.textSecondary};
`;

const Article = styled.div`
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  padding: 22px 28px 28px;
  overflow: auto;
  overflow-wrap: anywhere;
  font-size: 15px;
  line-height: 1.55;

  h3 {
    margin: 4px 0 14px;
    font-size: 24px;
    line-height: 1.2;
    font-weight: 700;
    color: ${(p) => p.theme.colors.text};
  }

  h4 {
    margin: 20px 0 6px;
    font-size: 16px;
    font-weight: 650;
    color: ${(p) => p.theme.colors.primary};
  }

  p {
    margin: 0 0 10px;
  }
`;

const ArticleDate = styled.div`
  font-size: 14px;
  color: ${(p) => p.theme.colors.textMuted};
`;

const Bullet = styled.div`
  position: relative;
  margin: 0 0 6px;
  padding-left: 16px;

  &::before {
    content: '•';
    position: absolute;
    left: 0;
    color: ${(p) => p.theme.colors.primary};
  }
`;

const ErrorText = styled.p`
  color: #ff7f7f;
`;

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  padding: 12px 16px;
  border-top: 1px solid ${(p) => p.theme.colors.border};
`;

const CloseButton = styled.button`
  min-height: 40px;
  padding: 0 28px;
  font: inherit;
  font-weight: 600;
  color: ${(p) => (p.theme.name === 'dark' ? '#0d1625' : '#ffffff')};
  background: ${(p) => p.theme.colors.primary};
  border: 1px solid ${(p) => p.theme.colors.primary};
  border-radius: 8px;
  cursor: pointer;

  &:hover {
    background: ${(p) => p.theme.colors.primaryHover};
  }
`;

type Loaded = { content: NewsContent } | { error: string };

interface NewsModalProps {
  /** Newest first, never empty. */
  entries: NewsEntry[];
  onClose: () => void;
}

/** All the announcements, opened on the newest one. */
export function NewsModal({ entries, onClose }: NewsModalProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(entries[0]);
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});

  // Every note is fetched: the list shows the version found in their titles.
  useEffect(() => {
    let cancelled = false;
    for (const { file } of entries) {
      fetchNews(file)
        .then(
          (markdown): Loaded => ({ content: parseNews(markdown) }),
          (e: unknown): Loaded => ({ error: (e as Error).message }),
        )
        .then((result) => {
          if (!cancelled) setLoaded((prev) => ({ ...prev, [file]: result }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [entries]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const versionOf = (file: string): string | null => {
    const result = loaded[file];
    return result && 'content' in result ? newsVersion(result.content.title) : null;
  };
  const current = loaded[selected.file];

  return (
    <Overlay onClick={onClose}>
      <Modal
        role="dialog"
        aria-modal="true"
        aria-label={t('news.heading')}
        onClick={(e) => e.stopPropagation()}
      >
        <Header>
          <h2>{t('news.heading')}</h2>
          <IconButton type="button" aria-label={t('news.close')} onClick={onClose}>
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 18 18"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M3 3L15 15M15 3L3 15" />
            </svg>
          </IconButton>
        </Header>

        <Content>
          <List>
            {entries.map((entry) => {
              const version = versionOf(entry.file);
              return (
                <ListItem
                  key={entry.file}
                  type="button"
                  $active={entry.file === selected.file}
                  aria-pressed={entry.file === selected.file}
                  onClick={() => setSelected(entry)}
                >
                  {version && <span>{version}</span>}
                  <ListDate>{formatNewsDate(entry.date)}</ListDate>
                </ListItem>
              );
            })}
          </List>

          {/* Keyed so that each note opens scrolled to its top. */}
          <Article key={selected.file} tabIndex={0}>
            <ArticleDate>{formatNewsDate(selected.date)}</ArticleDate>
            {!current ? (
              <p>{t('news.loading')}</p>
            ) : 'error' in current ? (
              <ErrorText>{t('news.loadError', { error: current.error })}</ErrorText>
            ) : (
              <>
                {current.content.title && <h3>{current.content.title}</h3>}
                {current.content.blocks.map((block, i) =>
                  block.type === 'heading' ? (
                    <h4 key={i}>{block.text}</h4>
                  ) : block.type === 'bullet' ? (
                    <Bullet key={i}>{block.text}</Bullet>
                  ) : (
                    <p key={i}>{block.text}</p>
                  ),
                )}
              </>
            )}
          </Article>
        </Content>

        <Actions>
          <CloseButton type="button" autoFocus onClick={onClose}>
            {t('news.close')}
          </CloseButton>
        </Actions>
      </Modal>
    </Overlay>
  );
}

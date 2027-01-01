import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  fetchLibraryFile,
  listLibrary,
  noteEngine,
  type LibraryFile,
} from '../library/serverLibrary';
import { engineLogo } from '../navigation/engineLogos';
import {
  ActionButton,
  Count,
  ErrorLine,
  FileList,
  FileRow,
  Header,
  HeaderActions,
  Panel,
  Title,
} from './sdFileStyles';

/** Same width with or without a logo, so that the names stay aligned. */
const LogoSlot = styled.span`
  flex: none;
  display: flex;
  width: 22px;
  height: 22px;
`;

const Name = styled.span`
  flex: none;
  width: 125px;
  font-family: var(--app-font-digit);
`;

/** First line of the note; the tooltip has the rest. */
const Note = styled.span<{ $selected: boolean }>`
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${(p) => (p.$selected ? p.theme.colors.text : p.theme.colors.textMuted)};
`;

const OnCard = styled.span<{ $selected: boolean }>`
  flex: none;
  font-size: 0.75rem;
  color: ${(p) => (p.$selected ? p.theme.colors.text : '#37b24d')};
`;

interface Props {
  /** Folder served next to the app. */
  folder: string;
  ext: string;
  /** Names on the card, in upper case. */
  cardNames: ReadonlySet<string>;
  disabled: boolean;
  /** Push the files to the card. */
  onCopy: (files: File[]) => Promise<void>;
}

/** Files offered by the server, to copy to the card. Hidden when there are none. */
export function SdLibraryPanel({ folder, ext, cardNames, disabled, onCopy }: Props) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void listLibrary(folder, ext).then((list) => {
      if (alive) setFiles(list);
    });
    return () => {
      alive = false;
    };
  }, [folder, ext]);

  if (files.length === 0) return null;

  const logos = files.map((f) => engineLogo(noteEngine(f.note)));
  const hasLogos = logos.some(Boolean);

  const toggle = (name: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(name)) next.add(name);
      return next;
    });

  const copy = async () => {
    setFetching(true);
    setError(null);
    let picked: File[];
    try {
      picked = await Promise.all(
        files.filter((f) => selected.has(f.name)).map((f) => fetchLibraryFile(folder, f.name)),
      );
    } catch (e) {
      setError(t('sdcard.libraryFailed', { msg: (e as Error).message }));
      return;
    } finally {
      setFetching(false);
    }
    setSelected(new Set());
    await onCopy(picked);
  };

  return (
    <Panel>
      <Header>
        <Title>
          {t('sdcard.library')}
          <Count>{files.length}</Count>
        </Title>
        <HeaderActions>
          <ActionButton
            type="button"
            onClick={() => void copy()}
            disabled={disabled || fetching || selected.size === 0}
          >
            {selected.size > 1
              ? t('sdcard.copyToCardN', { count: selected.size })
              : t('sdcard.copyToCard')}
          </ActionButton>
        </HeaderActions>
      </Header>
      {error && <ErrorLine>{error}</ErrorLine>}
      <FileList>
        {/* One column, to leave room for the notes. */}
        <div>
          {files.map((file, i) => (
            <FileRow
              key={file.name}
              type="button"
              aria-pressed={selected.has(file.name)}
              $selected={selected.has(file.name)}
              title={file.note ?? undefined}
              onClick={() => toggle(file.name)}
            >
              {hasLogos && (
                <LogoSlot>{logos[i] && <img src={logos[i]} alt="" width={22} height={22} />}</LogoSlot>
              )}
              <Name>{file.name}</Name>
              <Note $selected={selected.has(file.name)}>{file.note?.split('\n')[0]}</Note>
              {cardNames.has(file.name.toUpperCase()) && (
                <OnCard $selected={selected.has(file.name)}>✓ {t('sdcard.onCard')}</OnCard>
              )}
            </FileRow>
          ))}
        </div>
      </FileList>
    </Panel>
  );
}

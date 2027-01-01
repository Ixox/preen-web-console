import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { getPreenfm3Serial } from '../../serial/Preenfm3Serial';
import type { DirEntry } from '../../serial/preenfm3Parse';
import {
  MAX_WAVETABLE_FILES,
  WAVETABLE_DIR,
  cleanWavetableName,
  isListedBySynth,
  wavetablePath,
} from '../../wavetable/wavetable';
import {
  ActionButton,
  Count,
  Empty,
  ErrorLine,
  FileColumns,
  FileList,
  FileName,
  FileRow,
  Header,
  HeaderActions,
  Panel,
  Size,
  Title,
} from '../../screens/sdFileStyles';
import {
  DangerButton,
  Modal,
  ModalActions,
  ModalBody,
  ModalHeader,
  Muted,
  Overlay,
  TextInput,
  WarningLine,
} from './styles';

/** Keeps a few rows visible when the files to convert take most of the page. */
const CardPanel = styled(Panel)`
  flex: 0 1 auto;
  min-height: 200px;
`;

const baseName = (fileName: string) => fileName.replace(/\.[^.]*$/, '');

interface Props {
  /** `null` until the first listing. */
  files: DirEntry[] | null;
  loading: boolean;
  error: string | null;
  disabled: boolean;
  reload: () => Promise<void>;
}

/** Wavetables on the SD card: refresh, rename, delete. */
export function WavetableCardFiles({ files, loading, error, disabled, reload }: Props) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const chosen = (files ?? []).filter((f) => selected.has(f.name));
  const locked = disabled || loading || busy;

  const toggle = (name: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(name)) next.add(name);
      return next;
    });

  const open = (kind: 'rename' | 'delete') => {
    setActionError(null);
    if (kind === 'rename') setNewName(cleanWavetableName(baseName(chosen[0].name)));
    setDialog(kind);
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setDialog(null);
      setSelected(new Set());
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
    await reload();
  };

  const nameTaken =
    dialog === 'rename' &&
    (files ?? []).some((f) => f !== chosen[0] && f.name.toUpperCase() === `${newName}.WAV`);

  const canRename = !busy && chosen.length === 1 && newName !== '' && !nameTaken;

  const rename = () => {
    if (!canRename) return;
    const from = chosen[0].name;
    if (from.toUpperCase() === `${newName}.WAV`) {
      setDialog(null);
      return;
    }
    void run(() =>
      getPreenfm3Serial().renameFile(`${WAVETABLE_DIR}/${from}`, wavetablePath(newName)),
    );
  };

  const remove = () =>
    void run(async () => {
      for (const file of chosen) {
        await getPreenfm3Serial().deleteFile(`${WAVETABLE_DIR}/${file.name}`);
      }
    });

  return (
    <CardPanel>
      <Header>
        <Title>
          {t('wavetable.onCard')}
          <Count>
            {(files ?? []).filter(isListedBySynth).length} / {MAX_WAVETABLE_FILES}
          </Count>
          <Muted>{WAVETABLE_DIR}</Muted>
        </Title>
        <HeaderActions>
          <ActionButton type="button" onClick={() => void reload()} disabled={locked}>
            {t('wavetable.refresh')}
          </ActionButton>
          <ActionButton
            type="button"
            onClick={() => open('rename')}
            disabled={locked || chosen.length !== 1}
          >
            {t('wavetable.rename')}
          </ActionButton>
          <DangerButton
            type="button"
            onClick={() => open('delete')}
            disabled={locked || chosen.length === 0}
          >
            {t('wavetable.delete')}
          </DangerButton>
        </HeaderActions>
      </Header>

      {error && <ErrorLine>{error}</ErrorLine>}
      <FileList>
        {loading && !files && <Empty>{t('wavetable.loading')}</Empty>}
        {files?.length === 0 && <Empty>{t('wavetable.noFiles', { dir: WAVETABLE_DIR })}</Empty>}
        <FileColumns>
          {files?.map((file) => (
            <FileRow
              key={file.name}
              type="button"
              aria-pressed={selected.has(file.name)}
              $selected={selected.has(file.name)}
              onClick={() => toggle(file.name)}
            >
              <FileName>{file.name}</FileName>
              {!isListedBySynth(file) && <WarningLine>{t('wavetable.notListed')}</WarningLine>}
              <Size $selected={selected.has(file.name)}>{(file.size / 1024).toFixed(1)} KB</Size>
            </FileRow>
          ))}
        </FileColumns>
      </FileList>

      {dialog && chosen.length > 0 && (
        <Overlay onClick={() => !busy && setDialog(null)}>
          <Modal onClick={(e) => e.stopPropagation()}>
            <ModalHeader>
              {dialog === 'rename' ? t('wavetable.renameTitle') : t('wavetable.deleteTitle')}
            </ModalHeader>
            <ModalBody>
              {dialog === 'rename' ? (
                <>
                  {t('wavetable.renameBody', { name: chosen[0].name })}
                  <TextInput
                    value={newName}
                    autoFocus
                    spellCheck={false}
                    disabled={busy}
                    aria-label={t('wavetable.name')}
                    onChange={(e) => setNewName(cleanWavetableName(e.target.value))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') rename();
                      else if (e.key === 'Escape' && !busy) setDialog(null);
                    }}
                  />
                  {nameTaken && <ErrorLine>{t('wavetable.nameTaken')}</ErrorLine>}
                </>
              ) : (
                <>
                  {t('wavetable.deleteBody')}
                  <div>{chosen.map((f) => f.name).join(', ')}</div>
                </>
              )}
              <WarningLine>{t('wavetable.presetsWarning')}</WarningLine>
              {actionError && <ErrorLine>{actionError}</ErrorLine>}
            </ModalBody>
            <ModalActions>
              <ActionButton type="button" onClick={() => setDialog(null)} disabled={busy}>
                {t('wavetable.cancel')}
              </ActionButton>
              {dialog === 'rename' ? (
                <ActionButton type="button" onClick={rename} disabled={!canRename}>
                  {t('wavetable.rename')}
                </ActionButton>
              ) : (
                <DangerButton type="button" onClick={remove} disabled={busy}>
                  {t('wavetable.delete')}
                </DangerButton>
              )}
            </ModalActions>
          </Modal>
        </Overlay>
      )}
    </CardPanel>
  );
}

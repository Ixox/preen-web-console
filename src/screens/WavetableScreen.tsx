import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { StyledSelect } from '../components/StyledSelect';
import { WavetableCardFiles } from '../components/wavetable/WavetableCardFiles';
import { WavetableStack } from '../components/wavetable/WavetableStack';
import {
  Modal,
  ModalActions,
  ModalBody,
  ModalHeader,
  Muted,
  Overlay,
  StatusLine,
  TextInput,
  WarningLine,
} from '../components/wavetable/styles';
import {
  ActionButton,
  Empty,
  ErrorLine,
  FileList,
  Header,
  HeaderActions,
  Panel,
  Title,
} from './sdFileStyles';
import { TransferCancelledError, getPreenfm3Serial } from '../serial/Preenfm3Serial';
import type { DirEntry } from '../serial/preenfm3Parse';
import { useSerialConnection } from '../serial/useSerialConnection';
import {
  hasDuplicateName,
  uploadableItems,
  useWavetableStore,
  type WavetableItem,
} from '../stores/wavetableStore';
import {
  MAX_WAVETABLE_FILES,
  WAVETABLE_DIR,
  cleanWavetableName,
  frameSizeChoices,
  isWavFile,
  planUpload,
  wavetablePath,
} from '../wavetable/wavetable';

/** Fills the window under the navigation bar; the lists scroll inside. */
const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: max(320px, calc(100dvh - 72px));

  @media (max-width: 900px) {
    max-height: none;
  }
`;

const ConvertPanel = styled(Panel)`
  flex: none;
`;

/** Files to convert, with the preview of the selected one beside them. */
const Workspace = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 12px;
  align-items: start;

  @media (max-width: 900px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const ItemList = styled(FileList)`
  max-height: max(160px, 34dvh);
`;

const ItemRow = styled.div<{ $active: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 4px;
  background: ${(p) => (p.$active ? p.theme.colors.panel : 'transparent')};
  box-shadow: ${(p) => (p.$active ? `inset 3px 0 0 ${p.theme.colors.primary}` : 'none')};
  cursor: pointer;

  &:hover {
    background: ${(p) => p.theme.colors.panel};
  }
`;

/** Fixed width, so that the fields line up from row to row. */
const FrameCount = styled(Muted)`
  flex: none;
  width: 110px;
  text-align: right;
`;

const RemoveButton = styled.button`
  flex: none;
  width: 26px;
  height: 26px;
  padding: 0;
  font-size: 1rem;
  line-height: 1;
  color: ${(p) => p.theme.colors.textMuted};
  background: transparent;
  border: none;
  border-radius: 4px;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${(p) => p.theme.colors.text};
    background: ${(p) => p.theme.colors.buttonHover};
  }
`;

const ItemControls = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
`;

const SourceName = styled.button`
  flex: 1 1 140px;
  min-width: 0;
  padding: 0;
  font: inherit;
  font-size: 0.85rem;
  text-align: left;
  color: ${(p) => p.theme.colors.text};
  background: none;
  border: none;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const NameInput = styled(TextInput)`
  width: 110px;
`;

const ProgressTrack = styled.div`
  height: 6px;
  border-radius: 3px;
  overflow: hidden;
  background: ${(p) => p.theme.colors.background};
  border: 1px solid ${(p) => p.theme.colors.border};
`;

const ProgressFill = styled.div`
  height: 100%;
  background: ${(p) => p.theme.colors.primary};
`;

const Notes = styled.details`
  flex: none;
  padding: 0 4px;
  font-size: 0.8rem;
  line-height: 1.6;
  color: ${(p) => p.theme.colors.textMuted};

  summary {
    cursor: pointer;
  }

  ul {
    margin: 4px 0 0;
    padding-left: 18px;
  }
`;

/** List the wavetable folder. `null` when it does not exist yet. */
async function listCard(): Promise<DirEntry[] | null> {
  try {
    return await getPreenfm3Serial().listDir(WAVETABLE_DIR);
  } catch (e) {
    if (/opendir/.test((e as Error).message)) return null;
    throw e;
  }
}

export function WavetableScreen() {
  const { t } = useTranslation();
  const connected = useSerialConnection();
  const { items, activeId, upload, status } = useWavetableStore();
  const { addFile, setName, setFrameSize, setActive, remove, clear, setUpload, setStatus } =
    useWavetableStore.getState();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<DirEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [confirmReplace, setConfirmReplace] = useState<string[] | null>(null);
  const [checking, setChecking] = useState(false);

  const reload = useCallback(async () => {
    if (!connected) return;
    setLoading(true);
    setListError(null);
    try {
      const entries = (await listCard()) ?? [];
      setFiles(entries.filter(isWavFile).sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      setListError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [connected]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const active = items.find((item) => item.id === activeId) ?? null;
  const ready = uploadableItems(items);
  const locked = upload !== null || checking;

  const handleFiles = async (picked: File[]) => {
    setStatus(null);
    for (const file of picked) {
      try {
        addFile(file.name, await file.arrayBuffer());
      } catch (e) {
        setStatus({ ok: false, text: `${file.name}: ${(e as Error).message}` });
      }
    }
  };

  const pushAll = async () => {
    setConfirmReplace(null);
    const sent: string[] = [];
    let current = '';
    try {
      for (const [index, item] of ready.entries()) {
        current = item.name;
        const wav = item.converted!.wav;
        const step = { name: item.name, index: index + 1, count: ready.length, total: wav.length };
        setUpload({ ...step, loaded: 0 });
        await getPreenfm3Serial().pushFile(wavetablePath(item.name), wav, (loaded) =>
          setUpload({ ...step, loaded }),
        );
        sent.push(item.name);
        remove(item.id);
      }
      setStatus({ ok: true, text: t('wavetable.uploaded', { names: sent.join(', ') }) });
    } catch (e) {
      const reason =
        e instanceof TransferCancelledError
          ? t('wavetable.cancelled', { name: current })
          : t('wavetable.uploadFailed', { name: current, msg: (e as Error).message });
      const done = sent.length > 0 ? ` ${t('wavetable.uploaded', { names: sent.join(', ') })}` : '';
      setStatus({ ok: false, text: reason + done });
    } finally {
      setUpload(null);
    }
    await reload();
  };

  /** Check the card first: folder, number of files, names already used. */
  const handleUpload = async () => {
    setStatus(null);
    setChecking(true);
    try {
      let entries = await listCard();
      if (!entries) {
        await getPreenfm3Serial().makeDir(WAVETABLE_DIR);
        entries = [];
      }
      const plan = planUpload(entries, ready.map((item) => item.name));
      if (plan.tooMany) {
        setStatus({
          ok: false,
          text: t('wavetable.tooMany', { max: MAX_WAVETABLE_FILES, total: plan.total }),
        });
      } else if (plan.replaced.length > 0) {
        setConfirmReplace(plan.replaced);
      } else {
        void pushAll();
      }
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setChecking(false);
    }
  };

  const renderMessages = (item: WavetableItem) => {
    if (item.error) return <ErrorLine>{t(`wavetable.error.${item.error}`)}</ErrorLine>;
    const length = item.source?.samples.length ?? 0;
    return (
      <>
        {!item.name && <ErrorLine>{t('wavetable.nameEmpty')}</ErrorLine>}
        {item.name && hasDuplicateName(items, item) && (
          <ErrorLine>{t('wavetable.nameDuplicate')}</ErrorLine>
        )}
        {item.frameSize === null && <WarningLine>{t('wavetable.chooseFrameSize')}</WarningLine>}
        {item.frameSize !== null && length % item.frameSize !== 0 && (
          <WarningLine>{t('wavetable.notMultiple')}</WarningLine>
        )}
      </>
    );
  };

  return (
    <Container>
      <ConvertPanel>
        <Header>
          <Title>{t('wavetable.title')}</Title>
          <HeaderActions>
            <ActionButton
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={locked}
            >
              {t('wavetable.addFiles')}
            </ActionButton>
            <ActionButton type="button" onClick={clear} disabled={locked || items.length === 0}>
              {t('wavetable.clear')}
            </ActionButton>
            <ActionButton
              type="button"
              onClick={() => void handleUpload()}
              disabled={!connected || locked || ready.length === 0}
            >
              {t('wavetable.upload', { n: ready.length })}
            </ActionButton>
          </HeaderActions>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".wav,audio/wav,audio/x-wav"
            style={{ display: 'none' }}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = '';
              void handleFiles(picked);
            }}
          />
        </Header>

        {upload && (
          <>
            <Header>
              <Muted>
                {t('wavetable.uploading', {
                  name: upload.name,
                  index: upload.index,
                  total: upload.count,
                })}
              </Muted>
              <ActionButton type="button" onClick={() => getPreenfm3Serial().requestCancel()}>
                {t('wavetable.cancel')}
              </ActionButton>
            </Header>
            <ProgressTrack>
              <ProgressFill style={{ width: `${(100 * upload.loaded) / upload.total}%` }} />
            </ProgressTrack>
          </>
        )}
        {status && <StatusLine $ok={status.ok}>{status.text}</StatusLine>}

        {items.length === 0 ? (
          <Empty>{t('wavetable.empty')}</Empty>
        ) : (
          <Workspace>
            <ItemList>
              {items.map((item) => (
                <ItemRow key={item.id} $active={item.id === activeId} onClick={() => setActive(item.id)}>
                  <ItemControls>
                    <SourceName type="button" title={item.fileName}>
                      {item.fileName}
                    </SourceName>
                    {item.source && !(item.error && item.frameSize === null) && (
                      <>
                        <NameInput
                          value={item.name}
                          spellCheck={false}
                          disabled={locked}
                          aria-label={t('wavetable.name')}
                          title={t('wavetable.name')}
                          onChange={(e) => setName(item.id, cleanWavetableName(e.target.value))}
                        />
                        <StyledSelect
                          $width="150px"
                          value={item.frameSize ?? ''}
                          disabled={locked}
                          aria-label={t('wavetable.frameSize')}
                          title={t('wavetable.frameSize')}
                          onChange={(e) => setFrameSize(item.id, Number(e.target.value))}
                        >
                          {item.frameSize === null && <option value="">?</option>}
                          {frameSizeChoices(item.source).map((size) => (
                            <option key={size} value={size}>
                              {t('wavetable.samples', { n: size })}
                            </option>
                          ))}
                        </StyledSelect>
                      </>
                    )}
                    <FrameCount>
                      {item.converted &&
                        t('wavetable.frames', {
                          from: item.converted.sourceFrames,
                          to: item.converted.frames.length,
                        })}
                    </FrameCount>
                    <RemoveButton
                      type="button"
                      disabled={locked}
                      aria-label={t('wavetable.remove')}
                      title={t('wavetable.remove')}
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(item.id);
                      }}
                    >
                      ×
                    </RemoveButton>
                  </ItemControls>
                  {renderMessages(item)}
                </ItemRow>
              ))}
            </ItemList>
            {active?.converted && (
              <WavetableStack
                frames={active.converted.frames}
                label={t('wavetable.preview', { name: active.name })}
              />
            )}
          </Workspace>
        )}
      </ConvertPanel>

      {connected ? (
        <WavetableCardFiles
          files={files}
          loading={loading}
          error={listError}
          disabled={locked}
          reload={reload}
        />
      ) : (
        <Panel>
          <Empty>{t('wavetable.notConnected')}</Empty>
        </Panel>
      )}

      <Notes>
        <summary>{t('wavetable.notes')}</summary>
        <ul>
          <li>{t('wavetable.noteWhere')}</li>
          <li>{t('wavetable.noteReplaced')}</li>
          <li>{t('wavetable.noteLite')}</li>
          <li>{t('wavetable.noteBrightness')}</li>
        </ul>
      </Notes>

      {confirmReplace && (
        <Overlay onClick={() => setConfirmReplace(null)}>
          <Modal onClick={(e) => e.stopPropagation()}>
            <ModalHeader>{t('wavetable.replaceTitle')}</ModalHeader>
            <ModalBody>
              {t('wavetable.replaceBody')}
              <div>{confirmReplace.join(', ')}</div>
              <WarningLine>{t('wavetable.presetsWarning')}</WarningLine>
              <WarningLine>{t('wavetable.noteReplaced')}</WarningLine>
            </ModalBody>
            <ModalActions>
              <ActionButton type="button" onClick={() => setConfirmReplace(null)}>
                {t('wavetable.cancel')}
              </ActionButton>
              <ActionButton type="button" onClick={() => void pushAll()}>
                {t('wavetable.replace')}
              </ActionButton>
            </ModalActions>
          </Modal>
        </Overlay>
      )}
    </Container>
  );
}

export default WavetableScreen;

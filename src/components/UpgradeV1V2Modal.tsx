import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { type AvailableFirmware, formatFirmwareVersion } from '../firmware/availableFirmware';
import { firmwareFileUrl, loadLatestFirmware } from '../firmware/firmwareFiles';
import {
  Actions,
  Body,
  Button,
  CloseButton,
  Header,
  Modal,
  Overlay,
} from './flash/flashChrome';

/**
 * V1 firmware speaks a different console protocol, and its bootloader cannot
 * flash from the SD card — so both images must be replaced first. The STM32H743
 * ROM DFU cannot write flash bank 2 on some revisions, which rules out flashing
 * the application over USB; this dialog explains the SD-card path instead.
 */

const Text = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 0.95rem;
  line-height: 1.5;
  color: ${(p) => p.theme.colors.textMuted};

  p,
  ul {
    margin: 0;
  }

  ul {
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  strong {
    color: ${(p) => p.theme.colors.text};
  }
`;

const DownloadLink = styled(Button).attrs({ as: 'a' })`
  display: inline-block;
  text-decoration: none;
`;

export function UpgradeV1V2Modal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [bundled, setBundled] = useState<AvailableFirmware | null>(null);

  useEffect(() => {
    let alive = true;
    void loadLatestFirmware().then((fw) => {
      if (alive) setBundled(fw);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Overlay onClick={onClose}>
      <Modal onClick={(e) => e.stopPropagation()}>
        <Header>
          <span>{t('upgradeV1V2.title')}</span>
          <CloseButton type="button" onClick={onClose}>
            {t('upgradeV1V2.close')}
          </CloseButton>
        </Header>

        <Body>
          <Text>
            <p>{t('upgradeV1V2.intro')}</p>

            <p>
              <strong>{t('upgradeV1V2.bootloaderLabel')}</strong> —{' '}
              {t('upgradeV1V2.bootloaderText')}
            </p>

            <p>
              <strong>{t('upgradeV1V2.firmwareLabel')}</strong> —{' '}
              {t('upgradeV1V2.firmwareText')}
            </p>

            <ul>
              <li>{t('upgradeV1V2.sdCardOption')}</li>
              <li>{t('upgradeV1V2.bootloaderAccessOption')}</li>
            </ul>

            <p>{t('upgradeV1V2.flashText')}</p>
          </Text>
        </Body>

        <Actions>
          {bundled ? (
            <DownloadLink
              href={firmwareFileUrl(bundled)}
              download={bundled.file}
            >
              {t('upgradeV1V2.download', { version: formatFirmwareVersion(bundled) })}
            </DownloadLink>
          ) : null}
          <Button type="button" onClick={onClose}>
            {t('upgradeV1V2.close')}
          </Button>
        </Actions>
      </Modal>
    </Overlay>
  );
}

export default UpgradeV1V2Modal;
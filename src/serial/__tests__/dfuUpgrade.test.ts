import { describe, expect, it } from 'vitest';
import {
  FIRMWARE_ADDRESS,
  MAX_UPGRADE_IMAGE_BYTES,
  upgradeV1ToV2,
  validateUpgradeImage,
} from '../dfuUpgrade';
import { BOOTLOADER_ADDRESS } from '../bootloaderFlash';
import { makeFakeDfuDevice } from './fakeDfuDevice';

const hex = (address: number) => `0x${address.toString(16).padStart(8, '0')}`;

describe('validateUpgradeImage', () => {
  it('accepts an image inside the first flash bank', () => {
    expect(validateUpgradeImage('minimal firmware', FIRMWARE_ADDRESS, 321_304)).toBeNull();
  });

  it('accepts the largest image that ends exactly at the bank boundary', () => {
    expect(
      validateUpgradeImage('minimal firmware', FIRMWARE_ADDRESS, MAX_UPGRADE_IMAGE_BYTES),
    ).toBeNull();
  });

  it('rejects an image crossing 0x08100000', () => {
    expect(
      validateUpgradeImage('minimal firmware', FIRMWARE_ADDRESS, MAX_UPGRADE_IMAGE_BYTES + 1),
    ).toMatch(/0x08100000/);
  });

  it('rejects an empty image', () => {
    expect(validateUpgradeImage('bootloader', BOOTLOADER_ADDRESS, 0)).toMatch(/empty/);
  });
});

describe('upgradeV1ToV2', () => {
  it('writes the bootloader then the minimal firmware in one session', async () => {
    const events: string[] = [];
    const device = makeFakeDfuDevice(events);

    const images: number[] = [];
    await upgradeV1ToV2(
      { bootloader: new Uint8Array(1024), firmware: new Uint8Array(2048) },
      {
        device,
        onImage: (_image, index) => images.push(index),
      },
    );

    expect(images).toEqual([0, 1]);
    expect(events.filter((e) => e.startsWith('erase:'))).toEqual([
      `erase:${hex(BOOTLOADER_ADDRESS)}`,
      `erase:${hex(FIRMWARE_ADDRESS)}`,
    ]);
    // One SET_ADDRESS per 1 KB block: the first of each image is its base.
    const setAddresses = events.filter((e) => e.startsWith('setAddress:'));
    expect(setAddresses[0]).toBe(`setAddress:${hex(BOOTLOADER_ADDRESS)}`);
    expect(setAddresses[1]).toBe(`setAddress:${hex(FIRMWARE_ADDRESS)}`);
    expect(setAddresses.some((e) => parseInt(e.split(':')[1], 16) >= 0x0810_0000)).toBe(false);
    // One open, one reboot, one close for both images.
    expect(events.filter((e) => e === 'open')).toHaveLength(1);
    expect(events.filter((e) => e === 'manifest')).toHaveLength(1);
    expect(events.filter((e) => e === 'close')).toHaveLength(1);
    expect(events[events.length - 1]).toBe('close');
  });

  it('refuses to start when an image would cross the bank boundary', async () => {
    const events: string[] = [];
    const device = makeFakeDfuDevice(events);

    await expect(
      upgradeV1ToV2(
        {
          bootloader: new Uint8Array(1024),
          firmware: new Uint8Array(MAX_UPGRADE_IMAGE_BYTES + 1),
        },
        { device },
      ),
    ).rejects.toThrow(/0x08100000/);

    expect(events).toEqual([]);
  });
});
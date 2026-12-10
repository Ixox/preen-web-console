import type { USBDevice } from '../webUsb';

/**
 * Minimal DFU device that records the DfuSe sequence it receives. Events are
 * `open`, `erase:<hex address>`, `setAddress:<hex address>`, `write`,
 * `manifest`, `abort` and `close`.
 */
export function makeFakeDfuDevice(events: string[]): USBDevice {
  const descriptor = new Uint8Array(9);
  descriptor[0] = 9;
  descriptor[1] = 0x21;
  new DataView(descriptor.buffer).setUint16(5, 2048, true);

  let pendingStates: number[] = [];
  const fake = {
    opened: false,
    configuration: {
      configurationValue: 1,
      interfaces: [
        {
          interfaceNumber: 0,
          alternate: { alternateSetting: 0, interfaceClass: 0xfe, endpoints: [] },
          alternates: [
            {
              alternateSetting: 0,
              interfaceClass: 0xfe,
              interfaceSubclass: 0x01,
              interfaceName: '@Internal Flash  /0x08000000/16*128Kg',
              endpoints: [],
              extraData: new DataView(descriptor.buffer),
            },
          ],
          claimed: false,
        },
      ],
    },
    async open() {
      this.opened = true;
      events.push('open');
    },
    async close() {
      events.push('close');
    },
    async selectConfiguration() {},
    async claimInterface() {},
    async releaseInterface() {},
    async selectAlternateInterface() {},
    async reset() {},
    async controlTransferOut(
      setup: { request: number },
      data?: BufferSource,
    ): Promise<{ bytesWritten: number; status: 'ok' }> {
      const bytes = data ? toBytes(data) : [];
      if (setup.request === 0x06) {
        events.push('abort');
        pendingStates = [2];
      } else if (bytes[0] === 0x41) {
        events.push(`erase:${readAddress(bytes)}`);
        pendingStates = [3, 4, 5];
      } else if (bytes[0] === 0x21) {
        events.push(`setAddress:${readAddress(bytes)}`);
        pendingStates = [3, 4, 5];
      } else if (bytes.length === 0) {
        events.push('manifest');
        pendingStates = [6, 7];
      } else {
        events.push('write');
        pendingStates = [3, 4, 5];
      }
      return { bytesWritten: bytes.length, status: 'ok' };
    },
    async controlTransferIn(): Promise<{ data: DataView; status: 'ok' }> {
      const state = pendingStates.length ? pendingStates.shift()! : 5;
      const buf = new Uint8Array(6);
      buf[4] = state;
      return { data: new DataView(buf.buffer), status: 'ok' };
    },
  };
  return fake as unknown as USBDevice;
}

/** DfuSe commands carry a 4-byte little-endian address after the command byte. */
function readAddress(bytes: number[]): string {
  const value =
    (bytes[1] ?? 0) | ((bytes[2] ?? 0) << 8) | ((bytes[3] ?? 0) << 16) | ((bytes[4] ?? 0) << 24);
  return `0x${(value >>> 0).toString(16).padStart(8, '0')}`;
}

function toBytes(data: BufferSource): number[] {
  if (ArrayBuffer.isView(data)) {
    return Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }
  return Array.from(new Uint8Array(data));
}

import { create } from 'zustand';
import {
  WavetableError,
  convertWavetable,
  detectFrameSize,
  proposeWavetableName,
  readWavetable,
  type ConvertedWavetable,
  type WavetableErrorCode,
  type WavetableSource,
} from '../wavetable/wavetable';

export interface WavetableItem {
  id: number;
  fileName: string;
  /** Name on the card, without extension. */
  name: string;
  source: WavetableSource | null;
  /** `null` until the user chooses one, when it cannot be detected. */
  frameSize: number | null;
  converted: ConvertedWavetable | null;
  error: WavetableErrorCode | null;
}

export interface WavetableUpload {
  name: string;
  index: number;
  count: number;
  loaded: number;
  total: number;
}

interface WavetableStore {
  items: WavetableItem[];
  activeId: number | null;
  /** Upload in progress. Here so that it survives a change of tab. */
  upload: WavetableUpload | null;
  status: { ok: boolean; text: string } | null;
  addFile: (fileName: string, bytes: ArrayBuffer) => void;
  setName: (id: number, name: string) => void;
  setFrameSize: (id: number, frameSize: number) => void;
  setActive: (id: number) => void;
  remove: (id: number) => void;
  clear: () => void;
  setUpload: (upload: WavetableUpload | null) => void;
  setStatus: (status: { ok: boolean; text: string } | null) => void;
}

let nextId = 1;

function errorCode(e: unknown): WavetableErrorCode {
  if (e instanceof WavetableError) return e.code;
  throw e;
}

function convert(
  source: WavetableSource,
  frameSize: number | null,
): Pick<WavetableItem, 'frameSize' | 'converted' | 'error'> {
  if (frameSize === null) return { frameSize, converted: null, error: null };
  try {
    return { frameSize, converted: convertWavetable(source.samples, frameSize), error: null };
  } catch (e) {
    return { frameSize, converted: null, error: errorCode(e) };
  }
}

/** Wavetables waiting to be uploaded. In memory only. */
export const useWavetableStore = create<WavetableStore>()((set) => ({
  items: [],
  activeId: null,
  upload: null,
  status: null,
  addFile: (fileName, bytes) => {
    let source: WavetableSource | null = null;
    let result: Pick<WavetableItem, 'frameSize' | 'converted' | 'error'>;
    try {
      source = readWavetable(bytes);
      result = convert(source, detectFrameSize(source));
    } catch (e) {
      result = { frameSize: null, converted: null, error: errorCode(e) };
    }
    const id = nextId++;
    set((s) => ({
      items: [
        ...s.items,
        {
          id,
          fileName,
          name: proposeWavetableName(fileName, s.items.map((item) => item.name)),
          source,
          ...result,
        },
      ],
      activeId: s.activeId ?? id,
    }));
  },
  setName: (id, name) =>
    set((s) => ({ items: s.items.map((item) => (item.id === id ? { ...item, name } : item)) })),
  setFrameSize: (id, frameSize) =>
    set((s) => ({
      items: s.items.map((item) =>
        item.id === id && item.source ? { ...item, ...convert(item.source, frameSize) } : item,
      ),
    })),
  setActive: (activeId) => set({ activeId }),
  remove: (id) =>
    set((s) => {
      const items = s.items.filter((item) => item.id !== id);
      return { items, activeId: s.activeId === id ? (items[0]?.id ?? null) : s.activeId };
    }),
  clear: () => set({ items: [], activeId: null }),
  setUpload: (upload) => set({ upload }),
  setStatus: (status) => set({ status }),
}));

/** Items that can be uploaded: converted, with a name that no other one has. */
export function uploadableItems(items: WavetableItem[]): WavetableItem[] {
  return items.filter((item) => item.converted && item.name && !hasDuplicateName(items, item));
}

/** Refused files are ignored: they are never uploaded. */
export function hasDuplicateName(items: WavetableItem[], item: WavetableItem): boolean {
  return items.some((other) => other.id !== item.id && !other.error && other.name === item.name);
}

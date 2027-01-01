#!/usr/bin/env python3
"""Write a small .txt next to each .BNK of ../banks: the engine and the number
of distinct patches, for example "preenWave: 42 patches".

    python3 utils/make_bank_txt.py

A new .txt is created. An existing one is only changed if its text is different,
and after a confirmation.
"""

import sys
from pathlib import Path

SLOT = 1024
# 4 bytes at SLOT - 5: see PersistenceMagic.h and the *_PRESET_MAGIC of each engine
# in the preenfm3 firmware.
ENGINES = {
    0: "PFM3",
    292928062: "PFM3",
    1297303090: "DX7",
    0x44393039: "909",
    0x44393042: "909",
    0x54333033: "303",
    0x4A50384B: "JT8000",
    0x50534D50: "preenSamp",
    0x50575631: "preenWave",
    0x50575432: "preenWave",
    0x42594F53: "BYOS",
    0x464D4E31: "FMini",
}
# "JP81", 114 parameters.
OLD_JT8000 = 0x4A503831


def describe(bank):
    """The text for a bank. ValueError if the bank cannot be read."""
    data = bank.read_bytes()
    if not data or len(data) % SLOT:
        raise ValueError(f"{len(data)} bytes is not the size of a bank")
    slots = [data[i : i + SLOT] for i in range(0, len(data), SLOT)]

    # The same patch fills the end of a bank. Found nowhere else, it is the empty
    # patch ("Init"), not one of the sounds.
    end = len(slots)
    while end > 0 and slots[end - 1] == slots[-1]:
        end -= 1
    used = slots[:end] if len(slots) - end > 1 else slots

    counts = {}
    for slot in dict.fromkeys(used):
        magic = int.from_bytes(slot[SLOT - 5 : SLOT - 1], "little")
        if magic == OLD_JT8000:
            raise ValueError("old JT8000 format, the firmware does not load it any more")
        if magic not in ENGINES:
            raise ValueError(f"unknown engine, magic 0x{magic:08X}")
        counts[ENGINES[magic]] = counts.get(ENGINES[magic], 0) + 1
    if not counts:
        raise ValueError("only empty patches")
    return "".join(f"{name}: {n} patch{'es' if n > 1 else ''}\n" for name, n in counts.items())


def confirmed(question):
    try:
        return input(question).strip().lower() in ("y", "yes")
    except EOFError:
        print()
        return False


def main():
    folder = Path(__file__).resolve().parent.parent / "banks"
    failed = False
    for bank in sorted(p for p in folder.iterdir() if p.suffix.lower() == ".bnk"):
        try:
            text = describe(bank)
        except ValueError as error:
            print(f"{bank.name}: SKIPPED, {error}")
            failed = True
            continue
        target = bank.with_suffix(".txt")
        shown = text.strip().replace("\n", ", ")
        if not target.exists():
            target.write_text(text, encoding="utf-8")
            print(f"{target.name}: created, {shown}")
            continue
        old = target.read_text(encoding="utf-8", errors="replace")
        if old == text:
            print(f"{target.name}: no change, {shown}")
            continue
        print(f"{target.name}: different\n  now: {old.strip()}\n  new: {text.strip()}")
        if confirmed("  Update it? [y/N] "):
            target.write_text(text, encoding="utf-8")
            print("  updated")
        else:
            print("  kept")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

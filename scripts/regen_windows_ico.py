"""Regenerate Windows icon.ico with classic BMP/DIB frames (NSIS-friendly).

PNG-compressed ICO frames are fine for many Windows shells, but NSIS installer
icons often fall back to the generic setup glyph unless the ICO uses classic
BMP/DIB entries. Tauri also expects 16/24/32/48/64/256 layers, with 32px first.
"""

from __future__ import annotations

import struct
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "src" / "assets" / "askoract-app-icon-master.png"
OUT_ICO = ROOT / "src-tauri" / "icons" / "icon.ico"

# Tauri docs: 32px should be first for optimal Windows display.
SIZES = [32, 16, 24, 48, 64, 256]


def _resample_filter():
    if hasattr(Image, "Resampling"):
        return Image.Resampling.LANCZOS
    return Image.LANCZOS


def dib_entry(im: Image.Image) -> bytes:
    rgba = im.convert("RGBA")
    w, h = rgba.size
    xor = bytearray()
    for y in range(h - 1, -1, -1):  # bottom-up
        for x in range(w):
            r, g, b, a = rgba.getpixel((x, y))
            xor.extend((b, g, r, a))
    row_and = ((w + 31) // 32) * 4
    and_mask = bytes(row_and * h)  # opaque; alpha channel carries transparency
    header = struct.pack(
        "<IIIHHIIIIII",
        40,  # biSize
        w,
        h * 2,  # XOR + AND height
        1,  # planes
        32,  # bit count
        0,  # BI_RGB
        len(xor),
        0,
        0,
        0,
        0,
    )
    return header + bytes(xor) + and_mask


def write_ico(path: Path, images: list[Image.Image]) -> None:
    count = len(images)
    entries = [dib_entry(im) for im in images]
    offset = 6 + count * 16
    header = struct.pack("<HHH", 0, 1, count)
    dir_entries = bytearray()
    blobs = bytearray()
    for im, data in zip(images, entries):
        w, h = im.size
        dir_entries += struct.pack(
            "<BBBBHHII",
            0 if w >= 256 else w,
            0 if h >= 256 else h,
            0,
            0,
            1,  # planes
            32,  # bitcount
            len(data),
            offset + len(blobs),
        )
        blobs += data
    path.write_bytes(header + bytes(dir_entries) + bytes(blobs))


def verify_bmp_ico(path: Path) -> None:
    data = path.read_bytes()
    count = struct.unpack_from("<H", data, 4)[0]
    off = 6
    for i in range(count):
        w, h, _, _, planes, bpp, size, ioff = struct.unpack_from("<BBBBHHII", data, off)
        w = 256 if w == 0 else w
        h = 256 if h == 0 else h
        magic = data[ioff : ioff + 8]
        bi_size = struct.unpack_from("<I", data, ioff)[0]
        if magic[:4] == b"\x89PNG":
            raise SystemExit(f"frame {i} ({w}x{h}) is PNG-compressed; NSIS needs BMP/DIB")
        if bi_size != 40:
            raise SystemExit(f"frame {i} ({w}x{h}) missing BITMAPINFOHEADER (biSize={bi_size})")
        print(f"  [{i}] {w}x{h} planes={planes} bpp={bpp} size={size} BMP/DIB")
        off += 16


def main() -> int:
    if not MASTER.is_file():
        print(f"missing master icon: {MASTER}", file=sys.stderr)
        return 1
    master = Image.open(MASTER).convert("RGBA")
    if master.size[0] != master.size[1]:
        print(f"master must be square, got {master.size}", file=sys.stderr)
        return 1
    filt = _resample_filter()
    images = [master.resize((size, size), filt) for size in SIZES]
    write_ico(OUT_ICO, images)
    print(f"wrote {OUT_ICO} ({OUT_ICO.stat().st_size} bytes), frames={len(images)}")
    verify_bmp_ico(OUT_ICO)
    print("OK: all ICO frames are classic BMP/DIB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

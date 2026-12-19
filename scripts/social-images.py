"""Profile pictures and banners for DOSCAPE's social accounts (docs/social/).

Drawn the same way as the app icon and store art (scripts/make-art.py): real
1-bit pixels of the game's own screen font plus the padlock, scaled up by whole
numbers, green phosphor on a dark screen with scan lines. Run it again after
any change to the logo:

    python scripts/social-images.py            # everything
    python scripts/social-images.py x-header   # just the files whose name contains this

Needs Python 3 with Pillow (the same as make-art.py; no other packages).
Writes art/social/. The table of sizes and where each one goes is in
docs/social/README.md ("Pictures").
"""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'art' / 'social'

# Reuse the brand art's own drawing code (the file name has a hyphen, so load it by path).
_spec = importlib.util.spec_from_file_location('make_art', ROOT / 'scripts' / 'make-art.py')
art = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(art)

BIO = 'A retro text escape room on a 1993 PC. Type your way out.'
BOOT = ['LOCKBIOS (C) 1991 Lock Systems', 'Memory test: 640K OK', '', 'C:\\>DOSCAPE']


def bitmap(text: str) -> list[str]:
    return art.trim(art.full_text_bitmap(text))


def dim(layer: Image.Image, pct: int) -> Image.Image:
    layer.putalpha(layer.getchannel('A').point(lambda v: v * pct // 100))
    return layer


def banner(w: int, h: int, *, safe_w: float, safe_h: float, cx: float = 0.5, slogan: bool = True,
           bio: bool = True, boot: bool = True, cy: float = 0.5) -> Image.Image:
    """A phosphor screen with the logo, slogan and bio line centred in a safe area.

    `safe_w`, `safe_h`: the part of the picture that is always visible (pixels);
    everything important stays inside it. `cx`, `cy`: where its centre is (fraction of w, h).
    """
    im = art.screen(w, h, scan=max(3, h // 180))

    if boot:
        # A faint boot screen, top left: it says "this is a DOS PC". Outside the safe area it is decoration only.
        u = max(1, round(h / 240))
        y = u * 12
        for line in BOOT:
            if line:
                im.alpha_composite(dim(art.paint(bitmap(line), u, art.LO), 40), (u * 12, y))
            y += u * 16

    # The biggest logo that fits the safe area (a multiple of 3 when the slogan is
    # drawn, so the slogan's pixels stay square). Everything is centred.
    bio_bm = bitmap(BIO)
    slogan_bm = bitmap(art.SLOGAN)
    step = 3 if slogan else 1

    def build(unit: int) -> list[Image.Image]:
        parts = [art.logo(unit)]
        if slogan:
            su = max(1, unit // 3)
            parts.append(art.paint(slogan_bm, su, art.LO))
        if bio:
            tu = int(safe_w * 0.9) // len(bio_bm[0])
            if tu >= 2:
                parts.append(art.paint(bio_bm, min(tu, max(2, unit // 4)), art.FG))
        return parts

    def height(parts: list[Image.Image], unit: int) -> int:
        return sum(p.height for p in parts) + unit * 2 * (len(parts) - 1)

    unit = step
    while True:
        nxt = unit + step
        parts = build(nxt)
        if parts[0].width > safe_w * 0.86 or height(parts, nxt) > safe_h * 0.9:
            break
        unit = nxt
    parts = build(unit)
    gap = unit * 2
    y = round(h * cy - height(parts, unit) / 2)
    for layer in parts:
        art.place(im, layer, w * cx, y + layer.height / 2)
        y += layer.height + gap
    return im


def avatar(size: int) -> Image.Image:
    return art.icon(size)


# name -> how to draw it. Sizes are each platform's own (see docs/social/README.md).
FILES = {
    'avatar-800.png': lambda: avatar(800),                       # any round profile picture
    'discord-server-icon-512.png': lambda: avatar(512),
    'youtube-banner-2560x1440.png': lambda: banner(2560, 1440, safe_w=1546, safe_h=423),
    'x-header-1500x500.png': lambda: banner(1500, 500, safe_w=1200, safe_h=250),
    'bluesky-banner-3000x1000.png': lambda: banner(3000, 1000, safe_w=2000, safe_h=400, cx=0.58),
    'facebook-cover-1640x924.png': lambda: banner(1640, 924, safe_w=1300, safe_h=420),
    'discord-banner-960x540.png': lambda: banner(960, 540, safe_w=800, safe_h=330),
    'twitch-banner-1200x480.png': lambda: banner(1200, 480, safe_w=900, safe_h=260, cx=0.56),
    'linkedin-banner-1128x191.png': lambda: banner(1128, 191, safe_w=760, safe_h=150, cx=0.58, slogan=False, bio=False, boot=False),
    'reddit-banner-1920x384.png': lambda: banner(1920, 384, safe_w=1000, safe_h=300),
}


def main(args: list[str]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    want = [n for n in FILES if not args or any(a in n for a in args)]
    if not want:
        sys.exit(f'No picture matches {args}. Known: {", ".join(FILES)}')
    print('Social pictures (art/social/):')
    for name in want:
        art.save(FILES[name](), OUT / name, rgb=True)


if __name__ == '__main__':
    main(sys.argv[1:])

"""DOSCAPE brand art: logo, app icons, splash screens and store images.

Everything is drawn from real 1-bit pixels of the game's own screen font
(VGA 8x16, src/fonts) plus the padlock below, then scaled up by
whole numbers so the pixels stay square. Run it again after any change:

    python scripts/make-art.py

Needs Python 3 with Pillow (pip install pillow). Writes to art/, public/,
android/app/src/main/res/ and ios/App/App/Assets.xcassets/.
"""
from __future__ import annotations

import io
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / 'src/fonts/vga-8x16.woff'
ART = ROOT / 'art'
RES = ROOT / 'android/app/src/main/res'
XCA = ROOT / 'ios/App/App/Assets.xcassets'
PUBLIC = ROOT / 'public'

GAME = 'DOSCAPE'
SLOGAN = 'Abort, Retry, Escape?'

# The screen colours from src/style.css (green phosphor, hue 145).
BG = (10, 18, 12)        # --bg
EDGE = (5, 10, 6)        # --bg-edge
FG = (79, 220, 108)      # --fg     normal intensity
HI = (185, 255, 196)     # --fg-hi  high intensity
LO = (47, 138, 69)       # --fg-lo  dim
INK = (14, 22, 16)       # near-black, for the flat logo on light paper

# The padlock: the mark of the game. Its body is a capital letter's height
# and sits on the baseline; the shackle rises 2 pixels above the capitals
# (9 x 12 pixels). Smaller than this, a padlock reads as an "A" or a "6".
PADLOCK = [
    '..#####..',
    '.##...##.',
    '.##...##.',
    '.##...##.',
    '#########',
    '#########',
    '####.####',
    '####.####',
    '####.####',
    '#########',
    '#########',
    '#########',
]
CAP_TOP, CAP_H = 2, 10   # capital letters sit on rows 2-11 of the 16-row cell


# ---------------------------------------------------------------- bitmaps --
# A bitmap is a list of strings, '#' = lit pixel.

def text_bitmap(text: str) -> list[str]:
    """The text as the font draws it, cropped to the capital-letter rows."""
    font = ImageFont.truetype(str(FONT), 16)
    im = Image.new('1', (8 * len(text), 16), 0)
    d = ImageDraw.Draw(im)
    d.fontmode = '1'
    d.text((0, 0), text, font=font, fill=1)
    rows = [''.join('#' if im.getpixel((x, y)) else '.' for x in range(im.width))
            for y in range(CAP_TOP, CAP_TOP + CAP_H)]
    return rows


def full_text_bitmap(text: str) -> list[str]:
    """Like text_bitmap, but keeps descenders (rows 2-13), for lower case."""
    font = ImageFont.truetype(str(FONT), 16)
    im = Image.new('1', (8 * len(text), 16), 0)
    d = ImageDraw.Draw(im)
    d.fontmode = '1'
    d.text((0, 0), text, font=font, fill=1)
    return [''.join('#' if im.getpixel((x, y)) else '.' for x in range(im.width))
            for y in range(CAP_TOP, CAP_TOP + 12)]


def trim(bm: list[str]) -> list[str]:
    cols = [x for x in range(len(bm[0])) if any(r[x] == '#' for r in bm)]
    return [r[cols[0]:cols[-1] + 1] for r in bm]


def beside(*parts: tuple[list[str], int]) -> list[str]:
    """Join bitmaps left to right; each comes with the gap after it."""
    h = max(len(p) for p, _ in parts)
    out = [''] * h
    for bm, gap in parts:
        w = len(bm[0])
        pad = (h - len(bm)) // 2
        for y in range(h):
            src = y - pad
            out[y] += (bm[src] if 0 <= src < len(bm) else '.' * w) + '.' * gap
    return out


def chevron() -> list[str]:
    """The font's own '>' (5 x 9), centred on the 10-row cap height."""
    bm = trim(text_bitmap('>'))
    rows = [r for r in bm if '#' in r]
    return rows + ['.' * len(rows[0])]


def raise_to_lock(bm: list[str]) -> list[str]:
    """Blank rows on top, so text and padlock share a baseline."""
    return ['.' * len(bm[0])] * (len(PADLOCK) - len(bm)) + bm


# The two marks, made of font pixels and the padlock:
WORD = trim(text_bitmap(GAME))
MARK = beside((raise_to_lock(chevron()), 3), (PADLOCK, 0))   # >  [padlock]
LOGO = beside((raise_to_lock(WORD), 3), (PADLOCK, 0))        # DOSCAPE[padlock]
LOGO_CURSOR_X = len(WORD[0]) + 3                       # where the cursor starts
MARK_CURSOR_X = len(chevron()[0]) + 3


# ---------------------------------------------------------------- drawing --

def paint(bm: list[str], unit: int, colour, *, hi_from: int | None = None,
          hi=HI, gap: float = 0.0) -> Image.Image:
    """Draw a bitmap at `unit` screen pixels per font pixel (RGBA, transparent).
    Columns from `hi_from` on are drawn in the high-intensity colour.
    `gap` darkens the bottom of each pixel row, like a CRT's scan lines."""
    w, h = len(bm[0]), len(bm)
    im = Image.new('RGBA', (w * unit, h * unit), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    g = round(unit * gap)
    for y, row in enumerate(bm):
        for x, c in enumerate(row):
            if c != '#':
                continue
            col = hi if hi_from is not None and x >= hi_from else colour
            d.rectangle([x * unit, y * unit, (x + 1) * unit - 1, (y + 1) * unit - 1 - g], fill=col + (255,))
    return im


def glow(layer: Image.Image, radius: float, strength: float = 0.75) -> Image.Image:
    """Phosphor bloom: the layer blurred, under itself."""
    pad = int(radius * 3)
    big = Image.new('RGBA', (layer.width + 2 * pad, layer.height + 2 * pad), (0, 0, 0, 0))
    big.alpha_composite(layer, (pad, pad))
    blur = big.filter(ImageFilter.GaussianBlur(radius))
    a = blur.getchannel('A').point(lambda v: min(255, int(v * strength)))
    blur.putalpha(a)
    wide = big.filter(ImageFilter.GaussianBlur(radius * 3))
    wide.putalpha(wide.getchannel('A').point(lambda v: min(255, int(v * strength * 0.5))))
    out = Image.new('RGBA', big.size, (0, 0, 0, 0))
    out.alpha_composite(wide)
    out.alpha_composite(blur)
    out.alpha_composite(big)
    return out, pad


def screen(w: int, h: int, *, scan: int = 0, vignette: float = 0.55, base=BG) -> Image.Image:
    """A dark phosphor screen: lit in the middle, dark at the edges."""
    # Radial light, drawn small and scaled up (smooth and fast).
    s = 256
    m = Image.radial_gradient('L').resize((s, s))           # 0 centre .. 255 edge
    m = m.resize((w, h), Image.BICUBIC)
    lit = Image.new('RGB', (w, h), tuple(min(255, int(c * 1.35)) for c in base))
    dark = Image.new('RGB', (w, h), EDGE)
    mask = m.point(lambda v: int(min(255, v * vignette * 1.6)))
    im = Image.composite(dark, lit, mask)
    if scan:
        lines = Image.new('L', (w, h), 0)
        d = ImageDraw.Draw(lines)
        for y in range(0, h, scan):
            d.rectangle([0, y + scan // 2, w, y + scan - 1], fill=60)
        im = Image.composite(Image.new('RGB', (w, h), EDGE), im, lines)
    return im.convert('RGBA')


def place(canvas: Image.Image, layer: Image.Image, cx: float, cy: float, *,
          bloom: float = 0, strength: float = 0.75) -> None:
    if bloom:
        layer, pad = glow(layer, bloom, strength)
    canvas.alpha_composite(layer, (round(cx - layer.width / 2), round(cy - layer.height / 2)))


def save(im: Image.Image, path: Path, *, rgb: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    (im.convert('RGB') if rgb else im).save(path, optimize=True)
    print('  ', path.relative_to(ROOT), f'{im.width}x{im.height}')


# ------------------------------------------------------------- the pieces --

def icon(size: int, *, fill: float = 0.62, bloom: bool = True) -> Image.Image:
    """The app icon: '>' and the padlock on a glowing dark screen."""
    big = 1024
    unit = int(big * fill / len(MARK[0]))
    im = screen(big, big, vignette=0.7)
    mark = paint(MARK, unit, FG, hi_from=MARK_CURSOR_X)
    # Nudge right a little: the cursor is heavier than the chevron.
    place(im, mark, big / 2 + unit * 0.25, big / 2, bloom=unit * 0.55 if bloom else 0)
    return im.resize((size, size), Image.LANCZOS) if size != big else im


def adaptive_foreground(px: int) -> Image.Image:
    """Android adaptive-icon foreground (108dp, the mark in the 66dp safe circle)."""
    big = 1080
    unit = 30   # mark is 18x12 units -> 540x360, diagonal 649 < 660 safe circle
    im = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    place(im, paint(MARK, unit, FG, hi_from=MARK_CURSOR_X), big / 2 + unit * 0.25, big / 2, bloom=unit * 0.55)
    return im.resize((px, px), Image.LANCZOS)


def adaptive_background(px: int) -> Image.Image:
    return screen(px, px, vignette=0.7)


def adaptive_monochrome(px: int) -> Image.Image:
    """Android 13 themed icon: the mark in one flat colour, the system tints it."""
    big = 1080
    im = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    place(im, paint(MARK, 30, (255, 255, 255)), big / 2 + 30 * 0.25, big / 2)
    return im.resize((px, px), Image.LANCZOS)


def round_mask(im: Image.Image) -> Image.Image:
    s = im.width * 4
    m = Image.new('L', (s, s), 0)
    ImageDraw.Draw(m).ellipse([0, 0, s - 1, s - 1], fill=255)
    out = im.copy()
    out.putalpha(ImageChops.multiply(im.getchannel('A'), m.resize(im.size, Image.LANCZOS)))
    return out


def logo(unit: int, *, colour=FG, cursor=HI, bloom: bool = True, slogan: bool = False,
         slogan_colour=LO) -> Image.Image:
    """The wordmark DOSCAPE + padlock, optionally with the slogan below.
    Transparent background."""
    word = paint(LOGO, unit, colour, hi_from=LOGO_CURSOR_X, hi=cursor)
    parts = [word]
    if slogan:
        su = max(1, unit // 3)
        tag = paint(trim(full_text_bitmap(SLOGAN)), su, slogan_colour)
        parts.append(tag)
    gap = unit * 4 if slogan else 0
    w = max(p.width for p in parts)
    h = sum(p.height for p in parts) + gap
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    im.alpha_composite(word, ((w - word.width) // 2, 0))
    if slogan:
        # Line the slogan up with the left edge of the word, as on a DOS screen.
        im.alpha_composite(parts[1], (0, word.height + gap))
    if bloom:
        im, _ = glow(im, unit * 0.5)
    return im


def svg(bm: list[str], path: Path, *, colour='#4fdc6c', hi_from=None, hi='#b9ffc4',
        bg: str | None = None, pad: int = 0, square: bool = False) -> None:
    """A crisp vector version, one rectangle per run of lit pixels."""
    w, h = len(bm[0]), len(bm)
    W, H = w + 2 * pad, h + 2 * pad
    ox = oy = pad
    if square:
        W = H = max(W, H)
        ox, oy = (W - w) / 2, (H - h) / 2
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:g} {H:g}" shape-rendering="crispEdges">',
           f'<title>{GAME}</title>']
    if bg:
        out.append(f'<rect width="{W:g}" height="{H:g}" fill="{bg}"/>')
    for y, row in enumerate(bm):
        x = 0
        while x < w:
            if row[x] != '#':
                x += 1
                continue
            col = hi if hi_from is not None and x >= hi_from else colour
            start = x
            while x < w and row[x] == '#' and (hi if hi_from is not None and x >= hi_from else colour) == col:
                x += 1
            out.append(f'<rect x="{start + ox:g}" y="{y + oy:g}" width="{x - start}" height="1" fill="{col}"/>')
    out.append('</svg>')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text('\n'.join(out) + '\n', encoding='utf-8')
    print('  ', path.relative_to(ROOT))


def poster(w: int, h: int, *, logo_w: float = 0.7, slogan: bool = True, scan: int | None = None,
           text_lines: bool = True, show_logo: bool = True) -> Image.Image:
    """Store art: a phosphor screen with a DOS prompt and the logo."""
    scan = scan if scan is not None else max(3, h // 180)
    im = screen(w, h, scan=scan)
    if text_lines:
        # A faint boot screen behind, top left: it says "this is a DOS PC".
        u = max(1, round(min(h / 210, w / 330)))  # boot text fits the width too
        lines = ['LOCKBIOS (C) 1991 Lock Systems', 'Memory test: 640K OK', '', f'C:\\>{GAME}']
        y = u * 14
        text_bottom = y + u * 16 * len(lines)
        for line in lines:
            if line:
                bm = trim(full_text_bitmap(line))
                layer = paint(bm, u, LO)
                layer.putalpha(layer.getchannel('A').point(lambda v: v * 45 // 100))
                im.alpha_composite(layer, (u * 12, y))
            y += u * 16
    else:
        text_bottom = 0
    if show_logo:
        unit = max(1, int(w * logo_w / len(LOGO[0])))
        lg = logo(unit, slogan=slogan)
        # Centre in the space under the boot text (or the middle, if lower).
        cy = max(h / 2, (text_bottom + h) / 2 - unit)
        place(im, lg, w / 2, cy)
    return im


def app_store_header(w: int = 3840, h: int = 1646) -> Image.Image:
    """App Store product page header (21:9). Apple crops it for other screen shapes,
    so the logo stays small and in the middle; the boot text is only decoration."""
    im = screen(w, h, scan=6)
    u = 5
    y = u * 16
    for line in ['LOCKBIOS (C) 1991 Lock Systems', 'Memory test: 640K OK', '', f'C:\\>{GAME}']:
        if line:
            layer = paint(trim(full_text_bitmap(line)), u, LO)
            layer.putalpha(layer.getchannel('A').point(lambda v: v * 40 // 100))
            im.alpha_composite(layer, (u * 16, y))
        y += u * 16
    unit = int(w * 0.40 / len(LOGO[0]))
    place(im, logo(unit, slogan=True), w / 2, h * 0.47)
    return im


def splash(w: int, h: int, logo_frac: float) -> Image.Image:
    im = screen(w, h, vignette=0.5)
    unit = max(1, int(min(w, h) * logo_frac / len(LOGO[0])))
    place(im, logo(unit, slogan=True), w / 2, h / 2)
    return im


# ------------------------------------------------------------------ main --

def main() -> None:
    print('Bitmaps:')
    for name, bm in (('mark', MARK), ('logo', LOGO)):
        print(f'  {name} {len(bm[0])}x{len(bm)}')
        for r in bm:
            print('   ', r.replace('.', ' '))

    print('Masters (art/):')
    svg(MARK, ART / 'icon/doscape-mark.svg', hi_from=MARK_CURSOR_X)
    svg(MARK, ART / 'icon/doscape-icon.svg', hi_from=MARK_CURSOR_X, bg='#0a120c', pad=3, square=True)
    svg(LOGO, ART / 'logo/doscape-logo.svg', hi_from=LOGO_CURSOR_X)
    svg(LOGO, ART / 'logo/doscape-logo-ink.svg', colour='#0e1610', hi='#0e1610')
    svg(LOGO, ART / 'logo/doscape-logo-white.svg', colour='#f3f6f2', hi='#f3f6f2')
    save(icon(1024), ART / 'icon/doscape-icon-1024.png', rgb=True)
    save(icon(512), ART / 'icon/doscape-icon-512.png', rgb=True)
    save(logo(24), ART / 'logo/doscape-logo-glow.png')
    save(logo(24, slogan=True), ART / 'logo/doscape-logo-slogan-glow.png')
    save(logo(24, bloom=False), ART / 'logo/doscape-logo-flat.png')
    save(logo(24, colour=INK, cursor=INK, bloom=False, slogan=True, slogan_colour=INK), ART / 'logo/doscape-logo-ink.png')
    lg = logo(16, slogan=True)
    card = screen(lg.width + 16 * 16, lg.height + 16 * 12, scan=4)
    place(card, lg, card.width / 2, card.height / 2)
    save(card, ART / 'logo/doscape-logo-on-screen.png', rgb=True)

    print('Store art (art/store/):')
    st = ART / 'store'
    # Steam: https://partner.steamgames.com/doc/store/assets
    save(poster(920, 430), st / 'steam-header-capsule-920x430.png', rgb=True)
    save(poster(462, 174, logo_w=0.78, slogan=False, text_lines=False), st / 'steam-small-capsule-462x174.png', rgb=True)
    save(poster(1232, 706, logo_w=0.62), st / 'steam-main-capsule-1232x706.png', rgb=True)
    save(poster(748, 896, logo_w=0.84), st / 'steam-vertical-capsule-748x896.png', rgb=True)
    save(poster(600, 900, logo_w=0.84), st / 'steam-library-capsule-600x900.png', rgb=True)
    # Library hero: Steam wants no text here (it lays the logo over it), so
    # just the screen and a big dim padlock to the right.
    hero = screen(3840, 1240, scan=6)
    cur = paint(PADLOCK, 80, LO)
    cur.putalpha(cur.getchannel('A').point(lambda v: v * 55 // 100))
    place(hero, cur, 3840 * 0.78, 620, bloom=50, strength=0.6)
    save(hero, st / 'steam-library-hero-3840x1240.png', rgb=True)
    lib = Image.new('RGBA', (1280, 720), (0, 0, 0, 0))
    place(lib, logo(int(1280 * 0.8 / len(LOGO[0]))), 640, 360)
    save(lib, st / 'steam-library-logo-1280x720.png')
    save(icon(184), st / 'steam-client-icon-184.png', rgb=True)
    # itch.io cover, and a link preview card for the web.
    save(poster(630, 500, logo_w=0.82), st / 'itch-cover-630x500.png', rgb=True)
    save(poster(1200, 630), st / 'social-card-1200x630.png', rgb=True)
    # Google Play: 512 icon and 1024x500 feature graphic. App Store: the 1024 icon.
    save(icon(512), st / 'play-icon-512.png', rgb=True)
    save(poster(1024, 500), st / 'play-feature-1024x500.png', rgb=True)
    save(app_store_header(), st / 'app-store-header-3840x1646.png', rgb=True)

    print('Web (public/):')
    save(icon(180), PUBLIC / 'apple-touch-icon.png', rgb=True)
    save(icon(192), PUBLIC / 'icon-192.png', rgb=True)
    save(icon(512), PUBLIC / 'icon-512.png', rgb=True)
    save(poster(1200, 630), PUBLIC / 'social-card.png', rgb=True)
    svg(MARK, PUBLIC / 'favicon.svg', hi_from=MARK_CURSOR_X, bg='#0a120c', pad=1, square=True)
    # Small favicons: bigger mark, no bloom, so it stays sharp at 16px.
    ico = icon(256, fill=0.86, bloom=False)
    ico.convert('RGB').save(PUBLIC / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
    print('   public/favicon.ico')

    print('Android:')
    dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
    for d, k in dens.items():
        save(icon(int(48 * k)), RES / f'mipmap-{d}/ic_launcher.png', rgb=True)
        save(round_mask(icon(int(48 * k))), RES / f'mipmap-{d}/ic_launcher_round.png')
        save(adaptive_foreground(int(108 * k)), RES / f'mipmap-{d}/ic_launcher_foreground.png')
        save(adaptive_background(int(108 * k)), RES / f'mipmap-{d}/ic_launcher_background.png', rgb=True)
        save(adaptive_monochrome(int(108 * k)), RES / f'mipmap-{d}/ic_launcher_monochrome.png')
    for p in sorted(RES.glob('drawable*/splash.png')):
        w, h = Image.open(p).size
        save(splash(w, h, 0.62), p, rgb=True)

    print('iOS:')
    save(icon(1024), XCA / 'AppIcon.appiconset/AppIcon-512@2x.png', rgb=True)
    # The launch screen fills the screen (aspect fill), so on a phone only the
    # middle ~45% of this square shows: keep the logo inside that.
    sp = splash(2732, 2732, 0.4)
    for name in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
        save(sp, XCA / 'Splash.imageset' / name, rgb=True)


if __name__ == '__main__':
    main()

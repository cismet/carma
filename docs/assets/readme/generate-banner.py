"""Generate the carma README banner (light + dark) in the cismet.de look.

Text is outlined from Nunito Sans (the cismet.de font) so the SVG renders the
same everywhere, without a web font. The cismet wordmark is taken from the
cismet.de header SVG.

Inputs:
  - nunito-latin.woff2: the Nunito Sans variable font served by cismet.de
    (https://cismet.de/_astro/nunito-sans-latin-wght-normal.*.woff2, OFL 1.1)
  - wordmark-raw.svg: the <svg> inside <header class="bar"> on https://cismet.de/en

Needs fonttools and brotli (pip install fonttools brotli).

usage: python generate-banner.py <nunito-latin.woff2> <wordmark-raw.svg> <out-dir>
"""

import re
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FONT_PATH, WORDMARK_PATH, OUT_DIR = sys.argv[1:4]

W, H = 1280, 400

THEMES = {
    "light": {
        "bg": "#eeefec",
        "cross": "black",
        "cross_op": "0.08",
        "ink": "#2f2f31",
        "soft": "#5b5f63",
        "claim": "#6f6c66",
        "rule": "#d3d5d0",
        "ring": "#a3a7aa",
        "orange": "#e57f00",
        "word": "#333333",
        "word_i": "#666666",
    },
    "dark": {
        "bg": "#111113",
        "cross": "white",
        "cross_op": "0.07",
        "ink": "#dcd9d3",
        "soft": "#8f8b84",
        "claim": "#8f8b84",
        "rule": "#232327",
        "ring": "#4a4a4f",
        "orange": "#fa8f10",
        "word": "#dcd9d3",
        "word_i": "#8f8b84",
    },
}

_fonts = {}


def font(weight):
    if weight not in _fonts:
        f = TTFont(FONT_PATH)
        _fonts[weight] = instantiateVariableFont(f, {"wght": weight})
    return _fonts[weight]


def text_path(s, x, y, size, weight, tracking=0.0, anchor="start"):
    """Return (svg path d, advance width) for s with baseline at y."""
    f = font(weight)
    gs = f.getGlyphSet()
    cmap = f.getBestCmap()
    upm = f["head"].unitsPerEm
    scale = size / upm
    hmtx = f["hmtx"]
    names = [cmap[ord(c)] for c in s]
    total = sum(hmtx[n][0] for n in names) * scale + tracking * size * (len(s) - 1)
    if anchor == "end":
        x -= total
    pen = SVGPathPen(gs, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
    cx = x
    for n in names:
        tp = TransformPen(pen, (scale, 0, 0, -scale, cx, y))
        gs[n].draw(tp)
        cx += hmtx[n][0] * scale + tracking * size
    return pen.getCommands(), total


def wordmark(t):
    raw = open(WORDMARK_PATH).read()
    raw = re.sub(r"<defs>.*?</defs>", "", raw, flags=re.S)
    raw = raw.replace(' filter="url(#glow-dark)"', "")
    raw = raw.replace("fill: #333333", f"fill: {t['word']}")
    raw = raw.replace("fill: #666666", f"fill: {t['word_i']}")
    raw = raw.replace("fill: #fa8f10", f"fill: {t['orange']}")
    inner = re.search(r"<svg[^>]*>(.*)</svg>", raw, re.S).group(1)
    return inner  # viewBox 13.906 0 458.371 88.801


def banner(t):
    left = 96
    eyebrow, _ = text_path(
        "cids architecture for reactive mapping applications", left, 112, 19, 600, tracking=0.06
    )
    title, title_w = text_path("carma", left - 6, 252, 156, 800, tracking=-0.02)
    claim, _ = text_path(
        "Map applications in the browser. Open source, MIT.", left, 318, 30, 400
    )

    # cismet wordmark, bottom right
    wm_h = 30
    wm_scale = wm_h / 88.801
    wm_w = 458.371 * wm_scale
    wm_x = W - 96 - wm_w
    wm_y = H - 56 - wm_h
    by, _ = text_path("by", wm_x - 12, wm_y + wm_h - 1, 20, 600, anchor="end")

    # rings: a located point, drawn in hairlines
    cx, cy = 1010, 170
    rings = "".join(
        f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{t["ring"]}" '
        f'stroke-width="1" stroke-opacity="{op}"/>'
        for r, op in ((34, 0.9), (68, 0.75), (108, 0.6), (154, 0.45), (206, 0.3), (264, 0.18))
    )

    cross = (
        f'<pattern id="x" width="60" height="60" patternUnits="userSpaceOnUse">'
        f'<path d="M26.5 30.5h8M30.5 26.5v8" stroke="{t["cross"]}" stroke-opacity="{t["cross_op"]}"/>'
        f"</pattern>"
    )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="carma, map applications in the browser, by cismet">
<defs>{cross}<clipPath id="c"><rect width="{W}" height="{H}"/></clipPath></defs>
<g clip-path="url(#c)">
<rect width="{W}" height="{H}" fill="{t['bg']}"/>
<rect width="{W}" height="{H}" fill="url(#x)"/>
{rings}
<line x1="{cx - 14}" y1="{cy}" x2="{cx + 14}" y2="{cy}" stroke="{t['orange']}" stroke-width="1.5"/>
<line x1="{cx}" y1="{cy - 14}" x2="{cx}" y2="{cy + 14}" stroke="{t['orange']}" stroke-width="1.5"/>
<circle cx="{cx}" cy="{cy}" r="5" fill="{t['orange']}"/>
<line x1="0" y1="0.5" x2="{W}" y2="0.5" stroke="{t['rule']}"/>
<line x1="0" y1="{H - 0.5}" x2="{W}" y2="{H - 0.5}" stroke="{t['rule']}"/>
<path d="{eyebrow}" fill="{t['soft']}"/>
<path d="{title}" fill="{t['ink']}"/>
<rect x="{left}" y="272" width="72" height="3" fill="{t['orange']}"/>
<path d="{claim}" fill="{t['claim']}"/>
<path d="{by}" fill="{t['soft']}"/>
<g transform="translate({wm_x:.2f} {wm_y:.2f}) scale({wm_scale:.5f}) translate(-13.906 0)">{wordmark(t)}</g>
</g>
</svg>
"""


for name, t in THEMES.items():
    with open(f"{OUT_DIR}/carma-banner-{name}.svg", "w") as fh:
        fh.write(banner(t))
    print("wrote", name)

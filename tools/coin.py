"""Draws the two faces of the gold coin (src/components/coin/*.webp): a height map (rim, the
wordmark's p on heads, the logo's die on tails), lit like polished gold.
pip install numpy scipy pillow fonttools brotli; python tools/coin.py"""
import io
from pathlib import Path
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as blur

ROOT = Path(__file__).resolve().parent.parent
N = 1600            # drawn this big, shrunk at the end
OUT = 420
C = N / 2
R = N / 2 - 6       # the coin's radius
U = R / 100         # one unit of the drawing: the coin has radius 100
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
X, Y = (xx - C) / U, (yy - C) / U
rad = np.hypot(X, Y)

def dome(m, w, power=0.5):
    """Raised, round at its edge: full height from `w` units inside it."""
    d = np.clip(edt(m) / (w * U), 0, 1)
    return (1 - (1 - d) ** 2) ** power

def blank():
    h = np.zeros((N, N), np.float32)
    # The field is a shallow bowl, the rim stands up high and round about it.
    h += 2.4 * np.clip(rad / 84, 0, 1) ** 2
    rim = np.clip((rad - 85) / 4, 0, 1) * np.clip((100 - rad) / 4, 0, 1)
    h += 9 * (1 - (1 - rim) ** 2) ** 0.5
    return h

def shade(h):
    """How much of the lamp, up on the left, each spot misses because something stands in front of it."""
    out = np.zeros_like(h)
    for low in (0.75, 0.9, 1.05, 1.2):
        dark = np.zeros_like(h)
        for s in np.arange(1, 14, 0.6):
            dx, dy = round(0.59 * s * U), round(0.81 * s * U)
            dark = np.maximum(dark, np.roll(h, (dy, dx), (0, 1)) - h - s * low)
        out += np.clip(dark / 1.2, 0, 1) / 4
    return blur(out, 0.4 * U)

def heads():
    font = instantiateVariableFont(TTFont(ROOT / 'node_modules/@fontsource-variable/big-shoulders-display/files/big-shoulders-display-latin-wght-normal.woff2'), {'wght': 900})
    font.flavor = None
    ttf = io.BytesIO()
    font.save(ttf)
    ttf.seek(0)
    im = Image.new('L', (N, N))
    draw = ImageDraw.Draw(im)
    # A good bit taller than the coin's radius, its ink in the middle.
    probe = ImageFont.truetype(ttf, 1000).getbbox('p')
    ttf.seek(0)
    f = ImageFont.truetype(ttf, int(1000 * 114 * U / (probe[3] - probe[1])))
    x0, y0, x1, y1 = f.getbbox('p')
    draw.text((C - (x0 + x1) / 2, C - (y0 + y1) / 2), 'p', font=f, fill=255)
    m = np.asarray(im) > 127
    # Wide bevels, a flat top, and a fine second line round it like an engraver's.
    out = edt(~m) / U
    ring = np.exp(-(((out - 4.2) / 0.75) ** 2))
    return blank() + blur(13 * dome(m, 8.5, 0.6), 0.35 * U) + 1.5 * ring

def tails():
    # The die of public/icon.svg, in its own measures: 280 wide, corners of 60, turned by 12 degrees, five
    # pips of 29. Seen from straight above: the logo's lower side stays out. Here 280 are 100 units.
    k = 100 / 280
    t = np.radians(-12)
    u, v = (X * np.cos(t) + Y * np.sin(t)) / k, (-X * np.sin(t) + Y * np.cos(t)) / k
    x, y = np.abs(u) - 80, np.abs(v) - 80
    face = np.hypot(np.maximum(x, 0), np.maximum(y, 0)) + np.minimum(np.maximum(x, y), 0) < 60
    h = 14 * dome(face, 7.5, 0.6)
    # The pips are drilled in, round at the bottom, each with a fine raised edge.
    pips = np.zeros_like(h)
    for x, y in ((-76, -76), (76, -76), (0, 0), (-76, 76), (76, 76)):
        d = np.hypot(u - x, v - y) / 29
        h -= 7.5 * np.sqrt(np.clip(1 - d ** 2, 0, 1))
        h += 1.1 * np.exp(-(((d - 1.12) / 0.09) ** 2))
        pips += 0.34 * np.clip((1 - d) / 0.25, 0, 1)
    ring = np.exp(-((((edt(~face) / U) - 4.2) / 0.75) ** 2))
    return blank() + blur(h, 0.35 * U) + 1.5 * ring, blur(pips, 0.5 * U)

def gold(h, dark):
    """Polished gold: a studio of lights and dark mirrored in the slope of the surface; `dark`: old gold in the hollows."""
    h = h * U
    gy, gx = np.gradient(h)
    k = 0.92
    n = np.dstack([-gx * k, -gy * k, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    rx, ry, rz = 2 * n[..., 2] * n[..., 0], 2 * n[..., 2] * n[..., 1], 2 * n[..., 2] ** 2 - 1
    def lamp(x, y, z, size):
        v = np.array([x, y, z], float); v /= np.linalg.norm(v)
        return np.exp((rx * v[0] + ry * v[1] + rz * v[2] - 1) / size)
    diffuse = np.clip(n @ (np.array([-0.45, -0.62, 0.64]) / np.linalg.norm([-0.45, -0.62, 0.64])), 0, 1)
    light = 0.16 + 0.5 * diffuse + 0.24 * np.clip(-ry * 0.8 - rx * 0.4 + 0.25, 0, 1)
    light += 0.62 * lamp(-0.5, -0.7, 0.62, 0.05) + 0.22 * lamp(0.75, 0.15, 0.6, 0.05) + 0.16 * lamp(0.1, 0.85, 0.5, 0.06)
    # A wide sheen over the whole face, and hollows that keep the light out.
    light += 0.05 + 0.18 * np.exp(-(((X + Y) / 1.414 + 22) / 26) ** 2)
    light -= 0.05 * np.clip(blur(h, 3.2 * U) - h, 0, 6 * U) / U
    light -= dark + 0.3 * shade(h / U)
    grain = np.random.default_rng(7).normal(0, 1, h.shape)
    light += 0.012 * blur(grain, 1.6) * 3
    # Dark amber, gold, pale highlight.
    stops = np.array([0, 0.18, 0.4, 0.62, 0.84, 1.05, 1.4])
    col = np.array([[58, 30, 4], [116, 68, 10], [184, 122, 24], [228, 170, 48], [250, 208, 94], [255, 236, 165], [255, 252, 232]], float)
    return np.dstack([np.interp(light, stops, col[:, i]) for i in range(3)])

def save(h, path, dark=0.0):
    rgb = gold(h, dark)
    a = np.clip((100 - rad) * U + 0.5, 0, 1) * 255
    im = Image.fromarray(np.dstack([rgb, a]).clip(0, 255).astype(np.uint8), 'RGBA')
    # Shrunk with its see-through edge taken along, so no dark line shows round it.
    im = im.convert('RGBa').resize((OUT, OUT), Image.LANCZOS).convert('RGBA')
    im.save(path, 'WEBP', quality=84, method=6)

if __name__ == '__main__':
    out = ROOT / 'src/components/coin'
    out.mkdir(exist_ok=True)
    save(heads(), out / 'heads.webp')
    h, pips = tails()
    save(h, out / 'tails.webp', pips)

"""Draws the two faces of the gold coin (src/components/coin/*.webp): a height map (rim, beads, a head
in relief, the wordmark's p), lit like polished gold.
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

def curve(points, closed=True, n=14):
    """A smooth line through the points (Catmull-Rom)."""
    p = np.array(points, float)
    p = np.vstack([p[-1], p, p[0], p[1]]) if closed else np.vstack([p[0], p, p[-1]])
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)

def mask(points, closed=True):
    im = Image.new('L', (N, N))
    ImageDraw.Draw(im).polygon([tuple(q) for q in curve(points) * U + C], fill=255)
    return np.asarray(im) > 127

def line(points, w):
    im = Image.new('L', (N, N))
    q = [tuple(v) for v in curve(points, closed=False) * U + C]
    ImageDraw.Draw(im).line(q, fill=255, width=max(1, int(w * U)), joint='curve')
    return blur(np.asarray(im).astype(np.float32) / 255, w * U * 0.45)

def dome(m, w, power=0.5):
    """Raised, round at its edge: full height from `w` units inside it."""
    d = np.clip(edt(m) / (w * U), 0, 1)
    return (1 - (1 - d) ** 2) ** power

def spot(x, y, rx, ry, turn=0.0):
    c, s = np.cos(turn), np.sin(turn)
    a, b = (X - x) * c + (Y - y) * s, -(X - x) * s + (Y - y) * c
    return np.exp(-((a / rx) ** 2 + (b / ry) ** 2))

def blank():
    h = np.zeros((N, N), np.float32)
    # The field is a shallow bowl, the rim stands up round it, a row of beads inside the rim.
    h += 1.6 * np.clip(rad / 84, 0, 1) ** 2
    rim = np.clip((rad - 89) / 2.2, 0, 1) * np.clip((100 - rad) / 2.6, 0, 1)
    h += 5.2 * (1 - (1 - np.clip(rim, 0, 1)) ** 2) ** 0.5
    n = 76
    a = np.arctan2(Y, X)
    k = np.round(a / (2 * np.pi / n)) * (2 * np.pi / n)
    d = np.hypot(X - 84.5 * np.cos(k), Y - 84.5 * np.sin(k))
    h += 3.0 * np.sqrt(np.clip(1 - (d / 2.5) ** 2, 0, 1))
    return h

def heads():
    face = [(-17, -52), (-25, -44), (-29.5, -34), (-31, -26), (-31.5, -21), (-29, -16.5), (-32, -11), (-37.5, -3), (-42.5, 4.5), (-41, 8.5),
            (-34.5, 10.5), (-34.5, 13.5), (-37.5, 17.5), (-37, 20.5), (-33.5, 21.8), (-35.8, 24), (-35.5, 27.5), (-32, 30.5), (-32.8, 34.5), (-32, 40.5),
            (-26.5, 45), (-18, 45.5), (-9, 42), (-5, 44), (-6, 52), (-11, 61), (-19, 68), (-8, 73), (8, 73.5), (24, 68), (33, 60), (28, 52), (25.5, 42), (27.5, 31),
            (34.5, 20), (39, 5), (39.5, -12), (35, -30), (24, -45), (8, -54), (-6, -55.5)]
    m = mask(face)
    h = 9.5 * dome(m, 17)
    # Neck and shoulder lie behind the jaw.
    neck = mask([(-9, 41), (-2, 37), (8, 28), (14, 16), (30, 28), (40, 60), (20, 80), (-25, 80), (-20, 60)]) & m
    h -= 3.6 * blur(neck.astype(np.float32), 1.5 * U)
    h += 1.6 * spot(18, 50, 7, 24, 0.35)
    # Brow, eye, cheek, nose, mouth, chin.
    h += 2.2 * line([(-30.5, -21), (-25, -23.2), (-18, -21.5), (-13, -18)], 2.6)
    h -= 3.4 * spot(-24, -15.5, 5.6, 3.6, 0.15)
    eye = mask([(-29, -13.6), (-25.5, -16.6), (-20.5, -16), (-16.5, -12.8), (-21, -11), (-26, -11.2)])
    h += 2.4 * dome(eye, 2.2)
    h += 1.6 * line([(-29.6, -14.4), (-25.5, -17.6), (-20, -17), (-15.6, -13)], 0.9)
    h += 1.1 * line([(-28.5, -11.6), (-23.5, -9.8), (-17.5, -11.4)], 0.8)
    h -= 1.8 * spot(-25.4, -13.7, 1.3, 1.5)
    h += 2.0 * spot(-14, 7, 9, 8)
    h += 2.0 * spot(-33.5, 6.2, 3.6, 3.2)
    h -= 2.0 * line([(-31.5, 1), (-29.3, 5.5), (-31, 10.2)], 1.1)
    h -= 1.3 * line([(-29, 9), (-25, 14), (-24.5, 19)], 1.4)
    h -= 3.0 * line([(-36, 21.6), (-30, 21.4), (-25, 22.6)], 1.2)
    h += 1.4 * spot(-32.5, 18.4, 4.2, 2.0, -0.2)
    h += 1.4 * spot(-32, 25.6, 3.8, 2.0, 0.15)
    h -= 1.5 * spot(-31, 30.6, 4, 1.7)
    h += 1.6 * spot(-28, 38, 5.5, 5)
    h += 1.7 * line([(-24, 43), (-10, 38.5), (0, 30), (5, 18)], 5)
    # The hair: locks combed back from the crown, over the ear and down the nape.
    hair = mask([(-17, -53), (-23.5, -45), (-24, -38), (-19, -32.5), (-10, -29.5), (-4, -23), (-2.5, -13), (-4, -5), (-1.5, 2.5), (1.5, -4),
                 (6, -9), (13, -7.5), (16, 1), (15, 12), (17, 24), (23, 33), (30, 30), (36.5, 20), (41, 5), (41.5, -13), (36.5, -32), (25, -47.5), (8, -56.5), (-7, -57.5)])
    lock = np.hypot((X - 6) * 1.0, (Y + 20) * 1.15)
    th = np.arctan2(Y + 20, X - 6)
    waves = np.sin(lock * 0.95 + 2.6 * np.sin(th * 5 + lock * 0.16) + th * 2)
    h += dome(hair, 4) * (2.6 + 1.35 * waves)
    # The ear.
    ear = mask([(4, -8), (9.5, -9.5), (13.5, -5), (12.8, 2.5), (9, 8.5), (5.5, 10), (4.4, 5), (3.2, -2)])
    h += 3.0 * dome(ear, 2.6) - 3.2 * spot(8.4, -1.5, 2.6, 4.2, 0.15) + 1.3 * spot(6.3, 0.6, 1.4, 2.2)
    # A laurel wreath, tied at the nape.
    path = curve([(-22.5, -45), (-8, -46), (8, -42), (22, -32), (31.5, -17), (35, 0), (32, 15)], closed=False, n=40)
    seg = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
    h += 1.6 * line(path[::12], 1.4)
    for i, s in enumerate(np.linspace(3, seg[-1] - 2, 13)):
        j = int(np.searchsorted(seg, s))
        j = min(max(j, 1), len(path) - 2)
        x, y = path[j]
        dx, dy = path[j - 1] - path[j + 1]
        base = np.arctan2(dy, dx)
        for side in (-1, 1):
            a = base + side * 0.52
            c, sn = np.cos(a), np.sin(a)
            lx, ly = x + 6.2 * c, y + 6.2 * sn
            u, v = (X - lx) * c + (Y - ly) * sn, -(X - lx) * sn + (Y - ly) * c
            wide = 3.3 * np.clip(1 - (u / 7.6) ** 2, 0, 1) ** 0.75 + 1e-3
            leaf = np.clip(1 - (v / wide) ** 2, 0, 1) * (np.abs(u) < 7.6)
            top = 5.2 * np.sqrt(leaf) - 1.2 * np.exp(-(v / 0.5) ** 2) * (leaf > 0)
            h = np.where(leaf > 0, np.maximum(h, h * 0.55 + 0.45 * 13 + top - 1.2), h)
    for tail in ([(33, 15), (38, 24), (36, 34), (41, 43)], [(32, 16), (33.5, 27), (30.5, 37), (34, 47)]):
        h += 3.4 * line(tail, 3.2)
    # Head and shoulders in the middle of the field.
    h = np.roll(h, int(-6 * U), axis=0)
    return blank() + blur(h, 0.32 * U)

def tails():
    font = instantiateVariableFont(TTFont(ROOT / 'node_modules/@fontsource-variable/big-shoulders-display/files/big-shoulders-display-latin-wght-normal.woff2'), {'wght': 900})
    font.flavor = None
    ttf = io.BytesIO()
    font.save(ttf)
    ttf.seek(0)
    im = Image.new('L', (N, N))
    draw = ImageDraw.Draw(im)
    # As tall as the coin's radius, its ink in the middle.
    probe = ImageFont.truetype(ttf, 1000).getbbox('p')
    ttf.seek(0)
    f = ImageFont.truetype(ttf, int(1000 * 100 * U / (probe[3] - probe[1])))
    x0, y0, x1, y1 = f.getbbox('p')
    draw.text((C - (x0 + x1) / 2, C - (y0 + y1) / 2), 'p', font=f, fill=255)
    m = np.asarray(im) > 127
    # Wide bevels, a flat top, and a fine second line round it like an engraver's.
    out = edt(~m) / U
    ring = np.exp(-(((out - 4.2) / 0.75) ** 2))
    return blank() + blur(11 * dome(m, 7.5, 0.6), 0.35 * U) + 1.5 * ring

def gold(h):
    """Polished gold: a studio of lights and dark mirrored in the slope of the surface."""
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
    grain = np.random.default_rng(7).normal(0, 1, h.shape)
    light += 0.012 * blur(grain, 1.6) * 3
    # Dark amber, gold, pale highlight.
    stops = np.array([0, 0.18, 0.4, 0.62, 0.84, 1.05, 1.4])
    col = np.array([[58, 30, 4], [116, 68, 10], [184, 122, 24], [228, 170, 48], [250, 208, 94], [255, 236, 165], [255, 252, 232]], float)
    return np.dstack([np.interp(light, stops, col[:, i]) for i in range(3)])

def save(h, path):
    rgb = gold(h)
    a = np.clip((100 - rad) * U + 0.5, 0, 1) * 255
    im = Image.fromarray(np.dstack([rgb, a]).clip(0, 255).astype(np.uint8), 'RGBA')
    # Shrunk with its see-through edge taken along, so no dark line shows round it.
    im = im.convert('RGBa').resize((OUT, OUT), Image.LANCZOS).convert('RGBA')
    im.save(path, 'WEBP', quality=84, method=6)

if __name__ == '__main__':
    out = ROOT / 'src/components/coin'
    out.mkdir(exist_ok=True)
    save(heads(), out / 'heads.webp')
    save(tails(), out / 'tails.webp')

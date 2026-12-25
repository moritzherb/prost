"""Draws Pizza Box's open box: a small path tracer over flat pieces of cardboard, seen from above.

    python tools/pizza-box/build.py src/games/pizza-box/box.webp [samples]

Needs numpy, numba and Pillow. The floor of the box is the square 0..1 (y down, z up): it is drawn
undistorted, so the game's coordinates are the picture's. VIEW is what the picture shows; PizzaBox.css
holds the same numbers.
"""
import sys
import numpy as np
from numba import njit, prange
from PIL import Image

VIEW = (-0.062, -0.42, 1.062, 1.052)  # left, top, right, bottom
WIDTH = 1170
EYE = np.array([0.5, 0.93, 1.85])
H, T, FRONT = 0.13, 0.017, 0.034  # wall height, thickness of the card, the doubled front wall
SUN = np.array([-0.42, -0.46, 1.0]) / np.linalg.norm([-0.42, -0.46, 1.0])

FLOOR, WALL, FOLD, FRONT_WALL, LID, FLAP = range(6)
solids = []


def solid(kind, *planes):
    """A convex piece: the space behind all its planes (outward normal, a point on it)."""
    solids.append((kind, [(np.array(n, float) / np.linalg.norm(n), np.array(p, float)) for n, p in planes]))


def block(kind, lo, hi, *cuts):
    solid(kind, *[(s * np.eye(3)[a], hi if s > 0 else lo) for a in range(3) for s in (1, -1)], *cuts)


block(FLOOR, (-T, -T, -T), (1 + T, 1 + FRONT, 0))
# Side walls: their cut edges show the waves inside the card.
block(WALL, (-T, 0, 0), (0, 1 + FRONT, H))
block(WALL, (1, 0, 0), (1 + T, 1 + FRONT, H))
# The back wall, folded over into the lid; the front wall, folded over double.
block(FOLD, (-T, -T, 0), (1 + T, 0, H), ((0, 1, 1.2), (0, 0, H - 0.004)))
block(FRONT_WALL, (0, 1, 0), (1, 1 + FRONT, H - 0.004), ((0, -1, 1), (0, 1.0, H - 0.01)), ((0, 1, 1), (0, 1 + FRONT, H - 0.01)))
# The flaps of the side walls that hold the back corners, their ends cut at a slant.
for lo, hi, n, x in (((0, 0.004, 0), (0.24, 0.004 + T * 0.8, H - 0.006), (1, 0, 0.75), 0.215), ((0.76, 0.004, 0), (1, 0.004 + T * 0.8, H - 0.006), (-1, 0, 0.75), 0.785)):
    block(FLAP, lo, hi, (n, (x, 0, H / 2)))
# The lid lies back, sloping down behind the box; its own sides stand up, slanted at the hinge.
SLOPE = 0.1
UP = np.array([0, -SLOPE, 1]) / np.hypot(SLOPE, 1)
HINGE = np.array([0, -T, H])
solid(LID, (UP, HINGE), (-UP, HINGE - UP * T), ((0, 1, 0), (0, -T, 0)), ((0, -1, 0), (0, -0.9, 0)), ((1, 0, 0), (1 + T, 0, 0)), ((-1, 0, 0), (-T, 0, 0)))
for s, x in ((-1, -T), (1, 1 + T)):
    out = np.array([s, 0, 0.16])
    solid(LID, (out, (x, 0, H)), (-out, np.array([x, 0, H]) - out / np.linalg.norm(out) * T), (UP, HINGE + UP * 0.075), (-UP, HINGE - UP * T), ((0, 1.0, 0.75), (0, -0.085, H)), ((0, -1, 0), (0, -0.9, 0)))

MOST = max(len(p) for _, p in solids)
N = np.zeros((len(solids), MOST, 3))
D = np.full((len(solids), MOST), 1e9)
COUNT = np.array([len(p) for _, p in solids])
KIND = np.array([k for k, _ in solids])
for i, (_, planes) in enumerate(solids):
    for j, (n, p) in enumerate(planes):
        N[i, j], D[i, j] = n, n @ p


@njit
def rgb(r, g, b):
    c = np.empty(3)
    c[0], c[1], c[2] = r, g, b
    return c


@njit(fastmath=True)
def cast(o, d, far):
    """The nearest piece along a ray: how far, which one, which of its sides."""
    best, which, side = far, -1, -1
    for i in range(len(KIND)):
        near, out, f = 1e-6, best, -1
        for j in range(COUNT[i]):
            dn = N[i, j, 0] * d[0] + N[i, j, 1] * d[1] + N[i, j, 2] * d[2]
            gap = D[i, j] - (N[i, j, 0] * o[0] + N[i, j, 1] * o[1] + N[i, j, 2] * o[2])
            if abs(dn) < 1e-12:
                if gap < 0:
                    out = -1.0
                    break
            elif dn < 0:
                if gap / dn > near:
                    near, f = gap / dn, j
            elif gap / dn < out:
                out = gap / dn
            if near >= out:
                break
        if f >= 0 and near < out and near < best:
            best, which, side = near, i, f
    return best, which, side


@njit
def grain(x, y, seed):
    """Smooth noise, 0..1."""
    xi, yi = int(np.floor(x)), int(np.floor(y))
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    v = np.zeros(4)
    for k in range(4):
        h = np.sin((xi + k % 2) * 127.1 + (yi + k // 2) * 311.7 + seed * 74.7) * 43758.5453
        v[k] = h - np.floor(h)
    return (v[0] * (1 - fx) + v[1] * fx) * (1 - fy) + (v[2] * (1 - fx) + v[3] * fx) * fy


@njit
def paper(u, v, white):
    """Card, by where on it: kraft inside, white outside, both with fibres in them."""
    fibre = 0.5 * grain(u * 420, v * 60, 1) + 0.3 * grain(u * 90, v * 500, 2) + 0.2 * grain(u * 700, v * 700, 3)
    cloud = grain(u * 5, v * 7, 4)
    if white:
        return rgb(0.83, 0.82, 0.79) * (0.94 + 0.09 * fibre)
    c = rgb(0.585, 0.355, 0.178) * (0.84 + 0.24 * fibre + 0.07 * cloud)
    if grain(u * 260, v * 190, 5) > 0.93:
        c *= 0.86
    return c


@njit
def waves(u, along):
    """A cut edge, u across it from the brown side to the white one: two sheets and the wave between them."""
    if u > 0.84:
        return rgb(0.8, 0.77, 0.7)
    if u < 0.16 or abs(u - 0.5 - 0.27 * np.sin(along * 2 * np.pi / 0.0165)) < 0.105:
        return rgb(0.6, 0.38, 0.2)
    return rgb(0.075, 0.04, 0.018)


@njit
def colour(kind, i, j, p, n):
    x, y, z = p[0], p[1], p[2]
    if kind == FLOOR:
        c = paper(x, y, z < -1e-4)
        # The front wall's two tongues, through their slits in the floor.
        for m in (0.3, 0.7):
            if z > -1e-4 and abs(x - m) < 0.095 and y > 0.972:
                return rgb(0.05, 0.03, 0.015) if y < 0.977 or abs(x - m) > 0.091 else paper(x, y, True)
        return c
    if kind == WALL:
        left = x < 0.5
        if n[2] > 0.9:
            return waves(-x / T if left else (x - 1) / T, y)
        if abs(n[1]) > 0.9:
            return waves(-x / T if left else (x - 1) / T, z)
        return paper(y, z, (n[0] < 0) == left)
    if kind == FLAP:
        if n[2] > 0.3:
            return waves(1 - (y - 0.004) / (T * 0.8), x)
        return paper(x, z, False)
    if kind == FOLD:
        c = paper(x, y + z, n[1] < -0.5 or abs(n[0]) > 0.5)
        return c * (0.8 if n[2] > 0.5 and (x * 46) % 1 < 0.55 and y > -0.006 else 1.0)
    if kind == FRONT_WALL:
        # The thumb hole: it goes down through the doubled wall.
        r = np.hypot((x - 0.5) / 0.062, (y - 1 - FRONT) / 0.026)
        if n[2] > 0.3 and r < 1:
            if r > 0.8:
                return waves(0.2 + (r - 0.8) * 3, np.arctan2(y - 1 - FRONT, x - 0.5) * 0.06)
            return rgb(0.1, 0.06, 0.03) * (0.5 + r)
        c = paper(x, y + z, True)
        if n[2] > 0.9 and (x * 30) % 1 < 0.6 and min(abs(y - 1.0085), abs(y - 1 - FRONT + 0.0085)) < 0.0011:
            c *= 0.55
        return c
    # The lid.
    if n[2] > 0.9:
        c = paper(x, y, False) * 0.86
        if abs(y + 0.05) < 0.0014 and (x * 46) % 1 < 0.6:
            c *= 0.72
        return c
    if n[1] > 0.3 or n[2] > 0.5:
        return rgb(0.5, 0.32, 0.17)
    return paper(y, z, abs(n[0]) > 0.5 and (n[0] > 0) == (x > 0.5))


@njit(parallel=True, fastmath=True)
def render(w, h, view, samples):
    out = np.zeros((h, w, 4))
    per = int(np.sqrt(samples))
    for row in prange(h):
        np.random.seed(row + 1)
        for col in range(w):
            for s in range(per * per):
                px = view[0] + (col + (s % per + np.random.random()) / per) / w * (view[2] - view[0])
                py = view[1] + (row + (s // per + np.random.random()) / per) / h * (view[3] - view[1])
                o = EYE.copy()
                d = rgb(px - EYE[0], py - EYE[1], -EYE[2])
                d /= np.sqrt((d * d).sum())
                through = np.ones(3)
                for bounce in range(4):
                    t, i, j = cast(o, d, 1e9)
                    if i < 0:
                        # The room: bright above, dark table below.
                        if bounce:
                            out[row, col, :3] += through * (0.62 * rgb(1.0, 1.0, 1.02) if d[2] > 0 else rgb(0.03, 0.03, 0.03))
                        break
                    if bounce == 0:
                        out[row, col, 3] += 1
                    p, n = o + d * t, N[i, j]
                    through *= colour(KIND[i], i, j, p, n)
                    o = p + n * 1e-5
                    # The lamp: wide, so shadows grow soft with distance.
                    l = SUN + 0.13 * rgb(np.random.normal(), np.random.normal(), np.random.normal())
                    l /= np.sqrt((l * l).sum())
                    facing = (l * n).sum()
                    if facing > 0 and cast(o, l, 1e9)[1] < 0:
                        out[row, col, :3] += through * facing * 1.0
                    # On in any direction, more often straight up.
                    a, r2 = 2 * np.pi * np.random.random(), np.random.random()
                    side = rgb(0.0, 0.0, 1.0) if abs(n[2]) < 0.9 else rgb(1.0, 0.0, 0.0)
                    u = rgb(side[1] * n[2] - side[2] * n[1], side[2] * n[0] - side[0] * n[2], side[0] * n[1] - side[1] * n[0])
                    u /= np.sqrt((u * u).sum())
                    v = rgb(n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0])
                    d = u * np.cos(a) * np.sqrt(r2) + v * np.sin(a) * np.sqrt(r2) + n * np.sqrt(1 - r2)
    return out / (per * per)


if __name__ == '__main__':
    height = round(WIDTH * (VIEW[3] - VIEW[1]) / (VIEW[2] - VIEW[0]))
    img = render(WIDTH, height, np.array(VIEW), int(sys.argv[2]) if len(sys.argv) > 2 else 400)
    alpha = img[..., 3:]
    pic = np.where(alpha > 0, img[..., :3] / np.maximum(alpha, 1e-6), 0)
    pic = np.clip(pic * 0.7, 0, 1)
    pic = np.where(pic < 0.0031308, 12.92 * pic, 1.055 * pic ** (1 / 2.4) - 0.055)
    Image.fromarray((np.concatenate([pic, alpha], 2) * 255).round().astype(np.uint8), 'RGBA').save(sys.argv[1], quality=78, method=6)
    print(WIDTH, height)

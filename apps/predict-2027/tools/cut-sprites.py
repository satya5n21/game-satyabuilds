"""Cuts the reference art into trimmed, clean-edged WebP sprites in site/art.
Run from anywhere: python tools/cut-sprites.py"""
from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
REF, OUT = ROOT / 'reference', ROOT / 'site' / 'art'

def load(name):
    """Drop the faint coloured glow around each drawing, keep the anti-aliased outline."""
    a = np.array(Image.open(REF / name).convert('RGBA')).astype(np.float32)
    a[..., 3] = np.clip((a[..., 3] - 90) / 140, 0, 1) * 255
    return Image.fromarray(a.astype(np.uint8))

def save(im, name, height):
    im = im.crop(im.getchannel('A').getbbox())
    w = round(im.width * height / im.height)
    im = im.resize((w, height), Image.LANCZOS)
    im.save(OUT / f'{name}.webp', quality=90, method=6)
    print(name, im.size)
    return im

def pieces(im, min_area):
    """Separate drawings that overlap horizontally but do not touch (run-length union-find)."""
    K = 2
    solid = np.array(im.getchannel('A').resize((im.width // K, im.height // K))) > 60
    parent, runs, previous = [], [], []
    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for y, row in enumerate(solid):
        edges = np.flatnonzero(np.diff(np.concatenate(([0], row.astype(np.int8), [0]))))
        current = []
        for x0, x1 in zip(edges[::2].tolist(), edges[1::2].tolist()):
            i = len(parent); parent.append(i); runs.append((y, x0, x1)); current.append((x0, x1, i))
            for p0, p1, j in previous:
                if p0 <= x1 and x0 <= p1: parent[root(j)] = root(i)
        previous = current
    groups = {}
    for i, run in enumerate(runs): groups.setdefault(root(i), []).append(run)
    kept = [g for g in groups.values() if sum(b - a for _, a, b in g) * K * K >= min_area]
    out = []
    for g in sorted(kept, key=lambda g: min(r[1] for r in g)):
        m = np.zeros(solid.shape, np.uint8)
        for y, x0, x1 in g: m[max(0, y - 1):y + 2, max(0, x0 - 1):x1 + 1] = 255
        a = np.array(im)
        a[..., 3] = np.minimum(a[..., 3], np.array(Image.fromarray(m).resize(im.size, Image.NEAREST)))
        out.append(Image.fromarray(a))
    return out

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    Image.open(REF / 'Cartoon Night Skyline Over Grassy Hills.png').save(OUT / 'background.webp', quality=86, method=6)
    save(load('Bandaged Wooden Slingshot.png'), 'slingshot', 640)
    p = load('Chaotic Chibi Party Hat Mishap.png')
    for i, n in enumerate(('nervous', 'flying', 'dizzy')): save(p.crop((i * 724, 0, (i + 1) * 724, 724)), n, 360)
    for sheet, names in {
        'Whimsical Cartoon Icon Sprite Sheet.png': {'rich': (0, 0), 'love': (1, 0), 'famous': (2, 0), 'baby': (1, 1), 'travel': (2, 1)},
        'Cute Cartoon Sticker Sheet Collection.png': {'married': (0, 1)}}.items():
        s = load(sheet)
        for n, (c, r) in names.items(): save(s.crop((c * 384, r * 512, (c + 1) * 384, (r + 1) * 512)), n, 260)
    cell = load('Whimsical Cartoon Icon Sprite Sheet.png').crop((1152, 0, 1536, 512))
    save(pieces(cell, 20000)[0], 'coffin', 460)
    for i, im in enumerate(pieces(load('Chibi Celebration Parade Sticker.png'), 12000)): save(im, f'crowd{i}', 340)

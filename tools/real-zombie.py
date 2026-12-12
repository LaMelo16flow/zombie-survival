#!/usr/bin/env python3
"""Zombie skin for a realistic (Rocketbox) model: dead skin, dirty clothes, blood.

  python3 tools/real-zombie.py assets/chars/<name>.json [seed]   -> assets/chars/<name>.zombie.json

Skin is found by colour (skin tones) on the body and head pictures and turned grey-green with bruising;
everything else (clothes, shoes) is faded, dirtied and stained. Blood, dirt and mottling come from
assets/chars/pat/*-real.webp (made with tools/hf_assets.py, FLUX.1-schnell).
"""
import base64, io, json, random, struct, sys
import numpy as np
from PIL import Image, ImageChops, ImageFilter, ImageOps

src = sys.argv[1]; seed = int(sys.argv[2]) if len(sys.argv) > 2 else 1
BURNED = '--burned' in sys.argv   # THE LAST BREATH: charred skin split by glowing cracks -> <name>.burned.json
rnd = random.Random(seed)
g = base64.b64decode(json.load(open(src))['glb']); jl = struct.unpack('<I', g[12:16])[0]
j = json.loads(g[20:20 + jl]); bin0 = g[20 + jl + 8:]
PAT = 'assets/chars/pat/'

def pic(im):
    v = j['bufferViews'][im['bufferView']]; return Image.open(io.BytesIO(bin0[v['byteOffset']:v['byteOffset'] + v['byteLength']]))

def skin_mask(rgb):
    """skin tones: warm hue, moderate saturation"""
    hsv = np.asarray(rgb.convert('HSV')).astype(np.float32) / 255
    h, s, v = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
    m = ((h < 40) | (h > 345)) & (s > 0.12) & (s < 0.72) & (v > 0.08)
    return Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(2))

def tiled(name, size, scale, blur=0):
    p = Image.open(PAT + name).convert('RGB'); w = max(8, int(size[0] / scale)); p = p.resize((w, w))
    if blur: p = p.filter(ImageFilter.GaussianBlur(blur))
    out = Image.new('RGB', size)
    for x in range(0, size[0], w):
        for y in range(0, size[1], w): out.paste(p, (x, y))
    return out

def dead(rgb):
    a = np.asarray(rgb).astype(np.float32) / 255
    L = a.mean(2, keepdims=True)
    tint = np.array([0.70, 0.76, 0.64])                         # grey-green
    out = L * 1.05 * tint + a * 0.15
    mot = np.asarray(tiled('deadskin-real.webp', rgb.size, 2, blur=6)).astype(np.float32) / 255
    out = out * (0.75 + 0.35 * mot.mean(2, keepdims=True) / max(mot.mean(), 1e-3) * 0.7)
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))

def cracks(size, cell=46):
    """Voronoi crack lines (1 on a crack, 0 elsewhere), made here so it needs no download."""
    w, h = size; r = np.random.default_rng(seed)
    pts = r.random(((w // cell + 2) * (h // cell + 2), 2)) * [w, h]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d1 = np.full((h, w), 1e9, np.float32); d2 = d1.copy()
    for px, py in pts:
        d = (xx - px) ** 2 + (yy - py) ** 2
        d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
    edge = np.sqrt(d2) - np.sqrt(d1)
    lines = np.clip(1 - edge / 1.6, 0, 1)
    # only some cracks are open and glowing: patches from blurred noise
    patch = Image.fromarray((r.random((h // 32 + 1, w // 32 + 1)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    patch = np.clip((np.asarray(patch).astype(np.float32) / 255 - 0.45) * 3, 0, 1)
    return lines * patch

def burnt(rgb):
    a = np.asarray(rgb).astype(np.float32) / 255
    L = a.mean(2, keepdims=True)
    out = L * 0.55 * np.array([0.42, 0.3, 0.24]) + np.array([0.05, 0.03, 0.025])   # charred, nearly black-brown
    mot = np.asarray(tiled('deadskin-real.webp', rgb.size, 2, blur=4)).astype(np.float32) / 255
    out *= 0.7 + 0.6 * mot.mean(2, keepdims=True)
    c = cracks(rgb.size)[..., None]
    glow = np.array([1.0, 0.45, 0.08])                                                # ember orange in the cracks
    halo = np.asarray(Image.fromarray((c[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))).astype(np.float32)[..., None] / 255
    out = out * (1 - halo * 0.4) + glow * halo * 0.25
    out = out * (1 - c * 0.85) + glow * c * 0.85
    dark = Image.fromarray((cracks(rgb.size, 20) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))   # closed cracks: dark lines
    out *= 1 - np.asarray(dark).astype(np.float32)[..., None] / 255 * 0.5
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))

def dirty(rgb):
    a = np.asarray(rgb).astype(np.float32) / 255; L = a.mean(2, keepdims=True)
    out = a * 0.55 + L * 0.45; out *= np.array([0.86, 0.82, 0.72])
    d = np.asarray(tiled('dirt-real.webp', rgb.size, 2)).astype(np.float32) / 255
    out *= 0.65 + 0.35 * d
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))

def blood(rgb, n):
    sp = Image.open(PAT + 'blood-real.webp').convert('RGB'); alpha = ImageOps.invert(ImageOps.grayscale(sp)).point(lambda v: min(255, v * 2))
    out = rgb.copy()
    for _ in range(n):
        s = int(rgb.width * rnd.uniform(0.12, 0.3)); ang = rnd.uniform(0, 360)
        st = sp.resize((s, s)).rotate(ang); m = alpha.resize((s, s)).rotate(ang)
        x, y = rnd.randrange(0, rgb.width - s), rnd.randrange(0, rgb.height - s)
        reg = out.crop((x, y, x + s, y + s))                         # soaked in: multiply, dark and dried
        dark = ImageChops.multiply(reg, Image.eval(st, lambda v: int(v * 0.8 + 20)))
        out.paste(Image.composite(dark, reg, m.point(lambda v: int(v * 0.85))), (x, y))
    return out

result = {}
for im in j['images']:
    name = im.get('name', '')
    if name not in ('body', 'head'): continue
    p = pic(im).convert('RGB'); mask = skin_mask(p)
    if name == 'head': mask = Image.eval(mask, lambda v: v)        # hair and eyes keep their colour (not skin tones)
    clothes = blood(dirty(p), 9 if name == 'body' else 3)
    if BURNED: clothes = Image.fromarray((np.asarray(clothes).astype(np.float32) * np.array([0.5, 0.46, 0.42])).astype(np.uint8))   # scorched, ash-black clothes   # scorched, ash-black clothes
    skin = burnt(p) if BURNED else blood(dead(p), 4 if name == 'body' else 2)
    outp = Image.composite(skin, clothes, mask)
    buf = io.BytesIO(); outp.save(buf, 'JPEG', quality=86)
    result[name] = 'image/jpeg;' + base64.b64encode(buf.getvalue()).decode()
out = src.replace('.json', '.burned.json' if BURNED else '.zombie.json'); json.dump(result, open(out, 'w'))
print(out, list(result), f'{sum(map(len, result.values())) / 1e3:.0f} KB')

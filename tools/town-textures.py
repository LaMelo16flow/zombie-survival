#!/usr/bin/env python3
"""Download the town's photo materials from Poly Haven (all CC0) and pack them into two texture-array strips:

  assets/tex/town/alb.webp  1024 x (1024 * layers)  colour; "paint" layers are grey so the game can tint them
  assets/tex/town/nr.webp    512 x ( 512 * layers)  R,G = normal x,y   B = roughness

The layer order must match LAYERS in js/town.js.
Usage: python3 tools/town-textures.py   (needs curl and Pillow)
"""
import io, json, os, subprocess, sys
from PIL import Image, ImageOps, ImageStat

# (Poly Haven id, 'paint' = greyscale so the game tints it | 'keep' = keep the photo's colour, target mean brightness, contrast)
LAYERS = [
    ('peeling_painted_wall', 'paint', 0.74, 0.5),   # 0 inside walls, trims (softened: the peeling shouldn't shout)
    ('weathered_plank_siding', 'paint', 0.70),  # 1 house siding
    ('red_brick_03', 'keep', None),             # 2 brick shops
    ('grey_roof_01', 'paint', 0.60),            # 3 shingles
    ('old_wood_floor', 'keep', None),           # 4 wooden floors
    ('floor_tiles_02', 'paint', 0.76),          # 5 kitchen and bathroom tiles
    ('dirty_carpet', 'paint', 0.62),            # 6 carpet, upholstery
    ('corrugated_iron_02', 'paint', 0.66),      # 7 sheds, warehouses, garage doors
    ('weathered_planks', 'paint', 0.64),        # 8 fences, porches, boards
    ('dirty_concrete', 'paint', 0.66),          # 9 sidewalks, foundations, anything else
    ('asphalt_02', 'keep', None),               # 10 streets, parking lots
    (None, 'glass', None),                      # 11 window glass (made here)
    ('wood_table_worn', 'keep', None),          # 12 furniture wood
]
A, N = 1024, 512
TMP = '/tmp/town-tex'


def fetch(url, path):
    if not os.path.exists(path):
        subprocess.run(['curl', '-sfL', '-o', path, url], check=True)
    return Image.open(path)


def maps(pid):
    files = json.loads(subprocess.run(['curl', '-sf', f'https://api.polyhaven.com/files/{pid}'], capture_output=True, check=True).stdout)
    pick = lambda k: files[k]['1k']['jpg']['url'] if 'jpg' in files[k]['1k'] else files[k]['1k']['png']['url']
    return [fetch(pick(k), f'{TMP}/{pid}_{k}.{pick(k).rsplit(".", 1)[1]}') for k in ('Diffuse', 'nor_gl', 'Rough')]


def main():
    os.makedirs(TMP, exist_ok=True)
    out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'tex', 'town')
    os.makedirs(out, exist_ok=True)
    alb = Image.new('RGB', (A, A * len(LAYERS))); nr = Image.new('RGB', (N, N * len(LAYERS)))
    for i, (pid, mode, mean, *rest) in enumerate(LAYERS):
        con = rest[0] if rest else 1.0
        if mode == 'glass':   # dark blue-grey glass with a faint smear, flat normal, smooth
            c = Image.new('RGB', (A, A), (38, 46, 54)); n = Image.new('RGB', (N, N), (128, 128, 30))
        else:
            d, nm, r = maps(pid)
            c = d.convert('RGB').resize((A, A), Image.LANCZOS)
            if mode == 'paint':   # grey, with the average brightness set so a tint gives the colour asked for
                g = ImageOps.grayscale(c); m = ImageStat.Stat(g).mean[0] / 255
                g = g.point(lambda v: max(0, min(255, int(((v / 255 / max(m, 0.05) * mean) - mean) * con * 255 + mean * 255))))
                c = Image.merge('RGB', (g, g, g))
            nm = nm.convert('RGB').resize((N, N), Image.LANCZOS); r = ImageOps.grayscale(r).resize((N, N), Image.LANCZOS)
            n = Image.merge('RGB', (*nm.split()[:2], r))
        alb.paste(c, (0, A * i)); nr.paste(n, (0, N * i))
        print(i, pid or mode)
    alb.save(os.path.join(out, 'alb.webp'), quality=82, method=6)
    nr.save(os.path.join(out, 'nr.webp'), quality=88, method=6)
    print('done', os.path.getsize(os.path.join(out, 'alb.webp')) // 1024, 'KB +', os.path.getsize(os.path.join(out, 'nr.webp')) // 1024, 'KB')


if __name__ == '__main__':
    sys.exit(main())

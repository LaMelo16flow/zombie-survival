#!/usr/bin/env python3
"""Colour regions for a realistic model, so the creator can recolour skin, hair, top, bottoms and shoes.

  python3 tools/rocketbox-regions.py assets/chars/<name>.json   -> assets/chars/<name>.mask.json

For each picture (body, head, opacity) it writes a small PNG mask: red = skin, green = hair or top,
blue = bottoms, alpha = shoes. Skin is found by colour; clothes are split by where they sit on the body
(each triangle is painted into the mask by the height of its corners: shoes below the ankle, bottoms up to
the hips, top above).
"""
import base64, io, json, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src = sys.argv[1]; SIZE = 256
g = base64.b64decode(json.load(open(src))['glb']); jl = struct.unpack('<I', g[12:16])[0]
j = json.loads(g[20:20 + jl]); b0 = g[20 + jl + 8:]

def acc(i):
    a = j['accessors'][i]
    if 'bufferView' not in a: return None
    v = j['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
    st = v.get('byteStride'); o = v['byteOffset'] + a.get('byteOffset', 0); sz = np.dtype(dt).itemsize
    if st and st != n * sz:
        return np.stack([np.frombuffer(b0, dt, n, o + k * st) for k in range(a['count'])])
    arr = np.frombuffer(b0, dt, a['count'] * n, o); return arr.reshape(-1, n) if n > 1 else arr

def pos(i):
    """positions as (x, up, forward): Rocketbox meshes are 3ds Max space, Z up, facing -Y"""
    P = acc(i).astype(np.float64); return np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)

def eyes():
    """eye bone positions in mesh space (x, up, forward), from the skin's inverse bind matrices"""
    sk = j['skins'][0]; ibm = acc(sk['inverseBindMatrices']).reshape(-1, 16) if False else None
    a = j['accessors'][sk['inverseBindMatrices']]; v = j['bufferViews'][a['bufferView']]
    M = np.frombuffer(b0, np.float32, a['count'] * 16, v['byteOffset'] + a.get('byteOffset', 0)).reshape(-1, 4, 4).transpose(0, 2, 1)
    out = []
    for k, n in enumerate(sk['joints']):
        if j['nodes'][n].get('name') in ('Bip01_LEye', 'Bip01_REye'):
            p_ = np.linalg.inv(M[k].astype(np.float64))[:3, 3]; out.append([p_[0], p_[2], -p_[1]])
    return np.array(out)
EYES = None

def pic(idx):
    v = j['bufferViews'][j['images'][idx]['bufferView']]
    return Image.open(io.BytesIO(b0[v['byteOffset']:v['byteOffset'] + v['byteLength']]))

def lab(im):
    from PIL import ImageCms
    srgb = ImageCms.createProfile('sRGB'); labp = ImageCms.createProfile('LAB')
    t = ImageCms.buildTransformFromOpenProfiles(srgb, labp, 'RGB', 'LAB')
    a = np.asarray(ImageCms.applyTransform(im.convert('RGB').resize((SIZE, SIZE)), t)).astype(np.float32)
    a[..., 1:] -= 128; return a
SKIN_REF = None
def skin_mask(im):
    """skin = close to this person's face colour (taken from the middle of the head picture)"""
    L = lab(im); d = np.sqrt(((L[..., 1:] - SKIN_REF[1:]) ** 2).sum(-1) * 2.2 + ((L[..., 0] - SKIN_REF[0]) * 0.35) ** 2)
    return np.clip((22 - d) / 8, 0, 1)

# this person's skin colour: the face, i.e. the centre-bottom of the head picture (Rocketbox layout)
for mi, mat in enumerate(j['materials']):
    t = mat.get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if t and j['images'][j['textures'][t['index']]['source']].get('name') == 'head':
        L = lab(pic(j['textures'][t['index']]['source'])); SKIN_REF = np.median(L[int(SIZE * .55):int(SIZE * .8), int(SIZE * .35):int(SIZE * .65)].reshape(-1, 3), 0)
out = {}
# this person's skin colour as sRGB hex (borrowed clothes show bare arms/legs in this tone): the face, median
for mi, mat in enumerate(j['materials']):
    t = mat.get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if t and j['images'][j['textures'][t['index']]['source']].get('name') == 'head':
        a_ = np.asarray(pic(j['textures'][t['index']]['source']).convert('RGB').resize((SIZE, SIZE)))[int(SIZE * .55):int(SIZE * .8), int(SIZE * .35):int(SIZE * .65)].reshape(-1, 3)
        out['skin_rgb'] = '#%02x%02x%02x' % tuple(int(x) for x in np.median(a_, 0))
for mi, mat in enumerate(j['materials']):
    t = mat.get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if not t: continue
    img_i = j['textures'][t['index']]['source']; name = j['images'][img_i].get('name', '')
    if name not in ('body', 'head', 'opacity'): continue
    im = pic(img_i); has_alpha = im.mode == 'RGBA'
    zones = Image.new('L', (SIZE, SIZE), 0); d = ImageDraw.Draw(zones)   # 1 top, 2 bottoms, 3 shoes
    for m in j['meshes']:
        for pr in m['primitives']:
            if pr.get('material') != mi: continue
            P = pos(pr['attributes']['POSITION']); UV = acc(pr['attributes']['TEXCOORD_0']); I = acc(pr['indices']).reshape(-1, 3)
            y = P[:, 1]; H = y.max() - y.min(); f = (y - y.min()) / H                       # 0 feet .. 1 head
            if name in ('head', 'opacity'):   # hair zone: above the brows, or behind the face (not eyes, lips, beard area)
                # eyes, teeth, tongue and lips hang on face bones and may sit anywhere in bind space: never hair
                jn = [j['nodes'][x].get('name', '') for x in j['skins'][0]['joints']]
                J = acc(pr['attributes']['JOINTS_0']); W = acc(pr['attributes']['WEIGHTS_0'])
                top = J[np.arange(len(J)), np.argmax(W, 1)]
                facial = np.array([bool(__import__('re').search('Eye|Teeth|Tongue|Lip|Jaw|Mouth', jn[t], 2)) for t in top])
                E = eyes(); ey, ef = E[:, 1].mean(), E[:, 2].mean()
                for tri in I:
                    if facial[tri].any(): continue
                    c = P[tri].mean(0); z = 1 if (c[1] > ey + 4.5 or c[2] < ef - 4) else 0
                    if z: d.polygon([(UV[k, 0] * SIZE, UV[k, 1] * SIZE) for k in tri], fill=z)
                continue
            for tri in I:
                fy = f[tri].mean(); z = 3 if fy < 0.085 else 2 if fy < 0.50 else 1
                d.polygon([(UV[k, 0] * SIZE, UV[k, 1] * SIZE) for k in tri], fill=z)
    zn = np.asarray(zones)
    skin = skin_mask(im)
    if name == 'head': R, G, B, A = skin, (1 - skin) * (zn == 1), 0 * skin, 0 * skin       # hair = not skin, in the hair zone
    elif name == 'opacity': R, G, B, A = 0 * skin, (zn == 1).astype(np.float32), 0 * skin, 0 * skin  # hair cards, not lashes or eye shells
    else:
        cloth = 1 - skin
        R, G, B, A = skin, cloth * (zn == 1), cloth * (zn == 2), cloth * (zn == 3)
    if has_alpha:
        alpha = np.asarray(im.getchannel('A').resize((SIZE, SIZE))).astype(np.float32) / 255
        R, G, B, A = R * alpha, G * alpha, B * alpha, A * alpha
    rgba = np.stack([R, G, B, A], -1)
    mimg = Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA').filter(ImageFilter.GaussianBlur(0.8))
    buf = io.BytesIO(); mimg.save(buf, 'PNG', optimize=True)
    out[name] = base64.b64encode(buf.getvalue()).decode()
    # average brightness (linear) under each region, so a new colour keeps the same light and dark
    lin = (np.asarray(im.convert('RGB').resize((SIZE, SIZE))).astype(np.float32) / 255) ** 2.2
    lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    if name == 'head':   # this person's hair colour (beards default to it)
        px = np.asarray(im.convert('RGB').resize((SIZE, SIZE))).reshape(-1, 3)[(G.reshape(-1) > 0.6)]
        if len(px) > 20: out['hair_rgb'] = '#%02x%02x%02x' % tuple(int(x) for x in np.median(px, 0))
    out[name + '_avg'] = [round(float((lum * c).sum() / max(c.sum(), 1)), 4) for c in (R, G, B, A)]
# where a cheek scar goes: a point on the left cheek (below and beside the nose tip), as a UV on the head picture
for mi, mat in enumerate(j['materials']):
    t = mat.get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if not t or j['images'][j['textures'][t['index']]['source']].get('name') != 'head': continue
    for m in j['meshes']:
        for pr in m['primitives']:
            if pr.get('material') != mi: continue
            P = pos(pr['attributes']['POSITION']); UV = acc(pr['attributes']['TEXCOORD_0'])
            jn = [j['nodes'][x].get('name', '') for x in j['skins'][0]['joints']]
            J = acc(pr['attributes']['JOINTS_0']); W = acc(pr['attributes']['WEIGHTS_0']); top = J[np.arange(len(J)), np.argmax(W, 1)]
            facial = np.array([bool(__import__('re').search('Eye|Teeth|Tongue', jn[t], 2)) for t in top])
            E = eyes(); eye = E[np.argmax(E[:, 0])]                                            # the eye on +x
            for key, dx, dy in (('scar_cheek', 0.8, -3.5), ('scar_brow', 0.5, 2.2)):         # centimetres from that eye
                want = eye + np.array([dx, dy, 0]); front = (P[:, 2] > eye[2] - 1.5) & ~facial
                d = np.where(front, np.linalg.norm(P[:, :2] - want[:2], axis=1), 1e9); k = int(np.argmin(d))
                out[key] = [round(float(UV[k, 0]), 4), round(float(UV[k, 1]), 4)]
dst = src.replace('.json', '.mask.json'); json.dump(out, open(dst, 'w'))
print(dst, list(out), f'{sum(map(len, out.values())) / 1e3:.0f} KB')

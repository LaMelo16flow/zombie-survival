#!/usr/bin/env python3
"""Shrink a VRM 0.x character for the game and wrap it as base64 JSON (the artifact host blocks .glb, data: and blob:).

  python3 tools/make-vrm.py <in.vrm> assets/chars/<name>.json [--tex 512]

Keeps: meshes, skeleton, the VRM extension (humanoid bones + expressions). Drops: the thumbnail, normal maps,
emissive maps, MToon extras. Colour textures are resized to --tex px (PNG when they need alpha, JPEG otherwise).
"""
import base64, io, json, struct, sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
TEX = int(sys.argv[sys.argv.index('--tex') + 1]) if '--tex' in sys.argv else 512

b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + jl])
bin0 = b[20 + jl + 8:]

# which images are still used as base colour
keep_tex = set()
for m in j['materials']:
    t = m.get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if t: keep_tex.add(t['index'])
    for k in ('normalTexture', 'emissiveTexture', 'occlusionTexture'): m.pop(k, None)
    m.pop('extensions', None)
j['extensionsUsed'] = [e for e in j.get('extensionsUsed', []) if e == 'VRM']
vrm = j['extensions']['VRM']
vrm.pop('materialProperties', None)          # MToon settings; the game uses its own toon look
vrm['meta'].pop('texture', None)             # thumbnail
keep_img = {j['textures'][t]['source'] for t in keep_tex}

# keep only the face shapes the expressions use (VRoid ships ~40), and only their positions
used = {}
for g in vrm['blendShapeMaster']['blendShapeGroups']:
    for bd in g['binds']: used.setdefault(bd['mesh'], set()).add(bd['index'])
for mi, m in enumerate(j['meshes']):
    keep = sorted(used.get(mi, ()))
    new_index = {old: new for new, old in enumerate(keep)}
    for p in m['primitives']:
        if 'targets' in p: p['targets'] = [{'POSITION': p['targets'][i]['POSITION']} for i in keep] or None
        if p.get('targets') is None: p.pop('targets', None)
    if 'weights' in m: m['weights'] = [0] * len(keep)
    m.get('extras', {}).pop('targetNames', None)
    for g in vrm['blendShapeMaster']['blendShapeGroups']:
        for bd in g['binds']:
            if bd['mesh'] == mi: bd['index'] = new_index[bd['index']]
    if not keep: m.pop('weights', None)

# pieces of one mesh that share a material and vertices become one piece (VRoid hair is ~80 pieces = 80 draw calls)
import numpy as np
extra = {}   # new bufferView index -> bytes
def read_idx(a):
    a = j['accessors'][a]; v = j['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    dt = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
    return np.frombuffer(bin0, dt, a['count'], o).astype(np.uint32)
for m in j['meshes']:
    groups = {}
    for pr in m['primitives']:
        key = json.dumps([pr.get('material'), pr['attributes'], pr.get('targets'), pr.get('mode', 4)], sort_keys=True)
        groups.setdefault(key, []).append(pr)
    merged = []
    for prs in groups.values():
        if len(prs) > 1:
            idx = np.concatenate([read_idx(pr['indices']) for pr in prs])
            vi = len(j['bufferViews']) + len(extra); extra[vi] = idx.tobytes()
            j['accessors'].append({'bufferView': vi, 'componentType': 5125, 'count': int(idx.size), 'type': 'SCALAR'})
            prs[0]['indices'] = len(j['accessors']) - 1
        merged.append(prs[0])
    m['primitives'] = merged

# only accessors still referenced
refs = []
def ref(i):
    if i not in refs: refs.append(i)
for m in j['meshes']:
    for p in m['primitives']:
        for a in p['attributes'].values(): ref(a)
        if 'indices' in p: ref(p['indices'])
        for t in p.get('targets', []): ref(t['POSITION'])
for s in j.get('skins', []):
    if 'inverseBindMatrices' in s: ref(s['inverseBindMatrices'])
acc_map = {old: new for new, old in enumerate(refs)}
j['accessors'] = [j['accessors'][i] for i in refs]
for m in j['meshes']:
    for p in m['primitives']:
        p['attributes'] = {k: acc_map[a] for k, a in p['attributes'].items()}
        if 'indices' in p: p['indices'] = acc_map[p['indices']]
        for t in p.get('targets', []): t['POSITION'] = acc_map[t['POSITION']]
for s in j.get('skins', []):
    if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = acc_map[s['inverseBindMatrices']]
used_views = {a['bufferView'] for a in j['accessors'] if 'bufferView' in a}

views, blob = [], bytearray()
def add(data):
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)})
    blob.extend(data)
    return len(views) - 1

# copy every non-image bufferView, then the shrunk images
img_views = {im['bufferView'] for im in j['images']}
remap = {}
for i, v in enumerate(j['bufferViews'] + [{'byteLength': len(d), 'target': 34963} for d in extra.values()]):
    if i in img_views or i not in used_views: continue
    o = v.get('byteOffset', 0)
    nv = dict(v); data = extra[i] if i in extra else bin0[o:o + v['byteLength']]
    k = add(data); nv['byteOffset'] = views[k]['byteOffset']; views[k] = nv; remap[i] = k
for a in j['accessors']:
    if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
    sp = a.get('sparse')
    if sp:
        sp['indices']['bufferView'] = remap[sp['indices']['bufferView']]
        sp['values']['bufferView'] = remap[sp['values']['bufferView']]

new_imgs, img_map = [], {}
for i, im in enumerate(j['images']):
    if i not in keep_img: continue
    v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0)
    p = Image.open(io.BytesIO(bin0[o:o + v['byteLength']]))
    t = TEX * 2 if ('Face_00' in im.get('name', '') or 'Eye' in im.get('name', '')) else TEX   # sharper faces and eyes
    p.thumbnail((t, t), Image.LANCZOS)
    alpha = p.mode in ('RGBA', 'LA') and p.getchannel('A').getextrema()[0] < 250
    buf = io.BytesIO()
    if alpha: p.convert('RGBA').save(buf, 'PNG', optimize=True); mime = 'image/png'
    else: p.convert('RGB').save(buf, 'JPEG', quality=86); mime = 'image/jpeg'
    img_map[i] = len(new_imgs)
    new_imgs.append({'name': im.get('name', ''), 'mimeType': mime, 'bufferView': add(buf.getvalue())})
j['images'] = new_imgs
for t in j['textures']: t['source'] = img_map.get(t['source'], 0)
j['bufferViews'] = views
j['buffers'] = [{'byteLength': len(blob)}]

js = json.dumps(j, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
while len(blob) % 4: blob.append(0)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))
glb += struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)
json.dump({'glb': base64.b64encode(glb).decode()}, open(out, 'w'))
print(f'{src}: {len(b)/1e6:.1f} MB -> glb {len(glb)/1e6:.2f} MB, json {len(glb)*4/3/1e6:.2f} MB, images {len(new_imgs)}')

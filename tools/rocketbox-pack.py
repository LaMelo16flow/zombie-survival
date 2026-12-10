#!/usr/bin/env python3
"""Second half of tools/rocketbox.mjs: glb from GLTFExporter -> assets/chars/<name>.json for js/vrm.js.

- Face shapes become sparse (only the head vertices move), which cuts them from MBs to KBs.
- Adds a VRM 0.x-style extension: humanoid bone names (from 3ds Max Biped names) and the expressions
  (Blink, Angry, Joy, Sorrow, Surprised, A, O) built from the kept ARKit/FACS face shapes.
"""
import base64, json, struct, sys
import numpy as np

src, out = sys.argv[1], sys.argv[2]
b = open(src, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + jl]); bin0 = b[20 + jl + 8:]

BIPED = {'Bip01_Pelvis': 'hips', 'Bip01_Spine': 'spine', 'Bip01_Spine2': 'chest', 'Bip01_Neck': 'neck', 'Bip01_Head': 'head',
  'Bip01_L_Clavicle': 'leftShoulder', 'Bip01_L_UpperArm': 'leftUpperArm', 'Bip01_L_Forearm': 'leftLowerArm', 'Bip01_L_Hand': 'leftHand',
  'Bip01_R_Clavicle': 'rightShoulder', 'Bip01_R_UpperArm': 'rightUpperArm', 'Bip01_R_Forearm': 'rightLowerArm', 'Bip01_R_Hand': 'rightHand',
  'Bip01_L_Thigh': 'leftUpperLeg', 'Bip01_L_Calf': 'leftLowerLeg', 'Bip01_L_Foot': 'leftFoot', 'Bip01_L_Toe0': 'leftToes',
  'Bip01_R_Thigh': 'rightUpperLeg', 'Bip01_R_Calf': 'rightLowerLeg', 'Bip01_R_Foot': 'rightFoot', 'Bip01_R_Toe0': 'rightToes'}
for side, S in (('L', 'left'), ('R', 'right')):
    for f, F in enumerate(['Thumb', 'Index', 'Middle', 'Ring', 'Little']):
        for k, seg in enumerate(['Proximal', 'Intermediate', 'Distal']):
            BIPED[f'Bip01_{side}_Finger{f}{k if k else ""}'] = S + F + seg
human = [{'bone': BIPED[n['name']], 'node': i} for i, n in enumerate(j['nodes']) if n.get('name') in BIPED]

# expressions from face shapes: name -> {shape: weight 0..100}
EXPR = {
  'Blink': {'AK_09_EyeBlinkLeft': 100, 'AK_10_EyeBlinkRight': 100},
  'Angry': {'AU_04_BrowLowerer': 100, 'AU_09_NoseWrinkler': 60, 'AK_46_MouthStretchLeft': 50, 'AK_47_MouthStretchRight': 50},
  'Sorrow': {'AK_03_BrowInnerUp': 70, 'AU_44_Squint': 80, 'AK_30_MouthFrownLeft': 60, 'AK_31_MouthFrownRight': 60, 'AU_04_BrowLowerer': 40},
  'Joy': {'AK_44_MouthSmileLeft': 100, 'AK_45_MouthSmileRight': 100, 'AU_06_CheekRaiser': 60},
  'Surprised': {'AK_21_EyeWideLeft': 100, 'AK_22_EyeWideRight': 100, 'AK_03_BrowInnerUp': 80, 'AK_25_JawOpen': 30},
  'A': {'AK_25_JawOpen': 70}, 'O': {'AA_VI_13_O': 100},
}
groups = []
for gname, shapes in EXPR.items():
    binds = []
    for mi, m in enumerate(j['meshes']):
        names = m.get('extras', {}).get('targetNames', [])
        for sname, w in shapes.items():
            if sname in names: binds.append({'mesh': mi, 'index': names.index(sname), 'weight': w})
    groups.append({'name': gname, 'presetName': gname.lower(), 'binds': binds})

# rebuild the binary: dense morph accessors -> sparse
blob = bytearray(); views = []
def add(data, target=None):
    while len(blob) % 4: blob.append(0)
    v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}
    if target: v['target'] = target
    views.append(v); blob.extend(data); return len(views) - 1
remap = {}
for i, v in enumerate(j['bufferViews']):
    o = v.get('byteOffset', 0); nv = dict(v); k = add(bin0[o:o + v['byteLength']]); nv['byteOffset'] = views[k]['byteOffset']; views[k] = nv; remap[i] = k
for a in j['accessors']:
    if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
def read(a):
    v = views[a['bufferView']]; o = v['byteOffset'] + a.get('byteOffset', 0); st = v.get('byteStride', 12)
    raw = np.frombuffer(bytes(blob), np.uint8, (a['count'] - 1) * st + 12, o)
    return np.lib.stride_tricks.as_strided(raw.view(np.float32) if st == 12 else np.frombuffer(raw.tobytes() + b'\0' * 0, np.float32), (a['count'], 3), (st, 4)).copy() if st == 12 else \
        np.stack([np.frombuffer(raw.tobytes(), np.float32, 3, k * st) for k in range(a['count'])])
saved = 0; done = {}
for m in j['meshes']:
    for pr in m['primitives']:
        for t in pr.get('targets', []):
            if t['POSITION'] in done: t['POSITION'] = done[t['POSITION']]; continue
            old = t['POSITION']; a = j['accessors'][old]
            d = read(a); nz = np.nonzero(np.abs(d).max(1) > 0.01)[0].astype(np.uint32)
            iv = add(nz.tobytes()); vv = add(d[nz].astype(np.float32).tobytes())
            saved += a['count'] * 12 - (nz.size * 16)
            t['POSITION'] = done[old] = len(j['accessors'])
            j['accessors'].append({'componentType': 5126, 'count': a['count'], 'type': 'VEC3', 'min': d.min(0).tolist(), 'max': d.max(0).tolist(),
              'sparse': {'count': int(max(1, nz.size)), 'indices': {'bufferView': iv, 'componentType': 5125}, 'values': {'bufferView': vv}}})
            if nz.size == 0:   # sparse needs at least one entry
                j['accessors'][-1]['sparse']['count'] = 1; views[iv]['byteLength'] = 0
# pieces with the same material and vertices -> one piece (fewer draw calls)
for m in j['meshes']:
    g = {}
    for pr in m['primitives']: g.setdefault(json.dumps([pr.get('material'), pr['attributes'], pr.get('targets')], sort_keys=True), []).append(pr)
    m['primitives'] = []
    for prs in g.values():
        if len(prs) > 1:
            parts = []
            for pr in prs:
                a = j['accessors'][pr['indices']]; v = views[a['bufferView']]; dt = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
                parts.append(np.frombuffer(bytes(blob), dt, a['count'], v['byteOffset'] + a.get('byteOffset', 0)).astype(np.uint32))
            idx = np.concatenate(parts); j['accessors'].append({'bufferView': add(idx.tobytes(), 34963), 'componentType': 5125, 'count': int(idx.size), 'type': 'SCALAR'})
            prs[0]['indices'] = len(j['accessors']) - 1
        m['primitives'].append(prs[0])
import io
from PIL import Image
for mat in j.get('materials', []):   # name pictures after their part (body, head, opacity) so skins can replace them
    t = mat.get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if t: j['images'][j['textures'][t['index']]['source']]['name'] = mat.get('name', '').split('_')[-1]
for im in j.get('images', []):
    v = views[im['bufferView']]; p_ = Image.open(io.BytesIO(bytes(blob[v['byteOffset']:v['byteOffset'] + v['byteLength']])))
    buf = io.BytesIO()
    if p_.mode == 'RGBA' and p_.getchannel('A').getextrema()[0] < 250: p_.save(buf, 'PNG', optimize=True); im['mimeType'] = 'image/png'
    else: p_.convert('RGB').save(buf, 'JPEG', quality=86); im['mimeType'] = 'image/jpeg'
    im['bufferView'] = add(buf.getvalue())
# drop accessors nobody uses any more (old index lists), then unused data
ref = set()
for m in j['meshes']:
    for pr in m['primitives']:
        ref |= set(pr['attributes'].values()); ref.add(pr['indices']); ref |= {t['POSITION'] for t in pr.get('targets', [])}
for sk in j.get('skins', []):
    if 'inverseBindMatrices' in sk: ref.add(sk['inverseBindMatrices'])
amap = {o: n for n, o in enumerate(sorted(ref))}; j['accessors'] = [j['accessors'][o] for o in sorted(ref)]
for m in j['meshes']:
    for pr in m['primitives']:
        pr['attributes'] = {k: amap[v] for k, v in pr['attributes'].items()}; pr['indices'] = amap[pr['indices']]
        for t in pr.get('targets', []): t['POSITION'] = amap[t['POSITION']]
for sk in j.get('skins', []):
    if 'inverseBindMatrices' in sk: sk['inverseBindMatrices'] = amap[sk['inverseBindMatrices']]
# drop now-unused dense morph data: compact by copying only referenced views
used = set()
for a in j['accessors']:
    if 'bufferView' in a: used.add(a['bufferView'])
    if 'sparse' in a: used.add(a['sparse']['indices']['bufferView']); used.add(a['sparse']['values']['bufferView'])
for im in j.get('images', []): used.add(im['bufferView'])
old_blob, old_views = bytes(blob), views; blob = bytearray(); views = []; vmap = {}
for i, v in enumerate(old_views):
    if i not in used: continue
    k = add(old_blob[v['byteOffset']:v['byteOffset'] + v['byteLength']], v.get('target'))
    if 'byteStride' in v: views[k]['byteStride'] = v['byteStride']
    vmap[i] = k
for a in j['accessors']:
    if 'bufferView' in a: a['bufferView'] = vmap[a['bufferView']]
    if 'sparse' in a: a['sparse']['indices']['bufferView'] = vmap[a['sparse']['indices']['bufferView']]; a['sparse']['values']['bufferView'] = vmap[a['sparse']['values']['bufferView']]
for im in j.get('images', []): im['bufferView'] = vmap[im['bufferView']]
j['bufferViews'] = views; j['buffers'] = [{'byteLength': len(blob)}]
j.setdefault('extensions', {})['VRM'] = {'humanoid': {'humanBones': human}, 'blendShapeMaster': {'blendShapeGroups': groups}, 'meta': {'title': 'rocketbox', 'look': 'real'}}
j['extensionsUsed'] = list(set(j.get('extensionsUsed', []) + ['VRM']))
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
while len(blob) % 4: blob.append(0)
glb = struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)
json.dump({'glb': base64.b64encode(glb).decode()}, open(out, 'w'))
print(f'{out}: glb {len(glb)/1e6:.2f} MB, {len(human)} bones named, expressions {[g["name"] for g in groups if g["binds"]]}, sparse saved {saved/1e6:.1f} MB')

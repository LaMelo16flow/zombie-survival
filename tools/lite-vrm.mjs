// Make a light copy of an anime model for zombies (hordes on phones): fewer triangles, few draw calls.
//
//   npm i @gltf-transform/core @gltf-transform/functions meshoptimizer   (once, outside the repo)
//   node tools/lite-vrm.mjs assets/chars/<name>.json assets/chars/<name>-lite.json [ratio=0.35]
//
// Input/output are the base64 JSON files from tools/make-vrm.py. Keeps the skeleton and the VRM extension
// (bones, expressions). Pieces that share a material are drawn as one (VRoid hair is ~80 pieces), then
// meshoptimizer removes triangles where the shape barely changes. Face pieces with expressions are left whole.
import fs from 'fs';
import { NodeIO } from '@gltf-transform/core';
import { weld, join, simplify, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [src, out, ratio = '0.35'] = process.argv.slice(2);
const glb = Buffer.from(JSON.parse(fs.readFileSync(src, 'utf8')).glb, 'base64');
const json0 = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
const vrm = json0.extensions.VRM;
// remember humanoid bones and expression meshes by name: indices change when pieces are joined
const nodeName = i => json0.nodes[i].name, meshName = i => json0.meshes[i].name;
const bones = vrm.humanoid.humanBones.map(b => ({ ...b, node: nodeName(b.node) }));
const groups = vrm.blendShapeMaster.blendShapeGroups.map(g => ({ ...g, binds: g.binds.map(b => ({ ...b, mesh: meshName(b.mesh) })) }));

const io = new NodeIO();
const doc = await io.readBinary(new Uint8Array(glb));
const tris = () => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() || 0) / 3, 0), 0);
const prims = () => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0);
const before = [tris(), prims()];
await MeshoptSimplifier.ready;
await doc.transform(weld(), join({ keepNamed: false }), simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: 0.004, lockBorder: false }), prune({ keepAttributes: true, keepLeaves: true }));
const after = [tris(), prims()];
let bin = Buffer.from(await io.writeBinary(doc));

// put the VRM extension back with the new indices
const jl = bin.readUInt32LE(12), j = JSON.parse(bin.subarray(20, 20 + jl).toString()), rest = bin.subarray(20 + jl);
const nodeIx = n => j.nodes.findIndex(x => x.name === n), meshIx = n => j.meshes.findIndex(x => x.name === n);
vrm.humanoid.humanBones = bones.map(b => ({ ...b, node: nodeIx(b.node) })).filter(b => b.node >= 0);
vrm.blendShapeMaster.blendShapeGroups = groups.map(g => ({ ...g, binds: g.binds.map(b => ({ ...b, mesh: meshIx(b.mesh) })).filter(b => b.mesh >= 0) }));
j.extensions = { ...(j.extensions || {}), VRM: vrm }; j.extensionsUsed = [...new Set([...(j.extensionsUsed || []), 'VRM'])];
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
const head = Buffer.alloc(20); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + rest.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4E4F534A, 16);
bin = Buffer.concat([head, js, rest]);
fs.writeFileSync(out, JSON.stringify({ glb: bin.toString('base64') }));
console.log(`${out}: ${before[0]} -> ${after[0]} triangles, ${before[1]} -> ${after[1]} draw calls, ${(bin.length / 1e6).toFixed(2)} MB`);

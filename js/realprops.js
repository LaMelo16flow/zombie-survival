// Real street props on PC: Poly Haven models (CC0), simplified and packed in assets/props. The world builders
// mark spots (addSpot); buildRealProps() loads each model once and draws all its copies with instancing,
// in 150 m map cells that are hidden when far away. Low graphics keeps the old box props and loads none of this.
import * as THREE from '../lib/three.module.min.js';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { heightAt, addCullable } from './world.js';

export const SPOTS = [];
// k: model name; a: turn; s: scale; tilt/roll: lean (fallen lamps, a car in a ditch); y: lift off the ground
export function addSpot(k, x, z, a = 0, s = 1, o = {}) { SPOTS.push({ k, x, z, a, s, ...o }); }

// one model's meshes (geometry baked, standing on y = 0), loaded once
const parts = {};
export function loadProp(k) {
  return parts[k] || (parts[k] = new GLTFLoader().loadAsync(`assets/props/${k}.glb`).then(gltf => {
    gltf.scene.updateMatrixWorld(true); const out = [];
    gltf.scene.traverse(o => { if (o.isMesh) { const g = o.geometry.clone(); g.morphAttributes = {}; g.applyMatrix4(o.matrixWorld); out.push({ g, m: o.material }); } });   // no shape keys: these never move
    const box = new THREE.Box3(); for (const p of out) { p.g.computeBoundingBox(); box.union(p.g.boundingBox); }
    for (const p of out) { p.g.translate(0, -box.min.y, 0); p.m.envMapIntensity = 0.8; }
    return out;
  }));
}

const CELL = 150;
export async function buildRealProps(scene) {
  const loader = new GLTFLoader(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const k of [...new Set(SPOTS.map(s => s.k))]) {
    let gltf; try { gltf = await loader.loadAsync(`assets/props/${k}.glb`); } catch (err) { console.warn('prop', k, err); continue; }
    gltf.scene.updateMatrixWorld(true);
    const parts = []; gltf.scene.traverse(o => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); parts.push({ g, m: o.material }); } });
    const box = new THREE.Box3(); for (const p of parts) { p.g.computeBoundingBox(); box.union(p.g.boundingBox); }
    for (const p of parts) { p.g.translate(0, -box.min.y, 0); p.m.envMapIntensity = 0.8; }
    const cells = new Map();
    for (const s of SPOTS) if (s.k === k) { const key = Math.floor(s.x / CELL) + ',' + Math.floor(s.z / CELL); (cells.get(key) || cells.set(key, []).get(key)).push(s); }
    for (const [key, list] of cells) {
      const [cx, cz] = key.split(',').map(Number);
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.g, p.m, list.length); im.castShadow = true; im.receiveShadow = true;
        list.forEach((s, i) => { e.set(s.tilt || 0, s.a, s.roll || 0, 'YXZ'); q.setFromEuler(e);
          M.compose(v.set(s.x, heightAt(s.x, s.z) + (s.y || 0), s.z), q, sc.setScalar(s.s)); im.setMatrixAt(i, M); });
        im.computeBoundingSphere(); scene.add(im);
        addCullable(im, (cx + 0.5) * CELL, (cz + 0.5) * CELL, CELL * 0.75, 340);
      }
    }
  }
}

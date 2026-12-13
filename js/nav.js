// Path finding on the collision map (A* on a grid), so people can walk around walls and buildings.
// findPath() returns only the corners of the route. Routes are short to compute (a few ms) for the distances
// the story uses; long routes use a coarser grid.
import { blockedAt } from './world.js';

const R = 0.45;   // body radius used for the checks
export function clearLine(a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.5);
  for (let q = 1; q < n; q++) { const f = q / n; if (blockedAt(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, R)) return false; }
  return true;
}

export function findPath(sx, sz, tx, tz, { cell, pad = 60, maxIt = 300000 } = {}) {
  const dist = Math.hypot(tx - sx, tz - sz);
  cell = cell || (dist < 150 ? 0.5 : dist < 300 ? 1 : 2);   // fine enough near towns to find the doorways
  const x0 = Math.min(sx, tx) - pad, z0 = Math.min(sz, tz) - pad, x1 = Math.max(sx, tx) + pad, z1 = Math.max(sz, tz) + pad;
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), N = nx * nz;
  const block = new Int8Array(N).fill(-1), g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const idx = (i, j) => j * nx + i, cx = i => x0 + (i + 0.5) * cell, cz = j => z0 + (j + 0.5) * cell;
  const bl = k => { if (block[k] < 0) block[k] = blockedAt(cx(k % nx), cz((k / nx) | 0), R) ? 1 : 0; return block[k]; };
  const ti = Math.floor((tx - x0) / cell), tj = Math.floor((tz - z0) / cell);
  const s = idx(Math.floor((sx - x0) / cell), Math.floor((sz - z0) / cell));
  const h = k => Math.hypot(k % nx - ti, ((k / nx) | 0) - tj);
  const heap = [];
  const push = (f, k) => { heap.push([f, k]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  g[s] = 0; push(h(s), s);
  let it = 0, found = -1, bestK = s, bestH = h(s);
  while (heap.length && it++ < maxIt) {
    const k = pop()[1]; if (closed[k]) continue; closed[k] = 1;
    const hk = h(k); if (hk < bestH) { bestH = hk; bestK = k; }
    if (hk * cell < 2) { found = k; break; }
    const i = k % nx, j = (k / nx) | 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const nk = idx(ni, nj); if (closed[nk] || bl(nk)) continue;
      if (di && dj && (bl(idx(i + di, j)) || bl(idx(i, j + dj)))) continue;                      // no cutting corners
      if (blockedAt((cx(i) + cx(ni)) / 2, (cz(j) + cz(nj)) / 2, R)) continue;                     // thin walls between cells
      const ng = g[k] + (di && dj ? 1.414 : 1); if (ng < g[nk]) { g[nk] = ng; from[nk] = k; push(ng + h(nk), nk); }
    }
  }
  const end = found >= 0 ? found : bestK, pts = [];
  for (let k = end; k >= 0; k = from[k]) pts.push({ x: cx(k % nx), z: cz((k / nx) | 0) });
  pts.reverse();
  const out = []; let a = 0;
  while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !clearLine(pts[a], pts[b])) b--; out.push(pts[b]); a = b; }
  if (found >= 0) out.push({ x: tx, z: tz });
  return { ok: found >= 0, pts: out };
}

// the nearest open spot to (x, z), for placing people and things where a player can reach them
export function freeSpot(x, z, maxR = 12, r = 0.6) {
  if (!blockedAt(x, z, r)) return { x, z };
  for (let rr = 0.75; rr <= maxR; rr += 0.75) for (let a = 0; a < 6.28; a += 0.35) {
    const px = x + Math.sin(a) * rr, pz = z + Math.cos(a) * rr; if (!blockedAt(px, pz, r)) return { x: px, z: pz };
  }
  return { x, z };
}

// Builds js/models.js for the golf game from the Quaternius Universal Base Characters (CC0): the two base bodies are dressed here
// (polo shirt, trousers or shorts, shoes, socks, glove, cap, hair) and written out in a compact form that golfer.js reads.
// Run: node build.mjs <folder with the FullBody .gltf files> <hair folder (rigged glTF)> <out models.js> <folder of CMU subject 64 .bvh files> <folder with the Light skin textures>
import fs from 'fs';
import sharp from 'sharp';
import { loadGltf, skeleton, mesh } from './gltf.mjs';
import { retarget, BONES } from './retarget.mjs';
import { MeshoptSimplifier } from 'meshoptimizer';

const [SRC, HAIR, OUT, MOCAP, TEX] = process.argv.slice(2);
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;
// piecewise-linear profile through [u, value] pairs
const prof = (pts, u) => { if (u <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) { const k = (u - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]), s = k * k * (3 - 2 * k); return lerp(pts[i - 1][1], pts[i][1], s); } return pts[pts.length - 1][1]; };

function mat4mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function trs(t, q) { const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2; return [1 - (yy + zz), xy + wz, xz - wy, 0, xy - wz, 1 - (xx + zz), yz + wx, 0, xz + wy, yz - wx, 1 - (xx + yy), 0, t[0], t[1], t[2], 1]; }

// ---- a growing mesh part: positions, normals, skin and (optionally) uv and colour, with triangle indices ----
function Part(name, mat) { return { name, mat, pos: [], nrm: [], uv: null, col: null, ji: [], jw: [], idx: [] }; }
function addV(P, p, skin, extra) {
  const i = P.pos.length / 3; P.pos.push(p[0], p[1], p[2]); P.nrm.push(0, 1, 0); P.ji.push(...skin.ji); P.jw.push(...skin.jw);
  if (P.uv) P.uv.push(...(extra && extra.uv || [0, 0])); if (P.col) P.col.push(...(extra && extra.col || [1, 1, 1]));
  return i;
}
function recomputeNormals(P, weldEps) {
  // area-weighted vertex normals; vertices at the same place share one normal unless their colours differ (kept as a hard edge)
  const nv = P.pos.length / 3, acc = new Float64Array(nv * 3), key = new Map(), grp = new Int32Array(nv);
  for (let i = 0; i < nv; i++) { const k = Math.round(P.pos[i * 3] / weldEps) + '_' + Math.round(P.pos[i * 3 + 1] / weldEps) + '_' + Math.round(P.pos[i * 3 + 2] / weldEps); if (!key.has(k)) key.set(k, i); grp[i] = key.get(k); }
  for (let f = 0; f < P.idx.length; f += 3) {
    const a = P.idx[f], b = P.idx[f + 1], c = P.idx[f + 2], pa = P.pos.slice(a * 3, a * 3 + 3), pb = P.pos.slice(b * 3, b * 3 + 3), pc = P.pos.slice(c * 3, c * 3 + 3);
    const n = V.cross(V.sub(pb, pa), V.sub(pc, pa));
    [a, b, c].forEach(v => { const g = grp[v]; acc[g * 3] += n[0]; acc[g * 3 + 1] += n[1]; acc[g * 3 + 2] += n[2]; });
  }
  for (let i = 0; i < nv; i++) { const g = grp[i], n = V.norm([acc[g * 3], acc[g * 3 + 1], acc[g * 3 + 2]]); P.nrm[i * 3] = n[0]; P.nrm[i * 3 + 1] = n[1]; P.nrm[i * 3 + 2] = n[2]; }
}

// ---- the body mesh with welded vertices (the source splits vertices along texture seams) ----
function prepBody(m, sk) {
  const nv = m.nv, wid = new Int32Array(nv), map = new Map(), rep = [];
  for (let i = 0; i < nv; i++) { const k = Math.round(m.pos[i * 3] * 4e3) + '_' + Math.round(m.pos[i * 3 + 1] * 4e3) + '_' + Math.round(m.pos[i * 3 + 2] * 4e3); if (!map.has(k)) { map.set(k, rep.length); rep.push(i); } wid[i] = map.get(k); }
  const nw = rep.length, P = i => [m.pos[rep[i] * 3], m.pos[rep[i] * 3 + 1], m.pos[rep[i] * 3 + 2]];
  const grpOf = n => /^(Head|neck_01)$/.test(n) ? 'head' : /^(hand|thumb|index|middle|ring|pinky)/.test(n) ? (n.endsWith('_l') ? 'handL' : 'handR') : /^lowerarm/.test(n) ? 'lower' : /^upperarm/.test(n) ? 'upper' : /^(foot|ball)/.test(n) ? 'foot' : /^(thigh|calf)/.test(n) ? 'leg' : 'torso';
  const jg = sk.map(b => grpOf(b.name));
  const gw = []; for (let i = 0; i < nw; i++) { const o = { head: 0, handL: 0, handR: 0, lower: 0, upper: 0, foot: 0, leg: 0, torso: 0 }; for (let k = 0; k < 4; k++) o[jg[m.ji[rep[i] * 4 + k]]] += m.jw[rep[i] * 4 + k]; gw.push(o); }
  const skin = i => ({ ji: Array.from(m.ji.subarray(rep[i] * 4, rep[i] * 4 + 4)), jw: Array.from(m.jw.subarray(rep[i] * 4, rep[i] * 4 + 4)) });
  return { m, nv, wid, rep, nw, P, gw, skin };
}

// ---- a clothing shell over part of the body: the body's own faces, smoothed, pushed outwards and closed at the openings ----
// inReg(i) says which welded vertices are covered; o: { iters, thick(p, i), shape(p, n, i), rim(p) -> false to leave an opening unclosed }
function shell(B, inReg, o, part) {
  const m = B.m, reg = new Uint8Array(B.nw); for (let i = 0; i < B.nw; i++) reg[i] = inReg(B.P(i), B.gw[i], i) ? 1 : 0;
  const faces = []; for (let f = 0; f < m.idx.length; f += 3) { const a = B.wid[m.idx[f]], b = B.wid[m.idx[f + 1]], c = B.wid[m.idx[f + 2]]; if (reg[a] && reg[b] && reg[c] && a !== b && b !== c && a !== c) faces.push([a, b, c]); }
  const used = new Uint8Array(B.nw), nb = new Map(), edge = new Map();
  const link = (a, b) => { if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); };
  faces.forEach(([a, b, c]) => { used[a] = used[b] = used[c] = 1; link(a, b); link(b, a); link(b, c); link(c, b); link(a, c); link(c, a);
    [[a, b], [b, c], [c, a]].forEach(([x, y]) => { const k = x < y ? x + '_' + y : y + '_' + x; edge.set(k, (edge.get(k) || 0) + 1); }); });
  const dist = new Int32Array(B.nw).fill(99), bEdges = [];
  faces.forEach(([a, b, c]) => [[a, b], [b, c], [c, a]].forEach(([x, y]) => { const k = x < y ? x + '_' + y : y + '_' + x; if (edge.get(k) === 1) { bEdges.push([x, y]); dist[x] = dist[y] = 0; } }));
  let front = []; for (let i = 0; i < B.nw; i++) if (dist[i] === 0) front.push(i);
  for (let d = 1; front.length; d++) { const nx = []; front.forEach(i => nb.get(i).forEach(j => { if (dist[j] > d) { dist[j] = d; nx.push(j); } })); front = nx; }
  const normals = pos => { const acc = new Float64Array(B.nw * 3); faces.forEach(([a, b, c]) => { const n = V.cross(V.sub(pos[b], pos[a]), V.sub(pos[c], pos[a])); [a, b, c].forEach(v => { acc[v * 3] += n[0]; acc[v * 3 + 1] += n[1]; acc[v * 3 + 2] += n[2]; }); }); const out = []; for (let i = 0; i < B.nw; i++) out[i] = used[i] ? V.norm([acc[i * 3], acc[i * 3 + 1], acc[i * 3 + 2]]) : null; return out; };
  const P0 = []; for (let i = 0; i < B.nw; i++) P0[i] = used[i] ? B.P(i) : null;
  const N0 = normals(P0);
  if (o.snap) for (let i = 0; i < B.nw; i++) if (used[i] && dist[i] === 0) P0[i] = o.snap(P0[i]) || P0[i];     // a clean edge: the last ring of vertices is moved onto the cut line
  let P = P0.map(p => p && p.slice());
  const pass = k => { const Q = P.map(p => p && p.slice()); for (let i = 0; i < B.nw; i++) { if (!used[i] || dist[i] === 0) continue; const s = [0, 0, 0]; let n = 0; nb.get(i).forEach(j => { s[0] += P[j][0]; s[1] += P[j][1]; s[2] += P[j][2]; n++; }); const kk = k * (dist[i] === 1 ? 0.5 : 1); Q[i] = [P[i][0] + (s[0] / n - P[i][0]) * kk, P[i][1] + (s[1] / n - P[i][1]) * kk, P[i][2] + (s[2] / n - P[i][2]) * kk]; } P = Q; };
  for (let it = 0; it < (o.iters || 0); it++) { pass(0.55); pass(-0.5); }                       // smooth without shrinking
  const N = normals(P), out = [], vmap = new Int32Array(B.nw).fill(-1);
  for (let i = 0; i < B.nw; i++) {
    if (!used[i]) continue;
    let p = P[i], n = N[i];
    if (o.shape) p = o.shape(p, n, i, P0[i]) || p;
    const t = o.thick(P0[i], i), k = clamp((dist[i] - 1) / 3, 0, 1);
    p = V.lerp(V.add(P0[i], V.mul(N0[i], t)), V.add(p, V.mul(n, t)), k);
    if (o.post) p = o.post(p, P0[i], i) || p;
    out[i] = p; vmap[i] = addV(part, p, B.skin(i), o.extra ? o.extra(P0[i], i) : null);
  }
  faces.forEach(([a, b, c]) => part.idx.push(vmap[a], vmap[b], vmap[c]));
  // close each opening with a strip back down to the skin, so the cloth has an edge
  const inner = new Map(), innerV = i => { if (!inner.has(i)) inner.set(i, addV(part, o.cuff ? V.add(out[i], V.mul(N0[i], -o.cuff)) : V.add(P0[i], V.mul(N0[i], -0.004)), B.skin(i), o.extra ? o.extra(P0[i], i) : null)); return inner.get(i); };
  const ori = new Map(); faces.forEach(([a, b, c]) => { ori.set(a + '_' + b, 1); ori.set(b + '_' + c, 1); ori.set(c + '_' + a, 1); });
  const loops = [];
  bEdges.forEach(([x, y]) => { const [a, b] = ori.has(x + '_' + y) ? [x, y] : [y, x]; if (o.rim && o.rim(P0[a]) === false) { loops.push([a, b]); return; } part.idx.push(vmap[b], vmap[a], innerV(a), vmap[b], innerV(a), innerV(b)); });
  // which body faces are safely hidden under this shell
  const deep = new Uint8Array(B.nw); for (let i = 0; i < B.nw; i++) if (used[i] && dist[i] >= (o.keep === undefined ? 1 : o.keep)) deep[i] = 1;
  return { deep, vmap, out, open: loops, dist, N0, P0 };
}

// ---- a procedural shoe lofted along the foot, skinned to the foot and toe bones ----
function shoe(part, sk, side, F) {
  const jf = sk.findIndex(b => b.name === 'foot_' + side), jb = sk.findIndex(b => b.name === 'ball_' + side);
  const z0 = F.z0 - 0.02, z1 = F.z1 + 0.018, L = z1 - z0, cx = F.cx, NS = 15, NR = 12, sole = 0.014;
  const wP = [[0, 0.022], [0.06, 0.039], [0.22, 0.047], [0.45, 0.05], [0.68, 0.056], [0.86, 0.05], [0.95, 0.036], [1, 0.016]].map(p => [p[0], p[1] * F.k]);
  const hP = [[0, 0.060], [0.05, 0.092], [0.2, 0.112], [0.34, 0.116], [0.46, 0.094], [0.62, 0.07], [0.82, 0.058], [0.94, 0.046], [1, 0.026]].map(p => [p[0], p[1] * F.k]);
  const ub = (F.zb - z0) / L, skinAt = u => { const k = sstep(ub - 0.06, ub + 0.1, u); return { ji: [jf, jb, 0, 0], jw: [1 - k, k, 0, 0] }; };
  const ringsU = [], ringsS = [];
  for (let s = 0; s <= NS; s++) {
    const u0 = s / NS, u = 0.5 - 0.5 * Math.cos(u0 * Math.PI) * 0.999, z = z0 + L * u, w = prof(wP, u), h = prof(hP, u), toe = sstep(0.5, 1, u) * 0.006;
    const up = [], so = [], so2 = [];
    for (let r = 0; r <= NR; r++) { const a = Math.PI * r / NR, x = -Math.cos(a), y = Math.sin(a), e = 0.62; const px = Math.sign(x) * Math.pow(Math.abs(x), e) * w, py = sole + Math.pow(y, e) * (h - sole);
      up.push(addV(part, [cx + px, py, z], skinAt(u), { col: [1, 1, 1] })); }
    [-1, 1].forEach(sd => { so.push(addV(part, [cx + sd * (w + 0.002), sole, z], skinAt(u), { col: [0.13, 0.13, 0.13] })); so2.push(addV(part, [cx + sd * (w + 0.002), toe, z], skinAt(u), { col: [0.13, 0.13, 0.13] })); });
    ringsU.push(up); ringsS.push([so, so2]);
  }
  const quad = (a, b, c, d) => part.idx.push(a, b, c, a, c, d);
  for (let s = 0; s < NS; s++) {
    for (let r = 0; r < NR; r++) quad(ringsU[s][r], ringsU[s][r + 1], ringsU[s + 1][r + 1], ringsU[s + 1][r]);
    const [a, a2] = ringsS[s], [b, b2] = ringsS[s + 1];
    quad(a[0], b[0], b2[0], a2[0]); quad(a[1], a2[1], b2[1], b[1]); quad(a2[0], b2[0], b2[1], a2[1]);          // sole edges and the bottom
  }
  [0, NS].forEach(s => { const up = ringsU[s], [so, so2] = ringsS[s]; for (let r = 1; r < NR; r++) part.idx.push(...(s ? [up[0], up[r], up[r + 1]] : [up[0], up[r + 1], up[r]])); part.idx.push(...(s ? [so[0], so2[0], so2[1], so[0], so2[1], so[1]] : [so[0], so2[1], so2[0], so[0], so[1], so2[1]])); });
}

// ---- hair or eyebrows from another file: keep the shape, re-index the skin to this skeleton ----
function borrow(file, sk, name, keep) {
  const g = loadGltf(file), hs = skeleton(g), m = mesh(g, 0), P = Part(name, name), remap = hs.map(b => sk.findIndex(x => x.name === b.name));
  const vm = new Int32Array(m.nv).fill(-1);
  const get = i => { if (vm[i] < 0) { const ji = [], jw = []; for (let k = 0; k < 4; k++) { ji.push(Math.max(0, remap[m.ji[i * 4 + k]])); jw.push(m.jw[i * 4 + k]); } vm[i] = addV(P, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], { ji, jw }); P.nrm.splice(vm[i] * 3, 3, m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]); } return vm[i]; };
  for (let f = 0; f < m.idx.length; f += 3) { const t = [m.idx[f], m.idx[f + 1], m.idx[f + 2]]; if (keep && !t.every(i => keep([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]))) continue; P.idx.push(get(t[0]), get(t[1]), get(t[2])); }
  return P;
}

async function character(key, file, C) {
  const g = loadGltf(SRC + '/' + file), sk = skeleton(g), W = [];
  sk.forEach((b, i) => { const Lm = trs(b.t, b.r); W[i] = b.parent < 0 ? Lm : mat4mul(W[b.parent], Lm); });
  const J = n => { const w = W[sk.findIndex(b => b.name === n)]; return [w[12], w[13], w[14]]; }, jix = n => sk.findIndex(b => b.name === n);
  const meshes = g.json.meshes.map((_, i) => mesh(g, i)), bodyM = meshes.reduce((a, b) => (b.nv > a.nv ? b : a));
  const B = prepBody(bodyM, sk);
  const sh = J('upperarm_l'), el = J('lowerarm_l'), wr = J('hand_l'), hip = J('thigh_l'), knee = J('calf_l'), ank = J('foot_l'), ballJ = J('ball_l'), neck = J('neck_01'), head = J('Head'), pel = J('pelvis');
  const yBelt = pel[1] + C.belt, xSleeve = sh[0] + (el[0] - sh[0]) * C.sleeve, yCuff = C.shorts ? knee[1] + C.shorts : 0.062, yFootCut = ank[1] + 0.03;
  const parts = [], hide = new Uint8Array(B.nw);
  const cover = s => { for (let i = 0; i < B.nw; i++) if (s.deep[i]) hide[i] = 1; };

  // shirt: torso and upper arms to the sleeve line, up to the base of the neck
  const shirt = Part('shirt', 'shirt');
  // the collar line runs round the base of the neck: lowest at the throat, higher at the sides and back
  const neckY = p => { const dx = p[0], dz = p[2] - neck[2], c = dz / (Math.hypot(dx, dz) || 1); return neck[1] + C.collarB - (C.collarB - C.collarF) * sstep(0, 1, c); }, nearNeck = p => Math.hypot(p[0], p[2] - neck[2]) < C.neckR;
  const neckLine = (p, w) => p[1] > neckY(p) && (nearNeck(p) || w.head > 0.5);                                        // above this sloping line, close to the neck, is bare
  const yHem = yBelt - 0.07;
  const sS = shell(B, (p, w) => Math.abs(p[0]) < xSleeve && p[1] > yHem && !neckLine(p, w) && w.leg < 0.6, {
    iters: C.shirtSmooth, thick: p => (0.009 + 0.009 * sstep(sh[0] + 0.03, xSleeve, Math.abs(p[0])) + C.shirtLoose * sstep(sh[1] - 0.12, yBelt + 0.05, p[1]) * (Math.abs(p[0]) < sh[0] ? 1 : 0)) * lerp(0.35, 1, sstep(yBelt - 0.03, yBelt + 0.03, p[1])),
    snap: p => Math.abs(p[0]) > xSleeve - 0.05 ? [Math.sign(p[0]) * xSleeve, p[1], p[2]] : p[1] < yHem + 0.04 ? [p[0], yHem, p[2]] : Math.hypot(p[0], p[2] - neck[2]) < C.neckR + 0.04 && p[1] > neckY(p) - 0.04 ? [p[0], neckY(p), p[2]] : p,
    cuff: 0.008,
    rim: p => !(p[1] > sh[1] && Math.abs(p[0]) < sh[0] - 0.02)                                 // the neck opening gets a collar instead
  }, shirt);
  cover(sS);
  // the collar: a band standing up from the neck opening and folding over, lower and open at the front
  { const mid = [0, 0, neck[2] + 0.01], ringOf = new Map();
    const mk = (i, lvl) => { const k = i + '_' + lvl; if (!ringOf.has(k)) { const p = sS.out[i], d = V.norm([p[0] - mid[0], 0, p[2] - mid[2]]), fr = sstep(0.012, 0.05, Math.abs(p[0])) * (p[2] > mid[2] ? 1 : 1) + (p[2] > mid[2] ? 0 : 1), f = clamp(fr, 0.25, 1);
      const q = lvl === 1 ? V.add(p, [d[0] * 0.003, 0.024 * f, d[2] * 0.003]) : V.add(p, [d[0] * 0.027, 0.005 * f, d[2] * 0.027 + (p[2] > mid[2] ? 0.006 : 0)]);
      ringOf.set(k, addV(shirt, q, B.skin(i))); } return ringOf.get(k); };
    sS.open.forEach(([a, b]) => { const a0 = sS.vmap[a], b0 = sS.vmap[b]; shirt.idx.push(b0, a0, mk(a, 1), b0, mk(a, 1), mk(b, 1)); shirt.idx.push(mk(b, 1), mk(a, 1), mk(a, 2), mk(b, 1), mk(a, 2), mk(b, 2)); }); }
  parts.push(shirt);

  // trousers (or shorts): waist to cuff, each leg eased towards an even tube so the cloth hangs instead of clinging
  const lower = Part('lower', 'lower'); lower.col = [];
  const legC = (y, sd) => { const a = y > knee[1] ? V.lerp(knee, hip, (y - knee[1]) / (hip[1] - knee[1])) : V.lerp(ank, knee, (y - ank[1]) / (knee[1] - ank[1])); return [sd * a[0], a[2]]; };
  const beltCol = p => (C.beltBand && p[1] > yBelt - 0.03 ? [0.16, 0.14, 0.13] : [1, 1, 1]);
  const sL = shell(B, (p, w) => p[1] < yBelt + 0.012 && p[1] > yCuff && Math.abs(p[0]) < 0.4 && w.handL + w.handR + w.lower < 0.2, {
    iters: C.lowerSmooth, thick: p => 0.014 + 0.005 * sstep(yBelt - 0.1, yBelt, p[1]),
    snap: p => p[1] < yCuff + 0.09 ? [p[0], yCuff, p[2]] : p[1] > yBelt - 0.02 ? [p[0], yBelt + 0.012, p[2]] : p, cuff: 0.008,
    shape: (p, n, i, p0) => { if (p[1] > hip[1] - 0.04) return p; const sd = Math.sign(p0[0]) || 1, c = legC(p[1], sd), dx = p[0] - c[0], dz = p[2] - c[1], r = Math.hypot(dx, dz) || 1e-6;
      const u = (hip[1] - p[1]) / (hip[1] - yCuff), R = C.legR(u), k = sstep(hip[1] - 0.04, hip[1] - 0.2, p[1]) * (R > r ? 0.85 : C.legSlim), r2 = r + (R - r) * k;
      return [c[0] + dx / r * r2, p[1], c[1] + dz / r * r2]; },
    extra: p => ({ col: beltCol(p) })
  }, lower);
  cover(sL); parts.push(lower);

  // socks, where the legs are bare
  if (C.shorts) { const sock = Part('sock', 'sock'); cover(shell(B, p => p[1] < ank[1] + 0.105 && p[1] > yFootCut - 0.035, { iters: 2, thick: () => 0.004 }, sock)); parts.push(sock); }

  // glove on the lead (left) hand
  const glove = Part('glove', 'glove');
  cover(shell(B, (p, w) => p[0] > wr[0] - 0.03 && (w.handL > 0.3 || p[0] > wr[0] - 0.03), { iters: 0, thick: () => 0.0025, keep: 1 }, glove)); parts.push(glove);

  // cap: the top of the head above a sloping line, lifted a little, with a peak at the front
  const capY = p => C.capY + (p[2] - C.capZ) * 0.22;
  const cap = Part('cap', 'cap');
  cover(shell(B, (p, w) => w.head > 0.5 && p[1] > capY(p), { iters: 3, thick: () => C.capT, keep: 3 }, cap));
  { const jh = jix('Head'), skin = { ji: [jh, 0, 0, 0], jw: [1, 0, 0, 0] }, NA = 16, NS = 5, top = [], bot = [], cz = C.headZ, a0 = 1.02;
    for (let s = 0; s <= NS; s++) { top.push([]); bot.push([]); for (let a = 0; a <= NA; a++) { const an = -a0 + 2 * a0 * a / NA, ix = Math.sin(an) * (C.headRx + C.capT), iz = cz + Math.cos(an) * (C.headRz + C.capT), ext = 0.085 * Math.pow(Math.cos(an / a0 * Math.PI / 2), 0.55) * s / NS;
      const p = [ix, capY([0, 0, iz]) + 0.004 - ext * 0.16 - 0.012 * Math.pow(Math.abs(an) / a0, 2) * (s / NS), iz + ext];
      top[s].push(addV(cap, p, skin)); bot[s].push(addV(cap, [p[0], p[1] - 0.006, p[2]], skin)); } }
    for (let s = 0; s < NS; s++) for (let a = 0; a < NA; a++) { cap.idx.push(top[s][a], top[s + 1][a], top[s + 1][a + 1], top[s][a], top[s + 1][a + 1], top[s][a + 1]); cap.idx.push(bot[s][a], bot[s + 1][a + 1], bot[s + 1][a], bot[s][a], bot[s][a + 1], bot[s + 1][a + 1]); }
    for (let a = 0; a < NA; a++) cap.idx.push(top[NS][a], bot[NS][a], bot[NS][a + 1], top[NS][a], bot[NS][a + 1], top[NS][a + 1]);
  }
  parts.push(cap);

  // shoes
  const shoes = Part('shoes', 'shoes'); shoes.col = [];
  { let z0 = 9, z1 = -9; for (let i = 0; i < B.nw; i++) { const p = B.P(i); if (p[1] < 0.07 && Math.abs(p[0]) < 0.3) { z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); } }
    ['l', 'r'].forEach(sd => shoe(shoes, sk, sd, { z0, z1, zb: ballJ[2], cx: (sd === 'l' ? 1 : -1) * ank[0], k: C.shoeK })); }
  parts.push(shoes);
  for (let i = 0; i < B.nw; i++) if (B.P(i)[1] < yFootCut && Math.abs(B.P(i)[0]) < 0.3) hide[i] = 1;

  // what is left of the body: head, neck, arms, hands (and legs under shorts), textured
  const body = Part('body', 'skin'); body.uv = [];
  { const m = bodyM, vm = new Int32Array(m.nv).fill(-1);
    const get = i => { if (vm[i] < 0) { vm[i] = addV(body, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], { ji: Array.from(m.ji.subarray(i * 4, i * 4 + 4)), jw: Array.from(m.jw.subarray(i * 4, i * 4 + 4)) }, { uv: [m.uv[i * 2], m.uv[i * 2 + 1]] }); body.nrm.splice(vm[i] * 3, 3, m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]); } return vm[i]; };
    for (let f = 0; f < m.idx.length; f += 3) { const t = [m.idx[f], m.idx[f + 1], m.idx[f + 2]]; if (t.every(i => hide[B.wid[i]])) continue; body.idx.push(get(t[0]), get(t[1]), get(t[2])); } }
  parts.unshift(body);
  // the bare head, for when the cap is off (spectators): the faces the cap hides
  const scalp = Part('scalp', 'skin'); scalp.uv = [];
  { const m = bodyM, vm = new Int32Array(m.nv).fill(-1), top = i => B.gw[B.wid[i]].head > 0.5 && m.pos[i * 3 + 1] > C.capY - 0.08;
    const get = i => { if (vm[i] < 0) { vm[i] = addV(scalp, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], { ji: Array.from(m.ji.subarray(i * 4, i * 4 + 4)), jw: Array.from(m.jw.subarray(i * 4, i * 4 + 4)) }, { uv: [m.uv[i * 2], m.uv[i * 2 + 1]] }); scalp.nrm.splice(vm[i] * 3, 3, m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]); } return vm[i]; };
    for (let f = 0; f < m.idx.length; f += 3) { const t = [m.idx[f], m.idx[f + 1], m.idx[f + 2]]; if (!t.every(i => hide[B.wid[i]] && top(i))) continue; scalp.idx.push(get(t[0]), get(t[1]), get(t[2])); } }
  parts.push(scalp);

  // eyes and eyebrows from the same file
  meshes.forEach(m => { if (m === bodyM) return; const eye = /Eye/i.test(m.mat), P = Part(eye ? 'eyes' : 'brows', eye ? 'eyes' : 'hair'); if (eye) P.uv = [];
    for (let i = 0; i < m.nv; i++) { addV(P, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], { ji: Array.from(m.ji.subarray(i * 4, i * 4 + 4)), jw: Array.from(m.jw.subarray(i * 4, i * 4 + 4)) }, eye ? { uv: [m.uv[i * 2], m.uv[i * 2 + 1]] } : null); P.nrm.splice(i * 3, 3, m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]); }
    P.idx = Array.from(m.idx); P.keepN = true; parts.push(P); });

  // hair: each style whole (cap off) and trimmed to what shows below the cap
  C.hair.forEach(h => { const full = borrow(HAIR + '/' + h + '.gltf', sk, 'hair_' + h, null); full.mat = 'hair'; full.keepN = true; parts.push(full);
    const cut = borrow(HAIR + '/' + h + '.gltf', sk, 'hairc_' + h, p => p[1] < capY(p) + 0.006); cut.mat = 'hair'; cut.keepN = true; if (cut.idx.length) parts.push(cut); });
  if (C.beard) { const b = borrow(HAIR + '/Hair_Beard.gltf', sk, 'beard', null); b.mat = 'hair'; b.keepN = true; parts.push(b); }

  parts.forEach(P => { if (!P.keepN) recomputeNormals(P, 1e-5); });
  const tex = await sharp((TEX || SRC) + '/' + C.tex).resize(1024, 1024).jpeg({ quality: 84 }).toBuffer();
  const clips = {};
  if (MOCAP) {
    clips.swing = retarget(sk, { file: MOCAP + '/' + C.swing + '.bvh', kind: 'swing', clubLen: C.clubLen, ballX: -0.03, hingeTop: 1.75, hingeFin: 1.8, step: 3 });
    clips.putt = retarget(sk, { file: MOCAP + '/' + C.putt + '.bvh', kind: 'putt', clubLen: C.putterLen, ballX: 0, step: 3 });
    Object.keys(clips).forEach(n => console.log(' clip', n, 'len', clips[n].clubLen.toFixed(3), 'lutB', clips[n].lutB.filter((_, i) => i % 8 === 0).map(v => v.toFixed(1)).join(','), 'lutD', clips[n].lutD.filter((_, i) => i % 8 === 0).map(v => v.toFixed(1)).join(','), clips[n].frames.length, 'frames', JSON.stringify(clips[n].src), 'ball', clips[n].ball.map(v => v.toFixed(2)).join(' ')));
  }
  return { key, sk, parts, tex, clips };
}

// ---- low-detail copies for the spectators: each part welded, simplified and tagged with what it is (skin, shirt and so on) ----
const REGION = { skin: 0, shirt: 1, lower: 2, shoes: 3, hair: 4, cap: 5, sock: 6 };
function simplifyPart(name, region, srcs, target) {
  // weld the source parts by position
  const map = new Map(), pos = [], ji = [], jw = [], idx = [];
  srcs.forEach(P => { const vm = []; for (let i = 0; i < P.pos.length / 3; i++) { const k = Math.round(P.pos[i * 3] * 5e3) + '_' + Math.round(P.pos[i * 3 + 1] * 5e3) + '_' + Math.round(P.pos[i * 3 + 2] * 5e3); if (!map.has(k)) { map.set(k, pos.length / 3); pos.push(P.pos[i * 3], P.pos[i * 3 + 1], P.pos[i * 3 + 2]); ji.push(...P.ji.slice(i * 4, i * 4 + 4)); jw.push(...P.jw.slice(i * 4, i * 4 + 4)); } vm[i] = map.get(k); }
    for (let f = 0; f < P.idx.length; f += 3) { const a = vm[P.idx[f]], b = vm[P.idx[f + 1]], c = vm[P.idx[f + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); } });
  let out = new Uint32Array(idx);
  if (idx.length / 3 > target) { const r = MeshoptSimplifier.simplify(new Uint32Array(idx), new Float32Array(pos), 3, target * 3, 0.25, []); out = r[0]; }
  const P = Part(name, name), vm = new Int32Array(pos.length / 3).fill(-1);
  out.forEach(i => { if (vm[i] < 0) vm[i] = addV(P, [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], { ji: ji.slice(i * 4, i * 4 + 4), jw: jw.slice(i * 4, i * 4 + 4) }); P.idx.push(vm[i]); });
  recomputeNormals(P, 1e-5); P.region = region;
  return P;
}
function crowd(ch, fem) {
  const by = {}; ch.parts.forEach(P => { by[P.name] = P; });
  const out = [simplifyPart('skin', REGION.skin, [by.body, by.glove], fem ? 420 : 300), simplifyPart('scalp', REGION.skin, [by.scalp], 40), simplifyPart('shirt', REGION.shirt, [by.shirt], 190),
    simplifyPart('lower', REGION.lower, [by.lower], fem ? 110 : 170), simplifyPart('shoes', REGION.shoes, [by.shoes], 90), simplifyPart('cap', REGION.cap, [by.cap], 60)];
  if (by.sock) out.push(simplifyPart('sock', REGION.sock, [by.sock], 36));
  ch.parts.forEach(P => { if (/^hair/.test(P.name) || P.name === 'beard') out.push(simplifyPart(P.name, REGION.hair, [P], /^hairc/.test(P.name) ? 50 : P.name === 'beard' ? 50 : 110)); });
  return out;
}

// ---- pack to a compact binary: int16 positions, int8 normals, uint16 uv, uint8 skin and colour, uint16 indices ----
function packParts(parts) {
  const chunks = [], meta = []; let off = 0;
  const push = arr => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); chunks.push(b); off += b.length; if (off % 2) { chunks.push(Buffer.alloc(1)); off++; } };
  let lim = 0; parts.forEach(P => P.pos.forEach(v => { lim = Math.max(lim, Math.abs(v)); })); lim = Math.ceil(lim * 10 + 1) / 10;
  parts.forEach(P => {
    const nv = P.pos.length / 3; if (nv > 65535) throw new Error('part too big ' + P.name);
    const mt = { n: P.name, m: P.mat, v: nv, i: P.idx.length, uv: P.uv ? 1 : 0, c: P.col ? 1 : 0 }; if (P.region !== undefined) mt.r = P.region; meta.push(mt);
    push(Int16Array.from(P.pos, v => Math.round(v / lim * 32767))); push(Int8Array.from(P.nrm, v => Math.round(clamp(v, -1, 1) * 127)));
    if (P.uv) push(Uint16Array.from(P.uv, v => Math.round(clamp(v, 0, 1) * 65535)));
    if (P.col) push(Uint8Array.from(P.col, v => Math.round(clamp(v, 0, 1) * 255)));
    push(Uint8Array.from(P.ji));
    const w8 = new Uint8Array(nv * 4); for (let i = 0; i < nv; i++) { let s = 0; for (let k = 0; k < 4; k++) s += P.jw[i * 4 + k]; let tot = 0, big = 0; for (let k = 0; k < 4; k++) { w8[i * 4 + k] = Math.round(P.jw[i * 4 + k] / (s || 1) * 255); tot += w8[i * 4 + k]; if (w8[i * 4 + k] > w8[i * 4 + big]) big = k; } w8[i * 4 + big] += 255 - tot; }
    push(w8); push(Uint16Array.from(P.idx));
  });
  return { lim, parts: meta, bin: Buffer.concat(chunks).toString('base64') };
}
function pack(ch) {
  const main = packParts(ch.parts), lim = main.lim, meta = main.parts, crowdPk = packParts(ch.crowd);
  const r4 = v => Math.round(v * 1e5) / 1e5;
  // clips: per frame, a quaternion for each animated bone (int16), then pelvis position, grip point, club direction and club side axis (float32)
  const clips = {};
  Object.keys(ch.clips || {}).forEach(n => { const c = ch.clips[n], q = new Int16Array(c.frames.length * BONES.length * 4), v = new Float32Array(c.frames.length * 12);
    c.frames.forEach((fr, i) => { fr.q.forEach((qq, j) => qq.forEach((x, e) => { q[(i * BONES.length + j) * 4 + e] = Math.round(clamp(x, -1, 1) * 32767); })); [fr.pel, fr.G, fr.u, fr.side].forEach((a, j) => a.forEach((x, e) => { v[i * 12 + j * 3 + e] = x; })); });
    clips[n] = { n: c.frames.length, fps: c.fps, A: r4(c.A), top: r4(c.top), imp: r4(c.imp), fin: r4(c.fin), ball: c.ball.map(r4), len: r4(c.clubLen), lb: c.lutB.map(v => Math.round(v * 100) / 100), ld: c.lutD.map(v => Math.round(v * 100) / 100), q: Buffer.from(q.buffer).toString('base64'), v: Buffer.from(v.buffer).toString('base64') }; });
  return { lim, bones: ch.sk.map(b => [b.name, b.parent, b.t.map(r4), b.r.map(r4)]), parts: meta, bin: main.bin, crowd: crowdPk, tex: 'data:image/jpeg;base64,' + ch.tex.toString('base64'), anim: BONES, clips };
}

const maleLeg = u => prof([[0, 0.1], [0.25, 0.092], [0.5, 0.08], [0.8, 0.074], [1, 0.076]], u);
const CFG = {
  m: { file: 'Superhero_Male_FullBody.gltf', tex: 'T_Superhero_Male_Ligh.png', belt: 0.085, sleeve: 0.6, collarF: -0.02, collarB: 0.033, neckR: 0.092, shirtSmooth: 14, shirtLoose: 0.012, lowerSmooth: 16, legR: maleLeg, legSlim: 0.55, beltBand: true,
    swing: '64_01', putt: '64_11', clubLen: 1.02, putterLen: 0.86, capY: 1.742, capZ: 0.09, capT: 0.009, headRx: 0.083, headRz: 0.1, headZ: -0.012, shoeK: 1.08, hair: ['Hair_Buzzed', 'Hair_SimpleParted'], beard: true },
  f: { file: 'Superhero_Female_FullBody.gltf', tex: 'T_Superhero_Female_Light_BaseColor.png', belt: 0.09, sleeve: 0.42, collarF: -0.027, collarB: 0.012, neckR: 0.078, shirtSmooth: 6, shirtLoose: 0.012, lowerSmooth: 8, shorts: 0.2, legR: u => prof([[0, 0.1], [1, 0.1]], u), legSlim: 0.0, beltBand: false,
    swing: '64_01', putt: '64_11', clubLen: 0.99, putterLen: 0.84, capY: 1.697, capZ: 0.09, capT: 0.009, headRx: 0.078, headRz: 0.097, headZ: -0.01, shoeK: 0.93, hair: ['Hair_Long', 'Hair_Buns', 'Hair_BuzzedFemale'] }
};
const out = {};
await MeshoptSimplifier.ready;
for (const k of Object.keys(CFG)) { const ch = await character(k, CFG[k].file, CFG[k]); ch.crowd = crowd(ch, k === 'f'); console.log(' crowd', ch.crowd.map(p => p.name + ':' + p.idx.length / 3).join(' ')); out[k] = pack(ch); console.log(k, ch.parts.map(p => p.name + ':' + p.pos.length / 3 + '/' + p.idx.length / 3).join(' '), 'bin', (out[k].bin.length / 1024 | 0) + 'k', 'tex', (out[k].tex.length / 1024 | 0) + 'k'); }
const eye = fs.readFileSync(SRC + '/T_Eye_Brown.png');
out.eye = 'data:image/png;base64,' + eye.toString('base64');
fs.writeFileSync(OUT, '// Character models for the golfers and spectators: Quaternius Universal Base Characters (CC0 1.0), dressed and packed by the build script in tools/characters. Swing and putt: CMU Graphics Lab Motion Capture Database, subject 64.\n// Generated file: do not edit by hand.\nwindow.GOLF_MODELS = ' + JSON.stringify(out) + ';\n');
console.log('wrote', OUT, (fs.statSync(OUT).size / 1024 | 0) + 'k');

// Packs the animals for js/animals.js from Quaternius "Ultimate Animated Animals" (CC0 1.0): mesh, skeleton and three clips each.
// node build.mjs <folder with Deer.gltf, Stag.gltf, Fox.gltf, Wolf.gltf> <out file>
import fs from 'fs';
import path from 'path';

const CT = { 5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255], 5122: [2, 'getInt16', 32767], 5123: [2, 'getUint16', 65535], 5125: [4, 'getUint32', 1], 5126: [4, 'getFloat32', 1] };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function load(file) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8')), uri = json.buffers[0].uri;
  const bin = uri.startsWith('data:') ? Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64') : fs.readFileSync(path.join(path.dirname(file), decodeURIComponent(uri)));
  const acc = function (i, raw) {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], n = NC[a.type], [sz, get, norm] = CT[a.componentType];
    const stride = bv.byteStride || n * sz, dv = new DataView(bin.buffer, bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0)), out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { let v = dv[get](k * stride + c * sz, true); if (!raw && a.normalized) v = Math.max(-1, v / norm); out[k * n + c] = v; }
    return out;
  };
  return { json, acc };
}

// small maths: quaternions [x, y, z, w], column-major 4x4
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qnorm = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const slerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map(v => -v); d = -d; }
  if (d > 0.9995) return qnorm(a.map((v, i) => v + (b[i] - v) * t));
  const th = Math.acos(d), s = Math.sin(th), ka = Math.sin((1 - t) * th) / s, kb = Math.sin(t * th) / s; return a.map((v, i) => v * ka + b[i] * kb);
};
const compose = (t, q, s) => {
  const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [(1 - yy - zz) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0, (xy - wz) * s[1], (1 - xx - zz) * s[1], (yz + wx) * s[1], 0, (xz + wy) * s[2], (yz - wx) * s[2], (1 - xx - yy) * s[2], 0, t[0], t[1], t[2], 1];
};
const mmul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const mpt = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];

const minv = m => {       // inverse of an affine 4x4
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10], A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  const r = [A / det, (c * h - b * i) / det, (b * f - c * e) / det, 0, B / det, (a * i - c * g) / det, (c * d - a * f) / det, 0, C / det, (b * g - a * h) / det, (a * e - b * d) / det, 0, 0, 0, 0, 1];
  r[12] = -(r[0] * m[12] + r[4] * m[13] + r[8] * m[14]); r[13] = -(r[1] * m[12] + r[5] * m[13] + r[9] * m[14]); r[14] = -(r[2] * m[12] + r[6] * m[13] + r[10] * m[14]); return r;
};
const CLIPS = [['Idle', 10, true], ['Eating', 8, true], ['Gallop', 30, true]];

function pack(file) {
  const { json, acc } = load(file), nodes = json.nodes, sk = json.skins[0], parentOf = {};
  nodes.forEach((n, i) => (n.children || []).forEach(c => { parentOf[c] = i; }));
  const jidx = new Map(sk.joints.map((j, i) => [j, i])), ibmAll = acc(sk.inverseBindMatrices);
  const all = sk.joints.map((j, i) => ({ node: j, name: nodes[j].name, parent: jidx.has(parentOf[j]) ? jidx.get(parentOf[j]) : -1, t: nodes[j].translation || [0, 0, 0], r: nodes[j].rotation || [0, 0, 0, 1], s: nodes[j].scale || [1, 1, 1] }));
  // the mesh: every primitive, vertices welded where position, colour and skinning agree
  // (the stag's antlers are a separate rigid mesh hung on the head bone: they join the skinned mesh, moved into its bind space and tied to that bone)
  const pal = [], palKey = new Map(), verts = [], vkey = new Map(), idx = [], used = new Set(), prims = [];
  nodes.forEach((n, ni) => {
    if (n.mesh === undefined) return;
    const rigid = n.skin === undefined, pj = rigid ? jidx.get(parentOf[ni]) : -1; if (rigid && pj === undefined) { console.log('  skipped loose mesh', n.name); return; }
    const M = rigid ? mmul(minv(Array.from(ibmAll.subarray(pj * 16, pj * 16 + 16))), compose(n.translation || [0, 0, 0], n.rotation || [0, 0, 0, 1], n.scale || [1, 1, 1])) : null;
    json.meshes[n.mesh].primitives.forEach(p => prims.push({ p, M, pj }));
  });
  prims.forEach(({ p, M, pj }) => {
    const A = p.attributes, pos = acc(A.POSITION), nvp = pos.length / 3, ji = M ? new Float64Array(nvp * 4).fill(pj) : acc(A.JOINTS_0, true), jw = M ? Float64Array.from({ length: nvp * 4 }, (_, k) => k % 4 ? 0 : 1) : acc(A.WEIGHTS_0), ind = p.indices !== undefined ? acc(p.indices, true) : Array.from({ length: json.accessors[A.POSITION].count }, (_, k) => k), c = json.materials[p.material].pbrMetallicRoughness.baseColorFactor || [1, 1, 1, 1];
    const rgb = c.slice(0, 3).map(v => Math.round(Math.pow(v, 1 / 2.2) * 255)), pk = rgb.join(',');        // palette in sRGB, 0..255
    if (!palKey.has(pk)) { palKey.set(pk, pal.length); pal.push(rgb); }
    const ci = palKey.get(pk);
    if (M) for (let v = 0; v < nvp; v++) { const q = mpt(M, [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]); pos[v * 3] = q[0]; pos[v * 3 + 1] = q[1]; pos[v * 3 + 2] = q[2]; }
    const map = new Array(pos.length / 3);
    for (let v = 0; v < map.length; v++) {
      let js = [0, 1, 2, 3].map(k => [ji[v * 4 + k], jw[v * 4 + k]]).filter(e => e[1] > 0.004).sort((a, b) => b[1] - a[1]);
      const tot = js.reduce((s, e) => s + e[1], 0); js.forEach(e => { e[1] = Math.round(e[1] / tot * 255); });
      js[0][1] += 255 - js.reduce((s, e) => s + e[1], 0); js = js.filter(e => e[1] > 0); js.forEach(e => used.add(e[0])); while (js.length < 4) js.push([0, 0]);
      const P = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], key = P.map(x => Math.round(x * 2000)).join(',') + '|' + ci + '|' + js.join(';');
      if (!vkey.has(key)) { vkey.set(key, verts.length); verts.push({ p: P, c: ci, j: js }); }
      map[v] = vkey.get(key);
    }
    for (let k = 0; k < ind.length; k += 3) { const a = map[ind[k]], b = map[ind[k + 1]], d = map[ind[k + 2]]; if (a !== b && b !== d && a !== d) idx.push(a, b, d); }
  });
  // keep the bones that move vertices and their ancestors; the rig's IK targets and poles go
  [...used].forEach(j => { let p = all[j].parent; while (p >= 0) { used.add(p); p = all[p].parent; } });
  const keep = all.map((b, i) => i).filter(i => used.has(i)), remap = new Map(keep.map((j, i) => [j, i]));
  const bones = keep.map(j => ({ name: all[j].name, parent: all[j].parent < 0 ? -1 : remap.get(all[j].parent), t: all[j].t, r: all[j].r, s: all[j].s, node: all[j].node, ibm: Array.from(ibmAll.subarray(j * 16, j * 16 + 16)) }));
  if (bones.some(b => b.s.some(v => Math.abs(v - 1) > 1e-3))) console.log('  note: a bone has rest scale', path.basename(file));
  verts.forEach(v => v.j.forEach(e => { e[0] = e[1] ? remap.get(e[0]) : 0; }));
  // clips, resampled; rotations for every bone, translations only for the bones whose translation ever moves
  const tracks = name => {
    const a = json.animations.find(a => a.name === name), tr = {}; let dur = 0;
    a.channels.forEach(ch => { const s = a.samplers[ch.sampler], tm = acc(s.input), val = acc(s.output); dur = Math.max(dur, tm[tm.length - 1]); (tr[ch.target.node] = tr[ch.target.node] || {})[ch.target.path] = { tm, val, n: NC[json.accessors[s.output].type] }; });
    return { tr, dur };
  };
  const at = (trk, t, rot) => {
    const { tm, val, n } = trk; let k = 0; while (k < tm.length - 2 && tm[k + 1] <= t) k++;
    const u = tm.length < 2 ? 0 : Math.max(0, Math.min(1, (t - tm[k]) / (tm[k + 1] - tm[k] || 1))), a = Array.from(val.subarray(k * n, k * n + n)), b = tm.length < 2 ? a : Array.from(val.subarray((k + 1) * n, (k + 1) * n + n));
    return rot ? slerp(a, b, u) : a.map((v, i) => v + (b[i] - v) * u);
  };
  const tmove = new Set(), clips = [];
  CLIPS.forEach(([name, fps, loop]) => {
    const { tr, dur } = tracks(name), f = Math.max(8, Math.min(72, Math.round(dur * fps))), frames = [];
    for (let i = 0; i < f; i++) {
      const t = dur * i / (loop ? f : f - 1);
      frames.push(bones.map((b, bi) => {
        const c = tr[b.node] || {}, q = c.rotation ? at(c.rotation, t, true) : b.r, p = c.translation ? at(c.translation, t) : b.t, s = c.scale ? at(c.scale, t) : b.s;
        if (s.some(v => Math.abs(v - 1) > 0.02)) pack.scaled = true;
        if (p.some((v, k) => Math.abs(v - b.t[k]) > 2e-3)) tmove.add(bi);
        return { q: qnorm(q), p };
      }));
    }
    clips.push({ n: name.toLowerCase(), d: +dur.toFixed(3), f, frames });
  });
  const tj = [...tmove].sort((a, b) => a - b);
  // size and ground level, from the mesh skinned at the first idle frame
  const world = [], f0 = clips[0].frames[0];
  bones.forEach((b, i) => { const m = compose(f0[i].p, f0[i].q, b.s); world[i] = b.parent < 0 ? m : mmul(world[b.parent], m); });
  const skinM = bones.map((b, i) => mmul(world[i], b.ibm)); let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  verts.forEach(v => { const o = [0, 0, 0]; v.j.forEach(e => { if (!e[1]) return; const q = mpt(skinM[e[0]], v.p); for (let k = 0; k < 3; k++) o[k] += q[k] * e[1] / 255; }); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], o[k]); hi[k] = Math.max(hi[k], o[k]); } });
  const head = bones.findIndex(b => b.name === 'Head'), fwd = world[head][14] > world[0][14] ? 1 : -1;
  // binary: positions int16, colour index u8, joints u8 x4, weights u8 x4, indices u16, bind matrices f32 (3x4), then each clip: quats int16, moved translations int16
  let lim = 0; verts.forEach(v => v.p.forEach(x => { lim = Math.max(lim, Math.abs(x)); })); lim = Math.ceil(lim * 10) / 10;
  const chunks = [], pad = () => { const n = chunks.reduce((s, c) => s + c.length, 0); if (n % 4) chunks.push(Buffer.alloc(4 - n % 4)); };
  { const b = Buffer.alloc(verts.length * 6); verts.forEach((v, i) => v.p.forEach((x, k) => b.writeInt16LE(Math.round(x / lim * 32767), i * 6 + k * 2))); chunks.push(b); }
  chunks.push(Buffer.from(verts.map(v => v.c)));
  chunks.push(Buffer.from(verts.flatMap(v => v.j.map(e => e[0])))); chunks.push(Buffer.from(verts.flatMap(v => v.j.map(e => e[1])))); pad();
  { const b = Buffer.alloc(idx.length * 2); idx.forEach((v, i) => b.writeUInt16LE(v, i * 2)); chunks.push(b); pad(); }
  { const b = Buffer.alloc(bones.length * 48); bones.forEach((bn, i) => { const m = bn.ibm; [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14].forEach((e, k) => b.writeFloatLE(m[e], i * 48 + k * 4)); }); chunks.push(b); }
  let tlim = 0; clips.forEach(c => c.frames.forEach(fr => tj.forEach(bi => fr[bi].p.forEach(v => { tlim = Math.max(tlim, Math.abs(v)); })))); tlim = Math.ceil(tlim * 10) / 10 || 1;
  clips.forEach(c => {
    const b = Buffer.alloc(c.f * bones.length * 8), tb = Buffer.alloc(c.f * tj.length * 6); let prev = null;
    c.frames.forEach((fr, fi) => {
      fr.forEach((e, bi) => { let q = e.q; if (prev && q[0] * prev[bi].q[0] + q[1] * prev[bi].q[1] + q[2] * prev[bi].q[2] + q[3] * prev[bi].q[3] < 0) q = e.q = q.map(v => -v); q.forEach((v, k) => b.writeInt16LE(Math.round(v * 32767), (fi * bones.length + bi) * 8 + k * 2)); });
      tj.forEach((bi, ti) => fr[bi].p.forEach((v, k) => tb.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v / tlim * 32767))), (fi * tj.length + ti) * 6 + k * 2))); prev = fr;
    });
    chunks.push(b); chunks.push(tb); pad();
  });
  pad();
  const bin = Buffer.concat(chunks), r5 = v => +v.toFixed(5);
  console.log(path.basename(file), 'verts', verts.length, 'tris', idx.length / 3, 'bones', bones.length, 'of', all.length, 'moved', tj.map(i => bones[i].name).join(','), 'clips', clips.map(c => c.n + ':' + c.f).join(' '), 'height', (hi[1] - lo[1]).toFixed(2), 'ground', lo[1].toFixed(2), 'len', (hi[2] - lo[2]).toFixed(2), 'fwd', fwd, 'bytes', bin.length, pack.scaled ? 'SCALED' : '');
  return { lim, tlim, v: verts.length, i: idx.length, pal, tj, fwd, ht: r5(hi[1] - lo[1]), y0: r5(lo[1]), bones: bones.map(b => [b.name, b.parent, b.t.map(r5), b.r.map(r5)]), clips: clips.map(c => ({ n: c.n, d: c.d, f: c.f })), bin: bin.toString('base64') };
}

const [src, out] = process.argv.slice(2), D = {};
[['deer', 'Deer'], ['stag', 'Stag'], ['fox', 'Fox'], ['wolf', 'Wolf']].forEach(([k, f]) => { D[k] = pack(path.join(src, f + '.gltf')); });
fs.writeFileSync(out, '// Animal models for the wildlife: Quaternius Ultimate Animated Animals (CC0 1.0), packed by the build script in tools/wildlife.\n// Generated file: do not edit by hand.\nwindow.GOLF_ANIMALS = ' + JSON.stringify(D) + ';\n');
console.log('wrote', out, fs.statSync(out).size, 'bytes');

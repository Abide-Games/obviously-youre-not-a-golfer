// Minimal glTF reader for the character build: meshes, skin and rest pose, straight from the .gltf + .bin.
import fs from 'fs';
import path from 'path';

const CT = { 5120: [Int8Array, 'getInt8', 127], 5121: [Uint8Array, 'getUint8', 255], 5122: [Int16Array, 'getInt16', 32767], 5123: [Uint16Array, 'getUint16', 65535], 5125: [Uint32Array, 'getUint32', 1], 5126: [Float32Array, 'getFloat32', 1] };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function loadGltf(file) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bin = fs.readFileSync(path.join(path.dirname(file), decodeURIComponent(json.buffers[0].uri)));
  const g = { json, bin, file };
  g.acc = function (i, raw) {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], n = NC[a.type], [C, get, norm] = CT[a.componentType];
    const stride = bv.byteStride || n * C.BYTES_PER_ELEMENT, base = bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const dv = new DataView(bin.buffer, base), out = raw ? new C(a.count * n) : new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
      let v = dv[get](i * stride + k * C.BYTES_PER_ELEMENT, true);
      if (!raw && a.normalized) v = Math.max(-1, v / norm);
      out[i * n + k] = v;
    }
    return out;
  };
  return g;
}

// The skeleton: joints in skin order with names, parents, rest local TRS and inverse bind matrices.
export function skeleton(g) {
  const sk = g.json.skins[0], nodes = g.json.nodes, parent = {};
  nodes.forEach((n, i) => (n.children || []).forEach(c => { parent[c] = i; }));
  const ibm = g.acc(sk.inverseBindMatrices);
  const idx = new Map(sk.joints.map((j, i) => [j, i]));
  return sk.joints.map((j, i) => {
    const n = nodes[j], p = parent[j];
    return { name: n.name, parent: idx.has(p) ? idx.get(p) : -1, t: n.translation || [0, 0, 0], r: n.rotation || [0, 0, 0, 1], s: n.scale || [1, 1, 1], ibm: Array.from(ibm.subarray(i * 16, i * 16 + 16)) };
  });
}

// One mesh primitive as plain arrays. joints are indices into the skin's joint list.
export function mesh(g, mi) {
  const p = g.json.meshes[mi].primitives[0], A = p.attributes;
  const m = { name: g.json.meshes[mi].name, mat: g.json.materials[p.material].name, pos: g.acc(A.POSITION), nrm: g.acc(A.NORMAL), uv: A.TEXCOORD_0 !== undefined ? g.acc(A.TEXCOORD_0) : null,
    ji: g.acc(A.JOINTS_0, true), jw: g.acc(A.WEIGHTS_0), idx: g.acc(p.indices, true) };
  m.nv = m.pos.length / 3;
  return m;
}

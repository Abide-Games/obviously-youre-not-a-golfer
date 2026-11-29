// BVH reader with forward kinematics: world rotation (quaternion) and position of every joint on every frame.
import fs from 'fs';

export const Q = {
  mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
  inv: a => [-a[0], -a[1], -a[2], a[3]],
  axis: (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; },
  rot: (q, v) => { const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2]; return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; },
  norm: q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; },
  // shortest rotation taking unit vector a to unit vector b
  fromTo: (a, b) => { const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; if (d < -0.999999) { const ax = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], c = [a[1] * ax[2] - a[2] * ax[1], a[2] * ax[0] - a[0] * ax[2], a[0] * ax[1] - a[1] * ax[0]], l = Math.hypot(c[0], c[1], c[2]); return [c[0] / l, c[1] / l, c[2] / l, 0]; } const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; return Q.norm([c[0], c[1], c[2], 1 + d]); },
  slerp: (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; } if (d > 0.9995) return Q.norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]); const th = Math.acos(d), s = Math.sin(th), ka = Math.sin((1 - t) * th) / s, kb = Math.sin(t * th) / s; return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb, a[3] * ka + b[3] * kb]; }
};

export function loadBvh(file) {
  const tk = fs.readFileSync(file, 'utf8').split(/\s+/).filter(Boolean); let i = 0;
  const joints = [], stack = [];
  while (tk[i] !== 'MOTION') {
    const t = tk[i++];
    if (t === 'ROOT' || t === 'JOINT') { joints.push({ name: tk[i++], parent: stack.length ? stack[stack.length - 1] : -1, off: [0, 0, 0], ch: [] }); stack.push(joints.length - 1); }
    else if (t === 'End') { i++; joints.push({ name: joints[stack[stack.length - 1]].name + '_end', parent: stack[stack.length - 1], off: [0, 0, 0], ch: [], end: true }); stack.push(joints.length - 1); }
    else if (t === 'OFFSET') { joints[stack[stack.length - 1]].off = [+tk[i], +tk[i + 1], +tk[i + 2]]; i += 3; }
    else if (t === 'CHANNELS') { const n = +tk[i++]; joints[stack[stack.length - 1]].ch = tk.slice(i, i + n); i += n; }
    else if (t === '}') stack.pop();
  }
  i++; const nf = +tk[i + 1]; i += 2; const dt = +tk[i + 2]; i += 3;
  const nch = joints.reduce((s, j) => s + j.ch.length, 0), data = new Float64Array(nf * nch);
  for (let k = 0; k < nf * nch; k++) data[k] = +tk[i + k];
  const AX = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }, D = Math.PI / 180;
  // frame f -> { rot: world quats, pos: world positions }
  const frame = f => {
    const rot = [], pos = []; let c = f * nch;
    joints.forEach((j, k) => {
      let q = [0, 0, 0, 1], p = j.off.slice();
      j.ch.forEach(ch => { const v = data[c++]; if (ch.endsWith('position')) p[ch[0] === 'X' ? 0 : ch[0] === 'Y' ? 1 : 2] = v + (j.parent < 0 ? 0 : j.off[ch[0] === 'X' ? 0 : ch[0] === 'Y' ? 1 : 2]); else q = Q.mul(q, Q.axis(AX[ch[0]], v * D)); });
      if (j.parent < 0) { rot[k] = q; pos[k] = p; } else { rot[k] = Q.mul(rot[j.parent], q); const o = Q.rot(rot[j.parent], j.off); pos[k] = [pos[j.parent][0] + o[0], pos[j.parent][1] + o[1], pos[j.parent][2] + o[2]]; }
    });
    return { rot, pos };
  };
  return { joints, nf, dt, frame, ix: n => joints.findIndex(j => j.name === n) };
}

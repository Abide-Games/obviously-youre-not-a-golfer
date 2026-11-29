// The golfers' and spectators' models. 27 Nov: full replacement of the old built-from-spheres figures with rigged characters
// (Quaternius Universal Base Characters, CC0), dressed for golf by the build script and packed into models.js.
// This file unpacks them and (further down) poses them: stance, swing, putt and reactions on the characters' own skeleton.
(function () {
  'use strict';
  const T = THREE;
  const cache = {};

  function bytes(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  // Unpack one character: bone list and a geometry for each part (shared by every figure made from it).
  function unpack(key) {
    if (cache[key]) return cache[key];
    const D = window.GOLF_MODELS[key], u = bytes(D.bin), dv = new DataView(u.buffer), parts = {};
    let o = 0;
    const take = function (n, size, get) { const out = new Array(n); for (let i = 0; i < n; i++) out[i] = dv[get](o + i * size, true); o += n * size; if (o % 2) o++; return out; };
    D.parts.forEach(function (p) {
      const g = new T.BufferGeometry(), nv = p.v;
      const pos = new Float32Array(take(nv * 3, 2, 'getInt16')); for (let i = 0; i < pos.length; i++) pos[i] *= D.lim / 32767;
      const nrm = new Float32Array(take(nv * 3, 1, 'getInt8')); for (let i = 0; i < nrm.length; i++) nrm[i] /= 127;
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nrm, 3));
      if (p.uv) { const uv = new Float32Array(take(nv * 2, 2, 'getUint16')); for (let i = 0; i < uv.length; i++) uv[i] /= 65535; g.setAttribute('uv', new T.BufferAttribute(uv, 2)); }
      if (p.c) { const c = new Float32Array(take(nv * 3, 1, 'getUint8')); for (let i = 0; i < c.length; i++) c[i] /= 255; g.setAttribute('color', new T.BufferAttribute(c, 3)); }
      g.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(take(nv * 4, 1, 'getUint8')), 4));
      const w = new Float32Array(take(nv * 4, 1, 'getUint8')); for (let i = 0; i < w.length; i++) w[i] /= 255;
      g.setAttribute('skinWeight', new T.BufferAttribute(w, 4));
      g.setIndex(new T.BufferAttribute(new Uint16Array(take(p.i, 2, 'getUint16')), 1));
      parts[p.n] = { geo: g, mat: p.m, col: !!p.c, uv: !!p.uv };
    });
    const tex = new T.TextureLoader().load(D.tex); tex.flipY = false; tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    return (cache[key] = { bones: D.bones, parts: parts, tex: tex });
  }
  let eyeTex = null;

  // A figure: its own skeleton and materials, sharing the geometry. show: which optional parts to draw (hair style, cap, beard).
  function figure(key, show) {
    const U = unpack(key), g = new T.Group(), bones = [], byName = {};
    U.bones.forEach(function (b) { const bn = new T.Bone(); bn.name = b[0]; bn.position.fromArray(b[2]); bn.quaternion.fromArray(b[3]); bones.push(bn); byName[b[0]] = bn; });
    U.bones.forEach(function (b, i) { if (b[1] >= 0) bones[b[1]].add(bones[i]); else g.add(bones[i]); });
    g.updateMatrixWorld(true);
    const skel = new T.Skeleton(bones), rest = bones.map(function (b) { return { p: b.position.clone(), q: b.quaternion.clone(), wq: b.getWorldQuaternion(new T.Quaternion()), wp: b.getWorldPosition(new T.Vector3()) }; });
    if (!eyeTex) { eyeTex = new T.TextureLoader().load(window.GOLF_MODELS.eye); eyeTex.flipY = false; eyeTex.colorSpace = T.SRGBColorSpace; }
    const M = function (c, r, extra) { return new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: 0 }, extra || {})); };
    const mats = { skin: M(0xffffff, 0.66, { map: U.tex }), shirt: M(0x1f3d6b, 0.9, { side: T.DoubleSide }), lower: M(0x3a3f4a, 0.9, { vertexColors: true, side: T.DoubleSide }), sock: M(0xf4f1e8, 0.9),
      glove: M(0xf4f1e8, 0.75), cap: M(0xf4f1e8, 0.85, { side: T.DoubleSide }), shoes: M(0xf4f1e8, 0.55, { vertexColors: true, side: T.DoubleSide }), hair: M(0x3b2a1c, 0.8, { side: T.DoubleSide }), eyes: M(0xffffff, 0.3, { map: eyeTex }) };
    // a padded look for the space suit: these materials can be swollen along the surface normal (puff.value, metres)
    const puff = { value: 0 };
    ['skin', 'shirt', 'lower', 'sock', 'glove'].forEach(function (n) { const mt = mats[n];
      mt.onBeforeCompile = function (sh) { sh.uniforms.uPuff = puff; sh.vertexShader = 'uniform float uPuff;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(objectNormal) * uPuff;'); };
      mt.customProgramCacheKey = function () { return 'puff'; }; });
    const meshes = {};
    Object.keys(U.parts).forEach(function (n) {
      const p = U.parts[n], m = new T.SkinnedMesh(p.geo, mats[p.mat]); m.name = n; m.frustumCulled = false; m.castShadow = true; m.bind(skel, new T.Matrix4()); g.add(m); meshes[n] = m;
    });
    const restBy = {}; bones.forEach(function (b, i) { restBy[b.name] = rest[i]; });
    const F = { key: key, group: g, bones: byName, list: bones, rest: rest, restBy: restBy, skel: skel, mats: mats, meshes: meshes, puff: puff, tex: U.tex, anim: window.GOLF_MODELS[key].anim || [] };
    dress(F, show || {});
    return F;
  }
  // Which optional parts show: { hair: style name, cap: true/false, beard: true/false }
  function dress(F, show) {
    Object.keys(F.meshes).forEach(function (n) {
      const m = F.meshes[n];
      if (n.indexOf('hair_') === 0) m.visible = !show.cap && n === 'hair_' + show.hair;
      else if (n.indexOf('hairc_') === 0) m.visible = !!show.cap && n === 'hairc_' + show.hair;
      else if (n === 'cap') m.visible = !!show.cap;
      else if (n === 'scalp') m.visible = !show.cap;
      else if (n === 'beard') m.visible = !!show.beard;
    });
  }

  // ---------- Motion ----------
  // Clips are motion capture (CMU Graphics Lab database, subject 64) retargeted to this skeleton by the build script: a rotation for each
  // animated bone on each frame, the pelvis position, and where the club is (grip point, shaft direction, a side axis for the face).
  const clipCache = {};
  function clip(key, name) {
    const id = key + ':' + name; if (clipCache[id]) return clipCache[id];
    const D = window.GOLF_MODELS[key], c = D.clips[name], qb = bytes(c.q), vb = bytes(c.v);
    const C = (clipCache[id] = { n: c.n, fps: c.fps, A: c.A, top: c.top, imp: c.imp, fin: c.fin, ball: c.ball, len: c.len, lb: c.lb, ld: c.ld, q: new Int16Array(qb.buffer, 0, qb.length / 2), v: new Float32Array(vb.buffer, 0, vb.length / 4), bones: D.anim });
    const a0 = sample(C, c.lb[0]); C.G0 = a0.G.clone(); C.u0 = a0.u.clone();                 // the grip and shaft at address
    return C;
  }
  const qa = new T.Quaternion(), qb = new T.Quaternion();
  // Sample a clip at frame t (fractional) into `out`: { q: Float32Array(nb * 4), pel, G, u, side }
  function sample(c, t, out) {
    t = Math.max(0, Math.min(c.n - 1, t)); const i0 = Math.min(c.n - 2, Math.floor(t)), k = t - i0, nb = c.bones.length;
    if (!out) out = { q: new Float32Array(nb * 4), pel: new T.Vector3(), G: new T.Vector3(), u: new T.Vector3(), side: new T.Vector3() };
    for (let j = 0; j < nb; j++) { const o = (i0 * nb + j) * 4, o2 = o + nb * 4;
      qa.set(c.q[o], c.q[o + 1], c.q[o + 2], c.q[o + 3]).normalize(); qb.set(c.q[o2], c.q[o2 + 1], c.q[o2 + 2], c.q[o2 + 3]).normalize(); qa.slerp(qb, k);
      out.q[j * 4] = qa.x; out.q[j * 4 + 1] = qa.y; out.q[j * 4 + 2] = qa.z; out.q[j * 4 + 3] = qa.w; }
    const v = c.v, a = i0 * 12, b2 = a + 12, L = function (vec, o) { vec.set(v[a + o] + (v[b2 + o] - v[a + o]) * k, v[a + o + 1] + (v[b2 + o + 1] - v[a + o + 1]) * k, v[a + o + 2] + (v[b2 + o + 2] - v[a + o + 2]) * k); };
    L(out.pel, 0); L(out.G, 3); L(out.u, 6); L(out.side, 9); out.u.normalize(); out.side.normalize();
    return out;
  }
  // Blend sample b into a by k (0 keeps a)
  function mix(a, b, k) {
    if (k <= 0) return a;
    for (let j = 0; j < a.q.length; j += 4) { qa.set(a.q[j], a.q[j + 1], a.q[j + 2], a.q[j + 3]); qb.set(b.q[j], b.q[j + 1], b.q[j + 2], b.q[j + 3]); qa.slerp(qb, k); a.q[j] = qa.x; a.q[j + 1] = qa.y; a.q[j + 2] = qa.z; a.q[j + 3] = qa.w; }
    a.pel.lerp(b.pel, k); a.G.lerp(b.G, k); a.u.lerp(b.u, k).normalize(); a.side.lerp(b.side, k).normalize();
    return a;
  }
  // Put a sample onto a figure's bones
  function apply(F, c, smp) {
    for (let j = 0; j < c.bones.length; j++) F.bones[c.bones[j]].quaternion.set(smp.q[j * 4], smp.q[j * 4 + 1], smp.q[j * 4 + 2], smp.q[j * 4 + 3]);
    F.bones.pelvis.position.copy(smp.pel);
  }
  // Fingers: curl 0 (open) to 1 (closed round a grip). Each finger joint bends about its own X axis, towards the palm.
  function fingers(F, curlL, curlR) {
    ['l', 'r'].forEach(function (sd) { const curl = sd === 'l' || curlR === undefined ? curlL : curlR;
      ['index', 'middle', 'ring', 'pinky'].forEach(function (fn, k) {
        [0.95, 1.3, 0.85].forEach(function (a, j) { const b = F.bones[fn + '_0' + (j + 1) + '_' + sd], r = F.rest[F.list.indexOf(b)]; qa.setFromAxisAngle(vx.set(1, 0, 0), a * curl * (1 + k * 0.04)); b.quaternion.copy(r.q).multiply(qa); });
      });
      [0.25, 0.3, 0.35].forEach(function (a, j) { const b = F.bones['thumb_0' + (j + 1) + '_' + sd], r = F.rest[F.list.indexOf(b)]; qa.setFromAxisAngle(vx.set(1, 0, 0), a * curl); b.quaternion.copy(r.q).multiply(qa); });
    });
  }
  // The clubs (27 Nov: each club should look like the real thing and change with the club chosen). Head type, how far the shaft leans from
  // upright at address (longer clubs lean more and reach further) and loft, in degrees.
  const CLUB = { DR: ['driver', 38, 10], '3W': ['wood', 36, 15], '5W': ['wood', 34.5, 18], '4I': ['iron', 30, 22], '5I': ['iron', 28.5, 25], '6I': ['iron', 27, 28], '7I': ['iron', 25.5, 32], '8I': ['iron', 24, 36], '9I': ['iron', 22.5, 41],
    PW: ['wedge', 21.5, 46], SW: ['wedge', 21, 55], LW: ['wedge', 21, 60] };
  function clubSpec(id) { const c = CLUB[id] || CLUB['7I']; return { head: c[0], ang: c[1] * Math.PI / 180, loft: c[2] * Math.PI / 180 }; }
  // Built along -Y from the butt end. At the head: +Z is the way the face looks (the target at address), -X is the toe (away from the golfer).
  function makeClub() {
    const g = new T.Group(), dark = new T.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6 }), steel = new T.MeshStandardMaterial({ color: 0xd0d5db, roughness: 0.25, metalness: 0.85 });
    const graphite = new T.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.35, metalness: 0.3 }), crown = new T.MeshStandardMaterial({ color: 0x15171a, roughness: 0.25, metalness: 0.2 }), face = new T.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.35, metalness: 0.8 });
    const grip = new T.Mesh(new T.CylinderGeometry(0.013, 0.011, 0.27, 10).translate(0, -0.135, 0), dark);
    const shaft = new T.Mesh(new T.CylinderGeometry(0.006, 0.0045, 1, 8).translate(0, -0.5, 0), steel); shaft.position.y = -0.27;
    const heads = {}, tip = new T.Group();                      // tip: at the end of the shaft, turned so the sole sits flat (the lie)
    const blade = function (k, thick) {                          // an iron or wedge head: toe higher than heel, the face leaning back with the loft
      const sh = new T.Shape(); [[0.006, -0.03], [-0.07 * k, -0.029], [-0.083 * k, -0.004], [-0.08 * k, 0.026 * k], [-0.066 * k, 0.03 * k], [-0.012, 0.008], [0.006, 0.006]].forEach(function (p, i) { if (i) sh.lineTo(p[0], p[1]); else sh.moveTo(p[0], p[1]); });
      const geo = new T.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick), h = new T.Group(), m = new T.Mesh(geo, steel), piv = new T.Group();
      piv.position.set(0, -0.03, 0); m.position.set(0, 0.03, 0); piv.add(m); h.add(piv); h.userData.loft = piv;       // the loft turns about the leading edge
      const neck = new T.Mesh(new T.CylinderGeometry(0.0065, 0.0075, 0.05, 8), steel); neck.position.set(0, 0.03, -0.005); h.add(neck);
      return h;
    };
    const wood = function (k) {                                  // a driver or fairway wood: a rounded head behind a flat face, dark crown
      const h = new T.Group(), body = new T.Mesh(new T.SphereGeometry(1, 20, 14), crown); body.scale.set(0.058 * k, 0.031 * k, 0.05 * k); body.position.set(-0.046 * k, -0.006, -0.036 * k); h.add(body);
      const fc = new T.Mesh(new T.CylinderGeometry(1, 1, 0.012, 20).rotateX(Math.PI / 2), face); fc.scale.set(0.05 * k, 0.027 * k, 1); fc.position.set(-0.046 * k, -0.006, 0.002 * k); h.add(fc);
      const so = new T.Mesh(new T.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), face); so.scale.copy(body.scale).multiplyScalar(1.01); so.position.copy(body.position); h.add(so);     // sole plate
      const neck = new T.Mesh(new T.CylinderGeometry(0.0065, 0.009, 0.055, 8), crown); neck.position.set(0, 0.02, -0.006); h.add(neck);
      return h;
    };
    heads.iron = blade(1, 0.011); heads.wedge = blade(1.1, 0.014); heads.driver = wood(1); heads.wood = wood(0.8);
    { const h = new T.Group(), pb = new T.Mesh(new T.BoxGeometry(0.108, 0.024, 0.024), steel); pb.position.set(-0.03, -0.012, -0.01); h.add(pb);
      const fl = new T.Mesh(new T.BoxGeometry(0.108, 0.008, 0.02), steel); fl.position.set(-0.03, -0.02, -0.03); h.add(fl); heads.putter = h; }
    Object.keys(heads).forEach(function (n) { heads[n].visible = n === 'iron'; tip.add(heads[n]); });
    g.add(grip, shaft, tip); g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    g.userData = { shaft: shaft, tip: tip, heads: heads, steel: steel, graphite: graphite, kind: 'iron' };
    return g;
  }
  // Which head shows, with its lie and loft. spec from clubSpec(), or { head: 'putter', ang }
  function clubKind(club, spec) {
    const u = club.userData; Object.keys(u.heads).forEach(function (n) { u.heads[n].visible = n === spec.head; });
    u.tip.rotation.z = spec.ang; const h = u.heads[spec.head]; if (h.userData.loft) h.userData.loft.rotation.x = -(spec.loft || 0);
    u.shaft.material = spec.head === 'driver' || spec.head === 'wood' ? u.graphite : u.steel;
  }
  const mb = new T.Matrix4(), vx = new T.Vector3(), vy = new T.Vector3(), vz = new T.Vector3();
  // Place a club in the figure's space: butt a little above the grip point G, shaft along u, face turned by the side axis; length to the head
  function setClub(club, G, u, side, length) {
    vy.copy(u).negate(); vz.crossVectors(side, vy).normalize(); vx.crossVectors(vy, vz).normalize();
    mb.makeBasis(vx, vy, vz); club.quaternion.setFromRotationMatrix(mb); club.position.copy(G).addScaledVector(u, -0.1);
    const L = length + 0.1; club.userData.shaft.scale.y = Math.max(0.1, L - 0.27); club.userData.tip.position.y = -L;
  }

  // Where in a lookup table (33 entries) a fraction 0..1 falls
  function lut(tb, u) { const x = Math.max(0, Math.min(1, u)) * (tb.length - 1), i = Math.min(tb.length - 2, Math.floor(x)); return tb[i] + (tb[i + 1] - tb[i]) * (x - i); }

  // ---------- Posing by hand (reactions after a shot, spectators) ----------
  const qc = new T.Quaternion(), qd = new T.Quaternion(), va = new T.Vector3(), vb2 = new T.Vector3();
  // rotation and position of a bone in the figure's own space, from the bones' current local rotations
  function worldQ(b, out) { out.copy(b.quaternion); let p = b.parent; while (p && p.isBone) { out.premultiply(p.quaternion); p = p.parent; } return out; }
  function worldP(b, out) { out.set(0, 0, 0); let o = b; while (o && o.isBone) { out.applyQuaternion(o.quaternion).add(o.position); o = o.parent; } return out; }
  // turn a bone so that, in the figure's space, it is its rest pose rotated by dq (parents must be set first)
  function setWorld(F, name, dq) { const b = F.bones[name]; qc.copy(dq).multiply(F.restBy[name].wq); if (b.parent && b.parent.isBone) { worldQ(b.parent, qd); qc.premultiply(qd.invert()); } b.quaternion.copy(qc); }
  // point a bone along dir (figure space): the shortest turn from where it points at rest
  function aim(F, name, child, dir) { va.copy(F.restBy[child].wp).sub(F.restBy[name].wp).normalize(); vb2.copy(dir).normalize(); qa.setFromUnitVectors(va, vb2); setWorld(F, name, qa); }
  // fix an object to a bone at a place given in the model's rest space (offset from the bone's own position), keeping the model's axes
  function attach(F, name, obj, off) { const r = F.restBy[name]; qa.copy(r.wq).invert(); obj.quaternion.copy(qa); obj.position.copy(off).applyQuaternion(qa); F.bones[name].add(obj); }
  // a hand holding a shaft: palm normal t and shaft direction u (figure space) give the hand's rotation; returns where the shaft passes (G)
  const hx = new T.Vector3(), hy = new T.Vector3(), hz = new T.Vector3(), hn = new T.Vector3(), hm = new T.Matrix4(), BETA = 62 * Math.PI / 180;
  function holdClub(F, sd, u, t, G) {
    const hand = F.bones['hand_' + sd];
    hn.crossVectors(u, t).normalize(); hx.copy(t).addScaledVector(u, -t.dot(u)).normalize(); hy.copy(hn).multiplyScalar(Math.sin(BETA)).addScaledVector(u, Math.cos(BETA)).normalize(); hz.crossVectors(hx, hy);
    hm.makeBasis(hx, hy, hz); qc.setFromRotationMatrix(hm); worldQ(hand.parent, qd); hand.quaternion.copy(qd.invert()).multiply(qc);
    worldP(hand, G).addScaledVector(hy, 0.075).addScaledVector(hx, sd === 'l' ? 0.022 : -0.022); return G;
  }
  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1), d1 = new T.Vector3(), d2 = new T.Vector3(), gq = new T.Quaternion(), pelFrom = new T.Vector3(), mG = new T.Vector3(), mU = new T.Vector3(), mT = new T.Vector3();
  // Standing at ease, arms down (used as the base for reactions and for spectators)
  function standPose(F, lean) {
    const B = F.bones, R = F.restBy;
    F.list.forEach(function (b, i) { b.quaternion.copy(F.rest[i].q); }); B.pelvis.position.copy(R.pelvis.p);
    if (lean) ['spine_01', 'spine_02', 'spine_03'].forEach(function (n, i) { gq.setFromAxisAngle(X, lean * (i + 1) / 3); setWorld(F, n, gq); });
    aim(F, 'upperarm_l', 'lowerarm_l', d1.set(0.2, -1, 0.02)); aim(F, 'lowerarm_l', 'hand_l', d1.set(0.1, -1, 0.22));
    aim(F, 'upperarm_r', 'lowerarm_r', d1.set(-0.2, -1, 0.02)); aim(F, 'lowerarm_r', 'hand_r', d1.set(-0.1, -1, 0.22));
  }
  // Reaction after a shot: 'pump' (fist pump), 'despair' (slump, head shaking) or a club twirl. Called with the bones holding the pose to
  // blend from (the end of the swing), and that pose's club (G, u); t is seconds since the reaction began.
  function mood(F, club, type, t, G0, u0, len) {
    const B = F.bones, R = F.restBy, from = F._from || (F._from = F.anim.map(function () { return new T.Quaternion(); }));
    F.anim.forEach(function (n, i) { from[i].copy(B[n].quaternion); }); pelFrom.copy(B.pelvis.position);
    const slump = type === 'despair' ? 0.36 * Math.min(1, t * 3) : 0;
    standPose(F, slump);
    if (type === 'despair') { gq.setFromAxisAngle(X, slump + 0.45); qa.setFromAxisAngle(Y, Math.sin(t * 6) * 0.35 * Math.max(0, 1 - t / 2.5)); gq.premultiply(qa); setWorld(F, 'neck_01', gq); setWorld(F, 'Head', gq); }
    else if (type === 'pump') {
      const sh = t < 1.8 ? Math.sin(t * 13) * 0.3 : 0;
      aim(F, 'upperarm_r', 'lowerarm_r', d1.set(-0.45, 0.1 + sh * 0.5, 0.9)); aim(F, 'lowerarm_r', 'hand_r', d1.set(0.15, 1, 0.25 - sh));
      gq.setFromAxisAngle(X, -0.22); setWorld(F, 'neck_01', gq); setWorld(F, 'Head', gq);
    }
    // the club in the lead hand
    mT.set(-1, 0, 0);
    if (type === 'pump' || type === 'despair') { const a = type === 'despair' ? 1.25 : 1.0; mU.set(0, -Math.cos(a), Math.sin(a)); }
    else {                                       // twirl: forearm forward, the club spinning in the hand
      aim(F, 'upperarm_l', 'lowerarm_l', d1.set(0.18, -1, 0.1)); aim(F, 'lowerarm_l', 'hand_l', d1.set(0.05, -0.35, 0.94));
      const ph = t < 1.3 ? t * 15 : 0; mU.set(Math.sin(ph) * 0.92, -Math.cos(ph) * 0.92, 0.39).normalize(); mT.set(-Math.cos(ph), -Math.sin(ph), 0);
    }
    holdClub(F, 'l', mU, mT, mG);
    const k = Math.min(1, t * 3.3), e = k * k * (3 - 2 * k);
    if (e < 1) { F.anim.forEach(function (n, i) { qa.copy(B[n].quaternion); B[n].quaternion.copy(from[i]).slerp(qa, e); }); B.pelvis.position.lerpVectors(pelFrom, R.pelvis.p, e); mG.lerpVectors(G0, mG, e); mU.lerpVectors(u0, mU, e).normalize(); }
    fingers(F, 1, type === 'pump' ? 1 : 0.45);
    d2.crossVectors(mU, mT).normalize(); setClub(club, mG, mU, d2, len);
  }

  // ---------- Spectators ----------
  // Low-detail copies of the same characters, posed once and baked into plain geometry so hundreds can be drawn as instances.
  // Every vertex carries what it is (aReg: 0 skin, 1 shirt, 2 trousers, 3 shoes, 4 hair, 5 cap, 6 socks); each instance brings its own colours.
  const crowdCache = {}, bakeFig = {};
  function crowdParts(key) {
    if (crowdCache[key]) return crowdCache[key];
    const D = window.GOLF_MODELS[key].crowd, u = bytes(D.bin), dv = new DataView(u.buffer), parts = {}; let o = 0;
    const take = function (n, size, get) { const out = new Array(n); for (let i = 0; i < n; i++) out[i] = dv[get](o + i * size, true); o += n * size; if (o % 2) o++; return out; };
    D.parts.forEach(function (p) { const nv = p.v, pos = take(nv * 3, 2, 'getInt16').map(function (v) { return v * D.lim / 32767; }), nrm = take(nv * 3, 1, 'getInt8').map(function (v) { return v / 127; });
      const ji = take(nv * 4, 1, 'getUint8'), jw = take(nv * 4, 1, 'getUint8').map(function (v) { return v / 255; }), idx = take(p.i, 2, 'getUint16'); parts[p.n] = { pos: pos, nrm: nrm, ji: ji, jw: jw, idx: idx, reg: p.r }; });
    return (crowdCache[key] = parts);
  }
  // names: the parts to join (skin, shirt, lower, shoes, a hair style or cap...); pose(F): sets the bones; lift: moved down by this after posing (a seat)
  function crowdGeo(key, names, pose, lift) {
    const P = crowdParts(key), F = bakeFig[key] || (bakeFig[key] = figure(key));
    F.list.forEach(function (b, i) { b.quaternion.copy(F.rest[i].q); }); F.bones.pelvis.position.copy(F.restBy.pelvis.p);
    if (pose) pose(F);
    F.group.updateMatrixWorld(true);
    const mats = F.list.map(function (b, i) { return new T.Matrix4().multiplyMatrices(b.matrixWorld, F.skel.boneInverses[i]).elements; });
    let nv = 0, ni = 0; names.forEach(function (n) { if (P[n]) { nv += P[n].pos.length / 3; ni += P[n].idx.length; } });
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), reg = new Float32Array(nv), idx = new Uint16Array(ni); let vo = 0, io = 0;
    names.forEach(function (n) { const p = P[n]; if (!p) return; const cnt = p.pos.length / 3;
      for (let i = 0; i < cnt; i++) { const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2], a = p.nrm[i * 3], b = p.nrm[i * 3 + 1], c = p.nrm[i * 3 + 2]; let X2 = 0, Y2 = 0, Z2 = 0, A = 0, B2 = 0, C = 0;
        for (let k = 0; k < 4; k++) { const w = p.jw[i * 4 + k]; if (!w) continue; const e = mats[p.ji[i * 4 + k]];
          X2 += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); Y2 += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); Z2 += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
          A += w * (e[0] * a + e[4] * b + e[8] * c); B2 += w * (e[1] * a + e[5] * b + e[9] * c); C += w * (e[2] * a + e[6] * b + e[10] * c); }
        const l = Math.hypot(A, B2, C) || 1, q = (vo + i) * 3; pos[q] = X2; pos[q + 1] = Y2 - (lift || 0); pos[q + 2] = Z2; nrm[q] = A / l; nrm[q + 1] = B2 / l; nrm[q + 2] = C / l; reg[vo + i] = p.reg; }
      for (let i = 0; i < p.idx.length; i++) idx[io + i] = p.idx[i] + vo; vo += cnt; io += p.idx.length; });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nrm, 3)); g.setAttribute('aReg', new T.BufferAttribute(reg, 1)); g.setIndex(new T.BufferAttribute(idx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
  // The spectators' material: colour by region from five per-instance colours (iSkin, iShirt, iLower, iHair, iCap); shoes and socks are light.
  function crowdMaterial() {
    const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, side: T.DoubleSide });
    m.defines = { CROWD_FIG: 1 };
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = 'attribute float aReg; attribute vec3 iSkin; attribute vec3 iShirt; attribute vec3 iLower; attribute vec3 iHair; attribute vec3 iCap; varying vec3 vReg;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvReg = aReg < 0.5 ? iSkin : aReg < 1.5 ? iShirt : aReg < 2.5 ? iLower : aReg < 3.5 ? vec3(0.9, 0.89, 0.86) : aReg < 4.5 ? iHair : aReg < 5.5 ? iCap : vec3(0.93, 0.92, 0.88);');
      sh.fragmentShader = 'varying vec3 vReg;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vReg;');
    };
    return m;
  }

  // Spectator poses and the mixes of hair, caps and poses that make up a crowd
  const cv = function (x, y, z) { return new T.Vector3(x, y, z); }, ID = new T.Quaternion();
  const POSES = {
    side: function (F) { standPose(F, 0); },
    crossed: function (F) { standPose(F, 0); aim(F, 'upperarm_l', 'lowerarm_l', cv(0.32, -1, 0.3)); aim(F, 'lowerarm_l', 'hand_l', cv(-1, 0.16, 0.5)); aim(F, 'upperarm_r', 'lowerarm_r', cv(-0.32, -1, 0.3)); aim(F, 'lowerarm_r', 'hand_r', cv(1, 0.04, 0.6)); },
    hips: function (F) { standPose(F, 0); aim(F, 'upperarm_l', 'lowerarm_l', cv(0.72, -1, -0.28)); aim(F, 'lowerarm_l', 'hand_l', cv(-0.85, -0.5, 0.42)); aim(F, 'upperarm_r', 'lowerarm_r', cv(-0.72, -1, -0.28)); aim(F, 'lowerarm_r', 'hand_r', cv(0.85, -0.5, 0.42)); },
    sit: function (F) { standPose(F, 0.1);
      ['l', 'r'].forEach(function (sd) { const k = sd === 'l' ? 1 : -1; aim(F, 'thigh_' + sd, 'calf_' + sd, cv(0.14 * k, -0.1, 1)); aim(F, 'calf_' + sd, 'foot_' + sd, cv(0.02 * k, -1, 0.1)); setWorld(F, 'foot_' + sd, ID);
        aim(F, 'upperarm_' + sd, 'lowerarm_' + sd, cv(0.2 * k, -1, 0.32)); aim(F, 'lowerarm_' + sd, 'hand_' + sd, cv(-0.14 * k, -0.42, 0.9)); }); }
  };
  let crowdSets = null;
  // { stand: [{ geo, fem, cap }], sit: [...] }, built once
  function crowdVariants() {
    if (crowdSets) return crowdSets;
    const mk = function (key, hair, pose) { const base = ['skin', 'shirt', 'lower', 'shoes', 'sock'], lift = pose === 'sit' ? window.GOLF_MODELS[key].bones.filter(function (b) { return b[0] === 'thigh_l'; }).length && bakeLift(key) : 0;
      return { geo: crowdGeo(key, base.concat(hair), POSES[pose], lift), fem: key === 'f', cap: hair.indexOf('cap') >= 0 }; };
    const mB = ['hair_Hair_Buzzed', 'scalp'], mP = ['hair_Hair_SimpleParted', 'scalp'], mC = ['cap', 'hairc_Hair_Buzzed'], mD = ['hair_Hair_SimpleParted', 'scalp', 'beard'], fL = ['hair_Hair_Long', 'scalp'], fB = ['hair_Hair_Buns', 'scalp'], fC = ['cap', 'hairc_Hair_Long'];
    crowdSets = { stand: [mk('m', mB, 'side'), mk('m', mB, 'crossed'), mk('m', mP, 'side'), mk('m', mP, 'hips'), mk('m', mC, 'side'), mk('m', mC, 'crossed'), mk('m', mD, 'crossed'),
        mk('f', fL, 'side'), mk('f', fL, 'crossed'), mk('f', fB, 'side'), mk('f', fB, 'hips'), mk('f', fC, 'side'), mk('f', fC, 'hips')],
      sit: [mk('m', mB, 'sit'), mk('m', mC, 'sit'), mk('m', mD, 'sit'), mk('f', fL, 'sit'), mk('f', fC, 'sit'), mk('f', fB, 'sit')] };
    return crowdSets;
  }
  // how far a seated figure drops so the seat is under it: hip height less the thickness of the thigh
  function bakeLift(key) { const F = bakeFig[key] || (bakeFig[key] = figure(key)); return F.restBy.thigh_l.wp.y - 0.11; }

  window.Golfer = { figure: figure, dress: dress, unpack: unpack, clip: clip, sample: sample, mix: mix, apply: apply, makeClub: makeClub, setClub: setClub, clubSpec: clubSpec, clubKind: clubKind, crowdGeo: crowdGeo, crowdMaterial: crowdMaterial, crowdVariants: crowdVariants, fingers: fingers, lut: lut, mood: mood, standPose: standPose, attach: attach, aim: aim, setWorld: setWorld, worldP: worldP, worldQ: worldQ, holdClub: holdClub };
})();

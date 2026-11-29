// Wildlife (27 Nov): birds in the trees, on the ground and on the water, a bird of prey circling overhead, and the odd deer, stag, fox or
// coyote at the edge of the hole, chosen to suit each course. All for show: nothing here touches the ball or the score.
//   Birds are built here from a few simple shapes. They sit, look about, flit to another perch now and then, and fly off when the ball
//   comes close. The animals are Quaternius models (CC0), packed into js/animals.js by tools/wildlife/build.mjs; they graze and stand, and
//   run for it when the ball lands near them.
// The view calls build() when a hole is set up and update() every frame.
(function () {
  'use strict';
  const T = window.THREE;
  if (!T) return;
  const boost = function (s) { return s <= 0.3 ? 1.4 : s <= 0.45 ? 1.2 : 1.05; };       // small birds are drawn over life size, or they vanish at golf distances

  // ---------- Species ----------
  // s: body length in yards; back, belly, head, beak, tail, wing, tip: colours; wl: wing length in body lengths; leg, neck, bl (beak), tl
  // (tail): lengths in body lengths; rate: wingbeats a second; spd: yards a second; glide: 0 flaps all the time, 1 mostly glides
  const SP = {
    blackbird: { s: 0.27, back: 0x1b1b1d, belly: 0x202022, head: 0x1b1b1d, beak: 0xe8a21c },
    robin: { s: 0.19, back: 0x6b5a45, belly: 0xd9642a, head: 0x7a5f45, beak: 0x2a2a2a },
    bluetit: { s: 0.16, back: 0x4f7fb5, belly: 0xe6cf4a, head: 0x3f6fb0, beak: 0x222222 },
    pigeon: { s: 0.42, back: 0x858b96, belly: 0xa58c93, head: 0x7b828d, beak: 0xd9b36a, rate: 7, spd: 13 },
    crow: { s: 0.5, back: 0x141416, belly: 0x18181a, head: 0x141416, beak: 0x0e0e0f, rate: 4.5, spd: 11, wl: 0.85 },
    jay: { s: 0.36, back: 0xb08a78, belly: 0xc9a590, head: 0xb89684, beak: 0x2a2a2a, wing: 0x3d6fb5, tail: 0x1a1a1a, rate: 6 },
    crossbill: { s: 0.2, back: 0xb5382a, belly: 0xc9503a, head: 0xb5382a, beak: 0x3a3a3a, wing: 0x3a2e2a },
    stonechat: { s: 0.16, back: 0x3b3029, belly: 0xd97a3a, head: 0x161616, beak: 0x161616 },
    wren: { s: 0.2, back: 0x8a6a48, belly: 0xd8c8a8, head: 0x5e4630, beak: 0x3a3028 },
    parakeet: { s: 0.3, back: 0x3fae3a, belly: 0x8fd14a, head: 0x48b83f, beak: 0xd9463a, tl: 0.7 },
    macaw: { s: 0.5, back: 0xc9281f, belly: 0xd13527, head: 0xc9281f, beak: 0xe8e2d0, wing: 0x2a57c9, tip: 0x1d3f9a, tail: 0x2a57c9, tl: 1.0, rate: 4.5, spd: 12, wl: 0.85 },
    cardinal: { s: 0.24, back: 0xc4241c, belly: 0xd13a2a, head: 0xc4241c, beak: 0xe8702a },
    bluebird: { s: 0.2, back: 0x3a6fd0, belly: 0xd9844a, head: 0x3a6fd0, beak: 0x2a2a2a },
    bluejay: { s: 0.3, back: 0x3f72c4, belly: 0xe6e6e2, head: 0x3f72c4, beak: 0x1c1c1c, tail: 0x2b4f96, rate: 6 },
    gull: { s: 0.6, back: 0xb9bec4, belly: 0xf4f4f0, head: 0xf4f4f0, beak: 0xe8b81c, tail: 0xf4f4f0, tip: 0x26262a, leg: 0.22, legs: 0xe0a060, wl: 1.15, rate: 3.2, spd: 11, glide: 0.5 },
    oyster: { s: 0.45, back: 0x161616, belly: 0xf2f2ee, head: 0x161616, beak: 0xe8501c, bl: 0.42, leg: 0.3, legs: 0xe08a8a, wl: 0.9, rate: 6, spd: 13 },
    mallard: { s: 0.6, back: 0x8a7a68, belly: 0xb5a898, head: 0x1f6b45, beak: 0xe2c22a, tail: 0x2a2a2a, swim: true, wl: 0.8, rate: 8, spd: 15 },
    goose: { s: 0.9, back: 0x6e5a48, belly: 0xc8bca8, head: 0x141414, beak: 0x141414, neck: 0.45, tail: 0x1c1c1c, swim: true, wl: 0.9, rate: 4, spd: 14 },
    eagle: { s: 0.9, back: 0x4a3524, belly: 0x3d2c1e, head: 0x8a6a3a, beak: 0xd9b03a, tip: 0x2a1e14, wl: 1.25, rate: 2.2, spd: 9, glide: 1 },
    vulture: { s: 0.8, back: 0x1c1a19, belly: 0x1c1a19, head: 0xb0443a, beak: 0xd8d2c4, tip: 0x4a4744, wl: 1.3, rate: 2, spd: 8, glide: 1 },
    buzzard: { s: 0.6, back: 0x5a4332, belly: 0xcbb99c, head: 0x5a4332, beak: 0xd9b03a, tip: 0x2e231b, wl: 1.15, rate: 2.6, spd: 8.5, glide: 1 },
    hawk: { s: 0.6, back: 0x5d4433, belly: 0xe2d6c0, head: 0x5d4433, beak: 0xd9b03a, tail: 0xa8502c, tip: 0x2e231b, wl: 1.15, rate: 2.6, spd: 9, glide: 1 },
    osprey: { s: 0.65, back: 0x3b3029, belly: 0xf0eee8, head: 0xf0eee8, beak: 0x2a2a2a, tip: 0x241d19, wl: 1.3, rate: 2.4, spd: 9, glide: 1 },
    heron: { s: 0.55, wader: true, back: 0x8f9aa6, belly: 0xc9d0d6, head: 0xeef0f0, neck2: 0xd8dce0, beak: 0xe2b93a, legs: 0x6b6a52, tip: 0x2c3138, wl: 1.3, rate: 2.4, spd: 10, glide: 0.3 },
    egret: { s: 0.5, wader: true, back: 0xf6f6f2, belly: 0xf6f6f2, head: 0xf6f6f2, neck2: 0xf6f6f2, beak: 0xe2b93a, legs: 0x1c1c1c, wl: 1.3, rate: 2.8, spd: 10, glide: 0.3 },
    flamingo: { s: 0.55, wader: true, back: 0xf08a9a, belly: 0xf6a3ae, head: 0xf6a3ae, neck2: 0xf6a3ae, beak: 0x2a2224, bl: 0.28, legs: 0xe8768a, tip: 0x1c1c1c, wl: 1.25, rate: 3, spd: 11, glide: 0.2 }
  };
  // What lives where. tree: perching birds and how many; ground: birds that stand about in the rough; water: swimmers; wade: at the water's
  // edge; soar: overhead, and the chance of one on a hole; beasts: [animal, chance per hole, most in a group].
  const SETS = {
    park: { tree: ['blackbird', 'robin', 'bluetit', 'pigeon', 'blackbird'], n: 10, water: ['mallard'], beasts: [['deer', 0.5, 3], ['fox', 0.12, 1]] },
    links: { tree: ['stonechat'], n: 3, ground: ['gull', 'gull', 'oyster'], gn: 7, soar: ['gull', 0.7], beasts: [['fox', 0.2, 1]] },
    alpine: { tree: ['crow', 'jay', 'crossbill'], n: 8, soar: ['eagle', 0.7], beasts: [['stag', 0.35, 1], ['deer', 0.35, 3]] },
    desert: { tree: ['wren'], n: 4, soar: ['vulture', 0.8], beasts: [['coyote', 0.4, 1]] },
    tropic: { tree: ['parakeet', 'macaw', 'parakeet'], n: 10, wade: ['egret', 'flamingo', 'flamingo'], wn: 5, ground: ['gull'], gn: 2 },
    heath: { tree: ['stonechat', 'crow', 'stonechat'], n: 7, soar: ['buzzard', 0.6], beasts: [['fox', 0.3, 1], ['deer', 0.3, 2]] },
    crag: { tree: ['stonechat'], n: 2, ground: ['gull'], gn: 8, soar: ['gull', 0.9], beasts: [['stag', 0.15, 1]] },
    azalea: { tree: ['cardinal', 'bluebird', 'cardinal', 'bluejay'], n: 10, water: ['mallard'], wade: ['egret'], wn: 2, beasts: [['deer', 0.45, 3]] },
    royal: { tree: ['stonechat'], n: 2, ground: ['gull', 'oyster', 'gull'], gn: 8, soar: ['gull', 0.7], beasts: [['fox', 0.15, 1]] },
    cedar: { tree: ['bluejay', 'cardinal', 'crow', 'bluebird'], n: 10, water: ['mallard'], soar: ['hawk', 0.5], beasts: [['deer', 0.5, 3], ['fox', 0.15, 1]] },
    lakes: { tree: ['blackbird', 'bluejay', 'pigeon'], n: 8, water: ['mallard', 'goose', 'mallard'], wade: ['heron'], wn: 2, soar: ['osprey', 0.6], beasts: [['deer', 0.4, 2]] }
  };
  // The animals: model, height in yards (to the ears; antlers for the stag), top speed in yards a second, how near the ball may come.
  const BEASTS = {
    deer: { model: 'deer', ht: 1.45, v: 13, shy: 20 },
    stag: { model: 'stag', ht: 2.15, v: 12, shy: 20 },
    fox: { model: 'fox', ht: 0.62, v: 10, shy: 16 },
    coyote: { model: 'wolf', ht: 0.8, v: 11, shy: 18, tint: { 0: [168, 138, 100], 2: [214, 198, 170] } }       // the wolf, in a coyote's sandy coat
  };

  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- Bird shapes ----------
  const col = new T.Color(), m4 = new T.Matrix4(), q4 = new T.Quaternion(), v3 = new T.Vector3(), s3 = new T.Vector3(), eu = new T.Euler();
  function Shape() { this.p = []; this.c = []; }
  // add a solid, placed and scaled; pick(y) gives each face its colour from the height of its middle
  Shape.prototype.add = function (geo, px, py, pz, rx, sx, sy, sz, pick) {
    const g = geo.index ? geo.toNonIndexed() : geo; q4.setFromEuler(eu.set(rx || 0, 0, 0)); m4.compose(v3.set(px, py, pz), q4, s3.set(sx, sy, sz)); g.applyMatrix4(m4);
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i += 3) {
      const cy = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3; col.setHex(typeof pick === 'function' ? pick(cy) : pick);
      for (let k = 0; k < 3; k++) { this.p.push(P.getX(i + k), P.getY(i + k), P.getZ(i + k)); this.c.push(col.r, col.g, col.b); }
    }
    return this;
  };
  Shape.prototype.geo = function () { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); return g; };
  const geoCache = {};
  function birdGeo(kind) {
    if (geoCache[kind]) return geoCache[kind];
    const sp = SP[kind], S = new Shape(), ico = function (r) { return new T.IcosahedronGeometry(r, 1); }, box = function () { return new T.BoxGeometry(1, 1, 1); };
    let sy;                                   // shoulder height, where the wings hinge
    if (sp.wader) {                           // long legs, long neck, held in an S
      S.add(box(), 0.09, 0.5, 0, 0, 0.04, 1, 0.04, sp.legs).add(box(), -0.09, 0.5, 0, 0, 0.04, 1, 0.04, sp.legs);
      S.add(ico(0.5), 0, 1.22, 0, -0.18, 0.5, 0.55, 1, function (y) { return y > 1.24 ? sp.back : sp.belly; });
      S.add(box(), 0, 1.72, 0.47, 0.22, 0.085, 0.82, 0.085, sp.neck2).add(ico(0.15), 0, 2.16, 0.6, 0, 1, 1, 1.2, sp.head);
      S.add(new T.ConeGeometry(0.05, 1, 4), 0, 2.14, 0.6 + 0.14 + (sp.bl || 0.5) / 2, Math.PI / 2, 1, sp.bl || 0.5, 1, sp.beak);
      S.add(box(), 0, 1.2, -0.62, 0.2, 0.22, 0.03, 0.4, sp.tail || sp.back); sy = 1.36;
    } else {
      const lg = sp.leg || 0, cy = 0.33 + lg, nk = sp.neck || 0, hy = cy + 0.3 + nk, bl = sp.bl || 0.2, tl = sp.tl || 0.45;
      if (lg) S.add(box(), 0.1, lg / 2, -0.02, 0, 0.04, lg, 0.04, sp.legs).add(box(), -0.1, lg / 2, -0.02, 0, 0.04, lg, 0.04, sp.legs);
      S.add(ico(0.5), 0, cy, 0, sp.swim ? -0.06 : -0.22, 0.6, 0.6, 1, function (y) { return y > cy + 0.05 ? sp.back : sp.belly; });
      if (nk) S.add(box(), 0, cy + 0.18 + nk / 2, 0.38, 0.1, 0.13, nk + 0.3, 0.13, sp.head);
      S.add(ico(0.21), 0, hy, 0.42, 0, 1, 1, 1, sp.head).add(new T.ConeGeometry(0.07, 1, 4), 0, hy - 0.02, 0.42 + 0.18 + bl / 2, Math.PI / 2, 1, bl, 1, sp.beak);
      S.add(box(), 0, cy - 0.04, -0.4 - tl / 2, 0.16, 0.24, 0.035, tl, sp.tail || sp.back); sy = cy + 0.14;
    }
    const L = sp.wl || 0.75, W = new Shape(), wc = sp.wing || sp.back, tc = sp.tip || wc;        // one wing, lying flat, hinged at x = 0
    [[0, 0.2, L * 0.55, 0.24, 0, -0.25, wc], [L * 0.55, 0.24, L, -0.02, 0, -0.25, tc]].forEach(function (t) { col.setHex(t[6]); W.p.push(t[0], 0, t[1], t[2], 0, t[3], t[4], 0, t[5]); for (let k = 0; k < 3; k++) W.c.push(col.r, col.g, col.b); });
    return (geoCache[kind] = { body: S.geo(), wing: W.geo(), sy: sy });
  }
  let bodyMat = null, wingMat = null;
  function makeBird(kind) {
    const sp = SP[kind], G = birdGeo(kind), g = new T.Group();
    if (!bodyMat) { bodyMat = new T.MeshLambertMaterial({ vertexColors: true }); wingMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); }
    const body = new T.Mesh(G.body, bodyMat), wl = new T.Mesh(G.wing, wingMat), wr = new T.Mesh(G.wing, wingMat);
    wl.position.set(0.15, G.sy, 0.05); wr.position.set(-0.15, G.sy, 0.05); wr.scale.x = -1; wl.visible = wr.visible = false;
    const size = sp.s * boost(sp.s); g.add(body, wl, wr); g.scale.setScalar(size); g.rotation.order = 'YXZ';
    return { g: g, wl: wl, wr: wr, sp: sp, size: size, kind: kind, st: 'sit', ph: Math.random() * 6.28, yaw: Math.random() * 6.28, look: 1 + Math.random() * 4, tm: 0, perch: null, tilt: sp.wader || sp.swim ? 0.06 : 0.22 };
  }
  function wings(b, a, open) { b.wl.visible = b.wr.visible = open; b.wl.rotation.z = a; b.wr.rotation.z = -a; }

  // ---------- Animals ----------
  const packs = {};
  function unpack(key) {
    if (packs[key]) return packs[key];
    const D = window.GOLF_ANIMALS && window.GOLF_ANIMALS[key]; if (!D) return null;
    const s = atob(D.bin), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    const dv = new DataView(u.buffer), nv = D.v, nb = D.bones.length, nt = D.tj.length; let o = 0;
    const pos = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) pos[i] = dv.getInt16(o + i * 2, true) * D.lim / 32767; o += nv * 6;
    const ci = u.slice(o, o + nv); o += nv;
    const ji = new Uint16Array(nv * 4); for (let i = 0; i < nv * 4; i++) ji[i] = u[o + i]; o += nv * 4;
    const jw = new Float32Array(nv * 4); for (let i = 0; i < nv * 4; i++) jw[i] = u[o + i] / 255; o += nv * 4; o += (4 - o % 4) % 4;
    const idx = new Uint16Array(D.i); for (let i = 0; i < D.i; i++) idx[i] = dv.getUint16(o + i * 2, true); o += D.i * 2; o += (4 - o % 4) % 4;
    const inv = []; for (let b = 0; b < nb; b++) { const e = []; for (let k = 0; k < 12; k++) e.push(dv.getFloat32(o + k * 4, true)); o += 48; inv.push(new T.Matrix4().fromArray([e[0], e[1], e[2], 0, e[3], e[4], e[5], 0, e[6], e[7], e[8], 0, e[9], e[10], e[11], 1])); }
    const clips = {}; D.clips.forEach(function (c) {
      const q = new Float32Array(c.f * nb * 4); for (let i = 0; i < q.length; i++) q[i] = dv.getInt16(o + i * 2, true) / 32767; o += q.length * 2;
      const t = new Float32Array(c.f * nt * 3); for (let i = 0; i < t.length; i++) t[i] = dv.getInt16(o + i * 2, true) * D.tlim / 32767; o += t.length * 2; o += (4 - o % 4) % 4;
      clips[c.n] = { d: c.d, f: c.f, q: q, t: t };
    });
    const geos = {}, geo = function (tint) {
      const k = tint ? JSON.stringify(tint) : ''; if (geos[k]) return geos[k];
      const g = new T.BufferGeometry(), c = new Float32Array(nv * 3);
      for (let i = 0; i < nv; i++) { const p = (tint && tint[ci[i]]) || D.pal[ci[i]]; col.setRGB(p[0] / 255, p[1] / 255, p[2] / 255, T.SRGBColorSpace); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(c, 3));
      g.setAttribute('skinIndex', new T.BufferAttribute(ji, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(jw, 4)); g.setIndex(new T.BufferAttribute(idx, 1));
      return (geos[k] = g);
    };
    return (packs[key] = { D: D, nb: nb, nt: nt, inv: inv, clips: clips, geo: geo });
  }
  function makeAnimal(kind) {
    const B = BEASTS[kind], U = unpack(B.model); if (!U) return null;
    const bones = U.D.bones.map(function (b) { const bn = new T.Bone(); bn.name = b[0]; bn.position.fromArray(b[2]); bn.quaternion.fromArray(b[3]); return bn; });
    const mesh = new T.SkinnedMesh(U.geo(B.tint), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    U.D.bones.forEach(function (b, i) { if (b[1] >= 0) bones[b[1]].add(bones[i]); else mesh.add(bones[i]); });
    mesh.bind(new T.Skeleton(bones, U.inv), new T.Matrix4()); mesh.frustumCulled = false; mesh.castShadow = true;
    const g = new T.Group(); g.add(mesh); g.scale.setScalar(B.ht / U.D.ht);
    return { g: g, bones: bones, U: U, B: B, kind: kind, qa: new Float32Array(U.nb * 4), qb: new Float32Array(U.nb * 4), ta: new Float32Array(U.nt * 3), tb: new Float32Array(U.nt * 3) };
  }
  // the pose of a clip at a time, into q (rotations) and t (the few translations that move)
  function sample(U, name, time, q, t) {
    const c = U.clips[name], nb = U.nb, nt = U.nt, x = ((time / c.d) % 1 + 1) % 1 * c.f, i0 = Math.floor(x) % c.f, i1 = (i0 + 1) % c.f, k = x - Math.floor(x), Q = c.q, Tr = c.t;
    for (let b = 0; b < nb * 4; b++) q[b] = Q[i0 * nb * 4 + b] + (Q[i1 * nb * 4 + b] - Q[i0 * nb * 4 + b]) * k;
    for (let b = 0; b < nt * 3; b++) t[b] = Tr[i0 * nt * 3 + b] + (Tr[i1 * nt * 3 + b] - Tr[i0 * nt * 3 + b]) * k;
  }
  // set the bones from pose a blended towards pose b by w
  function setPose(A, w) {
    const qa = A.qa, qb = A.qb, bones = A.bones, tj = A.U.D.tj;
    for (let i = 0; i < bones.length; i++) {
      const o = i * 4; let x = qa[o], y = qa[o + 1], z = qa[o + 2], ww = qa[o + 3];
      if (w > 0) { const s = x * qb[o] + y * qb[o + 1] + z * qb[o + 2] + ww * qb[o + 3] < 0 ? -1 : 1; x += (qb[o] * s - x) * w; y += (qb[o + 1] * s - y) * w; z += (qb[o + 2] * s - z) * w; ww += (qb[o + 3] * s - ww) * w; }
      const l = Math.hypot(x, y, z, ww) || 1; bones[i].quaternion.set(x / l, y / l, z / l, ww / l);
    }
    for (let i = 0; i < tj.length; i++) { const o = i * 3, p = bones[tj[i]].position; p.set(A.ta[o] + (A.tb[o] - A.ta[o]) * w, A.ta[o + 1] + (A.tb[o + 1] - A.ta[o + 1]) * w, A.ta[o + 2] + (A.tb[o + 2] - A.ta[o + 2]) * w); }
  }

  // ---------- A hole's wildlife ----------
  let S = null;
  const W = { calm: false };
  function clear() { S = null; }
  // ctx: { hole, group, season, quality, ground(x, y), people(): [{x, y}], solids(): {list}, rain }
  function build(ctx) {
    S = null;
    const h = ctx.hole, set = SETS[h.sid]; if (!set || !ctx.group || h.style.moon) return;
    S = { ctx: ctx, set: set, h: h, C: window.Course, birds: [], perches: [], beasts: [], soar: null, ready: false, last: null, g: new T.Group() };
    ctx.group.add(S.g);
  }
  function sidSeed(h) { let s = 7 + (h.index || 0) * 131; const id = h.sid || ''; for (let i = 0; i < id.length; i++) s = s * 31 + id.charCodeAt(i); return s; }
  // nothing may stand inside a grandstand, a board, a spectator or a tree
  function blocked(x, y, r) {
    const c = S.ctx, pp = c.people ? c.people() : [], so = c.solids ? c.solids().list : [], tr = S.h.trees;
    for (let i = 0; i < pp.length; i++) if (Math.abs(pp[i].x - x) < r + 2 && Math.abs(pp[i].y - y) < r + 2) return true;
    for (let i = 0; i < so.length; i++) { const s = so[i], dx = x - s.x, dy = y - s.y; if (Math.abs(dx * s.c + dy * s.s) < s.hu + r + 0.6 && Math.abs(dy * s.c - dx * s.s) < s.hv + r + 0.6) return true; }      // each solid is a box lying its own way
    for (let i = 0; i < tr.length; i++) { const t = tr[i], d = (t.bush || t.rock || t.h < 4 ? t.r + 0.4 : Math.max(0.7, t.r * 0.12)) + r; if (Math.abs(t.x - x) < d && Math.abs(t.y - y) < d) return true; }
    return false;
  }
  function openGround(x, y, r) { const l = S.C.lieAt(S.h, x, y); return (l === 'rough' || l === 'straw' || l === 'semi') && S.ctx.ground(x, y) !== null && !blocked(x, y, r); }
  // the line of play, and a point a given way along it and a given distance to one side
  function playLine(h) { return [[h.tee.x, h.tee.y]].concat(h.fw[0] || []).concat([[h.green.x, h.green.y]]); }
  function along(line, f, side) {
    let tot = 0; const seg = []; for (let i = 1; i < line.length; i++) { const d = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); seg.push(d); tot += d; }
    let want = f * tot, i = 0; while (i < seg.length - 1 && want > seg[i]) { want -= seg[i]; i++; }
    const a = line[i], b = line[i + 1], k = seg[i] ? want / seg[i] : 0, dx = (b[0] - a[0]) / (seg[i] || 1), dy = (b[1] - a[1]) / (seg[i] || 1);
    return [a[0] + (b[0] - a[0]) * k + dy * side, a[1] + (b[1] - a[1]) * k - dx * side];
  }
  // where a bird sits on a tree: near the top of the crown, on the surface as the view draws it
  function treePerch(t, st, thin, r) {
    const yaw = t.tone * 6.28, a = r() * 6.28, lean = r() * 0.55;
    if (st.tree === 'palm') { const rr = r() * t.r * 0.35; return [t.x + Math.cos(a) * rr, t.gh + t.h * 1.055, t.y + Math.sin(a) * rr]; }
    if (st.tree === 'pine') { const f = r() < 0.6 ? 0.985 : 0.6 + r() * 0.3, rr = t.r * 0.68 * (1 - f) * 0.98; return [t.x + Math.cos(a) * rr, t.gh + t.h * (0.5 + 0.5 * f) - 0.05, t.y + Math.sin(a) * rr]; }
    // broadleaf: the upper crown is a lumpy ball; the same lumps as the view's leaf shape
    const dx = Math.sin(lean) * Math.cos(a), dy = Math.cos(lean), dz = Math.sin(lean) * Math.sin(a), k = (1 + 0.16 * Math.sin(dx * 5.1 + dy * 3.3) * Math.cos(dz * 4.7 + dy * 2.1)) * 0.97;
    const lx = dx * k * t.r * 0.62 * thin, ly = dy * k * t.h * 0.2 * thin, lz = dz * k * t.r * 0.62 * thin, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const wx = lx * cy + lz * sy, wz = -lx * sy + lz * cy;                 // turned with the tree, in the view's axes (z = -y)
    return [t.x + Math.cos(yaw) * t.r * 0.35 + wx, t.gh + t.h * 0.82 + ly, t.y - Math.sin(yaw) * t.r * 0.35 - wz];
  }
  // a perch: x, y (height) and z (the course's y)
  function addPerch(kind, x, up, cy, extra) { const p = { kind: kind, x: x, y: up, z: cy, bird: null }; if (extra) Object.assign(p, extra); S.perches.push(p); return p; }
  function place() {
    const h = S.h, set = S.set, c = S.ctx, C = S.C, r = rng(sidSeed(h)), line = playLine(h), low = c.quality === 'low', st = h.style;
    const thin = st.leafy && c.season === 'winter' ? 0.72 : 1, scale = (low ? 0.6 : 1) * (c.season === 'winter' ? 0.7 : 1);
    const pick = function (list) { return list[Math.floor(r() * list.length)]; };
    const seat = function (kind, perches, n) {                // put n birds on the first free perches, well away from the tee
      for (let i = 0; i < perches.length && n > 0; i++) {
        const p = perches[i]; if (p.bird || Math.hypot(p.x - h.tee.x, p.y - h.tee.y) < 24) continue;
        const b = makeBird(typeof kind === 'function' ? kind() : kind); b.perch = p; b.home = p.kind; p.bird = b; b.tm = 8 + Math.random() * 50; S.g.add(b.g); S.birds.push(b); sit(b); n--;
      }
    };
    // perching birds: trees near the line of play, three perches for every bird so there is somewhere to fly to
    if (set.tree) {
      const n = Math.max(1, Math.round(set.n * scale)), cand = [];
      h.trees.forEach(function (t) { if (t.bush || t.rock || t.lm) return; const d = C.polyDist(t.x, t.y, line); if (d > h.fwW / 2 + 4 && d < 75) cand.push([d + r() * 30, t]); });
      cand.sort(function (a, b) { return a[0] - b[0]; });
      const got = cand.slice(0, n * 5); for (let i = got.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = got[i]; got[i] = got[j]; got[j] = t; }
      const ps = got.slice(0, n * 3).map(function (e) { const p = treePerch(e[1], st, thin, r); return addPerch('tree', p[0], p[1], p[2]); });
      seat(function () { return pick(set.tree); }, ps, n);
    }
    // birds standing in the rough, in twos and threes
    if (set.ground) {
      const n = Math.max(1, Math.round(set.gn * scale)), ps = [];
      for (let tries = 0; tries < 200 && ps.length < n * 3; tries++) {
        const p = along(line, 0.12 + r() * 0.86, (r() < 0.5 ? -1 : 1) * (h.fwW / 2 + 5 + r() * 26));
        if (ps.some(function (q) { return Math.hypot(q.x - p[0], q.z - p[1]) < 20; })) continue;           // the groups well apart
        for (let k = 0; k < 3; k++) { const x = p[0] + (r() - 0.5) * 5, y = p[1] + (r() - 0.5) * 5; if (openGround(x, y, 0.5)) ps.push(addPerch('ground', x, c.ground(x, y), y)); }
      }
      seat(function () { return pick(set.ground); }, ps, n);
    }
    // swimmers on the lakes, waders in the shallows at the edge
    const lakes = h.water.filter(function (e) { return Math.min(e.rx, e.ry) > 5; });
    if (lakes.length && (set.water || set.wade)) {
      const wps = [], eps = [];
      lakes.forEach(function (e) {
        const R = Math.max(e.rx, e.ry), want = Math.min(8, Math.round(Math.sqrt(e.rx * e.ry) / 4));
        for (let tries = 0, got = 0, edge = 0; tries < 300 && (got < want || edge < 4); tries++) {
          const x = e.x + (r() * 2 - 1) * R, y = e.y + (r() * 2 - 1) * R; if (!C.inEll(x, y, e, -1)) continue;
          if (C.inEll(x, y, e, -4)) { if (got < want) { wps.push(addPerch('water', x, e.level, y, { lake: e })); got++; } }
          else if (!C.inEll(x, y, e, -2.2) && edge < 4 && C.lieAt(h, x, y) === 'water') { eps.push(addPerch('wade', x, e.level - 0.12, y)); edge++; }
        }
      });
      if (set.water) seat(function () { return pick(set.water); }, wps, Math.min(Math.ceil(wps.length / 2), Math.round((low ? 3 : 6) * Math.min(2, lakes.length))));
      if (set.wade) seat(function () { return pick(set.wade); }, eps, Math.max(1, Math.round(set.wn * scale)));
    }
    // one bird overhead on some holes, circling
    if (set.soar && r() < set.soar[1] && !c.rain) {
      const p = along(line, 0.35 + r() * 0.4, (r() - 0.5) * 80), b = makeBird(set.soar[0]), g0 = c.ground(p[0], p[1]) || 0;
      b.cx = p[0]; b.cy = p[1]; b.rad = 28 + r() * 30; b.alt = g0 + 38 + r() * 28; b.ang = r() * 6.28; b.dir = r() < 0.5 ? 1 : -1; b.st = 'soar'; b.flap = 6 + Math.random() * 14;
      wings(b, 0.12, true); S.g.add(b.g); S.soar = b;
    }
    // animals at the edge of the hole: in the rough, well off the fairway and clear of the tee, the green, the crowd and the stands
    (set.beasts || []).forEach(function (e) {
      if (r() > e[1] || S.beasts.length) return;
      for (let tries = 0; tries < 60; tries++) {
        const f = 0.3 + r() * 0.62, side = (r() < 0.5 ? -1 : 1) * (h.fwW / 2 + 20 + r() * 26), p = along(line, f, side);
        if (!spot(p[0], p[1], 2.5) || Math.hypot(p[0] - h.green.x, p[1] - h.green.y) < 35 || Math.hypot(p[0] - h.tee.x, p[1] - h.tee.y) < 60) continue;
        const n = 1 + Math.floor(r() * e[2]);
        for (let k = 0; k < n; k++) {
          let x = p[0], y = p[1]; if (k) { let ok = false; for (let t2 = 0; t2 < 12 && !ok; t2++) { const a = r() * 6.28, d = 3.5 + r() * 4; x = p[0] + Math.cos(a) * d; y = p[1] + Math.sin(a) * d; ok = spot(x, y, 1.5); } if (!ok) continue; }
          const A = makeAnimal(e[0]); if (!A) return;
          A.x = x; A.y = y; A.hd = r() * 6.28; A.st = 'graze'; A.clip = r() < 0.6 ? 'eating' : 'idle'; A.prev = A.clip; A.fade = 1; A.time = r() * 10; A.ptime = 0; A.tm = 4 + r() * 10; A.v = 0;
          S.g.add(A.g); S.beasts.push(A); moveBeast(A, 0);
        }
        break;
      }
    });
  }
  function spot(x, y, r) { const l = S.C.lieAt(S.h, x, y); if (l !== 'rough' && l !== 'straw') return false; for (let i = 0; i < S.h.fw.length; i++) if (S.C.polyDist(x, y, S.h.fw[i]) < S.h.fwW / 2 + 14) return false; return S.ctx.ground(x, y) !== null && !blocked(x, y, r); }

  // ---------- Birds: sitting, flying ----------
  function sit(b) {
    const p = b.perch; b.st = 'sit'; wings(b, 0, false); b.g.position.set(p.x, p.y - (b.sp.swim && p.kind === 'water' ? 0.1 * b.size : 0), -p.z); b.g.rotation.set(0, b.yaw, 0); b.px = p.x; b.py = p.z;
  }
  function launch(b, to, arc) {
    const f = b.g.position; b.from = [f.x, f.y, f.z]; b.perch = to; to.bird = b; b.st = 'fly'; b.u = 0; b.g.visible = true;
    const d = Math.hypot(to.x - f.x, to.y - f.y, -to.z - f.z); b.dur = Math.max(1.2, d / (b.sp.spd || 9)); b.arc = arc + d * 0.05;
  }
  // take off for another perch of the same kind; away: because the ball came close (go further, and at once). With nowhere to go a
  // startled bird leaves the hole, and comes back to a free perch later.
  function fly(b, bx, by, away) {
    const p0 = b.perch; let best = null, n = 0;
    for (let i = 0; i < S.perches.length; i++) {
      const p = S.perches[i]; if (p.kind !== p0.kind || p.bird || p === p0) continue;
      const d = Math.hypot(p.x - p0.x, p.z - p0.z); if (d < 5 || d > (away ? 150 : 60) || Math.hypot(p.x - bx, p.z - by) < 22) continue;
      n++; if (Math.random() < 1 / n) best = p;                     // any one of them, each as likely
    }
    if (!best && !away) { b.tm = 10 + Math.random() * 20; return false; }
    if (!best) { const a = Math.atan2(p0.x - bx, p0.z - by) + (Math.random() - 0.5) * 1.6; best = { kind: 'air', x: p0.x + Math.sin(a) * 120, y: p0.y + 22 + Math.random() * 16, z: p0.z + Math.cos(a) * 120, bird: null }; }
    p0.bird = null; launch(b, best, p0.kind === 'tree' ? 1.2 : 2.5); return true;
  }
  function updBird(b, dt, time, bx, by, bz, moving, rain) {
    const sp = b.sp;
    if (b.st === 'soar') {                       // wide slow circles, wings held out, a few beats now and then
      b.ang += b.dir * (sp.spd || 9) / b.rad * dt; b.flap -= dt; if (b.flap < -1.6) b.flap = 8 + Math.random() * 16;
      const x = b.cx + Math.cos(b.ang) * b.rad, y = b.cy + Math.sin(b.ang) * b.rad;
      b.g.position.set(x, b.alt + Math.sin(time * 0.2 + b.ph) * 2, -y);
      b.g.rotation.set(0.05, Math.atan2(-Math.sin(b.ang) * b.dir, -Math.cos(b.ang) * b.dir), -b.dir * 0.28);
      wings(b, b.flap < 0 ? 0.12 + Math.sin(-b.flap * (sp.rate || 2.4) * 6.28) * 0.5 : 0.14 + Math.sin(time * 0.7 + b.ph) * 0.04, true);
      return;
    }
    if (b.st === 'fly') {
      b.u = Math.min(1, b.u + dt / b.dur);
      const u = b.u, e = u * u * (3 - 2 * u), p = b.perch, f = b.from, x = f[0] + (p.x - f[0]) * e, z = f[2] + (-p.z - f[2]) * e, y = f[1] + (p.y - f[1]) * e + Math.sin(Math.PI * e) * b.arc;
      const g = b.g, vx = x - g.position.x, vy = y - g.position.y, vz = z - g.position.z, vl = Math.hypot(vx, vy, vz);
      if (vl > 1e-5) { b.yaw = Math.atan2(vx, vz); g.rotation.set(b.tilt - Math.asin(Math.max(-1, Math.min(1, vy / vl))) * 0.6, b.yaw, 0); }
      g.position.set(x, y, z); b.ph += dt * (sp.rate || 9) * 6.28;
      const gl = (sp.glide || 0) * Math.max(0, Math.sin(time * 0.9 + b.dur * 7)), land = u > 0.9 ? (1 - u) / 0.1 : 1;      // wings out wide to land
      wings(b, (Math.sin(b.ph) * (0.95 - 0.7 * gl) + 0.1) * land + (1 - land) * 0.5, true);
      if (u >= 1) {
        if (p.kind === 'air') { b.st = 'gone'; g.visible = false; b.tm = 15 + Math.random() * 30; }
        else { b.yaw = Math.random() * 6.28; sit(b); b.tm = 12 + Math.random() * 60; }
      }
      return;
    }
    if (b.st === 'gone') {                       // off the hole: back to a free perch, away from the ball, after a while
      b.tm -= dt; if (b.tm > 0) return;
      let best = null, n = 0;
      for (let i = 0; i < S.perches.length; i++) { const q = S.perches[i]; if (q.kind !== b.home || q.bird || Math.hypot(q.x - bx, q.z - by) < 25) continue; n++; if (Math.random() < 1 / n) best = q; }
      if (best) launch(b, best, 3); else b.tm = 10;
      return;
    }
    // sitting: look about; paddle if on the water; go when the ball comes close, or just because
    const p = b.perch, k = p.kind, dx = b.px - bx, dy = b.py - by, near = k === 'tree' ? 9 : 11;
    if (!W.calm && Math.abs(dx) < near && Math.abs(dy) < near && Math.hypot(dx, dy, p.y - bz) < near && (moving || k !== 'tree') && fly(b, bx, by, true)) return;
    b.look -= dt; if (b.look <= 0) { b.look = (k === 'tree' ? 0.8 : 2.5) + Math.random() * 4; b.yawTo = b.yaw + (Math.random() - 0.5) * (k === 'wade' ? 0.8 : 2.2); }
    if (b.yawTo !== undefined) { const d = b.yawTo - b.yaw; b.yaw += Math.abs(d) < 0.02 ? d : d * Math.min(1, dt * (k === 'tree' ? 14 : 3)); b.g.rotation.y = b.yaw; }
    if (k === 'water') {                         // drift about the lake, turning back from the bank
      const sp2 = 0.28, nx = b.px + Math.sin(b.yaw) * sp2 * dt, ny = b.py - Math.cos(b.yaw) * sp2 * dt;
      if (S.C.inEll(nx, ny, p.lake, -3)) { b.px = nx; b.py = ny; b.g.position.x = nx; b.g.position.z = -ny; b.g.position.y = p.y - 0.1 * b.size + Math.sin(time * 1.3 + b.ph) * 0.012; }
      else { b.yawTo = b.yaw + 1.2 + Math.random(); b.look = 2 + Math.random() * 3; }
      return;
    }
    if (k === 'wade' || rain) return;
    b.tm -= dt; if (b.tm <= 0) fly(b, bx, by, false);
  }

  // ---------- Animals: grazing, running off ----------
  function moveBeast(A, dt) {
    const U = A.U, gy = S.ctx.ground(A.x, A.y);
    A.time += dt * (A.clip === 'gallop' ? 0.75 + 0.35 * A.v / A.B.v : 1); A.ptime += dt; A.fade = Math.min(1, A.fade + dt / 0.45);
    if (A.fade < 1) { sample(U, A.prev, A.ptime, A.qa, A.ta); sample(U, A.clip, A.time, A.qb, A.tb); setPose(A, A.fade * A.fade * (3 - 2 * A.fade)); }
    else { sample(U, A.clip, A.time, A.qa, A.ta); setPose(A, 0); }
    A.g.position.set(A.x, gy === null ? A.g.position.y : gy, -A.y); A.g.rotation.y = Math.PI - A.hd;
  }
  function change(A, clip) { if (A.clip === clip) return; A.prev = A.clip; A.ptime = A.time; A.clip = clip; A.time = 0; A.fade = 0; }
  // somewhere to run to: away from the ball, on open ground, with nothing in the way
  function refuge(A, bx, by) {
    const base = Math.atan2(A.x - bx, A.y - by), C = S.C, h = S.h;
    for (let i = 0; i < 28; i++) {
      const a = base + (Math.random() - 0.5) * (0.6 + i * 0.12), d = 34 + Math.random() * 24, x = A.x + Math.sin(a) * d, y = A.y + Math.cos(a) * d;
      const l = C.lieAt(h, x, y); if ((l !== 'rough' && l !== 'straw') || S.ctx.ground(x, y) === null || blocked(x, y, 2) || Math.hypot(x - bx, y - by) < 30) continue;
      let ok = true; for (let k = 1; k < 8 && ok; k++) { const px = A.x + (x - A.x) * k / 8, py = A.y + (y - A.y) * k / 8, pl = C.lieAt(h, px, py); ok = pl !== 'water' && pl !== 'bunker' && pl !== 'ob' && pl !== 'green' && S.ctx.ground(px, py) !== null && !blocked(px, py, 0.6); }
      if (ok) return [x, y];
    }
    return null;
  }
  function updBeast(A, dt, bx, by, bz, cam) {
    const d = Math.hypot(A.x - bx, A.y - by);
    if (A.st === 'graze') {
      if (!W.calm && d < A.B.shy && bz - (S.ctx.ground(bx, by) || 0) < 12) { const to = refuge(A, bx, by); if (to) { A.st = 'flee'; A.to = to; A.wait = Math.random() * 0.25; change(A, 'gallop'); } else A.B = Object.assign({}, A.B, { shy: 0 }); }
      else { A.tm -= dt; if (A.tm <= 0) { const eat = A.clip !== 'eating'; change(A, eat ? 'eating' : 'idle'); A.tm = eat ? A.U.clips.eating.d * (1 + Math.floor(Math.random() * 2)) : 4 + Math.random() * 9; } }
    } else {
      const tx = A.to[0] - A.x, ty = A.to[1] - A.y, left = Math.hypot(tx, ty); let turn = Math.atan2(tx, ty) - A.hd; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      A.hd += Math.max(-5 * dt, Math.min(5 * dt, turn)); A.v = left < 6 ? Math.max(2.5, A.v - 26 * dt) : Math.min(A.B.v, A.v + 18 * dt);
      const sp = A.v * Math.max(0.25, Math.cos(turn)); A.x += Math.sin(A.hd) * sp * dt; A.y += Math.cos(A.hd) * sp * dt;
      if (left < 1.2) { A.st = 'graze'; A.v = 0; change(A, 'idle'); A.tm = 6 + Math.random() * 8; }
    }
    if (cam && Math.hypot(A.x - cam.x, A.y + cam.z) > 320 && A.st === 'graze') return;        // too far to see: leave the pose alone
    moveBeast(A, dt);
  }

  // ---------- Small things in the air ----------
  // Autumn: leaves come down from the broadleaf trees round the player and drift off on the wind. Spring: petals, fewer. Spring and summer:
  // butterflies over the rough and the flowering shrubs, dragonflies over the lakes. They keep to wherever the camera is, since they are
  // too small to see from far off. None in rain.
  const LEAF = { autumn: [0xc8641e, 0xd98a1e, 0xa83a1a, 0xd9b03a, 0x8a5a2a], spring: [0xf6c9d6, 0xffffff, 0xf2a8c0] };
  const FLY_COL = [0xf4f1e6, 0xf2d24a, 0xe8862a, 0x5a8fe0, 0xf4f1e6, 0xc94f3a], DRAG_COL = [0x2f7fd0, 0x3fae5a, 0xd0452f];
  let flyGeo = null;
  function placeAir() {
    const c = S.ctx, h = S.h, st = h.style, se = c.season, low = c.quality === 'low', A = S.air = { leaves: null, flies: [], drags: [], near: [], nx: 1e9, ny: 1e9, water: [] };
    if ((se === 'autumn' && st.leafy) || (se === 'spring' && (st.leafy || st.bloom))) {
      const n = Math.round((se === 'autumn' ? 90 : 36) * (low ? 0.5 : 1)), im = new T.InstancedMesh(new T.PlaneGeometry(1, 0.7), new T.MeshLambertMaterial({ side: T.DoubleSide }), n), cols = LEAF[se];
      im.frustumCulled = false; A.leaves = { im: im, list: [], size: se === 'autumn' ? 0.2 : 0.11, fall: se === 'autumn' ? 1.1 : 0.7 };
      for (let i = 0; i < n; i++) { im.setColorAt(i, col.setHex(cols[i % cols.length])); A.leaves.list.push({ on: false, wait: Math.random() * 9, x: 0, y: 0, z: 0, gy: 0, a: Math.random() * 6.28, b: Math.random() * 6.28, c: Math.random() * 6.28, ra: 1 + Math.random() * 3, rb: 1 + Math.random() * 3, ph: Math.random() * 6.28 }); }
      S.g.add(im);
    }
    if (se === 'spring' || se === 'summer') {
      const id = h.sid, n = Math.round(({ links: 2, royal: 2, crag: 1, desert: 3, alpine: 4, tropic: 8, azalea: 8 }[id] || 6) * (low ? 0.5 : 1));
      if (!flyGeo) { flyGeo = new T.BufferGeometry(); flyGeo.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0.45, 0.85, 0, 0.5, 0.6, 0, -0.45, 0, 0, 0.45, 0.6, 0, -0.45, 0, 0, -0.3], 3)); flyGeo.computeVertexNormals(); }
      for (let i = 0; i < n; i++) {
        const g = new T.Group(), m = new T.MeshLambertMaterial({ color: FLY_COL[(i + (id === 'tropic' ? 3 : 0)) % FLY_COL.length], side: T.DoubleSide }), wl = new T.Mesh(flyGeo, m), wr = new T.Mesh(flyGeo, m);
        wr.scale.x = -1; g.add(wl, wr); g.scale.setScalar(0.15); g.visible = false; S.g.add(g);
        A.flies.push({ g: g, wl: wl, wr: wr, ax: 1e9, ay: 0, az: 0, p1: Math.random() * 6.28, p2: Math.random() * 6.28, p3: Math.random() * 6.28, sp: 0.8 + Math.random() * 0.5, tr: Math.random() * 2 });
      }
      // dragonflies: points along the lakes' edges to hover by
      h.water.forEach(function (e) { if (Math.min(e.rx, e.ry) < 4) return; const R = Math.max(e.rx, e.ry); for (let k = 0, got = 0; k < 200 && got < 14; k++) { const x = e.x + (Math.random() * 2 - 1) * R, y = e.y + (Math.random() * 2 - 1) * R; if (S.C.inEll(x, y, e, 0.5) && !S.C.inEll(x, y, e, -2.5)) { A.water.push([x, y, e.level]); got++; } } });
      if (A.water.length) for (let i = 0; i < (low ? 2 : 5); i++) {
        const g = new T.Group(), body = new T.Mesh(new T.BoxGeometry(0.1, 0.1, 1), new T.MeshBasicMaterial({ color: DRAG_COL[i % 3] })), wing = new T.Mesh(new T.PlaneGeometry(1.5, 0.3).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false }));
        wing.position.set(0, 0.06, 0.2); g.add(body, wing); g.scale.setScalar(0.2); g.visible = false; S.g.add(g);
        A.drags.push({ g: g, wing: wing, ax: 1e9, ay: 0, az: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, hold: 0, tr: Math.random() * 2 });
      }
    }
  }
  function updAir(dt, time, o) {
    const A = S.air, cam = o && o.cam; if (!A || !cam) return;
    const cx = cam.x, cy = -cam.z, h = S.h, rain = !!(o && o.rain), mph = Math.max(0, (o && o.mph) || 0), wd = (o && o.wd) || 0, wx = Math.sin(wd) * mph * 0.25, wz = -Math.cos(wd) * mph * 0.25;
    if (A.leaves) {
      const L = A.leaves, im = L.im; im.visible = !rain;
      if (Math.hypot(cx - A.nx, cy - A.ny) > 15) { A.nx = cx; A.ny = cy; A.near = h.trees.filter(function (t) { return !t.bush && !t.rock && t.h > 4 && Math.abs(t.x - cx) < 36 && Math.abs(t.y - cy) < 36; }); }
      for (let i = 0; i < L.list.length; i++) {
        const f = L.list[i];
        if (!f.on) {
          f.wait -= dt; if (f.wait > 0 || !A.near.length) { m4.makeScale(0, 0, 0); im.setMatrixAt(i, m4); continue; }
          const t = A.near[Math.floor(Math.random() * A.near.length)]; const an = Math.random() * 6.28, rr = t.r * (0.65 + Math.random() * 0.4); f.on = true; f.x = t.x + Math.cos(an) * rr; f.z = -(t.y + Math.sin(an) * rr); f.y = t.gh + t.h * (0.3 + Math.random() * 0.35); f.gy = t.gh;        // from the edge of the crown, where it can be seen
        }
        f.ph += dt; f.a += f.ra * dt; f.b += f.rb * dt;
        f.x += (wx + Math.sin(f.ph * 1.9 + f.c) * 0.6) * dt; f.z += (wz + Math.cos(f.ph * 1.6 + f.c) * 0.6) * dt; f.y -= (L.fall + Math.sin(f.ph * 2.6) * 0.35) * dt;
        if (f.y < f.gy - 0.6 || Math.abs(f.x - cx) > 60 || Math.abs(-f.z - cy) > 60) { f.on = false; f.wait = Math.random() * 5; }
        q4.setFromEuler(eu.set(f.a, f.b, f.c)); m4.compose(v3.set(f.x, f.y, f.z), q4, s3.set(L.size, L.size, L.size)); im.setMatrixAt(i, m4);
      }
      im.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < A.flies.length; i++) {
      const b = A.flies[i], g = b.g;
      if (rain) { g.visible = false; continue; }
      if (Math.abs(b.ax - cx) > 40 || Math.abs(b.az - cy) > 40) {              // too far from the player to be seen: move in
        g.visible = false; b.tr -= dt; if (b.tr > 0) continue; b.tr = 0.4 + Math.random();
        const bushes = h.trees.filter(function (t) { return t.bush && Math.abs(t.x - cx) < 30 && Math.abs(t.y - cy) < 30; });
        let x, y, up = 0.7;
        if (bushes.length && Math.random() < 0.7) { const t = bushes[Math.floor(Math.random() * bushes.length)]; x = t.x; y = t.y; up = t.h * 0.95; }
        else { const a = Math.random() * 6.28, d = 6 + Math.random() * 22; x = cx + Math.cos(a) * d; y = cy + Math.sin(a) * d; const l = S.C.lieAt(h, x, y); if (l !== 'rough' && l !== 'semi' && l !== 'straw') continue; }
        const gy = S.ctx.ground(x, y); if (gy === null) continue;
        b.ax = x; b.az = y; b.ay = gy + up;
      }
      const t = time * b.sp, x = b.ax + Math.sin(t * 0.9 + b.p1) * 1.6 + Math.sin(t * 2.3 + b.p2) * 0.5, z = b.az + Math.cos(t * 0.7 + b.p2) * 1.6 + Math.cos(t * 2.9 + b.p1) * 0.5, y = b.ay + Math.sin(t * 1.7 + b.p3) * 0.4 + Math.sin(t * 5.1 + b.p1) * 0.08;
      const dx = x - g.position.x, dz = -z - g.position.z; if (g.visible && dx * dx + dz * dz > 1e-8) g.rotation.y = Math.atan2(dx, dz);
      g.position.set(x, y, -z); g.visible = true; const fl = 0.15 + Math.abs(Math.sin(time * 13 + b.p3)) * 1.1; b.wl.rotation.z = fl; b.wr.rotation.z = -fl;
    }
    for (let i = 0; i < A.drags.length; i++) {
      const b = A.drags[i], g = b.g;
      if (rain) { g.visible = false; continue; }
      if (Math.abs(b.ax - cx) > 55 || Math.abs(b.ay - cy) > 55) {
        g.visible = false; b.tr -= dt; if (b.tr > 0) continue; b.tr = 0.5 + Math.random();
        const p = A.water[Math.floor(Math.random() * A.water.length)]; if (Math.abs(p[0] - cx) > 45 || Math.abs(p[1] - cy) > 45) continue;
        b.ax = p[0]; b.ay = p[1]; b.az = p[2]; b.x = b.tx = p[0]; b.y = b.ty = p[1]; b.z = b.tz = p[2] + 0.5; b.hold = 0;
      }
      b.hold -= dt;                                  // hover, then dart to another spot close by
      if (b.hold <= 0) { b.hold = 0.5 + Math.random() * 1.6; b.tx = b.ax + (Math.random() - 0.5) * 5; b.ty = b.ay + (Math.random() - 0.5) * 5; b.tz = b.az + 0.3 + Math.random() * 0.8; }
      const dx = b.tx - b.x, dy = b.ty - b.y, dz = b.tz - b.z, d = Math.hypot(dx, dy, dz), st = Math.min(d, 7 * dt);
      if (d > 0.02) { b.x += dx / d * st; b.y += dy / d * st; b.z += dz / d * st; g.rotation.y = Math.atan2(dx, -dy); }
      g.position.set(b.x, b.z + Math.sin(time * 9 + i) * 0.015, -b.y); g.visible = true; b.wing.rotation.z = Math.sin(time * 60 + i) * 0.35;
    }
  }

  function update(dt, time, ball, o) {
    if (!S) return;
    if (!S.ready) { S.ready = true; try { place(); placeAir(); } catch (e) { if (window.console) console.error('wildlife', e); S = null; return; } }
    const bx = ball ? ball.x : 1e9, by = ball ? ball.y : 1e9, bz = ball ? (ball.z || 0) : 0, L = S.last;
    const moving = !!(L && dt > 0 && Math.hypot(bx - L[0], by - L[1], bz - L[2]) / dt > 2); S.last = [bx, by, bz];
    const rain = !!(o && o.rain);
    for (let i = 0; i < S.birds.length; i++) updBird(S.birds[i], dt, time, bx, by, bz, moving, rain);
    if (S.soar) { S.soar.g.visible = !rain; updBird(S.soar, dt, time, bx, by, bz, moving, rain); }
    for (let i = 0; i < S.beasts.length; i++) updBeast(S.beasts[i], dt, bx, by, bz, o && o.cam);
    updAir(dt, time, o);
  }
  // for tests: where everything is
  function info() {
    if (!S) return null;
    return { birds: S.birds.map(function (b) { return { kind: b.kind, st: b.st, perch: b.home, x: b.g.position.x, y: -b.g.position.z, z: b.g.position.y }; }),
      soar: S.soar ? { kind: S.soar.kind, x: S.soar.g.position.x, y: -S.soar.g.position.z, z: S.soar.g.position.y } : null,
      beasts: S.beasts.map(function (A) { return { kind: A.kind, st: A.st, clip: A.clip, x: A.x, y: A.y }; }), perches: S.perches.length,
      air: S.air ? { leaves: S.air.leaves ? S.air.leaves.list.filter(function (f) { return f.on; }).length : 0, flies: S.air.flies.filter(function (b) { return b.g.visible; }).map(function (b) { return [b.g.position.x, -b.g.position.z, b.g.position.y]; }), drags: S.air.drags.filter(function (b) { return b.g.visible; }).map(function (b) { return [b.x, b.y, b.z]; }) } : null };
  }
  W.build = build; W.update = update; W.clear = clear; W.info = info; W.state = function () { return S; }; W.groundAt = function (x, y) { return S ? S.ctx.ground(x, y) || 0 : 0; };
  window.Wildlife = W;
})();

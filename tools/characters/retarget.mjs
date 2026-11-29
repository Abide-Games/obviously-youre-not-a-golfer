// Motion capture (CMU Graphics Lab database, subject 64: golf swings and putts) retargeted onto the Quaternius skeleton.
// The body follows the capture; legs and arms are re-solved so the feet stay planted and both hands hold one club;
// the club itself is not in the capture, so it rides the lead forearm with a wrist hinge that sets on the way back and releases into impact.
import { loadBvh, Q } from './bvh.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rig(sk) {
  const n = sk.length, wq = [], wp = [], order = [], done = new Uint8Array(n);
  while (order.length < n) sk.forEach((b, i) => { if (!done[i] && (b.parent < 0 || done[b.parent])) { done[i] = 1; order.push(i); } });
  order.forEach(i => { const b = sk[i]; if (b.parent < 0) { wq[i] = b.r.slice(); wp[i] = b.t.slice(); } else { wq[i] = Q.mul(wq[b.parent], b.r); wp[i] = add(wp[b.parent], Q.rot(wq[b.parent], b.t)); } });
  const ix = name => sk.findIndex(b => b.name === name);
  return { sk, wq, wp, order, ix };
}

const MAP = [['pelvis', 'Hips'], ['spine_01', 'LowerBack'], ['spine_02', 'Spine'], ['spine_03', 'Spine1'], ['neck_01', 'Neck1'], ['Head', 'Head'],
  ['clavicle_l', 'LeftShoulder'], ['upperarm_l', 'LeftArm', 1], ['lowerarm_l', 'LeftForeArm', 1], ['hand_l', 'LeftHand'],
  ['clavicle_r', 'RightShoulder'], ['upperarm_r', 'RightArm', 1], ['lowerarm_r', 'RightForeArm', 1], ['hand_r', 'RightHand'],
  ['thigh_l', 'LeftUpLeg', 1], ['calf_l', 'LeftLeg', 1], ['foot_l', 'LeftFoot'], ['ball_l', 'LeftToeBase'],
  ['thigh_r', 'RightUpLeg', 1], ['calf_r', 'RightLeg', 1], ['foot_r', 'RightFoot'], ['ball_r', 'RightToeBase']];
export const BONES = MAP.map(m => m[0]);
const CHILD = { upperarm: 'lowerarm', lowerarm: 'hand', thigh: 'calf', calf: 'foot' }, SCHILD = { LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightArm: 'RightForeArm', RightForeArm: 'RightHand', LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot' };

// two-bone IK: joint position between root R and target T (lengths l1, l2), bending towards pole
function ik2(R, T, l1, l2, pole) {
  let d = sub(T, R), dl = len(d); const mx = (l1 + l2) * 0.9995, mn = Math.abs(l1 - l2) * 1.01 + 1e-4;
  if (dl > mx) { d = mul(d, mx / dl); dl = mx; } if (dl < mn) { d = mul(norm(d), mn); dl = mn; }
  const dir = mul(d, 1 / dl), ca = clamp((l1 * l1 + dl * dl - l2 * l2) / (2 * l1 * dl), -1, 1), sa = Math.sqrt(1 - ca * ca);
  let p = sub(pole, mul(dir, dot(pole, dir))); if (len(p) < 1e-6) p = [0, 0, 1]; p = norm(p);
  return { J: add(R, add(mul(dir, l1 * ca), mul(p, l1 * sa))), T: add(R, d) };
}

// cfg: { file, kind: 'swing' | 'putt', clubLen, hingeTop, hingeFin, step }
export function retarget(sk, cfg) {
  const R = rig(sk), b = loadBvh(cfg.file), S = n => b.ix(n), T0 = b.frame(0);
  const tix = {}, sixOf = {}; MAP.forEach(m => { tix[m[0]] = R.ix(m[0]); sixOf[m[0]] = S(m[1]); });
  // rest geometry of the target
  const P0 = n => R.wp[R.ix(n)], Q0 = n => R.wq[R.ix(n)];
  const lenT = (a, c) => len(sub(P0(c), P0(a)));
  const legT = lenT('thigh_l', 'calf_l') + lenT('calf_l', 'foot_l'), armT = lenT('upperarm_l', 'lowerarm_l') + lenT('lowerarm_l', 'hand_l');
  const sp = (F, n) => F.pos[S(n)], legS = len(sub(sp(T0, 'LeftLeg'), sp(T0, 'LeftUpLeg'))) + len(sub(sp(T0, 'LeftFoot'), sp(T0, 'LeftLeg'))), armS = len(sub(sp(T0, 'LeftForeArm'), sp(T0, 'LeftArm'))) + len(sub(sp(T0, 'LeftHand'), sp(T0, 'LeftForeArm')));
  const k = legT / legS, ka = armT / armS;
  // limb direction fix: target rest direction -> source T-pose direction
  const Cfix = {}; MAP.forEach(m => { if (!m[2]) { Cfix[m[0]] = [0, 0, 0, 1]; return; } const base = m[0].slice(0, -2), sd = m[0].slice(-2), dt = norm(sub(P0(CHILD[base] + sd), P0(m[0]))), ds = norm(sub(sp(T0, SCHILD[m[1]]), sp(T0, m[1]))); Cfix[m[0]] = Q.fromTo(dt, ds); });

  // ---- find the phases from the lead hand ----
  const lh = []; for (let f = 0; f < b.nf; f++) lh.push(sp(b.frame(f), 'LeftHand'));
  const sm = (arr, f) => { let s = [0, 0, 0], n = 0; for (let j = -3; j <= 3; j++) { const q = arr[clamp(f + j, 1, b.nf - 1)]; s = add(s, q); n++; } return mul(s, 1 / n); };
  let top = 0, imp = 0, A = 0, fin = b.nf - 1, addrF;
  if (cfg.kind === 'swing') {
    let best = -1e9; for (let f = 20; f < b.nf; f++) { const y = sm(lh, f)[1]; if (y > best + 1e-9 && f < b.nf * 0.72) { best = y; top = f; } }
    // the top is the first tall peak: search the highest point before the hands come back down to their starting height
    { const y0 = sm(lh, 30)[1]; let pk = 0, pf = 0; for (let f = 30; f < b.nf; f++) { const y = sm(lh, f)[1]; if (y > pk) { pk = y; pf = f; } if (pk - y0 > 5 && y < y0 + 1.5) break; } top = pf; }
    let low = 1e9; for (let f = top; f < Math.min(b.nf, top + 120); f++) { const y = sm(lh, f)[1]; if (y < low) { low = y; imp = f; } }
    addrF = Math.max(10, top - 190 > 10 ? 40 : 15);
    const a0 = sm(lh, addrF); for (let f = top; f > addrF; f--) if (len(sub(sm(lh, f), a0)) < 0.25) { A = f; break; }
    let hi = -1e9; for (let f = imp; f < b.nf; f++) { const y = sm(lh, f)[1]; if (y > hi) { hi = y; fin = f; } }
    fin = Math.min(b.nf - 1, fin + 6);
  } else {
    // a putt: the hands go back along the target line, then through; find the extremes of that travel
    addrF = cfg.addr || 40; const a0 = sm(lh, addrF); const along = f => { const p = sub(sm(lh, f), a0); return p; };
    cfg._along = along;
  }

  // ---- facing: the stance line at address (trail foot to lead foot) becomes +X, the golfer faces +Z ----
  const Fa = b.frame(addrF), lf = sp(Fa, 'LeftFoot'), rf = sp(Fa, 'RightFoot');
  const tdir = norm([lf[0] - rf[0], 0, lf[2] - rf[2]]), yaw = Math.atan2(tdir[2], tdir[0]), Yq = Q.axis([0, 1, 0], yaw);     // rotating by yaw about Y takes tdir to +X
  const Os = [(lf[0] + rf[0]) / 2, (lf[1] + rf[1]) / 2 - P0('foot_l')[1] / k, (lf[2] + rf[2]) / 2];
  const toT = p => mul(Q.rot(Yq, sub(p, Os)), k);
  if (cfg.kind === 'putt') {
    let bk = 0, th = 0, fb = addrF, ft = addrF; for (let f = addrF; f < b.nf; f++) { const x = Q.rot(Yq, cfg._along(f))[0]; if (x < bk) { bk = x; fb = f; } }
    for (let f = fb; f < b.nf; f++) { const x = Q.rot(Yq, cfg._along(f))[0]; if (x > th) { th = x; ft = f; } }
    top = fb; fin = ft; for (let f = fb; f > addrF; f--) if (Math.abs(Q.rot(Yq, cfg._along(f))[0]) < 0.06) { A = f; break; }
    for (let f = fb; f < ft; f++) if (Q.rot(Yq, cfg._along(f))[0] >= 0) { imp = f; break; }
  }

  const hipRestLocal = Q.rot(Q.inv(Q0('pelvis')), sub(mid(P0('thigh_l'), P0('thigh_r')), P0('pelvis')));
  const locOf = (parent, child) => Q.rot(Q.inv(Q0(parent)), sub(P0(child), P0(parent)));       // rest offset of child in parent's frame
  const restDirLocal = (bone, child) => norm(locOf(bone, child));

  // ---- solve one frame: world rotation of every mapped bone, pelvis position, joints ----
  function solve(f) {
    const F = b.frame(f), W = {}, D = n => Q.mul(Yq, Q.mul(F.rot[sixOf[n]], Q.inv(T0.rot[sixOf[n]])));
    const base = n => Q.mul(D(n), Q.mul(Cfix[n], Q0(n)));
    BONES.forEach(n => { W[n] = base(n); });
    const hipMid = toT(mid(sp(F, 'LeftUpLeg'), sp(F, 'RightUpLeg'))), pel = sub(hipMid, Q.rot(W.pelvis, hipRestLocal));
    const J = { pelvis: pel };
    const fk = (parent, child) => add(J[parent], Q.rot(W[parent], locOf(parent, child)));
    const aimAt = (bone, child, from, to) => { const c = Q.rot(W[bone], restDirLocal(bone, child)); W[bone] = Q.norm(Q.mul(Q.fromTo(c, norm(sub(to, from))), W[bone])); };
    // legs
    [['l', 'Left'], ['r', 'Right']].forEach(([s, Sd]) => {
      const H = fk('pelvis', 'thigh_' + s); J['thigh_' + s] = H;
      let Aw = toT(sp(F, Sd + 'Foot')); Aw[1] = Math.max(Aw[1], P0('foot_l')[1] * 0.98);
      const pole = Q.rot(Yq, sub(sp(F, Sd + 'Leg'), sp(F, Sd + 'UpLeg'))), r = ik2(H, Aw, lenT('thigh_l', 'calf_l'), lenT('calf_l', 'foot_l'), pole);
      aimAt('thigh_' + s, 'calf_' + s, H, r.J); aimAt('calf_' + s, 'foot_' + s, r.J, r.T); J['calf_' + s] = r.J; J['foot_' + s] = r.T;
      // keep the sole on or above the ground: if the toe joint would sink, tip the foot up
      const ballP = add(r.T, Q.rot(W['foot_' + s], locOf('foot_' + s, 'ball_' + s))), want = P0('ball_l')[1];
      if (ballP[1] < want) { const tgt = [ballP[0], want, ballP[2]]; const c = norm(sub(ballP, r.T)), d2 = norm(sub(tgt, r.T)); W['foot_' + s] = Q.norm(Q.mul(Q.fromTo(c, d2), W['foot_' + s])); if (dot(Q.rot(W['ball_' + s], [0, 0, 1]), [0, 1, 0]) !== 0) W['ball_' + s] = Q.norm(Q.mul(Q.fromTo(c, d2), W['ball_' + s])); }
    });
    // spine, neck, head, clavicles
    J.spine_01 = fk('pelvis', 'spine_01'); J.spine_02 = fk('spine_01', 'spine_02'); J.spine_03 = fk('spine_02', 'spine_03'); J.neck_01 = fk('spine_03', 'neck_01'); J.Head = fk('neck_01', 'Head');
    J.clavicle_l = fk('spine_03', 'clavicle_l'); J.clavicle_r = fk('spine_03', 'clavicle_r'); J.upperarm_l = fk('clavicle_l', 'upperarm_l'); J.upperarm_r = fk('clavicle_r', 'upperarm_r');
    // arms: wrists keep their place relative to the shoulders, scaled to this figure's arm length
    const sMidS = mid(sp(F, 'LeftArm'), sp(F, 'RightArm')), sMidT = mid(J.upperarm_l, J.upperarm_r);
    const wT = n => add(sMidT, mul(Q.rot(Yq, sub(sp(F, n), sMidS)), ka));
    let wl = wT('LeftHand'), wr = wT('RightHand');
    // if either arm cannot reach, move both hands together by the shortfall
    [['l', wl], ['r', wr]].forEach(([s, w]) => { const dv = sub(w, J['upperarm_' + s]), d = len(dv), mx = armT * 0.997; if (d > mx) { const sh = mul(norm(dv), mx - d); wl = add(wl, sh); wr = add(wr, sh); } });
    const arm = (s, Sd, w) => { const Sh = J['upperarm_' + s], pole = Q.rot(Yq, sub(sp(F, Sd + 'ForeArm'), sp(F, Sd + 'Arm'))), r = ik2(Sh, w, lenT('upperarm_l', 'lowerarm_l'), lenT('lowerarm_l', 'hand_l'), pole);
      aimAt('upperarm_' + s, 'lowerarm_' + s, Sh, r.J); aimAt('lowerarm_' + s, 'hand_' + s, r.J, r.T); J['lowerarm_' + s] = r.J; J['hand_' + s] = r.T; };
    arm('l', 'Left', wl); J._wrRaw = wr; J._armR = () => arm('r', 'Right', J._wr);
    return { W, J, F };
  }

  // ---- club and grip ----
  // The club is not in the capture. It is kept in one plane (through the ball, fitted to the path of the lead wrist), turning with the lead
  // arm plus a wrist hinge: set on the way back, held into the downswing, released at the ball, and re-set the other way in the follow-through.
  // Both hands are then placed on the grip from the club's own frame: palms facing each other across the shaft, thumbs down it.
  const f0 = Math.max(1, A - 2), f1 = fin, sol = [];
  for (let f = f0; f <= f1; f++) sol.push(solve(f));
  const at0 = f => sol[clamp(f - f0, 0, sol.length - 1)];
  const w0 = at0(A).J.hand_l, hgt = w0[1] - 0.02, reach = Math.sqrt(Math.max(0.01, cfg.clubLen * cfg.clubLen - hgt * hgt - cfg.ballX * cfg.ballX));
  let ball = [w0[0] + cfg.ballX, 0.02, w0[2] + reach]; const u0 = norm(sub(ball, w0));
  // plane through the ball that best holds the wrist's path (smallest eigenvector of the scatter about the ball)
  let nrm;
  { const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (let f = A; f <= (cfg.kind === 'swing' ? imp : fin); f++) { const p = sub(at0(f).J.hand_l, ball); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += p[i] * p[j]; }
    const inv3 = m => { const [a, b2, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2], A2 = e * i - f * h, B2 = -(d * i - f * g), C2 = d * h - e * g, det = a * A2 + b2 * B2 + c * C2; return [[A2 / det, -(b2 * i - c * h) / det, (b2 * f - c * e) / det], [B2 / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C2 / det, -(a * h - b2 * g) / det, (a * e - b2 * d) / det]]; };
    for (let i = 0; i < 3; i++) M[i][i] += 1e-9; const Mi = inv3(M); let v = [0.3, 0.5, 0.8];
    for (let it = 0; it < 200; it++) v = norm([Mi[0][0] * v[0] + Mi[0][1] * v[1] + Mi[0][2] * v[2], Mi[1][0] * v[0] + Mi[1][1] * v[1] + Mi[1][2] * v[2], Mi[2][0] * v[0] + Mi[2][1] * v[1] + Mi[2][2] * v[2]]);
    nrm = v; }
  let e1 = norm(sub(u0, mul(nrm, dot(u0, nrm)))), e2 = cross(nrm, e1);
  const angOf = v => Math.atan2(dot(v, e2), dot(v, e1));
  // the backswing must turn the positive way
  { const probe = at0(Math.round(A + (top - A) * 0.5)), a = sub(probe.J.hand_l, probe.J.upperarm_l), a0 = sub(at0(A).J.hand_l, at0(A).J.upperarm_l); let d = angOf(a) - angOf(a0); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; if (d < 0) { nrm = mul(nrm, -1); e2 = mul(e2, -1); } }
  const psiArm = []; { let pa = null; const un = (x, prev) => { if (prev === null) return x; while (x - prev > Math.PI) x -= 2 * Math.PI; while (x - prev < -Math.PI) x += 2 * Math.PI; return x; };
    sol.forEach(s => { pa = un(angOf(sub(s.J.hand_l, s.J.upperarm_l)), pa); psiArm.push(pa); }); }
  const dA = -psiArm[A - f0], impErr = psiArm[imp - f0] + dA;
  const hinge = f => {
    if (cfg.kind !== 'swing') return 0;
    if (f <= A) return 0;
    if (f <= top) return cfg.hingeTop * sstep(0.1, 0.9, (f - A) / (top - A));
    if (f <= imp) { const t = (f - top) / (imp - top); return cfg.hingeTop * (1 - Math.pow(sstep(0.38, 1.0, t), 1.3)); }
    return -cfg.hingeFin * sstep(0.02, 0.75, (f - imp) / (fin - imp));
  };
  // the head must meet the ball: take out whatever angle the arms are off by at impact, eased in and out around it
  const fixImp = f => f <= top ? 0 : f <= imp ? -impErr * sstep(0.35, 1, (f - top) / (imp - top)) : -impErr * (1 - sstep(0, 0.6, (f - imp) / (fin - imp)));
  const basisQ = (x, y, z) => { const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2], tr = m00 + m11 + m22; let q;
    if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / S, (m02 - m20) / S, (m10 - m01) / S, 0.25 * S]; }
    else if (m00 > m11 && m00 > m22) { const S = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [0.25 * S, (m01 + m10) / S, (m02 + m20) / S, (m21 - m12) / S]; }
    else if (m11 > m22) { const S = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / S, 0.25 * S, (m12 + m21) / S, (m02 - m20) / S]; }
    else { const S = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / S, (m12 + m21) / S, 0.25 * S, (m10 - m01) / S]; }
    return Q.norm(q); };
  const BETA = (cfg.gripAngle || 62) * Math.PI / 180, raw = [];
  sol.forEach((s, i) => {
    const f = f0 + i, psi = psiArm[i] + dA + hinge(f) + (f > A ? fixImp(f) : 0);
    const u = norm(add(mul(e1, Math.cos(psi)), mul(e2, Math.sin(psi)))), t = norm(add(mul(e1, -Math.sin(psi)), mul(e2, Math.cos(psi))));
    // hand frame: fingers run across the shaft (and a little down it), palm of the lead hand faces back along the swing, the trail palm faces it
    const Yh = norm(add(mul(nrm, Math.sin(BETA)), mul(u, Math.cos(BETA)))), Zh = cross(t, Yh);
    const G = add(add(s.J.hand_l, mul(Yh, 0.075)), mul(t, 0.022));
    s.J._wr = add(add(s.J.hand_l, mul(u, 0.072)), mul(t, 0.044)); s.J._armR();
    const hq = basisQ(t, Yh, Zh);
    // share the wrist's twist with the forearm so the wrist does not wring
    ['l', 'r'].forEach(sd => { const fq = s.W['lowerarm_' + sd], h0 = Q.mul(fq, Q.mul(Q.inv(Q0('lowerarm_' + sd)), Q0('hand_' + sd))), d = Q.mul(hq, Q.inv(h0)), ax = norm(sub(s.J['hand_' + sd], s.J['lowerarm_' + sd])), pr = dot([d[0], d[1], d[2]], ax);
      let tw = Q.norm([ax[0] * pr, ax[1] * pr, ax[2] * pr, d[3]]); if (tw[3] < 0) tw = tw.map(v => -v); tw = Q.slerp([0, 0, 0, 1], tw, 0.65);
      s.W['lowerarm_' + sd] = Q.norm(Q.mul(tw, fq)); s.W['hand_' + sd] = hq; });
    const loc = {}; BONES.forEach(n => { const p = sk[tix[n]].parent, pn = sk[p].name, pq = s.W[pn] || R.wq[p]; loc[n] = Q.norm(Q.mul(Q.inv(pq), s.W[n])); });
    raw.push({ loc, pel: Q.rot(Q.inv(R.wq[R.ix('root')]), s.J.pelvis), G, u, side: nrm });
  });
  // the ball sits where the club points at address; the club is as long as that takes
  { const g = raw[A - f0], L = (g.G[1] - 0.02) / -g.u[1]; ball = add(g.G, mul(g.u, L)); cfg._len = L; }
  // lookup tables: which frame has the lead arm a given fraction of the way round, going back and coming down (so the meter can drive the
  // swing by how far round it is, and a part swing comes down through the same places it went up)
  const lutOf = (fa, fb) => { const out = [], dir = fb > fa ? 1 : -1, p0 = psiArm[fa - f0], p1 = psiArm[fb - f0]; let f = fa;
    for (let kk = 0; kk <= 32; kk++) { const tg = p0 + (p1 - p0) * kk / 32; while (f !== fb && (psiArm[f + dir - f0] - tg) * Math.sign(p1 - p0) < 0) f += dir;
      const pa = psiArm[f - f0], pb = psiArm[clamp(f + dir, Math.min(fa, fb), Math.max(fa, fb)) - f0], fr = Math.abs(pb - pa) > 1e-6 ? clamp((tg - pa) / (pb - pa), 0, 1) : 0; out.push(f + dir * fr); }
    return out; };
  const timeLut = (fa, fb) => { const out = []; for (let kk = 0; kk <= 32; kk++) out.push(fa + (fb - fa) * kk / 32); return out; };
  const lutB = cfg.kind === 'swing' ? lutOf(A, top) : timeLut(A, top), lutD = cfg.kind === 'swing' ? lutOf(imp, top) : timeLut(imp, top);
  // smooth: quaternions kept in one hemisphere through time, then a small moving average
  const N = raw.length, wts = [1, 3, 5, 3, 1];
  BONES.forEach(n => { for (let i = 1; i < N; i++) { const a = raw[i - 1].loc[n], c = raw[i].loc[n]; if (a[0] * c[0] + a[1] * c[1] + a[2] * c[2] + a[3] * c[3] < 0) raw[i].loc[n] = c.map(v => -v); } });
  const avg = (get, i, nrm) => { let s = null, w = 0; for (let j = -2; j <= 2; j++) { const q = get(raw[clamp(i + j, 0, N - 1)]), ww = wts[j + 2]; s = s ? s.map((v, x) => v + q[x] * ww) : q.map(v => v * ww); w += ww; } s = s.map(v => v / w); if (nrm) { const l = Math.hypot(...s); s = s.map(v => v / l); } return s; };
  const step = cfg.step || 3, frames = [];
  for (let i = 0; i < N; i += step) frames.push({ q: BONES.map(n => avg(r => r.loc[n], i, true)), pel: avg(r => r.pel, i), G: avg(r => r.G, i), u: avg(r => r.u, i, true), side: avg(r => r.side, i, true) });
  const at = f => (f - f0) / step;
  return { kind: cfg.kind, fps: 120 / step, frames, A: at(A), top: at(top), imp: at(imp), fin: Math.min(frames.length - 1, at(fin)), lutB: lutB.map(at), lutD: lutD.map(at), ball, clubLen: cfg._len, src: { A, top, imp, fin, f0, yaw: +yaw.toFixed(3), impErr: +impErr.toFixed(3), n: nrm.map(v => +v.toFixed(2)) } };
}

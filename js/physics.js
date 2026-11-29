/* Ball physics. Units: yards and seconds throughout.
   Flight uses drag and Magnus lift from backspin, with a tilted spin axis for draw and fade. */
(function (root) {
  'use strict';
  const G = 10.73;            // gravity, yd/s^2
  const YD = 0.9144;          // metres per yard
  // 0.5 * air density * ball area / ball mass, converted to per-yard
  const KA = 0.5 * 1.225 * 0.001432 / 0.04593 * YD;

  // Per-surface behaviour: e = bounce restitution, f = forward speed kept on a bounce,
  // roll = rolling deceleration (yd/s^2), spin = how strongly backspin bites on landing; vt, vs = skid drag on a fast-running ball (stepRoll).
  const SURF = {
    tee:     { e: 0.36, f: 0.60, roll: 3.4,  spin: 0.00030, vt: 11, vs: 3.5 },
    fairway: { e: 0.36, f: 0.60, roll: 3.4,  spin: 0.00045, vt: 11, vs: 3.5 },
    semi:    { e: 0.30, f: 0.50, roll: 5.5,  spin: 0.00030, vt: 11, vs: 3.5 },
    fringe:  { e: 0.33, f: 0.58, roll: 2.0,  spin: 0.00060, vt: 3, vs: 1.2 },
    green:   { e: 0.28, f: 0.50, roll: 0.62, spin: 0.00078, vt: 3, vs: 1.2 },
    rough:   { e: 0.20, f: 0.38, roll: 9.0,  spin: 0.00015, vt: 11, vs: 3.5 },
    straw:   { e: 0.22, f: 0.45, roll: 7.0,  spin: 0.00010 },
    bunker:  { e: 0.04, f: 0.12, roll: 24.0, spin: 0 },
    ob:      { e: 0.20, f: 0.38, roll: 9.0,  spin: 0 },
    water:   { e: 0, f: 0, roll: 50, spin: 0 }
  };

  function aero(rpm, s) {
    if (s < 0.5) return { cd: 0.25, cl: 0 };
    const S = Math.min(0.35, (rpm * 0.10472 * 0.02134) / (s * YD)); // spin ratio
    return { cd: 0.21 + 0.32 * S, cl: Math.max(0, 1.99 * S - 3.25 * S * S) };
  }

  // b: {x,y,z,vx,vy,vz,spin(rpm),tilt(rad, + curves right)}; wind: {x,y} in yd/s
  // World scale: 1 on Earth. On the Moon gravity and the air's grip both scale down by the same factor, so a shot keeps
  // its familiar shape but flies 1/k times as far and hangs 1/k times as long.
  let gk = 1;
  function setGravity(k) { gk = k; }
  function stepFlight(b, wind, dt) {
    const rx = b.vx - wind.x, ry = b.vy - wind.y, rz = b.vz;
    const s = Math.hypot(rx, ry, rz);
    const a = aero(b.spin, s), ka = KA * gk;
    let ax = -ka * a.cd * s * rx, ay = -ka * a.cd * s * ry, az = -G * gk - ka * a.cd * s * rz;
    const hh = Math.hypot(rx, ry);
    if (hh > 0.01 && s > 0.01) {
      const Rx = ry / hh, Ry = -rx / hh;               // unit vector to the right of travel
      const ux = rx / s, uy = ry / s, uz = rz / s;
      const lx = Ry * uz, ly = -Rx * uz, lz = Rx * uy - Ry * ux; // pure backspin lift direction
      const ct = Math.cos(b.tilt), st = Math.sin(b.tilt);
      const L = ka * a.cl * s * s;
      ax += L * (ct * lx + st * Rx);
      ay += L * (ct * ly + st * Ry);
      az += L * ct * lz;
    }
    b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.spin *= Math.exp(-dt / 22);
  }

  // Ball meets the ground. Returns true if it is now rolling.
  // Landing on the ground. n is the ground's unit normal {x, y, z} at the landing point (27 Nov: the ball used to bounce as if the ground
  // were flat, so it kicked straight on whatever the slope). The impact is now worked out against the surface itself: the part of the
  // velocity into the ground is reversed and damped by the surface's restitution (e), and the part along the surface is checked by friction
  // and spin (the f, spin and bite rules below), then the two are put back together. So a ball pitching into an upslope comes down more
  // steeply against it, checks harder and pops up and back; one pitching on a downslope skids and kicks forward and low; and a side slope
  // kicks it sideways, down the hill. On flat ground n is straight up and nothing changes.
  function bounce(b, surf, allowSpinBack, n) {
    if (!n) n = { x: 0, y: 0, z: 1 };
    const vn = b.vx * n.x + b.vy * n.y + b.vz * n.z;                 // speed into the surface (negative when coming down onto it)
    let tx = b.vx - vn * n.x, ty = b.vy - vn * n.y, tz = b.vz - vn * n.z;  // velocity along the surface
    const vh = Math.hypot(tx, ty, tz);
    if (vh > 1e-6) {
      // Backspin always pulls against the direction the shot was struck (b.sdx, b.sdy), not against wherever the ball happens to be moving,
      // so a ball already checking back keeps coming back. The struck direction is laid onto the slope.
      let sx, sy, sz;
      if (b.sdx !== undefined) { const d = b.sdx * n.x + b.sdy * n.y; sx = b.sdx - d * n.x; sy = b.sdy - d * n.y; sz = -d * n.z; const L = Math.hypot(sx, sy, sz) || 1; sx /= L; sy /= L; sz /= L; }
      else { sx = tx / vh; sy = ty / vh; sz = tz / vh; }
      // Only a steep, high-spinning wedge can spin back (17 Nov: flatter shots still zipped back). Every landing still checks
      // with its full backspin, but how far it may run backwards needs all three: descent from 30 degrees (none) to 42 (full), spin on
      // landing from 5,000 rpm (none) to 8,000 (full), and the club (b.sbk, set in fire(): wedges 1 or 0.8, 9 iron 0.4, 8 iron 0.15,
      // longer clubs 0). Mid and long irons, punches and pitches stop instead of running backwards, however much spin is dialled in.
      // The descent is now measured against the slope, not the horizontal.
      const desc = Math.atan2(Math.max(0, -vn), vh) * 180 / Math.PI;
      const grip = Math.min(1, Math.max(0, (desc - 30) / 12)) * Math.min(1, Math.max(0, (b.spin - 5000) / 3000)) * (b.sbk === undefined ? 1 : b.sbk);
      tx *= surf.f; ty *= surf.f; tz *= surf.f;
      const along = tx * sx + ty * sy + tz * sz;
      // A low landing skids before the spin can bite (19 Nov: lower-flighted shots still checked too hard), so the check scales
      // with how steeply the ball comes down: full from 40 degrees, two-thirds at 30, a third at 20, never below a quarter.
      // A slow ball grips whatever its angle (19 Nov: short pitches that landed on a raised or falling green came in flat, barely
      // checked and ran 25 yd or more), so below 18 yd/s along the ground the check comes back in: full by 10 yd/s. Full shots land faster
      // than that, so the low-flight rule above still applies to them.
      const bite = Math.min(1, Math.max(0.25, (desc - 10) / 30, (18 - vh) / 8));
      let na = along - b.spin * surf.spin * bite;
      na = Math.max(na, allowSpinBack ? -1.3 * grip : Math.min(along, 0.15));
      tx += (na - along) * sx; ty += (na - along) * sy; tz += (na - along) * sz;
    }
    const out = -vn * surf.e;                                          // rebound speed away from the surface
    b.spin *= 0.5;
    if (out < 1.3) {                                                   // too little to leave the ground: it rolls on along the slope
      b.vx = tx; b.vy = ty; b.vz = 0;
      return true;
    }
    b.vx = tx + out * n.x; b.vy = ty + out * n.y; b.vz = tz + out * n.z;
    return false;
  }

  // Rolling on the ground. slope = downhill acceleration {x,y}. Returns true when stopped.
  function stepRoll(b, surf, slope, dt) {
    const v = Math.hypot(b.vx, b.vy);
    let ax = slope.x, ay = slope.y;
    // A ball still running fast skids and hops over the grass rather than rolling cleanly, so it slows much harder (19 Nov: a ball
    // that kicked forward off a downhill bounce could run on for 150 yd or more). Above vt yd/s the drag rises with the square of the excess;
    // below it nothing changes, so putts, chips and ordinary run-outs roll exactly as before.
    let rk = 1; if (surf.vt && v > surf.vt) { const ex = (v - surf.vt) / surf.vs; rk = 1 + ex * ex; }
    // Backspin left over from the landing keeps biting for the first moments of the roll (19 Nov: pitches that landed with plenty of
    // spin still rolled out like chips): up to 2.2 yd/s^2 extra while it lasts, the spin wearing off at 5,000 rpm a second. Putts carry no
    // spin and their surface has no vt, so they're untouched.
    let bk = 0; if (surf.vt && b.spin > 300) { bk = 2.2 * Math.min(1, b.spin / 4000); b.spin = Math.max(0, b.spin - 5000 * dt); }
    if (v > 1e-4) { ax -= (surf.roll * rk + bk) * b.vx / v; ay -= (surf.roll * rk + bk) * b.vy / v; }
    const ovx = b.vx, ovy = b.vy;
    b.vx += ax * dt; b.vy += ay * dt;
    const nv = Math.hypot(b.vx, b.vy);
    if (nv < 0.05 || (v < 0.3 && (b.vx * ovx + b.vy * ovy) <= 0)) {
      b.vx = 0; b.vy = 0; return true;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    return false;
  }

  // Still-air carry for a given launch.
  function carryFor(speed, launchDeg, spin) {
    const la = launchDeg * Math.PI / 180;
    const b = { x: 0, y: 0, z: 0, vx: 0, vy: speed * Math.cos(la), vz: speed * Math.sin(la), spin: spin, tilt: 0 };
    const w = { x: 0, y: 0 };
    let t = 0, apex = 0;
    while (t < 20) {
      stepFlight(b, w, 1 / 120); t += 1 / 120;
      if (b.z > apex) apex = b.z;
      if (b.z <= 0) break;
    }
    return { carry: b.y, time: t, apex: apex, vh: b.vy, vz: b.vz };
  }

  // Launch speed needed for a target still-air carry.
  function solveSpeed(carry, launchDeg, spin) {
    let lo = 2, hi = 130;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (carryFor(mid, launchDeg, spin).carry < carry) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  root.Physics = { G, SURF, setGravity, stepFlight, bounce, stepRoll, carryFor, solveSpeed };
})(typeof window !== 'undefined' ? window : globalThis);

/* Course data and geometry. Each hole is laid out in yards with the tee at (0,0) and play heading up the +y axis. */
(function (root) {
  'use strict';
  const G = 10.73;

  // fw: list of fairway polylines; green: [x,y,rx,ry,rot]; slope: [fallX, fallY, saddle] as gradients;
  // bunkers / water: [x,y,rx,ry,rot]; pin: offset from green centre.
  const RAW = [
    { name: 'First Light', par: 4, fwW: 38,
      fw: [[[0, 70], [0, 250], [8, 345]]],
      green: [10, 372, 15, 13, 0], slope: [0.012, -0.016, 0.006], pin: [3, 2],
      bunkers: [[26, 240, 9, 14, 0.2], [-13, 370, 6, 10, 0], [32, 384, 8, 6, 0.5]], water: [] },
    { name: 'The Pond', par: 3, fwW: 22,
      fw: [[[0, 130], [0, 140]]],
      green: [0, 158, 14, 16, 0], slope: [-0.014, -0.02, 0.008], pin: [-3, 4],
      bunkers: [[24, 158, 7, 11, 0], [-22, 168, 6, 8, 0.4]], water: [[0, 92, 42, 27, 0]] },
    { name: 'Long Reach', par: 5, fwW: 40,
      fw: [[[0, 70], [0, 240], [40, 400], [70, 498]]],
      green: [75, 525, 14, 15, 0.3], slope: [0.018, 0.008, 0.01], pin: [-4, -3],
      bunkers: [[-27, 250, 8, 14, 0], [97, 522, 7, 10, 0], [56, 537, 7, 6, 0.6]], water: [[62, 290, 22, 42, 0.15]] },
    { name: 'Left Hook', par: 4, fwW: 36,
      fw: [[[0, 70], [0, 230], [-50, 330], [-60, 388]]],
      green: [-62, 415, 13, 15, 0], slope: [-0.02, 0.006, 0.007], pin: [2, 5],
      bunkers: [[22, 246, 9, 12, 0], [-40, 258, 8, 10, 0.5], [-83, 412, 6, 10, 0], [-41, 423, 6, 8, 0]], water: [] },
    { name: 'Waterside', par: 4, fwW: 34,
      fw: [[[0, 70], [5, 200], [0, 314]]],
      green: [0, 340, 13, 13, 0], slope: [-0.022, -0.008, 0.006], pin: [-4, 0],
      bunkers: [[28, 298, 8, 12, 0], [23, 345, 6, 8, 0]], water: [[-50, 205, 22, 112, 0]] },
    { name: 'The Plateau', par: 3, fwW: 22,
      fw: [[[0, 148], [0, 160]]],
      green: [0, 195, 16, 14, 0], slope: [0.01, -0.024, 0.01], pin: [5, 3],
      bunkers: [[-24, 190, 7, 10, 0], [22, 206, 7, 7, 0], [0, 173, 10, 5, 0]], water: [] },
    { name: 'The Gauntlet', par: 4, fwW: 34,
      fw: [[[0, 70], [-8, 260], [0, 412]]],
      green: [0, 440, 14, 16, 0], slope: [0.016, -0.014, 0.008], pin: [-3, -5],
      bunkers: [[19, 255, 8, 13, 0], [-35, 276, 7, 12, 0], [-22, 436, 6, 10, 0], [23, 446, 7, 9, 0]], water: [] },
    { name: 'Creek Crossing', par: 5, fwW: 38,
      fw: [[[0, 70], [0, 248]], [[8, 294], [-30, 430], [-20, 534]]],
      green: [-18, 560, 15, 14, 0], slope: [0.008, -0.02, 0.012], pin: [4, -2],
      bunkers: [[2, 440, 8, 12, 0], [-41, 558, 7, 10, 0], [5, 566, 7, 8, 0]], water: [[0, 271, 78, 9, 0.05]] },
    { name: 'Homeward', par: 4, fwW: 36,
      fw: [[[0, 70], [0, 220], [45, 310], [55, 370]]],
      green: [58, 398, 14, 15, 0], slope: [0.022, -0.006, 0.006], pin: [-2, 4],
      bunkers: [[-24, 226, 8, 12, 0], [37, 405, 5, 9, 0]], water: [[88, 402, 15, 24, 0]] },
    { name: 'The Turn', par: 4, fwW: 36,
      fw: [[[0, 70], [5, 240], [30, 360]]],
      green: [36, 392, 14, 14, 0], slope: [-0.015, 0.012, 0.007], pin: [3, -3],
      bunkers: [[-22, 250, 8, 12, 0], [37, 264, 7, 11, 0], [15, 396, 6, 9, 0], [57, 386, 6, 8, 0]], water: [] },
    { name: 'The Narrows', par: 4, fwW: 28,
      fw: [[[0, 70], [0, 200], [-10, 325]]],
      green: [-12, 358, 12, 13, 0], slope: [0.016, -0.012, 0.006], pin: [-2, 3],
      bunkers: [[-31, 300, 7, 11, 0], [7, 362, 6, 8, 0]], water: [[35, 230, 12, 60, 0]] },
    { name: 'The Island', par: 3, fwW: 22,
      fw: [[[0, 92], [0, 98]]],
      green: [0, 142, 13, 13, 0], slope: [0.014, 0.014, 0.006], pin: [-2, 3],
      bunkers: [], water: [[0, 141, 36, 31, 0]] },
    { name: 'Marathon', par: 5, fwW: 38,
      fw: [[[0, 70], [-10, 260], [20, 430], [10, 555]]],
      green: [8, 585, 15, 14, 0], slope: [-0.01, -0.02, 0.01], pin: [-4, 2],
      bunkers: [[17, 255, 8, 13, 0], [-9, 440, 8, 12, 0], [31, 580, 6, 10, 0], [-14, 592, 6, 8, 0]], water: [] },
    { name: 'Split Decision', par: 4, fwW: 44,
      fw: [[[0, 70], [0, 300]]],
      green: [0, 330, 12, 12, 0], slope: [0.02, 0.01, 0.008], pin: [3, -4],
      bunkers: [[0, 235, 7, 10, 0], [-31, 285, 7, 10, 0], [22, 335, 6, 9, 0]], water: [[46, 300, 14, 30, 0]] },
    { name: 'Long Iron', par: 3, fwW: 24,
      fw: [[[0, 160], [0, 185]]],
      green: [0, 215, 17, 15, 0], slope: [-0.012, -0.018, 0.008], pin: [-5, -3],
      bunkers: [[-27, 212, 7, 12, 0], [26, 220, 7, 9, 0]], water: [] },
    { name: 'Boomerang', par: 4, fwW: 36,
      fw: [[[0, 70], [0, 235], [60, 300], [110, 330]]],
      green: [138, 342, 14, 13, 0.3], slope: [0.015, -0.015, 0.007], pin: [-3, 2],
      bunkers: [[-4, 270, 10, 8, 0], [42, 248, 8, 8, 0], [140, 363, 8, 5, 0], [124, 318, 5, 7, 0]], water: [] },
    { name: 'Lakeside', par: 4, fwW: 34,
      fw: [[[0, 70], [8, 230], [0, 375]]],
      green: [-4, 405, 14, 14, 0], slope: [-0.022, 0.004, 0.006], pin: [-5, 1],
      bunkers: [[32, 245, 8, 12, 0], [17, 410, 6, 9, 0]], water: [[-50, 320, 22, 75, 0]] },
    { name: 'The Last', par: 5, fwW: 40,
      fw: [[[0, 70], [0, 250], [-25, 400], [-25, 470]]],
      green: [-25, 540, 16, 14, 0], slope: [0.01, -0.022, 0.01], pin: [4, 3],
      bunkers: [[23, 255, 8, 13, 0], [-53, 395, 8, 12, 0], [-51, 542, 6, 10, 0], [1, 548, 6, 8, 0]], water: [[-25, 502, 34, 10, 0]] }
  ];

  // Look and feel of each course: trees, terrain, wind, firmness and colours.
  const STYLES = {
    park: { leafy: true, elev: 5, trees: 380, treeR: [3.5, 3.5], treeH: [9, 10], hill: 1.5, wave: 1, windAdd: 0, firm: 1, tree: 'round', hue: 0.27,
      col: { outer: '#2c5f2b', rough: '#3d7d35', cut: '#479039', fw: '#5cab4a', fringe: '#63b34f', green: '#7fd164', far: 0x2f5f2c, fog: 0xcfe2ec, mini: '#1f5226' } },
    links: { elev: 3, trees: 40, treeR: [1.6, 1.8], treeH: [1.6, 1.4], hill: 1.3, wave: 0.55, windAdd: 8, firm: 0.7, tree: 'round', hue: 0.2, sea: true,
      col: { outer: '#cdbf8a', rough: '#8f9b52', cut: '#7da04c', fw: '#6fae52', fringe: '#6cb354', green: '#86d268', far: 0x3d6e8c, fog: 0xd3dde2, mini: '#56682c' } },
    alpine: { elev: 14, trees: 460, treeR: [2.4, 2.2], treeH: [13, 11], hill: 3.2, wave: 1.4, windAdd: 0, firm: 1, tree: 'pine', hue: 0.33, peaks: true,
      col: { outer: '#234d2b', rough: '#33703a', cut: '#3f8840', fw: '#55a34a', fringe: '#5fb050', green: '#7ccd63', far: 0x234a29, fog: 0xc3d6e6, mini: '#143a1f' } },
    desert: { elev: 7, trees: 110, treeR: [1.4, 1.8], treeH: [1.5, 1.8], hill: 1.9, wave: 0.8, windAdd: 2, firm: 0.8, tree: 'round', hue: 0.21,
      col: { outer: '#c39a63', rough: '#b98f58', cut: '#7d9a4a', fw: '#5fae4d', fringe: '#62b351', green: '#80d466', far: 0xb58c58, fog: 0xead9bf, mini: '#6f7a3a' } },
    tropic: { elev: 3, trees: 300, treeR: [2.6, 1.2], treeH: [11, 7], hill: 1.2, wave: 1, windAdd: 3, firm: 1, tree: 'palm', hue: 0.29, sea: true, canopy: 0.8,
      col: { outer: '#e4d6a4', rough: '#2f8a3a', cut: '#3d9a40', fw: '#52b54c', fringe: '#5cbc52', green: '#7fdc68', far: 0x2a8ea6, fog: 0xcfe8ee, mini: '#1c6a2c' } },
    heath: { elev: 6, trees: 170, treeR: [2.2, 2], treeH: [9, 9], hill: 1.6, wave: 0.9, windAdd: 1, firm: 0.85, tree: 'pine', hue: 0.3,
      col: { outer: '#5d4a52', rough: '#7d6079', cut: '#6f8a4a', fw: '#62a84c', fringe: '#66b04f', green: '#82d267', far: 0x5a4a55, fog: 0xd6dce0, mini: '#243f27' } },
    // The four major venues.
    azalea: { elev: 12, trees: 420, treeR: [2.2, 1.8], treeH: [17, 9], hill: 2.4, wave: 1.3, windAdd: -1, firm: 1, tree: 'pine', hue: 0.32, straw: true, semiW: 9, canopy: 0.45,
      bloom: { n: 26, cols: [0xe8508f, 0xf2a6c8, 0xffffff, 0xc2185b, 0xff7aa8], r: [1.6, 2.6], h: [1.3, 2.2] },
      col: { outer: '#2f6229', rough: '#3e8135', cut: '#4f9a3f', straw: '#8a5e36', fw: '#56b048', fringe: '#5fba4e', green: '#86da68', far: 0x24502c, fog: 0xd4e4ec, mini: '#1d4a24' } },
    royal: { elev: 3, trees: 20, treeR: [1.4, 1.2], treeH: [1.4, 1.0], hill: 1.6, wave: 0.45, windAdd: 14, firm: 0.62, tree: 'round', hue: 0.18, sea: true, potDepth: 1.15,
      bloom: { n: 40, cols: [0xf2c200, 0xe6b800, 0x5c7a2a, 0xd9a400], r: [1.8, 3.2], h: [1.0, 1.7] },
      col: { outer: '#c9b98a', rough: '#9c9a58', cut: '#86a050', fw: '#79ab53', fringe: '#72b055', green: '#8acf69', far: 0x35627e, fog: 0xc8d2d8, mini: '#5a6a30' } },
    cedar: { leafy: true, elev: 6, trees: 360, treeR: [3.2, 3], treeH: [10, 8], hill: 1.8, wave: 1, windAdd: 1, firm: 0.85, tree: 'round', hue: 0.29,
      col: { outer: '#244a22', rough: '#2f6127', cut: '#4a8d3a', fw: '#5aa94a', fringe: '#62b24f', green: '#80d064', far: 0x264c26, fog: 0xcadbe2, mini: '#173d1c' } },
    lakes: { leafy: true, elev: 4, trees: 260, treeR: [3, 3], treeH: [9, 9], hill: 1.2, wave: 1.2, windAdd: 2, firm: 1.15, tree: 'round', hue: 0.25,
      col: { outer: '#356b30', rough: '#468a3c', cut: '#4f973f', fw: '#62b350', fringe: '#69ba54', green: '#86d86a', far: 0x2e6a86, fog: 0xd6e6ee, mini: '#22562a' } },
    crag: { elev: 10, trees: 70, treeR: [1.5, 1.6], treeH: [1.6, 1.6], hill: 2.6, wave: 1, windAdd: 6, firm: 0.85, tree: 'round', hue: 0.24, sea: true,
      col: { outer: '#3b3e44', rough: '#4a6638', cut: '#557f3c', fw: '#58a047', fringe: '#5fae4c', green: '#7bcf62', far: 0x1f4f6a, fog: 0xc5d0d8, mini: '#2c3a22' } },
    // The ultimate easter egg: a course on the Moon. Low gravity, craters for bunkers and bottomless pits for water.
    moon: { elev: 9, trees: 70, treeR: [4, 4], treeH: [6, 10], potDepth: 3.2, hill: 2.8, wave: 1.7, windAdd: 14, firm: 0.6, tree: 'round', hue: 0, moon: true, semiW: 6,
      col: { outer: '#47474c', rough: '#5f5f64', cut: '#7a7a7f', fw: '#929297', fringe: '#a2a2a7', green: '#c4c4ca', far: 0x1c1c20, fog: 0x050508, mini: '#36363b',
        sand: '#d9d5cb', sandEdge: '#77746c', water: '#040406', waterRim: '#25252a' } }
  };
  // Scenery to break up the holes (17 Nov). dunes: height of the dune ridges beside the holes (yd, part of the ground);
  // fescue: patches of long golden grass in the rough; walls / sheep / rail: the chance per hole of a dry-stone wall, a few grazing sheep
  // or a railway along one side; stone: stone bridges instead of wooden ones. Gorse (yellow flowering shrubs) uses the bloom system.
  const GORSE = { cols: [0xf2c200, 0xe6b800, 0x5c7a2a, 0xd9a400], r: [1.6, 3.0], h: [0.9, 1.6] };
  Object.assign(STYLES.links, { dunes: 4.5, fescue: 1, walls: 0.45, sheep: 0.4, rail: 0.35, stone: true, bloom: Object.assign({ n: 34 }, GORSE) });
  Object.assign(STYLES.royal, { dunes: 3.8, fescue: 1, walls: 0.3, sheep: 0.3, stone: true });
  Object.assign(STYLES.crag, { fescue: 0.8, walls: 0.35, sheep: 0.35, stone: true, bloom: Object.assign({ n: 22 }, GORSE) });
  Object.assign(STYLES.heath, { fescue: 0.7, walls: 0.3, sheep: 0.3, stone: true, bloom: Object.assign({ n: 26 }, GORSE) });
  Object.assign(STYLES.park, { walls: 0.3, stone: true });
  Object.assign(STYLES.cedar, { walls: 0.35, stone: true });

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function ell(a) { return { x: a[0], y: a[1], rx: a[2], ry: a[3], rot: a[4] || 0 }; }
  // Greens are not all ovals: a shape adds a waist, a kidney's bite or a pear's narrow end. It only ever carves inwards, so a shaped green
  // never reaches further than its oval did (bunkers and water placed round the oval stay clear of it).
  function shapeF(e, u, v) {
    if (!e.sh) return 1;
    const t = Math.atan2(v / e.ry, u / e.rx), s = e.sh;
    return (1 + s[0] * Math.cos(2 * (t - s[1])) + s[2] * Math.cos(3 * (t - s[3]))) / s[4];
  }
  function inEll(px, py, e, grow) {
    grow = grow || 0;
    const dx = px - e.x, dy = py - e.y, c = Math.cos(e.rot), s = Math.sin(e.rot);
    const u = dx * c + dy * s, v = -dx * s + dy * c, f = shapeF(e, u, v), a = e.rx * f + grow, b = e.ry * f + grow;
    return (u * u) / (a * a) + (v * v) / (b * b) <= 1;
  }
  function greenShape(seed) {
    const g = mulberry32(seed), x = g();
    if (x < 0.22) return null;                        // some greens stay plain ovals
    const sh = x < 0.5 ? [0.07 + g() * 0.06, g() * 3.14, 0.02 + g() * 0.03, g() * 6.28]          // a waist: peanut or figure-of-eight
      : x < 0.8 ? [0.02 + g() * 0.03, g() * 3.14, 0.06 + g() * 0.06, g() * 6.28]                  // a kidney's bite
        : [0.04 + g() * 0.04, g() * 3.14, 0.04 + g() * 0.04, g() * 6.28];                       // pear
    let mx = 0; for (let t = 0; t < 6.29; t += 0.05) mx = Math.max(mx, 1 + sh[0] * Math.cos(2 * (t - sh[1])) + sh[2] * Math.cos(3 * (t - sh[3])));
    sh.push(mx); return sh;
  }
  function polyDist(px, py, pts) {
    let best = 1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], ay = pts[i][1], dx = pts[i + 1][0] - ax, dy = pts[i + 1][1] - ay;
      const l2 = dx * dx + dy * dy;
      let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
      if (d < best) best = d;
    }
    return best;
  }

  // Tree size classes (19 Nov: on wooded holes most trees stood at the same height). From a hash of the position, so it costs no
  // draws from the hole's own random sequence: about one tree in five young (55 to 75% of the usual height), one in six a veteran (125 to
  // 155%), the rest 85 to 111%. Width follows height a little. k softens it (0.5 for the planted rows of a tree-lined hole).
  function treeSize(x, y, k) {
    const u = (function (v) { return v - Math.floor(v); })(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453);
    const f = u < 0.2 ? 0.55 + u : u > 0.84 ? 1.25 + (u - 0.84) * 1.9 : 0.85 + (u - 0.2) * 0.4;
    return 1 + (f - 1) * k;
  }
  // The water level of a wet stream at the point of it nearest (x, y) (see build: sr.lvl, every 2 yd along it)
  function streamLevel(sr, x, y) {
    const L = sr.lvl; let bi = 0, bd = Infinity;
    for (let k = 0; k < L.length; k++) { const d = (L[k][0] - x) * (L[k][0] - x) + (L[k][1] - y) * (L[k][1] - y); if (d < bd) { bd = d; bi = k; } }
    // interpolate along whichever neighbouring 2 yd piece the point lies beside, so the level slopes smoothly rather than in steps
    let best = L[bi][2], bdist = Infinity;
    [bi - 1, bi].forEach(function (k) {
      if (k < 0 || k + 1 >= L.length) return;
      const ax = L[k][0], ay = L[k][1], dx = L[k + 1][0] - ax, dy = L[k + 1][1] - ay, ll = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / ll)), px = ax + dx * t, py = ay + dy * t, dd = (x - px) * (x - px) + (y - py) * (y - py);
      if (dd < bdist) { bdist = dd; best = L[k][2] + (L[k + 1][2] - L[k][2]) * t; }
    });
    return best;
  }
  // Every generated hole's line so far (see genCourse): 21 points evenly along tee, bends and green.
  const SEEN = [];
  function lineSample(cl) {
    const seg = [], out = []; let tot = 0;
    for (let k = 0; k < cl.length - 1; k++) { const l = Math.hypot(cl[k + 1][0] - cl[k][0], cl[k + 1][1] - cl[k][1]); seg.push(l); tot += l; }
    for (let n = 0; n <= 20; n++) { let d = tot * n / 20, k = 0; while (k < seg.length - 1 && d > seg[k]) { d -= seg[k]; k++; } const t = seg[k] ? Math.min(1, d / seg[k]) : 0; out.push([cl[k][0] + (cl[k + 1][0] - cl[k][0]) * t, cl[k][1] + (cl[k + 1][1] - cl[k][1]) * t]); }
    return out;
  }
  function nearest(par, cl) {                 // average distance to the closest earlier hole of the same par, mirrored or not
    const a = lineSample(cl); let best = 1e9;
    SEEN.forEach(function (o) {
      if (o.par !== par) return;
      for (let m = -1; m <= 1; m += 2) { let d = 0; for (let k = 0; k < 21; k++) d += Math.hypot(a[k][0] * m - o.s[k][0], a[k][1] - o.s[k][1]); best = Math.min(best, d / 21); }
    });
    return best;
  }
  // Builds an 18-hole layout from a seed: doglegs, greens, bunkers and water, all checked so nothing overlaps.
  const GENS = [];          // every generated course, so it can be drawn again once the signature holes are known (below the sig() calls)
  function genCourse(seed, pars, names, gp) { const out = genCourse0(seed, pars, names, gp); GENS.push({ a: [seed, pars, names, gp], out: out }); return out; }
  function genCourse0(seed, pars, names, gp, skip) {
    const rng = mulberry32(seed);
    const R = function (a, b) { return a + rng() * (b - a); }, sgn = function () { return rng() < 0.5 ? -1 : 1; };
    const r1 = function (v) { return Math.round(v * 10) / 10; };
    const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
    const used = {}, lastKind = {};             // spread the hole shapes: at most one straight par 4 and two short ones, and never the same shape twice in a row for a par
    function alongPath(pts, s) {           // point and heading s yards along a polyline
      for (let i = 0; i < pts.length - 1; i++) {
        const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy);
        if (s <= l || i === pts.length - 2) { const t = Math.min(1, s / l); return { x: pts[i][0] + dx * t, y: pts[i][1] + dy * t, dx: dx / l, dy: dy / l }; }
        s -= l;
      }
    }
    return pars.map(function (par, idx) {
      const fwW = Math.round(R(gp.fw[0], gp.fw[1]));
      const gs = gp.green || [12, 17], LEN = gp.len || 1;
      const grx = R(gs[0], gs[1]), gry = R(gs[0], gs[1]), gr = Math.max(grx, gry);
      let pts, G, d = [0, 1], L;
      const water = [], bunkers = [];
      const creek = par >= 4 && rng() < gp.creek;
      if (par === 3) {
        L = R(125, 228) * LEN; G = [R(-16, 16), L]; pts = [[G[0] * 0.7, L - 50], [G[0] * 0.85, L - 32]];
        if (rng() < gp.water) {
          const ry = R(14, 22), y = Math.min(L * R(0.5, 0.62), L - 58 - ry);
          if (y - ry > 30) water.push([r1(R(-8, 8)), r1(y), r1(R(24, 38)), r1(ry), 0]);
        }
      } else {
        // Hole shapes (19 Nov: holes felt repeated; every par 4 used to run straight for 240 yd and then bend once).
        // Par 4s: straight, late dogleg, early dogleg, angled tee shot that bends back (a zigzag), or a short drivable 4; any can be long.
        // Par 5s: S-bend, a sweeping curve one way, straight then late bend, or an early sharp bend. h0 is the line off the tee.
        const dir = function (a) { return [Math.sin(a), Math.cos(a)]; }, pick = function (w) { let x = rng() * w.reduce(function (a, b) { return a + b[1]; }, 0); for (let i = 0; i < w.length; i++) { x -= w[i][1]; if (x <= 0) return w[i][0]; } return w[0][0]; };
        const pickNew = function (pr, w, cap) {
          const ok = w.filter(function (k) { return k[0] !== lastKind[pr] && (!cap[k[0]] || (used[k[0]] || 0) < cap[k[0]]); });
          const k = pick(ok.length ? ok : w); used[k] = (used[k] || 0) + 1; lastKind[pr] = k; return k;
        };
        let h0 = 0, s1, t1, seg2 = 0, t2 = 0, kind4 = null, kind5 = null, side5 = 1;
        const dg = 0.55 + 0.45 * gp.dog;        // even the straighter courses get some real doglegs
        let d0, A, B = null, phi, P0, rem, keep = null;
        // No near-copies (19 Nov: Coral Bay's Monsoon was almost a mirror image of Kingsmoor's 17th; 98 par 4 and 5 pairs on
        // different courses were under 6 yd apart). Each new hole's line is checked against every hole already made, on this course
        // and the courses before it, mirrored too; within 10 yd on average, it's drawn again (same shape kind, new bend, length and angle).
        for (let tries = 0; tries < 14; tries++) {
          if (par === 4) {
            const kind = kind4 || (kind4 = pickNew(4, [['straight', 1.2], ['late', 3], ['early', 2.2], ['angled', 1.8], ['short', 1]], { straight: 1, short: 2 }));
            h0 = 0;
            L = (kind === 'short' ? R(290, 335) : rng() < 0.25 ? R(440, 480) : R(345, 440)) * LEN;
            if (kind === 'straight') { h0 = sgn() * R(0, 0.15); s1 = R(220, 260); t1 = sgn() * R(0, 0.08); }
            else if (kind === 'late') { s1 = R(230, 270); t1 = sgn() * R(0.3, 0.65) * dg; }
            else if (kind === 'early') { s1 = R(165, 205); t1 = sgn() * R(0.35, 0.75) * dg; }
            else if (kind === 'angled') { h0 = sgn() * R(0.15, 0.32); s1 = R(200, 240); t1 = -Math.sign(h0) * R(0.3, 0.6) * dg; }
            else { h0 = rng() < 0.4 ? sgn() * R(0.05, 0.22) : 0; s1 = R(150, 230); t1 = sgn() * R(0.1, 0.6) * dg; }
          } else {
            const kind = kind5 || (kind5 = pickNew(5, [['S', 3], ['sweep', 2], ['lateBend', 2], ['early', 1.5]], {})), side = sgn(); h0 = 0;
            L = R(500, 600) * LEN; seg2 = R(160, 210);
            if (rng() < 0.2) h0 = sgn() * R(0.1, 0.25);
            if (kind === 'S') { s1 = R(205, 250); t1 = side * R(0.15, 0.45) * dg; t2 = -side * R(0.25, 0.6) * dg; }
            else if (kind === 'sweep') { s1 = R(205, 250); t1 = side * R(0.15, 0.35) * dg; t2 = side * R(0.15, 0.35) * dg; }
            else if (kind === 'lateBend') { s1 = R(220, 260); t1 = side * R(0, 0.08); t2 = side * R(0.25, 0.65) * dg; }
            else { s1 = R(170, 200); t1 = side * R(0.35, 0.7) * dg; t2 = -side * R(0, 0.2) * dg; }
          }
          d0 = dir(h0); A = [d0[0] * s1, d0[1] * s1];
          phi = clamp(h0 + t1, -1.1, 1.1); P0 = A; rem = L - s1;
          d = dir(phi); pts = [[d0[0] * 70, d0[1] * 70], A];
          if (par === 5) {
            B = [A[0] + d[0] * seg2, A[1] + d[1] * seg2];
            pts.push(B); rem -= seg2; P0 = B; phi = clamp(phi + t2, -1.2, 1.2); d = dir(phi);
          }
          rem = Math.max(rem, 80);
          G = [P0[0] + d[0] * rem, P0[1] + d[1] * rem];
          const nd = nearest(par, [[0, 0], A].concat(B ? [B] : []).concat([G]));
          if (!keep || nd > keep.nd) keep = { nd: nd, h0: h0, s1: s1, t1: t1, seg2: seg2, t2: t2, L: L, d0: d0, A: A, B: B, phi: phi, P0: P0, rem: rem, d: d, pts: pts, G: G };
          if (nd >= 10) break;
          if (tries === 6) { kind4 = kind5 = null; }          // still a copy after seven goes: try another shape
        }
        if (keep) { h0 = keep.h0; s1 = keep.s1; t1 = keep.t1; seg2 = keep.seg2; t2 = keep.t2; L = keep.L; d0 = keep.d0; A = keep.A; B = keep.B; phi = keep.phi; P0 = keep.P0; rem = keep.rem; d = keep.d; pts = keep.pts; G = keep.G; }      // the most distinct of the goes
        if (!(skip && skip[idx])) SEEN.push({ par: par, s: lineSample([[0, 0], A].concat(B ? [B] : []).concat([G])) });
        let gap = 28;
        if (creek) {
          const cry = R(6, 9), off = gr + 3.5 + 12 + cry;
          water.push([r1(G[0] - d[0] * off), r1(G[1] - d[1] * off), r1(R(30, 42)), r1(cry), r1(-phi)]);
          gap = off + cry + 6 + fwW / 2;
        }
        pts.push([P0[0] + d[0] * Math.max(20, rem - gap), P0[1] + d[1] * Math.max(20, rem - gap)]);
        if (rng() < gp.water) {             // a lake down one side
          const full = [[0, 0]].concat(pts), c = alongPath(full, R(150, L - 110)), side = sgn(), rx = R(13, 20), ry = R(32, 62);
          const off = fwW / 2 + 5 + rx + R(4, 10), e = ell([c.x + c.dy * side * off, c.y - c.dx * side * off, rx, ry, -Math.atan2(c.dx, c.dy)]);
          let ok = Math.hypot(e.x, e.y) > ry + 35 && !inEll(G[0], G[1], e, gr + 14);
          for (let s = 0; ok && s < L; s += 5) { const q = alongPath(full, s); if (inEll(q.x, q.y, e, fwW / 2 + 5)) ok = false; }
          if (ok) water.push([r1(e.x), r1(e.y), r1(rx), r1(ry), r1(e.rot)]);
        }
        const nf = Math.floor(R(gp.fb[0], gp.fb[1] + 1));
        for (let k = 0; k < nf; k++) {      // fairway bunkers around the landing area
          const c = alongPath([[0, 0]].concat(pts), R(195, 270) * (gp.landK || 1)), side = sgn();
          const rx = (gp.pot ? R(4, 6) : R(6, 9)) * (gp.bk || 1), ry = gp.pot ? rx : R(9, 14), off = fwW / 2 + rx + R(0.5, 4);
          bunkers.push([r1(c.x + c.dy * side * off), r1(c.y - c.dx * side * off), r1(rx), r1(ry), r1(-Math.atan2(c.dx, c.dy))]);
        }
      }
      const ng = Math.floor(R(gp.gb[0], gp.gb[1] + 1));
      for (let k = 0; k < ng; k++) {        // greenside bunkers
        const a = R(0, 6.28), rx = (gp.pot ? R(3.5, 5.5) : R(5, 8)) * (gp.bk || 1), ry = gp.pot ? rx : R(6, 10), off = gr + 3.5 + Math.max(rx, ry) + 1.5;
        bunkers.push([r1(G[0] + Math.cos(a) * off), r1(G[1] + Math.sin(a) * off), r1(rx), r1(ry), 0]);
      }
      const wl = water.map(ell), kept = [];
      bunkers.forEach(function (b) {
        if (wl.some(function (e) { return inEll(b[0], b[1], e, Math.max(b[2], b[3]) + 3); })) return;
        if (kept.some(function (o) { return Math.hypot(o[0] - b[0], o[1] - b[1]) < Math.max(o[2], o[3]) + Math.max(b[2], b[3]) + 2; })) return;
        if (Math.hypot(b[0], b[1]) < 30) return;
        kept.push(b);
      });
      const sa = R(0, 6.28), sm = R(0.012, 0.024) * (gp.slopeMul || 1);
      return { name: names[idx], par: par, fwW: fwW, fw: [pts.map(function (p) { return [r1(p[0]), r1(p[1])]; })],
        green: [r1(G[0]), r1(G[1]), r1(grx), r1(gry), r1(R(-0.4, 0.4))], slope: [Math.cos(sa) * sm, Math.sin(sa) * sm, R(0.005, 0.012)],
        pin: [Math.round(R(-0.4, 0.4) * grx), Math.round(R(-0.4, 0.4) * gry)], bunkers: kept, water: water };
    });
  }

  // Oakmere Park (hand-built) goes into the register first, so no generated hole copies one of its holes either
  RAW.forEach(function (r) { if (r.par >= 4) { const G = r.green; SEEN.push({ par: r.par, s: lineSample([[0, 0]].concat(r.fw[0]).concat([[G[0], G[1]]])) }); } });
  const COURSES = [
    { name: 'Oakmere Park', style: 'park', unlock: 1, blurb: 'Tree-lined parkland. Fair, forgiving and the place to learn.', holes: RAW },
    { name: 'Saltmarsh Links', style: 'links', unlock: 4, blurb: 'Open seaside links: strong wind, firm running fairways, pot bunkers, burns, split fairways and some vast greens.',
      holes: genCourse(4401, [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 5, 4],
        ['Dune Gate', 'The Strand', 'Marram', 'Pot Luck', 'Seawall', "Gull's Nest", 'Long Shore', 'Wrack Line', 'The Spit', 'Skerry', 'Saltings', 'Breakwater', 'Tide Race', 'Kelp Bed', 'Sandhills', 'Lighthouse', 'Gale Force', 'Home Reach'],
        { fw: [42, 48], dog: 0.5, water: 0.08, creek: 0.06, fb: [2, 4], gb: [2, 3], pot: true }) },
    { name: 'Pine Ridge', style: 'alpine', unlock: 8, blurb: 'Mountain course: narrow fairways through pines, big changes in height, streams, and two-tier greens.',
      holes: genCourse(9127, [4, 5, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5, 4],
        ['Timberline', 'Switchback', "Eagle's Drop", 'Cold Creek', 'The Saddle', 'Granite', 'Lodgepole', 'Mirror Lake', 'High Meadow', 'Scree', 'Elk Crossing', 'Ravine', 'Cascade', 'Tarn', 'Ridge Run', 'Thin Air', 'Avalanche', 'Summit'],
        { fw: [30, 35], dog: 1, water: 0.6, creek: 0.3, fb: [1, 2], gb: [1, 2], pot: false }) },
    { name: 'Red Mesa', style: 'desert', unlock: 12, blurb: 'Desert target golf: ribbons of green through sand and scrub. Miss the fairway and you are playing off hardpan, with dry washes and canyons to carry.',
      holes: genCourse(5519, [4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 5, 3, 4, 4, 3, 4, 5, 4],
        ['Arroyo', 'Rattler', 'Long Mesa', 'Dry Wash', 'Ocotillo', 'Sidewinder', 'Mirage', 'Buzzard Ridge', 'Painted Rock', 'Dust Devil', 'Canyon Run', 'The Anvil', 'Coyote Trail', 'Sagebrush', 'High Noon', 'Red Butte', 'Thunderhead', 'Last Light'],
        { fw: [32, 38], dog: 0.9, water: 0.12, creek: 0.05, fb: [2, 3], gb: [2, 3], pot: false }) },
    { name: 'Coral Bay', style: 'tropic', unlock: 16, blurb: 'Island resort course: palms, a sea breeze, water on nearly every hole and greens that are islands.',
      holes: genCourse(7703, [5, 4, 3, 4, 4, 3, 4, 5, 4, 4, 3, 4, 5, 4, 4, 3, 4, 5],
        ['Palm Walk', 'Lagoon', 'Coconut Drop', 'Trade Winds', 'Mangrove', 'Reef Point', 'Frangipani', 'The Causeway', 'Monsoon', 'Banyan', 'Blue Hole', 'Hibiscus', 'Long Beach', 'Turtle Bay', 'Driftwood', 'Coral Garden', 'Typhoon', 'Sunset Point'],
        { fw: [34, 40], dog: 0.8, water: 0.8, creek: 0.25, fb: [1, 2], gb: [1, 3], pot: false }) },
    { name: 'Kingsmoor Heath', style: 'heath', unlock: 10, blurb: 'Heathland: firm sandy fairways between banks of purple heather, broken by belts of heather and cross-bunkers, with ditches and pines.',
      holes: genCourse(3307, [4, 4, 3, 5, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 4, 3, 4, 5],
        ['Heather Bank', 'Gorse Gap', 'Birch Hollow', 'Long Common', 'Sandpit', 'Adder', 'Fir Ride', 'Beacon Hill', 'Whin', 'Broom', 'Stonechat', 'Warren', 'Nightjar', 'Peat Cut', 'Ling', 'Scots Pine', 'Dragonfly', 'Kingsmoor'],
        { fw: [32, 38], dog: 0.8, water: 0.1, creek: 0.05, fb: [2, 3], gb: [2, 3], pot: false }) },
    { name: 'Leviathan', style: 'crag', unlock: 20, blurb: 'The championship test, on a storm-battered headland: 10% longer, fairways under 30 yards wide, small sloping greens, pot bunkers everywhere, water and a gale.',
      holes: genCourse(6661, [4, 5, 4, 3, 4, 4, 5, 3, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4],
        ['First Blood', 'The Maw', 'Razorback', 'Widow', 'Undertow', 'Chasm', 'Long Fang', 'Abyss', 'The Reckoning', 'No Quarter', 'Riptide', 'Splinter', 'Kraken', 'Gallows', 'The Vice', 'Sirens', 'Leviathan', 'Last Stand'],
        { fw: [26, 30], dog: 1.1, water: 0.7, creek: 0.45, fb: [3, 4], gb: [3, 4], pot: true, len: 1.1, green: [9.5, 13], slopeMul: 1.4 }) },
    // The major venues. fix: conditions that never change here (green speed 0-4, firmness 0-2, rough 0-3, weather choices).
    { name: 'Azalea National', style: 'azalea', unlock: 24, major: 'The Invitational', fix: { g: 4, f: [1, 2], r: 0 },
      blurb: 'Home of The Invitational. Cathedral pines, banks of azaleas, a light second cut and pine straw under the trees, huge changes in height and the fastest, wildest greens in golf.',
      holes: genCourse(2104, [4, 5, 4, 3, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 5, 3, 4, 4],
        ['Tea Olive', 'Pink Dogwood', 'Flowering Peach', 'Flowering Crab Apple', 'Magnolia', 'Juniper', 'Pampas', 'Yellow Jasmine', 'Carolina Cherry', 'Camellia', 'White Dogwood', 'Golden Bell', 'Azalea', 'Chinese Fir', 'Firethorn', 'Redbud', 'Nandina', 'Holly'],
        { fw: [40, 50], dog: 0.9, water: 0.3, creek: 0.25, fb: [0, 1], gb: [1, 2], pot: false, green: [14, 19], slopeMul: 1.0, len: 1.1 }) },
    { name: 'Royal Breakwater', style: 'royal', unlock: 28, major: 'The Breakwater Open', fix: { g: 2, f: 2, r: [1, 2], wx: [3, 3, 4, 0] },
      blurb: 'Home of The Breakwater Open. The oldest links of all: a gale off the sea every day, fairways like concrete, gorse, and pot bunkers so deep you may have to come out sideways.',
      holes: genCourse(1860, [4, 4, 4, 4, 5, 4, 4, 3, 4, 4, 3, 4, 4, 5, 4, 4, 4, 4],
        ['Burn', 'Dyke', 'Cartgate', 'Ginger Beer', 'Hole O\'Cross', 'Heathery', 'High', 'Short', 'End', 'Bobby\'s', 'Eden', 'Heathery In', 'Coffins', 'Long', 'Cartgate In', 'Corner of the Dyke', 'The Railway', 'Tom\'s'],
        { fw: [44, 52], dog: 0.5, water: 0.02, creek: 0.1, fb: [3, 5], gb: [2, 3], pot: true, green: [13, 19], slopeMul: 1.1, len: 1.06 }) },
    { name: 'Cedar Hollow', style: 'cedar', unlock: 32, major: 'The National Open', fix: { g: 3, f: 2, r: 3 },
      blurb: 'Home of The National Open. The hardest set-up in golf: ribbon fairways, punishing rough that thickens the further you stray, and glassy greens. Level par wins.',
      holes: genCourse(1901, [4, 4, 3, 4, 5, 4, 4, 3, 4, 4, 4, 3, 5, 4, 4, 3, 4, 4],
        ['Oakmont Rise', 'Church Pew', 'Hollow Way', 'The Gauntlet', 'Long Furrow', 'Deadwood', 'Shinnecock Lane', 'Little Sister', 'Winged Foot', 'Merion Bend', 'Baltusrol', 'Cedar Pond', 'The Marathon', 'Narrows', 'Hogs Back', 'The Quarry', 'Bethpage Black', 'Last Hollow'],
        { fw: [23, 27], dog: 0.8, water: 0.15, creek: 0.12, fb: [2, 4], gb: [3, 4], pot: false, len: 1.06, green: [10.5, 14], slopeMul: 0.95 }) },
    { name: 'Kettle Lakes', style: 'lakes', unlock: 36, major: 'The Pros\' Championship', fix: { g: [1, 2], f: 0, r: 1 },
      blurb: 'Home of The Pros\' Championship. A long, lush lakeland monster: soft fairways, big receptive greens and water everywhere. The longest hitters go low here.',
      holes: genCourse(1916, [4, 5, 4, 3, 4, 4, 5, 3, 4, 4, 5, 4, 3, 4, 4, 5, 3, 4],
        ['Kettle', 'Long Water', 'Heron', 'Pike Pool', 'Bulrush', 'Mallard', 'The Dam', 'Lily Pad', 'Boathouse', 'Moraine', 'Glacier Trail', 'Kingfisher', 'The Island', 'Otter', 'Reed Bed', 'Twin Lakes', 'Splash', 'Homecoming'],
        { fw: [36, 44], dog: 0.9, water: 0.75, creek: 0.35, fb: [2, 3], gb: [2, 3], pot: false, len: 1.12, green: [15, 20], slopeMul: 0.9 }) },
    { name: 'Tranquility', style: 'moon', unlock: 999, secret: true, nine: true, fix: { g: 4, f: 2, r: 3 },
      blurb: 'The Groundskeeper\'s course, on the Moon. Nine holes, the longest in the game, in a sixth of the gravity, with gravity anomalies for wind, greens like glass, craters, boulders and bottomless pits.',
      holes: genCourse(1969, [5, 4, 3, 5, 4, 5, 3, 4, 5, 4, 5, 3, 4, 5, 4, 3, 5, 4],
        ['Lift-off', 'Earthrise', 'Mare Imbrium', 'Copernicus', 'Low Gravity', 'The Dark Side', 'Regolith', 'Apollo', 'The Long Way Home', 'Extra Time', 'Kepler', 'Tycho', 'Sea of Storms', 'Serenity', 'Crisium', 'Eagle', 'Moonshot', 'Splashdown'],
        { fw: [44, 54], dog: 0.7, water: 0.7, creek: 0, fb: [4, 6], gb: [3, 4], pot: true, bk: 1.8, len: 2.3, landK: 2.2, green: [16, 22], slopeMul: 1.2 }) }
  ];
  // Hand-built signature holes dropped into the generated courses. elev = how far the tee sits above (+) or below (-) the green.
  function sig(ci, i, h) { h.name = h.name || COURSES[ci].holes[i].name; h.sig = true; COURSES[ci].holes[i] = h; }
  sig(1, 3, { par: 5, fwW: 46, fw: [[[0, 70], [5, 250], [-10, 420], [0, 515]]], green: [0, 545, 16, 14, 0], slope: [0.016, 0.01, 0.007], pin: [4, -2],   // bunkers down the middle
    bunkers: [[3, 262, 5, 5, 0], [-9, 300, 5, 5, 0], [6, 300, 5, 5, 0], [-34, 410, 5, 5, 0], [22, 430, 5.5, 5.5, 0], [-22, 540, 5, 5, 0], [23, 548, 5, 5, 0], [0, 522, 5, 4, 0]], water: [] });
  sig(1, 6, { name: 'The Thimble', par: 3, fwW: 20, fw: [[[0, 88], [0, 100]]], green: [0, 126, 10, 12, 0], slope: [0.012, -0.01, 0.006], pin: [2, -3],          // tiny green ringed by pots
    bunkers: [[-15, 122, 4.5, 4.5, 0], [15, 120, 4.5, 4.5, 0], [-12, 138, 4, 4, 0], [13, 139, 4.5, 4.5, 0], [0, 107, 5, 4, 0]], water: [] });
  sig(1, 17, { par: 4, fwW: 44, fw: [[[0, 70], [-6, 240], [4, 338]]], green: [6, 400, 15, 14, 0], slope: [-0.014, -0.012, 0.008], pin: [-3, 3],                 // a burn across the front of the last green
    bunkers: [[-24, 236, 5, 5, 0], [18, 250, 5, 5, 0], [20, 262, 4.5, 4.5, 0], [-14, 404, 4.5, 4.5, 0], [27, 398, 5, 5, 0]], water: [[4, 372, 34, 6, 0]] });
  sig(2, 2, { par: 3, fwW: 22, elev: 14, fw: [[[0, 128], [0, 145]]], green: [0, 178, 15, 13, 0], slope: [0.014, -0.016, 0.008], pin: [-4, 2],                   // a long drop to the green
    bunkers: [[-23, 176, 6, 9, 0], [6, 198, 8, 5, 0]], water: [[24, 150, 12, 16, 0]] });
  sig(2, 7, { par: 4, fwW: 34, fw: [[[0, 172], [10, 290], [0, 348]]], green: [-2, 378, 14, 14, 0], slope: [-0.015, 0.012, 0.008], pin: [3, 3],                  // tee shot must carry the lake
    bunkers: [[26, 285, 7, 11, 0], [-22, 372, 6, 9, 0], [18, 384, 6, 8, 0]], water: [[0, 105, 48, 38, 0]] });
  sig(2, 17, { par: 4, fwW: 33, elev: -12, fw: [[[0, 70], [-5, 235], [15, 340]]], green: [20, 372, 15, 14, 0.2], slope: [0.01, -0.02, 0.008], pin: [-3, 4],     // uphill all the way home
    bunkers: [[-26, 240, 7, 11, 0], [20, 250, 6, 10, 0], [0, 366, 6, 9, 0], [40, 378, 6, 9, 0]], water: [] });
  // Red Mesa
  sig(3, 6, { par: 3, fwW: 20, elev: 10, fw: [[[0, 118], [0, 132]]], green: [0, 165, 13, 12, 0], slope: [0.014, -0.012, 0.007], pin: [3, 2],                    // a drop shot to a green ringed by sand
    bunkers: [[-20, 163, 6, 12, 0], [20, 166, 6, 12, 0], [0, 146, 12, 4.5, 0], [2, 184, 11, 5, 0]], water: [] });
  sig(3, 10, { par: 5, fwW: 36, fw: [[[0, 70], [0, 235], [45, 370], [20, 500]]], green: [12, 532, 15, 14, 0], slope: [-0.016, 0.01, 0.008], pin: [-4, 3],       // S-bend with waste sand inside both corners
    bunkers: [[30, 250, 9, 16, -0.3], [18, 400, 10, 18, 0.2], [-10, 527, 6, 10, 0], [34, 538, 6, 8, 0]], water: [] });
  sig(3, 17, { par: 4, fwW: 34, fw: [[[0, 70], [5, 245], [-5, 385]]], green: [-8, 418, 14, 13, 0], slope: [-0.02, -0.006, 0.007], pin: [3, -3],                 // the only lake on the course, hard against the last green
    bunkers: [[22, 395, 7, 22, 0], [-10, 438, 8, 5, 0]], water: [[-40, 405, 16, 30, 0]] });
  // Coral Bay
  sig(4, 2, { par: 3, fwW: 22, fw: [[[0, 95], [0, 104]]], green: [0, 150, 14, 13, 0], slope: [0.013, 0.013, 0.007], pin: [-3, 2],                              // island green with one bunker on the island
    bunkers: [[14, 160, 4, 4, 0]], water: [[0, 148, 40, 34, 0]] });
  sig(4, 7, { par: 5, fwW: 30, fw: [[[0, 70], [0, 250], [0, 480]]], green: [0, 512, 15, 14, 0], slope: [0.012, -0.016, 0.008], pin: [4, -3],                   // a causeway between two lagoons
    bunkers: [[-22, 508, 6, 10, 0], [22, 516, 6, 9, 0], [0, 250, 5, 5, 0]], water: [[-42, 300, 18, 110, 0], [42, 300, 18, 110, 0]] });
  sig(4, 17, { par: 5, fwW: 36, fw: [[[0, 70], [0, 240], [-40, 390], [-45, 470]]], green: [-45, 505, 15, 14, 0], slope: [-0.014, 0.014, 0.008], pin: [3, 4],   // round the bay to a green on a point
    bunkers: [[-22, 500, 6, 9, 0]], water: [[-70, 270, 35, 80, 0], [-45, 530, 45, 14, 0], [-78, 500, 14, 30, 0]] });
  // Kingsmoor Heath
  sig(5, 4, { par: 4, fwW: 34, fw: [[[0, 70], [0, 235]], [[0, 292], [5, 325]]], green: [6, 355, 13, 13, 0], slope: [0.015, -0.012, 0.007], pin: [-3, 3],        // a vast sand pit across the whole fairway
    bunkers: [[0, 263, 30, 11, 0], [-16, 350, 5, 8, 0], [27, 358, 5, 8, 0]], water: [] });
  sig(5, 10, { par: 3, fwW: 20, elev: -8, fw: [[[0, 108], [0, 120]]], green: [0, 150, 12, 14, 0.2], slope: [0.01, -0.022, 0.008], pin: [2, 4],                   // uphill over a deep bunker to a shelf green
    bunkers: [[0, 128, 11, 5, 0], [-19, 152, 5, 9, 0], [18, 158, 5, 7, 0]], water: [] });
  sig(5, 17, { par: 5, fwW: 36, fw: [[[0, 70], [-5, 240], [30, 380], [10, 498]]], green: [6, 528, 16, 14, 0], slope: [-0.012, -0.016, 0.009], pin: [-5, 2],     // double dogleg through staggered bunkers
    bunkers: [[-28, 245, 7, 12, 0], [20, 235, 6, 10, 0], [50, 375, 7, 12, 0], [8, 400, 6, 9, 0], [-16, 522, 6, 10, 0], [28, 532, 6, 9, 0], [6, 506, 7, 4, 0]], water: [] });
  // Leviathan
  sig(6, 1, { par: 5, fwW: 28, fw: [[[0, 70], [0, 250], [-20, 430], [-10, 565]]], green: [-8, 632, 12, 11, 0], slope: [0.02, -0.018, 0.01], pin: [3, 3],        // sea both sides, then a burn before the green
    bunkers: [[-18, 245, 5, 5, 0], [14, 420, 5, 5, 0], [-36, 440, 5, 5, 0], [-25, 630, 4.5, 4.5, 0], [9, 634, 4.5, 4.5, 0]], water: [[38, 250, 16, 60, 0], [-45, 330, 16, 70, 0], [-8, 600, 34, 7, 0.05]] });
  sig(6, 3, { par: 3, fwW: 18, elev: 8, fw: [[[0, 166], [0, 170]]], green: [0, 190, 10, 13, 0], slope: [-0.02, -0.016, 0.01], pin: [-2, 4],                     // all carry over the chasm
    bunkers: [[-15, 188, 4.5, 4.5, 0], [15, 192, 4.5, 4.5, 0], [0, 208, 6, 4, 0]], water: [[0, 115, 45, 45, 0]] });
  sig(6, 8, { par: 4, fwW: 28, fw: [[[0, 70], [0, 245], [50, 365], [60, 430]]], green: [62, 462, 12, 11, 0], slope: [0.022, 0.012, 0.01], pin: [3, -3],         // dogleg round the cliff edge
    bunkers: [[-18, 250, 5, 5, 0], [-14, 262, 5, 5, 0], [46, 455, 4.5, 4.5, 0], [78, 466, 4.5, 4.5, 0], [62, 444, 5, 4, 0]], water: [[52, 235, 26, 62, 0]] });
  sig(6, 11, { par: 3, fwW: 20, elev: -6, fw: [[[0, 180], [0, 205]]], green: [0, 235, 9.5, 14, 0.35], slope: [0.016, -0.024, 0.01], pin: [1, 5],                 // 235 yards uphill to a sliver
    bunkers: [[-16, 228, 5, 5, 0], [16, 240, 5, 5, 0], [-12, 248, 4.5, 4.5, 0]], water: [] });
  sig(6, 16, { par: 5, fwW: 28, fw: [[[0, 70], [5, 250], [-15, 420], [-5, 560]]], green: [-5, 600, 12, 12, 0], slope: [-0.022, -0.014, 0.01], pin: [-3, 3],     // sea all down the left, and a green with water on three sides
    bunkers: [[18, 255, 5, 5, 0], [24, 265, 5, 5, 0], [2, 430, 5, 5, 0], [-5, 580, 6, 4, 0]], water: [[-48, 300, 18, 120, 0], [-5, 622, 40, 12, 0], [-32, 598, 12, 22, 0], [24, 600, 12, 20, 0]] });
  sig(6, 17, { par: 4, fwW: 27, elev: -10, fw: [[[0, 70], [-5, 250], [5, 395]]], green: [8, 458, 12, 11, 0], slope: [0.014, -0.026, 0.01], pin: [-3, 3],         // uphill, bottlenecked, with a burn before the green
    bunkers: [[-22, 255, 5, 5, 0], [14, 262, 5, 5, 0], [16, 274, 5, 5, 0], [-8, 470, 5, 4.5, 0], [26, 460, 4.5, 4.5, 0]], water: [[6, 428, 32, 6, 0]] });
  // Streams, burns, ditches and dry washes: a line of trouble across the fairway, down one side, or both. Each course has its own kind and
  // its own appetite for them. Drawn from a separate seed so the holes themselves stay exactly as they were.
  const STREAM_CFG = [{ p: 0.5, kind: 'stream' }, { p: 0.45, kind: 'burn' }, { p: 0.55, kind: 'stream' }, { p: 0.5, kind: 'wash' }, { p: 0.35, kind: 'stream' }, { p: 0.5, kind: 'ditch' }, { p: 0.65, kind: 'burn' },
    { p: 0.35, kind: 'stream' }, { p: 0.4, kind: 'burn' }, { p: 0.3, kind: 'ditch' }, { p: 0.3, kind: 'stream' }, { p: 0.4, kind: 'canyon' }];        // the Moon: rilles
  function makeStreams(r, ci, i, cfg) {
    const rng = mulberry32(ci * 7717 + i * 131 + 4242), R = function (a, b) { return a + rng() * (b - a); }, r1 = function (v) { return Math.round(v * 10) / 10; };
    if (rng() >= cfg.p) return [];
    const G = ell(r.green), path = [[0, 0]].concat(r.fw[0]).concat([[G.x, G.y]]), hw = r.fwW / 2;
    let L = 0; for (let k = 0; k < path.length - 1; k++) L += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    const at = function (s, o) {                    // a point s yards along the hole and o yards to the side
      let k = 0, rem = Math.max(0, s);
      for (; k < path.length - 1; k++) { const l = Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]); if (rem <= l || k === path.length - 2) break; rem -= l; }
      const dx = path[k + 1][0] - path[k][0], dy = path[k + 1][1] - path[k][1], l = Math.hypot(dx, dy) || 1;
      return [path[k][0] + dx / l * rem + dy / l * o, path[k][1] + dy / l * rem - dx / l * o];
    };
    const bl = r.bunkers.map(ell), wl = r.water.map(ell);
    for (let attempt = 0; attempt < 5; attempt++) {
      const w = cfg.kind === 'wash' ? R(6, 9) : cfg.kind === 'stream' ? R(3.5, 5.5) : R(2.6, 3.6), pts = [], t = rng();
      const type = r.par === 3 ? 'cross' : t < 0.4 ? 'cross' : t < 0.75 ? 'side' : 'diag';
      // where it cuts the hole: at driving distance, or short of the green
      let sc = r.par === 3 ? L * R(0.35, 0.6) : rng() < 0.45 ? R(262, 305) : L - R(55, 85);
      if (r.par !== 3 && sc > L - 100) sc = L - R(55, 85);
      const side = rng() < 0.5 ? -1 : 1, off = side * (hw + 4 + w / 2 + R(2, 8)), wob = R(0, 6.28);
      if (type === 'cross') {
        const skew = R(-0.35, 0.35), span = hw + 38;
        for (let o = -span; o <= span + 0.1; o += span / 4) pts.push(at(sc + skew * o + R(-3, 3), o));
      } else if (type === 'side') {
        const s0 = R(140, Math.max(150, L - 190)), len = Math.min(R(110, 200), L - 70 - s0);
        if (len < 70) continue;
        for (let s = s0; s <= s0 + len; s += 22) pts.push(at(s, off + Math.sin(s / 31 + wob) * 2.5));
      } else {
        const a = Math.max(120, sc - 25 - R(60, 110)), b = Math.min(L - 70, sc + 25 + R(60, 110));
        if (b < sc + 40) continue;
        for (let s = a; s <= b; s += 20) { const k = Math.max(-1, Math.min(1, (s - sc) / 25)); pts.push(at(s, -off * k + Math.sin(s / 31 + wob) * 2)); }
      }
      let ok = pts.length >= 3;
      for (let k = 0; ok && k < pts.length - 1; k++) for (let u = 0; ok && u <= 1; u += 0.125) {
        const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u;
        if (Math.hypot(x, y) < 45 || inEll(x, y, G, 12 + w)) ok = false;
        else if (bl.some(function (e) { return inEll(x, y, e, w / 2 + 3); }) || wl.some(function (e) { return inEll(x, y, e, w / 2 + 8); })) ok = false;
      }
      if (ok) return [{ pts: pts.map(function (p) { return [r1(p[0]), r1(p[1])]; }), w: r1(w), kind: cfg.kind }];
    }
    return [];
  }
  // Azalea National: the famous corner. A short par 3 over the creek to a shallow green, then a par 5 that bends left along it.
  sig(7, 11, { name: 'Golden Bell', par: 3, fwW: 20, fw: [[[0, 96], [0, 110]]], green: [2, 148, 17, 7.5, 0.18], slope: [0.005, -0.022, 0.008], pin: [6, 0],
    bunkers: [[-12, 136, 5, 3.5, 0.2], [10, 162, 6, 4, 0.2], [-14, 162, 5, 3.5, 0.2]], water: [[0, 127, 38, 6, 0.15]] });
  sig(7, 12, { name: 'Azalea', par: 5, fwW: 42, fw: [[[0, 70], [10, 250], [-40, 330], [-95, 395]]], green: [-118, 440, 15, 13, 0.6], slope: [0.016, -0.011, 0.01], pin: [-3, 2],
    bunkers: [[-136, 466, 5, 6, 0.6], [-102, 468, 4.5, 6, 0.6], [-96, 452, 4.5, 4.5, 0]], water: [[-110, 412, 30, 6, 0.75]] });
  sig(7, 15, { name: 'Redbud', par: 3, fwW: 22, elev: -3, fw: [[[0, 100], [0, 115]]], green: [6, 168, 13, 18, -0.25], slope: [-0.022, 0.005, 0.008], pin: [4, 8],      // water all down the left
    bunkers: [[27, 157, 4.5, 4, 0], [25, 181, 4, 3.5, 0], [-6, 192, 4, 3.5, 0]], water: [[-22, 140, 15, 40, -0.15]] });
  // Royal Breakwater: the Road Hole, with its pot bunker bitten out of the green, and the Postage Stamp.
  sig(8, 16, { name: 'The Railway', par: 4, fwW: 44, fw: [[[0, 70], [12, 250], [-4, 400]]], green: [-14, 452, 19, 8, -0.5], slope: [0.006, 0.024, 0.008], pin: [-6, 1],
    bunkers: [[-3, 440, 3.2, 3.2, 0], [-38, 258, 5, 5, 0], [6, 302, 5, 5, 0]], water: [] });
  sig(8, 7, { name: 'Postage Stamp', par: 3, fwW: 18, fw: [[[0, 86], [0, 96]]], green: [0, 128, 7, 11, 0], slope: [0.018, -0.012, 0.008], pin: [1, 3],
    bunkers: [[-12, 120, 4, 4, 0], [11, 124, 4.5, 4.5, 0], [-11, 138, 4, 4, 0], [10, 140, 4, 4, 0], [0, 112, 4.5, 3.5, 0]], water: [] });
  sig(8, 12, { name: 'Coffins', par: 4, fwW: 46, fw: [[[0, 70], [-6, 240], [6, 380]]], green: [8, 420, 18, 16, 0], slope: [-0.012, 0.016, 0.008], pin: [3, -4],   // a nest of pots in the drive zone
    bunkers: [[-14, 238, 4, 4, 0], [-4, 246, 4, 4, 0], [8, 240, 4, 4, 0], [-9, 256, 4, 4, 0], [3, 260, 4, 4, 0], [-30, 410, 4, 4, 0]], water: [] });
  // Cedar Hollow: the Church Pews, and a brutal long finish.
  sig(9, 1, { name: 'Church Pew', par: 4, fwW: 26, fw: [[[0, 70], [-4, 250], [6, 380]]], green: [8, 432, 12, 13, 0], slope: [0.012, 0.015, 0.008], pin: [-2, 3],
    bunkers: [[-30, 262, 4, 26, 0], [-22, 262, 0.9, 24, 0], [24, 288, 5, 8, 0], [-12, 438, 4.5, 6, 0], [24, 424, 4.5, 6, 0], [8, 449, 5, 3.5, 0]], water: [] });
  sig(9, 17, { name: 'Last Hollow', par: 4, fwW: 25, elev: -6, fw: [[[0, 70], [8, 260], [-6, 425]]], green: [-10, 482, 11, 12.5, 0], slope: [-0.011, 0.017, 0.008], pin: [3, 3],
    bunkers: [[-22, 254, 6, 9, 0], [24, 280, 6, 9, 0], [-26, 476, 5, 7, 0], [7, 492, 5, 5, 0]], water: [[30, 460, 12, 20, 0]] });
  // Kettle Lakes: an island par 3 and a par 5 that hugs the water all the way.
  sig(10, 12, { name: 'The Island', par: 3, fwW: 20, fw: [[[0, 96], [0, 108]]], green: [0, 152, 13, 12, 0], slope: [0.008, -0.014, 0.008], pin: [-2, 2],
    bunkers: [[12, 142, 3.5, 3, 0]], water: [[0, 150, 34, 36, 0]] });
  sig(10, 15, { name: 'Twin Lakes', par: 5, fwW: 40, fw: [[[0, 70], [12, 260], [40, 440], [52, 520]]], green: [54, 570, 16, 14, 0.2], slope: [0.012, -0.012, 0.009], pin: [3, -2],
    bunkers: [[70, 552, 5, 7, 0], [33, 590, 5, 5, 0], [44, 265, 7, 11, 0]], water: [[-30, 300, 16, 90, -0.12], [16, 545, 13, 30, 0.2]] });
  // Second pass (19 Nov: holes repeated across courses). Now that the hand-built signature holes are known, start the register again
  // with Oakmere's holes and every signature hole, then draw each generated course again from its own seed, checking against all of them;
  // signature holes stay as they are.
  SEEN.length = 0;
  const holeLine = function (r) { const G = r.green; return lineSample([[0, 0]].concat(r.fw[0]).concat([[G[0], G[1]]])); };
  RAW.forEach(function (r) { if (r.par >= 4) SEEN.push({ par: r.par, s: holeLine(r) }); });
  COURSES.forEach(function (c) { c.holes.forEach(function (r) { if (r.sig && r.par >= 4) SEEN.push({ par: r.par, s: holeLine(r) }); }); });
  GENS.forEach(function (g) {
    const skip = {}; g.out.forEach(function (r, i) { if (r.sig) skip[i] = 1; });
    const fresh = genCourse0(g.a[0], g.a[1], g.a[2], g.a[3], skip);
    fresh.forEach(function (r, i) { if (!g.out[i].sig) g.out[i] = r; });
  });

  // What makes each course its own: split fairways and vast greens on the links, tiered greens in the mountains, canyon carries in the desert,
  // island greens in the tropics, heather breaks on the heath. Hand-built signature holes are left alone. Separate seed again.
  function addFeatures(r, ci, i) {
    if (r.sig || ci === 0) return;
    const rng = mulberry32(ci * 9173 + i * 577 + 77), R = function (a, b) { return a + rng() * (b - a); }, r1 = function (v) { return Math.round(v * 10) / 10; };
    const G = ell(r.green), path = [[0, 0]].concat(r.fw[0]).concat([[G.x, G.y]]), hw = r.fwW / 2, gr = Math.max(G.rx, G.ry);
    let L = 0; for (let k = 0; k < path.length - 1; k++) L += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    const at = function (s, o) {
      let k = 0, rem = Math.max(0, s);
      for (; k < path.length - 1; k++) { const l = Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]); if (rem <= l || k === path.length - 2) break; rem -= l; }
      const dx = path[k + 1][0] - path[k][0], dy = path[k + 1][1] - path[k][1], l = Math.hypot(dx, dy) || 1;
      return [r1(path[k][0] + dx / l * rem + dy / l * o), r1(path[k][1] + dy / l * rem - dx / l * o)];
    };
    const side = rng() < 0.5 ? -1 : 1, a = rng(), b = rng();
    if (ci === 1) {
      if (r.par >= 4 && a < 0.33) {                       // a second fairway: the bold line, divided from the safe one by rough and pot bunkers
        const s0 = R(150, 180), s1 = Math.min(L - 90, s0 + R(120, 160)), off = side * (r.fwW + 12);
        if (s1 - s0 > 90) {
          const alt = [at(s0, 0), at(s0 + 35, off), at(s1 - 35, off), at(s1, 0)];
          if (!r.water.map(ell).some(function (e) { return alt.some(function (p) { return inEll(p[0], p[1], e, hw + 6); }); })) {
            r.alt = [alt]; r.feat = 'Split fairway';
            r.bunkers = r.bunkers.filter(function (q) { return polyDist(q[0], q[1], alt) > hw + Math.max(q[2], q[3]) + 1; });
            [0.35, 0.65].forEach(function (t) { const p = at(s0 + (s1 - s0) * t, off / 2); r.bunkers.push([p[0], p[1], 4, 4, 0]); });
          }
        }
      }
      if (b < 0.3) {                                     // a vast double green
        r.green[2] = r1(R(21, 26)); r.green[3] = r1(R(19, 24)); r.feat = (r.feat ? r.feat + ', vast green' : 'Vast green');
        const G2 = ell(r.green); r.bunkers = r.bunkers.filter(function (q) { return !inEll(q[0], q[1], G2, Math.max(q[2], q[3]) + 5); });
      }
    } else if (ci === 2 || ci === 6) {
      if (a < (ci === 2 ? 0.4 : 0.5)) { r.tier = [r1(R(0.3, 0.4)) * (b < 0.5 ? -1 : 1)]; r.feat = 'Two-tier green'; }
    } else if (ci === 3) {
      if (a < (r.par === 3 ? 0.75 : 0.55)) {                // a canyon to carry, off the tee or into the green
        const w = R(24, 34), tee = r.par !== 3 && b < 0.5;
        const sc = r.par === 3 ? L * 0.5 : tee ? R(110, 135) : L - (gr + 22 + w / 2 + R(0, 15));
        if (sc - w / 2 > 45 && sc + w / 2 < L - gr - 14) {
          const span = hw + 75, skew = R(-0.2, 0.2), pts = [-1, -0.5, 0, 0.5, 1].map(function (t) { return at(sc + skew * t * span, t * span); });
          if (!r.water.map(ell).some(function (e) { return pts.some(function (p) { return inEll(p[0], p[1], e, w); }); })) {
            r.streams = [{ pts: pts, w: r1(w), kind: 'canyon' }]; r.feat = 'Canyon carry';
            r.bunkers = r.bunkers.filter(function (q) { return polyDist(q[0], q[1], pts) > w / 2 + Math.max(q[2], q[3]) + 4; });
          }
        }
      }
    } else if (ci === 4) {
      if (a < (r.par === 3 ? 0.7 : 0.22)) {               // an island green: water all the way round
        const rx = G.rx + 3.5 + R(13, 19), ry = G.ry + 3.5 + R(13, 19), rr = Math.max(rx, ry);
        if (L > rr + 70) {
          r.water = r.water.filter(function (e) { return Math.hypot(e[0] - G.x, e[1] - G.y) > rr + Math.max(e[2], e[3]) + 4; });
          r.water.push([G.x, G.y, r1(rx), r1(ry), G.rot]); r.feat = 'Island green';
          r.bunkers = r.bunkers.filter(function (q) { return Math.hypot(q[0] - G.x, q[1] - G.y) > rr + Math.max(q[2], q[3]) + 3; });
        }
      }
    } else if (ci === 5) {
      if (r.par >= 4 && a < 0.42) {                       // the fairway stops for a belt of heather with cross-bunkers in it
        const s0 = R(225, 255), len = R(28, 38);
        if (s0 + len < L - 85) {
          r.gaps = [[r1(s0), r1(s0 + len)]]; r.feat = 'Heather break';
          [-0.5, 0.5].forEach(function (t) { const p = at(s0 + len / 2, t * hw); if (!r.bunkers.some(function (q) { return Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.max(q[2], q[3]) + 7; })) r.bunkers.push([p[0], p[1], 5, 4.5, 0]); });
        }
      }
    }
  }
  // Real danger well off line (19 Nov: a slice or hook cost a shot or so, but nothing truly bad until out of bounds). On about two
  // holes in three, a long hazard runs down one side 30 to 45 yd outside the fairway edge, from about 150 yd out to just short of the green:
  // a deep grassy ravine inland, a rocky canyon on the desert and headland courses, a wide burn on the links, a wide creek at the lakes and
  // the resort. Penalty area rules as for any stream: one stroke and a drop.
  const FAR = { park: 'ravine', alpine: 'ravine', azalea: 'ravine', cedar: 'ravine', heath: 'ravine', desert: 'canyon', crag: 'canyon', moon: 'canyon', links: 'burn', royal: 'burn', lakes: 'creek', tropic: 'creek' };
  function farHazard(r, ci, i, kind) {
    const rng = mulberry32(ci * 3301 + i * 577 + 909), R = function (a, b) { return a + rng() * (b - a); }, r1 = function (v) { return Math.round(v * 10) / 10; };
    if (!kind || r.par < 4 || rng() > 0.65) return null;
    const G = ell(r.green), path = [[0, 0]].concat(r.fw[0]).concat([[G.x, G.y]]), hw = r.fwW / 2;
    let L = 0; for (let k = 0; k < path.length - 1; k++) L += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    const at = function (s0, o) {
      let k = 0, rem = Math.max(0, s0);
      for (; k < path.length - 1; k++) { const l = Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]); if (rem <= l || k === path.length - 2) break; rem -= l; }
      const dx = path[k + 1][0] - path[k][0], dy = path[k + 1][1] - path[k][1], l = Math.hypot(dx, dy) || 1;
      return [path[k][0] + dx / l * rem + dy / l * o, path[k][1] + dy / l * rem - dx / l * o];
    };
    const w = kind === 'canyon' ? R(12, 16) : kind === 'ravine' ? R(10, 14) : kind === 'burn' ? R(6, 8) : R(6.5, 9);
    const bl = r.bunkers.map(ell), wl = r.water.map(ell), old = (r.streams || []);
    for (let attempt = 0; attempt < 12; attempt++) {
      // first tries run the whole way to the green; later ones settle for the stretch round the landing area
      const side = (attempt + (rng() < 0.5 ? 0 : 1)) % 2 ? -1 : 1, off = side * (hw + 28 + R(0, 18) + w / 2), wob = R(0, 6.28), pts = [];
      const a0 = attempt < 6 ? 150 : R(140, 200), a1 = attempt < 6 ? L - 35 : Math.min(L - 35, a0 + R(120, 180));
      for (let s0 = a0; s0 <= a1; s0 += 18) pts.push(at(s0, off + Math.sin(s0 / 37 + wob) * 4));
      if (pts.length < 4) continue;
      let ok = true;
      for (let k = 0; ok && k < pts.length - 1; k++) for (let u = 0; ok && u <= 1; u += 0.125) {
        const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u;
        if (polyDist(x, y, path) < hw + 22 + w / 2 || r.fw.some(function (pl) { return polyDist(x, y, pl) < hw + 22 + w / 2; })) ok = false;          // never cuts into play, even on a dogleg
        else if (inEll(x, y, G, 18 + w) || bl.some(function (e) { return inEll(x, y, e, w / 2 + 4); }) || wl.some(function (e) { return inEll(x, y, e, w / 2 + 6); })) ok = false;
        else if (old.some(function (o) { return polyDist(x, y, o.pts) < o.w / 2 + w / 2 + 8; })) ok = false;
      }
      if (ok) return { pts: pts.map(function (p) { return [r1(p[0]), r1(p[1])]; }), w: r1(w), kind: kind === 'creek' ? 'stream' : kind, far: true };
    }
    return null;
  }
  COURSES.forEach(function (c, ci) { c.holes.forEach(function (r, i) { addFeatures(r, ci, i); if (!r.streams) r.streams = makeStreams(r, ci, i, STREAM_CFG[ci]);
    const fh = farHazard(r, ci, i, FAR[c.style]); if (fh) r.streams = r.streams.concat([fh]); }); });
  // The fairway with any breaks cut out of it. Distances run from the tee along the hole.
  function cutFairway(pl, gaps) {
    if (!gaps || !gaps.length) return [pl];
    const out = []; let cur = [], s = Math.hypot(pl[0][0], pl[0][1]);
    const inGap = function (v) { return gaps.some(function (g) { return v > g[0] && v < g[1]; }); };
    for (let k = 0; k < pl.length - 1; k++) {
      const dx = pl[k + 1][0] - pl[k][0], dy = pl[k + 1][1] - pl[k][1], l = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(l / 2));
      for (let j = 0; j <= n; j++) {
        const v = s + l * j / n, p = [pl[k][0] + dx * j / n, pl[k][1] + dy * j / n];
        if (inGap(v)) { if (cur.length > 1) out.push(cur); cur = []; } else cur.push(p);
      }
      s += l;
    }
    if (cur.length > 1) out.push(cur);
    return out;
  }

  let cur = 0;

  const cache = {};
  function build(i) {
    const key = cur + ':' + i;
    if (cache[key]) return cache[key];
    const r = COURSES[cur].holes[i], st = STYLES[COURSES[cur].style];
    const h = { index: i, name: r.name, par: r.par, fw: (r.gaps ? cutFairway(r.fw[0], r.gaps).concat(r.fw.slice(1)) : r.fw).concat(r.alt || []), fwW: r.fwW, style: st, sid: COURSES[cur].style, feat: r.feat || '',
      tee: { x: 0, y: 0 }, green: Object.assign(ell(r.green), { sh: r.gshape === undefined ? greenShape(cur * 7919 + i * 613 + 11) : r.gshape }), bunkers: r.bunkers.map(ell), water: r.water.map(ell),
      streams: (r.streams || []).map(function (s) {
        const o = { pts: s.pts, w: s.w, kind: s.kind, far: !!s.far, wash: s.kind === 'wash', x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }, pad = s.w / 2 + 6;
        s.pts.forEach(function (p) { o.x0 = Math.min(o.x0, p[0] - pad); o.x1 = Math.max(o.x1, p[0] + pad); o.y0 = Math.min(o.y0, p[1] - pad); o.y1 = Math.max(o.y1, p[1] + pad); });
        return o;
      }) };
    // distance from a point to the nearest stream, or a large number when none is near
    h.streamLevel = streamLevel;
    h.streamAt = function (x, y) {
      let best = null;
      for (let k = 0; k < h.streams.length; k++) { const s = h.streams[k]; if (x < s.x0 || x > s.x1 || y < s.y0 || y > s.y1) continue; const d = polyDist(x, y, s.pts) - s.w / 2; if (!best || d < best.d) best = { d: d, s: s }; }
      return best;
    };
    h.green.fall = r.slope;
    // Every green kept playable at the fastest speeds (19 Nov: impossible at these speeds). On like-glass greens late in a round a
    // ball can't stop on more than about 3.1% grade, so the green's fall and saddle are scaled down where needed until no point on the
    // putting surface is steeper than GREEN_MAX. Tiers are handled separately (a gentler, wider step in heightAt).
    {
      const g = h.green, f = r.slope, c = Math.cos(g.rot), sn = Math.sin(g.rot); let mx = 0;
      for (let a = 0; a < 6.283; a += 0.2) for (let q = 0; q <= 1.001; q += 0.25) {
        const u = Math.cos(a) * g.rx * q, v = Math.sin(a) * g.ry * q, dx = u * c - v * sn, dy = u * sn + v * c;
        mx = Math.max(mx, 0.88 * Math.hypot(f[0] + f[2] * dx / g.rx, f[1] - f[2] * dy / g.ry));
      }
      const cap = r.tier ? GREEN_MAX * 0.65 : GREEN_MAX;          // each level of a two-tier green is flatter still
      if (mx > cap) { const k = cap / mx; h.green.fall = [f[0] * k, f[1] * k, f[2] * k]; }
    }
    h.pin = { x: h.green.x + r.pin[0], y: h.green.y + r.pin[1] };
    h.centre = [[0, 0]];
    r.fw.forEach(function (pl) { pl.forEach(function (p) { h.centre.push(p); }); });
    h.centre.push([h.pin.x, h.pin.y]);
    let len = 0;
    if (r.par === 3) len = Math.hypot(h.pin.x, h.pin.y);
    else for (let k = 0; k < h.centre.length - 1; k++) len += Math.hypot(h.centre[k + 1][0] - h.centre[k][0], h.centre[k + 1][1] - h.centre[k][1]);
    h.yards = Math.round(len); h.baseYards = h.yards; h.teeY = 0;
    // five pin positions: the designed one and one in each quarter of the green
    h.pins = [h.pin];
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
      const u = q[0] * h.green.rx * 0.5, v = q[1] * h.green.ry * 0.5, c = Math.cos(h.green.rot), s = Math.sin(h.green.rot);
      h.pins.push({ x: h.green.x + u * c - v * s, y: h.green.y + u * s + v * c });
    });
    // a shaped green may have carved away the spot a pin was meant to go: bring it back onto the putting surface
    h.pins.forEach(function (p) { for (let k = 0; k < 14 && !inEll(p.x, p.y, h.green, -2.5); k++) { p.x = h.green.x + (p.x - h.green.x) * 0.85; p.y = h.green.y + (p.y - h.green.y) * 0.85; } });
    h.centre[h.centre.length - 1] = [h.pin.x, h.pin.y];
    let minX = 0, maxX = 0, maxY = 0;
    const ext = h.centre.map(function (p) { return [p[0], p[1], 0]; })
      .concat(h.bunkers.concat(h.water).map(function (e) { return [e.x, e.y, Math.max(e.rx, e.ry)]; }));
    h.streams.forEach(function (s) { s.pts.forEach(function (p) { ext.push([p[0], p[1], -40]); }); });
    (r.alt || []).forEach(function (pl) { pl.forEach(function (p) { ext.push([p[0], p[1], r.fwW / 2]); }); });      // a stream may run to the edge of the hole but does not widen it much
    ext.forEach(function (p) { minX = Math.min(minX, p[0] - p[2]); maxX = Math.max(maxX, p[0] + p[2]); maxY = Math.max(maxY, p[1] + p[2]); });
    h.bounds = { minX: minX - 62, maxX: maxX + 62, minY: -34, maxY: maxY + 42 };
    // Out of bounds (19 Nov): the rectangle stays the edge of the hole, but a staked line runs inside it, 45 yd beyond the fairway
    // edge (more round the green, lakes and bunkers). Where a far-off-line hazard sits out there, the line follows the hazard's outer bank,
    // so a wild miss finds the hazard first and anything wider is out. Not on the Moon.
    {
      const OBM = 45, hw = r.fwW / 2, lines = [h.centre].concat(h.fw || []), haz = h.bunkers.concat(h.water), far = h.streams.filter(function (s) { return s.far; });
      h.inb = st.moon ? null : function (x, y) {
        for (let k = 0; k < lines.length; k++) if (polyDist(x, y, lines[k]) <= hw + OBM) return true;
        if (inEll(x, y, h.green, 32)) return true;
        for (let k = 0; k < haz.length; k++) if (inEll(x, y, haz[k], 14)) return true;
        for (let k = 0; k < far.length; k++) { const s = far[k]; if (x > s.x0 - 2 && x < s.x1 + 2 && y > s.y0 - 2 && y < s.y1 + 2 && polyDist(x, y, s.pts) <= s.w / 2 + 7) return true; }
        return false;
      };
      // the line itself: crossing points on a 2 yd grid, thinned to a dot every 3 yd and a white stake about every 22 yd
      h.oobDots = []; h.oobStakes = [];
      if (h.inb) {
        const b = h.bounds, G = 2, nx = Math.floor((b.maxX - b.minX) / G), ny = Math.floor((b.maxY - b.minY) / G), grid = new Uint8Array((nx + 1) * (ny + 1));
        for (let j = 0; j <= ny; j++) for (let k = 0; k <= nx; k++) grid[j * (nx + 1) + k] = h.inb(b.minX + k * G, b.minY + j * G) ? 1 : 0;
        const raw = [];
        for (let j = 0; j <= ny; j++) for (let k = 0; k <= nx; k++) {
          const v = grid[j * (nx + 1) + k], x = b.minX + k * G, y = b.minY + j * G;
          if (k < nx && grid[j * (nx + 1) + k + 1] !== v) raw.push([x + G / 2, y]);
          if (j < ny && grid[(j + 1) * (nx + 1) + k] !== v) raw.push([x, y + G / 2]);
        }
        const thin = function (pts, gap) {
          const out = [], cell = {}, key = function (x, y) { return Math.floor(x / gap) + ',' + Math.floor(y / gap); };
          pts.forEach(function (p) {
            const cx = Math.floor(p[0] / gap), cy = Math.floor(p[1] / gap);
            for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const l = cell[(cx + a) + ',' + (cy + c)]; if (l) for (let m = 0; m < l.length; m++) if (Math.hypot(l[m][0] - p[0], l[m][1] - p[1]) < gap) return; }
            const kk = key(p[0], p[1]); (cell[kk] || (cell[kk] = [])).push(p); out.push(p);
          });
          return out;
        };
        h.oobDots = thin(raw, 3);
        h.oobStakes = thin(h.oobDots, 22);
      }
    }

    // Trees line the corridor, seeded so each hole always looks the same.
    const rng = mulberry32((i + 1) * 7919 + cur * 500009);
    const b = h.bounds, clear = Math.max(r.fwW / 2 + 10, 25), TM = 45;
    if (st.moon) h.bunkers.forEach(function (e) { e.fwy = h.fw.some(function (pl) { return polyDist(e.x, e.y, pl) < r.fwW / 2 + 0.5 * Math.min(e.rx, e.ry); }); });      // craters sitting in the fairway are dug deeper (20 Nov)
    if (st.moon) {                           // big old craters out beyond the fairways
      const cr = mulberry32((i + 1) * 3571 + 77); h.craters = [];
      for (let n = 0; n < 400 && h.craters.length < 14; n++) {
        const x = h.bounds.minX + cr() * (h.bounds.maxX - h.bounds.minX), y = h.bounds.minY + cr() * (h.bounds.maxY - h.bounds.minY), cR = 9 + cr() * 22;
        if (polyDist(x, y, h.centre) < cR + r.fwW / 2 + 14 || Math.hypot(x, y) < cR + 30 || inEll(x, y, h.green, cR + 12)) continue;
        if (h.craters.some(function (c) { return Math.hypot(c.x - x, c.y - y) < c.r + cR; })) continue;
        h.craters.push({ x: x, y: y, r: cR, d: cR * 0.18 });
      }
    }
    h.trees = [];
    // (17 Nov) Some holes are lined with trees: a row each side a little beyond the first cut, from the landing area to short of the green.
    const LINE = { park: 0.45, cedar: 0.45, azalea: 0.45, alpine: 0.4, lakes: 0.35, heath: 0.3, tropic: 0.3 }[h.sid] || 0;
    const tlr = mulberry32(i * 7907 + cur * 389 + 3);
    let lined = 0;
    if (tlr() < LINE) {
      const cl = h.centre; let tot = 0; for (let q = 0; q < cl.length - 1; q++) tot += Math.hypot(cl[q + 1][0] - cl[q][0], cl[q + 1][1] - cl[q][1]);
      const stop = tot - Math.max(h.green.rx, h.green.ry) - 22;
      [-1, 1].forEach(function (side) {
        const off = r.fwW / 2 + 11 + tlr() * 4;
        for (let sv = 45 + tlr() * 8; sv < stop; sv += 9 + tlr() * 4) {
          let q = 0, rem = sv; for (; q < cl.length - 2; q++) { const l = Math.hypot(cl[q + 1][0] - cl[q][0], cl[q + 1][1] - cl[q][1]); if (rem <= l) break; rem -= l; }
          const dx = cl[q + 1][0] - cl[q][0], dy = cl[q + 1][1] - cl[q][1], l = Math.hypot(dx, dy) || 1, o = off + (tlr() - 0.5) * 3;
          const x = cl[q][0] + dx / l * rem + dy / l * o * side + (tlr() - 0.5) * 2, y = cl[q][1] + dy / l * rem - dx / l * o * side + (tlr() - 0.5) * 2;
          const sz = treeSize(x, y, 0.5), rad = (st.treeR[0] + tlr() * st.treeR[1]) * (0.7 + 0.3 * sz), ht = (st.treeH[0] + tlr() * st.treeH[1]) * sz, tone = tlr();
          if (polyDist(x, y, h.centre) < r.fwW / 2 + 8) continue;
          if (h.fw.some(function (pl) { return polyDist(x, y, pl) < r.fwW / 2 + 8; })) continue;
          if (inEll(x, y, h.green, 15) || h.bunkers.some(function (e) { return inEll(x, y, e, 6); }) || h.water.some(function (e) { return inEll(x, y, e, 5); })) continue;
          { const sn = h.streamAt(x, y); if (sn && sn.d < 4) continue; }
          if (h.trees.some(function (t) { return Math.hypot(t.x - x, t.y - y) < (t.r + rad) * 0.85; })) continue;
          h.trees.push({ x: x, y: y, r: rad, h: ht, tone: tone, hit: false }); lined++;
        }
      });
      if (lined) h.feat = h.feat ? h.feat + ', tree-lined' : 'Tree-lined';
    }
    // The rest are scattered, thin near the edge of play and thickening into woods the further you stray (17 Nov).
    // On the Moon the "trees" are base buildings and keep their old spread.
    const keepP = function (d) { return st.moon ? (d < 55 ? 0.85 : 0.45) : Math.min(0.95, 0.22 + 0.73 * Math.max(0, d - clear) / 45); };
    for (let n = 0; n < 3400 && h.trees.length < st.trees * (st.moon ? 1 : 1.15) + lined; n++) {
      const x = b.minX - TM + rng() * (b.maxX - b.minX + 2 * TM), y = b.minY - TM + rng() * (b.maxY - b.minY + 2 * TM);
      const sz = st.moon ? 1 : treeSize(x, y, 1), rad = (st.treeR[0] + rng() * st.treeR[1]) * (0.7 + 0.3 * sz), ht = (st.treeH[0] + rng() * st.treeH[1]) * sz, tone = rng(), keep = rng();
      const d = polyDist(x, y, h.centre);
      if (d < clear || Math.hypot(x, y - Math.max(-15, Math.min(30, y))) < 24) continue;
      if (r.alt && r.alt.some(function (pl) { return polyDist(x, y, pl) < r.fwW / 2 + 9; })) continue;
      if (keep > keepP(d)) continue;
      if (inEll(x, y, h.green, 15)) continue;
      if (h.bunkers.some(function (e) { return inEll(x, y, e, 6); })) continue;
      if (h.water.some(function (e) { return inEll(x, y, e, 5); })) continue;
      if (h.craters && h.craters.some(function (c) { return Math.hypot(x - c.x, y - c.y) < c.r * 1.4 + rad; })) continue;
      { const sn = h.streamAt(x, y); if (sn && sn.d < 4) continue; }
      if (h.trees.some(function (t) { return Math.hypot(t.x - x, t.y - y) < (t.r + rad) * 0.85; })) continue;
      h.trees.push({ x: x, y: y, r: rad, h: ht, tone: tone, hit: false });
    }
    if (st.moon) {                           // boulder fields: ejecta thrown out round the old craters, and fields of rocks in the rough. Solid.
      const br = mulberry32((i + 1) * 4421 + 13), rocks = [], cl = h.centre;
      const okRock = function (x, y, rr) {
        if (Math.hypot(x, y) < 28 || polyDist(x, y, h.centre) < r.fwW / 2 + 6 + rr || h.fw.some(function (pl) { return polyDist(x, y, pl) < r.fwW / 2 + 6 + rr; })) return false;
        if (inEll(x, y, h.green, 10 + rr) || h.bunkers.some(function (e) { return inEll(x, y, e, 2 + rr); }) || h.water.some(function (e) { return inEll(x, y, e, 3 + rr); })) return false;
        { const sn = h.streamAt(x, y); if (sn && sn.d < 3 + rr) return false; }
        if (h.craters.some(function (c) { return Math.hypot(x - c.x, y - c.y) < c.r * 1.05 + rr; })) return false;
        return !h.trees.concat(rocks).some(function (t) { return Math.hypot(t.x - x, t.y - y) < t.r + rr + 0.6; });
      };
      const put = function (x, y, big) { const rr = 0.4 + Math.pow(br(), 2.2) * (big ? 2.2 : 1.4); if (okRock(x, y, rr)) rocks.push({ x: x, y: y, r: rr, h: rr * 1.5, tone: br(), hit: false, rock: true }); };
      h.craters.forEach(function (c) { if (br() < 0.45) { const a0 = br() * 6.28, n = 3 + Math.floor(br() * 6); for (let k = 0; k < n; k++) { const a = a0 + (br() - 0.5) * 2.2, d = c.r * (1.1 + br() * 0.7); put(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, true); } } });
      let tot = 0; for (let q = 0; q < cl.length - 1; q++) tot += Math.hypot(cl[q + 1][0] - cl[q][0], cl[q + 1][1] - cl[q][1]);
      const fields = 2 + Math.floor(br() * 3);
      for (let f = 0; f < fields; f++) {
        let sv = 60 + br() * Math.max(10, tot - 90), q = 0; for (; q < cl.length - 2; q++) { const l = Math.hypot(cl[q + 1][0] - cl[q][0], cl[q + 1][1] - cl[q][1]); if (sv <= l) break; sv -= l; }
        const dx = cl[q + 1][0] - cl[q][0], dy = cl[q + 1][1] - cl[q][1], l = Math.hypot(dx, dy) || 1, o = (br() < 0.5 ? -1 : 1) * (r.fwW / 2 + 10 + br() * 30);
        const fx = cl[q][0] + dx / l * sv + dy / l * o, fy = cl[q][1] + dy / l * sv - dx / l * o, n = 5 + Math.floor(br() * 7);
        for (let k = 0; k < n; k++) { const a = br() * 6.28, d = Math.sqrt(br()) * 11; put(fx + Math.cos(a) * d, fy + Math.sin(a) * d, false); }
      }
      h.trees = h.trees.concat(rocks); h.rocks = rocks.length;
    }
    if (st.bloom) {                          // flowering shrubs round the greens and along the edges of play
      const bl = st.bloom, br = mulberry32(i * 977 + cur * 131 + 5), cl = h.centre;
      let total = 0; for (let k = 0; k < cl.length - 1; k++) total += Math.hypot(cl[k + 1][0] - cl[k][0], cl[k + 1][1] - cl[k][1]);
      const along = function (sv) { for (let k = 0; k < cl.length - 1; k++) { const dx = cl[k + 1][0] - cl[k][0], dy = cl[k + 1][1] - cl[k][1], l = Math.hypot(dx, dy); if (sv <= l || k === cl.length - 2) return [cl[k][0] + dx * Math.min(1, sv / l), cl[k][1] + dy * Math.min(1, sv / l), dx / l, dy / l]; sv -= l; } };
      for (let n = 0, tries = 0; n < bl.n && tries < 900; tries++) {
        let x, y;
        if (br() < 0.4) { const a = br() * 6.28, d = Math.max(h.green.rx, h.green.ry) + 9 + br() * 16; x = h.green.x + Math.cos(a) * d; y = h.green.y + Math.sin(a) * d; }
        else { const p = along(60 + br() * Math.max(10, total - 80)), side = br() < 0.5 ? -1 : 1, o = r.fwW / 2 + 9 + br() * 22; x = p[0] + p[3] * o * side; y = p[1] - p[2] * o * side; }
        const rad = bl.r[0] + br() * (bl.r[1] - bl.r[0]), ht = bl.h[0] + br() * (bl.h[1] - bl.h[0]);
        if (Math.hypot(x, y - Math.max(-15, Math.min(30, y))) < 30 || inEll(x, y, h.green, 7) || polyDist(x, y, h.centre) < r.fwW / 2 + 5) continue;
        if (h.fw.some(function (pl) { return polyDist(x, y, pl) < r.fwW / 2 + 5; })) continue;
        if (h.bunkers.some(function (e) { return inEll(x, y, e, 3 + rad); }) || h.water.some(function (e) { return inEll(x, y, e, 2 + rad); })) continue;
        { const sn = h.streamAt(x, y); if (sn && sn.d < 3 + rad) continue; }
        if (h.trees.some(function (t) { return Math.hypot(t.x - x, t.y - y) < (t.r + rad) * 0.8; })) continue;
        h.trees.push({ x: x, y: y, r: rad, h: ht, tone: br(), hit: false, bush: 1 + Math.floor(br() * bl.cols.length) });
        n++;
      }
    }

    // The 18th: room for the clubhouse and its car park behind the green (drawn by view3d addDetails). Trees inside the plot are cleared.
    // The Moon's clubhouse (20 Nov), behind the 9th green: a big glass dome with two smaller ones and a habitat tube, and beside it
    // an Apollo lunar module. The domes are base buildings, so they're solid like the rest; the lander is solid too (drawn in moonBase).
    if (i === 8 && st.moon) {
      const c = h.centre, p0 = c[c.length - 2], dl = Math.hypot(h.green.x - p0[0], h.green.y - p0[1]) || 1, dx = (h.green.x - p0[0]) / dl, dy = (h.green.y - p0[1]) / dl;
      const back = Math.max(h.green.rx, h.green.ry) + 42, cx = h.green.x + dx * back, cy = h.green.y + dy * back;
      h.club = { x: cx, y: cy, dx: dx, dy: dy, s: 1, moon: true };
      h.trees = h.trees.filter(function (t) { return Math.hypot(t.x - cx, t.y - cy) > 62 + t.r; });
      h.craters = h.craters.filter(function (k) { return Math.hypot(k.x - cx, k.y - cy) > 62 + k.r * 1.4; });
      const at = function (along, side) { return [cx + dx * along + dy * side, cy + dy * along - dx * side]; };
      const P = [[0, 0, 15, 12, 0.05], [-4, 25, 8.5, 7, 0.1], [-4, -25, 8.5, 7, 0.15], [-2, 13, 4, 4, 0.3], [-2, -13, 4, 4, 0.3]];
      P.forEach(function (q) { const xy = at(q[0], q[1]); h.trees.push({ x: xy[0], y: xy[1], r: q[2], h: q[3], tone: q[4], hit: false, club: true }); });
      const lm = at(-14, 46); h.trees.push({ x: lm[0], y: lm[1], r: 3, h: 7, tone: 0.5, hit: false, lm: true });
      h.feat = h.feat ? h.feat + ', the clubhouse' : 'The clubhouse behind the green';
    }
    if (i === 17 && !st.moon) {
      const c = h.centre, p0 = c[c.length - 2], dl = Math.hypot(h.green.x - p0[0], h.green.y - p0[1]) || 1, dx = (h.green.x - p0[0]) / dl, dy = (h.green.y - p0[1]) / dl;
      // the major venues get grander houses (19 Nov): Royal Breakwater, Azalea, Cedar Hollow, Kettle Lakes, and Leviathan for the Champions Final
      const cs = { royal: 1.4, azalea: 1.35, cedar: 1.3, lakes: 1.3, crag: 1.25 }[h.sid] || 1;
      const gr = Math.max(h.green.rx, h.green.ry), back = gr + 46 + 12 * cs;
      h.club = { x: h.green.x + dx * back, y: h.green.y + dy * back, dx: dx, dy: dy, s: cs };
      h.trees = h.trees.filter(function (t) {
        const ox = t.x - h.club.x, oy = t.y - h.club.y, along = ox * dx + oy * dy, side = ox * dy - oy * dx;
        return !(Math.abs(side) < (along > 0 ? 56 * cs + 32 : 56 * cs) + t.r && along > -32 * cs - t.r && along < 30 * cs + 42 + t.r);      // house and terrace, car park and its drive
      });
    }
    // Scenery lines and flocks (17 Nov), all seeded per hole and kept clear of the play, water and greens. Scenery only: balls ignore them.
    {
      const sr = mulberry32(i * 4421 + cur * 977 + 19), cl = h.centre;
      let tot = 0; for (let q = 0; q < cl.length - 1; q++) tot += Math.hypot(cl[q + 1][0] - cl[q][0], cl[q + 1][1] - cl[q][1]);
      const at = function (sv, o) {
        let q = 0, rem = Math.max(0, sv); for (; q < cl.length - 2; q++) { const l = Math.hypot(cl[q + 1][0] - cl[q][0], cl[q + 1][1] - cl[q][1]); if (rem <= l) break; rem -= l; }
        const dx = cl[q + 1][0] - cl[q][0], dy = cl[q + 1][1] - cl[q][1], l = Math.hypot(dx, dy) || 1;
        return [cl[q][0] + dx / l * rem + dy / l * o, cl[q][1] + dy / l * rem - dx / l * o];
      };
      const open = function (x, y, pad) {
        if (inEll(x, y, h.green, pad + 6) || h.water.some(function (e) { return inEll(x, y, e, pad + 2); }) || h.bunkers.some(function (e) { return inEll(x, y, e, pad + 1); })) return false;
        const sn = h.streamAt(x, y); return !(sn && sn.d < pad + 1);
      };
      // a dry-stone wall down one side of the hole, broken where it would cross water or sand
      h.walls = [];
      if (st.walls && sr() < st.walls) {
        const side = sr() < 0.5 ? -1 : 1, off = side * (r.fwW / 2 + 44 + sr() * 12); let run = [];
        for (let sv = -20; sv < tot + 30; sv += 4) {
          const p = at(sv, off);
          if (open(p[0], p[1], 1) && polyDist(p[0], p[1], h.centre) > r.fwW / 2 + 30) run.push(p); else { if (run.length > 2) h.walls.push(run); run = []; }
        }
        if (run.length > 2) h.walls.push(run);
      }
      // a few sheep grazing well out of play
      h.sheep = [];
      if (st.sheep && sr() < st.sheep) {
        const side = sr() < 0.5 ? -1 : 1, c = at(80 + sr() * Math.max(10, tot - 160), side * (r.fwW / 2 + 48 + sr() * 25)), n = 4 + Math.floor(sr() * 6);
        for (let s = 0, tries = 0; s < n && tries < 40; tries++) {
          const x = c[0] + (sr() - 0.5) * 18, y = c[1] + (sr() - 0.5) * 18;
          if (!open(x, y, 2) || polyDist(x, y, h.centre) < r.fwW / 2 + 34) continue;
          h.sheep.push({ x: x, y: y, rot: sr() * 6.28, s: 0.85 + sr() * 0.3 }); s++;
        }
      }
      // a railway line running past the hole beyond the boundary
      h.rail = null;
      if (st.rail && sr() < st.rail) {
        const side = sr() < 0.5 ? -1 : 1, off = side * (r.fwW / 2 + 82 + sr() * 10), pts = [];
        for (let sv = -60; sv <= tot + 60; sv += 10) pts.push(at(sv, off));
        h.rail = pts;
      }
    }

    // Terrain: rolling hills, with the tee, water, green and bunkers shaped into it.
    const hr = mulberry32((i + 1) * 104729 + cur * 7001);
    const ph = [hr() * 6.28, hr() * 6.28, hr() * 6.28, hr() * 6.28];
    const WL = [(70 + hr() * 40) * st.wave, (110 + hr() * 60) * st.wave, (55 + hr() * 30) * st.wave];
    // Every hole climbs or drops between tee and green, and may rise or dip in the middle. Hand-built holes can fix the figure;
    // holes with a long lake are kept flatter so the water sits naturally.
    const er = mulberry32((i + 1) * 3571 + cur * 91), bigWater = h.water.some(function (e) { return Math.max(e.rx, e.ry) > 40; }), ek = bigWater ? 0.35 : 1;
    const elev = r.elev !== undefined ? r.elev : (er() * 2 - 1) * st.elev * ek, mid = (er() * 2 - 1) * st.elev * 0.5 * ek * (r.elev !== undefined ? 0.3 : 1);
    const elevLen = Math.max(60, h.pin.y);
    h.elev = elev;
    // Humps and hollows (19 Nov: lumpier fairways on certain courses and holes): short-wave ground, a yard or so from crest to
    // hollow and 30 to 60 yd apart, over fairway and rough alike. Strongest on the links and Royal Breakwater, some on the headland and the
    // heath, and about one hole in five elsewhere; how lumpy varies hole by hole. Greens and tees are shaped over it as before, so they
    // stay smooth, and water levels allow for it. A ball rolls off the humps and stances vary more.
    const lr = mulberry32((i + 1) * 6151 + cur * 409), LUMP = { links: 0.5, royal: 0.6, crag: 0.4, heath: 0.3, moon: 0.4 }[h.sid];
    const lumpK = LUMP ? LUMP * (0.5 + lr() * 0.8) : (lr() < 0.2 ? 0.25 + lr() * 0.15 : 0), lp = [lr() * 6.28, lr() * 6.28, lr() * 6.28, lr() * 6.28];
    h.lumps = +lumpK.toFixed(2);
    // On the Moon the fairways are also pocked with small shallow craters, 3 to 9 yd across the bowl, a raised lip round each
    const pocks = [];
    if (st.moon) {
      const cl = h.centre;
      let tot = 0; for (let q = 0; q < cl.length - 1; q++) tot += Math.hypot(cl[q + 1][0] - cl[q][0], cl[q + 1][1] - cl[q][1]);
      const n0 = Math.round(tot / 22);
      for (let n = 0, tries = 0; n < n0 && tries < 600; tries++) {
        let sv = 40 + lr() * Math.max(10, tot - 40), q = 0; for (; q < cl.length - 2; q++) { const l = Math.hypot(cl[q + 1][0] - cl[q][0], cl[q + 1][1] - cl[q][1]); if (sv <= l) break; sv -= l; }
        const dx = cl[q + 1][0] - cl[q][0], dy = cl[q + 1][1] - cl[q][1], l = Math.hypot(dx, dy) || 1, o = (lr() - 0.5) * 2 * (r.fwW / 2 + 30);
        const x = cl[q][0] + dx / l * sv + dy / l * o, y = cl[q][1] + dy / l * sv - dx / l * o, pr = 3 + Math.pow(lr(), 1.6) * 6;
        if (Math.hypot(x, y) < 30 || inEll(x, y, h.green, pr + 10) || h.bunkers.some(function (e) { return inEll(x, y, e, pr + 3); }) || h.water.some(function (e) { return inEll(x, y, e, pr + 4); })) continue;
        if (pocks.some(function (c) { return Math.hypot(c[0] - x, c[1] - y) < c[2] + pr + 2; })) continue;
        pocks.push([x, y, pr, pr * (h.fw.some(function (pl) { return polyDist(x, y, pl) < r.fwW / 2; }) ? 0.12 : 0.07)]); n++;
      }
    }
    h.pocks = pocks.length;
    function lumps(x, y) {
      let pz = 0;
      for (let k = 0; k < pocks.length; k++) {
        const c = pocks[k], ex = x - c[0], ey = y - c[1]; if (ex > c[2] * 1.5 || ex < -c[2] * 1.5 || ey > c[2] * 1.5 || ey < -c[2] * 1.5) continue;
        const d = Math.hypot(ex, ey) / c[2]; if (d < 1) pz -= c[3] * (1 - d * d); else if (d < 1.5) pz += c[3] * 0.3 * (1 - (d - 1) / 0.5);
      }
      return pz + lumpK * (0.6 * Math.sin(x / 9 + lp[0]) * Math.cos(y / 11 + lp[1]) + 0.35 * Math.sin((x + 0.6 * y) / 6 + lp[2]) + 0.2 * Math.cos((x - 0.8 * y) / 4.5 + lp[3]));
    }
    // dunes and humps are worn flat beside running water, so a burn doesn't have to cut a trench through them (1 = none nearby)
    const wetS = (r.streams || []).filter(function (q) { return q.kind !== 'canyon' && q.kind !== 'ravine' && q.kind !== 'wash'; });
    function nearBurn(x, y) {
      if (!wetS.length || st.moon) return 1;
      let f = 1;
      for (let k = 0; k < wetS.length; k++) { const q = wetS[k], d = polyDist(x, y, q.pts) - q.w / 2; if (d < 16) f = Math.min(f, sstep(2, 16, d)); }
      return f;
    }
    function hills(x, y) {
      const t = Math.max(0, Math.min(1, y / elevLen));
      return elev * (1 - t) + mid * Math.sin(Math.PI * t) + st.hill * (1.3 * Math.sin(x / WL[0] + ph[0]) * Math.cos(y / WL[1] + ph[1]) +
        0.9 * Math.sin((x * 0.6 + y) / WL[1] + ph[2]) + 0.5 * Math.cos((x - y * 0.5) / WL[2] + ph[3])) + nearBurn(x, y) * ((st.dunes ? dune(x, y) : 0) + (lumpK || pocks.length ? lumps(x, y) : 0));
    }
    // Dunes (17 Nov): on the links courses, ridges of sandy ground rise either side of the hole, the first about 30 yd beyond the
    // fairway edge and another behind it, with hummocks between, fading out round the tee and the green. Real ground: a ball out there
    // finishes on a slope. h.dune(x, y) gives the dune height alone (the view plants marram grass where it is high).
    const gR = Math.max(h.green.rx, h.green.ry);
    function dune(x, y) {
      const d = polyDist(x, y, h.centre) - r.fwW / 2; if (d < 12) return 0;
      const n1 = Math.sin(x * 0.045 + ph[0]) * Math.cos(y * 0.031 + ph[1]), n2 = Math.sin(x * 0.11 - y * 0.07 + ph[2]), n3 = Math.cos(x * 0.19 + y * 0.13 + ph[3]);
      const dR = 30 + 7 * n1;
      let z = st.dunes * (Math.exp(-Math.pow((d - dR) / 8.5, 2)) + 0.7 * Math.exp(-Math.pow((d - dR - 26) / 11, 2)) + 0.35 * sstep(55, 90, d)) * (0.65 + 0.35 * n2);
      z += 0.7 * Math.max(0, n3) * sstep(14, 26, d);
      z *= sstep(gR + 8, gR + 30, Math.hypot(x - h.green.x, y - h.green.y)) * sstep(22, 45, Math.hypot(x, y - Math.max(-15, Math.min(30, y))));
      return z;
    }
    h.dune = st.dunes ? dune : function () { return 0; };
    function sstep(a, c, v) { const t = Math.max(0, Math.min(1, (v - a) / (c - a))); return t * t * (3 - 2 * t); }
    function ellQ(px, py, e, grow) {
      const dx = px - e.x, dy = py - e.y, c = Math.cos(e.rot), s = Math.sin(e.rot);
      const u = dx * c + dy * s, v = -dx * s + dy * c;
      const k = shapeF(e, u, v), a = e.rx * k + grow, b = e.ry * k + grow;
      return Math.sqrt((u * u) / (a * a) + (v * v) / (b * b));
    }
    const teeZ = hills(0, 0) + 0.35, g = h.green, gz = hills(g.x, g.y) + 0.3, f = g.fall;
    // a tiered green: the step runs across the green, placed in the widest gap between pin positions so no flag sits on the slope
    let tierH = 0, tierV = 0;
    if (r.tier) {
      const pv = -r.pin[0] * Math.sin(g.rot) + r.pin[1] * Math.cos(g.rot), lo = (pv - 0.5 * g.ry) / 2, hi = (pv + 0.5 * g.ry) / 2;
      tierH = r.tier[0]; tierV = (pv + 0.5 * g.ry) > (0.5 * g.ry - pv) ? lo : hi;
    }
    h.water.forEach(function (e) {
      let lo = hills(e.x, e.y);
      for (let k = 0; k < 32; k++) {
        const a = k / 32 * 6.2832, c = Math.cos(e.rot), s = Math.sin(e.rot), u = Math.cos(a) * e.rx * 1.5, v = Math.sin(a) * e.ry * 1.5;
        lo = Math.min(lo, hills(e.x + u * c - v * s, e.y + u * s + v * c), hills(e.x + (u * c - v * s) * 0.5, e.y + (u * s + v * c) * 0.5));
      }
      e.level = lo - (st.moon ? 9 : 0.35);           // on the Moon the 'water' is a bottomless pit
    });
    // Running water lies level (20 Nov: a stream on Royal Breakwater's 1st rose and fell with the ground). Each wet stream gets a water
    // level along its length that only ever falls, from its higher end to its lower: sampled every 2 yd from the ground beside it, kept at
    // least 0.55 yd below the lowest bank so far. The channel is cut down to it in heightAt and view3d.js draws a flat water surface there.
    h.streams.forEach(function (sr) {
      if (sr.kind === 'canyon' || sr.kind === 'ravine' || sr.wash || st.moon) return;
      const P = sr.pts, smp = [];
      for (let k = 0; k < P.length - 1; k++) {
        const ax = P[k][0], ay = P[k][1], bx = P[k + 1][0], by = P[k + 1][1], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 2));
        for (let j = (k ? 1 : 0); j <= n; j++) {
          const t = j / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, nx = -(by - ay) / (L || 1), ny = (bx - ax) / (L || 1), o = sr.w / 2 + 2;
          smp.push([x, y, Math.min(hills(x, y), hills(x + nx * o, y + ny * o), hills(x - nx * o, y - ny * o))]);
        }
      }
      const fwd = smp[0][2] >= smp[smp.length - 1][2];
      let lv = Infinity;
      for (let k = 0; k < smp.length; k++) { const q = smp[fwd ? k : smp.length - 1 - k]; lv = Math.min(lv, q[2] - 0.55); q[2] = lv; }
      sr.lvl = smp;                                   // [x, y, water level] every 2 yd
    });
    h.heightAt = function (x, y) {
      let z = hills(x, y);
      const dt = Math.hypot(x, y - Math.max(-15, Math.min(30, y)));     // the teeing ground runs from the championship tee (-15) to the forward tee (30)
      if (dt < 20) { const w = 1 - sstep(8, 20, dt); z = z * (1 - w) + teeZ * w; }
      for (let k = 0; k < h.water.length; k++) {
        const e = h.water[k], q = ellQ(x, y, e, 0);
        const qe = st.moon ? 1.12 : 1.5;         // a Moon pit has sheer walls, so the drop starts where the pit is drawn
        if (q < qe) {
          const w = 1 - sstep(1, qe, q); z = z * (1 - w) + (e.level + 0.15) * w;
          if (q < 1) z -= 1.35 * (1 - q * q);
        }
      }
      { const sn = h.streamAt(x, y); if (sn && sn.s.lvl && sn.d < 4) {
          // a wet stream: bed 0.45 yd under its water level, banks rising from the water's edge (0.6 yd per yd), never above the ground
          const L = streamLevel(sn.s, x, y), w4 = sn.s.w / 4, bed = L - 0.45, d = sn.d;
          z = Math.min(z, d <= -w4 ? bed : d <= 0 ? bed + 0.45 * (d + w4) / w4 : L + 0.6 * d);
        } else if (sn && !sn.s.lvl && sn.d < (sn.s.kind === 'canyon' || sn.s.kind === 'ravine' ? 5 : 3)) z -= sn.s.kind === 'canyon' ? 7 * (1 - sstep(-sn.s.w / 4, 5, sn.d)) : sn.s.kind === 'ravine' ? 5 * (1 - sstep(-sn.s.w / 3, 5, sn.d)) : (sn.s.wash ? 0.5 : 1.0) * (1 - sstep(-sn.s.w / 4, 3, sn.d)); }      // the channel and its banks (a ravine is 5 yd deep, a canyon 7)
      const qg = ellQ(x, y, g, 3.5);
      if (qg < 1.35) {
        const w = 1 - sstep(1, 1.35, qg), dx = x - g.x, dy = y - g.y;
        let zg = gz + 0.88 * (-(f[0] * dx + f[1] * dy) - f[2] * (dx * dx / (2 * g.rx) - dy * dy / (2 * g.ry)));
        if (tierH) zg += 0.7 * tierH * (sstep(-2.5, 2.5, -dx * Math.sin(g.rot) + dy * Math.cos(g.rot) - tierV) - 0.5);       // two levels with a short step between them (19 Nov: 30% lower, so the step itself is narrower and the tiers flatter)
        z = z * (1 - w) + zg * w;
      }
      for (let k = 0; k < h.bunkers.length; k++) {
        const q = ellQ(x, y, h.bunkers[k], 0);
        // Moon craters are deep but wide: depth follows the radius, so the walls stay playable (about 40 degrees at the lip)
        const dep = st.moon ? (h.bunkers[k].fwy ? Math.min(4.8, 0.62 * Math.min(h.bunkers[k].rx, h.bunkers[k].ry)) : Math.min(st.potDepth, 0.42 * Math.min(h.bunkers[k].rx, h.bunkers[k].ry))) : (st.potDepth || 0.45);
        if (q < 1) z -= dep * (1 - q * q);
        else if (st.moon && q < 1.5) z += dep * 0.2 * (1 - (q - 1) / 0.5) * sstep(1.0, 1.5, qg);        // a raised rim, faded out so it never tilts the green
      }
      if (h.craters) for (let k = 0; k < h.craters.length; k++) {
        const c = h.craters[k], d = Math.hypot(x - c.x, y - c.y) / c.r;
        if (d < 1) z -= c.d * (1 - d * d); else if (d < 1.4) z += c.d * 0.25 * (1 - (d - 1) / 0.4);
      }
      return z;
    };
    h.trees.forEach(function (t) { t.gh = h.heightAt(t.x, t.y); });
    // no pin on a slope a ball can't stop on (a tier's step, say): move it to the flattest green within 4 yd
    h.pins.forEach(function (p) {
      const gr = function (x, y) { const s = slopeAt(h, x, y); return Math.hypot(s.x, s.y) / G; };
      if (gr(p.x, p.y) <= 0.026) return;
      let best = null;
      for (let a = 0; a < 6.28; a += 0.4) for (let d = 1; d <= 4; d += 1) { const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
        if (!inEll(x, y, h.green, -2.5)) continue; const v = gr(x, y); if (!best || v < best[0]) best = [v, x, y]; }
      if (best) { p.x = best[1]; p.y = best[2]; }
    });
    cache[key] = h;
    return h;
  }

  const TEES = [30, 15, 0, -15];
  const GREEN_MAX = 0.024;          // steepest grade allowed on a green's fall and saddle (see build)
  const OLD_TEE = { 18: 30, 9: 15, '-9': -15 };   // rounds saved before the tees were spread out          // forward (round 1) to championship (round 4), in yards from the hole's base tee
  function lieAt(h, x, y) {
    const b = h.bounds;
    if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return 'ob';
    if (h.inb && !h.inb(x, y)) return 'ob';
    for (let i = 0; i < h.bunkers.length; i++) if (inEll(x, y, h.bunkers[i])) return 'bunker';     // a bunker cutting into a green is sand, as drawn
    if (inEll(x, y, h.green)) return 'green';
    if (inEll(x, y, h.green, 3.5)) return 'fringe';
    for (let i = 0; i < h.water.length; i++) if (inEll(x, y, h.water[i])) return 'water';
    { const sn = h.streamAt(x, y); if (sn && sn.d <= 0) return sn.s.wash ? 'bunker' : 'water'; }
    let fd = 1e9;
    for (let i = 0; i < h.fw.length; i++) fd = Math.min(fd, polyDist(x, y, h.fw[i]));
    if (fd <= h.fwW / 2) return 'fairway';
    if (fd <= h.fwW / 2 + (h.style.semiW || 4)) return 'semi';       // first cut
    if (Math.abs(x) < 5 && TEES.some(function (t) { return Math.abs(y - t) < 4.5; })) return 'tee';     // four tee boxes, rough between them
    if (h.style.straw) for (let i = 0; i < h.trees.length; i++) { const t = h.trees[i], dx = x - t.x, dy = y - t.y, rr = t.r + 2.5; if (!t.bush && dx * dx + dy * dy < rr * rr) return 'straw'; }      // pine straw under the trees
    return 'rough';
  }

  // Downhill acceleration from the terrain gradient.
  function slopeAt(h, x, y) {
    const d = 0.3;
    return { x: -G * (h.heightAt(x + d, y) - h.heightAt(x - d, y)) / (2 * d),
      y: -G * (h.heightAt(x, y + d) - h.heightAt(x, y - d)) / (2 * d) };
  }

  root.Course = { TEES: TEES, count: 18, build: build, lieAt: lieAt, slopeAt: slopeAt, inEll: inEll, polyDist: polyDist,
    courses: COURSES.map(function (c, k) { return { index: k, name: c.name, blurb: c.blurb, unlock: c.unlock, major: c.major, fix: c.fix, secret: !!c.secret, nine: !!c.nine }; }),
    // Today's pin and tee for a hole, fixed by the round's seed so it stays put for the whole round.
    setup: function (h, seed, tee, hard) {
      const r = mulberry32((seed | 0) * 31 + h.index * 977 + cur * 13);
      h.pin = h.pins[Math.floor(r() * h.pins.length)]; h.teeY = [0, 15, 30][Math.floor(r() * 3)]; if (tee !== undefined && tee !== null) h.teeY = OLD_TEE[tee] !== undefined ? OLD_TEE[tee] : tee; h.yards = Math.round(h.baseYards - h.teeY);
      if (hard) {                              // major week: the pin is tucked close to the edge, by the sand or water where it can be
        const g = h.green, haz = h.bunkers.concat(h.water), ok = function (x, y) { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; if (lieAt(h, x + Math.cos(a) * 2, y + Math.sin(a) * 2) !== 'green') return false; } return true; };
        let best = null, bs = 1e9;
        h.pins.slice(1).forEach(function (p) {
          [1.4, 1.25, 1.1, 1].some(function (k) {
            const x = g.x + (p.x - g.x) * k, y = g.y + (p.y - g.y) * k; if (!ok(x, y)) return false;
            let near = 60; haz.forEach(function (e) { near = Math.min(near, Math.hypot(x - e.x, y - e.y) - Math.max(e.rx, e.ry)); });
            const sc = near - Math.hypot(x - g.x, y - g.y) * 0.5; if (sc < bs) { bs = sc; best = { x: x, y: y }; } return true;
          });
        });
        if (best) h.pin = best;
      }
    },
    setCourse: function (k) { cur = Math.max(0, Math.min(COURSES.length - 1, k | 0)); },
    get current() { return cur; },
    get par() { return COURSES[cur].holes.reduce(function (s, r) { return s + r.par; }, 0); },
    get yards() { let y = 0; for (let i = 0; i < 18; i++) y += build(i).yards; return y; } };
})(typeof window !== 'undefined' ? window : globalThis);

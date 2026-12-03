/* 3D view: builds each hole as terrain, trees, water and sky with three.js.
   World coordinates are yards (x right, y down the hole, z up); three.js uses (x, z, -y). */
(function () {
  'use strict';
  const T = window.THREE;
  const SUN = { x: -0.5, y: -0.32, up: 0.8 };          // direction towards the sun
  const MARGIN = 60, CELL = 2;
  const HOLE_R = 0.0591, CUP_DEPTH = 0.111, STICK_R = 0.0069, BALL_R = 0.0233, FLAG_W = 0.56;   // yards: 4.25 in hole, 4 in cup, 0.5 in flagstick, 1.68 in ball, 20 in flag
  const VIS_D = 8.3;                               // beyond this camera distance the ball and flagstick are drawn larger so they stay visible; the hole is always true size
  let holeU = null;                                // the terrain shader's hole cut-out: x, z and radius
  let renderer, scene, camera, holeGroup = null, terrain = null, hole = null;
  const rotAxis = new T.Vector3();
  let ballMesh, ballShadow, flagGroup, flagPole, cupMesh, detailTex, blotTex, leafTex, map = null;
  let noShadow = false;
  function setShadows(on) { noShadow = !on; if (sun) sun.castShadow = on && (!wx || wx.sun > 1.2); warmIn = 2; }
  let hemi, sun, skyMesh, rain, wx = null, golfer = null, lastT = 0;
  // Graphics quality (27 Nov): 'low', 'medium' (the default) or 'high'. Low is the old look at a lower cost: no tone mapping, a smaller
  // shadow map with hard edges, the plain sky and water, and capped resolution (game.js). Medium and High add filmic tone mapping, softer
  // shadows, a sky with a sun disc, finer ground detail, water that reflects the sky, and more varied tree colour; High uses a bigger,
  // softer shadow map, ripples on the water and more grass tufts. On the Moon: the same tone mapping, a white sun in the black sky,
  // hard shadows (no air to soften them), finer regolith grain and varied boulder colour.
  let Q = 'medium', skyEnv = null, waterMats = [], rippleTex = null, flowTex = null;
  const RIP_T = 8, FLOW_T = 5;                 // ripples repeat every 8 yd on still water; the running pattern on a stream every 5 yd
  const fineU = { value: 1 };
  const EXPO = { medium: 1.12, high: 1.12 };
  // ---------- Cloud shadows ----------
  // 27 Nov: on bright days patches of cloud shadow drift across the whole course with the wind, over everything that is lit. Done in one
  // place: three's own light code is extended so the sun's light is dimmed wherever a slow noise pattern, laid over the ground, says a
  // cloud is overhead. Shaders have no shared clock, so a second directional "light" that gives no light carries the numbers they need
  // in its colour: how far the pattern has drifted (x, y) and how much cloud there is (0 turns it off). frame() moves it with the wind.
  const cloudData = new T.DirectionalLight(0x000000, 1), cloudOff = { x: Math.random() * 40, y: Math.random() * 40 };
  let cloudCover = 0;
  (function () {
    const C = T.ShaderChunk, at = 'getDirectionalLightInfo( directionalLight, directLight );';
    if (!C.lights_fragment_begin || C.lights_fragment_begin.split(at).length !== 2 || !C.lights_pars_begin) return;
    C.lights_pars_begin += `
float cloudHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float cloudNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( cloudHash( i ), cloudHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( cloudHash( i + vec2( 0.0, 1.0 ) ), cloudHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float cloudShade( vec2 p, float cover ) { float n = cloudNoise( p ) * 0.65 + cloudNoise( p * 2.3 + 7.1 ) * 0.35; return smoothstep( 0.88 - cover, 1.12 - cover, n ); }
`;
    C.lights_fragment_begin = C.lights_fragment_begin.replace(at, at + `
		#if NUM_DIR_LIGHTS > 1
		#if UNROLLED_LOOP_INDEX == 0
		{ vec3 cloudD = directionalLights[ 1 ].color;
			if ( cloudD.z > 0.0 ) directLight.color *= 1.0 - 0.6 * cloudShade( ( geometryPosition * mat3( viewMatrix ) + cameraPosition ).xz * 0.011 + cloudD.xy, cloudD.z ); }
		#else
		directLight.color = vec3( 0.0 );
		#endif
		#endif`);
  })();
  function cloudSet() { cloudCover = wx && Q !== 'low' && wx.sun > 1.2 && !wx.rain && !wx.moon && wx.sky ? (wx.sky.cloud || 0) * 0.72 : 0; }
  function setQuality(q) {
    Q = q === 'low' || q === 'high' ? q : 'medium';
    cloudSet();
    if (!renderer) return;
    warmIn = 2;
    const lo = Q === 'low', moon = !!(wx && wx.moon);
    renderer.toneMapping = lo ? T.NoToneMapping : T.ACESFilmicToneMapping; renderer.toneMappingExposure = lo ? 1 : EXPO[Q];
    const ms = lo ? 1024 : Q === 'high' ? 4096 : 2048;
    if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    sun.shadow.radius = lo || moon ? 1 : Q === 'high' ? 3.5 : 2.5; sun.shadow.blurSamples = Q === 'high' ? 16 : 8;
    fineU.value = lo ? 0 : 1;
    if (wx) setWeather(wx);
    scene.traverse(function (o) { if (o.material) [].concat(o.material).forEach(function (m) { m.needsUpdate = true; }); });
  }
  function quality() { return Q; }
  const ray = new T.Raycaster(), tmp = new T.Vector3(), ndc = new T.Vector2();
  let vw = 1, vh = 1;

  function noiseTexture() {
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
    // fine blade-like grain in red, soft blotches in green
    const blot = new Float32Array(n * n);
    for (let k = 0; k < 60; k++) {
      const cx = Math.random() * n, cy = Math.random() * n, r = 12 + Math.random() * 30, a = (Math.random() - 0.5) * 0.5;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        let dx = Math.abs(x - cx), dy = Math.abs(y - cy); dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy);
        const q = (dx * dx + dy * dy) / (r * r); if (q < 1) blot[y * n + x] += a * (1 - q) * (1 - q);
      }
    }
    for (let i = 0; i < n * n; i++) {
      const v = 128 + (Math.random() - 0.5) * 150;
      d[i * 4] = Math.max(0, Math.min(255, v)); d[i * 4 + 1] = Math.max(0, Math.min(255, 128 + blot[i] * 255)); d[i * 4 + 2] = 128; d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4;
    return t;
  }
  // Close-up grass: thousands of fine blades, tiled every yard and a half.
  function bladeTexture() {
    const n = 512, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'); g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, n, n); g.lineCap = 'round';
    for (let i = 0; i < 16000; i++) {
      const x = Math.random() * n, y = Math.random() * n, a = (Math.random() - 0.5) * 1.5, l = 4 + Math.random() * 11, v = Math.round(128 + (Math.random() - 0.5) * 190);
      g.strokeStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; g.lineWidth = 0.8 + Math.random() * 1.2;
      [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]].forEach(function (o) {
        g.beginPath(); g.moveTo(x + o[0], y + o[1]); g.lineTo(x + o[0] + Math.sin(a) * l, y + o[1] - Math.cos(a) * l); g.stroke();
      });
    }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 16;
    return t;
  }
  function leafTexture() {
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'); g.fillStyle = 'rgb(150,150,150)'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * n, y = Math.random() * n, r = 2 + Math.random() * 6, v = Math.round(70 + Math.random() * 185);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.75)';
      [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]].forEach(function (o) { g.beginPath(); g.ellipse(x + o[0], y + o[1], r, r * 0.6, Math.random() * 3, 0, 6.3); g.fill(); });
    }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(5, 4); t.anisotropy = 8;
    return t;
  }
  function shadowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const rg = g.createRadialGradient(32, 32, 4, 32, 32, 32); rg.addColorStop(0, 'rgba(0,0,0,0.6)'); rg.addColorStop(0.5, 'rgba(0,0,0,0.3)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c);
  }

  function skyTexture(sk, o) {
    sk = sk || { top: '#2f6fc0', mid: '#5e9bdc', low: '#b9d8ee', hor: '#d6e8f1', cloud: 0.5, cloudCol: '255,255,255' }; o = o || {};
    const c = document.createElement('canvas'); c.width = 2048; c.height = 1024;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 1024), fancy = Q !== 'low';
    if (!fancy) { gr.addColorStop(0, sk.top); gr.addColorStop(0.3, sk.mid); gr.addColorStop(0.47, sk.low); gr.addColorStop(0.5, sk.hor); gr.addColorStop(1, sk.hor); }
    else {          // a smoother sky: deeper at the zenith, easing through the middle, with a pale band of haze sitting on the horizon
      const mix = function (a, b, t) { const A = new T.Color(a), B = new T.Color(b); return '#' + A.lerp(B, t).getHexString(); };
      gr.addColorStop(0, mix(sk.top, '#000000', o.moon ? 0 : 0.12)); gr.addColorStop(0.16, sk.top); gr.addColorStop(0.3, mix(sk.top, sk.mid, 0.75)); gr.addColorStop(0.38, sk.mid);
      gr.addColorStop(0.44, mix(sk.mid, sk.low, 0.6)); gr.addColorStop(0.475, sk.low); gr.addColorStop(0.495, mix(sk.low, sk.hor, 0.8)); gr.addColorStop(0.5, sk.hor); gr.addColorStop(1, sk.hor);
    }
    g.fillStyle = gr; g.fillRect(0, 0, 2048, 1024);
    if (fancy && o.disc && !sk.glow) {        // the sun itself, where the light comes from: a bright disc in a soft glow (on the Moon, no air: a hard white disc and a faint corona)
      const az = Math.atan2(-SUN.y, -SUN.x), u = ((az / (2 * Math.PI)) % 1 + 1) % 1, el = Math.atan2(SUN.up, Math.hypot(SUN.x, SUN.y));
      const sx = u * 2048, sy = (Math.PI / 2 - el) / Math.PI * 1024;
      [sx, sx - 2048, sx + 2048].forEach(function (x) {
        let rg = g.createRadialGradient(x, sy, 0, x, sy, o.moon ? 60 : 260);
        if (o.moon) { rg.addColorStop(0, 'rgba(255,255,255,0.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); }
        else { rg.addColorStop(0, 'rgba(255,250,232,0.75)'); rg.addColorStop(0.12, 'rgba(255,246,220,0.35)'); rg.addColorStop(1, 'rgba(255,240,210,0)'); }
        g.fillStyle = rg; g.fillRect(x - 260, sy - 260, 520, 520);
        rg = g.createRadialGradient(x, sy, 0, x, sy, 12); rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.75, o.moon ? '#ffffff' : 'rgba(255,252,240,1)'); rg.addColorStop(1, 'rgba(255,250,235,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(x, sy, 12, 0, 6.3); g.fill();
      });
    }
    if (sk.stars) for (let k = 0; k < 2600; k++) { const y = Math.random() * 540, b = Math.random(); g.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.75 * b * b).toFixed(2) + ')'; g.fillRect(Math.random() * 2048, y, b > 0.92 ? 2 : 1, b > 0.92 ? 2 : 1); }
    for (let k = 0; k < (sk.clouds === 0 ? 0 : sk.clouds || 26); k++) {        // clouds: clusters of soft puffs
      const cx = Math.random() * 2048, cy = 250 + Math.random() * 200, w = 90 + Math.random() * 160;
      for (let j = 0; j < 14; j++) {
        const px = cx + (Math.random() - 0.5) * w * 2, py = cy + (Math.random() - 0.5) * w * 0.28, r = w * (0.2 + Math.random() * 0.3);
        [px, px - 2048, px + 2048].forEach(function (x) {
          const rg = g.createRadialGradient(x, py, 0, x, py, r);
          rg.addColorStop(0, 'rgba(' + sk.cloudCol + ',' + sk.cloud + ')'); rg.addColorStop(1, 'rgba(' + sk.cloudCol + ',0)');
          g.fillStyle = rg; g.beginPath(); g.ellipse(x, py, r, r * 0.5, 0, 0, 6.3); g.fill();
        });
      }
    }
    if (sk.glow) {                                     // the setting sun, low on the horizon where the light comes from
      const az = Math.atan2(-SUN.y, -SUN.x), u = ((az / (2 * Math.PI)) % 1 + 1) % 1, el = Math.atan2(SUN.up, Math.hypot(SUN.x, SUN.y));
      const sx = u * 2048, sy = (Math.PI / 2 - el) / Math.PI * 1024;
      [sx, sx - 2048, sx + 2048].forEach(function (x) {
        let rg = g.createRadialGradient(x, sy, 0, x, sy, 340); rg.addColorStop(0, 'rgba(255,214,150,0.85)'); rg.addColorStop(0.25, 'rgba(255,180,110,0.45)'); rg.addColorStop(1, 'rgba(255,160,90,0)');
        g.fillStyle = rg; g.fillRect(x - 340, sy - 340, 680, 680);
        rg = g.createRadialGradient(x, sy, 0, x, sy, 22); rg.addColorStop(0, 'rgba(255,250,225,1)'); rg.addColorStop(0.7, 'rgba(255,236,180,0.95)'); rg.addColorStop(1, 'rgba(255,220,150,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(x, sy, 22, 0, 6.3); g.fill();
      });
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }

  function init(canvas) {
    renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
    scene = new T.Scene();
    scene.fog = new T.Fog(0xcfe2ec, 280, 1700);
    camera = new T.PerspectiveCamera(48, 1, 0.2, 6000);
    hemi = new T.HemisphereLight(0xe6f1ff, 0x5a7a44, 2.1); scene.add(hemi);
    sun = new T.DirectionalLight(0xfff0d2, 2.6); sun.position.set(SUN.x, SUN.up, -SUN.y); scene.add(sun); scene.add(sun.target);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);          // sharp shadows for the 130 yards around the player
    tracer(null, 0);                     // made now, hidden, so its first use in a shot costs nothing
    scene.add(cloudData);                // after the sun: the shaders take the first directional light as the sun and the second as the cloud numbers
    const sc0 = sun.shadow.camera; sc0.left = -130; sc0.right = 130; sc0.top = 130; sc0.bottom = -130; sc0.near = 10; sc0.far = 700; sc0.updateProjectionMatrix();
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.25;
    skyMesh = new T.Mesh(new T.SphereGeometry(5000, 32, 16), new T.MeshBasicMaterial({ map: skyTexture(), side: T.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    scene.add(skyMesh);
    // rain: a box of streaks that travels with the camera
    const rn = 2500, rp = new Float32Array(rn * 6);
    for (let i = 0; i < rn; i++) { const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60; rp.set([x, y, z, x + 0.12, y - 0.9, z], i * 6); }
    const rg2 = new T.BufferGeometry(); rg2.setAttribute('position', new T.BufferAttribute(rp, 3));
    rain = new T.LineSegments(rg2, new T.LineBasicMaterial({ color: 0xdfe7ee, transparent: true, opacity: 0.35, fog: false })); rain.visible = false; rain.frustumCulled = false; scene.add(rain);
    buildGolfer();
    blotTex = noiseTexture(); detailTex = bladeTexture(); leafTex = leafTexture();

    { const bt = ballTextures();                  // dimples and a printed line, so a close-up looks like a golf ball
      ballMesh = new T.Mesh(new T.SphereGeometry(1, 48, 32), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, map: bt.map, bumpMap: bt.bump, bumpScale: 1.2 }));
      ballMesh.material.transparent = true;      // drawn with the see-through pass, after its contact shadow (renderOrder 3 > 2), so the shadow can't paint over it in a low close-up
      ballMesh.userData.tex = bt; }
    ballShadow = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, depthTest: false }));
    // A real hole (18 Nov): the green is cut away inside the rim (the terrain shader discards it) and a cup sits in the gap:
    // 4.25 in across, 4 in deep, an inch of soil at the top, then the white-painted liner, dark below. Drawn at true size up close,
    // and only enlarged with distance (with the ball, the same way) so it can be seen from the fairway.
    cupMesh = new T.Group();
    { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64; const q = cv.getContext('2d');
      const gr = q.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#4a3a26'); gr.addColorStop(0.22, '#3a2d1e'); gr.addColorStop(0.23, '#f1efe8'); gr.addColorStop(0.42, '#d9d6cc'); gr.addColorStop(0.43, '#2b2b2b'); gr.addColorStop(1, '#0d0d0d');
      q.fillStyle = gr; q.fillRect(0, 0, 4, 64);
      const wall = new T.Mesh(new T.CylinderGeometry(HOLE_R, HOLE_R, CUP_DEPTH, 36, 1, true).translate(0, -CUP_DEPTH / 2, 0), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), side: T.BackSide }));
      const floor = new T.Mesh(new T.CircleGeometry(HOLE_R, 36).rotateX(-Math.PI / 2).translate(0, -CUP_DEPTH, 0), new T.MeshBasicMaterial({ color: 0x0a0a0a }));
      cupMesh.add(wall, floor); }
    flagGroup = new T.Group();
    // the flagstick: half an inch thick and 7 ft tall, standing in the bottom of the cup; the flag 20 in by 14 in
    const pole = new T.Mesh(new T.CylinderGeometry(STICK_R, STICK_R, 2.33 + CUP_DEPTH, 10).translate(0, (2.33 - CUP_DEPTH) / 2, 0), new T.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.45 }));
    const flag = new T.Mesh(new T.PlaneGeometry(FLAG_W, 0.39, 12, 4).translate(FLAG_W / 2, 2.33 - 0.2, 0), new T.MeshStandardMaterial({ color: 0xd8372a, side: T.DoubleSide, roughness: 0.8 }));
    flagGroup.add(pole, flag); flagPole = pole; flagMesh = flag; flagBase = Float32Array.from(flag.geometry.attributes.position.array); pole.castShadow = false; flag.castShadow = true;      // the stick is far thinner than a shadow texel, so its shadow only flickered
    scene.add(ballMesh, ballShadow, cupMesh, flagGroup);
  }

  // Paint the hole from above. Used as the terrain texture and as the mini-map.
  function mulb(a) { return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function paint(h, look) {
    const b = h.bounds, x0 = b.minX - MARGIN, y0 = b.minY - MARGIN, w = b.maxX - b.minX + 2 * MARGIN, ht = b.maxY - b.minY + 2 * MARGIN;
    const maxTex = Math.min(8192, renderer.capabilities.maxTextureSize);
    const S = Math.min(8, maxTex / w, maxTex / ht), col = h.style.col;
    const c = document.createElement('canvas'); c.width = Math.round(w * S); c.height = Math.round(ht * S);
    const g = c.getContext('2d');
    function pat(size, draw) { const p = document.createElement('canvas'); p.width = p.height = size; draw(p.getContext('2d'), size); return g.createPattern(p, 'repeat'); }
    const patRough = pat(64, function (q, n) {
      for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
        const r = Math.random(); q.fillStyle = r < 0.5 ? 'rgba(0,0,0,' + (r * 0.2).toFixed(3) + ')' : 'rgba(' + (h.style.moon ? '225,225,230' : '200,230,120') + ',' + ((r - 0.5) * 0.16).toFixed(3) + ')'; q.fillRect(x, y, 1, 1);
      }
    });
    const patStripe = pat(16, function (q) { q.fillStyle = 'rgba(255,255,255,0.08)'; q.fillRect(0, 0, 8, 16); q.fillStyle = 'rgba(0,0,0,0.06)'; q.fillRect(8, 0, 8, 16); });
    const patGreen = pat(6, function (q) { q.fillStyle = 'rgba(255,255,255,0.06)'; q.fillRect(0, 0, 3, 6); q.fillStyle = 'rgba(0,0,0,0.04)'; q.fillRect(3, 0, 3, 6); });
    g.setTransform(S, 0, 0, -S, -x0 * S, (y0 + ht) * S);
    const px = 1 / S;
    function ell(e, grow) {
      grow = grow || 0; g.beginPath();
      if (!e.sh) { g.ellipse(e.x, e.y, e.rx + grow, e.ry + grow, e.rot, 0, Math.PI * 2); return; }
      const s = e.sh, c = Math.cos(e.rot), sn = Math.sin(e.rot);           // a shaped green: trace its outline
      for (let k = 0; k <= 96; k++) {
        const t = k / 96 * Math.PI * 2, f = (1 + s[0] * Math.cos(2 * (t - s[1])) + s[2] * Math.cos(3 * (t - s[3]))) / s[4];
        const u = (e.rx * f + grow) * Math.cos(t), v = (e.ry * f + grow) * Math.sin(t), x = e.x + u * c - v * sn, y = e.y + u * sn + v * c;
        if (k) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath();
    }
    g.fillStyle = col.outer; g.fillRect(x0, y0, w, ht); g.fillStyle = patRough; g.fillRect(x0, y0, w, ht);
    g.fillStyle = col.rough; g.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    g.fillStyle = patRough; g.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 0.5; g.setLineDash([2, 3]);
    g.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY); g.setLineDash([]);
    if (h.style.straw) {                      // pine straw beneath the trees
      g.fillStyle = col.straw; h.trees.forEach(function (t) { if (t.bush) return; g.beginPath(); g.arc(t.x, t.y, t.r + 2.5, 0, 6.3); g.fill(); });
      g.fillStyle = 'rgba(60,35,15,0.25)'; h.trees.forEach(function (t, k) { if (t.bush || k % 3) return; g.beginPath(); g.arc(t.x + 1, t.y - 1, t.r * 0.7, 0, 6.3); g.fill(); });
    }
    g.lineJoin = 'round'; g.lineCap = 'round';
    h.fw.forEach(function (pl) {
      g.beginPath(); pl.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
      g.lineWidth = h.fwW + 2 * (h.style.semiW || 4); g.strokeStyle = col.cut; g.stroke();        // first cut
      g.lineWidth = h.fwW; g.strokeStyle = col.fw; g.stroke(); g.strokeStyle = patStripe; g.stroke();
    });
    window.Course.TEES.forEach(function (ty) {           // separate tee boxes: a mown edge, then the striped teeing ground
      g.fillStyle = col.cut; g.fillRect(-6.2, ty - 5.7, 12.4, 11.4);
      g.fillStyle = h.style.moon ? col.fw : '#66b553'; g.fillRect(-5, ty - 4.5, 10, 9); g.fillStyle = patStripe; g.fillRect(-5, ty - 4.5, 10, 9);
    });
    if (!h.style.moon) {                      // worn paths (17 Nov): one coming in beside the tees, one leaving the green for the next tee
      const sandy = h.style.dunes || h.sid === 'crag' || h.sid === 'desert', pc = sandy ? '#cdbb8a' : '#b8a983', pe = sandy ? 'rgba(120,100,60,0.35)' : 'rgba(80,70,50,0.35)';
      const gg = h.green, cl = h.centre, p0 = cl[cl.length - 2], dl = Math.hypot(gg.x - p0[0], gg.y - p0[1]) || 1, dx = (gg.x - p0[0]) / dl, dy = (gg.y - p0[1]) / dl, side = h.index % 2 ? 1 : -1;
      const gr = Math.max(gg.rx, gg.ry) + 5;
      // the path off the green (19 Nov: paths ran through bunkers): try both sides and a few angles round the green, and take the first
      // that stays at least 2 yd clear of sand, water and the green; failing that, the one that crosses least
      const Cc = window.Course, hits = function (pp) {
        let n = 0; for (let k = 0; k < pp.length - 1; k++) for (let t = 0; t < 1; t += 0.1) {
          const x = pp[k][0] + (pp[k + 1][0] - pp[k][0]) * t, y = pp[k][1] + (pp[k + 1][1] - pp[k][1]) * t;
          if (h.bunkers.some(function (e) { return Cc.inEll(x, y, e, 2); }) || h.water.some(function (e) { return Cc.inEll(x, y, e, 2); }) || (k + t > 0.3 && Cc.inEll(x, y, gg, 1.5))) n++;
          else { const sn = h.streamAt(x, y); if (sn && sn.d < 2) n++; }
        }
        return n;
      };
      let off = null, offN = 1e9;
      [side, -side].forEach(function (sd) { [0, 0.35, -0.35, 0.7, -0.7, 1.05].forEach(function (rot) {
        if (offN === 0) return;
        const c = Math.cos(rot * sd), sn = Math.sin(rot * sd), ux = dy * sd * c - dx * sn, uy = -dx * sd * c - dy * sn;      // outward from the green, swung round it
        const fx = dx * c + dy * sd * sn, fy = dy * c - dx * sd * sn;                                                       // and on towards the next tee
        const px = gg.x + ux * gr + fx * 2, py = gg.y + uy * gr + fy * 2;
        const pp = [[px, py], [px + ux * 14 + fx * 10, py + uy * 14 + fy * 10], [px + ux * 30 + fx * 26, py + uy * 30 + fy * 26], [px + ux * 44 + fx * 50, py + uy * 44 + fy * 50]];
        const n = hits(pp); if (n < offN) { off = pp; offN = n; }
      }); });
      const paths = [[[-34, -75], [-22, -44], [-15, -22], [-13.5, -4]], off];
      if (hits(paths[0]) > 0) paths[0] = [[34, -75], [22, -44], [15, -22], [13.5, -4]].map(function (p) { return p; });
      h.paths = paths;                        // grandstands keep off them (addScenery)
      // the same paths as drawn (rounded corners), as fine polylines with their bounds, so the grass can keep off them (27 Nov: grass grew on the path)
      h.pathLines = paths.map(function (pp) {
        const pts = [[pp[0][0], pp[0][1]]]; let cx = pp[0][0], cy = pp[0][1];
        for (let k = 1; k < pp.length - 1; k++) { const mx = (pp[k][0] + pp[k + 1][0]) / 2, my = (pp[k][1] + pp[k + 1][1]) / 2;
          for (let t = 1; t <= 8; t++) { const u = t / 8, v = 1 - u; pts.push([v * v * cx + 2 * v * u * pp[k][0] + u * u * mx, v * v * cy + 2 * v * u * pp[k][1] + u * u * my]); }
          cx = mx; cy = my; }
        pts.push([pp[pp.length - 1][0], pp[pp.length - 1][1]]);
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; pts.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
        return { pts: pts, x0: x0 - 2, x1: x1 + 2, y0: y0 - 2, y1: y1 + 2 };
      });
      g.lineJoin = 'round'; g.lineCap = 'round';
      paths.forEach(function (pp) {
        const tr = function () { g.beginPath(); g.moveTo(pp[0][0], pp[0][1]); for (let k = 1; k < pp.length - 1; k++) { const mx = (pp[k][0] + pp[k + 1][0]) / 2, my = (pp[k][1] + pp[k + 1][1]) / 2; g.quadraticCurveTo(pp[k][0], pp[k][1], mx, my); } g.lineTo(pp[pp.length - 1][0], pp[pp.length - 1][1]); };
        tr(); g.lineWidth = 2.6; g.strokeStyle = pe; g.stroke(); tr(); g.lineWidth = 2.0; g.strokeStyle = pc; g.stroke();
      });
    }
    h.water.forEach(function (e) {
      ell(e, 2.2); g.fillStyle = col.waterRim || '#4c7a3c'; g.fill(); ell(e, 0.8); g.fillStyle = col.water ? '#141418' : '#6b6a45'; g.fill();
      // 27 Nov: the blue stops just inside the waterline (the bowl crosses the water's level at about 94% of the way out), so the bank
      // above the water shows earth instead of a strip of bright painted blue. Moon pits are drawn to their full size as before.
      if (h.style.moon) ell(e); else ell({ x: e.x, y: e.y, rx: e.rx * 0.93, ry: e.ry * 0.93, rot: e.rot });
      g.fillStyle = col.water || '#2c6fa8'; g.fill();
    });
    (h.streams || []).forEach(function (s) {                 // streams and ditches in blue, dry washes in sand
      const line = function (wd, colr) { g.beginPath(); s.pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.lineWidth = wd; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = colr; g.stroke(); };
      if (s.kind === 'canyon' && h.style.moon) { line(s.w + 7, '#8d8d90'); line(s.w + 1, '#5c5c60'); line(s.w * 0.6, '#323236'); line(s.w * 0.22, '#141416'); }      // a lunar rille: grey regolith walls, black at the bottom
      else if (s.kind === 'canyon') { line(s.w + 7, '#8a5a36'); line(s.w + 1, '#5a3722'); line(s.w * 0.6, '#3a2216'); line(s.w * 0.22, '#27160e'); }
      else if (s.kind === 'ravine') { line(s.w + 9, '#3d5a2c'); line(s.w + 3, '#4a4030'); line(s.w * 0.65, '#2f2719'); line(s.w * 0.25, '#1d1810'); }      // a grassy gully, earth at the bottom
      else if (s.wash) { line(s.w + 2, '#9a8a58'); line(s.w, '#e6d6a0'); line(s.w * 0.45, 'rgba(255,250,225,0.3)'); }
      else if (s.lvl) { line(s.w + 4.5, '#4c7a3c'); line(s.w + 1.6, '#5f5d3c'); line(Math.max(s.w * 0.45, s.w - 1.6), '#2f6c94'); }      // 27 Nov: under running water the blue is kept to the bed, so where the bank's coarse ground breaks the water's edge it shows earth, not teeth of dark blue
      else { line(s.w + 4.5, '#4c7a3c'); line(s.w + 1.6, '#5f5d3c'); line(s.w, '#2c6fa8'); line(s.w * 0.4, 'rgba(120,180,225,0.55)'); }
      g.lineCap = 'butt'; g.lineJoin = 'miter';
    });
    ell(h.green, 3.5); g.fillStyle = col.fringe; g.fill();
    ell(h.green); g.fillStyle = col.green; g.fill(); g.fillStyle = patGreen; g.fill();
    h.bunkers.forEach(function (e) {
      ell(e, 0.9); g.fillStyle = col.sandEdge || '#9a8a58'; g.fill(); ell(e); g.fillStyle = col.sand || '#ecdfae'; g.fill();
      ell({ x: e.x, y: e.y, rx: e.rx * 0.6, ry: e.ry * 0.6, rot: e.rot }); g.fillStyle = 'rgba(255,250,225,0.35)'; g.fill();
    });
    // tree shadows, thrown away from the sun
    const sl = Math.hypot(SUN.x, SUN.y), sx = -SUN.x / sl, sy = -SUN.y / sl;
    h.trees.forEach(function (t) {
      const cx = t.x + sx * t.h * 0.5, cy = t.y + sy * t.h * 0.5, r = t.r * 1.5;
      const rg = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
      rg.addColorStop(0, 'rgba(8,24,10,0.2)'); rg.addColorStop(1, 'rgba(8,24,10,0)');      // faint: real shadows take over near the player
      g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, r, 0, 6.3); g.fill();
      g.fillStyle = 'rgba(8,24,10,0.18)'; g.beginPath(); g.arc(t.x, t.y, t.r * 0.7, 0, 6.3); g.fill();
    });
    // the out-of-bounds line: a white dot every 3 yd (Course: h.oobDots)
    if (h.oobDots && h.oobDots.length) { g.fillStyle = 'rgba(250,250,246,0.9)'; h.oobDots.forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 0.4, 0, 6.3); g.fill(); }); }
    void px;
    // season: a wash over the whole course (lush spring, sun-browned summer, golden autumn, dull winter)
    if (h.style.moon) {                       // the Moon: old craters everywhere, a darker floor and a bright rim
      const cr = mulb(h.index * 101 + 7);
      for (let k = 0; k < 220; k++) { const x = x0 + cr() * w, y = y0 + cr() * ht, r = 1.5 + Math.pow(cr(), 3) * 30;
        g.beginPath(); g.arc(x, y, r * 1.12, 0, 6.3); g.fillStyle = 'rgba(210,210,215,0.10)'; g.fill(); g.beginPath(); g.arc(x - r * 0.08, y + r * 0.08, r, 0, 6.3); g.fillStyle = 'rgba(0,0,0,0.16)'; g.fill(); }
    }
    const tint = h.style.moon ? null : { spring: '#f3fff0', summer: '#fff1c9', autumn: '#f7e4c2', winter: '#d6d5c4' }[look && look.season];
    if (tint) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; }
    return { canvas: c, x0: x0, y0: y0, w: w, h: ht, S: S };
  }

  function disposeGroup(grp) {
    grp.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map && o.material.map !== leafTex) o.material.map.dispose(); o.material.dispose(); }
    });
    scene.remove(grp);
  }

  // Grandstands, spectators and a scoreboard around the green, scaled to the size of the event (level 0 to 4).
  function addScenery(h, sc) {
    solidCache = null;
    const C = window.Course, g = h.green, c = h.centre, p0 = c[c.length - 2];
    const dl = Math.hypot(g.x - p0[0], g.y - p0[1]) || 1, dx = (g.x - p0[0]) / dl, dy = (g.y - p0[1]) / dl, px = dy, py = -dx, gr = Math.max(g.rx, g.ry) + 3.5;
    const clear = function (x, y) { const l = C.lieAt(h, x, y); return l === 'rough' || l === 'semi'; };
    const frame = new T.MeshLambertMaterial({ color: 0x2f4a3a }), seatM = new T.MeshLambertMaterial({ color: 0xffffff }), box = new T.BoxGeometry(1, 1, 1);
    const shirts = [0xd8402f, 0x2f6fd0, 0xf2c230, 0xffffff, 0x2f9a4a, 0xe07a2a, 0x7a4fc0, 0x222a33, 0xe7a1b8, 0x9fd0ea];
    const m4 = new T.Matrix4(), q = new T.Quaternion(), col = new T.Color();
    function people(list, standing) {               // list of [x, y(up), z, yaw?] in a group's local space; seated in the stands, full figures on the ground
      // 27 Nov: spectators are low-detail copies of the new characters (men and women, several hair styles, some in caps), standing with
      // arms at their sides, folded or on their hips, or sitting in the stands. Skin, hair, shirt and trouser colours and heights all vary.
      // Each mix is one instanced draw call. Everyone faces the green.
      const n = list.length; if (!n) return null;
      const VAR = Golfer.crowdVariants()[standing ? 'stand' : 'sit'];
      const skins = [0xf1c8a8, 0xe0ac86, 0xc98f62, 0xa86c45, 0x7a4b2e, 0x5a3622], hairs = [0x1d1612, 0x3b2a1c, 0x6b4a2a, 0xb08850, 0xd8c08a, 0x9a9a9a, 0xd9d9d9], caps = [0xf4f1e8, 0x1f3d6b, 0x222a33, 0xd8402f, 0x2f6b3a, 0xc9b48e];
      const trousers = [0x2b3140, 0x3a3f4a, 0x5a4a3a, 0x1f2a3a, 0x6b6f76, 0xcfc7b0, 0xe8e2d0];
      const pick = list.map(function () { return Math.floor(Math.random() * VAR.length); }), cnt = VAR.map(function () { return 0; }); pick.forEach(function (v) { cnt[v]++; });
      if (!crowdMat) crowdMat = Golfer.crowdMaterial();
      const NAMES = ['iSkin', 'iShirt', 'iLower', 'iHair', 'iCap'];
      const meshes = VAR.map(function (v, i) {
        if (!cnt[i]) return null;
        const g2 = new T.BufferGeometry(); ['position', 'normal', 'aReg'].forEach(function (a) { g2.setAttribute(a, v.geo.attributes[a]); }); g2.setIndex(v.geo.index); g2.boundingBox = v.geo.boundingBox; g2.boundingSphere = v.geo.boundingSphere;
        NAMES.forEach(function (a) { g2.setAttribute(a, new T.InstancedBufferAttribute(new Float32Array(cnt[i] * 3), 3)); });
        const m = new T.InstancedMesh(g2, crowdMat, cnt[i]); m.userData.fill = 0; return m;
      });
      const P = new T.Vector3(), S = new T.Vector3(), Q = new T.Quaternion(), Y = new T.Vector3(0, 1, 0);
      const setC = function (m, name, k, hex) { col.setHex(hex); const a = m.geometry.attributes[name].array; a[k * 3] = col.r; a[k * 3 + 1] = col.g; a[k * 3 + 2] = col.b; };
      list.forEach(function (p, i) {
        const v = VAR[pick[i]], m = meshes[pick[i]], k = m.userData.fill++;
        const yaw = (p[3] !== undefined ? p[3] : 0) + Math.PI, ht = (standing ? 0.92 + Math.random() * 0.16 : 0.95 + Math.random() * 0.08) * (v.fem ? 0.94 : 1) * GSC, wide = ht * (0.94 + Math.random() * 0.16);
        Q.setFromAxisAngle(Y, yaw); m4.compose(P.set(p[0], p[1], p[2]), Q, S.set(wide, ht, wide)); m.setMatrixAt(k, m4);
        setC(m, 'iSkin', k, skins[Math.floor(Math.random() * skins.length)]); setC(m, 'iShirt', k, shirts[Math.floor(Math.random() * shirts.length)]); setC(m, 'iLower', k, trousers[Math.floor(Math.random() * trousers.length)]);
        setC(m, 'iHair', k, hairs[Math.floor(Math.random() * hairs.length)]); setC(m, 'iCap', k, caps[Math.floor(Math.random() * caps.length)]);
        if (standing) crowdPeople.push({ x: p[0], y: -p[2], z: p[1], tx: p[0], ty: -p[2], parts: [[m, k]] });
      });
      const out = meshes.filter(function (m) { return m; });
      if (standing) out.forEach(function (m) { m.userData.hit = 'fan'; m.userData.see = true; });      // spectators on the ground can be hit (19 Nov), and thin out in front of the camera
      return out;
    }
    const stands = [];
    function stand(x0, y0, W, R, fill) {            // front edge centred near (x0, y0), facing the green
      // the whole footprint must be rough or first cut and clear of the worn paths (19 Nov: a stand sat over a bunker and a path);
      // if not, try stepping it back from the green up to 12 yd
      const ux = (x0 - g.x) / Math.hypot(x0 - g.x, y0 - g.y), uy = (y0 - g.y) / Math.hypot(x0 - g.x, y0 - g.y), D = R * 0.85 + 0.6;
      const fits = function (x, y) {
        for (let a = -W / 2 - 0.5; a <= W / 2 + 0.5; a += 1.5) for (let b = 0; b <= D; b += 1.5) {
          const px = x + ux * b - uy * a, py = y + uy * b + ux * a; if (!clear(px, py)) return false;
          if (h.paths && h.paths.some(function (pp) { return C.polyDist(px, py, pp) < 2.2; })) return false;
        }
        return true;
      };
      let x = x0, y = y0, ok = false;
      for (let k = 0; k <= 3 && !ok; k++) { x = x0 + ux * 4 * k; y = y0 + uy * 4 * k; ok = fits(x, y); }
      if (!ok) return false;
      stands.push({ x: x, y: y, ux: ux, uy: uy, W: W, D: D });
      const grp = new T.Group(), gdx = (g.x - x), gdy = (g.y - y), gl = Math.hypot(gdx, gdy); grp.userData.see = true;
      grp.position.set(x, h.heightAt(x, y) - 0.3, -y); grp.rotation.y = Math.atan2(-gdx / gl, gdy / gl);
      const rows = new T.InstancedMesh(box, frame, R + 3), seats = [];
      for (let r = 0; r < R; r++) {
        m4.compose(new T.Vector3(0, (r + 1) * 0.25, r * 0.85 + 0.42), q, new T.Vector3(W, (r + 1) * 0.5, 0.85)); rows.setMatrixAt(r, m4);
        for (let sx = -W / 2 + 0.4; sx < W / 2 - 0.3; sx += 0.62) if (Math.random() < Math.min(1, fill * (0.45 + 0.55 * (sc.size || 1)))) seats.push([sx + (Math.random() - 0.5) * 0.1, (r + 1) * 0.5, r * 0.85 + 0.5]);
      }
      const top = R * 0.5, back = R * 0.85;         // back wall and side panels
      m4.compose(new T.Vector3(0, top / 2 + 0.6, back + 0.08), q, new T.Vector3(W, top + 1.2, 0.16)); rows.setMatrixAt(R, m4);
      m4.compose(new T.Vector3(-W / 2 - 0.08, top / 2 + 0.3, back / 2), q, new T.Vector3(0.16, top + 0.6, back)); rows.setMatrixAt(R + 1, m4);
      m4.compose(new T.Vector3(W / 2 + 0.08, top / 2 + 0.3, back / 2), q, new T.Vector3(0.16, top + 0.6, back)); rows.setMatrixAt(R + 2, m4);
      rows.castShadow = true; rows.userData.hit = 'stand'; grp.add(rows);
      const pp = people(seats); if (pp) pp.forEach(function (m) { grp.add(m); });
      holeGroup.add(grp); return true;
    }
    const L = sc.level, backCfg = [null, [12, 4, 0.45], [20, 6, 0.65], [30, 9, 0.85], [40, 14, 1]][L], sideCfg = [null, null, [12, 4, 0.5], [18, 6, 0.75], [28, 10, 1]][L];
    if (backCfg) stand(g.x + dx * (gr + 7), g.y + dy * (gr + 7), backCfg[0], backCfg[1], backCfg[2]);
    if (sideCfg) {
      const a = stand(g.x + px * (gr + 7) + dx * 2, g.y + py * (gr + 7) + dy * 2, sideCfg[0], sideCfg[1], sideCfg[2]);
      if (L >= 3 || !a) stand(g.x - px * (gr + 7) + dx * 2, g.y - py * (gr + 7) + dy * 2, sideCfg[0], sideCfg[1], sideCfg[2]);
    }
    if (L >= 4 && h.par > 3) stand(-13, (h.teeY || 0) - 4, 14, 6, 1);       // a stand beside the first tee shot at majors
    // The gallery (20 Nov: at the majors everyone stood round the green; model it on real events). Where people stand by event size:
    //   level 0, a club day: a handful behind the tee and behind the green, no ropes;
    //   level 1: ropes round the back and sides of the green, people a deep behind them, a few at the tee;
    //   level 2: also the last 130 yd of fairway, both sides;
    //   level 3: ropes down both sides of the whole hole from just past the tee, one or two deep;
    //   level 4, a major: the same, two to four deep, thickest at the green, the tee and the drive landing area.
    // Ropes run about 17 yd outside the fairway edge (19 at the majors) and 9 yd outside the green; nobody stands in front of the green,
    // on sand, water or a path, under a tree or in a stand. White stakes and rope mark the line.
    const walkers = [], ropes = [], teeY = h.teeY || 0, fwHalf = (h.fwW || 30) / 2;
    const inStandG = function (x, y) { return stands.some(function (st) { const ax = x - st.x, ay = y - st.y, b = ax * st.ux + ay * st.uy, a = -ax * st.uy + ay * st.ux; return b > -2 && b < st.D + 2 && Math.abs(a) < st.W / 2 + 2; }); };
    const nearTree = function (x, y) { return h.trees.some(function (t) { return !t.bush && Math.abs(t.x - x) < 6 && Math.abs(t.y - y) < 6 && Math.hypot(t.x - x, t.y - y) < 0.6 + t.r * 0.35; }); };
    const okSpot = function (x, y) { return clear(x, y) && clear(x + 1.2, y) && clear(x - 1.2, y) && clear(x, y + 1.2) && clear(x, y - 1.2) && !inStandG(x, y) && !nearTree(x, y) && (!h.paths || !h.paths.some(function (pp) { return C.polyDist(x, y, pp) < 1.6; })); };
    let zone = 'fw'; const zones = { fw: [], green: [], tee: [] };
    const put = function (x, y, fx, fy) { if (!okSpot(x, y)) return false; zones[zone].push([x, h.heightAt(x, y), -y, Math.atan2(fx - x, -(fy - y)) + Math.PI]); return true; };
    // the line of play, tee to green, measured along its length
    const cl = [[0, teeY]].concat(c.slice(1)), segL = []; let tot = 0;
    for (let k = 0; k < cl.length - 1; k++) { const l = Math.hypot(cl[k + 1][0] - cl[k][0], cl[k + 1][1] - cl[k][1]); segL.push(l); tot += l; }
    const at = function (d) { let k = 0; while (k < segL.length - 1 && d > segL[k]) { d -= segL[k]; k++; } const l = segL[k] || 1, t = Math.max(0, Math.min(1, d / l)), ux = (cl[k + 1][0] - cl[k][0]) / l, uy = (cl[k + 1][1] - cl[k][1]) / l; return [cl[k][0] + (cl[k + 1][0] - cl[k][0]) * t, cl[k][1] + (cl[k + 1][1] - cl[k][1]) * t, ux, uy]; };
    const ropeOff = fwHalf + (L >= 4 ? 19 : 17), greenStop = tot - (gr + 6);
    const lineFrom = L >= 3 ? 35 : L === 2 ? Math.max(35, greenStop - 130) : null;
    const deep = [0, 1, 1, 2, 3.2][L];                                  // average rows of people behind a rope
    // along the fairway
    if (lineFrom !== null) [-1, 1].forEach(function (sd) {
      let lastPost = null;
      for (let d = lineFrom; d < greenStop; d += 1.1) {
        const p = at(d), nx = p[3] * sd, ny = -p[2] * sd, rx = p[0] + nx * ropeOff, ry = p[1] + ny * ropeOff;
        if (Math.round(d / 1.1) % 5 === 0) { if (okSpot(rx, ry)) { if (lastPost && Math.hypot(rx - lastPost[0], ry - lastPost[1]) < 8) ropes.push([lastPost, [rx, ry]]); lastPost = [rx, ry]; } else lastPost = null; }
        // thicker where it's worth watching: the drive landing area (230 to 300 yd) and near the green
        const hot = (d > 220 && d < 310 ? 1.5 : 1) * (greenStop - d < 70 ? 1.4 : 1), rows = deep * hot;
        for (let r = 0; r < Math.ceil(rows); r++) {
          if (Math.random() > Math.min(1, rows - r) * 0.85) continue;
          const o = ropeOff + 1.1 + r * 1.15 + Math.random() * 0.5, j = (Math.random() - 0.5) * 0.6;
          put(p[0] + nx * o + p[2] * j, p[1] + ny * o + p[3] * j, p[0], p[1]);
        }
      }
    });
    // round the back and sides of the green (not the front: the approach stays open)
    zone = 'green';
    if (L >= 1) {
      let lastPost = null; const R0 = gr + 9;
      for (let a = -2.3; a <= 2.3; a += 0.03) {
        const dirx = dx * Math.cos(a) + px * Math.sin(a), diry = dy * Math.cos(a) + py * Math.sin(a), rx = g.x + dirx * R0, ry = g.y + diry * R0;
        if (Math.round(a / 0.03) % 4 === 0) { if (okSpot(rx, ry)) { if (lastPost && Math.hypot(rx - lastPost[0], ry - lastPost[1]) < 8) ropes.push([lastPost, [rx, ry]]); lastPost = [rx, ry]; } else lastPost = null; }
        const perRow = R0 * 0.03 / 1.1, rowsN = [0, 1, 1.5, 2.5, 3.5][L];     // a = 0 is straight behind the green; people a step apart along each row
        for (let r = 0; r < Math.ceil(rowsN); r++) {
          if (Math.random() > perRow * Math.min(1, rowsN - r)) continue;
          const o = R0 + 1.1 + r * 1.1 + Math.random() * 0.5;
          put(g.x + dirx * o, g.y + diry * o, g.x, g.y);
        }
      }
    } else {                                                            // a club day: a few loosely behind the green
      for (let i = 0, tries = 0; i < 5 && tries < 80; tries++) { const a = (Math.random() - 0.5) * 2.4, o = gr + 6 + Math.random() * 8; if (put(g.x + (dx * Math.cos(a) + px * Math.sin(a)) * o, g.y + (dy * Math.cos(a) + py * Math.sin(a)) * o, g.x, g.y)) i++; }
    }
    // at the tee: behind it and either side, back from the teeing ground
    zone = 'tee';
    { const n = [4, 8, 14, 24, 40][L];
      for (let i = 0, tries = 0; i < n && tries < n * 15; tries++) {
        const behind = Math.random() < 0.5, x = behind ? (Math.random() - 0.5) * 22 : (Math.random() < 0.5 ? -1 : 1) * (11 + Math.random() * 6), y = behind ? teeY - 22 - Math.random() * 6 : teeY - 12 + Math.random() * 22;
        if (put(x, y, 0, teeY + 10)) i++;
      } }
    // keep the numbers sensible for frame rate: a budget per area by event size, thinned at random so the rows look naturally uneven
    { const BUD = { fw: [0, 0, 120, 300, 600], green: [5, 60, 80, 120, 220], tee: [4, 8, 14, 24, 40] }, size = sc.size || 1;      // size: the day of the event (game.js)
      Object.keys(zones).forEach(function (z) { const a = zones[z], n = Math.round(BUD[z][L] * size);
        for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)), t = a[k]; a[k] = a[j]; a[j] = t; }
        a.slice(0, n).forEach(function (w) { walkers.push(w); }); }); }
    // stakes and rope
    if (ropes.length) {
      const postG = new T.CylinderGeometry(0.035, 0.04, 0.9, 6), ropeG = new T.BoxGeometry(1, 0.025, 0.025), postM = new T.MeshLambertMaterial({ color: 0xf2f0e8 }), ropeM = new T.MeshLambertMaterial({ color: 0xf6f2e2 });
      const posts = new T.InstancedMesh(postG, postM, ropes.length * 2), rp = new T.InstancedMesh(ropeG, ropeM, ropes.length), M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), Sx = new T.Vector3();
      ropes.forEach(function (rr, k) {
        const a = rr[0], b = rr[1], za = h.heightAt(a[0], a[1]), zb = h.heightAt(b[0], b[1]);
        M.makeTranslation(a[0], za + 0.45, -a[1]); posts.setMatrixAt(k * 2, M); M.makeTranslation(b[0], zb + 0.45, -b[1]); posts.setMatrixAt(k * 2 + 1, M);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1], zb - za);
        Q.setFromUnitVectors(new T.Vector3(1, 0, 0), V.set(b[0] - a[0], zb - za, -(b[1] - a[1])).normalize());
        M.compose(Sx.set((a[0] + b[0]) / 2, (za + zb) / 2 + 0.82, -(a[1] + b[1]) / 2), Q, new T.Vector3(len, 1, 1)); rp.setMatrixAt(k, M);
      });
      holeGroup.add(posts, rp);
    }
    const wp = people(walkers, true); if (wp) wp.forEach(function (m) { m.castShadow = true; holeGroup.add(m); });
    // scoreboard with the live leaders
    // where the board goes (19 Nov: a scoreboard stood behind a grandstand): beside the back stand as before if that spot is clear of
    // every stand and the stands don't hide it from the fairway, otherwise the next clear spot round the back of the green
    const inStand = function (x, y, pad) { return stands.some(function (st) { const ax = x - st.x, ay = y - st.y, b = ax * st.ux + ay * st.uy, a = -ax * st.uy + ay * st.ux; return b > -pad && b < st.D + pad && Math.abs(a) < st.W / 2 + pad; }); };
    const hidden = function (x, y) { for (let t = 0.05; t < 0.97; t += 0.03) { if (inStand(p0[0] + (x - p0[0]) * t, p0[1] + (y - p0[1]) * t, 0)) return true; } return false; };
    let sx = 0, sy = 0, boardOK = false;
    { const W0 = backCfg ? backCfg[0] / 2 : 0, cands = [];
      [-1, 1].forEach(function (sd) { [7, 11, 16].forEach(function (o) { cands.push([g.x + dx * (gr + 3) - sd * px * (W0 + o), g.y + dy * (gr + 3) - sd * py * (W0 + o)]); }); });
      [8, 14].forEach(function (d) { [-1, 1].forEach(function (sd) { cands.push([g.x + dx * (gr + 3) * 0.3 - sd * px * (gr + d), g.y + dy * (gr + 3) * 0.3 - sd * py * (gr + d)]); }); });
      for (let k = 0; k < cands.length && !boardOK; k++) { const c = cands[k], l = C.lieAt(h, c[0], c[1]); if ((l === 'rough' || l === 'semi') && !inStand(c[0], c[1], 3) && !hidden(c[0], c[1])) { sx = c[0]; sy = c[1]; boardOK = true; } } }
    if (boardOK) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 384; const k = cv.getContext('2d');
      k.fillStyle = '#0f2a1b'; k.fillRect(0, 0, 512, 384); k.fillStyle = '#e3c16a'; k.textAlign = 'center';
      { const tt = sc.title.toUpperCase(); let fs = 30; do { k.font = 'bold ' + fs + 'px Georgia, serif'; fs--; } while (k.measureText(tt).width > 456 && fs > 12); k.fillText(tt, 256, 44); } k.fillRect(24, 58, 464, 3);
      k.font = 'bold 30px "Segoe UI", Arial, sans-serif';
      sc.lines.forEach(function (ln, i) {
        const y = 108 + i * 48; k.fillStyle = ln[4] || ln[1] === 'YOU' ? '#e3c16a' : '#f3efe2';
        k.textAlign = 'left'; k.fillText(ln[0], 24, y); k.fillText(ln[1].toUpperCase().slice(0, 13), 92, y, 250); k.textAlign = 'right'; k.fillText(ln[2], 490, y);
        if (ln[3]) { k.fillStyle = '#9fb3a2'; k.fillText(ln[3], 398, y); }
      });
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
      const W = L >= 3 ? 9 : 6, H = W * 0.75, grp = new T.Group(), gdx = p0[0] - sx, gdy = p0[1] - sy, gl = Math.hypot(gdx, gdy);
      grp.position.set(sx, h.heightAt(sx, sy), -sy); grp.rotation.y = Math.atan2(gdx / gl, -gdy / gl);     // faces back down the hole
      const face = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshBasicMaterial({ map: tex })); face.position.set(0, H / 2 + 2.2, 0.12); grp.add(face);
      const backing = new T.Mesh(new T.BoxGeometry(W + 0.4, H + 0.4, 0.2), frame); backing.position.set(0, H / 2 + 2.2, 0); backing.castShadow = true; backing.userData.hit = 'board'; grp.add(backing);
      [-W / 2 + 0.5, W / 2 - 0.5].forEach(function (x) { const leg = new T.Mesh(new T.BoxGeometry(0.25, 2.4, 0.25), frame); leg.position.set(x, 1.1, 0); leg.castShadow = true; leg.userData.hit = 'board'; grp.add(leg); });
      holeGroup.add(grp);
    }
  }

  // Footbridges (17 Nov): wherever the line of play from the tee down the fairway to the green crosses water (a lake, a stream,
  // the moat round an island green or a desert canyon), a wooden footbridge with handrails spans it. Scenery only: a ball passes
  // through it as before. Crossings longer than 45 yd (a carry over a big lake) get none; players would walk round.
  function addBridges(h) {
    const C = window.Course, path = [[h.tee.x, h.tee.y]].concat(h.fw[0] || []).concat([[h.green.x, h.green.y]]), spans = [];
    let inW = false, s0 = null, prev = null;
    for (let k = 0; k < path.length - 1; k++) {
      const ax = path[k][0], ay = path[k][1], dx = path[k + 1][0] - ax, dy = path[k + 1][1] - ay, l = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(l / 0.5));
      for (let j = 0; j <= n; j++) {
        const p = [ax + dx * j / n, ay + dy * j / n], w = C.lieAt(h, p[0], p[1]) === 'water';
        if (w && !inW) s0 = prev || p;
        if (!w && inW) spans.push([s0, p]);
        inW = w; prev = p;
      }
    }
    const stone = !!h.style.stone;          // old stone bridges on the links, heath, parkland and headland courses (17 Nov)
    const BC = { desert: [0x8a4b2a, 0x5a3220], tropic: [0xc9a86a, 0x8a7350], azalea: [0xf2efe6, 0xdedad0], alpine: [0x7a5a3a, 0x4a3828], lakes: [0x6d7a80, 0x3e474c] }[h.sid] || [0x8a6a45, 0x5e4630];   // rusted iron in the desert, bamboo on the coast, white-painted at Azalea, dark timber in the pines, painted steel at the lakes
    const wood = new T.MeshLambertMaterial({ color: stone ? 0x9a958a : BC[0] }), dark = new T.MeshLambertMaterial({ color: stone ? 0x7d786e : BC[1] });
    const box = function (mat, w, hgt, len, x, y, z, yaw, pitch) {
      const m = new T.Mesh(new T.BoxGeometry(w, hgt, len), mat); m.position.set(x, z, -y); m.rotation.order = 'YXZ'; m.rotation.y = yaw; m.rotation.x = pitch;
      m.castShadow = true; m.receiveShadow = true; m.userData.hit = 'bridge'; holeGroup.add(m); return m;
    };
    spans.forEach(function (sp) {
      const ux0 = sp[1][0] - sp[0][0], uy0 = sp[1][1] - sp[0][1], core = Math.hypot(ux0, uy0); if (core < 1 || core > 41) return;
      const ux = ux0 / core, uy = uy0 / core, ext = 2.2;                   // land 2.2 yd beyond the water on each side
      const A = [sp[0][0] - ux * ext, sp[0][1] - uy * ext], B = [sp[1][0] + ux * ext, sp[1][1] + uy * ext], L = core + 2 * ext;
      const za = h.heightAt(A[0], A[1]) + 0.12, zb = h.heightAt(B[0], B[1]) + 0.12, arch = 0.3 + Math.min(1.2, L * 0.035);
      let lift = 0;                                                       // keep the deck clear of the water or the canyon edge it crosses
      for (let t = 0.1; t < 0.95; t += 0.1) { const x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, need = h.heightAt(x, y) + 0.5;
        lift = Math.max(lift, need - (za + (zb - za) * t + arch * Math.sin(Math.PI * t))); }
      const zAt = function (t) { return za + (zb - za) * t + (arch + lift) * Math.sin(Math.PI * t); };
      const yaw = Math.atan2(ux, uy), segs = Math.max(4, Math.ceil(L / 1.4)), half = 1.1;
      for (let i = 0; i < segs; i++) {                                    // the deck, in short planked sections following the arch
        const t0 = i / segs, t1 = (i + 1) / segs, tm = (t0 + t1) / 2, z0 = zAt(t0), z1 = zAt(t1), seg = L / segs;
        const pitch = Math.atan2(z1 - z0, seg), x = A[0] + (B[0] - A[0]) * tm, y = A[1] + (B[1] - A[1]) * tm;
        if (stone) {                                                      // a solid stone deck with a low parapet wall each side
          box(wood, 2.6, 0.5, Math.hypot(seg, z1 - z0) + 0.06, x, y, (z0 + z1) / 2 - 0.17, yaw, pitch);
          [-1, 1].forEach(function (s) { box(dark, 0.32, 0.62, Math.hypot(seg, z1 - z0) + 0.06, x + uy * 1.2 * s, y - ux * 1.2 * s, (z0 + z1) / 2 + 0.3, yaw, pitch); });
          continue;
        }
        box(wood, 2.2, 0.16, Math.hypot(seg, z1 - z0) + 0.04, x, y, (z0 + z1) / 2, yaw, pitch);
        [-1, 1].forEach(function (s) {                                    // handrail on each side
          const rx = x + uy * half * s, ry = y - ux * half * s;
          box(dark, 0.1, 0.1, Math.hypot(seg, z1 - z0) + 0.04, rx, ry, (z0 + z1) / 2 + 0.95, yaw, pitch);
          box(dark, 0.07, 0.07, Math.hypot(seg, z1 - z0) + 0.04, rx, ry, (z0 + z1) / 2 + 0.5, yaw, pitch);
        });
      }
      if (stone) { const m = Math.min(L * 0.18, 2.5); [A, B].forEach(function (E, j) {   // stone abutments where the bridge meets the banks
        const t = j ? 1 - m / L : m / L, z = zAt(t); box(dark, 2.9, Math.max(0.8, z - h.heightAt(E[0], E[1]) + 0.6), 1.4, A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, (z + h.heightAt(E[0], E[1])) / 2 - 0.2, yaw, 0); });
        return; }
      for (let i = 0; i <= segs; i++) {                                   // posts
        const t = i / segs, x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, z = zAt(t);
        [-1, 1].forEach(function (s) { box(dark, 0.14, 1.05, 0.14, x + uy * half * s, y - ux * half * s, z + 0.47, yaw, 0); });
      }
    });
  }
  // ---------- Hole details (17 Nov) ----------
  // Scenery to break up the holes: marram grass on the links dunes and golden fescue in the rough, dry-stone walls, sheep, a railway,
  // yardage posts, benches, bins and ball washers on the tee, rakes by the bunkers, a starter's hut and flagpole on the 1st and a
  // clubhouse behind the 18th. All scenery: the ball ignores it.
  function blades(n, w, hgt) {                     // one clump of grass: n thin blades leaning out from the centre
    const pos = [], col = [];
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.283 + k * 0.7, lean = 0.25 + (k % 3) * 0.12, ht = hgt * (0.7 + (k % 4) * 0.12), cx = Math.cos(a), cz = Math.sin(a);
      const px = -cz * w, pz = cx * w;
      pos.push(-px, 0, -pz, px, 0, pz, cx * lean * ht, ht, cz * lean * ht);
      col.push(0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 1, 1, 1);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    return g;
  }
  function addDetails(h) {
    const C = window.Course, st = h.style, sid = h.sid, rnd = mulb(h.index * 733 + sid.length * 101 + 9);
    const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), sc = new T.Vector3(), ps = new T.Vector3(), col = new T.Color();
    const lam = function (hex) { return new T.MeshLambertMaterial({ color: hex }); };
    const add = function (m, shadow) { if (shadow) m.castShadow = true; m.receiveShadow = true; holeGroup.add(m); return m; };
    const solid = function (geo, mat, x, y, z, yaw, sx, sy, sz) { const m = new T.Mesh(geo, mat); m.position.set(x, z, -y); m.rotation.y = yaw || 0; if (sx) m.scale.set(sx, sy, sz); return add(m, true); };
    const cube = new T.BoxGeometry(1, 1, 1), lie = function (x, y) { return C.lieAt(h, x, y); };
    const b = h.bounds;

    // white out-of-bounds stakes along the staked line (Course: h.oobStakes), black tips, about every 22 yd
    if (h.oobStakes && h.oobStakes.length) {
      const sp = h.oobStakes.filter(function (p) { return [[1, 0], [-1, 0], [0, 1], [0, -1]].every(function (o) { const l = lie(p[0] + o[0], p[1] + o[1]); return l !== 'water' && l !== 'bunker' && l !== 'green'; }); });
      const post = new T.InstancedMesh(new T.CylinderGeometry(0.045, 0.06, 1, 6), lam(0xf6f4ee), sp.length), tip = new T.InstancedMesh(new T.CylinderGeometry(0.047, 0.047, 0.16, 6), lam(0x1c1c1c), sp.length);
      sp.forEach(function (p, k) {
        const z = h.heightAt(p[0], p[1]);
        q.set(0, 0, 0, 1); sc.set(1, 1, 1);
        ps.set(p[0], z + 0.48, -p[1]); m4.compose(ps, q, sc); post.setMatrixAt(k, m4);
        ps.set(p[0], z + 1.02, -p[1]); m4.compose(ps, q, sc); tip.setMatrixAt(k, m4);
      });
      add(post, true); add(tip, false);
    }

    // marram grass on the dunes and golden fescue in the rough
    const tufts = [];
    if (st.dunes) for (let x = b.minX - 40; x < b.maxX + 40; x += 2.6) for (let y = b.minY - 30; y < b.maxY + 40; y += 2.6) {
      const jx = x + (rnd() - 0.5) * 2.2, jy = y + (rnd() - 0.5) * 2.2, d = h.dune(jx, jy);
      if (d < 1.1 || rnd() > Math.min(0.75, (d - 1.1) * 0.45)) continue;
      const l = lie(jx, jy); if (l !== 'rough' && l !== 'ob') continue;
      tufts.push([jx, jy, 0.9 + rnd() * 0.6, 0]);
    }
    if (st.fescue) {
      const cl = h.centre, np = Math.round(14 * st.fescue);
      for (let k = 0, tries = 0; k < np && tries < np * 8; tries++) {
        const p = cl[Math.floor(rnd() * (cl.length - 1))], side = rnd() < 0.5 ? -1 : 1, o = h.fwW / 2 + 10 + rnd() * 26, a = rnd() * 6.283;
        const cx = p[0] + side * o * (0.5 + rnd() * 0.5) + Math.cos(a) * 6, cy = p[1] + Math.sin(a) * 10, R = 5 + rnd() * 7;
        if (lie(cx, cy) !== 'rough') continue; k++;
        for (let j = 0; j < R * 5; j++) {
          const r = Math.sqrt(rnd()) * R, t = rnd() * 6.283, x = cx + Math.cos(t) * r, y = cy + Math.sin(t) * r * 0.7;
          if (lie(x, y) === 'rough') tufts.push([x, y, 0.55 + rnd() * 0.4, 1]);
        }
      }
    }
    if (tufts.length) {
      const im = new T.InstancedMesh(blades(7, 0.05, 1), new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: T.DoubleSide }), tufts.length);
      tufts.forEach(function (t, i) {
        e.set(0, rnd() * 6.283, 0); q.setFromEuler(e); m4.compose(ps.set(t[0], h.heightAt(t[0], t[1]) - 0.05, -t[1]), q, sc.set(t[2] * 1.4, t[2], t[2] * 1.4)); im.setMatrixAt(i, m4);
        col.setHex(t[3] ? 0xd2b061 : 0xb9bd82); col.offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.08); im.setColorAt(i, col);
      });
      add(im, false);
    }

    // dry-stone walls
    if (h.walls && h.walls.length) {
      const segs = []; h.walls.forEach(function (run) { for (let k = 0; k < run.length - 1; k++) segs.push([run[k], run[k + 1]]); });
      const body = new T.InstancedMesh(cube, lam(0xffffff), segs.length), cap = new T.InstancedMesh(cube, lam(0xffffff), segs.length);
      segs.forEach(function (s, i) {
        const x = (s[0][0] + s[1][0]) / 2, y = (s[0][1] + s[1][1]) / 2, dx = s[1][0] - s[0][0], dy = s[1][1] - s[0][1], L = Math.hypot(dx, dy) + 0.15;
        const z = h.heightAt(x, y), ht = 0.85 + rnd() * 0.15, yaw = Math.atan2(dx, dy), pitch = Math.atan2(h.heightAt(s[1][0], s[1][1]) - h.heightAt(s[0][0], s[0][1]), L);
        e.set(pitch, yaw, 0, 'YXZ'); q.setFromEuler(e);
        m4.compose(ps.set(x, z + ht / 2 - 0.1, -y), q, sc.set(0.62, ht, L)); body.setMatrixAt(i, m4); col.setHex(0x938f86).offsetHSL(0, 0, (rnd() - 0.5) * 0.1); body.setColorAt(i, col);
        m4.compose(ps.set(x, z + ht - 0.02, -y), q, sc.set(0.74, 0.22, L)); cap.setMatrixAt(i, m4); col.setHex(0x6f6b63).offsetHSL(0, 0, (rnd() - 0.5) * 0.08); cap.setColorAt(i, col);
      });
      body.userData.hit = cap.userData.hit = 'wall'; add(body, true); add(cap, true);
    }

    // sheep
    if (h.sheep && h.sheep.length) {
      const n = h.sheep.length, wool = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), lam(0xece8dc), n), head = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), lam(0x2c2a28), n);
      const legs = new T.InstancedMesh(cube, lam(0x2c2a28), n * 4); wool.userData.hit = 'sheep';
      h.sheep.forEach(function (s, i) {
        const z = h.heightAt(s.x, s.y), c = Math.cos(s.rot), sn = Math.sin(s.rot), k = s.s;
        e.set(0, s.rot, 0); q.setFromEuler(e);
        m4.compose(ps.set(s.x, z + 0.62 * k, -s.y), q, sc.set(0.42 * k, 0.36 * k, 0.62 * k)); wool.setMatrixAt(i, m4);
        const hx = s.x + sn * 0.62 * k, hy = s.y - c * 0.62 * k * -1;          // the head at the front, low as it grazes
        m4.compose(ps.set(s.x + sn * 0.66 * k, z + 0.42 * k, -(s.y + c * 0.66 * k)), q, sc.set(0.16 * k, 0.17 * k, 0.24 * k)); head.setMatrixAt(i, m4); void hx; void hy;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (l, j) {
          const lx = l[0] * 0.2 * k, lz = l[1] * 0.36 * k;
          m4.compose(ps.set(s.x + c * lx + sn * lz, z + 0.2 * k, -(s.y - sn * lx + c * lz)), q, sc.set(0.08 * k, 0.42 * k, 0.08 * k)); legs.setMatrixAt(i * 4 + j, m4);
        });
      });
      add(wool, true); add(head, true); add(legs, true);
    }

    // a railway: ballast, sleepers and two rails
    if (h.rail) {
      const pts = h.rail, n = pts.length - 1, bal = new T.InstancedMesh(cube, lam(0x8b8378), n), rails = new T.InstancedMesh(cube, lam(0x4a4a50), n * 2), sl = [];
      for (let k = 0; k < n; k++) {
        const a = pts[k], c = pts[k + 1], x = (a[0] + c[0]) / 2, y = (a[1] + c[1]) / 2, dx = c[0] - a[0], dy = c[1] - a[1], L = Math.hypot(dx, dy) + 0.1, yaw = Math.atan2(dx, dy);
        const z = Math.max(h.heightAt(a[0], a[1]), h.heightAt(c[0], c[1]), h.heightAt(x, y)) + 0.35;
        e.set(0, yaw, 0); q.setFromEuler(e);
        m4.compose(ps.set(x, z - 0.45, -y), q, sc.set(3.4, 0.9, L)); bal.setMatrixAt(k, m4);
        [-0.78, 0.78].forEach(function (o, j) { m4.compose(ps.set(x + Math.cos(yaw) * o, z + 0.12, -(y - Math.sin(yaw) * o)), q, sc.set(0.09, 0.14, L)); rails.setMatrixAt(k * 2 + j, m4); });
        for (let t = 0.05; t < 1; t += 0.12) sl.push([a[0] + dx * t, a[1] + dy * t, z, yaw]);
      }
      const sleep = new T.InstancedMesh(cube, lam(0x5a4634), sl.length);
      sl.forEach(function (s, i) { e.set(0, s[3], 0); q.setFromEuler(e); m4.compose(ps.set(s[0], s[2] + 0.02, -s[1]), q, sc.set(2.3, 0.12, 0.28)); sleep.setMatrixAt(i, m4); });
      add(bal, false); add(rails, true); add(sleep, false);
    }

    // yardage posts at 100 (red), 150 (white) and 200 yd (yellow) from the middle of the green, either side of the fairway
    {
      const cl = h.centre.slice(0, -1).concat([[h.green.x, h.green.y]]), seg = []; let tot = 0;
      for (let k = 0; k < cl.length - 1; k++) { const l = Math.hypot(cl[k + 1][0] - cl[k][0], cl[k + 1][1] - cl[k][1]); seg.push(l); tot += l; }
      const at = function (sv) { let k = 0, rem = sv; for (; k < seg.length - 1; k++) { if (rem <= seg[k]) break; rem -= seg[k]; } const dx = (cl[k + 1][0] - cl[k][0]) / seg[k], dy = (cl[k + 1][1] - cl[k][1]) / seg[k]; return [cl[k][0] + dx * rem, cl[k][1] + dy * rem, dx, dy]; };
      const post = lam(0xf2efe6);
      [[100, 0xc8372d], [150, 0xf4f1e8], [200, 0xe8c02a]].forEach(function (pp) {
        if (tot - pp[0] < 40) return;
        const p = at(tot - pp[0]), topM = lam(pp[1]);
        [-1, 1].forEach(function (s) {
          const o = h.fwW / 2 + (st.semiW || 4) + 1.5, x = p[0] + p[3] * o * s, y = p[1] - p[2] * o * s, l = lie(x, y);
          if (l !== 'rough' && l !== 'semi') return;
          const z = h.heightAt(x, y);
          solid(new T.CylinderGeometry(0.09, 0.11, 0.8, 8), post, x, y, z + 0.4);
          solid(new T.CylinderGeometry(0.12, 0.12, 0.22, 8), topM, x, y, z + 0.86);
        });
      });
    }

    // tee furniture: a bench and a bin on one side, a ball washer on the other
    {
      const wood = lam(0x8a6a45), iron = lam(0x2f3a33), green = lam(0x2f6b3a);
      const bx = -9.6, by = -2, bz = h.heightAt(bx, by);
      if (lie(bx, by) === 'rough' || lie(bx, by) === 'semi') {
        solid(cube, wood, bx, by, bz + 0.45, 0, 0.45, 0.08, 1.8);           // seat
        solid(cube, wood, bx - 0.22, by, bz + 0.75, 0, 0.06, 0.4, 1.8);     // back
        [-0.75, 0.75].forEach(function (o) { solid(cube, iron, bx, by + o, bz + 0.22, 0, 0.45, 0.44, 0.07); });
        solid(new T.CylinderGeometry(0.22, 0.2, 0.75, 10), green, bx, by + 2.1, bz + 0.37);   // bin
      }
      const wx = 9.4, wy = -9, wz = h.heightAt(wx, wy);
      if (lie(wx, wy) === 'rough' || lie(wx, wy) === 'semi') {
        solid(new T.CylinderGeometry(0.05, 0.06, 1.0, 8), iron, wx, wy, wz + 0.5);
        solid(cube, green, wx, wy, wz + 1.05, 0, 0.22, 0.26, 0.16);       // ball washer
      }
    }

    // a rake beside each bunker, lying on the grass on the side away from the green
    if (!st.moon) {
      const handle = lam(0xc9b99a), headM = lam(0x3a3a3a);
      h.bunkers.forEach(function (bk) {
        const ax = bk.x - h.green.x, ay = bk.y - h.green.y, al = Math.hypot(ax, ay) || 1, ux = ax / al, uy = ay / al, r = Math.max(bk.rx, bk.ry) + 1.1;
        const x = bk.x + ux * r, y = bk.y + uy * r, l = lie(x, y); if (l !== 'rough' && l !== 'semi' && l !== 'fairway') return;
        const z = h.heightAt(x, y) + 0.04, yaw = Math.atan2(-uy, ux);
        solid(cube, handle, x, y, z, yaw, 0.05, 0.05, 1.6);
        solid(cube, headM, x + Math.cos(yaw) * 0.8, y - Math.sin(yaw) * 0.8, z, yaw, 0.55, 0.06, 0.08);
      });
    }

    // the 1st: a starter's hut and a flagpole by the tee
    if (h.index === 0) {
      const wallM = lam(st.stone ? 0xd9d2c2 : 0xf1ede4), roofM = lam(0x3f5d43), hx = -17, hy = -10, hz = h.heightAt(hx, hy);
      if (lie(hx, hy) !== 'water') {
        solid(cube, wallM, hx, hy, hz + 1.3, 0, 3.4, 2.6, 3.4).userData.hit = 'hut';
        const roof = solid(new T.ConeGeometry(3.1, 1.6, 4), roofM, hx, hy, hz + 3.4); roof.rotation.y = Math.PI / 4;
        solid(cube, lam(0x2a3b4c), hx + 1.72, hy, hz + 1.5, 0, 0.05, 1.0, 1.4);       // window facing the tee
        solid(cube, lam(0x5a3d26), hx, hy - 1.72, hz + 1.0, 0, 0.9, 2.0, 0.05);       // door
      }
      const fx = 14, fy = -16, fz = h.heightAt(fx, fy);
      if (lie(fx, fy) !== 'water') {
        solid(new T.CylinderGeometry(0.06, 0.09, 10, 8), lam(0xf4f1e8), fx, fy, fz + 5);
        const flag = new T.Mesh(new T.PlaneGeometry(2.2, 1.4), new T.MeshLambertMaterial({ color: 0x1f4f8a, side: T.DoubleSide }));
        flag.position.set(fx + 1.1, fz + 9.2, -fy); add(flag, true);
      }
    }

    // the 18th: the clubhouse behind the green (19 Nov: much bigger, with a car park behind). Plot set in course.js (h.club), trees cleared.
    if (h.club) {
      // each course has its own house (19 Nov): wall, roof, trim, storeys, flat or pitched roof, a portico or a timber-framed look
      const CS = {
        park:   { wall: 0xa0523d, base: 0x7c3f30, roof: 0x4b4f57, trim: 0xf1ede4, floors: 3 },                          // red-brick Victorian
        links:  { wall: 0xbdb6a6, base: 0x8d877b, roof: 0x4b4f57, trim: 0xe8e4da, floors: 2 },                          // low grey stone
        alpine: { wall: 0x6b4a32, base: 0x7d786e, roof: 0x3f4a44, trim: 0xd9c9a8, floors: 3, steep: 1.6 },              // timber lodge
        desert: { wall: 0xd8b48a, base: 0xb48d64, roof: 0xb8643a, trim: 0x7a3b2e, floors: 2, flat: true },              // adobe
        tropic: { wall: 0xf4f1e8, base: 0xd9d2c2, roof: 0xb79a63, trim: 0x8a6a45, floors: 2, steep: 1.5 },              // white walls, thatch
        heath:  { wall: 0xeee6d2, base: 0x8d877b, roof: 0x8a4a36, trim: 0x3a2a1c, floors: 3, tudor: true },             // mock-Tudor
        crag:   { wall: 0x9a958a, base: 0x6f6b63, roof: 0x3d4046, trim: 0xd9d2c2, floors: 3 },                          // granite
        azalea: { wall: 0xf6f4ee, base: 0xd9d6cc, roof: 0x2f4a36, trim: 0x2f4a36, floors: 3, portico: true },           // white colonial, green roof
        royal:  { wall: 0xc9b48e, base: 0x9c8a68, roof: 0x4b4f57, trim: 0xefe8d8, floors: 4, portico: true },           // sandstone, the grandest
        cedar:  { wall: 0xe9e2cf, base: 0xbdb6a6, roof: 0x2d4a3e, trim: 0xffffff, floors: 3, portico: true },           // cream clapboard
        lakes:  { wall: 0xf2f2ee, base: 0xbfc3c6, roof: 0x5d646b, trim: 0x2a3b4c, floors: 3, flat: true, glassy: true }  // modern, glass
      }[h.sid] || { wall: 0xf1ede4, base: 0xcfc9bd, roof: 0x7a3b2e, trim: 0xffffff, floors: 3 };
      const K = h.club, S = K.s || 1, cz = h.heightAt(K.x, K.y), yaw = Math.atan2(-K.dx, K.dy);        // local +z faces back down the 18th
      const wallM = lam(CS.wall), baseM = lam(CS.base), roofM = lam(CS.roof), trimM = lam(CS.trim);
      const glass = new T.MeshLambertMaterial({ color: 0x24384a, emissive: 0x0b1620 }), wood = lam(0x8a6a45), white = lam(0xf4f1e8), tar = lam(0x3a3b3d);
      const grp = new T.Group(); grp.position.set(K.x, cz, -K.y); grp.rotation.y = yaw; grp.userData.see = true;
      const house = new T.Group(); house.scale.setScalar(S); grp.add(house);
      const pyr = new T.CylinderGeometry(0.01, 1, 1, 4, 1);
      const put = function (g0, geo, mat, x, y, z, sx, sy, sz, ry, shadow) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); if (sx) m.scale.set(sx, sy, sz); if (ry) m.rotation.y = ry; m.castShadow = shadow !== false; m.receiveShadow = true; g0.add(m); return m; };
      const part = function (geo, mat, x, y, z, sx, sy, sz, ry, shadow) { return put(house, geo, mat, x, y, z, sx, sy, sz, ry, shadow); };
      const roof = function (x, y, z, w, d, ht) {
        if (CS.flat) { part(cube, trimM, x, y + 0.5, z, w + 0.6, 1, d + 0.6); return; }                                 // flat roof with a parapet
        part(pyr, roofM, x, y + ht * (CS.steep || 1) / 2, z, w * 0.72, ht * (CS.steep || 1), d * 0.72, Math.PI / 4);
      };
      const FH = 3.6, H = CS.floors * FH, WH = Math.max(2, CS.floors - 1) * FH;
      // main house, 70 yd across before scaling, on a plinth that runs down into any slope
      part(cube, baseM, 0, -3, 0, 72, 6, 24, 0, false);
      part(cube, wallM, 0, H / 2, 0, 70, H, 22).userData.hit = 'house'; roof(0, H, 0, 70, 22, 7);
      if (CS.tudor) for (let f = 1; f < CS.floors; f++) part(cube, trimM, 0, f * FH, 11.06, 70, 0.35, 0.1, 0, false);         // timber bands
      [-1, 1].forEach(function (sd) { part(cube, baseM, sd * 41, -3, 4, 20, 6, 30, 0, false); part(cube, wallM, sd * 41, WH / 2, 4, 18, WH, 28).userData.hit = 'house'; roof(sd * 41, WH, 4, 18, 28, 5.5);
        for (let k = 0; k < 3; k++) part(cube, glass, sd * 41 + (k - 1) * 5, 3.6, 18.05, 2.6, 2.6, 0.1); });
      // the entrance: a clock tower, or a columned portico at the grand venues
      if (CS.portico) {
        part(cube, trimM, 0, H * 0.82, 14, 22, 1.4, 7); part(pyr, roofM, 0, H * 0.82 + 2.6, 14, 15.5, 3.8, 4.4, Math.PI / 4);
        for (let x = -9; x <= 9; x += 3.6) part(new T.CylinderGeometry(0.55, 0.65, H * 0.78, 12), trimM, x, H * 0.39, 17).userData.hit = 'house';
      }
      const TH = H + 7;
      part(cube, wallM, 0, TH / 2, 11.5 - (CS.portico ? 2 : 0), 11, TH, 3).userData.hit = 'house'; roof(0, TH, 11.5 - (CS.portico ? 2 : 0), 11, 11, 6);
      part(new T.CircleGeometry(1.6, 24), white, 0, TH - 3.5, 13.05 - (CS.portico ? 2 : 0));
      part(cube, lam(0x1d1d1d), 0, TH - 3.1, 13.1 - (CS.portico ? 2 : 0), 0.12, 1.1, 0.05); part(cube, lam(0x1d1d1d), 0.35, TH - 3.5, 13.1 - (CS.portico ? 2 : 0), 0.8, 0.12, 0.05);
      part(cube, lam(0x5a3d26), 0, 1.6, 13.05 - (CS.portico ? 2 : 0), 3, 3.2, 0.1);
      // windows: a glass front for the modern house, rows of sash windows for the rest
      if (CS.glassy) { for (let f = 0; f < CS.floors; f++) part(cube, glass, 0, f * FH + 1.8, 11.05, 62, 2.6, 0.1, 0, false); }
      else for (let x = -32; x <= 32; x += 5) { if (Math.abs(x) < 7) continue; for (let f = 0; f < CS.floors; f++) part(cube, glass, x, f * FH + 1.9, 11.05, 2.2, 2, 0.1, 0, false); part(cube, glass, x, FH + 1.9, -11.05, 2.2, 2, 0.1, 0, false); }
      if (!CS.flat) [-24, -8, 16, 28].forEach(function (x) { part(cube, baseM, x, H + 5, -3, 1.8, 5, 1.8); });
      // the terrace looking down the 18th, with a rail, tables and parasols
      part(cube, wood, 0, 0.3, 21 + (CS.portico ? 4 : 0), 60, 0.6, 10, 0, false); part(cube, wood, 0, 1.5, 25.9 + (CS.portico ? 4 : 0), 60, 0.12, 0.12);
      for (let x = -26; x <= 26; x += 6.5) { if (Math.abs(x) < 4) continue; const tz = 21 + (CS.portico ? 4 : 0); part(new T.CylinderGeometry(0.8, 0.8, 0.1, 12), white, x, 1.4, tz); part(new T.ConeGeometry(2, 0.9, 10), lam(x % 13 ? 0x2f6b3a : 0xf1ede4), x, 3.3, tz); part(new T.CylinderGeometry(0.05, 0.05, 2.6, 6), white, x, 1.9, tz); }
      [-34, 34].forEach(function (x, j) { part(new T.CylinderGeometry(0.08, 0.12, 14, 8), white, x, 7, 27);
        const f = new T.Mesh(new T.PlaneGeometry(2.6, 1.6), new T.MeshLambertMaterial({ color: j ? 0x1f4f8a : 0xb8312f, side: T.DoubleSide })); f.position.set(x + 1.3, 13, 27); house.add(f); });
      // the car park behind (true size, bigger at the big venues): tarmac on a low plinth, white bays, cars, lamps and a drive
      const pw = 96 * S, pd = 46, pz = -11 * S - 8 - pd / 2;
      put(grp, cube, lam(0x5e5f62), 0, -2.2, pz, pw + 2, 4.4, pd + 2, 0, false);
      put(grp, cube, tar, 0, 0.06, pz, pw, 0.12, pd, 0, false);
      put(grp, cube, tar, pw / 2 + 14, 0.06, pz + 8, 30, 0.12, 9, 0, false);
      const bays = [], cars = [];
      [pz + 14, pz - 14].forEach(function (rz, row) {
        for (let x = -pw / 2 + 4; x <= pw / 2 - 4; x += 3) { bays.push([x - 1.5, rz]); if (rnd() < 0.72) cars.push([x, rz + (row ? -0.4 : 0.4), row]); }
        bays.push([pw / 2 - 4 + 1.5, rz]);
      });
      { const im = new T.InstancedMesh(cube, white, bays.length); bays.forEach(function (b, i) { m4.compose(ps.set(b[0], 0.14, b[1]), q.identity(), sc.set(0.12, 0.02, 5.5)); im.setMatrixAt(i, m4); }); grp.add(im); }
      { const COLS = [0xe8e8e8, 0x1d1d1f, 0x8a8f96, 0x9e1c1c, 0x1e3f73, 0x2d5a3a, 0xc9c3b2, 0x4a4e57, 0x6b1f2a], body = new T.InstancedMesh(cube, lam(0xffffff), cars.length), cab = new T.InstancedMesh(cube, lam(0xffffff), cars.length), win = new T.InstancedMesh(cube, glass, cars.length);
        cars.forEach(function (c, i) { const back = c[2] ? 1 : -1;
          m4.compose(ps.set(c[0], 0.75, c[1]), q.identity(), sc.set(2.0, 0.9, 4.9)); body.setMatrixAt(i, m4); col.setHex(COLS[Math.floor(rnd() * COLS.length)]); body.setColorAt(i, col); cab.setColorAt(i, col);
          m4.compose(ps.set(c[0], 1.5, c[1] + back * 0.3), q.identity(), sc.set(1.8, 0.7, 2.7)); cab.setMatrixAt(i, m4);
          m4.compose(ps.set(c[0], 1.55, c[1] + back * 0.3), q.identity(), sc.set(1.84, 0.5, 2.5)); win.setMatrixAt(i, m4); });
        body.userData.hit = cab.userData.hit = 'car';
        [body, cab, win].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; grp.add(m); }); }
      for (let x = -pw / 2; x <= pw / 2; x += pw / 4) [pz - pd / 2, pz + pd / 2].forEach(function (z) { put(grp, new T.CylinderGeometry(0.08, 0.1, 6, 6), lam(0x2f3a33), x, 3, z); put(grp, cube, lam(0x2f3a33), x, 6, z, 0.4, 0.2, 1.2); });
      holeGroup.add(grp);
    }
  }
  // See-through scenery (19 Nov): trees, stands, the clubhouse and anything else solid that sits on the line from the camera to
  // the ball is thinned out with a fixed dither pattern (up to 80% of its pixels dropped at the middle of the line), so it can't hide
  // the ball or the golfer. Works on instanced meshes and leaves shadows alone (they use their own depth material).
  const seeU = { uSeeCam: { value: new T.Vector3() }, uSeeBall: { value: new T.Vector3() }, uSeeOn: { value: 0 } };
  function seePatch(mat) {
    if (!mat || mat.userData.see) return; mat.userData.see = true;
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      Object.assign(sh.uniforms, seeU);
      sh.vertexShader = 'varying vec3 vSeeW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 sp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nsp = instanceMatrix * sp;\n#endif\nvSeeW = (modelMatrix * sp).xyz; }');
      sh.fragmentShader = 'uniform vec3 uSeeCam; uniform vec3 uSeeBall; uniform float uSeeOn; varying vec3 vSeeW;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uSeeOn > 0.5) { vec3 ab = uSeeBall - uSeeCam; float L2 = dot(ab, ab); float t = dot(vSeeW - uSeeCam, ab) / L2;
          if (t > 0.0 && t < 1.0) { float R = 1.4 + 2.2 * (1.0 - t); float d = length(vSeeW - (uSeeCam + ab * t)); float k = 1.0 - smoothstep(R * 0.55, R, d);
            k *= smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.9, 1.0, t));
            float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            if (n < k * 0.8) discard; } }`);
    };
    mat.customProgramCacheKey = function () { return 'see1'; };
    mat.needsUpdate = true;
  }
  // 27 Nov (late): on the green the golfer can stand between the camera and the hole, which makes the putt hard to aim. While putting,
  // whatever part of the golfer and putter lies over the view of the hole, or of the far half of the putt's line, is thinned out with the
  // same dither so the green shows through; the rest of the figure stays solid. setGolfer turns it on and frame() keeps the camera's place.
  // 28 Nov: the window is narrow (about 3 degrees of the view round the hole and round two points back along the line, fading out by
  // 6). The first version cleared a yard either side of the sight line, which ghosted the golfer on every putt, since he always stands
  // within a yard of it.
  const seeG = { uSeeCam: seeU.uSeeCam, uSeeHole: { value: new T.Vector3() }, uSeeFrom: { value: new T.Vector3() }, uSeeG: { value: 0 } };
  function seeGolfer(mat) {
    if (!mat || mat.userData.seeG) return; mat.userData.seeG = true;
    const prev = mat.onBeforeCompile, pk = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
    mat.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      Object.assign(sh.uniforms, seeG);
      sh.vertexShader = 'varying vec3 vSeeW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvSeeW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform vec3 uSeeCam; uniform vec3 uSeeHole; uniform vec3 uSeeFrom; uniform float uSeeG; varying vec3 vSeeW;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uSeeG > 0.5) { vec3 pc = vSeeW - uSeeCam; float R = 0.03 + 0.06 * length(pc), k = 0.0;
          for (int i = 0; i < 3; i++) { vec3 ab = mix(uSeeHole, uSeeFrom, float(i) * 0.25) - uSeeCam; float t = clamp(dot(pc, ab) / dot(ab, ab), 0.0, 1.0);
            k = max(k, 1.0 - smoothstep(0.5 * R, R, length(pc - ab * t))); }
          float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (n < k * 0.85) discard; }`);
    };
    mat.customProgramCacheKey = function () { return (pk ? pk.call(this) : '') + 'seeG2'; };
    mat.needsUpdate = true;
  }
  function seeAll(root) {
    root.traverse(function (m) {
      if (!m.isMesh) return; let see = m.userData.see || m.userData.hit, p = m.parent;
      while (!see && p && p !== root) { see = p.userData.see; p = p.parent; }
      if (see) (Array.isArray(m.material) ? m.material : [m.material]).forEach(seePatch);
    });
  }
  // Solid scenery (19 Nov: people, grandstands, bridges, clubhouses and so on should be hittable). Meshes tagged userData.hit are
  // turned into boxes the game can test the ball against: each box keeps only its turn about the vertical (yaw) and is fitted round the
  // mesh, in game coordinates (x, y on the ground, z up). Built on first use after the hole or its crowd changes, and bucketed in 8 yd cells.
  let solidCache = null;
  // The gallery parts for a ball that finishes among them (19 Nov): anyone standing within r of it walks out to r + 1 yd, straight
  // away from the ball, over about a second. They stay there for the rest of the hole. Their solid boxes follow (rebuilt once they stop).
  let crowdPeople = [], crowdMat = null;
  function clearCrowd(bx, by, r, px, py) {
    const pl = px === undefined ? 0 : Math.hypot(px - bx, py - by), lx = pl ? (px - bx) / pl : 0, ly = pl ? (py - by) / pl : 0;
    crowdPeople.forEach(function (w) {
      if (pl) {                                    // and a lane 2 yd either side of the line to the flag, for the first 15 yd
        const ax = w.tx - bx, ay = w.ty - by, t = ax * lx + ay * ly, side = ax * -ly + ay * lx;
        if (t > 0 && t < Math.min(15, pl) && Math.abs(side) < 2) { const sg = side < 0 ? -1 : 1, mv = 2.4 + ((w.x * 13.7) % 1 + 1) % 1 * 0.6 - Math.abs(side); w.tx += -ly * sg * mv; w.ty += lx * sg * mv; }
        // and the camera's side: nobody within 3 yd of the line behind the ball for 10 yd (20 Nov: spectators stood in front of the camera)
        else if (t < 0 && t > -10 && Math.abs(side) < 3) { const sg = side < 0 ? -1 : 1, mv = 3.4 + ((w.x * 13.7) % 1 + 1) % 1 * 0.6 - Math.abs(side); w.tx += -ly * sg * mv; w.ty += lx * sg * mv; }
      }
      const dx = w.tx - bx, dy = w.ty - by, d = Math.hypot(dx, dy);
      if (d < r) {
        const ux = d > 0.05 ? dx / d : Math.cos(w.x * 7.1), uy = d > 0.05 ? dy / d : Math.sin(w.x * 7.1), want = r + 0.6 + ((w.x * 13.7) % 1 + 1) % 1 * 0.8;
        w.tx = bx + ux * want; w.ty = by + uy * want;
      }
      // only ever onto rough or first cut (19 Nov: people ended up standing in bunkers): if the spot isn't, swing round the ball,
      // then further out, to the nearest one that is, keeping out of the lane to the flag
      if (!standOK(w.tx, w.ty)) {
        const a0 = Math.atan2(w.ty - by, w.tx - bx), R0 = Math.max(r + 0.6, Math.hypot(w.tx - bx, w.ty - by));
        let found = null;
        for (let k = 0; k < 4 && !found; k++) for (let j = 0; j < 24 && !found; j++) {
          const a = a0 + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 0.26, rr = R0 + k * 1.5, x = bx + Math.cos(a) * rr, y = by + Math.sin(a) * rr;
          if (pl) { const ax = x - bx, ay = y - by, t = ax * lx + ay * ly; if (t > 0 && t < Math.min(15, pl) && Math.abs(ax * -ly + ay * lx) < 2) continue; }
          if (standOK(x, y)) found = [x, y];
        }
        if (found) { w.tx = found[0]; w.ty = found[1]; } else { w.tx = w.x; w.ty = w.y; }
      }
    });
  }
  function standOK(x, y) { const l = window.Course.lieAt(hole, x, y); return l === 'rough' || l === 'semi'; }
  let crowdT = 0;
  function updCrowd() {
    const now = performance.now(), dt = Math.min(0.5, (now - (crowdT || now)) / 1000); crowdT = now;
    let moved = false; const M = new T.Matrix4();
    crowdPeople.forEach(function (w) {
      const dx = w.tx - w.x, dy = w.ty - w.y, d = Math.hypot(dx, dy); if (d < 0.01) return;
      const st = Math.min(d, 3 * dt), nx = w.x + dx / d * st, ny = w.y + dy / d * st, nz = hole.heightAt(nx, ny);
      const ex = nx - w.x, ez = nz - w.z, ey = ny - w.y;
      w.parts.forEach(function (pt) { pt[0].getMatrixAt(pt[1], M); M.elements[12] += ex; M.elements[13] += ez; M.elements[14] -= ey; pt[0].setMatrixAt(pt[1], M); pt[0].instanceMatrix.needsUpdate = true; });
      w.x = nx; w.y = ny; w.z = nz; moved = true;
    });
    if (moved) solidCache = null;
  }
  function solids() {
    if (solidCache) return solidCache;
    const list = [], cells = {}, M = new T.Matrix4(), I = new T.Matrix4(), V = new T.Vector3(), CELLS = 8;
    if (holeGroup) {
      holeGroup.updateMatrixWorld(true);
      holeGroup.traverse(function (m) {
        const k = m.userData && m.userData.hit; if (!k || !m.geometry) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox, n = m.isInstancedMesh ? m.count : 1;
        for (let i = 0; i < n; i++) {
          if (m.isInstancedMesh) { m.getMatrixAt(i, I); M.multiplyMatrices(m.matrixWorld, I); } else M.copy(m.matrixWorld);
          const e = M.elements, ax = e[0], ay = -e[2], al = Math.hypot(ax, ay); if (al < 1e-6) continue;
          const cu = ax / al, su = ay / al; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9, z0 = 1e9, z1 = -1e9;
          for (let c = 0; c < 8; c++) {
            V.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(M);
            const gx = V.x, gy = -V.z, u = gx * cu + gy * su, v = -gx * su + gy * cu;
            u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); z0 = Math.min(z0, V.y); z1 = Math.max(z1, V.y);
          }
          const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
          if (hu < 0.01 || hv < 0.01 || z1 - z0 < 0.01) continue;
          const s = { id: list.length, k: k, x: uc * cu - vc * su, y: uc * su + vc * cu, c: cu, s: su, hu: hu, hv: hv, z0: z0, z1: z1, r: Math.hypot(hu, hv) };
          list.push(s);
          for (let cx = Math.floor((s.x - s.r) / CELLS); cx <= Math.floor((s.x + s.r) / CELLS); cx++)
            for (let cy = Math.floor((s.y - s.r) / CELLS); cy <= Math.floor((s.y + s.r) / CELLS); cy++) { const key = cx + ',' + cy; (cells[key] || (cells[key] = [])).push(s); }
        }
      });
    }
    return (solidCache = { list: list, near: function (x, y) { return cells[Math.floor(x / CELLS) + ',' + Math.floor(y / CELLS)] || null; } });
  }
  // Putting grid on the green (27 Nov; third design). It replaces the slope arrows. Drawn into the terrain's own shader, so it lies exactly
  // on the grass and the golfer, ball and flagstick stand in front of it: a faint grid of one-yard squares, laid along the line from the
  // ball to the hole (so each square is 3 ft and the squares count the distance), with a bead on every side of every square. Each bead
  // runs along its line the way the ground falls along that line, at a speed set by how steeply it falls (GRID_FLOW yards a second for a
  // slope of 1 in 1, so 2% moves at GRID_FLOW / 50), and sits still in the middle of its side where the ground is level. On an even slope
  // the beads of neighbouring squares run in step, like one stream. The lines towards the hole show the climb or fall of the putt; the lines
  // across it show which way it breaks. (The first two designs drew coloured contour lines instead; they were not liked.)
  // The heights come from the course's own heightAt (what the ball rolls on), sampled into a small texture per hole: red = height against
  // the middle of the green, green = where to draw (1 on the green, GRID_FRINGE on the fringe). Everything is added after tone mapping, in
  // screen colours, so it looks the same at every graphics setting and in any light; line widths and bead sizes are in the display's pixels.
  // Levers: GRID_SQ (strength of the lines), GRID_BEAD (strength of the beads), GRID_FLOW (bead speed), GRID_R (bead size, yd, kept between
  // 1 and 2.4 pixels), GRID_FRINGE.
  const GRID_SQ = 0.36, GRID_BEAD = 0.95, GRID_FLOW = 28, GRID_R = 0.036, GRID_FRINGE = 0.45;
  const gridU = { uGrid: { value: 0 }, uGridBox: { value: new T.Vector4(0, 0, 1, 1) }, uGridTex: { value: null }, uGridAx: { value: new T.Vector4(0, 0, 1, 0) }, uGridFlow: { value: new T.Vector2(GRID_FLOW, 0) }, uGridK: { value: new T.Vector2(GRID_SQ, GRID_BEAD) } };
  let gridWant = 0, gridZ0 = 0;
  function gridBead(c0, c1) {          // one family of lines: the bead on the side of the square nearest this pixel, running from corner c0 to corner c1
    return [
      '          { vec2 c0 = ' + c0 + ', c1 = ' + c1 + ';',
      '            vec4 t0 = texture2D(uGridTex, (uGridAx.xy + c0.x * gA + c0.y * gB - uGridBox.xy) / uGridBox.zw), t1 = texture2D(uGridTex, (uGridAx.xy + c1.x * gA + c1.y * gB - uGridBox.xy) / uGridBox.zw);',
      '            float u = fract(0.5 - clamp((t1.r - t0.r) * uGridFlow.x, -2.0, 2.0) * uGridFlow.y);',          // it runs towards the lower corner; level ground leaves it halfway
      '            vec2 o = gp - mix(c0, c1, u);',
      '            float d = length(vec2(gjy.y * o.x - gjy.x * o.y, gjx.x * o.y - gjx.y * o.x)) / abs(gjd);',     // pixels from the bead's centre
      '            float e = smoothstep(0.0, 0.1, u) * (1.0 - smoothstep(0.9, 1.0, u)) * min(t0.g, t1.g) * gfa;', // it fades in and out at the corners
      '            gb = max(gb, (1.0 - smoothstep(gR - 0.6, gR + 0.6, d)) * e); gbe = max(gbe, (1.0 - smoothstep(gR + 0.2, gR + 1.4, d)) * e); }'].join('\n');
  }
  const GRID_GLSL = [
    '  if (uGrid > 0.004) {',
    '    vec2 gq = (vHoleP - uGridBox.xy) / uGridBox.zw;',
    '    if (gq.x > 0.0 && gq.x < 1.0 && gq.y > 0.0 && gq.y < 1.0) {',
    '      vec4 gt = texture2D(uGridTex, gq);',
    '      vec2 gd = vHoleP - uGridAx.xy, gA = uGridAx.zw, gB = vec2(-uGridAx.w, uGridAx.z);',
    '      vec2 gp = vec2(dot(gd, gA), dot(gd, gB));',                                                        // yards along the line to the hole, and across it
    '      vec2 gw = max(fwidth(gp), vec2(1e-5));',
    '      if (gt.g > 0.004) {',
    '        vec2 gn = abs(fract(gp - 0.5) - 0.5) / gw;',                                                     // pixels to the nearest grid line, each way
    '        vec2 ga = (1.0 - smoothstep(0.2, 1.1, gn)) * (1.0 - smoothstep(0.1, 0.4, gw));',              // lines too close to tell apart fade out
    '        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), max(ga.x, ga.y) * uGridK.x * gt.g * uGrid);',
    '      }',
    '      vec2 gjx = dFdx(gp), gjy = dFdy(gp); float gjd = gjx.x * gjy.y - gjx.y * gjy.x;',
    '      if (abs(gjd) > 1e-9) {',
    '        float gR = clamp(' + GRID_R.toFixed(3) + ' / sqrt(abs(gjd)), 1.0, 2.4), gb = 0.0, gbe = 0.0;',
    '        float gfa = (1.0 - smoothstep(0.12, 0.45, gw.x)) * (1.0 - smoothstep(0.12, 0.45, gw.y));',
    gridBead('vec2(floor(gp.x), floor(gp.y + 0.5))', 'c0 + vec2(1.0, 0.0)'),
    gridBead('vec2(floor(gp.x + 0.5), floor(gp.y))', 'c0 + vec2(0.0, 1.0)'),
    '        gl_FragColor.rgb *= 1.0 - 0.24 * gbe * uGrid;',                                                   // a soft dark rim, so a bead reads on sunlit grass
    '        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), gb * uGridK.y * uGrid);',
    '      }',
    '    }',
    '  }', ''].join('\n');
  function gridTexture(h) {
    const C = window.Course, g = h.green, R = Math.max(g.rx, g.ry) * 1.3 + 5, N = Math.max(96, Math.min(256, Math.ceil(2 * R / 0.25)));
    const fl = renderer.extensions.has('OES_texture_float_linear'), data = fl ? new Float32Array(N * N * 4) : new Uint16Array(N * N * 4);
    const put = fl ? function (v) { return v; } : T.DataUtils.toHalfFloat;
    gridZ0 = h.heightAt(g.x, g.y);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = g.x - R + (i + 0.5) / N * 2 * R, y = -(-g.y - R + (j + 0.5) / N * 2 * R), k = (j * N + i) * 4;      // the texture runs along the scene's x and z (z = -y)
      if (!C.inEll(x, y, g, 5)) continue;
      data[k] = put(Math.max(-4, Math.min(4, h.heightAt(x, y) - gridZ0)));
      let m = C.inEll(x, y, g) ? 1 : C.inEll(x, y, g, 3.5) ? GRID_FRINGE : 0;
      if (m) for (let b = 0; b < h.bunkers.length; b++) if (C.inEll(x, y, h.bunkers[b])) { m = 0; break; }
      data[k + 1] = put(m);
    }
    const tex = new T.DataTexture(data, N, N, T.RGBAFormat, fl ? T.FloatType : T.HalfFloatType);
    tex.magFilter = tex.minFilter = T.LinearFilter; tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping; tex.generateMipmaps = false; tex.needsUpdate = true;
    if (gridU.uGridTex.value) gridU.uGridTex.value.dispose();
    gridU.uGridTex.value = tex; gridU.uGridBox.value.set(g.x - R, -g.y - R, 2 * R, 2 * R); gridU.uGrid.value = 0; gridWant = 0;
  }
  // Show or hide the grid (it fades). bx, by: the ball, which the squares start from; px, py: the hole, which they run towards.
  function greenGrid(on, bx, by, px, py) {
    gridWant = on ? 1 : 0; if (!on) return;
    const dx = px - bx, dz = -(py - by), l = Math.hypot(dx, dz) || 1;
    gridU.uGridAx.value.set(bx, -by, dx / l, dz / l);
  }
  function setHole(h, scenery, look) {
    if (holeGroup) disposeGroup(holeGroup);
    crowdPeople = [];
    solidCache = null;
    hole = h; holeGroup = new T.Group(); scene.add(holeGroup); waterMats = [];
    grass = null; grassC.x = 1e9; flock = null; flockWait = 4 + Math.random() * 8; meteors = []; meteorWait = 2; blinkers = [];
    map = paint(h, look);
    const season = look && look.season;
    const tex = new T.CanvasTexture(map.canvas); tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.generateMipmaps = true;

    // terrain grid
    const nx = Math.ceil(map.w / CELL) + 1, ny = Math.ceil(map.h / CELL) + 1;
    const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = map.x0 + map.w * i / (nx - 1), y = map.y0 + map.h * j / (ny - 1), k = j * nx + i;
      const edge = Math.min(x - map.x0, map.x0 + map.w - x, y - map.y0, map.y0 + map.h - y);
      const f = Math.max(0, Math.min(1, edge / 25));
      pos[k * 3] = x; pos[k * 3 + 1] = h.heightAt(x, y) * f * f * (3 - 2 * f); pos[k * 3 + 2] = -y;
      uv[k * 2] = i / (nx - 1); uv[k * 2 + 1] = j / (ny - 1);
    }
    let q = 0;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b2 = a + 1, c2 = a + nx, d2 = c2 + 1;
      idx[q++] = a; idx[q++] = b2; idx[q++] = c2; idx[q++] = b2; idx[q++] = d2; idx[q++] = c2;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geo.setIndex(new T.BufferAttribute(idx, 1)); geo.computeVertexNormals();
    const mat = new T.MeshLambertMaterial({ map: tex });
    const rep = new T.Vector2(map.w / 1.6, map.h / 1.6);
    holeU = { value: new T.Vector3(h.pin.x, -h.pin.y, HOLE_R) };
    gridTexture(h);
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uDetail = { value: detailTex }; sh.uniforms.uBlot = { value: blotTex }; sh.uniforms.uRep = { value: rep }; sh.uniforms.uHole = holeU; sh.uniforms.uFine = fineU; Object.assign(sh.uniforms, gridU);
      sh.vertexShader = 'varying vec2 vHoleP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHoleP = position.xz;');
      sh.fragmentShader = 'uniform sampler2D uDetail;\nuniform sampler2D uBlot;\nuniform vec2 uRep;\nuniform vec3 uHole;\nuniform float uFine;\nuniform float uGrid;\nuniform vec4 uGridBox;\nuniform sampler2D uGridTex;\nuniform vec4 uGridAx;\nuniform vec2 uGridFlow;\nuniform vec2 uGridK;\nvarying vec2 vHoleP;\n' + sh.fragmentShader.replace('#include <fog_fragment>', GRID_GLSL + '#include <fog_fragment>').replace('void main() {', 'void main() {\n  if (distance(vHoleP, uHole.xy) < uHole.z) discard;').replace('#include <map_fragment>',
        '#include <map_fragment>\n  diffuseColor.rgb *= (0.5 + 1.0 * texture2D(uDetail, vMapUv * uRep).r) * (0.78 + 0.44 * texture2D(uDetail, vMapUv * uRep * 0.11).r) * (0.8 + 0.4 * texture2D(uBlot, vMapUv * uRep * 0.03).g);\n  diffuseColor.rgb *= mix(1.0, 0.8 + 0.4 * texture2D(uDetail, vMapUv * uRep * 3.7).r, uFine * clamp(1.0 - length(vViewPosition) / 45.0, 0.0, 1.0));');
    };
    terrain = new T.Mesh(geo, mat); terrain.receiveShadow = true; holeGroup.add(terrain);

    // surrounding ground out to the horizon
    const st = h.style;
    scene.fog.color.setHex(wx && wx.fogCol !== undefined ? wx.fogCol : st.col.fog);
    const far = st.sea ? new T.MeshPhongMaterial({ color: st.col.far, specular: 0x8899aa, shininess: 40 }) : new T.MeshLambertMaterial({ color: st.col.far });
    const big = 4000, cx = map.x0 + map.w / 2, cy = map.y0 + map.h / 2;
    [[cx, map.y0 - big / 2, big * 2 + map.w, big], [cx, map.y0 + map.h + big / 2, big * 2 + map.w, big],
     [map.x0 - big / 2, cy, big, map.h], [map.x0 + map.w + big / 2, cy, big, map.h]].forEach(function (r) {
      const m = new T.Mesh(new T.PlaneGeometry(r[2], r[3]).rotateX(-Math.PI / 2), far); m.position.set(r[0], st.sea ? -0.7 : 0, -r[1]); holeGroup.add(m);
    });
    addBackdrop(h, cx, cy); if (!h.style.moon) addTown(h, cx, cy);

    // water
    h.water.forEach(function (e) {
      const m = new T.Mesh(new T.CircleGeometry(1, 56).rotateX(-Math.PI / 2),
        h.style.moon ? new T.MeshBasicMaterial({ color: 0x020203 }) : waterMaterial(0x2b6c9e, 0.9));
      m.scale.set(e.rx, 1, e.ry); m.rotation.y = e.rot; m.position.set(e.x, e.level, -e.y); holeGroup.add(m);
      { const P = m.geometry.attributes.position, U = m.geometry.attributes.uv, cr = Math.cos(e.rot), sr = Math.sin(e.rot);      // ripple coordinates from where each point is on the ground
        for (let i = 0; i < P.count; i++) { const x = P.getX(i) * e.rx, z = P.getZ(i) * e.ry; U.setXY(i, (x * cr + z * sr + e.x) / RIP_T, (-x * sr + z * cr - e.y) / RIP_T); } }
    });
    // running water (20 Nov): a flat ribbon at each wet stream's water level (Course: s.lvl), which only ever falls along its length
    (h.streams || []).forEach(function (sr) {
      const L = sr.lvl; if (!L || L.length < 2) return;
      const pos = [], idx = [], uv = [], hw = sr.w / 2 + 0.15, down = L[0][2] >= L[L.length - 1][2] ? 1 : -1; let run = 0;
      for (let k = 0; k < L.length; k++) {
        const a = L[Math.max(0, k - 1)], b = L[Math.min(L.length - 1, k + 1)], tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl;
        if (k) run += Math.hypot(L[k][0] - L[k - 1][0], L[k][1] - L[k - 1][1]);
        uv.push(0, down * run / FLOW_T, 2 * hw / FLOW_T, down * run / FLOW_T);      // across the stream and along it, counted the way the water runs
        pos.push(L[k][0] + nx * hw, L[k][2], -(L[k][1] + ny * hw), L[k][0] - nx * hw, L[k][2], -(L[k][1] - ny * hw));
        if (k) { const o = (k - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      const m = new T.Mesh(geo, waterMaterial(0x2f6f96, 0.88, true));
      m.renderOrder = 1; holeGroup.add(m);
    });

    if (!h.style.moon) { addBridges(h); addDetails(h); }

    if (h.style.moon) moonBase(h); else {
    // trees: trunk plus two foliage masses, instanced
    const n = h.trees.length, leaf = new T.IcosahedronGeometry(1, 3), lp = leaf.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i), k = 1 + 0.16 * Math.sin(x * 5.1 + y * 3.3) * Math.cos(z * 4.7 + y * 2.1);
      lp.setXYZ(i, x * k, y * k, z * k);
    }
    const ln = leaf.attributes.normal;          // smooth, rounded shading
    for (let i = 0; i < lp.count; i++) { const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i), l = Math.hypot(x, y, z); ln.setXYZ(i, x / l, y / l + 0.25, z / l); }
    const leafMat = new T.MeshLambertMaterial({ color: 0xffffff, map: leafTex }), trunkMat = new T.MeshLambertMaterial({ color: 0x4f3a26 });
    const pine = st.tree === 'pine', cone = new T.ConeGeometry(1, 1, 9).translate(0, 0.5, 0);
    const c1 = new T.InstancedMesh(pine ? cone : leaf, leafMat, n), c2 = new T.InstancedMesh(pine ? cone : leaf, leafMat, n);
    const tr = new T.InstancedMesh(new T.CylinderGeometry(0.7, 1, 1, 7).translate(0, 0.5, 0), trunkMat, n);
    const m4 = new T.Matrix4(), qt = new T.Quaternion(), sc = new T.Vector3(), ps = new T.Vector3(), tc = new T.Color(), up = new T.Vector3(0, 1, 0);
    const bushes = h.trees.filter(function (t) { return t.bush; }), bm = bushes.length ? new T.InstancedMesh(leaf, new T.MeshLambertMaterial({ color: 0xffffff, map: leafTex }), bushes.length) : null, bc = new T.Color();
    bushes.forEach(function (t, k) {                 // flowering shrubs: azaleas, gorse
      qt.setFromAxisAngle(up, t.tone * 6.28); m4.compose(ps.set(t.x, t.gh + t.h * 0.42, -t.y), qt, sc.set(t.r, t.h * 0.55, t.r)); bm.setMatrixAt(k, m4);
      bc.setHex(st.bloom.cols[t.bush - 1]); bc.offsetHSL(0, 0, (t.tone - 0.5) * 0.08); bm.setColorAt(k, bc);
    });
    if (bm) { bm.castShadow = true; bm.userData.see = true; holeGroup.add(bm); }
    const zero = new T.Matrix4().makeScale(0, 0, 0);
    h.trees.forEach(function (t, i) {
      if (t.bush) { c1.setMatrixAt(i, zero); c2.setMatrixAt(i, zero); tr.setMatrixAt(i, zero); return; }
      const yaw = t.tone * 6.28; qt.setFromAxisAngle(up, yaw);
      if (st.tree === 'palm') {            // tall bare trunk with a flat crown of fronds
        m4.compose(ps.set(t.x, t.gh + t.h * 0.93, -t.y), qt, sc.set(t.r * 1.25, t.h * 0.07, t.r * 1.25)); c1.setMatrixAt(i, m4);
        m4.compose(ps.set(t.x, t.gh + t.h * 0.99, -t.y), qt, sc.set(t.r * 0.6, t.h * 0.07, t.r * 0.6)); c2.setMatrixAt(i, m4);
      } else if (pine) {
        m4.compose(ps.set(t.x, t.gh + t.h * 0.18, -t.y), qt, sc.set(t.r, t.h * 0.55, t.r)); c1.setMatrixAt(i, m4);
        m4.compose(ps.set(t.x, t.gh + t.h * 0.5, -t.y), qt, sc.set(t.r * 0.68, t.h * 0.5, t.r * 0.68)); c2.setMatrixAt(i, m4);
      } else {
        const thin = st.leafy && season === 'winter' ? 0.72 : 1;        // bare-ish crowns in winter
        m4.compose(ps.set(t.x, t.gh + t.h * 0.6, -t.y), qt, sc.set(t.r * thin, t.h * 0.4 * thin, t.r * thin)); c1.setMatrixAt(i, m4);
        m4.compose(ps.set(t.x + Math.cos(yaw) * t.r * 0.35, t.gh + t.h * 0.82, -t.y + Math.sin(yaw) * t.r * 0.35), qt, sc.set(t.r * 0.62 * thin, t.h * 0.2 * thin, t.r * 0.62 * thin)); c2.setMatrixAt(i, m4);
      }
      if (st.tree === 'palm') m4.compose(ps.set(t.x, t.gh - 0.3, -t.y), qt, sc.set(0.28, t.h * 0.95, 0.28));
      else m4.compose(ps.set(t.x, t.gh - 0.3, -t.y), qt, sc.set(t.r * 0.09, t.h * 0.5, t.r * 0.09));
      tr.setMatrixAt(i, m4);
      tc.setHSL(st.hue + t.tone * 0.07, 0.42 + t.tone * 0.12, (pine ? 0.15 : 0.2) + ((t.tone * 7) % 1) * 0.07);
      if (st.leafy) {                        // broadleaf trees change with the season
        const v = (t.tone * 13) % 1;
        if (season === 'autumn') tc.setHSL(0.02 + v * 0.13, 0.75, 0.3 + ((t.tone * 7) % 1) * 0.1);
        else if (season === 'winter') tc.setHSL(0.08, 0.2, 0.17 + v * 0.05);
        else if (season === 'spring') { if (v < 0.16) tc.setHSL(0.93 + v * 0.3, 0.55, 0.78); else tc.offsetHSL(-0.02, 0.05, 0.05); }
      }
      if (Q !== 'low') {                       // (27 Nov) more varied trees: each its own shade, the odd one yellower or bluer, the two crowns a touch apart
        const hsh = function (k) { const v = Math.sin(t.x * 12.9898 + t.y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
        const odd = hsh(1), au = (season === 'autumn' || season === 'winter') && st.leafy ? 0.4 : 1;
        tc.offsetHSL(((hsh(2) - 0.5) * 0.05 + (odd < 0.08 ? 0.035 : odd > 0.93 ? -0.04 : 0)) * au, (hsh(3) - 0.5) * 0.12, (hsh(4) - 0.5) * 0.07);
        c1.setColorAt(i, tc); tc.offsetHSL(0.006 + (hsh(5) - 0.5) * 0.02, (hsh(6) - 0.5) * 0.06, 0.02 + hsh(7) * 0.04); c2.setColorAt(i, tc);
      } else {
      c1.setColorAt(i, tc);
      tc.offsetHSL(0.01, 0, 0.035); c2.setColorAt(i, tc);
      }
    });
    c1.castShadow = c2.castShadow = tr.castShadow = true;
    c1.userData.see = c2.userData.see = tr.userData.see = true;
    holeGroup.add(c1, c2, tr);
    }

    // tee markers
    // every tee has its markers (red forward to black championship); today's are a touch bigger
    const TCOL = { 30: 0xc8372d, 15: 0xf3efe2, 0: 0x2f5fb8, '-15': 0x1d1f22 }, today = h.teeY || 0;
    window.Course.TEES.forEach(function (ty) {
      const tm = new T.MeshStandardMaterial({ color: TCOL[ty], roughness: 0.6 }), r = ty === today ? 0.16 : 0.12;
      [-3.6, 3.6].forEach(function (x) { const m = new T.Mesh(new T.SphereGeometry(r, 12, 8), tm); m.position.set(x, h.heightAt(x, ty) + r - 0.02, -ty); m.castShadow = true; holeGroup.add(m); });
    });
    if (scenery) addScenery(h, scenery);
    // 27 Nov: wildlife to suit the course (js/wildlife.js). It places itself on the first frame, once the crowd and the stands are in.
    warmIn = 3;                         // the wildlife places itself on the first frame; warm once it is all there
    if (window.Wildlife) window.Wildlife.build({ hole: h, group: holeGroup, season: season, quality: Q, ground: groundAt, people: function () { return crowdPeople; }, solids: solids });
    seeAll(holeGroup);
    const pz = h.heightAt(h.pin.x, h.pin.y);
    flagGroup.position.set(h.pin.x, pz, -h.pin.y); cupMesh.position.set(h.pin.x, pz, -h.pin.y); ballShadow.renderOrder = 2; ballMesh.renderOrder = 3;
  }

  // Water (27 Nov): on Medium and High it reflects the sky (more at a low angle, as real water does); High adds a slow ripple.
  // A tiling normal map of small waves: many wave trains of random direction and length (whole numbers of waves across the tile, so it
  // repeats without a seam), shorter ones smaller. 27 Nov: the first version's waves all ran along the tile's axes and showed as a lattice.
  function rippleTexture() {
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), hgt = new Float32Array(n * n);
    let seed = 20261127; const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 30; k++) {
      let kx = 0, ky = 0, kl = 0; while (kl < 2 || kl > 10) { kx = Math.round((rnd() * 2 - 1) * 10); ky = Math.round((rnd() * 2 - 1) * 10); kl = Math.hypot(kx, ky); }
      const fx = kx * 2 * Math.PI / n, fy = ky * 2 * Math.PI / n, ph = rnd() * 6.283, a = 1 / Math.pow(kl, 1.15);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) hgt[y * n + x] += a * Math.sin(x * fx + y * fy + ph);
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (hgt[y * n + (x + 1) % n] - hgt[y * n + (x + n - 1) % n]) * 2.2, dy = (hgt[((y + 1) % n) * n + x] - hgt[((y + n - 1) % n) * n + x]) * 2.2, L = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
      im.data[i] = 128 + 127 * (-dx / L); im.data[i + 1] = 128 + 127 * (-dy / L); im.data[i + 2] = 255 / L; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
  }
  const rip2U = { value: new T.Vector2() };      // where the second, larger layer of ripples has drifted to
  function waterMaterial(col, op, stream) {
    if (Q === 'low') return new T.MeshPhongMaterial({ color: col, specular: 0xffffff, shininess: stream ? 80 : 90, transparent: true, opacity: op, side: stream ? T.DoubleSide : T.FrontSide });
    const m = new T.MeshStandardMaterial({ color: new T.Color(col).multiplyScalar(0.9), roughness: stream ? 0.24 : Q === 'high' ? 0.06 : 0.1, metalness: 0, envMap: skyEnv, envMapIntensity: stream ? 0.2 : 0.5, transparent: true, opacity: Math.min(0.95, op + 0.03), side: stream ? T.DoubleSide : T.FrontSide });
    // 27 Nov: ripples on all water at Medium and High. Lakes ripple with the wind (frame() sets how strongly and which way they drift);
    // streams always ripple, the pattern running downstream. The geometry carries the texture coordinates: ground position for lakes,
    // distance along the stream for streams, so the ripples are the same size on every piece of water.
    if (!rippleTex) { rippleTex = rippleTexture(); flowTex = rippleTex.clone(); flowTex.needsUpdate = true; }
    m.normalMap = stream ? flowTex : rippleTex; m.normalScale.set(stream ? 0.3 : 0.1, stream ? 0.3 : 0.1); m.userData.stream = !!stream;
    // two layers of the same waves, one small and one about three times the size drifting its own way, so the pattern never visibly repeats
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uRip2 = rip2U;
      sh.fragmentShader = 'uniform vec2 uRip2;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', T.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz + texture2D( normalMap, vNormalMapUv.yx * 0.31 + uRip2 ).xyz - 1.0;'));
    };
    m.customProgramCacheKey = function () { return 'rip2'; };
    waterMats.push(m); return m;
  }

  // Light, sky and haze for the day's conditions.
  // ---------- Time of day ----------
  // 27 Nov: the day moves on through the round. dayF runs from 0 on the first hole to 1 on the last (the game sets it before each hole).
  // On a clear day the sun climbs from the right, stands highest behind the player at the turn and sinks to the left, so shadows shorten
  // and lengthen again and swing round; the light is a touch warmer at each end. A misty morning starts with a low sun that climbs all
  // round while the mist lifts. A golden evening starts lowish and sinks towards the horizon, the light deepening. Under cloud, in rain
  // and on the Moon nothing moves. Looks only: nothing in the game reads it.
  let dayF = 0.5;
  const tc0 = new T.Color();
  function sunNow(w) {
    const f = dayF, H = 0.594, D = Math.PI / 180, o = { k: 1, hk: 1, col: 0, mix: 0, lift: 0 }; let az, el;
    if (!w || w.moon || w.rain || w.sun <= 1.2) { SUN.x = -0.5; SUN.y = -0.32; SUN.up = w && w.low ? 0.22 : 0.8; shbSet(); return o; }
    if (w.low) { az = -35 - 43 * f; el = 30 - 16 * f; o.col = f < 0.5 ? 0xffc88a : 0xff7e3c; o.mix = Math.abs(f - 0.5) * 1.3; o.k = 1 - 0.14 * f; o.hk = 1 - 0.08 * f; }
    else if (w.dawn) { az = 75 - 65 * f; el = 14 + 36 * f; o.col = 0xfff0d2; o.mix = f * 0.8; o.lift = Math.min(1, f / 0.7) * 0.75; o.k = 0.92 + 0.3 * f; }
    else { const e = Math.abs(2 * f - 1); az = 62 - 124 * f; el = 28 + 30 * Math.sin(Math.PI * f); o.col = 0xffd9a6; o.mix = e * e * 0.55; o.k = 1 - 0.07 * e * e; }
    SUN.x = Math.sin(az * D) * H; SUN.y = -Math.cos(az * D) * H; SUN.up = H * Math.tan(el * D); shbSet();
    return o;
  }
  function setDay(f) { f = Math.max(0, Math.min(1, +f || 0)); if (Math.abs(f - dayF) < 1e-3) return; dayF = f; if (wx) setWeather(wx); }
  function setWeather(w) {
    wx = w;
    const day = sunNow(w);                   // where the sun stands at this point of the round, its colour and the haze
    if (skyMesh.material.map) skyMesh.material.map.dispose();
    skyMesh.material.map = skyTexture(w.sky, { disc: w.sun > 1.2 && !w.rain, moon: !!w.moon }); skyMesh.material.needsUpdate = true;
    // the water reflects this sky: a mirrored, smaller copy of it as an environment map (the sky sphere's texture runs the other way round)
    if (skyEnv) { skyEnv.dispose(); skyEnv = null; }
    if (Q !== 'low' && !w.moon) {
      const src = skyMesh.material.map.image, c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
      g.translate(1024, 0); g.scale(-1, 1); g.drawImage(src, 0, 0, 1024, 512);
      skyEnv = new T.CanvasTexture(c); skyEnv.mapping = T.EquirectangularReflectionMapping; skyEnv.colorSpace = T.SRGBColorSpace;
    }
    waterMats.forEach(function (m) { if (m.isMeshStandardMaterial) { m.envMap = skyEnv; m.needsUpdate = true; } });
    sun.intensity = w.sun * day.k; sun.color.setHex(w.sunCol); if (day.col) sun.color.lerp(tc0.setHex(day.col), day.mix); hemi.intensity = w.hemi * day.hk;
    sun.castShadow = w.sun > 1.2 && !noShadow;                     // no hard shadows under cloud or rain
    sun.shadow.radius = Q === 'low' || w.moon ? 1 : Q === 'high' ? 3.5 : 2.5;
    scene.fog.near = w.fog[0] + (280 - w.fog[0]) * day.lift; scene.fog.far = w.fog[1] + (1700 - w.fog[1]) * day.lift;
    rain.visible = !!w.rain; cloudSet();
  }

  // The golfer: a man and a woman. 27 Nov: full replacement. The figures are rigged characters (Quaternius Universal Base Characters, CC0)
  // dressed for golf and unpacked by golfer.js; the swing and the putt are motion capture of a real golfer (CMU Graphics Lab database),
  // scrubbed by the meter: the swing angle from the game picks how far round the backswing, downswing or follow-through they are.
  let golferM = null, golferF = null;
  const GSC = 1 / 0.9144;                               // the models are in metres, the course in yards
  function makeGolfer(fem) {
    const F = Golfer.figure(fem ? 'f' : 'm', { cap: true, hair: fem ? 'Hair_Long' : 'Hair_Buzzed' }), g = new T.Group(), sc = GSC * (fem ? 0.94 : 0.985);
    F.group.scale.setScalar(sc); g.add(F.group);
    const club = Golfer.makeClub(); F.group.add(club);
    const M = function (c, rough) { return new T.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 }); };
    // The space suit (20 Nov: on the Moon the players need space suits): a helmet with a gold visor and a neck ring, and a life-support
    // backpack in the player's colour. Shown only on the Moon, where setGolfer also turns the clothes, gloves and bare skin suit-white.
    const suitM = M(0xeceae4, 0.7), visorM = new T.MeshStandardMaterial({ color: 0xd9a23a, roughness: 0.12, metalness: 0.95, emissive: 0x5a3c0c }), packM = M(0x1f3d6b, 0.6), suit = [];
    { const hm = new T.Group();
      hm.add(new T.Mesh(new T.SphereGeometry(0.17, 24, 16), suitM));
      hm.add(new T.Mesh(new T.SphereGeometry(0.174, 24, 12, Math.PI / 2 - 1.15, 2.3, 0.75, 1.2), visorM));
      const ring = new T.Mesh(new T.TorusGeometry(0.11, 0.025, 8, 24).rotateX(Math.PI / 2), suitM); ring.position.set(0, -0.15, 0); hm.add(ring);
      Golfer.attach(F, 'Head', hm, new T.Vector3(0, 0.1, 0.022)); suit.push(hm);
      const pk = new T.Group(), w = fem ? 0.27 : 0.33;
      const pack = new T.Mesh(new T.BoxGeometry(w, 0.4, 0.15), packM); pack.position.set(0, -0.02, -0.21); pk.add(pack);
      const top = new T.Mesh(new T.BoxGeometry(w - 0.04, 0.06, 0.12), suitM); top.position.set(0, 0.21, -0.21); pk.add(top);
      const box = new T.Mesh(new T.BoxGeometry(0.16, 0.08, 0.06), suitM); box.position.set(0, 0.0, fem ? 0.15 : 0.17); box.rotation.x = 0.2; pk.add(box);        // chest controls
      Golfer.attach(F, 'spine_03', pk, new T.Vector3(0, 0.02, 0)); suit.push(pk);
    }
    const pom = new T.Mesh(new T.SphereGeometry(0.035, 14, 10), M(0xf4f1e8, 0.9)); pom.visible = false; Golfer.attach(F, 'Head', pom, new T.Vector3(0, fem ? 0.225 : 0.225, -0.01));        // a bobble for Christmas Day
    const blob = new T.Mesh(new T.PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.35 }));
    blob.position.set(0.1, 0.03, 0.2); g.add(blob);
    g.traverse(function (o) { if (o.isMesh && o !== blob) { o.castShadow = true; (Array.isArray(o.material) ? o.material : [o.material]).forEach(seeGolfer); } });
    suit.forEach(function (o) { o.visible = false; });
    g.userData = { F: F, club: club, sc: sc, fem: fem, suit: suit, pack: packM, pom: pom, lowerDef: fem ? 0xf4f1e8 : 0x3a3f4a, moon: null, st: { last: 0, top: 0, min: 0, down: false, ret: false, putt: false }, sA: null, sB: null, kind: '', fix: new T.Quaternion(), vb: new T.Vector3(), vu: new T.Vector3() };
    g.visible = false; scene.add(g);
    return g;
  }
  function buildGolfer() { golferM = makeGolfer(false); golferF = makeGolfer(true); }
  // g: {x, y, aim, s (swing angle, + is backswing), idle (aiming, no swing under way), putt, club (id), col (shirt colour), fem, mood: {type, t}}; null hides the golfer.
  function setGolfer(g) {
    if (!g || !hole) { golferM.visible = golferF.visible = false; return; }
    seeG.uSeeG.value = g.putt ? 1 : 0; if (g.putt) { seeG.uSeeHole.value.set(hole.pin.x, hole.heightAt(hole.pin.x, hole.pin.y) + 0.1, -hole.pin.y); seeG.uSeeFrom.value.set(g.x, hole.heightAt(g.x, g.y) + 0.1, -g.y); }
    const G = g.fem ? golferF : golferM; (g.fem ? golferM : golferF).visible = false;
    const u = G.userData, F = u.F, S = u.sc, c = Golfer.clip(F.key, g.putt ? 'putt' : 'swing'), m = F.mats;
    // stand where the capture's address puts the club head on the ball: the golfer faces the ball, the target is to their left
    // (the club decides how far away that is: the shaft of a longer club leans more and reaches further)
    const spec = g.putt ? { head: 'putter', ang: Math.acos(-c.u0.y) } : Golfer.clubSpec(g.club);
    if (u.kind !== (g.putt ? 'putter' : g.club)) { u.kind = g.putt ? 'putter' : g.club; Golfer.clubKind(u.club, spec); }
    const hgt = c.G0.y - 0.03, reach = hgt * Math.tan(spec.ang), hl = Math.hypot(c.u0.x, c.u0.z) || 1, sx = c.G0.x + c.u0.x / hl * reach, sz = c.G0.z + c.u0.z / hl * reach;      // where the shaft meets the ground, in the figure's space
    const bx = sx + (g.putt ? 0.0 : 0.02), bz = sz + (g.putt ? 0.03 : 0.04);                           // the ball: off the middle of the face, just ahead of it
    const fx = Math.cos(g.aim), fy = -Math.sin(g.aim), tx = Math.sin(g.aim), ty = Math.cos(g.aim);
    const px = g.x - (fx * bz + tx * bx) * S, py = g.y - (fy * bz + ty * bx) * S, gh = hole.heightAt(px, py);
    G.visible = true; G.position.set(px, gh, -py); G.rotation.y = Math.PI / 2 - g.aim;
    const kit = g.kit || {}, moon = !!hole.style.moon;                    // your outfit from the pro shop; computer players wear the defaults
    m.shirt.color.setHex(g.col === undefined ? 0x1f3d6b : g.col);
    m.lower.color.setHex(kit.lower === undefined ? u.lowerDef : kit.lower); m.cap.color.setHex(kit.cap === undefined ? 0xf4f1e8 : kit.cap);
    u.pom.visible = !!kit.pom && !moon; m.shoes.color.setHex(kit.shoes === undefined ? 0xf4f1e8 : kit.shoes); m.glove.color.setHex(kit.glove === undefined ? 0xf4f1e8 : kit.glove);
    if (u.moon !== moon) {                               // suit on or off: the head goes inside the helmet, bare skin turns suit-white
      u.moon = moon; u.suit.forEach(function (o) { o.visible = moon; }); F.puff.value = moon ? 0.032 : 0;
      Golfer.dress(F, moon ? { cap: false, hair: 'none' } : { cap: true, hair: u.fem ? 'Hair_Long' : 'Hair_Buzzed' });
      ['brows', 'eyes', 'scalp'].forEach(function (n) { if (F.meshes[n]) F.meshes[n].visible = !moon; });
      m.skin.map = moon ? null : F.tex; m.skin.color.setHex(moon ? 0xeceae4 : 0xffffff); m.skin.needsUpdate = true;
    }
    if (moon) { u.pack.color.setHex(g.col === undefined ? 0x1f3d6b : g.col); m.shirt.color.setHex(0xeceae4); m.lower.color.setHex(0xe2e0da); m.shoes.color.setHex(0x8a8d92); m.glove.color.setHex(0xdcdad4); if (m.sock) m.sock.color.setHex(0xe2e0da); }
    else if (m.sock) m.sock.color.setHex(0xf4f1e8);
    // which part of the swing: going back, coming down, through the ball, or settling back to address
    const st = u.st, s = g.mood ? st.last : g.s, back = g.putt ? 0.4 : 3.5, fol = g.putt ? 0.35 : 3.3;
    if (st.putt !== !!g.putt) { st.putt = !!g.putt; st.top = st.min = 0; st.down = st.ret = false; }
    if (s > st.last + 1e-5) { if (s > 0) { st.down = false; st.ret = false; st.top = s; st.min = 0; } else st.ret = true; }
    else if (s < st.last - 1e-5) { if (s > 0) st.down = true; else { st.min = s; st.ret = false; } }
    // 27 Nov: the golfer stood at impact while aiming. The downswing was still marked as under way from the last swing, so at rest the
    // downswing's last frame (impact) showed. Once the ball is struck, and whenever the player is only aiming, no downswing is under way.
    if (s < 0 || g.idle) { st.down = false; st.top = 0; }
    // 27 Nov (second fix): still at impact while aiming. The game eases the swing angle back towards zero after a shot and it never quite
    // gets there, staying a hair below; on changing from the putter to another club (or the first time a figure was shown) that hair read
    // as the first instant of a follow-through, which is the impact frame. While only aiming, anything below zero is a return to address.
    if (g.idle && s < 0) st.ret = true;
    st.last = s;
    let smp;
    if (s >= 0) {
      const uu = Math.min(1, s / back);
      smp = u.sA = Golfer.sample(c, Golfer.lut(c.lb, uu), u.sA);
      if (st.down && st.top > 0) { const q = Math.min(1, Math.max(0, (st.top - s) / st.top) / 0.4), w = q * q * (3 - 2 * q); if (w > 0) { u.sB = Golfer.sample(c, Golfer.lut(c.ld, uu), u.sB); Golfer.mix(smp, u.sB, w); } }
    } else if (st.ret) {                                  // coming back from the finish: ease from that pose to address (straight to address if there was no finish)
      if (st.min < 0) { const v = Math.min(1, -st.min / fol), k = Math.max(0, Math.min(1, 1 - s / st.min));
        smp = u.sA = Golfer.sample(c, c.imp + (c.fin - c.imp) * v, u.sA); u.sB = Golfer.sample(c, c.lb[0], u.sB); Golfer.mix(smp, u.sB, k * k * (3 - 2 * k)); }
      else smp = u.sA = Golfer.sample(c, c.lb[0], u.sA);
    } else { const v = Math.min(1, -s / fol); smp = u.sA = Golfer.sample(c, c.imp + (c.fin - c.imp) * v, u.sA); }
    Golfer.apply(F, c, smp);
    if (g.mood) { Golfer.mood(F, u.club, g.mood.type, g.mood.t, smp.G, smp.u, hgt / Math.cos(spec.ang)); return; }
    Golfer.fingers(F, 1);
    // the shaft is turned from the capture's angle to this club's, and near the ball it also reaches up or down to where the ball really is
    // (higher or lower than the feet on a slope)
    const gz = (hole.heightAt(g.x, g.y) - gh) / S, w = g.putt ? 1 : Math.max(0, 1 - Math.abs(s) / 0.7);
    u.vb.set(sx, 0.03 + gz * w, sz).sub(c.G0); const len = u.vb.length(); u.vb.multiplyScalar(1 / len); u.fix.setFromUnitVectors(c.u0, u.vb); smp.u.applyQuaternion(u.fix).normalize();
    Golfer.setClub(u.club, smp.G, smp.u, smp.side, len);
  }

  // ---------- Distant scenery ----------
  // Shapes on the horizon for each course style, coloured part-way to the haze so they sit far away.
  function addBackdrop(h, cx, cy) {
    const id = h.sid || '', fogC = scene.fog.color;
    let seed = (h.index + 1) * 9301 + id.length * 49297;
    const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const M = function (hex, k) { return new T.MeshLambertMaterial({ color: new T.Color(hex).lerp(fogC, k === undefined ? 0.45 : k), fog: false }); };
    const put = function (geo, mat, a, dist, y, sx, sy, sz) {
      const m = new T.Mesh(geo, mat); m.position.set(cx + Math.cos(a) * dist, y, -cy + Math.sin(a) * dist);
      if (sx) m.scale.set(sx, sy, sz); m.rotation.y = rnd() * 6.28; holeGroup.add(m); return m;
    };
    const dome = new T.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    function hills(hex, n, rad, ht, d0, k) {
      const m = M(hex, k);
      for (let i = 0; i < n; i++) put(dome, m, i / n * 6.283 + rnd() * 0.3, d0 + rnd() * 500, -5, rad[0] + rnd() * rad[1], ht[0] + rnd() * ht[1], (rad[0] + rnd() * rad[1]) * 0.6);
    }
    function lighthouse(a, dist, base) {
      const w = M(0xf4f1e8, 0.3), r = M(0xc8372d, 0.3), g = new T.Group();
      for (let i = 0; i < 5; i++) { const m = new T.Mesh(new T.CylinderGeometry(4.6 - i * 0.5, 5.1 - i * 0.5, 9, 12), i % 2 ? r : w); m.position.y = 4.5 + i * 9; g.add(m); }
      const lamp = new T.Mesh(new T.CylinderGeometry(2.6, 2.6, 4, 10), new T.MeshBasicMaterial({ color: 0xfff3c4, fog: false })); lamp.position.y = 47; g.add(lamp);
      const roof = new T.Mesh(new T.ConeGeometry(3.4, 4, 10), M(0x2a2d33, 0.3)); roof.position.y = 51; g.add(roof);
      g.position.set(cx + Math.cos(a) * dist, base, -cy + Math.sin(a) * dist); holeGroup.add(g);
    }
    if (id === 'moon') {                         // grey crater walls on the horizon, and the Earth hanging in the black sky
      const rock = M(0x8a8a90, 0.15), dark = M(0x55555b, 0.2);
      for (let k = 0; k < 14; k++) { const r = 300 + rnd() * 500, ht = 40 + rnd() * 110, a = k / 14 * 6.283 + rnd() * 0.3; put(new T.CylinderGeometry(r * 0.75, r, ht, 9, 1, true), k % 2 ? rock : dark, a, 2900 + rnd() * 800, ht / 2 - 10); }
      moonSkyline(h, put, M);
      const ea = Math.atan2(-h.green.y, h.green.x) + (h.index % 2 ? 0.32 : -0.32);       // up ahead, just off the line of the hole, so you see it from the tee
      holeGroup.add(earthGroup(Math.cos(ea) * 3600, 520, Math.sin(ea) * 3600));
    } else if (id === 'alpine') {                       // snow-capped peaks
      const pm = M(0x8fa3b8, 0), sm = M(0xeef2f5, 0);
      sm.polygonOffset = true; sm.polygonOffsetFactor = -4; sm.polygonOffsetUnits = -4;       // the snow always wins the depth test against the rock it sits on, so it can't flicker
      for (let k = 0; k < 16; k++) {
        const a = k / 16 * 6.283 + (k % 3) * 0.13, dist = 2300 + ((k * 37) % 5) * 130, rad = 520 + ((k * 53) % 7) * 60, ht = 330 + ((k * 29) % 6) * 70;
        const px = cx + Math.cos(a) * dist, pz = -cy + Math.sin(a) * dist;
        const m = new T.Mesh(new T.ConeGeometry(rad, ht, 7), pm); m.position.set(px, ht / 2 - 20, pz); m.rotation.y = k; holeGroup.add(m);
        const cap = new T.Mesh(new T.ConeGeometry(rad * 0.33, ht * 0.3, 7), sm); cap.position.set(px, ht * 0.85 - 19, pz); cap.rotation.y = k; holeGroup.add(cap);
      }
    } else if (id === 'desert') {                // mesas and buttes
      const rock = M(0xb4643a, 0.52), dark = M(0x8e4a2c, 0.56);
      for (let k = 0; k < 11; k++) {
        const r = 140 + rnd() * 260, ht = 80 + rnd() * 110, a = k / 11 * 6.283 + rnd() * 0.4, d = 2400 + rnd() * 700;
        put(new T.CylinderGeometry(r * 0.82, r, ht, 7), k % 3 ? rock : dark, a, d, ht / 2 - 10);
        if (k % 2) put(new T.CylinderGeometry(r * 0.12, r * 0.18, ht * 1.3, 6), rock, a + 0.12, d - 150, ht * 0.65 - 10);
      }
    } else if (id === 'links' || id === 'royal') {   // dunes inland, a lighthouse on the point
      hills(0xb8ab78, 12, [180, 160], [22, 30], 1500, 0.4);
      lighthouse(0.6 + (h.index % 4) * 1.5, 1300, 0);
    } else if (id === 'crag') {                  // sea cliffs and a lighthouse on top of one
      const cl = M(0x4f5a4a, 0.55), cl2 = M(0x5d6066, 0.6);
      let top = 0, ta = 0, td = 2300;
      for (let k = 0; k < 9; k++) {
        const ht = 45 + rnd() * 60, a = k / 9 * 6.283 + rnd() * 0.3, d = 2300 + rnd() * 600;
        put(new T.CylinderGeometry(1, 1.12, 1, 5), k % 2 ? cl : cl2, a, d, ht / 2 - 4, 260 + rnd() * 220, ht, 120 + rnd() * 80);
        if (ht > top) { top = ht; ta = a; td = d; }
      }
      lighthouse(ta, td, top - 6);
    } else if (id === 'tropic') {                // islands out to sea, one of them a volcano
      const isl = M(0x3f6b3c, 0.45);
      for (let k = 0; k < 6; k++) put(new T.ConeGeometry(250 + rnd() * 250, 90 + rnd() * 120, 9), isl, k / 6 * 6.283 + rnd() * 0.5, 2200 + rnd() * 600, 25);
      put(new T.ConeGeometry(520, 420, 10), M(0x55705a, 0.5), (h.index % 6) + 0.5, 2700, 190);
    } else if (id === 'heath') {                 // low purple-brown ridges
      hills(0x6b5a63, 14, [420, 380], [45, 60], 2000, 0.5);
    } else {                                     // parkland and the like: rolling hills, and a church spire on the parkland
      hills(id === 'azalea' ? 0x3d5a3a : id === 'lakes' ? 0x58745a : 0x4f6e45, 15, [380, 420], [55, 90], 2000, 0.55);
      if (id === 'park' || id === 'cedar') {
        const stone = M(0x8a8577, 0.4), a = 1 + (h.index % 5) * 1.2, d = 1500;
        put(new T.BoxGeometry(14, 34, 14), stone, a, d, 17);
        put(new T.ConeGeometry(9, 30, 4), M(0x5c5f66, 0.4), a, d, 49);
        put(new T.BoxGeometry(30, 16, 18), stone, a + 0.02, d + 25, 8);
      }
    }
  }

  // A small town on the horizon (17 Nov): rooftops, chimneys and a church, hazed into the distance. Called from setHole.
  function addTown(h, cx, cy) {
    const id = h.sid || ''; if (['links', 'royal', 'park', 'cedar', 'heath', 'lakes'].indexOf(id) < 0) return;
    const fogC = scene.fog.color, M = function (hex) { return new T.MeshLambertMaterial({ color: new T.Color(hex).lerp(fogC, 0.42), fog: false }); };
    let seed = (h.index + 3) * 7919 + id.length * 31;
    const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const walls = [M(0xd9d2c2), M(0xc9bfae), M(0xeae6dc)], roofs = [M(0x4b4f57), M(0x8a4a36), M(0x5c5f66)];
    const a0 = (id === 'links' || id === 'royal' ? 3.6 : 2.4) + (h.index % 4) * 0.9, d0 = 1250;
    const ox = cx + Math.cos(a0) * d0, oz = -cy + Math.sin(a0) * d0, cube = new T.BoxGeometry(1, 1, 1), pyr = new T.CylinderGeometry(0.01, 1, 1, 4, 1);
    for (let k = 0; k < 34; k++) {
      const x = ox + (rnd() - 0.5) * 320, z = oz + (rnd() - 0.5) * 160, w = 12 + rnd() * 10, d = 9 + rnd() * 6, ht = 7 + rnd() * 7, ry = rnd() * 0.4;
      const b = new T.Mesh(cube, walls[k % 3]); b.position.set(x, ht / 2 - 1, z); b.scale.set(w, ht, d); b.rotation.y = ry; holeGroup.add(b);
      const r = new T.Mesh(pyr, roofs[k % 3]); r.position.set(x, ht + 2.2, z); r.scale.set(w * 0.72, 4.5, d * 0.72); r.rotation.y = ry + Math.PI / 4; holeGroup.add(r);
    }
    const ch = new T.Mesh(cube, walls[0]); ch.position.set(ox + 30, 18, oz); ch.scale.set(10, 36, 10); holeGroup.add(ch);
    const sp = new T.Mesh(new T.ConeGeometry(7, 24, 4), roofs[0]); sp.position.set(ox + 30, 48, oz); holeGroup.add(sp);
  }

  // ---------- Birds ----------
  // Small flocks crossing the sky, gulls by the sea. Purely for show.
  let flock = null, flockWait = 6;
  const wildO = { rain: false, cam: null, wd: 0, mph: 0 };
  const wingGeo = (function () { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, -0.18, 0, 0, 0.16, 0.75, 0, 0.05]), 3)); g.computeVertexNormals(); return g; })();
  function spawnFlock() {
    const gull = !!(hole && hole.style.sea), n = gull ? 2 + Math.floor(Math.random() * 3) : 4 + Math.floor(Math.random() * 6);
    const mat = new T.MeshBasicMaterial({ color: gull ? 0xf2f2ee : 0x2b2b2e, side: T.DoubleSide });
    const g = new T.Group(); camera.getWorldDirection(tmp); tmp.y = 0; tmp.normalize();
    const side = new T.Vector3(tmp.z, 0, -tmp.x), s = Math.random() < 0.5 ? 1 : -1, L = 170, speed = gull ? 8 + Math.random() * 3 : 11 + Math.random() * 4;
    const start = camera.position.clone().addScaledVector(tmp, 90 + Math.random() * 120).addScaledVector(side, s * L); start.y = camera.position.y + 22 + Math.random() * 30;
    const vel = side.clone().multiplyScalar(-s * speed).addScaledVector(tmp, (Math.random() - 0.5) * 4);
    const birds = [];
    for (let i = 0; i < n; i++) {
      const b = new T.Group(), wl = new T.Mesh(wingGeo, mat), wr = new T.Mesh(wingGeo, mat); wr.scale.x = -1;
      const body = new T.Mesh(new T.SphereGeometry(0.09, 6, 4), mat); body.scale.z = 2.4; b.add(wl, wr, body); b.scale.setScalar(gull ? 1.6 : 1.2);
      const k = i - (n - 1) / 2;
      b.userData = { wl: wl, wr: wr, ph: Math.random() * 6.28, rate: gull ? 5 : 11 + Math.random() * 3, off: new T.Vector3(Math.abs(k) * 2.2 + Math.random(), (Math.random() - 0.5) * 2, k * 2.4) };
      g.add(b); birds.push(b);
    }
    g.position.copy(start); g.lookAt(start.clone().add(vel));
    if (hole) holeGroup.add(g);
    flock = { g: g, birds: birds, vel: vel, life: 2 * L / speed + 4, gull: gull, t: 0 };
  }
  function updBirds(dt) {
    if (!hole || (wx && wx.rain) || hole.style.moon) return;
    if (!flock) { flockWait -= dt; if (flockWait <= 0 && !window.View.live) spawnFlock(); return; }      // 2 Dec: a new flock is only made between shots, never during a swing or while the ball is moving
    const f = flock; f.t += dt; f.g.position.addScaledVector(f.vel, dt);
    f.birds.forEach(function (b) {
      const u = b.userData; u.ph += dt * u.rate;
      const glide = f.gull ? Math.max(0, Math.sin(f.t * 0.6 + u.off.z)) : 0, a = Math.sin(u.ph) * (0.75 - 0.6 * glide);
      u.wl.rotation.z = a; u.wr.rotation.z = -a;
      if (u.hit) u.off.y += dt * 9;
      b.position.set(u.off.z, u.off.y + Math.sin(f.t * 1.3 + u.off.x) * 0.4, u.off.x);
    });
    if (f.t > f.life) { holeGroup.remove(f.g); f.g.traverse(function (o) { if (o.material) o.material.dispose(); }); flock = null; flockWait = 10 + Math.random() * 25; }
  }

  // ---------- Grass ----------
  // Tufts drawn only around the ball, longer in the rough and beyond the rope, swaying in the wind.
  // One instanced draw call; Low suits older laptops, High draws three times as many over a wider area, Off turns it off.
  let grass = null, grassMode = 'low', grassMat = null;
  const grassC = { x: 1e9, y: 1e9 };
  const tuftGeo = (function () {
    const P = [], H = [], N = [];
    for (let b = 0; b < 7; b++) {
      const a = b / 7 * Math.PI + Math.random() * 0.4, r = 0.35 + Math.random() * 0.5, ox = Math.cos(a * 2.3) * r, oz = Math.sin(a * 2.3) * r;
      const w = 0.22, c = Math.cos(a) * w, s = Math.sin(a) * w, lean = (Math.random() - 0.5) * 0.5, ht = 0.75 + Math.random() * 0.5;
      P.push(ox - c, 0, oz - s, ox + c, 0, oz + s, ox + lean, ht, oz + lean * 0.5); H.push(0, 0, 1);
      N.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('aH', new T.Float32BufferAttribute(H, 1));
    return g;
  })();
  function grassMaterial() {
    if (grassMat) return grassMat;
    grassMat = new T.MeshLambertMaterial({ side: T.DoubleSide });
    grassMat.userData.u = { uTime: { value: 0 }, uWind: { value: 0 }, uDir: { value: new T.Vector2(1, 0) } };
    grassMat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, grassMat.userData.u);
      // 27 Nov (late): the grass barely moves. Now and then a gust passes over it as a slow wave travelling downwind, and the tufts under it
      // lean a little that way and ease back; between gusts, and in calm air, it stands still. The first go leant and fluttered every tuft
      // all the time and looked like an earthquake: far too much, and the wind strength multiplied the clock, so each change in the gusting
      // wind threw every tuft to a new place. So here uWind only sets how far the tips move (at most a twelfth of the tuft's height, in a
      // gale) and is eased in frame(); every speed is fixed.
      sh.vertexShader = 'attribute float aH;\nuniform float uTime;\nuniform float uWind;\nuniform vec2 uDir;\nvarying float vH;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n  vH = aH;\n  vec4 gp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);\n  vec3 wl = normalize((vec4(uDir.x, 0.0, uDir.y, 0.0) * instanceMatrix).xyz);\n' +
        '  float gust = smoothstep(0.45, 1.0, sin(uTime * 0.45 - dot(gp.xz, uDir) * 0.06 + sin(gp.x * 0.031 + gp.z * 0.023) * 1.5));\n' +
        '  transformed += wl * (aH * aH * uWind * gust * (0.7 + 0.3 * sin(uTime * 1.7 + gp.x * 0.3 + gp.z * 0.23)));');
      sh.fragmentShader = 'varying float vH;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= mix(0.55, 1.3, vH);');
    };
    return grassMat;
  }
  function setGrass(mode) { grassMode = mode || 'low'; grassC.x = 1e9; if (hole && map) grassAt(lastBall.x, lastBall.y); warmIn = 2; }
  const lastBall = { x: 0, y: 0 };
  function groundAt(x, y) {
    const e = Math.min(x - map.x0, map.x0 + map.w - x, y - map.y0, map.y0 + map.h - y);
    if (e <= 0) return null;
    const f = Math.min(1, e / 25); return hole.heightAt(x, y) * f * f * (3 - 2 * f);
  }
  function grassAt(x, y) {
    lastBall.x = x; lastBall.y = y;
    if (!hole || !map || Math.hypot(x - grassC.x, y - grassC.y) < 4) return;
    grassC.x = x; grassC.y = y;
    if (grass) { holeGroup.remove(grass); grass.dispose(); grass = null; }
    if (grassMode === 'off' || hole.style.moon) return;
    const C = window.Course, st = hole.style, high = grassMode === 'high', R = high ? 36 : 20, N = Math.round((high ? 26000 : 9000) * (Q === 'high' ? 1.35 : 1));
    const longRough = /links|royal|crag|heath/.test(hole.sid || '') ? 1.4 : 1;
    const bare = ({ desert: ['rough', 'ob'], tropic: ['ob'], crag: ['ob'] })[hole.sid] || [];
    const cols = { rough: new T.Color(st.col.rough).lerp(new T.Color(0x9fc25a), 0.18), semi: new T.Color(st.col.cut).lerp(new T.Color(0x9fc25a), 0.15), ob: new T.Color(st.col.outer).lerp(new T.Color(0x9fc25a), 0.12) };
    if (longRough > 1) cols.ob.lerp(new T.Color(0xc9b26a), 0.35);
    const pts = [];
    for (let i = 0; i < N * 1.6 && pts.length < N; i++) {
      const a = Math.random() * 6.283, d = R * Math.sqrt(Math.random()), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
      if (d < 0.7) continue;                                  // keep the ball itself visible
      const l = C.lieAt(hole, px, py);
      if (l !== 'rough' && l !== 'semi' && l !== 'ob') continue;
      if (bare.indexOf(l) >= 0) continue;                    // sand and rock where the rough would be
      if (hole.pathLines && hole.pathLines.some(function (pl) { return px > pl.x0 && px < pl.x1 && py > pl.y0 && py < pl.y1 && C.polyDist(px, py, pl.pts) < 1.5; })) continue;      // nothing grows on the worn paths
      const z = groundAt(px, py); if (z === null) continue;
      pts.push([px, py, z, l, d]);
    }
    if (!pts.length) return;
    const m = new T.InstancedMesh(tuftGeo, grassMaterial(), pts.length), m4 = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), pos = new T.Vector3(), up = new T.Vector3(0, 1, 0), col = new T.Color();
    pts.forEach(function (p, i) {
      const l = p[3], base = l === 'semi' ? 0.07 : l === 'rough' ? 0.15 * longRough : 0.26 * longRough, edge = 1 - Math.max(0, (p[4] - R * 0.7) / (R * 0.3));
      const ht = base * (0.7 + Math.random() * 0.6) * (0.25 + 0.75 * edge), wd = 0.05 + ht * 0.35;
      q.setFromAxisAngle(up, Math.random() * 6.283); sc.set(wd, ht, wd); pos.set(p[0], p[2] - 0.015, -p[1]);
      m4.compose(pos, q, sc); m.setMatrixAt(i, m4);
      col.copy(cols[l]).offsetHSL((Math.random() - 0.5) * 0.03, 0, (Math.random() - 0.3) * 0.08); m.setColorAt(i, col);
    });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false; grass = m; holeGroup.add(m);
  }

  // ---------- Marks on the course ----------
  // Pitch marks on the green, divots where irons are played from, and dents in the sand. They last for the hole.
  // ---------- Strike effects (27 Nov): the flying divot, and soil or Moon dust thrown up at the strike ----------
  let flyers = [], sprays = [];
  function spray(x, y, z, fx, fy, moon) {
    const n = moon ? 70 : 34, pos = new Float32Array(n * 3), vel = [], col = new Float32Array(n * 3);
    const c1 = new T.Color(moon ? 0x9a9da2 : 0x5a4026), c2 = new T.Color(moon ? 0xc9cbcf : 0x5f9a42), cc = new T.Color();
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x; pos[i * 3 + 1] = z + 0.03; pos[i * 3 + 2] = -y;
      const sp = moon ? 1.5 + Math.random() * 4.5 : 1 + Math.random() * 3.5, side = (Math.random() - 0.5) * (moon ? 1.6 : 1), up = moon ? 0.6 + Math.random() * 2.6 : 1.2 + Math.random() * 2.4;
      vel.push([(fx + fy * side) * sp, up, -(fy - fx * side) * sp]);
      cc.copy(c1).lerp(c2, moon ? Math.random() : Math.random() < 0.35 ? 1 : Math.random() * 0.3); col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
    const m = new T.Points(g, new T.PointsMaterial({ size: moon ? 0.07 : 0.05, vertexColors: true, transparent: true, opacity: 1, depthWrite: false }));
    m.frustumCulled = false; holeGroup.add(m);
    sprays.push({ m: m, vel: vel, t: 0, T: moon ? 2.6 : 1.1, g: moon ? 10.73 / 2.2 : 10.73, moon: moon });
  }
  function updFx(dt) {
    flyers = flyers.filter(function (f) {
      if (!f.m.parent) return false;
      f.t = Math.min(f.T, f.t + dt); const k = f.t / f.T;
      f.m.position.set(f.x0 + (f.x1 - f.x0) * k, f.z0 + f.vz * f.t - 0.5 * 10.73 * f.t * f.t, -(f.y0 + (f.y1 - f.y0) * k));
      if (k < 1) { f.m.rotation.set(f.spin * f.t, f.ry, f.spin * 0.4 * f.t); return true; }
      f.m.position.y = f.z1; f.m.rotation.set(0, f.ry, 0); return false;
    });
    sprays = sprays.filter(function (s) {
      if (!s.m.parent) return false;
      s.t += dt; const a = s.m.geometry.attributes.position, p = a.array;
      for (let i = 0; i < s.vel.length; i++) {
        const v = s.vel[i]; if (v[3]) continue;
        v[1] -= s.g * dt; if (!s.moon) { v[0] *= 1 - 1.5 * dt; v[2] *= 1 - 1.5 * dt; }
        p[i * 3] += v[0] * dt; p[i * 3 + 1] += v[1] * dt; p[i * 3 + 2] += v[2] * dt;
        const gz = hole ? hole.heightAt(p[i * 3], -p[i * 3 + 2]) : 0; if (v[1] < 0 && p[i * 3 + 1] <= gz + 0.01) { p[i * 3 + 1] = gz + 0.01; v[3] = 1; }
      }
      a.needsUpdate = true; s.m.material.opacity = Math.max(0, 1 - Math.max(0, s.t - s.T * 0.5) / (s.T * 0.5));
      if (s.t < s.T) return true;
      holeGroup.remove(s.m); s.m.geometry.dispose(); s.m.material.dispose(); return false;
    });
  }
  const markGeo = new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2), markMats = {};
  function markMat(hex, op) { const k = hex + ':' + op; return markMats[k] || (markMats[k] = new T.MeshLambertMaterial({ color: hex, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); }
  // Pitch marks (29 Nov: they were two plain ovals and looked poor). Each is now a small painted decal, one of three shapes: a bruised
  // patch of turf, an uneven hollow that is darkest on the side the ball came from, a fleck of bare soil in it, and a pale lip of turf
  // pushed up on the far side, with a few torn blades thrown forward. The top of the picture is the way the ball was travelling. How hard
  // the ball came down sets the size, so a chip leaves a dimple and a full wedge a proper dent.
  const pitchGeo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), pitchMats = [];
  function pitchMat(i) {
    if (pitchMats[i]) return pitchMats[i];
    const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'); let sd = 977 + i * 131;
    const r = function () { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }, cx = S / 2, cy = S * 0.54;
    const blob = function (x, y, rx, ry, jag) {              // an uneven closed shape
      const n = 9, pts = []; for (let k = 0; k < n; k++) { const a = k / n * 6.2832, q = 1 + (r() - 0.5) * jag; pts.push([x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q]); }
      g.beginPath(); for (let k = 0; k <= n; k++) { const a = pts[k % n], b = pts[(k + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (!k) g.moveTo(mx, my); else g.quadraticCurveTo(a[0], a[1], mx, my); } g.closePath();
    };
    let gr = g.createRadialGradient(cx, cy, 6, cx, cy, 58); gr.addColorStop(0, 'rgba(60,104,44,0.16)'); gr.addColorStop(0.6, 'rgba(60,104,44,0.06)'); gr.addColorStop(1, 'rgba(46,84,36,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);                                                     // bruised turf round it
    g.save(); g.shadowColor = 'rgba(50,84,34,0.4)'; g.shadowBlur = 8; g.fillStyle = 'rgba(96,144,64,0.5)'; blob(cx, cy, 23, 30, 0.42); g.fill(); g.restore();      // the hollow
    g.save(); blob(cx, cy, 23, 30, 0.2); g.clip();
    gr = g.createLinearGradient(0, cy - 30, 0, cy + 32); gr.addColorStop(0, 'rgba(130,170,88,0.4)'); gr.addColorStop(0.5, 'rgba(60,96,42,0.05)'); gr.addColorStop(1, 'rgba(40,68,26,0.28)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S); g.restore();                                         // lit on the far slope, in shadow on the near one
    if (i === 1) { g.fillStyle = 'rgba(112,96,60,0.4)'; blob(cx + (r() - 0.5) * 6, cy + 7, 4, 6, 0.7); g.fill(); }              // bare soil
    
    g.save(); g.lineCap = 'round'; g.shadowColor = 'rgba(180,215,130,0.4)'; g.shadowBlur = 4;                   // the lip pushed up ahead of the ball
    g.strokeStyle = 'rgba(160,198,114,0.6)'; g.lineWidth = 4; g.beginPath(); g.ellipse(cx, cy - 4, 27, 30, 0, Math.PI * 1.18, Math.PI * 1.82); g.stroke();
    g.shadowBlur = 0; g.strokeStyle = 'rgba(40,66,28,0.35)'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(cx, cy - 1, 22, 25, 0, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); g.restore();
    g.lineCap = 'round';
    for (let k = 0; k < 6; k++) {                                                                 // torn blades, mostly thrown forward
      const a = -Math.PI / 2 + (r() - 0.5) * 2.6, d = 33 + r() * 20, x = cx + Math.cos(a) * d * 0.9, y = cy - 4 + Math.sin(a) * d, l = 2 + r() * 3, t = a + (r() - 0.5) * 1.2;
      g.strokeStyle = r() < 0.6 ? 'rgba(170,208,120,0.55)' : 'rgba(40,66,30,0.4)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke();
    }
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
    return (pitchMats[i] = new T.MeshLambertMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  }
  function mark(type, x, y, dir, hard) {
    if (!hole || !map) return;
    const z = groundAt(x, y); if (z === null) return;
    const fx = Math.sin(dir || 0), fy = Math.cos(dir || 0), add = function (mat, ox, oy, rx, ry, dz) {
      const m = new T.Mesh(markGeo, mat), px = x + fx * oy + fy * ox, py = y + fy * oy - fx * ox, gz = groundAt(px, py);
      m.position.set(px, (gz === null ? z : gz) + 0.012 + (dz || 0), -py); m.scale.set(rx, 1, ry); m.rotation.y = -(dir || 0); m.renderOrder = 1; holeGroup.add(m); return m;
    };
    if (type === 'pitch') {
      const k = Math.max(0.45, Math.min(1.25, hard === undefined ? 1 : hard)) * (0.92 + Math.random() * 0.16), m = add(pitchMat(Math.floor(Math.random() * 3)), 0, 0, 0.062 * k, 0.072 * k);
      m.geometry = pitchGeo; m.rotation.y += (Math.random() - 0.5) * 0.3;
    }
    else if (type === 'divot') {
      // (27 Nov) the divot is thrown: a slab of turf flies forward and tumbles to rest 3 to 6 yd ahead, with a spray of soil and grass.
      // On the Moon there is no turf: a grey scar, and a fan of dust that flies out in clean arcs under the low gravity (no air to hold it up) and fades.
      const moon = !!(hole.style && hole.style.moon), tx = x + fx * (3 + Math.random() * 3) + fy * (Math.random() - 0.5), ty = y + fy * (3 + Math.random() * 3) - fx * (Math.random() - 0.5), tz = groundAt(tx, ty);
      if (moon) { add(markMat(0x55585c, 0.7), 0, 0.5, 0.11, 0.26); add(markMat(0x3a3c40, 0.45), 0, 0.5, 0.07, 0.18, 0.002); spray(x + fx * 0.25, y + fy * 0.25, z, fx, fy, true); }
      else {
        add(markMat(0x5e4428, 0.95), 0, 0.55, 0.09, 0.22); add(markMat(0x3d2c1a, 0.5), 0, 0.55, 0.06, 0.17, 0.002);
        const turf = new T.Mesh(new T.BoxGeometry(0.16, 0.025, 0.3), new T.MeshLambertMaterial({ color: 0x4f8a3a }));
        const gz = tz === null ? z : tz, T0 = 0.5 + Math.random() * 0.15;
        turf.position.set(x + fx * 0.4, z + 0.05, -(y + fy * 0.4)); holeGroup.add(turf);
        flyers.push({ m: turf, t: 0, T: T0, x0: x + fx * 0.4, y0: y + fy * 0.4, z0: z + 0.05, x1: tx, y1: ty, z1: gz + 0.012, vz: (gz + 0.012 - z - 0.05) / T0 + 0.5 * 10.73 * T0, ry: Math.random() * 6.28, spin: (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 6) });
        spray(x + fx * 0.3, y + fy * 0.3, z, fx, fy, false);
      }
    }
    else if (type === 'splash') {
      // (20 Nov: the old splash, two big flat ovals, read as strange shapes on the grass) a soft dent where the club went in, and a
      // spray of small sand specks thrown forward up to about 2 yd, thinning out with distance
      add(markMat(0xa8955f, 0.55), 0, 0.15, 0.2, 0.32);
      for (let k = 0; k < 26; k++) {
        const d = 0.3 + Math.pow(Math.random(), 1.6) * 1.8, a = (Math.random() - 0.5) * (1.1 - d * 0.25), r = 0.012 + Math.random() * 0.03 * (1.2 - d * 0.4);
        add(markMat(k % 3 ? 0xe2d3a1 : 0xc9b582, 0.85), Math.sin(a) * d, Math.cos(a) * d, r, r * (1 + Math.random() * 0.6), 0.001);
      }
    }
    else if (type === 'plug') add(markMat(0xb3a06c, 0.85), 0, 0, 0.09, 0.12);
  }

  // ---------- The Earth over Tranquility (27 Nov: the old one, blobs on a blue ball, looked terrible) ----------
  // Built once and kept: continents, ice caps, deserts and forests from 3D noise on the sphere (so no seam and no pinching at the poles),
  // a separate cloud layer, oceans that catch the sun, a thin blue atmosphere glowing at the rim, and a soft day-night line with a few
  // city lights on the dark side. Lit from the sun's real direction, nudged so you always see at least about half of it lit.
  let earthTex = null;
  function earthTextures() {
    if (earthTex) return earthTex;
    const W = 512, H = 256, P = new Uint8Array(512);
    for (let i = 0; i < 256; i++) P[i] = i;
    let sd = 1969; const rr = function () { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 255; i > 0; i--) { const j = Math.floor(rr() * (i + 1)), t = P[i]; P[i] = P[j]; P[j] = t; }
    for (let i = 0; i < 256; i++) P[i + 256] = P[i];
        const vn = function (x, y, z) {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let xf = x - xi, yf = y - yi, zf = z - zi;
      xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
      const X0 = xi & 255, X1 = (xi + 1) & 255, Y0 = yi & 255, Y1 = (yi + 1) & 255, Z0 = zi & 255, Z1 = (zi + 1) & 255;
      const a0 = P[X0] + Y0, a1 = P[X0] + Y1, b0 = P[X1] + Y0, b1 = P[X1] + Y1;
      const c000 = P[P[a0] + Z0], c100 = P[P[b0] + Z0], c010 = P[P[a1] + Z0], c110 = P[P[b1] + Z0], c001 = P[P[a0] + Z1], c101 = P[P[b0] + Z1], c011 = P[P[a1] + Z1], c111 = P[P[b1] + Z1];
      const e0 = c000 + (c100 - c000) * xf, e1 = c010 + (c110 - c010) * xf, e2 = c001 + (c101 - c001) * xf, e3 = c011 + (c111 - c011) * xf;
      const f0 = e0 + (e1 - e0) * yf, f1 = e2 + (e3 - e2) * yf;
      return (f0 + (f1 - f0) * zf) / 255;
    };
    const fbm = function (x, y, z, o) { let a = 0.5, f = 1, v = 0; for (let i = 0; i < o; i++) { v += a * vn(x * f, y * f, z * f); f *= 2.03; a *= 0.5; } return v; };
    const day = document.createElement('canvas'), clouds = document.createElement('canvas'), spec = document.createElement('canvas');
    [day, clouds, spec].forEach(function (c) { c.width = W; c.height = H; });
    const gd = day.getContext('2d'), gc = clouds.getContext('2d'), gs = spec.getContext('2d');
    const id = gd.createImageData(W, H), ic = gc.createImageData(W, H), is = gs.createImageData(W, H);
    const C = function (h) { return [(h >> 16) & 255, (h >> 8) & 255, h & 255]; }, mix = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    const DEEP = C(0x0a2554), SEA = C(0x123f7a), SHALLOW = C(0x2b77a6), FOREST = C(0x2f5a28), GRASS = C(0x6b8a3e), DESERT = C(0xc9a46a), DRY = C(0x9b7f4d), TUNDRA = C(0x7d7a62), ICE = C(0xeef3f7);
    for (let j = 0; j < H; j++) {
      const lat = (0.5 - (j + 0.5) / H) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat), al = Math.abs(lat) / (Math.PI / 2);
      for (let i = 0; i < W; i++) {
        const lon = (i + 0.5) / W * 2 * Math.PI, x = cl * Math.cos(lon), y = sl, z = cl * Math.sin(lon), k = (j * W + i) * 4;
        const wx = fbm(x * 1.3 + 7, y * 1.3, z * 1.3, 2) - 0.5;                       // a warp, so coastlines wander
        const n = fbm(x * 1.7 + wx, y * 1.7 + wx * 0.6, z * 1.7 - wx, 5) - 0.5, land = n > 0.035;
        const moist = land ? fbm(x * 3 + 20, y * 3, z * 3, 3) : 0, ice = al > 0.66 && al > 0.78 + (fbm(x * 4, y * 4 + 9, z * 4, 3) - 0.5) * 0.2;
        let c;
        if (ice) c = ICE;
        else if (!land) c = n > -0.02 ? mix(SEA, SHALLOW, (n + 0.02) / 0.055) : mix(SEA, DEEP, Math.min(1, (-0.02 - n) / 0.12));
        else {
          const dryBelt = Math.exp(-Math.pow((al - 0.3) / 0.12, 2)), wet = moist - 0.45 * dryBelt;
          c = wet < 0.3 ? mix(DESERT, DRY, Math.max(0, (wet - 0.15) / 0.15)) : wet < 0.45 ? mix(DRY, GRASS, (wet - 0.3) / 0.15) : mix(GRASS, FOREST, Math.min(1, (wet - 0.45) / 0.15));
          if (al > 0.6) c = mix(c, TUNDRA, Math.min(1, (al - 0.6) / 0.15));
          c = mix(c, [255, 255, 255], Math.max(0, n - 0.2) * 1.2);                  // high ground pales
        }
        id.data[k] = c[0]; id.data[k + 1] = c[1]; id.data[k + 2] = c[2]; id.data[k + 3] = 255;
        // clouds: swirled bands, busiest at the equator and in the storm tracks of the mid-latitudes, thin over the desert belts
        const cw = fbm(x * 2.2 - 3, y * 2.2, z * 2.2, 2) - 0.5, cn = fbm(x * 3.1 + cw * 1.8, y * 6.2 + cw, z * 3.1 - cw * 1.8, 4);
        const band = 0.55 + 0.25 * Math.exp(-Math.pow(al / 0.08, 2)) + 0.2 * Math.exp(-Math.pow((al - 0.62) / 0.12, 2)) - 0.25 * Math.exp(-Math.pow((al - 0.3) / 0.1, 2));
        const ca = Math.max(0, Math.min(1, (cn * band - 0.3) / 0.16));
        ic.data[k] = ic.data[k + 1] = ic.data[k + 2] = 255; ic.data[k + 3] = Math.round(ca * 235);
        // red: ocean (for the sun's glint); green: city lights, scattered over the temperate land
        const city = land && !ice && al < 0.65 && vn(x * 170, y * 170, z * 170) > 0.86 && moist > 0.35 ? 255 : 0;
        is.data[k] = land || ice ? 0 : 255; is.data[k + 1] = city; is.data[k + 2] = 0; is.data[k + 3] = 255;
      }
    }
    gd.putImageData(id, 0, 0); gc.putImageData(ic, 0, 0); gs.putImageData(is, 0, 0);
    const tx = function (c, srgb) { const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
    return (earthTex = { day: tx(day, true), clouds: tx(clouds, false), spec: tx(spec, false) });
  }
  function earthGroup(x, y, z) {
    const R = 180, tex = earthTextures(), g = new T.Group(); g.position.set(x, y, z);
    // light from the sun's direction, turned towards the viewer if needed so the Earth is never a dark disc
    const L = new T.Vector3(SUN.x, SUN.up, -SUN.y).normalize(), toV = new T.Vector3(-x, -y, -z).normalize();
    for (let k = 0; k < 20 && L.dot(toV) < -0.05; k++) L.addScaledVector(toV, 0.25).normalize();
    const planet = new T.Mesh(new T.SphereGeometry(R, 96, 64), new T.ShaderMaterial({
      uniforms: { uDay: { value: tex.day }, uCloud: { value: tex.clouds }, uSpec: { value: tex.spec }, uL: { value: L } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vP;\nvoid main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'uniform sampler2D uDay; uniform sampler2D uCloud; uniform sampler2D uSpec; uniform vec3 uL; varying vec2 vUv; varying vec3 vN; varying vec3 vP;',
        'void main() {',
        '  vec3 N = normalize(vN), V = normalize(cameraPosition - vP); float ndl = dot(N, uL);',
        '  float dayK = smoothstep(-0.06, 0.22, ndl), lit = max(ndl, 0.0);',
        '  vec3 base = texture2D(uDay, vUv).rgb; vec4 sp = texture2D(uSpec, vUv); float cl = texture2D(uCloud, vUv).a;',
        '  vec3 H = normalize(uL + V); float glint = pow(max(dot(N, H), 0.0), 70.0) * sp.r * (1.0 - cl) * dayK;',
        '  vec3 col = base * (0.06 + 1.25 * lit) * mix(0.25, 1.0, dayK);',
        '  col = mix(col, vec3(1.0) * (0.04 + 1.3 * lit), cl * mix(0.15, 0.95, dayK));',
        '  col += vec3(1.0, 0.95, 0.85) * glint * 0.9;',
        '  col += vec3(1.0, 0.78, 0.45) * sp.g * (1.0 - dayK) * (1.0 - cl) * 0.35;',
        '  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6); col += vec3(0.32, 0.55, 1.0) * rim * (0.08 + 0.9 * smoothstep(-0.15, 0.4, ndl));',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'].join('\n'), fog: false }));
    planet.rotation.set(0.3, 1.2, 0.41); g.add(planet);
    // the thin blue line of the atmosphere, glowing past the edge on the sunlit side
    const halo = new T.Mesh(new T.SphereGeometry(R * 1.07, 64, 40), new T.ShaderMaterial({
      uniforms: { uL: { value: L } }, side: T.BackSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
      vertexShader: 'varying vec3 vNv; varying vec3 vN;\nvoid main() { vNv = normalize(normalMatrix * normal); vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uL; varying vec3 vNv; varying vec3 vN;\nvoid main() { float i = pow(max(0.0, 0.6 + dot(vNv, vec3(0.0, 0.0, 1.0)) * -1.0 - 0.0), 6.0); float lit = smoothstep(-0.3, 0.5, dot(normalize(vN), uL)); gl_FragColor = vec4(vec3(0.3, 0.55, 1.0) * i * 1.6 * lit, 1.0); }' }));
    g.add(halo);
    return g;
  }

  // ---------- The Moon base ----------
  // On Tranquility the 'trees' are base buildings: domes, habitat modules with lit windows, fuel tanks, radio masts and solar arrays,
  // all solid. A few lights blink. In the distance, the main base, and meteors streak across the sky.
  let blinkers = [], meteors = [], meteorWait = 3;
  function windowTex() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d');
    g.fillStyle = '#2b2f36'; g.fillRect(0, 0, 64, 32);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 6; x++) { g.fillStyle = Math.random() < 0.75 ? (Math.random() < 0.5 ? '#ffe7a6' : '#bfe4ff') : '#14171c'; g.fillRect(3 + x * 10, 5 + y * 14, 6, 7); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; return t;
  }
  function moonBase(h) {
    const hull = new T.MeshStandardMaterial({ color: 0xd8dade, roughness: 0.55, metalness: 0.35 }), dark = new T.MeshStandardMaterial({ color: 0x5a5f68, roughness: 0.6, metalness: 0.5 });
    const glass = new T.MeshStandardMaterial({ color: 0x9fd4ff, emissive: 0x2a6a9a, emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.85 });
    const wt = windowTex(), win = new T.MeshStandardMaterial({ map: wt, emissiveMap: wt, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.5 });
    const panel = new T.MeshStandardMaterial({ color: 0x1b2a55, emissive: 0x050a1a, roughness: 0.25, metalness: 0.7 });
    const add = function (geo, mat, x, y, z, ry) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); if (ry) m.rotation.y = ry; m.castShadow = true; holeGroup.add(m); return m; };
    const beacon = function (x, y, z, col) { const m = new T.Mesh(new T.SphereGeometry(0.35, 8, 6), new T.MeshBasicMaterial({ color: col || 0xff3030 })); m.position.set(x, y, z); holeGroup.add(m); blinkers.push({ m: m, ph: Math.random() * 6.28, sp: 2 + Math.random() * 2 }); };
    const rocks = h.trees.filter(function (t) { return t.rock; });          // boulder fields, one instanced mesh: grey lumps half sunk in the dust
    if (rocks.length) {
      const rg = new T.DodecahedronGeometry(1, 1), rp = rg.attributes.position;
      for (let k = 0; k < rp.count; k++) { const vx = rp.getX(k), vy = rp.getY(k), vz = rp.getZ(k), n = 1 + 0.18 * Math.sin(vx * 5.1 + vz * 3.3) * Math.cos(vy * 4.2); rp.setXYZ(k, vx * n, vy * n, vz * n); }
      rg.computeVertexNormals();
      const rm = new T.InstancedMesh(rg, new T.MeshStandardMaterial({ color: 0x8e8c88, roughness: 0.95, metalness: 0, flatShading: true }), rocks.length), q = new T.Object3D();
      const rc = new T.Color();
      rocks.forEach(function (t, k) { q.position.set(t.x, t.gh + t.r * 0.25, -t.y); q.rotation.set(t.tone * 3, t.tone * 17, t.tone * 7); q.scale.set(t.r, t.r * (0.6 + t.tone * 0.3), t.r * (0.8 + t.tone * 0.3)); q.updateMatrix(); rm.setMatrixAt(k, q.matrix);
        if (Q !== 'low') { const v = (t.tone * 31) % 1; rc.setHex(0xffffff).offsetHSL(0, 0, -(v * 0.28)); if (v > 0.85) rc.multiply(new T.Color(0xf0e6d8)); rm.setColorAt(k, rc); } });      // (27 Nov) darker basalt and paler highland rock mixed
      rm.castShadow = rm.receiveShadow = true; holeGroup.add(rm);
    }
    h.trees.forEach(function (t) { if (t.lm) lunarModule(t, h); });
    if (h.club && h.club.moon) { const K = h.club, sx = K.x + K.dx * 70 + K.dy * 60, sy = K.y + K.dy * 70 - K.dx * 60, sg = h.heightAt(sx, sy);      // a rocket parked beyond the clubhouse
      add(new T.CylinderGeometry(15, 15, 1, 24), new T.MeshLambertMaterial({ color: 0x3a3d44 }), sx, sg + 0.3, -sy); starship(sx, sg + 0.8, -sy, 1); }
    if (h.club && h.club.moon) {                       // the clubhouse sign, lit, in front of the main dome
      const K = h.club, cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const q = cv.getContext('2d');
      q.fillStyle = '#10151f'; q.fillRect(0, 0, 512, 128); q.strokeStyle = '#d9a23a'; q.lineWidth = 6; q.strokeRect(6, 6, 500, 116);
      q.fillStyle = '#f3efe2'; q.font = '700 46px Georgia, serif'; q.textAlign = 'center'; q.fillText('TRANQUILITY', 256, 62); q.font = '24px Georgia, serif'; q.fillStyle = '#d9a23a'; q.fillText('GOLF CLUB  \u00b7  EST. 1969', 256, 100);
      const tx = new T.CanvasTexture(cv), sx = K.x - K.dx * 19, sy = K.y - K.dy * 19, sg = h.heightAt(sx, sy), yaw = Math.atan2(-K.dx, K.dy);
      const sign = new T.Mesh(new T.PlaneGeometry(9, 2.25), new T.MeshBasicMaterial({ map: tx })); sign.position.set(sx, sg + 2.2, -sy); sign.rotation.y = yaw; holeGroup.add(sign);
      [-1, 1].forEach(function (sd) { add(new T.CylinderGeometry(0.12, 0.12, 2.2, 6), dark, sx + Math.cos(yaw) * sd * 4.2, sg + 1.1, -sy + Math.sin(yaw) * sd * 4.2); });
    }
    h.trees.forEach(function (t) {
      if (t.rock || t.lm) return;
      const x = t.x, z = -t.y, g = t.gh, r = t.r, ht = t.h, kind = Math.floor(t.tone * 5), ry = t.tone * 6.28;
      if (kind === 0) {                                  // a glass dome on a ring
        add(new T.CylinderGeometry(r, r, 0.6, 20), dark, x, g + 0.3, z);
        add(new T.SphereGeometry(r * 0.95, 20, 10, 0, 6.3, 0, Math.PI / 2), glass, x, g + 0.6, z);
      } else if (kind === 1) {                           // a habitat module with lit windows
        const m = add(new T.CylinderGeometry(r * 0.55, r * 0.55, r * 2.4, 16, 1), win, x, g + r * 0.55, z, ry); m.rotation.z = Math.PI / 2; m.rotation.y = ry;
        wt.repeat.set(3, 1);
        add(new T.SphereGeometry(r * 0.55, 12, 8), hull, x + Math.cos(ry) * r * 1.2, g + r * 0.55, z - Math.sin(ry) * r * 1.2);
        add(new T.SphereGeometry(r * 0.55, 12, 8), hull, x - Math.cos(ry) * r * 1.2, g + r * 0.55, z + Math.sin(ry) * r * 1.2);
      } else if (kind === 2) {                           // fuel tanks
        add(new T.CylinderGeometry(r * 0.6, r * 0.6, ht, 14), hull, x, g + ht / 2, z);
        add(new T.SphereGeometry(r * 0.6, 14, 8, 0, 6.3, 0, Math.PI / 2), hull, x, g + ht, z);
        add(new T.CylinderGeometry(r * 0.62, r * 0.62, 0.3, 14), new T.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0x401a00 }), x, g + ht * 0.7, z);
      } else if (kind === 3) {                           // a radio mast with a dish and a beacon on top
        add(new T.CylinderGeometry(0.25, 0.4, ht, 6), dark, x, g + ht / 2, z);
        const dish = add(new T.SphereGeometry(Math.min(2.2, r * 0.4), 16, 8, 0, 6.3, 0, 1.1), hull, x, g + ht * 0.8, z); dish.rotation.x = -1.1; dish.rotation.z = ry;
        beacon(x, g + ht + 0.4, z);
      } else {                                           // a solar array on legs
        add(new T.CylinderGeometry(0.15, 0.15, 2.4, 6), dark, x, g + 1.2, z);
        const p = add(new T.BoxGeometry(r * 2.4, 0.12, r * 1.3), panel, x, g + 2.5, z, ry); p.rotation.x = 0.5;
      }
      if (kind !== 3 && t.tone * 7 % 1 < 0.35) beacon(x, g + (kind === 2 ? ht + r * 0.6 : kind === 0 ? r + 0.8 : r * 1.2 + 0.3), z, t.tone > 0.5 ? 0x40ff70 : 0xff3030);
    });
  }
  // An Apollo lunar module (20 Nov: next to the Moon's clubhouse): the gold-foil descent stage on four splayed legs with round
  // footpads, and the angular grey ascent stage on top with its dark windows, hatch, docking tunnel and dish. About true size, in yards.
  function lunarModule(t, h) {
    const x = t.x, z = -t.y, g = t.gh, ry = 0.6;
    const gold = new T.MeshStandardMaterial({ color: 0xc9a13b, roughness: 0.35, metalness: 0.9, emissive: 0x2a1a00, flatShading: true });
    const grey = new T.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.6, metalness: 0.3, flatShading: true }), black = new T.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.5, metalness: 0.4 });
    const lm = new T.Group(); lm.position.set(x, g, z); lm.rotation.y = ry; holeGroup.add(lm);
    const put = function (geo, mat, px, py, pz) { const m = new T.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; lm.add(m); return m; };
    const ds = put(new T.CylinderGeometry(2.3, 2.3, 1.85, 8), gold, 0, 2.15, 0); ds.rotation.y = Math.PI / 8;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4, fx = Math.cos(a) * 4.6, fz = Math.sin(a) * 4.6;
      const top = new T.Vector3(Math.cos(a) * 2.1, 2.4, Math.sin(a) * 2.1), foot = new T.Vector3(fx, 0.35, fz), d = foot.clone().sub(top), L = d.length();
      const leg = put(new T.CylinderGeometry(0.1, 0.1, L, 6), gold, (top.x + foot.x) / 2, (top.y + foot.y) / 2, (top.z + foot.z) / 2); leg.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
      const st = new T.Vector3(Math.cos(a) * 2.2, 1.3, Math.sin(a) * 2.2), d2 = foot.clone().sub(st), L2 = d2.length();
      const strut = put(new T.CylinderGeometry(0.05, 0.05, L2, 5), grey, (st.x + foot.x) / 2, (st.y + foot.y) / 2, (st.z + foot.z) / 2); strut.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d2.normalize());
      put(new T.CylinderGeometry(0.5, 0.42, 0.18, 12), grey, fx, 0.12, fz);
    }
    const asc = put(new T.CylinderGeometry(1.5, 1.85, 2.3, 6), grey, 0, 4.25, 0.1); asc.rotation.y = Math.PI / 6;
    put(new T.BoxGeometry(1.6, 1.4, 1.1), grey, 0, 4.2, 1.45);                      // the cabin front
    [-0.42, 0.42].forEach(function (sx) { const w = put(new T.BoxGeometry(0.42, 0.55, 0.05), black, sx, 4.55, 2.02); w.rotation.x = -0.15; });
    put(new T.BoxGeometry(0.75, 0.85, 0.05), black, 0, 3.75, 2.02);                 // the hatch
    put(new T.CylinderGeometry(0.55, 0.6, 0.6, 12), grey, 0, 5.7, 0);              // docking tunnel
    put(new T.BoxGeometry(1.4, 1.1, 0.9), black, 0, 4.1, -1.55);                    // aft equipment bay
    const dish = put(new T.SphereGeometry(0.55, 14, 8, 0, 6.3, 0, 1.0), grey, 1.3, 6.0, -0.6); dish.rotation.x = -0.9;
    put(new T.CylinderGeometry(0.04, 0.04, 1.0, 5), grey, 1.3, 5.5, -0.6);
    put(new T.CylinderGeometry(0.75, 0.9, 0.7, 12, 1, true), black, 0, 0.95, 0);   // descent engine bell
  }
  // The main base on the horizon: big domes, towers with lit windows, a landing pad and beacons.
  function moonSkyline(h, put, M) {
    const a0 = Math.atan2(-h.green.y, h.green.x) + (h.index % 2 ? -0.55 : 0.55), d0 = 1500;
    const cx = Math.cos(a0) * d0, cz = Math.sin(a0) * d0;
    const hull = new T.MeshLambertMaterial({ color: 0xc9ccd2 }), glass = new T.MeshBasicMaterial({ color: 0x5fa8e8, transparent: true, opacity: 0.85 });
    const wt = windowTex(), lit = new T.MeshBasicMaterial({ map: wt }); wt.repeat.set(4, 6);
    const at = function (geo, mat, dx, y, dz) { const m = new T.Mesh(geo, mat); m.position.set(cx + dx, y, cz + dz); holeGroup.add(m); return m; };
    at(new T.SphereGeometry(110, 32, 14, 0, 6.3, 0, Math.PI / 2), glass, 0, 0, 0);
    at(new T.SphereGeometry(70, 24, 10, 0, 6.3, 0, Math.PI / 2), glass, 190, 0, 60);
    at(new T.SphereGeometry(55, 24, 10, 0, 6.3, 0, Math.PI / 2), hull, -170, 0, -40);
    [[-60, 140, 120], [80, 210, 160], [150, 120, -140], [-130, 90, 150], [20, 260, -90]].forEach(function (p) {
      const tw = at(new T.CylinderGeometry(14, 16, p[1], 10), lit, p[0], p[1] / 2, p[2]);
      at(new T.ConeGeometry(16, 20, 10), hull, p[0], p[1] + 10, p[2]);
      const b = new T.Mesh(new T.SphereGeometry(4, 8, 6), new T.MeshBasicMaterial({ color: 0xff3030 })); b.position.set(cx + p[0], p[1] + 24, cz + p[2]); holeGroup.add(b); blinkers.push({ m: b, ph: Math.random() * 6.28, sp: 1.5 });
    });
    at(new T.CylinderGeometry(90, 90, 4, 32), new T.MeshLambertMaterial({ color: 0x3a3d44 }), -40, 2, -230);       // landing pad
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, b = new T.Mesh(new T.SphereGeometry(3, 6, 4), new T.MeshBasicMaterial({ color: 0x80ffb0 })); b.position.set(cx - 40 + Math.cos(a) * 88, 6, cz - 230 + Math.sin(a) * 88); holeGroup.add(b); blinkers.push({ m: b, ph: k * 0.6, sp: 3 }); }
    starship(cx - 70, 4, cz - 230, 2.2); starship(cx - 5, 4, cz - 250, 2.2);         // two on the base's landing pad (drawn larger, being far off)
    { const L = Math.hypot(h.green.x, h.green.y) || 1, sd = h.index % 2 ? 1 : -1, off = 420 + (h.index * 37) % 120, px = h.green.x * 0.55 + h.green.y / L * off * sd, py = h.green.y * 0.55 - h.green.x / L * off * sd, rx = px, rz = -py;      // one on its own pad, well off to one side of the hole
      const gh = h.heightAt(px, py); at(new T.CylinderGeometry(22, 22, 3, 24), new T.MeshLambertMaterial({ color: 0x3a3d44 }), rx - cx, gh, rz - cz); starship(rx, gh + 1.5, rz, 1); }
  }
  // A tall stainless-steel rocket of the Starship kind (20 Nov), with no markings: a steel cylinder about 9 m across and 50 m tall
  // (s = 1, in yards), a rounded nose, two forward and two aft flaps, landing legs and a dark band of windows near the top.
  function starship(x, y, z, s) {
    const steel = new T.MeshStandardMaterial({ color: 0xc9cdd2, roughness: 0.28, metalness: 0.9 }), dark = new T.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.5 });
    const g = new T.Group(); g.position.set(x, y, z); g.scale.setScalar(s); holeGroup.add(g);
    const put = function (geo, mat, px, py, pz) { const m = new T.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = s <= 1; g.add(m); return m; };
    put(new T.CylinderGeometry(4.9, 4.9, 44, 28), steel, 0, 25, 0);
    const nose = put(new T.SphereGeometry(4.9, 28, 14, 0, 6.3, 0, Math.PI / 2), steel, 0, 47, 0); nose.scale.y = 1.9;
    put(new T.CylinderGeometry(4.95, 4.95, 1.2, 28, 1, true), dark, 0, 42, 0);
    [[0, 44, 1.6, 7], [Math.PI, 44, 1.6, 7], [0, 8, 2.4, 10], [Math.PI, 8, 2.4, 10]].forEach(function (f) {
      const fl = put(new T.BoxGeometry(f[3], f[2] * 3, 0.35), dark, Math.cos(f[0]) * (4.9 + f[3] / 2), f[1], Math.sin(f[0]) * (4.9 + f[3] / 2)); fl.rotation.y = -f[0];
    });
    for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283, leg = put(new T.CylinderGeometry(0.35, 0.35, 6, 6), steel, Math.cos(a) * 5.6, 2.4, Math.sin(a) * 5.6); leg.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); put(new T.CylinderGeometry(0.9, 0.9, 0.3, 10), dark, Math.cos(a) * 6.6, 0.15, Math.sin(a) * 6.6); }
    put(new T.CylinderGeometry(3.2, 4.2, 2.4, 20, 1, true), dark, 0, 2.6, 0);
  }
  function updMoon(dt, t) {
    blinkers.forEach(function (b) { b.m.visible = Math.sin(t * b.sp + b.ph) > 0.2; });
    if (!hole || !hole.style.moon) return;
    meteorWait -= dt;
    if (meteorWait <= 0) {
      meteorWait = 2 + Math.random() * 7;
      const big = Math.random() < 0.15, len = big ? 160 : 70 + Math.random() * 60;
      const m = new T.Mesh(new T.CylinderGeometry(0.1, big ? 3.2 : 1.4, len, 6, 1, true).translate(0, -len / 2, 0),
        new T.MeshBasicMaterial({ color: big ? 0xffd28a : 0xe8f0ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
      camera.getWorldDirection(tmp); tmp.y = 0; tmp.normalize();
      const p = camera.position.clone().addScaledVector(tmp, 1400 + Math.random() * 900).add(new T.Vector3((Math.random() - 0.5) * 2200, 500 + Math.random() * 700, (Math.random() - 0.5) * 2200));
      const v = new T.Vector3((Math.random() - 0.5), -0.35 - Math.random() * 0.4, (Math.random() - 0.5)).normalize().multiplyScalar(big ? 500 : 900);
      m.position.copy(p); m.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), v.clone().normalize()); holeGroup.add(m);
      meteors.push({ m: m, v: v, t: 0, life: big ? 2.2 : 0.9 + Math.random() * 0.6 });
    }
    meteors = meteors.filter(function (o) {
      o.t += dt; o.m.position.addScaledVector(o.v, dt);
      const k = o.t / o.life; o.m.material.opacity = k < 0.2 ? k / 0.2 : Math.max(0, 1 - (k - 0.2) / 0.8);
      if (k >= 1) { holeGroup.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose(); return false; }
      return true;
    });
  }

  // ---------- Curiosities ----------
  // A bird hit by the ball: it flutters off upwards. Returns true on a hit.
  const bv = new T.Vector3();
  function birdHit(x, y, z) {
    if (!flock) return false;
    for (let i = 0; i < flock.birds.length; i++) {
      const b = flock.birds[i]; if (b.userData.hit) continue;
      b.getWorldPosition(bv);
      if (Math.abs(bv.x - x) < 1.6 && Math.abs(bv.y - z) < 1.6 && Math.abs(bv.z + y) < 1.6) { b.userData.hit = true; b.userData.rate *= 2; return true; }
    }
    return false;
  }
  // Golf ball surface, drawn once: a bump map of about 330 round dimples spread evenly over the sphere, and a colour map
  // with a short alignment line and a number. Laid out for three.js's sphere mapping (u round the equator, v pole to pole).
  function ballTextures() {
    const W = 512, H = 256, N = 332, gold = Math.PI * (3 - Math.sqrt(5)), cen = [];
    for (let i = 0; i < N; i++) { const y = 1 - (i + 0.5) / N * 2, rr = Math.sqrt(1 - y * y), a = i * gold; cen.push([Math.cos(a) * rr, y, Math.sin(a) * rr]); }
    const R = 0.088, cR = Math.cos(R);              // dimple radius in radians on the unit ball
    const hc = document.createElement('canvas'); hc.width = W; hc.height = H; const hx = hc.getContext('2d'), img = hx.createImageData(W, H), px = img.data;
    for (let j = 0; j < H; j++) {
      const th = (j + 0.5) / H * Math.PI, st = Math.sin(th), ct = Math.cos(th);
      for (let i = 0; i < W; i++) {
        const ph = (i + 0.5) / W * Math.PI * 2, x = -Math.cos(ph) * st, z = Math.sin(ph) * st;
        let best = -2; for (let k = 0; k < N; k++) { const c = cen[k], d = c[0] * x + c[1] * ct + c[2] * z; if (d > best) best = d; }
        let h = 255; if (best > cR) { const a = Math.acos(Math.min(1, best)) / R; h = Math.round(255 - 150 * (1 - a * a)); }      // a smooth round bowl
        const o = (j * W + i) * 4; px[o] = px[o + 1] = px[o + 2] = h; px[o + 3] = 255;
      }
    }
    hx.putImageData(img, 0, 0);
    const mc = document.createElement('canvas'); mc.width = 1024; mc.height = 512; const mx = mc.getContext('2d');
    mx.fillStyle = '#ffffff'; mx.fillRect(0, 0, 1024, 512);
    mx.fillStyle = '#20242a'; mx.fillRect(170, 253, 180, 6);                 // the alignment line round part of the equator
    mx.font = 'bold 54px Georgia, serif'; mx.textAlign = 'center'; mx.textBaseline = 'middle'; mx.fillText('1', 690, 256);
    mx.fillStyle = '#b8352c'; mx.beginPath(); mx.arc(762, 256, 8, 0, 6.3); mx.fill();
    const bump = new T.CanvasTexture(hc), map = new T.CanvasTexture(mc); map.colorSpace = T.SRGBColorSpace;
    [bump, map].forEach(function (t) { t.anisotropy = 4; });
    return { bump: bump, map: map };
  }
  // the ball you play with
  function setBall(style) {
    const m = ballMesh.material, c = { white: [0xffffff, 0.38, 0], orange: [0xf7931a, 0.4, 0], bowling: [0x1a1c2e, 0.12, 0.1], gold: [0xe8c05a, 0.28, 0.85] }[style] || [0xffffff, 0.38, 0];
    m.color.setHex(c[0]); m.roughness = c[1]; m.metalness = c[2];
    const bt = ballMesh.userData.tex, bowl = style === 'bowling';           // a bowling ball is smooth and unmarked
    m.map = bowl ? null : bt.map; m.bumpMap = bowl ? null : bt.bump; m.needsUpdate = true;
  }
  function setFlag(hex) { if (flagMesh) flagMesh.material.color.setHex(hex); }

  // ---------- Flag ----------
  // The flag streams downwind and waves harder the stronger the wind; it hangs limp when calm.
  let flagMesh = null, flagBase = null;
  // the sun's own axes, for snapping the shadow area to its texel grid in frame()
  const SHB = { f: new T.Vector3(), r: new T.Vector3(), u: new T.Vector3() };
  function shbSet() { SHB.f.set(-SUN.x, -SUN.up, SUN.y).normalize(); SHB.r.crossVectors(SHB.f, tmp.set(0, 1, 0)).normalize(); SHB.u.crossVectors(SHB.r, SHB.f).normalize(); }
  shbSet();
  function updFlag(dir, mph, t) {
    if (!flagMesh) return;
    flagGroup.rotation.y = Math.PI / 2 - (dir || 0);
    const p = flagMesh.geometry.attributes.position, w = Math.min(1, (mph || 0) / 14), hang = (1 - w) * 1.2, ch = Math.cos(hang), sh = Math.sin(hang);
    const amp = 0.025 + 0.07 * w, sp = 3 + 7 * w;
    for (let i = 0; i < p.count; i++) {
      const x = flagBase[i * 3], y = flagBase[i * 3 + 1], u = x / FLAG_W;
      const wave = Math.sin(u * 7 - t * sp) * amp * u + Math.sin(u * 13 - t * sp * 1.7) * amp * 0.3 * u;
      p.setXYZ(i, x * ch, y - x * sh, wave);
    }
    p.needsUpdate = true; flagMesh.geometry.computeVertexNormals();
  }

  function resize(w, h, dpr) { vw = w; vh = h; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

  function setCamera(p, l) {
    camera.position.set(p.x, p.z, -p.y); camera.lookAt(l.x, l.z, -l.y); camera.updateMatrixWorld();
  }

  // ball: {x,y,z}; showBall false hides it (holed)
  function frame(ball, showBall, windDir, windMph) {
    if (crowdPeople.length && hole) updCrowd();
    const d = camera.position.distanceTo(tmp.set(ball.x, ball.z, -ball.y));
    seeU.uSeeCam.value.copy(camera.position); seeU.uSeeBall.value.set(ball.x, ball.z + 0.6, -ball.y); seeU.uSeeOn.value = showBall && d > 4 ? 1 : 0;
    const r = BALL_R * Math.max(1, d / VIS_D);   // true size up close, never smaller than a few pixels far away
    ballMesh.visible = showBall; ballMesh.scale.setScalar(r); ballMesh.position.set(ball.x, ball.z + r, -ball.y);
    { // the ball turns as it travels: rolling on the ground at its true size, a slower tumble in the air
      const lb = ballMesh.userData.last, mvx = lb ? ball.x - lb[0] : 0, mvy = lb ? ball.y - lb[1] : 0, dd = Math.hypot(mvx, mvy);
      if (dd > 1e-5 && dd < 3) { const ang = (ball.z - hole.heightAt(ball.x, ball.y) > 0.05 ? 0.15 : 1) * dd / 0.0233;
        rotAxis.set(-mvy, 0, -mvx).normalize(); ballMesh.rotateOnWorldAxis(rotAxis, ang); }
      ballMesh.userData.last = [ball.x, ball.y]; }
    const gh = hole.heightAt(ball.x, ball.y);
    const air = Math.max(0, ball.z - gh);        // soft contact shadow directly under the ball, spreading as it climbs
    ballShadow.visible = showBall && ball.z > gh - 0.004; ballShadow.scale.setScalar(r * (1.5 + Math.min(1.5, air * 0.15))); ballShadow.material.opacity = 0.9 / (1 + air * 0.12);
    ballShadow.position.set(ball.x - SUN.x * r * 0.5, gh + 0.03, -(ball.y - SUN.y * r * 0.5));
    const dp = camera.position.distanceTo(flagGroup.position), fs = Math.max(1, Math.min(2.5, dp / 160));
    flagGroup.scale.setScalar(fs); flagPole.scale.x = flagPole.scale.z = Math.max(1, dp / VIS_D) / fs;   // true thickness up close, then kept a pixel or so wide
    const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000 || 0); lastT = now;
    gridU.uGrid.value += (gridWant - gridU.uGrid.value) * (1 - Math.exp(-dt * 7)); if (!gridWant && gridU.uGrid.value < 0.004) gridU.uGrid.value = 0;
    gridU.uGridFlow.value.y = gridU.uGrid.value > 0 ? gridU.uGridFlow.value.y + dt : 0;      // the beads' clock: it starts when the grid appears
    updFlag(windDir, windMph, now / 1000); updBirds(dt); if (window.Wildlife) { wildO.rain = !!(wx && wx.rain); wildO.cam = camera.position; wildO.wd = windDir; wildO.mph = windMph; window.Wildlife.update(dt, now / 1000, ball, wildO); } updMoon(dt, now / 1000); if (flyers.length || sprays.length) updFx(dt);
    if (rippleTex) {                           // still water: ripples drift downwind and stand up with the wind, nearly glass when calm; streams: the pattern runs downstream
      const mph = Math.max(0, windMph || 0), sp = (0.25 + mph * 0.07) * dt / RIP_T, wd = windDir || 0, lake = Math.min(0.95, 0.07 + mph * 0.036) * (Q === 'high' ? 1.15 : 1), strm = Math.min(0.75, 0.42 + mph * 0.012);
      rippleTex.offset.x -= Math.sin(wd) * sp; rippleTex.offset.y += Math.cos(wd) * sp; flowTex.offset.y -= 1.3 * dt / FLOW_T; flowTex.offset.x += 0.07 * dt / FLOW_T;
      rip2U.value.x += (Math.cos(wd) * 0.6 + 0.2) * sp * 0.31; rip2U.value.y -= (Math.sin(wd) * 0.6 - 0.15) * sp * 0.31;
      for (let i = 0; i < waterMats.length; i++) { const wm = waterMats[i]; if (wm.normalScale) wm.normalScale.setScalar(wm.userData.stream ? strm : lake); }
    }
    { const v = (3 + Math.max(0, windMph || 0) * 0.6) * dt * 0.011, wd = windDir || 0; cloudOff.x -= Math.sin(wd) * v; cloudOff.y += Math.cos(wd) * v; cloudData.color.setRGB(cloudOff.x, cloudOff.y, cloudCover); }       // cloud shadows drift downwind, a little faster than the wind on the ground
    if (grassMat) { const gu = grassMat.userData.u; gu.uTime.value = now / 1000; gu.uWind.value += (Math.min(1, Math.max(0, (windMph || 0) - 3) / 20) * 0.085 - gu.uWind.value) * 0.02; gu.uDir.value.set(Math.sin(windDir || 0), -Math.cos(windDir || 0)); }
    // keep the shadow area centred a little ahead of the camera
    // (19 Nov: the flag's shadow flickered) the centre is snapped to whole shadow-map texels as seen from the sun, so as the camera
    // moves the shadow grid stays put and edges don't crawl or blink
    camera.getWorldDirection(tmp); let sx0 = camera.position.x + tmp.x * 70, sz0 = camera.position.z + tmp.z * 70;
    { const f = SHB.f, r = SHB.r, u = SHB.u, tx = 260 / 2048, a = sx0 * r.x + sz0 * r.z, b = sx0 * u.x + sz0 * u.z;
      const da = Math.round(a / tx) * tx - a, db = Math.round(b / tx) * tx - b;
      sx0 += da * r.x + db * u.x; sz0 += da * r.z + db * u.z; const dy = da * r.y + db * u.y;
      // a vertical nudge along the light's own axes moves the target too; slide it back along the sun's direction so the target stays at ground level
      if (Math.abs(f.y) > 1e-6) { const k = dy / f.y; sx0 -= f.x * k; sz0 -= f.z * k; } }
    sun.target.position.set(sx0, 0, sz0); sun.position.set(sx0 + SUN.x * 300, SUN.up * 300, sz0 - SUN.y * 300); sun.target.updateMatrixWorld();
    if (rain.visible) {
      const p = rain.geometry.attributes.position, a = p.array;
      for (let i = 0; i < a.length; i += 6) { let y = a[i + 1] - 26 * dt; if (y < 0) y += 30; a[i + 1] = y; a[i + 4] = y - 0.9; }
      p.needsUpdate = true; rain.position.set(camera.position.x, camera.position.y - 12, camera.position.z);
    }
    if (warmIn > 0) { calm = 0; if (--warmIn === 0) warm(); } else if (calm < 9) calm++;
    // 2 Dec: built shaders are kept for good. three.js throws a shader away when the last material using it is disposed, and every hole
    // disposes its materials, so ten to eighteen shaders were being rebuilt at the start of every hole (a quarter to three quarters of a
    // second on a real graphics card) and others in mid-play, whenever a flock, a splash or a mark had been cleared and came back. Counting
    // one extra user on each shader the first time it is seen means it is never thrown away, so each is built once per visit.
    { const ps = renderer.info.programs; if (ps && ps.length !== pinN) { for (let i = 0; i < ps.length; i++) if (!ps[i].kept) { ps[i].kept = true; ps[i].usedTimes++; } pinN = ps.length; } }
    renderer.render(scene, camera);
  }

  // world point to screen pixels; third value false when behind the camera
  function project(x, y, z) {
    tmp.set(x, z, -y).project(camera);
    return [(tmp.x + 1) / 2 * vw, (1 - tmp.y) / 2 * vh, tmp.z < 1 && tmp.z > -1];
  }
  // screen pixel to a point on the terrain
  function pick(sx, sy) {
    if (!terrain) return null;
    ndc.set(sx / vw * 2 - 1, 1 - sy / vh * 2); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(terrain, false)[0];
    return hit ? [hit.point.x, -hit.point.z] : null;
  }

  // Shot tracer (27 Nov): a thin bright line that follows the ball through the air, like TV coverage, and fades away after it lands.
  // pts are game coordinates [x, y, z]; op is 0 to 1. One line object, reused; its points are rewritten each frame (up to 900).
  let tracerLine = null;
  // ---------- Warming the graphics card ----------
  // 28 Nov: no pauses in mid-shot. The graphics card builds a small program for each kind of material the first time something using it
  // is drawn, and in a browser on Windows that can take a tenth of a second or more each. Things first drawn during a shot (the flight
  // tracer, a bird opening its wings, an animal coming into view or into the shadow area as the camera follows the ball) each froze the
  // game for a moment. So a few frames after a hole is set up, and after a change of quality, grass or shadows, one frame is drawn with
  // everything in the scene shown and nothing left out for being off screen, which builds every program there and then, while the
  // first-tee card is still up. The ordinary frame is drawn straight over it in the same step, so it is never seen.
  // Two more things make that complete. (1) Things made during play (the passing flock, pitch marks and divots, the flying turf, the
  // spray of soil) have a hidden stand-in each, kept in the scene, so their programs are built in the warm frame too. (2) Shadows: three
  // draws every shadow with one shared material and builds a program for it by the kind of object that happens to come first after a
  // change of kind, so a double-sided caster (the flag, a banner) arriving in a new order mid-flight meant a new program. Double-sided
  // casters therefore get a shadow material of their own, which never varies.
  let warmIn = 0, warmKit = null, dblDepth = null, pinN = -1, calm = 0;
  function warm() {
    const hid = [], cull = [];
    if (!warmKit) {
      warmKit = new T.Group(); warmKit.visible = false;
      warmKit.add(new T.Mesh(wingGeo, new T.MeshBasicMaterial({ color: 0x2b2b2e, side: T.DoubleSide })));
      warmKit.add(new T.Mesh(markGeo, markMat(0x355f28, 0.85)));
      for (let i = 0; i < 3; i++) warmKit.add(new T.Mesh(pitchGeo, pitchMat(i)));
      warmKit.add(new T.Mesh(new T.BoxGeometry(0.16, 0.025, 0.3), new T.MeshLambertMaterial({ color: 0x4f8a3a })));
      const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(new Float32Array(3), 3)); pg.setAttribute('color', new T.BufferAttribute(new Float32Array(3), 3));
      warmKit.add(new T.Points(pg, new T.PointsMaterial({ size: 0.05, vertexColors: true, transparent: true, opacity: 1, depthWrite: false })));
      scene.add(warmKit);
    }
    scene.traverse(function (o) {
      if (!o.visible) { o.visible = true; hid.push(o); } if (o.frustumCulled) { o.frustumCulled = false; cull.push(o); }
      const m = o.material;
      if (o.isMesh && o.castShadow && !o.customDepthMaterial && m && !Array.isArray(m) && m.side === T.DoubleSide && m.shadowSide === null && !(m.alphaTest > 0) && !m.alphaMap && !m.displacementMap && !m.alphaToCoverage)
        o.customDepthMaterial = dblDepth || (dblDepth = new T.MeshDepthMaterial());
    });
    const tr = tracerLine && tracerLine.geometry.drawRange.count;        // the tracer is really drawn here, two points long: an empty line builds nothing
    if (tracerLine) tracerLine.geometry.setDrawRange(0, 2);
    try { renderer.render(scene, camera); } catch (e) { /* the ordinary frame follows whatever happens here */ }
    if (tracerLine) tracerLine.geometry.setDrawRange(0, tr);
    for (let i = 0; i < hid.length; i++) hid[i].visible = false;
    for (let i = 0; i < cull.length; i++) cull[i].frustumCulled = true;
  }
  function tracer(pts, op) {
    if (!tracerLine) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(900 * 3), 3));
      tracerLine = new T.Line(g, new T.LineBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0, depthTest: true, fog: false }));
      tracerLine.frustumCulled = false; tracerLine.renderOrder = 4; scene.add(tracerLine);
    }
    const n = Math.min(900, pts ? pts.length : 0);
    if (!n || op <= 0.01) { tracerLine.visible = false; return; }
    const a = tracerLine.geometry.attributes.position;
    for (let i = 0; i < n; i++) { const p = pts[pts.length - n + i]; a.setXYZ(i, p[0], p[2] + 0.04, -p[1]); }
    a.needsUpdate = true; tracerLine.geometry.setDrawRange(0, n); tracerLine.material.opacity = op * 0.85; tracerLine.visible = true;
  }
  window.View = { progs: function () { return renderer ? renderer.info.programs.length : 0; }, settled: function () { return warmIn === 0 && calm >= 3; }, progKeys: function () { return renderer ? renderer.info.programs.map(function (p) { return p.name + '|' + p.cacheKey; }) : []; }, setDay: setDay, greenGrid: greenGrid, setQuality: setQuality, quality: quality, tracer: tracer, solids: solids, clearCrowd: clearCrowd, birdHit: birdHit, setBall: setBall, setFlag: setFlag, mark: mark, setShadows: setShadows, setGrass: setGrass, grassAt: grassAt, setWeather: setWeather, setGolfer: setGolfer, init: init, setHole: setHole, resize: resize, setCamera: setCamera, frame: frame, project: project, pick: pick,
    get map() { return map; } };
})();

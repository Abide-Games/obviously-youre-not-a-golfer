/* Obviously You’re Not A Golfer: game loop, rendering, swing meter, scoring and skills progression. */
(function () {
  'use strict';
  const P = window.Physics, C = window.Course, View = window.View, K = window.Career;
  const $ = function (id) { return document.getElementById(id); };
  const cv = $('cv'), ctx = cv.getContext('2d');
  const DEG = Math.PI / 180, MPH = 0.489, ACC = 0.12, WIND_SCALE = 0.8;
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  function gauss() { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }

  // ---------- Clubs ----------
  const CLUBS = [
    { id: 'DR', name: 'Driver', carry: 215, launch: 12, spin: 2600, sens: 1.0, roll: 22, wood: true, teeOnly: true },
    { id: '3W', name: '3 Wood', carry: 196, launch: 13, spin: 3500, sens: 0.9, roll: 18, wood: true },
    { id: '5W', name: '5 Wood', carry: 182, launch: 14.5, spin: 4100, sens: 0.85, roll: 15, wood: true },
    { id: '4I', name: '4 Iron', carry: 170, launch: 15, spin: 4600, sens: 0.8, roll: 13 },
    { id: '5I', name: '5 Iron', carry: 160, launch: 16.5, spin: 5200, sens: 0.75, roll: 11 },
    { id: '6I', name: '6 Iron', carry: 150, launch: 18, spin: 5900, sens: 0.7, roll: 9 },
    { id: '7I', name: '7 Iron', carry: 140, launch: 19.5, spin: 6600, sens: 0.65, roll: 7 },
    { id: '8I', name: '8 Iron', carry: 129, launch: 22, spin: 7400, sens: 0.6, roll: 6 },
    { id: '9I', name: '9 Iron', carry: 117, launch: 24.5, spin: 8200, sens: 0.55, roll: 5 },
    { id: 'PW', name: 'Pitching Wedge', carry: 104, launch: 27.5, spin: 9000, sens: 0.5, roll: 3, wedge: true },
    { id: 'SW', name: 'Sand Wedge', carry: 82, launch: 31, spin: 9800, sens: 0.45, roll: 2, wedge: true },
    { id: 'LW', name: 'Lob Wedge', carry: 62, launch: 35, spin: 10400, sens: 0.4, roll: 1, wedge: true },
    { id: 'PT', name: 'Putter', putter: true }
  ];
  const PT = CLUBS.length - 1;
  // How much of the extra long-club spread each club takes (fire()), by swing speed: in real golf the faster the swing, the wider the shots.
  // Taken from the club's carry, from the driver (215 yd, all of it) down to nothing at 130 yd: 3 wood 0.78, 5 wood 0.61, 4 iron 0.47,
  // 5 iron 0.35, 6 iron 0.24, 7 iron 0.12, 8 iron and shorter none.
  const FACE_K = 280, PUTT_FACE_K = 46;      // degrees the ball turns per meter-width off centre at the strike (driver; putter), at 0 skill
  function longSpread(c) { return c.putter ? 0 : clamp((c.carry - 130) / 85, 0, 1); }

  // ---------- Progression ----------
  const SKILLS = [
    { id: 'power', name: 'Power', desc: 'Adds 2.5% carry to every club per level.' },
    { id: 'accuracy', name: 'Accuracy', desc: 'Bigger sweet spot, slower downswing, tighter dispersion and distance control.' },
    { id: 'spin', name: 'Spin Control', desc: 'More backspin on irons and wedges, so approaches stop sooner.' },
    { id: 'recovery', name: 'Recovery', desc: 'Lose less distance and control from rough and bunkers.' },
    { id: 'putting', name: 'Putting', desc: 'Longer green-read line and a steadier putting stroke.' },
    { id: 'composure', name: 'Composure', desc: 'Pressure late in a tournament or a tight match speeds the meter and shrinks the sweet spot. Each level removes 8% of that.' }
  ];
  const MAX_SKILL = 10;
  // level bands describe how well you play, never what you've won (16 Nov)
  const RANKS = [[1, 'Weekend Hacker'], [4, 'Club Golfer'], [8, 'Low Handicapper'], [13, 'Scratch Player'], [19, 'Tour Standard'], [26, 'Elite Ball-Striker'], [36, 'World Class']];
  const SAVE_KEY = 'openFairways.save.v1';
  function blankSave() {
    return { v: 3, xp: 0, level: 1, points: 0, sound: true, grass: 'low', gfx: 'medium', perf: 0, tips: {}, eggs: { f: {}, trees: 0 }, ball: 'white', retro: false, aid: {}, coins: 0, course: 0, career: null, ach: {},
      gear: { owned: { d0: 1, w0: 1, i0: 1, g0: 1, p0: 1, b0: 1 }, eq: { driver: 'd0', woods: 'w0', irons: 'i0', wedges: 'g0', putter: 'p0', ball: 'b0' } },
      wear: { owned: { cp0: 1, sh0: 1, tr0: 1, so0: 1, gl0: 1 }, eq: { cap: 'cp0', shirt: 'sh0', trousers: 'tr0', shoes: 'so0', glove: 'gl0' } },
      skills: { power: 0, accuracy: 0, spin: 0, recovery: 0, putting: 0, composure: 0 },
      stats: { rounds: 0, best: null, holes: 0, strokes: 0, putts: 0, fwHit: 0, fwTry: 0, gir: 0, birdies: 0, eagles: 0, pars: 0, hio: 0, longest: 0, history: [] },
      round: null };
  }
  let save = blankSave();
  // Skills in force for the shot being played: yours, or the computer opponent's on its turn.
  const play = { get skills() { const g = mp && mp.cur >= 0 ? golfer(mp.players[mp.cur]) : null; return g && g.skills ? g.skills : save.skills; } };
  // who is hitting this ball: in foursomes the two partners alternate
  function golfer(p) { return p && p.crew ? p.crew[p.turn || 0] : p; }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.skills) { const b = blankSave(); save = Object.assign(b, s); save.skills = Object.assign(blankSave().skills, s.skills); save.stats = Object.assign(blankSave().stats, s.stats);
        if (!s.v) { save.v = 2; save.stats.best = null; save.stats.history = []; save.stats.rounds = 0; }
        if (!s.gear) { save.gear = blankSave().gear; save.coins = (save.level - 1) * 200; }   // older saves: a starting purse for levels already earned
        save.v = 3; if (save.round && save.round.course === undefined) save.round.course = 0;
        // the first shop used invented equipment: refund anything bought there and put the standard set back
        Object.keys(OLD_PRICES).forEach(function (id) { if (save.gear.owned[id]) { save.coins += OLD_PRICES[id]; delete save.gear.owned[id]; } });
        Object.keys(save.gear.eq).forEach(function (cat) { if (!save.gear.owned[save.gear.eq[cat]]) save.gear.eq[cat] = blankSave().gear.eq[cat]; }); }
      if (save.career) K.rename(save.career);
      K.setNgp(save.ngp || 0);
      if (!save.wear) save.wear = blankSave().wear;
      if (!save.grass) save.grass = 'low';
      if (!save.gfx) save.gfx = 'medium';
      if ((save.xpc || 0) < 2 && save.level > 1) {          // re-level a save made under the 17 Nov XP curve: same total XP, new curve, a skill point for every level gained
        let tot = save.xp || 0; for (let l = 1; l < save.level; l++) tot += xpNeed17(l);
        let lv = 1; while (lv < MAX_LEVEL && tot >= xpNeed(lv)) { tot -= xpNeed(lv); lv++; }
        if (lv > save.level) { save.points = (save.points || 0) + (lv - save.level); save.level = lv; save.xp = lv >= MAX_LEVEL ? 0 : tot; }
      }
      save.xpc = 2;
      if (!save.eggs) save.eggs = { f: {}, trees: 0 }; if (!save.ball) save.ball = 'white';
      if ((save.legacy || []).some(function (x) { return x.wr === 1; })) { save.moon = save.moon || {}; save.moon.open = true; }        // a past world number 1 has already retired
      if (!save.tips) save.tips = save.stats.holes > 0 ? { done: 1 } : {};        // players who have already played do not need the tips
      if (save.round && save.round.mp) save.round = null;      // multiplayer rounds are not kept between sessions
    } catch (e) { /* first run or storage blocked */ }
  }
  // Save file: the whole save as JSON, to download and load back in.
  function exportSave() {
    persist();
    try {
      const d = new Date(), name = 'not-a-golfer-save-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
      const url = URL.createObjectURL(new Blob([JSON.stringify(save)], { type: 'application/json' })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toastCard('Save exported as ' + name + '. Keep it somewhere safe.');
    } catch (e) { toastCard('Your browser would not save the file.'); }
  }
  function importSave() {
    const inp = document.getElementById('impFile'); if (!inp) return;
    inp.value = ''; inp.onchange = function () {
      const f = inp.files && inp.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = function () {
        let s = null; try { s = JSON.parse(r.result); } catch (e) { s = null; }
        if (!s || typeof s !== 'object' || !s.skills || typeof s.level !== 'number') { toastCard('That file is not an Obviously You’re Not A Golfer save.'); return; }
        const who = s.career && s.career.pname ? s.career.pname + ', ' : '';
        showCard('<div class="sub">Import save</div><h2>Replace your progress?</h2><p>This loads ' + who.replace(/</g, '') + 'level ' + s.level + ' from the file and replaces everything saved in this browser. Export your current save first if you might want it back.</p>' +
          '<div class="btns"><button class="btn primary" data-act="go">Load this save</button><button class="btn" data-act="back">Cancel</button></div>',
          { back: showSettings, go: function () { try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); location.reload(); } catch (e) { toastCard('The save could not be stored in this browser.'); } } });
      };
      r.readAsText(f);
    };
    inp.click();
  }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
  // Each level costs more than the last, and the gaps widen as you climb. Level 50 is the ceiling: 49 skill points for 60 slots, so nobody maxes everything.
  const MAX_LEVEL = 50;
  // XP curve (17 Nov): the original curve up to level 30, then times 1 + 10 × ((level - 30) / 20)^1.5. At roughly 1,800 XP a career round:
  // level 14 after the County season, 26 on reaching the National Tour, 32 on the World Tour, 40 after about 110 rounds, 46 after about 280. Level 50 needs about 750,000 XP.
  // XP curve (19 Nov, third pass: he reached the World Tour at level 35 and then crawled). The original curve at 84% up to level 40, so a
  // typical player arrives on the World Tour at about level 40; beyond 40 each level costs more, up to about 3.4 times at 49, so the last ten
  // levels still take two or three World Tour seasons. The 17 Nov curve is kept as xpNeed17 to move existing saves across (load()).
  function xpNeed(l) { return Math.round((1000 + 50 * (l - 1)) * Math.pow(1.02, l - 1) * 0.84 * (1 + 4 * Math.pow(Math.max(0, (l - 40) / 10), 1.5)) / 10) * 10; }
  function xpNeed17(l) { return Math.round((1000 + 50 * (l - 1)) * Math.pow(1.02, l - 1) * (1 + 10 * Math.pow(Math.max(0, (l - 30) / 20), 1.5)) / 10) * 10; }
  function addXp(n) { if (save.level >= MAX_LEVEL) { save.xp = 0; return 0; } if (save.ngp) n = Math.round(n * 0.8); save.xp += n; let ups = 0; while (save.level < MAX_LEVEL && save.xp >= xpNeed(save.level)) { save.xp -= xpNeed(save.level); save.level++; save.points++; ups++; } return ups; }
  function rank() { let r = RANKS[0][1]; RANKS.forEach(function (x) { if (save.level >= x[0]) r = x[1]; }); return r; }
  function powerFactor() { return 1 + 0.025 * play.skills.power; }

  // ---------- Equipment ----------
  // Real 2026 models. The numbers are this game's reading of how each one tests in reviews:
  // carry = distance, disp = forgiveness (lower is straighter), spin, work = how much shaped or dialled spin takes,
  // wind = how much the wind moves the ball, zone = putter sweet spot, tempo = putting stroke speed, sand = bunker help.
  const GEAR = {
    driver: { label: 'Driver', items: [
      { id: 'd0', name: 'Hand-me-down driver', price: 0, carry: 0.93, disp: 1.3, desc: 'Ten years old and it shows. 7% short and 30% wilder than a modern driver.' },
      { id: 'dRam', name: 'Lamb FX', price: 1300, carry: 0.96, disp: 1.15, desc: 'About the cheapest new driver there is. 4% short, 15% wild.' },
      { id: 'dWil', name: "Willson't Dynaflop", price: 2900, carry: 0.97, disp: 0.95, desc: 'Budget pick built to fight a slice. 3% short, 5% straighter.' },
      { id: 'dAero', name: 'Cobbler Aeroplane', price: 4400, carry: 1.01, disp: 1.08, desc: 'Older speed-first model, now a bargain. +1% distance, 8% wild.' },
      { id: 'dCob', name: 'Cobbler OPTMSTC X', price: 8800, carry: 1.0, disp: 0.82, desc: 'Built for accuracy. Standard distance, 18% straighter.' },
      { id: 'dPing', name: 'Pong G-Whizz Max', price: 15200, carry: 0.99, disp: 0.62, desc: 'The most forgiving driver around: 38% straighter, but gives up 1% distance.' },
      { id: 'dQi', name: 'TailorMaid Qi-Gong', price: 20900, carry: 1.05, disp: 0.8, desc: 'The consistent all-rounder. +5% distance, 20% straighter.' },
      { id: 'dQiLS', name: 'TailorMaid Qi-Gong LS', price: 25450, carry: 1.11, disp: 1.25, desc: 'Low-spin distance machine. +11% distance, 25% less forgiving.' },
      { id: 'dTD', name: 'Calamity Quantum Leap Triple Diamante', price: 28650, carry: 1.09, disp: 1.12, wind: 0.82, work: 1.3, desc: 'Penetrating flight for good strikers. +9% distance, holds its line in wind, easy to shape, 12% less forgiving.' },
      { id: 'xDr', name: 'TailorMaid Qi-Gong Tour Prototype', price: 0, elite: true, carry: 1.12, disp: 0.82, wind: 0.9, desc: 'Tour issue, not for sale. +12% distance, 18% straighter and steady in the wind.' }] },
    woods: { label: 'Fairway woods', items: [
      { id: 'w0', name: 'Hand-me-down woods', price: 0, carry: 0.94, disp: 1.25, desc: 'A tired 3 and 5 wood. 6% short, 25% wild.' },
      { id: 'wWil', name: "Willson't Dynaflop fairways", price: 2200, carry: 0.97, disp: 1.0, desc: 'Budget woods. 3% short, standard accuracy.' },
      { id: 'wPing', name: 'Pong G-Whizz Max fairways', price: 8800, carry: 0.98, disp: 0.7, desc: 'Easy to launch and hard to miss with: 30% straighter, 2% short.' },
      { id: 'wQi', name: 'TailorMaid Qi-Gong fairways', price: 12500, carry: 1.04, disp: 0.88, desc: '+4% distance, 12% straighter.' },
      { id: 'wTD', name: 'Calamity Quantum Leap Triple Diamante fairways', price: 15200, carry: 1.08, disp: 1.15, work: 1.3, desc: '+8% distance and easy to shape, 15% less forgiving.' },
      { id: 'xWd', name: 'Calamity Quantum Leap Tour Prototype fairways', price: 0, elite: true, carry: 1.1, disp: 0.8, work: 1.2, desc: 'Tour issue, not for sale. +10% distance and 20% straighter.' }] },
    irons: { label: 'Irons', items: [
      { id: 'i0', name: 'Hand-me-down irons', price: 0, carry: 0.95, disp: 1.3, spin: 0.88, desc: 'Worn grooves and small heads. 5% short, 30% wild, 12% less spin.' },
      { id: 'iDyn', name: "Willson't Dynaflop Max+", price: 4400, disp: 0.85, spin: 0.85, work: 0.6, desc: 'Budget super game-improvement. 15% straighter, but low spin and hard to shape.' },
      { id: 'iTak', name: 'Takeaway 101', price: 5450, carry: 0.98, spin: 0.95, desc: 'Direct-to-consumer value set. Honest all-round numbers, 2% short.' },
      { id: 'iDS', name: 'Cobbler DS-Adequate', price: 10000, carry: 1.02, disp: 0.82, spin: 0.9, work: 0.7, desc: 'Mid-priced game-improvement. +2% distance, 18% straighter, a little less spin.' },
      { id: 'iG740', name: 'Pong G-Whizz 740', price: 19400, carry: 1.04, disp: 0.6, spin: 0.82, work: 0.5, desc: 'Extreme forgiveness and length: 40% straighter, +4% distance, but 18% less spin and very hard to shape.' },
      { id: 'iQiHL', name: 'TailorMaid Qi-Gong Max HL', price: 20900, carry: 1.05, disp: 0.72, spin: 0.9, work: 0.7, desc: 'High-launching game-improvement. +5% distance, 28% straighter, 10% less spin.' },
      { id: 'iP790', name: 'TailorMaid P45', price: 28650, carry: 1.07, disp: 0.92, desc: 'Players distance iron. +7% distance, 8% straighter.' },
      { id: 'iS3', name: 'Missedyou Pro S-Bend', price: 35250, spin: 1.15, work: 1.4, disp: 1.05, desc: 'Players cavity back. +15% spin, shaping takes 40% more, 5% less forgiving.' },
      { id: 'iP7MB', name: 'TailorMaid P60 MB', price: 38700, carry: 0.97, spin: 1.25, work: 1.7, disp: 1.3, desc: 'A true blade. +25% spin and total control of shape, but 3% short and 30% less forgiving.' },
      { id: 'xIr', name: 'Missedyou Pro Tour Issue', price: 0, elite: true, carry: 1.06, disp: 0.78, spin: 1.2, work: 1.5, desc: 'Tour issue, not for sale. +6% distance, 22% straighter, 20% more spin, easy to shape.' }] },
    wedges: { label: 'Wedges', items: [
      { id: 'g0', name: 'Hand-me-down wedges', price: 0, spin: 0.8, disp: 1.2, desc: 'Grooves worn smooth. 20% less spin, 20% wild.' },
      { id: 'gRam', name: 'Lamb Tour Grind', price: 600, spin: 0.92, disp: 1.1, desc: 'Bargain wedges. 8% less spin, 10% wild.' },
      { id: 'gKirk', name: 'Bulkland Autograph', price: 1550, spin: 1.05, desc: 'The budget benchmark. +5% spin.' },
      { id: 'gCBZ', name: 'Cleaveland CBeebies', price: 3450, spin: 1.02, disp: 0.75, sand: 0.06, desc: 'Forgiving cavity back. 25% straighter and much easier from sand.' },
      { id: 'gSM11', name: 'Titlefight Hokey Cokey SM11', price: 7600, spin: 1.22, sand: 0.04, work: 1.3, desc: 'The benchmark all-rounder. +22% spin, versatile from any lie.' },
      { id: 'gOpus', name: 'Calamity Magnum Opus', price: 8800, spin: 1.35, disp: 1.12, desc: 'Built for maximum spin. +35% spin, 12% less forgiving.' },
      { id: 'xWg', name: 'Titlefight Hokey Cokey Tour Grind', price: 0, elite: true, spin: 1.42, disp: 0.88, sand: 0.08, work: 1.3, desc: 'Tour issue, not for sale. 42% more spin and the best bunker play there is.' }] },
    putter: { label: 'Putter', items: [
      { id: 'p0', name: 'Hand-me-down putter', price: 0, zone: 0.9, desc: 'A battered blade with a 10% smaller sweet spot.' },
      { id: 'pTA', name: 'Tommy Armoire Impact No. 2', price: 1300, tempo: 0.97, desc: 'Value blade. Standard sweet spot, slightly steadier stroke.' },
      { id: 'pWil', name: "Willson't Infinite Buckinghamshire", price: 3450, zone: 1.12, desc: 'Value mallet. 12% bigger sweet spot.' },
      { id: 'pSpider', name: 'TailorMaid Daddy-Long-Legs Tour X', price: 11250, zone: 1.3, desc: 'High-stability mallet. 30% bigger sweet spot.' },
      { id: 'pNewport', name: 'Spotty Cameroon Newpork 2', price: 13850, zone: 1.1, tempo: 0.9, desc: 'Classic milled blade for feel: 10% bigger sweet spot and a slower, more controllable stroke.' },
      { id: 'xPt', name: 'Spotty Cameroon Circle T', price: 0, elite: true, zone: 1.4, tempo: 0.92, desc: 'Tour issue, not for sale. The biggest sweet spot of any putter and a calm stroke.' }] },
    ball: { label: 'Golf ball', items: [
      { id: 'b0', name: 'Range ball', price: 0, carry: 0.94, spin: 0.7, wind: 1.1, desc: 'Free, and feels like it. 6% short, 30% less spin, blown about more.' },
      { id: 'bPin', name: 'Pinocchio Distance', price: 200, spin: 0.65, desc: 'Cheapest real ball. Claims more distance than it delivers: standard distance, 35% less spin.' },
      { id: 'bWar', name: 'Calamity Warbler', price: 300, carry: 1.02, spin: 0.7, desc: 'Budget distance ball. +2% distance, 30% less spin.' },
      { id: 'bAD', name: 'Slicexon AD-Lib 333', price: 400, carry: 0.99, spin: 0.9, desc: 'The best cheap all-rounder. 1% short, 10% less spin.' },
      { id: 'bTru', name: 'Titlefight TruPeel', price: 450, carry: 0.96, spin: 0.98, desc: 'Soft, with real greenside spin for the money. 4% short.' },
      { id: 'bSoft', name: 'Calamity Superdaft', price: 500, carry: 0.98, spin: 0.85, disp: 0.92, desc: 'Soft and straight. 8% straighter, 15% less spin, 2% short.' },
      { id: 'bDist', name: 'TailorMaid Distance-ish', price: 600, carry: 1.03, spin: 0.72, desc: 'Long and low-spinning. +3% distance, 28% less spin.' },
      { id: 'bVel', name: 'Titlefight Ferocity', price: 850, carry: 1.05, spin: 0.65, desc: 'Maximum distance. +5% distance, 35% less spin.' },
      { id: 'bE12', name: 'Fridgestone e12 Speed', price: 1750, carry: 1.04, spin: 0.95, disp: 0.95, desc: 'The value pick of the year. +4% distance, 5% straighter, near-standard spin.' },
      { id: 'bQST', name: 'Slicexon Queue-Star Tour', price: 2900, spin: 1.12, desc: 'Tour-style urethane at a lower price. +12% spin.' },
      { id: 'bAVX', name: 'Titlefight AVeryX', price: 4400, carry: 1.02, spin: 0.92, wind: 0.78, desc: 'Low flight, low spin. Wind moves it 22% less.' },
      { id: 'bProV1', name: 'Titlefight Pro Vee-Won', price: 7600, carry: 1.03, spin: 1.18, wind: 0.9, desc: 'The benchmark: flatter flight, +3% distance, +18% spin.' },
      { id: 'bProV1x', name: 'Titlefight Pro Vee-Won-X', price: 7600, carry: 1.03, spin: 1.26, wind: 1.06, desc: 'Higher flight and more spin than the Pro Vee-Won, a touch more affected by wind.' },
      { id: 'bChrome', name: 'Calamity Chrome Dome', price: 7600, carry: 1.05, spin: 1.14, desc: 'Tour ball tuned for length. +5% distance, +14% spin.' },
      { id: 'bChromeX', name: 'Calamity Chrome Dome X', price: 8300, carry: 1.02, spin: 1.35, desc: 'The highest-spinning tour ball. +35% spin, +2% distance.' },
      { id: 'xBl', name: 'Titlefight Pro Vee-Won Tour Prototype', price: 0, elite: true, carry: 1.05, spin: 1.3, wind: 0.82, desc: 'Tour issue, not for sale. +5% distance, 30% more spin, cuts through the wind.' }] }
  };
  // Apparel. Mostly about the look, with small effects kept apart from the clubs: cap = sweet spot (zone), shirt = pressure (calm),
  // trousers = rain (wet), shoes = sloping stances (stance), glove = full-swing tempo. The best item in each slot (elite) comes only from a clothing sponsor.
  const APPAREL = {
    cap: { label: 'Cap', items: [
      { id: 'cp0', name: 'Freebie cap', price: 0, col: 0xf4f1e8, desc: 'From a charity day. No effect.' },
      { id: 'cp1', name: 'Pong Visor', price: 300, col: 0x2a6fd6, desc: 'Keeps the sun off. No effect.' },
      { id: 'cp2', name: 'Calamity Tour Cap', price: 1200, col: 0x1b1b1b, zone: 1.005, desc: 'A sharper look at the ball. Sweet spot +0.5%.' },
      { id: 'cp3', name: 'Peaky Caps Classic', price: 2600, col: 0x7a1e2c, zone: 1.01, desc: 'The flat brim the pros like. Sweet spot +1%.' },
      { id: 'cp4', name: 'Titlefight Pro Cap', price: 4800, col: 0xffffff, zone: 1.015, desc: 'Lightweight and glare-free. Sweet spot +1.5%.' },
      { id: 'cpX', name: 'Peaky Caps Tour Edition', price: 0, elite: true, col: 0xe3c16a, zone: 1.03, desc: 'Tour issue, not for sale. Sweet spot +3%.' }] },
    shirt: { label: 'Shirt', items: [
      { id: 'sh0', name: 'Old polo', price: 0, col: 0x1f3d6b, desc: 'Seen better days. No effect.' },
      { id: 'sh1', name: 'Bargain Bin Polo', price: 200, col: 0x5d7a2e, desc: 'Three for a tenner. No effect.' },
      { id: 'sh2', name: 'Swingtime Performance Polo', price: 1500, col: 0xc0392b, calm: 0.98, desc: 'Cool and comfortable. Pressure 2% lower.' },
      { id: 'sh3', name: 'TailorMaid Climate Polo', price: 3500, col: 0xf4f1e8, calm: 0.97, desc: 'Stays dry when the nerves kick in. Pressure 3% lower.' },
      { id: 'sh4', name: 'Calamity Tour Polo', price: 6000, col: 0x15233f, calm: 0.96, desc: 'What the leaders wear on Sunday. Pressure 4% lower.' },
      { id: 'shX', name: 'TailorMaid Apparel Tour Polo', price: 0, elite: true, col: 0xb00020, calm: 0.92, desc: 'Tour issue, not for sale. Pressure 8% lower.' }] },
    trousers: { label: 'Trousers', items: [
      { id: 'tr0', name: 'Old trousers', price: 0, col: 0x3a3f4a, desc: 'They will do. No effect.' },
      { id: 'tr1', name: 'Swingtime Chinos', price: 300, col: 0xc8b58a, desc: 'Smart enough for the clubhouse. No effect.' },
      { id: 'tr2', name: 'Pong Stretch Trousers', price: 1400, col: 0x2b2f38, desc: 'Room to turn. No effect, but very comfortable.' },
      { id: 'tr3', name: 'TailorMaid Rain-Ready Trousers', price: 3200, col: 0x4a5560, wet: 0.98, desc: 'Shrugs off the rain. Swings 2% steadier in the wet.' },
      { id: 'tr4', name: 'Swingtime Tour Trousers', price: 5200, col: 0xe8e4d8, wet: 0.97, desc: 'Waterproof and tailored. Swings 3% steadier in the wet.' },
      { id: 'trX', name: 'Swingtime Tour Edition', price: 0, elite: true, col: 0x101820, wet: 0.94, desc: 'Tour issue, not for sale. Swings 6% steadier in the wet.' }] },
    shoes: { label: 'Shoes', items: [
      { id: 'so0', name: 'Old trainers', price: 0, col: 0xdcdcdc, stance: 1.08, desc: 'No spikes at all: sloping lies hurt 8% more.' },
      { id: 'so1', name: 'Bargain Spikes', price: 400, col: 0xf4f1e8, desc: 'Proper golf shoes, just about. No effect.' },
      { id: 'so2', name: 'FootLoose Classics', price: 1800, col: 0x5a3a22, stance: 0.96, desc: 'Good grip. Sloping lies 4% easier.' },
      { id: 'so3', name: 'Calamity Grip Spikes', price: 4200, col: 0x202020, stance: 0.93, desc: 'Locked in. Sloping lies 7% easier.' },
      { id: 'so4', name: 'FootLoose Pro SL', price: 6500, col: 0xffffff, stance: 0.9, desc: 'The tour favourite. Sloping lies 10% easier.' },
      { id: 'soX', name: 'FootLoose Tour Edition', price: 0, elite: true, col: 0xe3c16a, stance: 0.82, desc: 'Tour issue, not for sale. Sloping lies 18% easier.' }] },
    glove: { label: 'Glove', items: [
      { id: 'gl0', name: 'No glove', price: 0, col: 0xd9a983, desc: 'Bare hands. No effect.' },
      { id: 'gl1', name: 'Bulkland Glove', price: 150, col: 0xf4f1e8, tempo: 0.995, desc: 'A bit of grip. Full-swing meter 0.5% slower.' },
      { id: 'gl2', name: 'Titlefight Player Glove', price: 900, col: 0xffffff, tempo: 0.99, desc: 'Soft leather. Full-swing meter 1% slower.' },
      { id: 'gl3', name: 'TailorMaid Tour Glove', price: 2200, col: 0xf4f1e8, tempo: 0.985, desc: 'Never slips. Full-swing meter 1.5% slower.' },
      { id: 'gl4', name: 'Grip Tight Pro', price: 3500, col: 0x1b1b1b, tempo: 0.98, desc: 'Cabretta leather. Full-swing meter 2% slower.' },
      { id: 'glX', name: 'Grip Tight Tour Edition', price: 0, elite: true, col: 0xe3c16a, tempo: 0.96, desc: 'Tour issue, not for sale. Full-swing meter 4% slower.' }] }
  };
  function wearItem(slot) { const w = save.wear || {}, id = w.eq && w.eq[slot]; return APPAREL[slot].items.find(function (x) { return x.id === id; }) || APPAREL[slot].items[0]; }
  // An apparel effect for the shot being played: only for you (computer players dress for comfort).
  function wearMod(key) { if (typeof mp !== 'undefined' && mp && mp.cur >= 0 && golfer(mp.players[mp.cur]).ai) return 1; let m = 1; Object.keys(APPAREL).forEach(function (k) { const v = wearItem(k)[key]; if (v) m *= v; }); return m; }
  function catalogue(s) { return s.wear ? APPAREL : GEAR; }

  const OLD_PRICES = { d1: 1200, d2: 3500, w1: 900, w2: 2600, i1: 1500, i2: 4000, g1: 1000, g2: 2800, p1: 1000, p2: 3000, b1: 600, b2: 600, b3: 1500, b4: 4000 };
  const NONE = {};
  function gearItem(cat) { const id = save.gear.eq[cat]; return GEAR[cat].items.find(function (x) { return x.id === id; }) || NONE; }
  function clubCat(c) { return c.putter ? 'putter' : c.id === 'DR' ? 'driver' : c.wood ? 'woods' : c.wedge ? 'wedges' : 'irons'; }
  // Combined effect of the equipped club and ball on a shot with club c.
  function mods(c) {
    const it = gearItem(clubCat(c)), b = gearItem('ball'), pt = !!c.putter;
    return { carry: (it.carry || 1) * (pt ? 1 : b.carry || 1), disp: (it.disp || 1) * (pt ? 1 : b.disp || 1), spin: (it.spin || 1) * (b.spin || 1),
      zone: it.zone || 1, tempo: it.tempo || 1, sand: it.sand || 0, wind: (b.wind || 1) * (it.wind || 1), work: it.work || 1 };
  }
  function addCoins(n) { if (save.ngp && n > 0) n = Math.round(n * 0.8); save.coins = (save.coins || 0) + n; if (n > 0) sample('coins', 0.55); }

  // ---------- State ----------
  let W = 0, H = 0, DPR = 1, ax = 0, ay = 0;
  let state = 'menu';            // menu | aim | swing | moving | pause | done
  let overlayOpen = true, epoch = 0;
  let hole = null, holeIdx = 0, ball = null, lie = 'tee', strokes = 0, hs = null;
  let club = 0, putting = false, aim = 0, baseRot = 0, maxPutt = 5;
  let wind = { mph: 0, dir: 0, p1: 0, p2: 0, p3: 0 };
  let pureFx = 0, meter = null, shot = null, trail = [], puttPath = null, simAcc = 0;
  const camPos = { x: 0, y: -14, z: 6 }, camLook = { x: 0, y: 60, z: 0 }, camPosT = { x: 0, y: -14, z: 6 }, camLookT = { x: 0, y: 60, z: 0 };
  const spinSet = { x: 0, y: 0 }, mouse = { x: -1, y: -1 }; let spinDrag = false;
  // Shot types: each sets how far, how high and how much spin relative to a full swing with the same club.
  const TYPES = {
    full:  { name: 'Full shot', c: 1, l: 1, la: 0, s: 1 },
    punch: { name: 'Punch', c: 0.75, l: 0.55, la: 0, s: 0.7 },
    pitch: { name: 'Pitch', c: 0.6, l: 1, la: 0, s: 0.9 },
    chip:  { name: 'Chip', c: 0.28, l: 0.55, la: 0, s: 0.2 },
    flop:  { name: 'Flop', c: 0.5, l: 1, la: 22, s: 1.1 }
  };
  const TYPE_ORDER = ['full', 'punch', 'pitch', 'chip', 'flop'];
  let shotType = 'full', stanceText = '';
  function typeOK(c, t) {
    if (c.putter) return t === 'full';
    if (t === 'pitch' || t === 'chip') return !c.wood;
    if (t === 'flop') return c.id === 'SW' || c.id === 'LW';
    return true;
  }
  function cycleType() {
    if (state !== 'aim' || overlayOpen || putting || aiTurn()) return;
    let k = TYPE_ORDER.indexOf(shotType);
    do { k = (k + 1) % TYPE_ORDER.length; } while (!typeOK(CLUBS[club], TYPE_ORDER[k]));
    shotType = TYPE_ORDER[k]; sfx.tick(); updateHUD();
  }
  // How the ground tilts where you stand: a = uphill (+) or downhill along the shot, c = ball above (+) or below your feet.
  function stance() {
    if (!hole || putting || lie === 'tee') return { a: 0, c: 0 };
    const d = 1.2, dx = Math.sin(aim), dy = Math.cos(aim);
    const k = wearMod('stance');                  // shoes: how much a sloping lie gets to you
    return { a: k * clamp((ground(ball.x + dx * d, ball.y + dy * d) - ground(ball.x - dx * d, ball.y - dy * d)) / (2 * d), -0.15, 0.15),
      c: k * clamp((ground(ball.x + dy * d, ball.y - dx * d) - ground(ball.x - dy * d, ball.y + dx * d)) / (2 * d), -0.15, 0.15) };
  }
  function stanceLabel() {
    const st = stance(), parts = [];
    if (Math.abs(st.c) > 0.02) parts.push(st.c > 0 ? 'Ball above feet' : 'Ball below feet');
    if (Math.abs(st.a) > 0.02) parts.push(st.a > 0 ? 'uphill' : 'downhill');
    const t = parts.join(', ') || 'Level'; return t.charAt(0).toUpperCase() + t.slice(1);
  }
  let aimDist = 0;
  let camYaw = 0, flightDir = { x: 0, y: 1 }, miniRect = null, menuT = 0;
  const keys = {};
  const pad = { on: false, prev: [], rep: 0, dir: '', foc: null, key: null, turn: 0, sw: { armed: true, top: 1, topX: 0, t: 0, idle: 0, path: [] } };

  // ---------- Sound ----------
  let actx = null;
  function tone(freq, dur, type, vol, slide) {
    if (!save.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur);
    } catch (e) { /* audio unavailable */ }
  }
  // Recorded sound effects (19 Nov): Kenney's CC0 impact, coin and jingle sounds and three CC0 fanfares, copied from the Board_Game
  // project into audio/sfx/ (sources in audio/sfx/CREDITS.txt). Played through plain Audio elements like the commentary, so they work over
  // file://; each kind has a few takes picked at random so repeated hits don't sound identical.
  const SFX = {
    wood: ['impactWood_medium_000', 'impactWood_medium_001', 'impactWood_medium_002'], woodHeavy: ['impactWood_heavy_000', 'impactWood_heavy_001', 'impactWood_heavy_002'],
    stone: ['impactMining_000', 'impactMining_001', 'impactMining_002'], plate: ['impactPlate_medium_000', 'impactPlate_medium_001', 'impactPlate_medium_002'],
    plateHeavy: ['impactPlate_heavy_000', 'impactPlate_heavy_001', 'impactPlate_heavy_002'], metal: ['impactMetal_medium_000', 'impactMetal_medium_001', 'impactMetal_medium_002'],
    metalHeavy: ['impactMetal_heavy_000', 'impactMetal_heavy_001', 'impactMetal_heavy_002'], punch: ['impactPunch_medium_000', 'impactPunch_medium_001', 'impactPunch_medium_002'],
    soft: ['impactSoft_medium_000', 'impactSoft_medium_001', 'impactSoft_medium_002'], coins: ['handleCoins', 'chips-stack-1', 'chips-stack-3'],
    found: ['jingles_NES03'], buy: ['jingles_HIT16'],
    fanfare: ['music-victory-brass-fanfare'], fanfareBig: ['music-victory-orchestra-choir'], fanfareSmall: ['music-victory-rpg-fanfare']
  };
  let fanfareNow = null;
  const SFX_RATE = { found: 0.7, buy: 0.75, fanfare: 0.85, fanfareBig: 0.85, fanfareSmall: 0.85 };      // 19 Nov: the jingles and fanfares sounded too fast
  function sample(kind, vol) {
    if (!save.sound) return null; const l = SFX[kind]; if (!l) return null;
    try {
      const a = new Audio('audio/sfx/' + l[Math.floor(Math.random() * l.length)] + '.ogg'); a.volume = Math.max(0, Math.min(1, vol || 0.6));
      const rate = SFX_RATE[kind]; if (rate) { a.preservesPitch = true; a.playbackRate = rate; }      // slower, same pitch
      a.play().catch(function () {}); return a;
    } catch (e) { return null; }
  }
  const sfx = {
    hit: function (p) { tone(900 + 500 * p, 0.07, 'square', 0.12, 200); tone(180, 0.12, 'triangle', 0.2, 60); },
    putt: function () { tone(520, 0.05, 'triangle', 0.15, 300); },
    land: function () { tone(110, 0.08, 'sine', 0.12, 50); },
    tree: function () { tone(240, 0.1, 'square', 0.1, 90); },
    trunk: function () { if (!sample('wood', 0.75)) { tone(330, 0.05, 'square', 0.12, 120); tone(140, 0.12, 'triangle', 0.22, 70); } },
    rustle: function (v) {                       // filtered noise: leaves and twigs
      if (!save.sound) return;
      try {
        actx = actx || new (window.AudioContext || window.webkitAudioContext)();
        const t = actx.currentTime, len = 0.45, buf = actx.createBuffer(1, Math.floor(actx.sampleRate * len), actx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) { const k = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 1.6) * (0.6 + 0.4 * Math.random() * (Math.random() < 0.08 ? 3 : 1)); }
        const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
        src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 2600 + Math.random() * 1400; f.Q.value = 0.7; g.gain.value = 0.22 * (v || 1);
        src.connect(f); f.connect(g); g.connect(actx.destination); src.start(t);
      } catch (e) { /* audio unavailable */ }
    },
    splash: function () { tone(700, 0.35, 'sawtooth', 0.06, 80); },
    cup: function () { tone(660, 0.1, 'sine', 0.2); setTimeout(function () { tone(880, 0.12, 'sine', 0.2); }, 110); setTimeout(function () { tone(1320, 0.25, 'sine', 0.2); }, 230); },
    tick: function () { tone(1000, 0.03, 'square', 0.05); },
    level: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.18, 'triangle', 0.15); }, i * 90); }); }
  };

  // ---------- Helpers ----------
  // The wind as it is this instant: it gusts and lulls around the hole's average and swings a few degrees.
  // On the Moon there is no air, so no wind. In its place (20 Nov): gravity anomalies, the Moon's real "mascons", buried dense rock
  // that pulls a ball in flight steadily to one side. Steady (no gusts), a pull of PULL yd/s² per unit of the old wind strength, which gives
  // the same drift on a full shot as the wind it replaces. Shown as a percentage of the Moon's gravity.
  const PULL = 0.037;
  function moonPull() { return { x: Math.sin(wind.dir) * wind.mph * PULL, y: Math.cos(wind.dir) * wind.mph * PULL }; }
  function driftPct() { return Math.round(wind.mph * PULL / (P.G / 2.2) * 100); }
  function windNow() {
    if (onMoon()) return { mph: wind.mph, dir: wind.dir, x: 0, y: 0 };
    const t = performance.now() / 1000, a = hole && hole.style.windAdd > 5 ? 0.4 : 0.3;
    const mph = Math.max(0, wind.mph * (1 + a * (0.6 * Math.sin(t * 0.45 + wind.p1) + 0.4 * Math.sin(t * 1.25 + wind.p2))));
    const dir = wind.dir + 0.2 * Math.sin(t * 0.3 + wind.p3);
    return { mph: mph, dir: dir, x: Math.sin(dir) * mph * MPH * WIND_SCALE, y: Math.cos(dir) * mph * MPH * WIND_SCALE };
  }
  let windShown = -1;
  function windHUD() { const w = onMoon() ? 1000 + driftPct() : Math.round(windNow().mph); if (w !== windShown) { windShown = w; $('hWind').textContent = onMoon() ? (w - 1000 < 1 ? 'No gravity drift' : 'Gravity drift ' + (w - 1000) + '%') : w < 1 ? 'Calm' : w + ' mph wind'; } }
  // Slope: how many yards a yard of height is worth for a club (steeper descent = less effect), and what the shot plays like.
  function slopeK(c) { return c.putter ? 0 : 1 / Math.tan((30 + c.launch * 0.75) * DEG); }
  function playsLike() {
    const d = distPin(); if (putting) return d;
    return Math.max(1, d + (ground(hole.pin.x, hole.pin.y) - ground(ball.x, ball.y)) * slopeK(CLUBS[club]));
  }
  // Where a shot of a given flat carry really comes down along the aim line: short of it uphill, beyond it downhill.
  function landLen(len) {
    const k = slopeK(CLUBS[club]), z0 = ground(ball.x, ball.y), sx = Math.sin(aim), sy = Math.cos(aim); let L = len;
    for (let i = 0; i < 4; i++) L = clamp(len - (ground(ball.x + sx * L, ball.y + sy * L) - z0) * k, len * 0.6, len * 1.4);
    return L;
  }
  let playsText = '';
  function playsHUD() {
    let t = '-';
    if (!putting && hole) {
      const dz = ground(hole.pin.x, hole.pin.y) - ground(ball.x, ball.y), p = playsLike();
      t = Math.round(p) + ' yd' + (Math.abs(dz) >= 0.5 ? ' (' + Math.abs(dz).toFixed(Math.abs(dz) < 10 ? 1 : 0) + ' yd ' + (dz > 0 ? 'up' : 'down') + ')' : '');
    }
    if (t !== playsText) { playsText = t; $('hPlays').textContent = t; }
  }
  function distPin() { return Math.hypot(hole.pin.x - ball.x, hole.pin.y - ball.y); }
  function lieNominal(l, c, noQ) {
    const r = play.skills.recovery;
    const q = !noQ && lieQ && l === lie ? lieQ.carry : 0;         // how the ball is sitting
    if (l === 'rough') return 0.81 + 0.012 * r + cond.r.carry + q;
    if (l === 'straw') return 0.9 + 0.008 * r + q;
    if (l === 'semi') return 0.94 + 0.005 * r + q;
    if (l === 'bunker') return (c.wedge ? 0.78 + 0.012 * r + mods(c).sand : 0.6 + 0.019 * r) + q;
    return 1 + q;
  }
  function fullCarryOf(c, flat) { return c.putter ? 0 : moonK() * c.carry * powerFactor() * mods(c).carry * (flat ? 1 : airNow().k * lieNominal(lie, c)) * TYPES[typeOK(c, shotType) ? shotType : 'full'].c; }
  // What the player is shown: the club's full carry, before the lie. Rough and sand are yours to allow for, from the lie effect range.
  // Computer players still see the real figure.
  function shownCarryOf(c) { return fullCarryOf(c, !aiTurn()); }
  // The lie effect as a range of carry: how the ball can sit in this kind of lie, plus the shot-to-shot scatter.
  // Where the real figure falls inside it depends on how this ball is sitting (sitting up near the top, sitting down near the bottom).
  const LIE_Q_SPAN = { rough: [-0.15, 0.06], semi: [0, 0.05], bunker: [-0.14, 0], fairway: [-0.04, 0], straw: [0, 0] };
  function lieSpan(c) {          // [best, worst] carry factor for this lie, or null where the lie costs nothing
    if (putting || !c || c.putter || lie === 'tee' || lie === 'green' || lie === 'fringe') return null;
    if (lie === 'fairway' && !(lieQ && lieQ.carry)) return null;
    const sp = LIE_Q_SPAN[lie]; if (!sp) return null;
    const b = lieNominal(lie, c, true), bad = lie === 'rough' || lie === 'bunker' || lie === 'semi', m = bad ? 0.04 * (1 - 0.06 * play.skills.recovery) : 0.01;
    return [Math.min(1.02, b + sp[1] + m), b + sp[0] - m];
  }
  function lieRange(c) {
    const ls = lieSpan(c); if (!ls) return null;
    const lo = ls[1], hi = ls[0];
    const pc = function (f) { const v = Math.round((f - 1) * 100); return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v) + '%'; };
    return pc(hi) === pc(lo) ? pc(lo) : pc(hi) + ' to ' + pc(lo);
  }
  // A sloping stance in words, with roughly what it does to the carry.
  let stanceFxKey = '', stanceFxText = '', stanceFxT = 0;
  function stanceFx(c) {
    if (putting || !c || c.putter || lie === 'tee') return '';
    const st = stance(); if (Math.abs(st.a) <= 0.02 && Math.abs(st.c) <= 0.02) return '';
    const key = c.id + ':' + st.a.toFixed(2) + ':' + st.c.toFixed(2) + ':' + shotType;
    if (key === stanceFxKey) return stanceFxText;
    const parts = [];
    if (Math.abs(st.a) > 0.02) {
      const ty = TYPES[typeOK(c, shotType) ? shotType : 'full'], la0 = Math.min(62, c.launch * ty.l + ty.la), spin = c.spin * ty.s, carry = Math.max(5, fullCarryOf(c, true));
      const v = P.solveSpeed(carry, la0, spin), k = P.carryFor(v, clamp(la0 + st.a * 55, 3, 64), spin).carry / carry - 1, pct = Math.round(Math.abs(k) * 100);
      parts.push((st.a > 0 ? 'higher' : 'lower') + (pct >= 2 ? ', about ' + pct + '% ' + (k < 0 ? 'shorter' : 'longer') : ''));
    }
    if (Math.abs(st.c) > 0.02) parts.push(st.c > 0 ? 'pulls and draws left' : 'pushes and fades right');
    const t = parts.join('; '); stanceFxKey = key; stanceFxText = t.charAt(0).toUpperCase() + t.slice(1); return stanceFxText;
  }
  let firmCache = {};
  // Ground behaviour for a lie today: course style, weather and the day's set-up all feed in. Cleared at the start of each hole.
  function puttSurf(l) { const s = surf(l); return s.pv || (s.pv = { e: s.e, f: s.f, roll: s.roll, spin: s.spin }); }
  function surf(l) {
    if (firmCache[l]) return firmCache[l];
    const s = P.SURF[l], fw = l === 'fairway' || l === 'semi' || l === 'fringe' || l === 'tee', sf = fw ? hole.style.firm : 1, w = wxNow.roll;
    let roll = s.roll * sf * w, f = s.f * (sf < 1 ? 1.12 : 1), e = s.e * (sf < 1 ? 1.1 : 1) * (w > 1.2 ? 0.8 : 1);
    // through the round the greens quicken and the ground firms a little as it dries; in rain both soften a little instead
    const pr = onMoon() ? 0 : roundProg(), wet = wxNow && wxNow.rain;
    if (l === 'green') roll *= cond.g.k * (wet ? 1 + 0.06 * pr : 1 - 0.06 * pr); else if (fw || l === 'rough') { roll *= cond.f.roll * (wet ? 1 - 0.05 * pr : 1 + 0.05 * pr); f *= cond.f.f; }
    return (firmCache[l] = { e: e, f: Math.min(0.78, f), roll: roll, spin: s.spin, vt: s.vt, vs: s.vs });
  }
  // Course set-up and season, drawn once per round.
  const GREENS = [{ n: 'slow', k: 1.3 }, { n: 'medium', k: 1 }, { n: 'fast', k: 0.82 }, { n: 'very fast', k: 0.68 }, { n: 'like glass', k: 0.64 }];
  const FIRM = [{ n: 'soft', roll: 1.2, f: 0.88 }, { n: 'normal', roll: 1, f: 1 }, { n: 'firm', roll: 0.9, f: 1.04 }];
  const ROUGH = [{ n: 'light', carry: 0.04, disp: 0.9, spin: 1.15 }, { n: 'normal', carry: 0, disp: 1, spin: 1 }, { n: 'thick', carry: -0.06, disp: 1.15, spin: 0.8 }, { n: 'brutal', carry: -0.12, disp: 1.3, spin: 0.6 }];
  const SEASONS = [{ id: 'spring', n: 'Spring', g: 0, f: 0, r: 1, carry: 1 }, { id: 'summer', n: 'Summer', g: 1, f: 1, r: 0, carry: 1.01 },
    { id: 'autumn', n: 'Autumn', g: 0, f: 0, r: 0, carry: 1 }, { id: 'winter', n: 'Winter', g: -1, f: -1, r: 0, carry: 0.97 }];
  const MOON_SEASON = { id: 'moon', n: 'Lunar day', g: 0, f: 0, r: 0, carry: 1 };       // no seasons on the Moon
  let cond = { g: GREENS[1], f: FIRM[1], r: ROUGH[1], s: SEASONS[1] };
  // Major week: the hardest test in the game. Faster greens, firmer ground and thicker rough than the venue's usual set-up,
  // tucked pins, more wind and more pressure. The computer field is scored for real major conditions (Career MAJOR_ADJ).
  function majorNow() { const r = save.round, c = save.career; return !!(r && r.career && c && c.event && K.currentEvent(c).major); }
  function drawConditions(r) {
    let season = Math.floor(Math.random() * 4), bump = 0, rb = 0;
    if (r.career && save.career && save.career.event) {      // the career calendar runs spring to winter; set-ups toughen on the last day and at majors
      const c = save.career, ev = K.currentEvent(c);
      season = Math.min(3, Math.floor(c.ev / K.TIERS[c.tier].events.length * 4));
      bump = (ev.major ? 1 : 0) + (ev.r > 1 && c.event.rnd >= ev.r - 1 ? 1 : 0); rb = ev.major ? 1 : 0;
    }
    const S = SEASONS[season], coin = function (p) { return Math.random() < p ? 1 : 0; };
    let g = clamp(1 + S.g + bump + coin(0.35) - coin(0.3), 0, 3), f = clamp(1 + S.f + coin(0.3) - coin(0.3), 0, 2);
    const rg = clamp(1 + S.r + rb + coin(0.25) - coin(0.3), 0, 2);
    let rgx = rg;
    const fx = C.courses[r.course] && C.courses[r.course].fix;
    if (fx) {                                  // a major venue is always set up the same way
      const pk = function (v) { return Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v; };
      if (fx.g !== undefined) g = pk(fx.g); if (fx.f !== undefined) f = pk(fx.f); if (fx.r !== undefined) rgx = pk(fx.r);
      if (WEATHER[r.wx].rain) { f = Math.max(0, f - 1); g = Math.max(0, g - 1); }
    } else if (WEATHER[r.wx].rain) { f = 0; g = 1; }
    if (save.ngp) { g = Math.min(4, g + 1); rgx = Math.min(3, rgx + 1); }        // the next generation gets faster greens and thicker rough
    if (r.career && majorNow()) { g = Math.min(4, g + 1); f = Math.min(2, f + 1); rgx = Math.min(3, rgx + 1); }
    r.cond = [g, f, rgx, season];
  }
  // ---------- The air ----------
  // Thin air at altitude and warm air carry the ball further; cold air takes some off. Not allowed for on the meter: it's shown in the conditions panel.
  const ALTITUDE = { alpine: 3200, desert: 1800 };                 // feet above the sea; every other course is near sea level
  const TEMP_SEASON = { spring: 12, summer: 22, autumn: 13, winter: 4 }, TEMP_STYLE = { desert: 9, links: -2, royal: -2, crag: -2, alpine: -5, heath: -1 };
  // how far through the round we are, 0 on the first hole to 1 on the last
  function roundProg() { const r = save.round; if (!r || !hole) return 0; const s = r.start || 0, n = roundEnd() - s; return clamp((holeIdx - s) / Math.max(1, n - 1), 0, 1); }
  function airNow() {
    if (!hole || onMoon() || !save.round) return { k: 1, t: null, alt: 0 };
    const r = save.round; if (r.tmp === undefined) r.tmp = Math.round(gauss() * 2);
    const sid = hole.sid, w = wxNow || WEATHER[0], p = roundProg();
    let t = sid === 'tropic' ? 27 + (cond.s.id === 'summer' ? 2 : cond.s.id === 'winter' ? -2 : 0) : TEMP_SEASON[cond.s.id] + (TEMP_STYLE[sid] || 0);
    t += (w.rain ? -4 : /^Misty/.test(w.name) ? -3 : /^Overcast/.test(w.name) ? -2 : 0) + r.tmp;
    t += (w.rain ? 1 : /^Misty/.test(w.name) ? 5 : w.low ? -3 : 3) * p;        // the air warms through the day; an evening round cools
    t = Math.round(t); const alt = ALTITUDE[sid] || 0;
    return { k: 1 + alt / 1000 * 0.02 + (t - 15) * 0.002, t: t, alt: alt };
  }
  function airText() {
    const a = airNow(); if (a.t === null) return '';
    const pc = Math.round((a.k - 1) * 100); if (!pc) return '';
    return a.t + '\u00B0C' + (a.alt ? ', ' + a.alt.toLocaleString('en-GB') + ' ft' : '') + ': ' + (pc > 0 ? '+' : '\u2212') + Math.abs(pc) + '% carry';
  }
  function condText() { return cond.s.n + '. Greens ' + cond.g.n + ', fairways ' + cond.f.n + ', rough ' + cond.r.n + '.'; }
  // How the ball is sitting. Most lies are ordinary; now and then you get a break, good or bad.
  let lieQ = null;
  function drawLie(l) {
    const x = Math.random(), thick = cond.r === ROUGH[2];
    // More varied lies (27 Nov): in the rough a ball can also be buried (deep down, only a wedge-like dig gets it out) or fluffy (perched up
    // on the grass, so the club can slide under it: it pops up higher with little spin); on the fairway, now and then a bare, tight lie
    // that punishes any heavy contact. On the Moon the same lies read as dust and rock.
    const moon = onMoon(), firm = cond.f && cond.f.roll < 1;
    if (l === 'rough') {
      if (x < (thick ? 0.06 : 0.1)) return { n: moon ? 'perched on loose regolith' : 'sitting up', carry: 0.06, spin: 1.3, disp: 0.9 };
      if (x < (thick ? 0.12 : 0.18)) return { n: moon ? 'perched up on the dust' : 'fluffy, perched up', carry: 0.02, spin: 0.55, disp: 1.05, la: 3.5 };
      if (x > (thick ? 0.86 : 0.93)) return { n: moon ? 'buried in the dust' : 'buried', carry: -0.15, spin: 0.45, disp: 1.35 };
      if (x > (thick ? 0.6 : 0.75)) return { n: moon ? 'sunk in the dust' : 'sitting down', carry: -0.07, spin: 0.8, disp: 1.15 };
    } else if (l === 'semi') { if (x < 0.12) return { n: moon ? 'skidding off the dust' : 'flyer', carry: 0.05, spin: 0.6, disp: 1 }; }
    else if (l === 'bunker') { if (x < (wxNow.rain ? 0.2 : 0.1)) return { n: moon ? 'buried in the crater' : 'plugged', carry: -0.14, spin: 0.5, disp: 1.2 }; }
    else if (l === 'fairway') {
      if (!moon && wxNow.rain && x < 0.15) return { n: 'mud on the ball', carry: 0, spin: 1, disp: 1, mud: true };
      if (x > 0.94) return { n: moon ? 'in a boot print' : 'in a divot', carry: -0.04, spin: 0.9, disp: 1.1 };
      if (x > (wxNow.rain ? 0.94 : firm ? 0.86 : 0.9)) return { n: moon ? 'on bare rock' : 'bare, tight lie', carry: 0, spin: 1.05, disp: 1.15, tight: true };
    }
    return null;
  }
  // Pressure: 0 to 1. Builds when you are in contention late on the last day, near the cut line, or at the sharp end of a match.
  let pressure = 0;
  function pressureNow() {
    let p = 0;
    if (mp && mp.playoff) return clamp(1 - 0.08 * (play.skills.composure || 0), 0, 1);       // maximum pressure
    if (mp && mp.match) {
      const m = mp.match, left = m.len - m.played; if (left <= 3 && Math.abs(m.up) <= left) p = 0.6; if (m.played >= m.len) p = 0.8;
      if (m.cup && save.career && save.career.cup) {              // the cup on the line: the last day, close, and your match still alive
        const cu = save.career.cup, L = K.cupLive(save.career), gap = Math.abs(L.proj[0] - L.proj[1]);
        if (cu.day === 2 && gap <= 2) p = Math.max(p * 1.4, 0.3 + 0.1 * Math.min(4, m.played / 4));
        else if (cu.day > 0 && gap <= 1) p = Math.max(p, 0.25);
      }
    }
    else if (save.round && save.round.career && save.career && save.career.event) {
      const c = save.career, ev = K.currentEvent(c), n = save.round.scores.length, rows = K.board(c, roundDiff(), n, true), me = rows.find(function (x) { return x.you; });
      if (me) {
        if (c.event.rnd >= ev.r - 1 && n >= 12 && (me.pos <= 5 || me.tp - rows[0].tp <= 3)) p = 0.4 + 0.6 * (n - 12) / 5;
        else if (ev.r >= 3 && !ev.noCut && c.event.rnd === 1 && n >= 13 && Math.abs(me.tp - rows[Math.ceil(rows.length / 2) - 1].tp) <= 2) p = 0.5;
        if (ev.qs === 2 && c.event.rnd >= ev.r - 1 && n >= 12 && Math.abs(me.pos - ev.cards) <= 3) p = Math.max(p, 0.5 + 0.5 * (n - 12) / 5);      // on the bubble for a card
        if (ev.major) p = Math.max(p * 1.5, c.event.rnd >= ev.r - 1 ? 0.35 : 0.2);        // a major is never comfortable
      }
    }
    return clamp(p, 0, 1) * (1 - 0.08 * (play.skills.composure || 0)) * wearMod('calm');
  }
  // Round objectives: three drawn per round, each worth a bonus.
  // Targets are set for the golfer you are today: your level and how far your driver actually goes.
  function objTargets() {
    const L = save.level || 1, e = L < 10 ? 0 : L < 25 ? 1 : 2, d = CLUBS[0];
    return { fw: [6, 7, 8][e], gir: [4, 6, 8][e], one: [3, 4, 5][e], bird: [1, 1, 2][e], putts: [36, 34, 32][e], drive: Math.round(d.carry * powerFactor() * mods(d).carry * 1.05 / 5) * 5 };
  }
  const OBJ_OLD = { fw: 8, gir: 8, one: 5, bird: 2, putts: 32, drive: 240 };
  const OBJ = [
    { id: 'fw', text: function (o) { return 'Hit at least ' + o.fw + ' fairways'; }, ok: function (t, o) { return t.fw >= o.fw; }, prog: function (t, o) { return t.fw + ' of ' + o.fw; } },
    { id: 'gir', text: function (o) { return 'Hit at least ' + o.gir + ' greens in regulation'; }, ok: function (t, o) { return t.gir >= o.gir; }, prog: function (t, o) { return t.gir + ' of ' + o.gir; } },
    { id: 'no3', text: function () { return 'No three-putts'; }, ok: function (t) { return t.three === 0; }, prog: function (t) { return t.three ? 'failed' : 'intact'; } },
    { id: 'one', text: function (o) { return 'At least ' + o.one + ' one-putts'; }, ok: function (t, o) { return t.one >= o.one; }, prog: function (t, o) { return t.one + ' of ' + o.one; } },
    { id: 'pen', text: function () { return 'No penalty strokes'; }, ok: function (t) { return t.pens === 0; }, prog: function (t) { return t.pens ? 'failed' : 'intact'; } },
    { id: 'bird', text: function (o) { return o.bird > 1 ? 'Make at least ' + o.bird + ' birdies' : 'Make a birdie'; }, ok: function (t, o) { return t.birdies >= o.bird; }, prog: function (t, o) { return t.birdies + ' of ' + o.bird; } },
    { id: 'dbl', text: function () { return 'No worse than bogey on any hole'; }, ok: function (t) { return t.doubles === 0; }, prog: function (t) { return t.doubles ? 'failed' : 'intact'; } },
    { id: 'drive', text: function (o) { return 'Hit a drive of ' + o.drive + ' yards or more that finds the fairway'; }, ok: function (t, o) { return t.longest >= o.drive; }, prog: function (t) { return 'best ' + t.longest + ' yd'; } },
    { id: 'putts', text: function (o) { return 'Take ' + o.putts + ' putts or fewer'; }, ok: function (t, o) { return t.putts <= o.putts; }, prog: function (t) { return t.putts + ' so far'; } },
    { id: 'par5', text: function () { return 'Birdie or better on a par 5'; }, ok: function (t) { return t.par5b > 0; }, prog: function (t) { return t.par5b ? 'done' : 'not yet'; } },
    { id: 'par3', text: function () { return 'Par or better on every par 3'; }, ok: function (t) { return t.par3bad === 0; }, prog: function (t) { return t.par3bad ? 'failed' : 'intact'; } }
  ];
  function objHtml(r, final) {
    if (!r || !r.obj || !r.obj.length) return '';
    const op = r.op || OBJ_OLD;
    return '<table><tr><th colspan="2">' + (final ? 'Objectives' : "Today's objectives") + '</th></tr>' + r.obj.map(function (id) {
      const o = OBJ.find(function (x) { return x.id === id; }), ok = o.ok(r.t, op);
      return '<tr><td>' + o.text(op) + '</td><td class="n ' + (final ? (ok ? 'good' : 'bad') : 'dim') + '">' + (final ? (ok ? 'Achieved' : 'Missed') : o.prog(r.t, op)) + '</td></tr>';
    }).join('') + '</table>';
  }
  // The day's conditions, drawn once per round.
  const WEATHER = [
    { name: 'Clear', w: 40, sun: 2.6, sunCol: 0xfff0d2, hemi: 2.1, fog: [280, 1700], roll: 1, windAdd: 0,
      sky: { top: '#2f6fc0', mid: '#5e9bdc', low: '#b9d8ee', hor: '#d6e8f1', cloud: 0.5, cloudCol: '255,255,255' } },
    { name: 'Misty morning, dew on the ground', dawn: true, w: 15, sun: 1.9, sunCol: 0xffdcae, hemi: 1.9, fog: [110, 950], fogCol: 0xe6e0d6, roll: 1.1, windAdd: -3,
      sky: { top: '#6e93c8', mid: '#b3c8de', low: '#e8dccb', hor: '#efe3d2', cloud: 0.3, cloudCol: '255,246,235' } },
    { name: 'Golden evening', low: true, w: 15, sun: 2.5, sunCol: 0xffa95a, hemi: 1.5, fog: [260, 1600], fogCol: 0xf0cba0, roll: 1, windAdd: -1,
      sky: { top: '#34528f', mid: '#8d8fb8', low: '#f2b47e', hor: '#f7c58c', cloud: 0.55, cloudCol: '255,200,150', glow: true } },
    { name: 'Overcast and breezy', w: 20, sun: 0.8, sunCol: 0xffffff, hemi: 2.5, fog: [220, 1400], fogCol: 0xc4ccd2, roll: 1, windAdd: 2,
      sky: { top: '#8f9aa6', mid: '#a7b0b9', low: '#c2c9cf', hor: '#c8cfd4', cloud: 0.35, cloudCol: '225,230,235', clouds: 60 } },
    { name: 'Rain: soft ground, slow greens, more wind', w: 10, rain: true, sun: 0.45, sunCol: 0xffffff, hemi: 2.1, fog: [100, 850], fogCol: 0xa6afb6, roll: 1.3, windAdd: 4,
      sky: { top: '#6d7884', mid: '#8a949e', low: '#a3acb3', hor: '#a9b2b9', cloud: 0.4, cloudCol: '150,158,166', clouds: 70 } },
    { name: 'No air under a black sky', w: 0, moon: true, low: true, sun: 3.0, sunCol: 0xffffff, hemi: 0.45, fog: [2500, 9000], fogCol: 0x000000, roll: 1.3, windAdd: 0,
      sky: { top: '#000000', mid: '#010103', low: '#040408', hor: '#08080d', cloud: 0, cloudCol: '0,0,0', clouds: 0, stars: true } }
  ];
  let wxNow = WEATHER[0], wxShown = -1;
  const MOON_WX = WEATHER.length - 1;
  function pickWx() { let r = Math.random() * 100; for (let i = 0; i < WEATHER.length; i++) { r -= WEATHER[i].w; if (r < 0) return i; } return 0; }

  // ---------- Strike sounds, crowd and calls of the wild ----------
  // All built from filtered noise and short tones, so there are no sound files to load.
  let noiseBuf = null;
  function ac() { if (!save.sound) return null; try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); return actx; } catch (e) { return null; } }
  function noiseB(a) { if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return noiseBuf; }
  // a burst of filtered noise: {t: delay, dur, type, f, Q, vol, a: attack}
  function burst(o) {
    const a = ac(); if (!a) return;
    try {
      const t = a.currentTime + (o.t || 0), src = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
      src.buffer = noiseB(a); fl.type = o.type || 'bandpass'; fl.frequency.value = o.f; fl.Q.value = o.Q || 1;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol, t + (o.a || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      src.connect(fl); fl.connect(g); g.connect(a.destination); src.start(t, Math.random() * 0.5); src.stop(t + o.dur + 0.03);
    } catch (e) { /* audio unavailable */ }
  }
  // a short tone that can start a little later: (freq, dur, type, vol, slide, delay)
  function tone2(freq, dur, type, vol, slide, delay) {
    const a = ac(); if (!a || vol <= 0) return;
    try {
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + (delay || 0);
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { /* audio unavailable */ }
  }
  // a voice-like sound: a buzz through a formant filter, sliding in pitch. Used for the crowd and for birds.
  function vox(o) {
    const a = ac(); if (!a) return;
    try {
      const t = a.currentTime + (o.t || 0), os = a.createOscillator(), fl = a.createBiquadFilter(), g = a.createGain();
      os.type = o.type || 'sawtooth'; os.frequency.setValueAtTime(o.f0, t); os.frequency.exponentialRampToValueAtTime(o.f1 || o.f0, t + o.dur);
      if (o.vib) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = o.vib; lg.gain.value = o.f0 * (o.vd || 0.03); l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(t + o.dur + 0.05); }
      fl.type = 'bandpass'; fl.frequency.value = o.form || 1000; fl.Q.value = o.Q || 2;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol, t + (o.a || 0.05)); g.gain.setValueAtTime(o.vol, t + o.dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      os.connect(fl); fl.connect(g); g.connect(a.destination); os.start(t); os.stop(t + o.dur + 0.05);
    } catch (e) { /* audio unavailable */ }
  }
  // The strike. q is how far off the sweet spot (0 = middled, 1 = way off): a middled shot is a tight, bright crack with a clean ring;
  // off the centre it goes dull and clanky with a buzz up the shaft. Woods 'ting', irons click and take turf, sand hisses, rough swishes.
  // (27 Nov, more distinct) A pure strike now has a deep, compressed thump under the crack and its clean ring; a mis-hit loses the body,
  // stings (a buzz up the shaft that grows with the miss) and clanks off the toe or heel. The disasters each have their own sound:
  // a shank is a hollow clank off the hosel, a top a thin click with no weight, a chunk a heavy thud of turf with little crack.
  function strikeSound(cl, l, q, power, dis) {
    const pure = q === 0, dull = Math.min(1, q * 1.4), v = 0.55 + 0.45 * power, wood = !!cl.wood;
    if (dis === 'chunk') {
      burst({ dur: 0.05, type: 'bandpass', f: 1600, Q: 0.8, vol: 0.18 * v });
      burst({ dur: 0.22, type: 'lowpass', f: 300, vol: 0.6 * v, a: 0.004 }); tone2(85, 0.2, 'sine', 0.12 * v, 55);
      burst({ t: 0.01, dur: 0.3, type: 'lowpass', f: 650, vol: 0.35 * v, a: 0.01 });
      return;
    }
    if (dis === 'top') {
      burst({ dur: 0.025, type: 'highpass', f: 3800, vol: 0.4 * v }); tone2(3400, 0.03, 'triangle', 0.04 * v);
      burst({ dur: 0.04, type: 'lowpass', f: 700, vol: 0.12 * v });
      return;
    }
    if (dis === 'shank') {
      burst({ dur: 0.04, type: 'bandpass', f: 2200, Q: 1.2, vol: 0.32 * v });
      [1410, 2070, 3160].forEach(function (f, i) { tone2(f, 0.22 - i * 0.04, 'triangle', 0.05 * v, f * 0.97); });
      tone2(120, 0.25, 'sawtooth', 0.04 * v, 80, 0.005);
      return;
    }
    burst({ dur: 0.03 + 0.05 * dull, type: 'bandpass', f: (wood ? 3000 : 4000) * (1 - 0.5 * dull), Q: 0.8 + 1.6 * (1 - dull), vol: (0.55 - 0.3 * dull) * v });
    burst({ dur: 0.06, type: 'lowpass', f: 520, vol: (0.4 - 0.18 * dull) * v });
    if (wood) { const f = cl.id === 'DR' ? 1620 : 1880; tone2(f, pure ? 0.24 : 0.12, 'sine', 0.085 * (1 - dull) * v); tone2(f * 2.76, 0.07, 'sine', 0.03 * (1 - dull) * v); }
    else tone2(cl.wedge ? 2300 : 2700, 0.035, 'triangle', 0.07 * (1 - dull) * v);
    if (dull > 0.2) {                                    // off the toe or heel: the clank, and a sting up the shaft that grows with the miss
      [760, 1150, 1730].forEach(function (f, i) { tone2(f * (0.96 + Math.random() * 0.08), 0.08 + i * 0.03, 'triangle', 0.045 * dull * v, null, 0.004); });
      tone2(96, 0.18 + 0.12 * dull, 'sawtooth', 0.05 * dull, 70, 0.006); tone2(190, 0.14, 'square', 0.018 * dull, 150, 0.006);
    }
    if (pure) {
      tone2(150, 0.09, 'sine', 0.16 * v, 70); burst({ dur: 0.045, type: 'lowpass', f: 260, vol: 0.32 * v, a: 0.001 });      // the compression: weight behind the crack
      tone2(3136, 0.4, 'sine', 0.03, null, 0.03); tone2(4186, 0.3, 'sine', 0.018, null, 0.03);       // the sweet-spot shimmer
    }
    if (l === 'bunker') { burst({ t: 0.004, dur: 0.38, type: 'bandpass', f: 1300, Q: 0.6, vol: 0.4 * v, a: 0.012 }); burst({ t: 0.08, dur: 0.6, type: 'highpass', f: 3800, vol: 0.06, a: 0.08 }); }
    else if (l === 'rough' || l === 'straw') burst({ dur: 0.24, type: 'highpass', f: 2100, vol: 0.18 * v, a: 0.03 });
    else if (l === 'semi') burst({ dur: 0.16, type: 'highpass', f: 2600, vol: 0.09 * v, a: 0.02 });
    else if (!wood && l !== 'tee' && power > 0.35) burst({ t: 0.012, dur: 0.13, type: 'lowpass', f: 420, vol: 0.3 * v, a: 0.006 });      // the divot
  }
  // Landing sounds by surface (27 Nov): v is how hard the ball comes down (yd/s). A soft 'thup' on the green, a firmer thud on fairway and
  // tee, a muffled thud and swish in rough, a 'pff' of sand in a bunker. On the Moon there is no air to carry sound: only a faint thump, felt more than heard.
  function landSound(l, v) {
    const k = Math.min(1, v / 25); if (k < 0.06) return;
    if (onMoon()) { tone2(70, 0.12, 'sine', 0.05 * k, 45); return; }
    if (l === 'green' || l === 'fringe') { burst({ dur: 0.07, type: 'lowpass', f: 700, vol: 0.28 * k, a: 0.002 }); tone2(140, 0.06, 'sine', 0.05 * k, 90); }
    else if (l === 'bunker') { burst({ dur: 0.18, type: 'bandpass', f: 900, Q: 0.6, vol: 0.3 * k, a: 0.004 }); burst({ t: 0.02, dur: 0.25, type: 'highpass', f: 3500, vol: 0.05 * k, a: 0.03 }); }
    else if (l === 'rough' || l === 'straw') { burst({ dur: 0.08, type: 'lowpass', f: 380, vol: 0.22 * k }); burst({ dur: 0.2, type: 'highpass', f: 2200, vol: 0.07 * k, a: 0.02 }); }
    else { burst({ dur: 0.07, type: 'lowpass', f: 480, vol: 0.34 * k, a: 0.002 }); tone2(105, 0.08, 'sine', 0.08 * k, 60); }
  }
  function puttSound(q, power) {
    const dull = Math.min(1, q * 1.4), v = 0.45 + 0.55 * Math.min(1, power * 1.5);
    burst({ dur: 0.022 + 0.02 * dull, type: 'bandpass', f: 2300 * (1 - 0.35 * dull), Q: 2, vol: 0.28 * v });
    tone2(q === 0 ? 1260 : 990, q === 0 ? 0.08 : 0.045, 'sine', 0.05 * v);
  }
  // The crowd. Size grows with the stage you are on (crowdLv 0 to 4).
  const CROWD_VOL = 1.6;          // overall crowd loudness: claps, cheers, oohs and groans (19 Nov: was 1.3)
  // bigger galleries are louder (19 Nov): from 0.85 with no crowd to 1.85 at the majors (crowdLv 4)
  function crowdGain() { return (0.85 + 0.25 * crowdLv) * (0.8 + 0.2 * crowdSize); }      // louder for bigger galleries, and as the event builds
  function claps(level) {
    const cs = crowdLv, n = Math.min(220, Math.round((5 + 26 * cs) * (0.6 + 0.6 * level))), dur = 1.3 + 0.7 * level + 0.2 * cs;
    for (let i = 0; i < n; i++) {
      const t = Math.random() * dur * (0.25 + 0.75 * Math.random()), fade = 1 - t / dur;
      burst({ t: t, dur: 0.028, type: 'bandpass', f: 1000 + Math.random() * 1800, Q: 1.1, vol: CROWD_VOL * crowdGain() * (0.05 + 0.03 * Math.random()) * (0.3 + 0.7 * fade) / (1 + cs * 0.25), a: 0.001 });
    }
  }
  function cheer(n, loud) {
    for (let i = 0; i < n; i++) { const f = 300 + Math.random() * 160; vox({ t: Math.random() * 0.4, f0: f, f1: f * (1.3 + Math.random() * 0.4), dur: 0.7 + Math.random() * 0.6, form: 700 + Math.random() * 300, Q: 2.5, vol: CROWD_VOL * crowdGain() * 0.012 * loud, vib: 6 }); }
  }
  function applause(level) {
    if (!save.sound) return;
    claps(level);
    if (amb && crowdLv >= 2) { const t = actx.currentTime, g = amb.crowd.gain, v = CROWD_VOL * crowdGain() * 0.02 * level * (0.5 + 0.2 * crowdLv);
      g.cancelScheduledValues(t); g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(v, t + 0.3); g.linearRampToValueAtTime(0, t + 2 + level); }
    if (level >= 2 && crowdLv >= 1) cheer(Math.min(16, 2 + crowdLv * (level - 1) * 2), level >= 3 ? 1.5 : 1);
  }
  function ooh() {            // a near miss: the crowd draws breath
    if (!save.sound || crowdLv < 1) return;
    for (let i = 0, n = 3 + crowdLv * 3; i < n; i++) { const f = 190 + Math.random() * 110; vox({ t: Math.random() * 0.12, f0: f, f1: f * (1.08 + Math.random() * 0.06), dur: 1.0 + Math.random() * 0.4, form: 380, Q: 3, vol: CROWD_VOL * crowdGain() * 0.016, vib: 5, a: 0.2 }); }
  }
  function groan() {          // a miss that hurts: a falling 'ohh'
    if (!save.sound) return;
    if (crowdLv < 1) { tone(220, 0.6, 'sawtooth', 0.02, 150); return; }
    for (let i = 0, n = 3 + crowdLv * 3; i < n; i++) { const f = 200 + Math.random() * 100; vox({ t: Math.random() * 0.15, f0: f, f1: f * 0.7, dur: 0.9 + Math.random() * 0.4, form: 600, Q: 2.5, vol: CROWD_VOL * crowdGain() * 0.015, vib: 4, a: 0.08 }); }
  }
  // Wildlife and water for each course style. Each call has its own timer; 'rate' scales how often it comes round.
  const CALLS = {
    song: { gap: 6, play: function () { const n = 2 + Math.floor(Math.random() * 5), f0 = 2400 + Math.random() * 2200; for (let i = 0; i < n; i++) tone2(f0 * (0.9 + Math.random() * 0.3), 0.07, 'sine', 0.016, f0 * (1.1 + Math.random() * 0.4), i * (0.09 + Math.random() * 0.06)); } },
    pigeon: { gap: 22, play: function () { const f = 400 + Math.random() * 40; [0, 0.42, 0.7, 1.25, 1.55].forEach(function (d, i) { tone2(f * (i === 1 ? 1.06 : 1), i === 1 ? 0.36 : 0.26, 'sine', 0.014, f * 0.92, d); }); } },
    crow: { gap: 30, play: function () { for (let i = 0, n = 2 + Math.floor(Math.random() * 2); i < n; i++) vox({ t: i * 0.38, f0: 760, f1: 560, dur: 0.26, form: 1400, Q: 3, vol: 0.012, a: 0.02 }); } },
    duck: { gap: 25, play: function () { for (let i = 0, n = 2 + Math.floor(Math.random() * 3); i < n; i++) vox({ t: i * 0.2, f0: 320, f1: 270, dur: 0.13, form: 1100, Q: 4, vol: 0.014, a: 0.01 }); } },
    raptor: { gap: 40, play: function () { vox({ f0: 2600, f1: 1500, dur: 1.0, form: 2200, Q: 1.5, vol: 0.008, type: 'triangle', vib: 18, vd: 0.02, a: 0.06 }); } },
    lark: { gap: 18, play: function () { const n = 18 + Math.floor(Math.random() * 16); for (let i = 0; i < n; i++) { const f = 2600 + Math.random() * 2000; tone2(f, 0.06, 'sine', 0.008, f * (0.85 + Math.random() * 0.4), i * 0.11 + Math.random() * 0.03); } } },
    gull: { gap: 12, play: function () { vox({ f0: 1450, f1: 900, dur: 0.42, form: 1600, Q: 2, vol: 0.016, type: 'triangle', a: 0.03 }); for (let i = 0, n = 2 + Math.floor(Math.random() * 3); i < n; i++) vox({ t: 0.5 + i * 0.17, f0: 1300, f1: 1150, dur: 0.11, form: 1600, Q: 2, vol: 0.012, type: 'triangle', a: 0.01 }); } },
    parrot: { gap: 15, play: function () { for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) vox({ t: i * 0.3, f0: 1300 + Math.random() * 500, f1: 850, dur: 0.18, form: 2100, Q: 2, vol: 0.012, a: 0.01 }); } }
  };
  const AMB_CALLS = {
    moon: {},
    park: { song: 1, pigeon: 1, crow: 0.6 }, cedar: { song: 1, pigeon: 0.8, crow: 1 }, lakes: { song: 0.8, duck: 1, pigeon: 0.5 }, azalea: { song: 1.6, pigeon: 0.6 },
    alpine: { song: 0.4, raptor: 1, crow: 0.5 }, heath: { lark: 1, song: 0.5, pigeon: 0.3 }, desert: { raptor: 1, song: 0.2 },
    tropic: { parrot: 1, song: 0.6, gull: 0.3 }, links: { gull: 1, lark: 0.5 }, royal: { gull: 1, lark: 0.4 }, crag: { gull: 1.2 }
  };
  // background beds: wind is stronger on exposed courses; a mountain stream; cicadas in the heat
  const AMB_BED = { moon: { wind: 0 }, alpine: { wind: 1.5, stream: 1 }, heath: { wind: 1.2 }, desert: { insects: 1 }, tropic: { insects: 0.6 }, links: { wind: 1.3 }, royal: { wind: 1.4 }, crag: { wind: 1.5 }, azalea: { insects: 0.3 } };
  let ambEv = {}, ambT = 0;

  // ---------- Ambient sound ----------
  let amb = null, birdT = 3, seaT = 0;
  function ambInit() {
    if (amb || !save.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const len = actx.sampleRate * 2, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const loop = function (type, freq, q) {
        const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
        const f = actx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
        const g = actx.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(actx.destination); src.start(); return g;
      };
      amb = { wind: loop('lowpass', 380), sea: loop('lowpass', 800), rain: loop('highpass', 3200), crowd: loop('bandpass', 1800), stream: loop('bandpass', 1100, 0.8) };
      // cicadas: a high band of noise pulsing about 24 times a second
      const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 4;
      const trem = actx.createGain(), lfo = actx.createOscillator(), depth = actx.createGain(), g = actx.createGain();
      trem.gain.value = 0.5; lfo.frequency.value = 24; depth.gain.value = 0.5; lfo.connect(depth); depth.connect(trem.gain);
      g.gain.value = 0; src.connect(f); f.connect(trem); trem.connect(g); g.connect(actx.destination); src.start(); lfo.start();
      amb.insects = g;
    } catch (e) { amb = null; }
  }
  function ambSet() {
    if (!amb) return;
    const on = save.sound && state !== 'menu', t = actx.currentTime, B = (hole && AMB_BED[hole.sid]) || {};
    amb.wind.gain.setTargetAtTime(on ? (0.01 + wind.mph * 0.0025) * (B.wind || 1) : 0, t, 0.8);
    amb.rain.gain.setTargetAtTime(on && wxNow.rain ? 0.03 : 0, t, 0.8);
    amb.insects.gain.setTargetAtTime(on && B.insects && !wxNow.rain && cond.s.id !== 'winter' ? 0.006 * B.insects : 0, t, 1.5);
    if (!on || !B.stream) amb.stream.gain.setTargetAtTime(0, t, 0.5);
    if (!on || !hole.style.sea) amb.sea.gain.setTargetAtTime(0, t, 0.5);
  }
  function ambTick(dt) {
    if (!amb || !save.sound || state === 'menu' || overlayOpen) return;
    ambT += dt; seaT += dt;
    if (hole.style.sea) amb.sea.gain.setTargetAtTime(0.012 + 0.03 * Math.pow(0.5 + 0.5 * Math.sin(seaT * 0.8), 2), actx.currentTime, 0.3);
    if ((AMB_BED[hole.sid] || {}).stream) amb.stream.gain.setTargetAtTime(0.01 + 0.006 * Math.sin(ambT * 2.3) * Math.sin(ambT * 0.7 + 1), actx.currentTime, 0.2);
    if (wxNow.rain) return;
    const P = AMB_CALLS[hole.sid] || AMB_CALLS.park, quiet = cond.s.id === 'winter' ? 0.4 : 1;
    Object.keys(P).forEach(function (k) {
      const r = P[k] * quiet, c = CALLS[k]; if (!r || !c) return;
      if (ambEv[k] === undefined) ambEv[k] = Math.random() * c.gap / r;
      ambEv[k] -= dt;
      if (ambEv[k] <= 0) { ambEv[k] = c.gap * (0.5 + Math.random()) / r; c.play(); }
    });
  }
  // The commentator: a caption on screen, read aloud by the browser's own voice when sound and voice are on.
  let voicePick = null;
  // Recorded commentary (audio/, listed in js/voice.js) unless a browser voice has been chosen in Settings; browser speech covers anything not recorded.
  let clipNow = null;
  const CLIP_VOL = 0.55;          // the recordings are mastered loud: this sits them under the game sounds
  function speak(text, o) {
    if (!save.sound || save.voice === false) return;
    const clip = !save.voiceName && window.VOICE_CLIPS && VOICE_CLIPS[text];
    if (clip) {
      try {
        if (clipNow && !(o && o.add)) { clipNow.pause(); }
        const a = new Audio('audio/' + clip); a.volume = Math.min(1, ((o && o.vol) || 0.95) * CLIP_VOL);
        if (!(o && o.add)) clipNow = a;
        a.play().catch(function () {});
        return;
      } catch (e) { /* fall through to the browser voice */ }
    }
    if (!window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(text), vs = speechSynthesis.getVoices();
      if (!voicePick && save.voiceName) voicePick = vs.find(function (v) { return v.name === save.voiceName; }) || null;
      voicePick = voicePick || vs.find(function (v) { return /en[-_]GB/i.test(v.lang); }) || vs.find(function (v) { return /^en/i.test(v.lang); }) || null;
      if (voicePick) u.voice = voicePick;
      u.rate = (o && o.rate) || 1.05; u.pitch = (o && o.pitch) || 1; u.volume = (o && o.vol) || 0.9;
      if (!(o && o.add)) speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (e) { /* no voice on this machine */ }
  }
  const LINES = {
    driveLong: ['Split the fairway, and a long way down it.', 'That has gone a country mile, and straight.', 'Oh, that is absolutely nailed.', 'Right out of the screws.'],
    driveOk: ['Fairway found. Nothing fancy, nothing wrong.', 'That will do nicely.', 'Safely in play.', 'Down the middle. Textbook.'],
    fairway: ['Back in position.', 'Sensible golf.', 'On the short grass.'],
    semi: ['Just off the short grass. Could be worse.', 'In the first cut. No great harm done.'],
    straw: ['Under the pines, on the straw.', 'Into the pine straw. Mind the footing.', 'Off into the trees. There is a shot from there, just about.'],
    rough: ['That has found the cabbage.', 'In the thick stuff. Bring a strimmer.', 'A bit of gardening required from there.', 'That is not where the fairway is.'],
    bunker: ['Beach day.', 'In the sand. Bucket and spade, please.', 'Found the bunker. They do put them there on purpose.', 'On the beach.'],
    water: ['Splash. That one sleeps with the fishes.', 'A watery grave.', 'The ball could swim, but chose not to.', 'Reload.'],
    canyon: ['Gone. The coyotes can have that one.', 'Into the canyon. Do not go looking for it.', 'That is a long way down.'],
    ravine: ['Into the ravine. That will cost you.', 'Down in the gully. Take your penalty and move on.', 'Way off line, and into the ravine.'],
    ob: ['And that is in the next postcode.', 'Out of bounds. Somebody will find that in the spring.', 'That has left the premises.'],
    tree: ['Timber!', 'They say trees are ninety per cent air. That was the other ten.', 'Straight into the woodwork.'],
    stiff: ['Oh, that is a beauty. Kick-in range.', 'Stone dead.', 'You would take that all day long.', 'Knocked it stiff.'],
    onGreen: ['On the dance floor.', 'Safely aboard.', 'Putting for it.', 'Found the green. Job done.'],
    onFar: ['On the green, technically.', 'On, but that is a long way from home.', 'A bus ride of a putt to come.'],
    fringe: ['Just off the edge.', 'On the apron. Putter or wedge, take your pick.'],
    missShort: ['Oh no. That is a horror miss.', 'The hole did not move, I promise.', 'That one will sting.', 'Missed it. From there.'],
    lagGood: ['Good pace. A stress-free tap-in.', 'Nicely judged.', 'Cosied it up there.'],
    lagBad: ['Still some work to do.', 'That leaves a knee-knocker.', 'Not the best of efforts.'],
    ace: ['Hole in one! You do not see that every day!', 'An ace! Drinks are on you!'],
    albatross: ['An albatross! Rarer than a quiet word from the starter!'],
    eagle: ['Eagle! Magnificent.', 'That is an eagle. Two back in one go.'],
    birdie: ['Birdie. Circle it on the card.', 'In it goes for birdie!', 'That is a birdie. Lovely stuff.', 'Picks up a shot.'],
    par: ['Par saved.', 'A solid par.', 'Par. Take it and walk on.', 'Nothing wrong with a par.'],
    bogey: ['Bogey. A shot gone there.', 'That is a bogey. Not a disaster.', 'Drops one.'],
    double: ['We will draw a veil over that one.', 'Let us not dwell on that hole.', 'One for the therapist.', 'Moving swiftly on.'],
    bomb: ['From downtown!', 'Miles away and never in doubt!', 'What a putt! Right in the heart.'],
    puttIn: ['Holed it with the putter, from off the green!', 'The Texas wedge does the job!', 'Putted it in from the fringe. Why not?'],
    chipIn: ['Holed it! From off the green!', 'No putter required!', 'That is outrageous. Straight in.'],
    structure: ['Clang! Straight off the moon base.', 'That will dent the paintwork.', 'Off the building. Mission control will not be pleased.'],
    crater: ['Lost in the crater. Nobody is going down there for it.', 'One small step for man. One stroke penalty for you.', 'Gone into the dark. That one is in orbit now.']
  };
  let lastLine = '', commTimer = 0;
  function comm(key) {
    if (mp && mp.contest) return;
    const pool = LINES[key]; if (!pool) return;
    let line; do { line = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && line === lastLine);
    lastLine = line;
    const el = $('comm'); el.textContent = '“' + line + '”'; el.classList.add('show');
    clearTimeout(commTimer); commTimer = setTimeout(function () { el.classList.remove('show'); }, 3600);
    speak(line);
  }
  // How the golfer reacts to the last shot: {type: 'pump' | 'despair' | 'twirl', t0}.
  let mood = null, crowdLv = 0, crowdSize = 1;
  function setMood(type) { mood = { type: type, t0: performance.now() }; }

  // ---------- Multiplayer (turn-taking on one screen) ----------
  let mp = null;
  const MP_COLS = ['#5b8fe0', '#ef6a5c', '#5fc468', '#f0c93c'], MP_SHIRTS = [0x1f4f9b, 0xc23a2e, 0x2f8a3a, 0xe0b020];
  function mpStore() { const p = mp.players[mp.cur]; p.x = ball.x; p.y = ball.y; p.lie = lie; p.lieQ = lieQ; p.strokes = strokes; p.hs = hs; if (p.crew && p.swung) { p.turn = 1 - (p.turn || 0); p.swung = false; } }
  function mpTurn() {
    if (mp.cur >= 0) mpStore();
    let best = -1, bd = -1;
    mp.players.forEach(function (p, i) {             // furthest from the hole plays next; on the tee, in order
      if (p.done) return; const d = Math.hypot(hole.pin.x - p.x, hole.pin.y - p.y) - p.strokes * 0.001 - (mp.order ? mp.order.indexOf(i) : i) * 0.00001;
      if (d > bd) { bd = d; best = i; }
    });
    const changed = best !== mp.cur; mp.cur = best; const p = mp.players[best];
    ball.x = p.x; ball.y = p.y; ball.z = ground(p.x, p.y); ball.vx = ball.vy = ball.vz = 0; lie = p.lie; lieQ = p.lieQ || null; strokes = p.strokes; hs = p.hs;
    if (changed || p.crew) toast(golfer(p).name + ' to play', 1600);
  }
  // The honour (20 Nov): on the tee, whoever did best on the last hole plays first. In match play the side that won the hole has it
  // and a halved hole leaves it where it was; otherwise the lowest score, ties keeping the previous order. Called as each hole starts.
  function mpHonour() {
    const P = mp.players; if (!P.length || !P[0].scores) return;
    const n = P[0].scores.length, prev = mp.order || P.map(function (p, i) { return i; });
    if (!n || P.some(function (p) { return p.scores.length !== n; })) return;
    const last = function (i) { return P[i].scores[n - 1]; };
    let key;
    if (mp.match) {
      const b = [0, 1].map(function (sd) { let v = Infinity; P.forEach(function (p) { if (p.side === sd && !p.pick) v = Math.min(v, p.scores[n - 1]); }); return v; });
      const win = b[0] < b[1] ? 0 : b[1] < b[0] ? 1 : -1;
      if (win < 0) return;
      key = function (i) { return (P[i].side === win ? 0 : 1000) + last(i); };
    } else key = last;
    mp.order = prev.slice().sort(function (a, c) { return key(a) - key(c); });
  }
  function aiTurn() { return !!(mp && mp.cur >= 0 && golfer(mp.players[mp.cur]).ai); }
  // The computer picks its power for the distance, reads the putt, then mistimes the swing by an amount set by its level.
  function aiSwing() {
    if (!aiTurn() || state !== 'aim' || overlayOpen) { if (aiTurn() && state === 'aim') later(0.6, aiSwing); return; }
    const p = golfer(mp.players[mp.cur]), L = p.level, c = CLUBS[club], d = distPin();
    let pw;
    if (putting) {
      for (let k = 0; k < 3; k++) {             // aim off for the break
        calcPuttPath(true); const e = puttPath[puttPath.length - 1];
        aim += (Math.atan2(hole.pin.x - ball.x, hole.pin.y - ball.y) - Math.atan2(e[0] - ball.x, e[1] - ball.y)) * 0.8;
      }
      calcPuttPath(true); const e2 = puttPath[puttPath.length - 1], ran = Math.max(0.3, Math.hypot(e2[0] - ball.x, e2[1] - ball.y));   // how far a flat-paced putt really runs on this slope
      pw = (d + 0.5) * ((d + 0.35) / ran) / maxPutt;
    } else {
      const full = fullCarryOf(c), run = shotType === 'chip' ? 1.9 : shotType === 'pitch' ? 1.12 : 1;      // chip total about 1.6 to 2.2 times its carry since 19 Nov (was 2.2 to 2.9)
      pw = ((aimDist < d - 5 ? aimDist : playsLike()) - (shotType === 'full' ? (c.roll || 0) * 0.6 : 0)) / (full * run);
    }
    pw = clamp(pw * (1 + gauss() * (0.06 - 0.004 * L)), 0.06, 1);
    const dd = gauss() * (0.05 - 0.0035 * L) * (putting ? 1.3 : 1);      // computer players are judged on the gentler original mis-hit model (see fire())
    meter = { phase: 'down', pos: ACC + dd, power: pw, hold: 0, last: 0 }; state = 'swing'; swingS = swingTop = (putting ? 0.4 : 3.5) * Math.sin(pw * Math.PI / 2);
    fire(dd);
  }
  // ---------- The Groundskeeper ----------
  // The ultimate easter egg. Retire having been world number 1 and a letter arrives from the Moon: nine holes at Tranquility,
  // the longest in the game, in low gravity, against a legend who has never lost there. Tranquility is never in free play (20 Nov): the only way onto it is his match.
  const BOSS = {
    intro: ['So. The number one. Welcome to my course. Nobody has ever beaten me here.'],
    bossHole: ['The Moon does not forgive.', 'Did you think the best on Earth would be enough?', 'I have mown these fairways for a thousand years.'],
    youHole: ['Hm. Beginner\'s luck.', 'Interesting. You may yet make a match of this.', 'Enjoy it. It will not last.'],
    half: ['A half. How very earthly of you.', 'Level. For now.'],
    bossMatch: ['As I said. Nobody beats me here. Come back when you are ready.'],
    youMatch: ['Impossible. You have earned your place among the stars. The course is yours.']
  };
  const MOON = C.courses.findIndex(function (c) { return c.secret; });
  function courseOpen(c) { return !c.secret; }
  function onMoon() { return !!(hole && hole.sid === 'moon'); }
  function moonK() { return onMoon() ? 2.2 : 1; }
  function bossSay(key, delay) {
    const pool = BOSS[key]; if (!pool) return;
    const line = pool[Math.floor(Math.random() * pool.length)];
    setTimeout(function () {
      const el = $('comm'); el.textContent = 'The Groundskeeper: “' + line + '”'; el.classList.add('show');
      clearTimeout(commTimer); commTimer = setTimeout(function () { el.classList.remove('show'); }, 5200);
      speak(line, { add: false });
    }, delay || 0);
  }
  // The match itself (20 Nov) is only on offer to a golfer who has just retired as a former world number 1, until the next generation
  // starts; each generation earns it again. Tranquility is never open in free play.
  function moonChallenge() { const c = save.career; return !!(save.moon && save.moon.open && c && c.retired && c.wrBest === 1); }
  function moonUnlock() { save.moon = save.moon || {}; if (save.moon.open) return false; save.moon.open = true; persist(); return true; }
  function showMoonLetter() {
    const beat = save.moon && save.moon.beat;
    showCard('<div class="sub">' + (beat ? 'Tranquility' : 'A letter from the Moon') + '</div><h2>' + (beat ? 'The Groundskeeper awaits a rematch' : 'An invitation') + '</h2>' +
      (beat ? '<p>You beat him once. He has not forgotten.</p>'
        : '<p class="dim"><i>The envelope is grey, gritty, and very cold.</i></p><p>"To the one they called number one. You have conquered the Earth\'s fairways. Mine are another matter. Nine holes at Tranquility, the longest ever cut, in a sixth of the gravity, over buried rock that pulls your ball off line, greens like glass and pits that go down forever. Match play, against me. Nobody has ever won. <b>The Groundskeeper</b>."</p>') +
      '<p class="dim">Drives fly more than twice as far and hang in the sky. Craters are sand, the pits are water, boulders litter the rough, and with no air there is no wind: instead the ground itself pulls the ball off line.</p>' +
      '<div class="btns"><button class="btn primary" data-act="go">' + (beat ? 'Play him again' : 'Accept the challenge') + '</button><button class="btn" data-act="back">Not yet</button></div>',
      { back: showMenu, go: function () {
        if (save.round && save.round.career && save.round.hole < C.count) return toastCard('Finish your tournament round first.');
        startMatch({ name: 'The Groundskeeper', level: 12.5, course: MOON, title: 'The Groundskeeper', onEnd: bossEnd });
        if (mp && mp.match) mp.match.boss = true;
        bossSay('intro', 2500);
      } });
  }
  function bossEnd(result) {
    save.moon = save.moon || {}; save.moon.tries = (save.moon.tries || 0) + 1;
    if (result !== 'won') { persist(); bossSay(result === 'lost' ? 'bossMatch' : 'half', 400); return '<p>' + (result === 'lost' ? 'The Groundskeeper wins again. The Moon is patient, and so is he.' : 'A halved match is not a win. Not on his course.') + ' The letter stays on the mantelpiece: try again from the main menu.</p>'; }
    const first = !save.moon.beat; save.moon.beat = true;
    if (first) { trophy('moon', 'Beat The Groundskeeper at Tranquility'); addNews('moon', { tries: save.moon.tries }); egg('moon'); }
    persist(); bossSay('youMatch', 400);
    return '<p class="gold"><b>You beat The Groundskeeper on the Moon.</b> ' + (first ? 'Nobody has ever done that before.' : 'He takes it no better the second time.') + '</p>';
  }
  function matchText(up) { return up > 0 ? up + ' UP' : up < 0 ? -up + ' DOWN' : 'All square'; }
  // Dormie: ahead by exactly the number of holes left, so the leader cannot lose in regulation.
  function dormie(m) { const left = m.len - m.played; return left > 0 && Math.abs(m.up) === left; }
  function aiGolfer(name, L, fem) { return { name: name, ai: true, level: L, fem: !!fem, skills: { power: L, accuracy: L, spin: L, recovery: L, putting: L, composure: L } }; }
  // A 9-hole match against one computer player. onEnd(result, match) gets 'won', 'lost' or 'halved'.
  function startMatch(o) {
    const opp = Object.assign(aiGolfer(o.name, o.level), { side: 1, scores: [] });
    startTeamMatch({ players: [{ name: 'You', side: 0, scores: [] }, opp], len: 9, title: o.title, onEnd: o.onEnd, course: o.course, sideNames: ['You', o.name] });
  }
  // Any match: players carry a side (0 or 1). Fourballs: four balls, best score on each side counts. Foursomes: one ball a side, each with a crew of two who alternate.
  function startTeamMatch(o) {
    mp = { cur: -1, players: o.players, match: { len: o.len, up: o.up || 0, played: o.played || 0, onEnd: o.onEnd, title: o.title, cup: !!o.cup, halve: !!o.halve, team: o.players.length > 2 || o.players.some(function (p) { return p.crew; }), sideNames: o.sideNames, fmt: o.fmt || 'singles' } };
    save.round = Object.assign({ course: o.course, hole: o.played || 0, scores: [], xp: 0, mp: true }, o.round || {});
    startHole(o.played || 0);
  }
  function sideVerb(s) { const n = mp.match.sideNames[s]; return n === 'You' || / and /.test(n) ? ' win' : ' wins'; }
  // Match play: a ball that can no longer win or halve the hole for its side, or improve on its partner's score, is picked up. True if that ends the hole.
  function matchPickups() {
    if (!mp || !mp.match) return false;
    if (mp.cur >= 0 && !mp.players[mp.cur].done) mpStore();
    const best = [Infinity, Infinity], picked = [];
    mp.players.forEach(function (p) { if (p.done && !p.pick) best[p.side] = Math.min(best[p.side], p.scores[p.scores.length - 1]); });
    mp.players.forEach(function (p) {
      if (p.done) return;
      const min = p.strokes + 1;
      if (best[p.side] <= min || best[1 - p.side] < min) { p.done = true; p.pick = true; p.scores.push(min); picked.push(p.name); }
    });
    if (mp.players.every(function (p) { return p.done; })) { state = 'done'; matchHoleDone(); return true; }
    if (picked.length) toast(picked.join(' and ') + (picked.length > 1 ? ' pick up' : ' picks up'), 1600);
    return false;
  }
  function matchConcede() { return mp && mp.playoff ? playoffPickups() : matchPickups(); }
  // In a play-off a ball that can no longer match the best score on the hole is out.
  function playoffPickups() {
    if (mp.cur >= 0 && !mp.players[mp.cur].done) mpStore();
    const fin = mp.players.filter(function (q) { return q.done; }); if (!fin.length) return false;
    const lo = Math.min.apply(null, fin.map(function (q) { return q.scores[q.scores.length - 1]; }));
    mp.players.forEach(function (q) { if (!q.done && q.strokes + 1 > lo) { q.done = true; q.scores.push(q.strokes + 1); } });
    if (mp.players.every(function (q) { return q.done; })) { state = 'done'; playoffHoleDone(); return true; }
    return false;
  }
  function sideBest(s) { let b = Infinity; mp.players.forEach(function (p) { if (p.side === s && !p.pick) b = Math.min(b, p.scores[p.scores.length - 1]); }); return b; }
  function matchHoleDone() {
    const m = mp.match, sa = sideBest(0), sb = sideBest(1), N = m.sideNames;
    m.up += (sa < sb ? 1 : 0) - (sa > sb ? 1 : 0); m.played++;
    if (m.boss) { const lft = Math.max(0, m.len - m.played), ov = Math.abs(m.up) > lft || (m.played >= m.len && m.up !== 0); if (!ov) bossSay(sa < sb ? 'youHole' : sa > sb ? 'bossHole' : 'half', 600); }
    const left = Math.max(0, m.len - m.played), over = Math.abs(m.up) > left || (m.played >= m.len && (m.up !== 0 || m.halve)) || holeIdx + 1 >= C.count;
    const res = sa < sb ? N[0] + sideVerb(0) + ' the hole' : sa > sb ? N[1] + sideVerb(1) + ' the hole' : 'Hole halved';
    const solo = mp.players.length === 2 && !m.team;
    let h = '<div class="sub">' + m.title + ' · Hole ' + (holeIdx + 1) + '</div><h2>' + res + '</h2><table>' + mp.players.map(function (p) {
      const sc = p.scores[p.scores.length - 1]; return '<tr><td style="color:' + (m.team ? ['#5b8fe0', '#ef6a5c'][p.side] : '') + '">' + p.name + '</td><td class="n">' + (p.pick ? (solo ? 'conceded' : 'picked up') : sc) + '</td></tr>';
    }).join('') + '</table>';
    if (m.cup) { K.cupAdvance(save.career, 1); }
    if (!over) {
      h += '<p>Match: <b class="gold">' + (m.up ? N[m.up > 0 ? 0 : 1] + ' ' + Math.abs(m.up) + ' UP' : 'All square') + '</b> after ' + m.played + (left ? ', ' + left + ' to play.' : '. Level after nine, so it goes to extra holes.') + '</p>' +
        (dormie(m) ? '<p class="gold"><b>Dormie.</b> ' + N[m.up > 0 ? 0 : 1] + ' ' + (m.up > 0 ? (N[0] === 'You' || / and /.test(N[0]) ? 'are' : 'is') : (/ and /.test(N[1]) ? 'are' : 'is')) + ' ' + Math.abs(m.up) + ' up with ' + left + ' to play: a half on any remaining hole wins the match, and ' + N[m.up > 0 ? 1 : 0] + ' must win ' + (left > 1 ? 'every one' : 'the last') + (m.halve ? ' just to halve it.' : ' to take it to extra holes.') + '</p>' : '') +
        (m.cup ? cupBoardHtml(save.career) : '') + '<div class="btns"><button class="btn primary" data-act="next">Next hole</button></div>';
      if (m.cup) cupSaveLive();
      return showCard(h, { next: function () { startHole(holeIdx + 1); } });
    }
    const result = m.up > 0 ? 'won' : m.up < 0 ? 'lost' : 'halved', margin = left > 0 ? Math.abs(m.up) + ' and ' + left : Math.abs(m.up) + ' up';
    h += '<p class="gold"><b>' + (result === 'halved' ? 'The match is halved.' : N[m.up > 0 ? 0 : 1] + sideVerb(m.up > 0 ? 0 : 1) + ' the match, ' + margin + '.') + '</b></p>';
    const onEnd = m.onEnd; mp = null; save.round = null;
    h += (onEnd ? onEnd(result, m) || '' : '') + achHtml();
    const back = function () { if (save.career && onEnd && !m.boss) showCareer(); else showMenu(); };
    showCard(h + '<div class="btns">' + newsBtn() + '<button class="btn' + (news.length ? '' : ' primary') + '" data-act="done">Continue</button></div>', { done: function () { news = []; back(); }, paper: function () { showNews(back); } });
  }
  function mpToPar(p) { let d = 0; p.scores.forEach(function (sc, i) { d += sc - C.build(i).par; }); return d; }
  function mpFinishHole(score, pickedUp) {
    const p = mp.players[mp.cur]; p.done = true; p.scores.push(score); p.picked = !!pickedUp;
    if (mp.proam) {                              // alternate shot: the team ball's score is your score for the hole
      const keep = mp;
      mp.cur = 0; hs = p.hs; strokes = score; ball.x = hole.pin.x; ball.y = hole.pin.y;
      mp = null; try { finishHole(strokes, p.picked); } finally { mp = keep; }
      return;
    }
    if (mp.match && matchPickups()) return;
    if (mp.playoff && playoffPickups()) return;
    if (mp.players.some(function (q) { return !q.done; })) {
      toast(p.name + ': ' + (pickedUp ? 'picked up' : scoreName(score, hole.par)), 1800); state = 'pause';
      return later(1.5, function () { setupShot(false); });
    }
    const sk = mp.skins; let skinNote = '';
    if (sk) {                                    // lowest score on its own takes the pot; a tie carries it over
      const sc = mp.players.map(function (q) { return q.scores[q.scores.length - 1]; }), lo = Math.min.apply(null, sc), w = mp.players.filter(function (q, i) { return sc[i] === lo; });
      if (w.length === 1) { w[0].skins = (w[0].skins || 0) + sk.pot; skinNote = '<p class="gold">' + w[0].name + ' wins ' + sk.pot + ' skin' + (sk.pot > 1 ? 's' : '') + '.</p>'; sk.pot = 1; }
      else { sk.pot++; skinNote = '<p>Hole tied, so the skin carries over: the next hole is worth ' + sk.pot + '.</p>'; }
    }
    const last = holeIdx + 1 >= C.count, rows = mp.players.slice().sort(function (a, b) { return sk ? (b.skins || 0) - (a.skins || 0) || mpToPar(a) - mpToPar(b) : mpToPar(a) - mpToPar(b); });
    const sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    showCard('<div class="sub">Hole ' + (holeIdx + 1) + ' · Par ' + hole.par + '</div><h2>' + hole.name + '</h2>' + skinNote +
      '<table><tr><th>Player</th><th class="n">This hole</th><th class="n">Total</th><th class="n">To par</th>' + (sk ? '<th class="n">Skins</th>' : '') + '</tr>' +
      rows.map(function (q) { const sc = q.scores[q.scores.length - 1]; return '<tr><td>' + q.name + '</td><td class="n ' + (sc < hole.par ? 'good' : sc > hole.par + 1 ? 'bad' : '') + '">' + sc + '</td><td class="n">' + sum(q.scores) + '</td><td class="n gold">' + fmtPar(mpToPar(q)) + '</td>' + (sk ? '<td class="n gold">' + (q.skins || 0) + '</td>' : '') + '</tr>'; }).join('') +
      '</table><div class="btns"><button class="btn primary" data-act="next">' + (last ? 'Final scores' : 'Next hole') + '</button></div>',
      { next: function () {
        if (!last) return startHole(holeIdx + 1);
        const tie = sk && rows.length > 1 && (rows[0].skins || 0) === (rows[1].skins || 0);
        showCard('<div class="sub">' + (sk ? 'Skins' : 'Multiplayer') + ' · ' + C.courses[C.current].name + '</div><h2>' + (tie ? 'Honours even' : rows[0].name + ' wins') + '</h2>' +
          (sk && sk.pot > 1 ? '<p class="dim">' + (sk.pot - 1) + ' skin' + (sk.pot > 2 ? 's were' : ' was') + ' left unclaimed at the end.</p>' : '') +
          '<table><tr><th>Player</th><th class="n">Out</th><th class="n">In</th><th class="n">Total</th><th class="n">To par</th>' + (sk ? '<th class="n">Skins</th>' : '') + '</tr>' +
          rows.map(function (q) { const o = sum(q.scores.slice(0, 9)), n = sum(q.scores.slice(9)); return '<tr><td>' + q.name + '</td><td class="n">' + o + '</td><td class="n">' + n + '</td><td class="n"><b>' + (o + n) + '</b></td><td class="n gold">' + fmtPar(mpToPar(q)) + '</td>' + (sk ? '<td class="n gold">' + (q.skins || 0) + '</td>' : '') + '</tr>'; }).join('') +
          '</table><div class="btns"><button class="btn primary" data-act="menu">Clubhouse</button></div>', { menu: showMenu });
      } });
  }
  // Party contests: three attempts each from the tee, best one counts. Long drive must finish on the fairway; closest to the pin must finish on the green.
  function startContest(type, course, players) {
    C.setCourse(course);
    let idx = 0, bestY = 0; const par3 = [];
    for (let i = 0; i < C.count; i++) { const h = C.build(i); if (h.par === 3) par3.push(i); if (h.par === 5 && h.yards > bestY) { bestY = h.yards; idx = i; } }
    if (type === 'pin') idx = par3[Math.floor(Math.random() * par3.length)];
    mp = { cur: -1, players: players, contest: { type: type, tries: 3, course: course } };
    save.round = { course: course, hole: idx, scores: [], xp: 0, mp: true }; startHole(idx);
    toast((type === 'drive' ? 'Long-drive contest' : 'Closest to the pin') + ': three attempts each. ' + mp.players[mp.cur].name + ' to play', 4000);
  }
  function contestVal(type, v) { if (v === undefined) return 'no score'; if (type === 'drive') return Math.round(v) + ' yd'; const inches = Math.round(v * 36); return inches < 12 ? inches + ' in' : Math.floor(inches / 12) + ' ft ' + (inches % 12) + ' in'; }
  function contestShot(bad, inHole) {
    state = 'pause';
    const k = mp.contest, p = mp.players[mp.cur], l = bad || C.lieAt(hole, ball.x, ball.y), drive = k.type === 'drive';
    const v = drive ? Math.hypot(ball.x, ball.y - hole.teeY) : inHole ? 0 : distPin(), ok = !bad && (drive ? l === 'fairway' : inHole || l === 'green');
    if (ok && (p.best === undefined || (drive ? v > p.best : v < p.best))) p.best = v;
    if (bad === 'water') sfx.splash();
    toast(p.name + ': ' + (ok ? contestVal(k.type, v) + (inHole ? '. A hole in one!' : drive ? ', on the fairway' : ' from the hole') : 'no good, ' + (bad === 'water' ? 'in the water' : bad === 'ob' ? 'out of bounds' : drive ? 'missed the fairway' : 'missed the green')), 2600);
    if (ok) applause(inHole);
    later(2.4, function () {
      ball.x = 0; ball.y = hole.teeY; ball.z = ground(0, hole.teeY); ball.vx = ball.vy = ball.vz = 0; lie = 'tee'; lieQ = null; trail = [];
      if (mp.players.every(function (q, i) { return (i === mp.cur ? strokes : q.strokes) >= k.tries; })) return contestEnd();
      setupShot(false); toast(mp.players[mp.cur].name + ': attempt ' + (strokes + 1) + ' of ' + k.tries, 1800);
    });
  }
  function contestEnd() {
    const k = mp.contest, drive = k.type === 'drive', inf = drive ? -1 : 1e9;
    const rows = mp.players.slice().sort(function (a, b) { const x = a.best === undefined ? inf : a.best, y = b.best === undefined ? inf : b.best; return drive ? y - x : x - y; });
    const players = mp.players.map(function (q) { return { name: q.name, fem: q.fem, scores: [] }; }), won = rows[0].best !== undefined;
    state = 'done';
    showCard('<div class="sub">' + (drive ? 'Long-drive contest' : 'Closest to the pin') + ' · ' + hole.name + ', ' + C.courses[C.current].name + '</div><h2>' + (won ? rows[0].name + ' wins' : 'Nobody troubled the scorer') + '</h2>' +
      '<table><tr><th>Player</th><th class="n">Best</th></tr>' + rows.map(function (q) { return '<tr><td>' + q.name + '</td><td class="n gold">' + contestVal(k.type, q.best) + '</td></tr>'; }).join('') + '</table>' +
      '<div class="btns"><button class="btn primary" data-act="again">Go again</button><button class="btn" data-act="menu">Clubhouse</button></div>',
      { menu: showMenu, again: function () { startContest(k.type, k.course, players); } });
  }
  function showMP() {
    let h = '<div class="sub">Multiplayer</div><h2>Two to four players, one screen</h2>' +
      '<p>Players take turns, furthest from the hole first. Everyone uses your skills and equipment. No XP or coins are awarded, and the round is not saved if you close the game.</p><div class="names" style="grid-template-columns: 1fr auto 1fr auto">';
    for (let i = 0; i < 4; i++) h += '<input class="inp" maxlength="14" placeholder="Player ' + (i + 1) + (i > 1 ? ' (optional)' : '') + '"><select class="inp"><option value="m">Man</option><option value="f">Woman</option></select>';
    h += '</div><p>Game: <select class="inp" id="mpMode"><option value="stroke">Stroke play, 18 holes</option><option value="skins">Skins, 18 holes</option><option value="drive">Long-drive contest</option><option value="pin">Closest to the pin</option><option value="fourball">Fourballs, 2 v 2 match, 18 holes</option><option value="foursomes">Foursomes, 2 v 2 match, 18 holes</option></select></p>' +
      '<p class="dim">Team matches: players 1 and 2 against players 3 and 4. Any empty places are filled by the computer at the level below.</p>' +
      '<p>Or play a 9-hole match against the computer: <select class="inp" id="aiLevel"><option value="2">Club golfer</option><option value="4">Good amateur</option><option value="6" selected>Professional</option><option value="8">Tour star</option></select> <label><input type="checkbox" id="aiOn"> play the computer</label></p><p>Choose a course to start:</p><div class="btns">' + C.courses.filter(courseOpen).map(function (c) { return '<button class="btn primary" data-act="go" data-id="' + c.index + '">' + c.name + '</button>'; }).join('') +
      '</div><div class="btns"><button class="btn" data-act="back">Back</button></div>';
    showCard(h, { back: showMenu, go: function (b) {
      const players = [], sel = document.querySelectorAll('#card .names select');
      document.querySelectorAll('#card .names input').forEach(function (el, i) { const v = el.value.trim(); if (v || i < 2) players.push({ name: v || 'Player ' + (i + 1), fem: sel[i].value === 'f', scores: [] }); });
      const course = +b.getAttribute('data-id'), mode = $('mpMode').value, L = +$('aiLevel').value;
      if ($('aiOn').checked) return startMatch({ name: { 2: 'Duff Shankley', 4: 'Chip Divot', 6: 'Tommy Fleetfoot', 8: 'Scotty Shuffler' }[L], level: L, course: course, title: 'Match play' });
      if (mode === 'drive' || mode === 'pin') return startContest(mode, course, players);
      if (mode === 'fourball' || mode === 'foursomes') {
        const fill = { 2: ['Duff Shankley', 'Hook Slicer'], 4: ['Chip Divot', 'Sandy Bunker'], 6: ['Tommy Fleetfoot', 'Ian Poultry'], 8: ['Scotty Shuffler', 'Roary McIlwrong'] }[L]; let f = 0;
        const g = [0, 1, 2, 3].map(function (i) { return players[i] ? { name: players[i].name, fem: players[i].fem } : aiGolfer(fill[f++] || 'Computer', L); });
        g.forEach(function (x, i) { x.side = i < 2 ? 0 : 1; x.scores = []; });
        const nm = function (a, b) { return a.name + ' and ' + b.name; };
        const ps = mode === 'fourball' ? g : [{ name: g[0].name + ' & ' + g[1].name, side: 0, crew: [g[0], g[1]], scores: [] }, { name: g[2].name + ' & ' + g[3].name, side: 1, crew: [g[2], g[3]], scores: [] }];
        return startTeamMatch({ players: ps, fmt: mode, len: 18, title: mode === 'fourball' ? 'Fourballs' : 'Foursomes', course: course, sideNames: [nm(g[0], g[1]), nm(g[2], g[3])] });
      }
      mp = { cur: -1, players: players };
      if (mode === 'skins') mp.skins = { pot: 1 };
      save.round = { course: course, hole: 0, scores: [], xp: 0, mp: true }; startHole(0);
    } });
  }

  // ---------- Replay ----------
  let lastShot = null, rp = null, swingS = 0, swingTop = 0;
  function startReplay(rs, onEnd, caption) {
    if (!rs || !rs.pts) rs = lastShot;                   // card buttons call this with the button itself
    if (!rs || rs.pts.length < 3) { if (onEnd) onEnd(); return; }
    closeOverlay(); state = 'replay'; rp = { t: 0, end: 0, s: rs, onEnd: onEnd }; $('hud').classList.add('hidden'); mood = null;
    shot = { putt: rs.putt, from: rs.from, aim: rs.aim, power: rs.power };
    const f = rs.from, e = rs.pts[rs.pts.length - 1], dx = e[0] - f.x, dy = e[1] - f.y, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    const px = e[0] + ux * 6 + uy * 5, py = e[1] + uy * 6 - ux * 5;      // camera beyond where the ball finishes, looking back at the shot
    camPos.x = camPosT.x = px; camPos.y = camPosT.y = py; camPos.z = camPosT.z = ground(px, py) + 2.4;
    camLook.x = camLookT.x = f.x; camLook.y = camLookT.y = f.y; camLook.z = camLookT.z = ground(f.x, f.y);
    toast(caption || 'Replay. Press Space to skip', caption ? 5000 : 2500);
  }
  function endReplay() {
    const cb = rp && rp.onEnd;
    trail = []; state = 'done'; rp = null; $('hud').classList.remove('hidden');
    if (cb) return cb();
    ball.x = hole.pin.x; ball.y = hole.pin.y; ball.z = ground(ball.x, ball.y); finishHoleAgain();
  }
  // Shot of the round: the best shot so far this round, replayed before the final card.
  let bestShot = null;
  function bestOf(score, cap) {
    if ((mp && (!mp.proam || aiTurn())) || shot.from.x === undefined || (bestShot && bestShot.score >= score)) return;
    bestShot = { score: score, cap: 'hole ' + (holeIdx + 1) + ', ' + cap, hole: holeIdx, pts: trail.concat([[ball.x, ball.y, ball.z]]), from: shot.from, aim: shot.aim, putt: shot.putt, power: shot.power };
  }
  function roundOutro() {
    const bs = bestShot; bestShot = null; lastBestCap = bs ? bs.cap : '';
    if (!bs || (mp && !mp.proam) || !save.round) return finishRound();
    hole = C.build(bs.hole); C.setup(hole, save.round.seed, save.round.tee, majorNow()); View.setHole(hole, sceneryNow(), { season: cond.s.id });
    startReplay(bs, finishRound, 'Shot of the round: ' + bs.cap + '. Press Space to skip');
  }
  function availClubs() {
    if (lie === 'green') return [PT];
    const out = [];
    CLUBS.forEach(function (c, i) {
      if (c.putter) { if (lie === 'fringe') out.push(i); return; }
      if (c.teeOnly && lie !== 'tee') return;
      out.push(i);
    });
    return out;
  }
  function fmtPar(d) { return d === 0 ? 'E' : (d > 0 ? '+' + d : String(d)); }
  function scoreName(score, par) {
    const d = score - par;
    if (score === 1) return 'Hole in one!';
    if (d <= -3) return 'Albatross!';
    if (d === -2) return 'Eagle!';
    if (d === -1) return 'Birdie';
    if (d === 0) return 'Par';
    if (d === 1) return 'Bogey';
    if (d === 2) return 'Double bogey';
    if (d === 3) return 'Triple bogey';
    return '+' + d;
  }
  const LIE_NAMES = { semi: 'First cut', tee: 'Tee', fairway: 'Fairway', rough: 'Rough', bunker: 'Bunker', green: 'Green', fringe: 'Fringe', water: 'Water', ob: 'Out of bounds', straw: 'Pine straw' };
  let toastTimer = 0;
  let toast = function (msg, ms) {
    const t = $('toast'); t.textContent = pad.on ? String(msg).replace(/Press Space/g, 'Press A') : msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  }
  function later(sec, fn) { const e = epoch; setTimeout(function () { if (e === epoch) fn(); }, sec * 1000); }

  // ---------- Camera ----------
  function ground(x, y) { return hole.heightAt(x, y); }
  // Behind the ball, low, looking down the line of the shot.
  function aimCamera(snap) {
    const d = distPin(), dx = Math.sin(aim), dy = Math.cos(aim);
    let back, up, pitch;
    if (putting) { back = 2 + d * 0.2; up = back * 0.45; pitch = 13; }
    else { const D = clamp(Math.min(d, fullCarryOf(CLUBS[club])), 15, 330); back = 7 + D * 0.04; up = back * 0.33; pitch = 7; }
    const px = ball.x - dx * back, py = ball.y - dy * back, gz = ground(ball.x, ball.y);
    camPosT.x = px; camPosT.y = py; camPosT.z = Math.max(ground(px, py) + 0.8, gz + up);
    const reach = (camPosT.z - gz) / Math.tan(pitch * DEG);
    camLookT.x = px + dx * reach; camLookT.y = py + dy * reach; camLookT.z = gz;
    if (snap) { Object.assign(camPos, camPosT); Object.assign(camLook, camLookT); }
  }
  // TV coverage: approaches cut to a camera beside the green as the ball comes down, long putts to a low camera behind the hole.
  let tvWas = false;
  function tvPlan() {
    if (!shot || (mp && mp.contest)) return;
    strokes--; const ft = forText(); strokes++;            // the stroke has already been counted by now
    const d = distPin(), toPin = Math.atan2(hole.pin.x - ball.x, hole.pin.y - ball.y), off = Math.abs(Math.atan2(Math.sin(shot.aim - toPin), Math.cos(shot.aim - toPin)));
    // Great shots get the TV camera (playtest): it cuts in only when the ball gets close to the pin (T.near yd).
    // Long putts and anything from off the green use a low camera behind the hole (T.low); longer shots a camera beside the green.
    const fl = shot.from.lie, feet = Math.round(d * 3) + ' ft' + (ft ? ' ' + ft : '');
    if (shot.putt) {         // every putt gets the low camera (playtest: the golfer was often in the way). Up to 15 yd it cuts as the ball nears the hole (40% of the putt's length out, 1 to 3 yd; never before it has rolled half a yard);
      // longer putts still cut in near the hole. Only the long or off-the-green ones get the caption, as before.
      const cap = fl !== 'green' && d >= 4 ? 'From off the green, ' + feet : d >= 15 ? feet : null;
      shot.tv = d < 15 ? { putt: true, low: true, d: d, near: clamp(d * 0.4, 1, 3), after: 0.5, label: cap } : { putt: true, low: true, d: d, near: fl !== 'green' ? 1.5 : 4.5, label: cap };
      return;
    }
    if ((d >= 5 && d <= (onMoon() ? 650 : 260) && off < 20 * DEG && fl !== 'tee') || (fl === 'tee' && hole.par === 3))
      shot.tv = { d: d, low: d < 35, near: clamp(d * 0.08, 1.5, 12),
        label: (fl === 'tee' ? 'Tee shot, ' : d < 35 ? (fl === 'bunker' ? 'From the sand, ' : 'Chip from ') : 'Approach from ') + (d < 35 ? feet : Math.round(d) + ' yd' + (ft ? ', ' + ft : '')) };
  }
  function tvStep() {
    const T = shot.tv, dp = Math.hypot(hole.pin.x - ball.x, hole.pin.y - ball.y);
    if (!T.on) {
      if (dp > T.near || (T.after && Math.hypot(ball.x - shot.from.x, ball.y - shot.from.y) < T.after) || (!T.putt && !(shot.landed || (ball.vz < 0 && ball.z - ground(ball.x, ball.y) < 6)))) return false;      // only for a ball finishing near the pin
      const ux = (hole.pin.x - shot.from.x) / T.d, uy = (hole.pin.y - shot.from.y) / T.d;
      let cx, cy, cz;
      if (T.low) { const sd = holeIdx % 2 ? 1 : -1; cx = hole.pin.x + ux * 2.4 + uy * 0.9 * sd; cy = hole.pin.y + uy * 2.4 - ux * 0.9 * sd; cz = ground(cx, cy) + 0.5; }     // a little to one side so the flagstick isn't across the line
      else {                                       // beside the green, a little past the pin, on whichever side is clear of trees
        const clear = function (x, y) { return !hole.trees.some(function (t) { return Math.hypot(x - t.x, y - t.y) < t.r + 4; }); };
        let best = null;
        [22, -22, 13, -13].forEach(function (s) { if (best) return; const x = hole.pin.x + ux * 9 - uy * s * (holeIdx % 2 ? -1 : 1), y = hole.pin.y + uy * 9 + ux * s * (holeIdx % 2 ? -1 : 1); if (clear(x, y)) best = [x, y]; });
        if (!best) best = [hole.pin.x + ux * 12, hole.pin.y + uy * 12];
        cx = best[0]; cy = best[1]; cz = Math.max(ground(cx, cy) + 5, ground(hole.pin.x, hole.pin.y) + 4);
      }
      camPosT.x = cx; camPosT.y = cy; camPosT.z = cz; Object.assign(camPos, camPosT);
      camLookT.x = ball.x; camLookT.y = ball.y; camLookT.z = ball.z; Object.assign(camLook, camLookT);
      T.on = true; tvWas = true;
    }
    camLookT.x = ball.x; camLookT.y = ball.y; camLookT.z = ball.z + (T.low ? 0 : 0.5);
    return true;
  }
  // The broadcast caption while the TV camera has the shot: who's playing and what for.
  function drawLowerThird() {
    const T = shot && shot.tv; if (!T || !T.on || !T.label || (state !== 'moving' && state !== 'pause')) return;
    const who = shot.by ? (shot.by.name === 'You' ? (save.career && save.career.pname) || 'You' : shot.by.name) : (save.career && save.round && save.round.career && save.career.pname) || 'You';
    const l1 = who.toUpperCase(), l2 = 'Hole ' + (holeIdx + 1) + ' \u00B7 ' + T.label;
    ctx.textAlign = 'left'; ctx.font = '700 13px "Segoe UI", sans-serif'; const w1 = ctx.measureText(l1).width; ctx.font = '600 16px Georgia, serif';
    const tw = Math.max(w1, ctx.measureText(l2).width) + 34, x = 24, y = H - 196;
    ctx.fillStyle = 'rgba(14,30,20,0.88)'; ctx.fillRect(x, y, tw, 54);
    ctx.fillStyle = '#e3c16a'; ctx.fillRect(x, y, 5, 54);
    ctx.font = '700 13px "Segoe UI", sans-serif'; ctx.fillText(l1, x + 18, y + 21);
    ctx.fillStyle = '#f3efe2'; ctx.font = '600 16px Georgia, serif'; ctx.fillText(l2, x + 18, y + 42);
  }
  // Follows the ball through the air from behind and above.
  // The chase camera (27 Nov, smoother at landing). In the air it sits behind the ball along its line of flight. Once the ball
  // has landed it stops copying every bounce: it turns slowly towards the ball's new direction instead of snapping (a kick off a slope
  // or a ball checking back no longer swings it round), it ignores reversals altogether, and its height follows the ground under the
  // ball rather than the bounce, so it settles instead of bobbing.
  let camDZ = 3.6;
  function chaseCamera(dt) {
    const vh = Math.hypot(ball.vx, ball.vy), gb = ground(ball.x, ball.y);
    if (vh > 1.5) {
      const nx = ball.vx / vh, ny = ball.vy / vh, dot = nx * flightDir.x + ny * flightDir.y;
      if (!shot.landed) { flightDir.x = nx; flightDir.y = ny; }
      else if (dot > -0.3) {
        const r = 1 - Math.exp(-dt * (vh > 6 ? 1.6 : 0.9)), fx = flightDir.x + (nx - flightDir.x) * r, fy = flightDir.y + (ny - flightDir.y) * r, L = Math.hypot(fx, fy) || 1;
        flightDir.x = fx / L; flightDir.y = fy / L;
      }
    }
    const zb = shot.landed ? gb : ball.z;
    camDZ += ((shot.landed ? 3.0 : 3.6) - camDZ) * (1 - Math.exp(-dt * 1.2));          // eases a little lower once it is rolling
    const px = ball.x - flightDir.x * 13, py = ball.y - flightDir.y * 13;
    camPosT.x = px; camPosT.y = py; camPosT.z = Math.max(ground(px, py) + 1.5, zb + camDZ);
    camLookT.x = ball.x + flightDir.x * 12; camLookT.y = ball.y + flightDir.y * 12; camLookT.z = shot.landed ? Math.max(gb, ball.z * 0.3 + gb * 0.7) : ball.z;
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    View.resize(W, H, save.retro ? 0.28 : (save.perf >= 1 || save.gfx === 'low' ? Math.min(DPR, 1) : DPR) * (save.perf >= 4 ? 0.6 : save.perf >= 3 ? 0.75 : 1)); $('gl').style.imageRendering = save.retro ? 'pixelated' : '';
  }

  // ---------- Round flow ----------
  function newRound(course) { save.course = course; save.round = { course: course, hole: 0, scores: [], xp: 0 }; if (C.courses[course].nine) { save.round.nine = true; save.round.start = 0; } persist(); startHole(0); }
  // Tournament dressing for the hole: bigger and fuller stands on higher tours, and a scoreboard with the live leaders.
  function proamNow() { const r = save.round, c = save.career; return !!(r && r.career && c && c.event && c.event.partner && c.event.rnd === 0); }
  function sceneryNow() {
    const r = save.round, c = save.career;
    if (mp && mp.match && mp.match.cup && c && c.cup) {
      const L = K.cupLive(c), cm = mp.match;
      return { level: 4, title: K.CUP.name, lines: [['', 'HOME', half(L.done[0]), ''], ['', 'REST OF WORLD', half(L.done[1]), ''], ['', 'PROJECTED', half(L.proj[0]) + '-' + half(L.proj[1]), ''],
        ['', 'YOUR MATCH', cm.up ? (cm.up > 0 ? '+' : '-') + Math.abs(cm.up) : 'AS', cm.played ? '' + cm.played : '-']] };
    }
    if (!r || !r.career || !c || !c.event) return null;
    const ev = K.currentEvent(c), rows = K.board(c, roundDiff(), r.scores.length, true), me = rows.find(function (x) { return x.you; });
    const th = function (x) { return x.thru === undefined ? '' : x.thru >= 18 ? 'F' : x.thru ? '' + x.thru : '-'; };
    const myName = c.pname || 'You';                // the board shows your golfer's name, picked out in gold
    const lines = rows.slice(0, 5).map(function (x) { return [x.label, x.you ? myName : x.name, fmtPar(x.tp), th(x), !!x.you]; });
    if (me && rows.indexOf(me) > 4) lines.push([me.label, myName, fmtPar(me.tp), th(me), true]);
    // crowds build through the event (20 Nov): 60% on the first day up to 120% on the last, a touch more again over the closing holes
    const prog = ev.r > 1 ? Math.min(1, c.event.rnd / (ev.r - 1)) : 1, last = ev.r > 1 && c.event.rnd >= ev.r - 1 && r.scores.length >= 15;
    return { level: c.tier + (ev.major ? 1 : 0), size: +((0.6 + 0.6 * prog) * (last ? 1.15 : 1)).toFixed(2), title: ev.n, lines: lines };
  }
  function startHole(i) {
    if (save.round && save.round.daily) {                  // the daily challenge: everything drawn here comes from the day's seed
      const R0 = Math.random; Math.random = rngOf(save.round.seed + i * 7919);
      try { return startHole0(i); } finally { Math.random = R0; }
    }
    return startHole0(i);
  }
  function startHole0(i) {
    epoch++; hMark('hole start'); warm2 = 4; hSaves = 0;
    // Pro-am day: alternate shot with your celebrity partner, one ball between you (you tee off on the odd holes, they do on the even ones).
    if (mp && mp.proam && !proamNow()) mp = null;
    if (!mp && proamNow()) {
      const pt = save.career.event.partner;
      mp = { cur: -1, proam: true, players: [{ name: 'You & ' + pt.n, crew: [{ name: 'You' }, aiGolfer(pt.n, 4)], scores: [] }] };
    }
    if (C.courses[save.round.course] && C.courses[save.round.course].secret) save.round.wx = MOON_WX;
    if (save.round.wx === undefined) { const fx = C.courses[save.round.course] && C.courses[save.round.course].fix; save.round.wx = fx && fx.wx ? fx.wx[Math.floor(Math.random() * fx.wx.length)] : pickWx(); }
    wxNow = WEATHER[save.round.wx]; if (wxShown !== save.round.wx) { View.setWeather(wxNow); wxShown = save.round.wx; }
    if (save.round.seed === undefined) save.round.seed = Math.floor(Math.random() * 1e9);
    if (!save.round.cond) drawConditions(save.round);
    const cd = save.round.cond; cond = { g: GREENS[cd[0]], f: FIRM[cd[1]], r: ROUGH[cd[2]], s: C.courses[save.round.course] && C.courses[save.round.course].secret ? MOON_SEASON : SEASONS[cd[3]] }; firmCache = {};
    if (!save.round.mp && !save.round.obj) {
      const pool = OBJ.map(function (o) { return o.id; }).sort(function () { return Math.random() - 0.5; });
      save.round.obj = pool.slice(0, 3); save.round.op = objTargets(); save.round.t = { fw: 0, gir: 0, three: 0, one: 0, pens: 0, birdies: 0, doubles: 0, longest: 0, putts: 0, par5b: 0, par3bad: 0, streak: 0, best: 0 };
    }
    { const s0 = save.round.start || 0; View.setDay((i - s0) / Math.max(1, roundEnd() - s0 - 1)); }       // 27 Nov: the sun moves on through the round (looks only)
    C.setCourse(save.round.course); holeIdx = i; hole = C.build(i); C.setup(hole, save.round.seed, save.round.tee, majorNow()); P.setGravity(hole.sid === 'moon' ? 1 / 2.2 : 1); View.setHole(hole, sceneryNow(), { season: cond.s.id });
    ball = { x: 0, y: hole.teeY, z: hole.heightAt(0, hole.teeY), vx: 0, vy: 0, vz: 0, spin: 0, tilt: 0 };
    if (mp) { if (!mp.contest) mpHonour(); mp.cur = -1; mp.players.forEach(function (p) { p.x = 0; p.y = hole.teeY; p.lie = 'tee'; p.lieQ = null; p.strokes = 0; p.done = false; p.pick = false; p.swung = false; p.turn = p.crew ? i % 2 : 0; p.hs = { putts: 0, fw: null, gir: false, drive: 0, penalties: 0, chipIn: false }; }); }
    strokes = 0; lie = 'tee'; lieQ = null; trail = []; shot = null; mood = null;
    { const sc = sceneryNow(); crowdLv = sc ? sc.level : 0; crowdSize = sc && sc.size ? sc.size : 1; }
    if (i === 0 && !save.round.scores.length) bestShot = null;
    hs = { putts: 0, fw: null, gir: false, drive: 0, penalties: 0, chipIn: false };
    const mph = Math.round(clamp(Math.abs(gauss()) * 7 + 1 + (onMoon() ? 0 : (wxNow.low ? -2 : 3) * roundProg()) + hole.style.windAdd + wxNow.windAdd + 4 * Math.min(3, save.ngp || 0) + (majorNow() ? 4 : 0), 0, 38)), dir = Math.random() * Math.PI * 2;
    wind = { mph: Math.round(mph * AID_K.wind[aid('wind')]), dir: dir, p1: Math.random() * 6.3, p2: Math.random() * 6.3, p3: Math.random() * 6.3 };       // the Difficulty page can turn the wind down
    closeOverlay(); $('hud').classList.remove('hidden');
    airNow();                                      // draws the day's air on the first hole (seeded in the daily challenge)
    { const fe = festive(); View.setFlag(fe === 'spooky' ? 0xff7a00 : 0xd8372a); if (fe) egg(fe); }
    setupShot(true);
    ambInit(); ambSet();
    toast('Hole ' + (i + 1) + ': ' + hole.name + '. Par ' + hole.par + ', ' + hole.yards + ' yards' + (hole.feat ? '. ' + hole.feat : '') + (i === 0 || wxNow.rain ? '. ' + wxNow.name : '') + (mp ? '. ' + golfer(mp.players[mp.cur]).name + ' to play' : '') + (pressure > 0.05 ? '. The pressure is on' : ''), 3600);
    if (i === 0 && (!mp || mp.proam) && !save.round.briefed) {              // first tee: what kind of day it is
      save.round.briefed = true; persist();
      showCard('<div class="sub">' + C.courses[C.current].name + ' · ' + cond.s.n + '</div><h2>On the first tee</h2>' +
        '<table><tr><td>Weather</td><td class="n">' + wxNow.name + '</td></tr>' + (airNow().t !== null ? '<tr><td>Air</td><td class="n">' + (airText() || airNow().t + '\u00B0C, no effect on carry') + '</td></tr>' : '') + '<tr><td>Greens</td><td class="n">' + cond.g.n + '</td></tr><tr><td>Fairways</td><td class="n">' + cond.f.n + '</td></tr><tr><td>Rough</td><td class="n">' + cond.r.n + '</td></tr></table>' +
        (majorNow() ? '<p class="gold">Major week: the toughest set-up of the year. Greens faster and fairways firmer than usual, the rough up, pins tucked by the trouble, more wind, and the pressure on from the first tee.</p>' : '') +
        (proamNow() ? '<p class="gold">Pro-am day. Your partner is <b>' + save.career.event.partner.n + '</b>, who ' + save.career.event.partner.line + '. It is alternate shot: one ball between you, taking turns. You tee off on the odd holes and your partner on the even ones. Your team score is your score for round one of the tournament, and it also plays for the team prize. Every pro in the field has an amateur partner today.</p>' : '') +
        objHtml(save.round) + '<p class="dim">Each objective achieved pays a bonus at the end of the round. You can check them on the pause menu.</p>' +
        '<div class="btns"><button class="btn primary" data-act="go">Tee off</button></div>', { go: closeOverlay });
    }
  }
  function aimTarget() {
    const d = distPin(), c = CLUBS[club];
    if (putting || d <= (shownCarryOf(c) + c.roll) * 1.08) return hole.pin;
    const pts = hole.centre; let best = 1e9, bi = 0, bt = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l2 = dx * dx + dy * dy;
      const t = clamp(l2 ? ((ball.x - pts[i][0]) * dx + (ball.y - pts[i][1]) * dy) / l2 : 0, 0, 1);
      const dd = Math.hypot(ball.x - pts[i][0] - dx * t, ball.y - pts[i][1] - dy * t);
      if (dd < best) { best = dd; bi = i; bt = t; }
    }
    let rem = shownCarryOf(c) + c.roll, i = bi, t = bt;
    while (i < pts.length - 1) {
      const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], len = Math.hypot(dx, dy), left = len * (1 - t);
      if (rem <= left) { const tt = t + rem / len; return { x: pts[i][0] + dx * tt, y: pts[i][1] + dy * tt }; }
      rem -= left; i++; t = 0;
    }
    return hole.pin;
  }
  function setupShot(snap) {
    View.grassAt(ball.x, ball.y);
    if (View.clearCrowd) View.clearCrowd(ball.x, ball.y, 3.5, hole.pin.x, hole.pin.y);      // spectators step back from a ball that finished among them
    if (mp) mpTurn();
    pressure = pressureNow();
    const d0 = distPin(), av = availClubs();
    const d = lie === 'green' || lie === 'fringe' ? d0 : Math.max(1, d0 + (ground(hole.pin.x, hole.pin.y) - ground(ball.x, ball.y)));      // choose the club for what the shot plays, not the flat yardage
    shotType = 'full';
    if (lie === 'green' || lie === 'fringe') club = PT;
    else {
      club = av[0];
      for (let k = av.length - 1; k >= 0; k--) {
        const c = CLUBS[av[k]];
        if (c.putter) continue;
        if (shownCarryOf(c) + c.roll >= d) { club = av[k]; break; }
      }
    }
    if (aiTurn() && lie !== 'green' && lie !== 'fringe') {       // the computer picks its own short-game shot inside wedge range; you always start on a full shot and choose for yourself
      const idx = function (id) { return CLUBS.findIndex(function (c) { return c.id === id; }); };
      if (d <= 32 && (lie === 'fairway' || lie === 'semi')) { club = idx('PW'); shotType = 'chip'; }
      else {
        shotType = 'pitch'; let found = false;
        ['LW', 'SW', 'PW'].forEach(function (id) { if (!found && fullCarryOf(CLUBS[idx(id)]) >= d * 0.97) { club = idx(id); found = true; } });
        if (!found) shotType = 'full';
      }
    }
    putting = !!CLUBS[club].putter;
    { // full power runs well past the hole on the flat, plus enough to climb whatever height there is between ball and hole on today's green speed
      const rise = Math.max(0, ground(hole.pin.x, hole.pin.y) - ground(ball.x, ball.y)), dec = surf('green').roll;
      maxPutt = Math.max(3, d * 1.5 + 1, d + 4) + rise * P.G / dec * 1.4;
      if (putting) maxPutt += (1 - FRINGE_HELP) * offGreenCost(Math.atan2(hole.pin.x - ball.x, hole.pin.y - ball.y), d);      // full power still gets through the fringe and past the hole
    }
    const t = aimTarget();
    baseRot = Math.atan2(t.x - ball.x, t.y - ball.y); aim = baseRot; aimDist = Math.hypot(t.x - ball.x, t.y - ball.y);
    state = 'aim'; meter = null; puttPath = null; trail = []; spinSet.x = spinSet.y = 0;
    aimCamera(snap || tvWas); tvWas = false; updateHUD();
    if (aiTurn()) later(1.6, aiSwing); else later(0.8, tipCheck);
  }
  // ---------- First-time tips ----------
  // A few pointers for a new player, each shown once, at the moment it is useful. Settings can bring them back.
  const TIPS = {
    swing: 'Your first swing. Press <b>Space</b> (or Swing) to start the meter, again to set the power, then a third time as the marker comes back to the <b>white line</b>. Stop it in the bright band for a pure strike: early fades or slices right, late draws or hooks left.',
    aim: 'To aim, <b>click anywhere on the course or the map</b>; the arrow keys fine-tune it. The dashed line and the ring show where the ball should land.',
    wind: 'Check the <b>wind</b>, top right: the arrow shows where it is blowing. It gusts, so it changes from one moment to the next. Aim off to allow for it.',
    club: '<b>Up and down arrows</b> change club. The gold marker on the meter shows the distance to the pin, allowing for the climb or drop to it, but not for your lie. Move the mouse over the course or the map to measure any spot.',
    short: 'Near the green, press <b>T</b> to change the shot type: a chip runs along the ground, a pitch flies higher, a flop lands softly.',
    bunker: 'In the sand: take a wedge and give it more power than the distance suggests. The <b>lie effect</b>, top right, shows roughly how much carry the sand costs; the marker does not allow for it.',
    rough: 'In the rough the ball comes out shorter and less predictably. The <b>lie effect</b>, top right, shows roughly how much carry it costs, and how the ball is sitting tells you where in that range it falls. Take a longer club or more power, or just get it back to the fairway.',
    green: 'On the green a faint grid of 3 ft squares runs from your ball towards the hole, with <b>beads</b> running along its lines. They run downhill, faster where the ground is steeper, and sit still where it is level: the lines across your putt show which way it breaks. The <b>gold dotted line</b> is the start of your read, and it grows with your Putting skill. The panel, top right, has the facts. Set the putt\'s power with the meter, just like a full swing.',
    pause: '<b>Esc</b> pauses the game. <b>How to play</b> on the main menu has the full guide. That is the last tip: enjoy your round.'
  };
  const TIP_DRIFT = 'No air on the Moon, so no wind. Instead, buried dense rock (a <b>gravity anomaly</b>) pulls the ball steadily sideways while it flies: the arrow, top right, shows which way. 10% pulls a drive about 30 yd off line. Aim off to allow for it.';
  function tip(id) {
    if (!save.tips || save.tips.done || save.tips[id] || state !== 'aim' || overlayOpen) return false;
    save.tips[id] = 1; if (Object.keys(TIPS).every(function (k) { return save.tips[k]; })) save.tips.done = 1; persist();
    $('tipT').innerHTML = padWords(id === 'wind' && onMoon() ? TIP_DRIFT : TIPS[id]); $('tip').classList.add('show'); return true;
  }
  function tipHide() { $('tip').classList.remove('show'); }
  function tipCheck() {
    if (!save.tips || save.tips.done || mp && mp.contest || $('tip').classList.contains('show')) return;
    const d = distPin();
    if (lie === 'tee' && tip('swing')) return;
    if (lie === 'tee' && tip('aim')) return;
    if (wind.mph >= 6 && !putting && tip('wind')) return;
    if (lie === 'green' && tip('green')) return;
    if (lie === 'bunker' && tip('bunker')) return;
    if (lie === 'rough' && tip('rough')) return;
    if (!putting && lie !== 'tee' && d > 45 && tip('club')) return;
    if (!putting && d <= 45 && lie !== 'bunker' && tip('short')) return;
    if (holeIdx >= 2 && tip('pause')) return;
  }
  function changeClub(dir) {
    if (state !== 'aim' || overlayOpen || aiTurn()) return;
    const av = availClubs(), k = av.indexOf(club), n = clamp(k + dir, 0, av.length - 1);
    if (n === k) return;
    club = av[n]; putting = !!CLUBS[club].putter; puttPath = null; sfx.tick();
    if (!typeOK(CLUBS[club], shotType)) shotType = 'full';
    updateHUD();
  }

  // ---------- Swing ----------
  // Fast forward (20 Nov): while a ball is moving, the swing button (or Space, or F) runs the flight and roll at FF_K times speed,
  // for your shots and the computer's. It switches off again for the next shot.
  const FF_K = 4;
  let ffK = 1, firedAt = 0, tracerT = 0, tracerOn = false;
  function toggleFF() { if (state !== 'moving' || performance.now() - firedAt < 450) return; ffK = ffK > 1 ? 1 : FF_K; ffLabel(); }
  let ffShown = '';
  function ffLabel() {
    const t = state === 'moving' ? (ffK > 1 ? 'NORMAL SPEED' : 'FAST \u25B6\uFE0E\u25B6\uFE0E') : (state === 'aim' && putting ? 'PUTT' : 'SWING');
    if (t !== ffShown) { ffShown = t; $('swingBtn').textContent = t === 'PUTT' ? 'SWING' : t; }
  }
  function action(when) {
    if (state === 'moving') return toggleFF();
    if (state === 'replay') return endReplay();
    if (aiTurn()) return;                    // the computer is playing
    if (overlayOpen) return;
    if (state === 'aim') {
      // 2 Dec: a swing cannot start until the 3D view has finished preparing the hole (the frame or two in which shaders and textures are
      // built), so that work can never land in the middle of a swing. A press in that moment is held and starts the swing as soon as it is ready.
      if (View.settled && !View.settled()) { swingWant = performance.now(); return; }
      meter = { phase: 'up', pos: ACC, power: 0, hold: 0, last: performance.now() }; state = 'swing'; sfx.tick();
    }
    else if (state === 'swing') {
      const now = performance.now();
      if (meter.stick) return;                       // a stick swing is finished with the stick
      if (now - meter.last < 180) return;            // ignore key bounce and accidental double presses
      // 3 Dec: the marker is taken to be where it really was at the moment of the press, not where the last drawn frame left it. At 60
      // frames a second the difference is nothing; on a slow computer a frame is longer than the whole sweet spot, and a press used to
      // land wherever the frame happened to be. (The key or click carries its own time; a controller button does not, so it uses now.)
      const lag = clamp(((when > 0 ? when : now) - frameT) / 1000, 0, 0.05);
      if (meter.phase === 'up') { meter.pos = Math.min(1, meter.pos + (1 - ACC) / 1.3 * lag * aidK('meter')); meter.last = now; lockPower(); }
      else if (meter.phase === 'down' && meter.hold <= 0) fire(Math.max(0, meter.pos - meterDown() * lag) - ACC);
    }
  }
  // How fast the marker comes back down the meter, in meter lengths a second.
  // 3 Dec: easier from the first swing, with less gained from each skill point and each putter. A new player had 14 thousandths of a second
  // either side of the line for a perfect full swing (under one frame of a 60 frame screen) and a maxed-out one 21; a beginner could not
  // play it. Now the meter comes down a fifth slower and the sweet spot is wider at every level, and the skills add half to two thirds of
  // what they did: full swing 26 at level 1 rising to 33 fully upgraded; putting 36 with the first putter rising to 79 (it was 20 to 84).
  // Old figures, for reference: full swing speed 1.25 less 0.4% a point, sweet spot 0.018 plus 0.0006 a point; putting speed 0.9 less 1% a
  // point, sweet spot 0.022 plus 0.001 a point, putters 0.8 to 1.75 times. Computer players are untouched. For the old feel on a
  // developed golfer, Difficulty has Sweet spot: tighter and Meter speed: faster.
  function meterDown() { const sk = play.skills; return (putting ? 0.75 * (1 - 0.005 * sk.putting) * mods(CLUBS[club]).tempo : 1.0 * (1 - 0.002 * sk.accuracy) * wearMod('tempo')) * (1 + 0.25 * pressure) * aidK('meter'); }
  // Half-width of the perfect zone on the meter for the club in hand.
  // What the next stroke is for, shown only when the shot can finish in the hole.
  function forText() {
    if (!hole || (mp && mp.contest) || (state !== 'aim' && state !== 'swing')) return '';
    const c = CLUBS[club];
    if (!putting && playsLike() > (shownCarryOf(c) + (c.roll || 0)) * 1.03) return '';
    const n = strokes + 1, d = n - hole.par;
    return n === 1 ? 'for an ace' : d <= -3 ? 'for albatross' : d === -2 ? 'for eagle' : d === -1 ? 'for birdie' : d === 0 ? 'for par' : d === 1 ? 'for bogey' : d === 2 ? 'for double bogey' : d === 3 ? 'for triple bogey' : 'for ' + d + ' over';
  }
  // The sweet spot and the meter speed by skill (20 Nov: a new career was too hard; reworked so the start is easier and each point
  // of Accuracy, or Putting for putts, both widens the sweet spot and slows the meter, ending at the old figures at 10 points).
  // Full swing: sweet spot 0.018 of the meter at 0 Accuracy to 0.024 at 10 (was 0.006 to 0.024); downswing 1.25 to 1.2 meter-lengths a
  // second (was 1.5 to 1.2). Putts: 0.022 to 0.032 (was 0.010 to 0.032); stroke 0.9 to 0.81 (was 1.08 to 0.81). Same day: it has
  // to be fun for new players, so the start is much easier and skill points and kit carry you the rest of the way to the old top end.
  function missDiv() { return putting ? (aiTurn() ? 0.07 : 0.05) : aiTurn() ? 0.05 : 0.04; }
  // ---------- Difficulty (28 Nov) ----------
  // One switch for each aid, on the Difficulty page in Settings (save.aid). The first option of each is the standard setting, which is how
  // the game has always played, so a save with nothing chosen plays exactly as before. The daily challenge ignores them all and plays on
  // the standard settings, since that is the one place scores are compared. Computer players are never affected. No effect on XP or coins.
  const AIDS = [
    { id: 'pin', n: 'Pin marker on the meter', t: 'The gold marker on the power scale for the distance to the pin.', o: [['on', 'on'], ['off', 'off']] },
    { id: 'slope', n: 'Slope help', t: 'The pin marker, the Plays figure and the landing ring allow for the climb or drop.', o: [['on', 'on'], ['off', 'off']] },
    { id: 'ring', n: 'Aim line and landing ring', t: 'Drawn on the course. The map keeps its aim line.', o: [['on', 'on'], ['line', 'line only'], ['off', 'off']] },
    { id: 'grid', n: 'Putting grid', t: 'The grid with beads that run the way the green falls.', o: [['on', 'on'], ['off', 'off']] },
    { id: 'read', n: 'Putt read', t: 'The gold line showing how a putt along your aim starts out.', o: [['on', 'on'], ['off', 'off']] },
    { id: 'wind', n: 'Wind', t: 'Changes take effect from the next hole.', o: [['full', 'full'], ['light', 'lighter'], ['calm', 'light airs']] },
    { id: 'zone', n: 'Sweet spot', t: 'The bright band you stop the marker in.', o: [['std', 'standard'], ['wide', 'wider'], ['tight', 'tighter']] },
    { id: 'meter', n: 'Meter speed', t: 'How fast the marker runs up the scale and back.', o: [['std', 'standard'], ['slow', 'slower'], ['fast', 'faster']] }
  ];
  const AID_STD = {}, AID_K = { wind: { full: 1, light: 0.6, calm: 0.25 }, zone: { std: 1, wide: 1.4, tight: 0.75 }, meter: { std: 1, slow: 0.8, fast: 1.2 } };
  AIDS.forEach(function (a) { AID_STD[a.id] = a.o[0][0]; });
  function aid(id) { const v = save.aid && save.aid[id]; return !v || (save.round && save.round.daily) ? AID_STD[id] : v; }
  function aidK(id) { return aiTurn() ? 1 : AID_K[id][aid(id)] || 1; }
  function sweet() { const sk = play.skills; return (1 - 0.1 * Math.min(3, save.ngp || 0)) * wearMod('zone') * (aiTurn() ? (putting ? (0.010 + 0.0022 * sk.putting) * mods(CLUBS[club]).zone : 0.006 + 0.0018 * sk.accuracy)      /* computer players keep the old figures, so their strength is unchanged */
      : putting ? (0.030 + 0.0006 * sk.putting) * mods(CLUBS[club]).zone : 0.026 + 0.0004 * sk.accuracy) * (1 - 0.25 * pressure) * (1 - 0.35 * overswing()) * aidK('zone'); }
  // The power zone (27 Nov; re-based 28 Nov). On a full swing the line near the top of the meter, SMOOTH of the way up the scale, is the
  // club's full carry: set the power there and the ball goes the distance the club says. Below the line the scale runs evenly from nothing
  // up to that carry. Past the line, into the red end, is going after it: up to OVER more carry at the very top (7%), but the sweet spot
  // shrinks by up to 35% and an off-centre strike turns the ball up to 50% more.
  //   (As first built on 27 Nov the END of the scale was the club's carry and the line sat at 90% of it. So a swing to the line was a 90%
  //   shot, and "overpowering" only got the ball to the club's normal distance. 28 Nov: the line should be the club's normal carry
  //   and going past it should overpower the shot at the expense of accuracy.)
  // overswing() runs 0 at the line to 1 at the top. powerShare() turns a place on the scale into a share of the club's carry, and sharePos()
  // goes the other way, for the marks under the meter. Human golfers on full swings only: computer players, putts and the shorter shot
  // types use the whole scale evenly, as they always have.
  const SMOOTH = 0.9, OVER = 0.07;
  function zoned() { return !putting && !aiTurn() && shotType === 'full'; }
  function powerShare(p) { return !zoned() ? p : p <= SMOOTH ? p / SMOOTH : 1 + OVER * (p - SMOOTH) / (1 - SMOOTH); }
  function sharePos(k) { return !zoned() ? k : k <= 1 ? k * SMOOTH : SMOOTH + (k - 1) / OVER * (1 - SMOOTH); }
  function overswing() {
    if (!zoned() || !meter || !(meter.phase === 'down' || meter.phase === 'done')) return 0;
    return clamp((meter.power - SMOOTH) / (1 - SMOOTH), 0, 1);
  }
  function lockPower() {
    meter.power = clamp((meter.pos - ACC) / (1 - ACC), 0, 1);
    if (meter.power < 0.04) { state = 'aim'; meter = null; return; }
    meter.phase = 'down'; meter.hold = 0.3; sfx.tick();
  }
  function cancelSwing() { if (state === 'swing') { state = 'aim'; meter = null; } }

  function fire(d) {
    const sk = play.skills, cl = CLUBS[club], gm = mods(cl);
    // The harsh mis-hit model is for human golfers only (16 Nov). Computer players keep the gentler original:
    // a wider meter band, the old distance and line costs, no lost spin and no shanks, tops or chunks.
    const cpu = aiTurn();
    const zone = sweet(), div = missDiv();      // full swings: a smaller miss on the meter is already a bad strike
    let err = 0; if (Math.abs(d) > zone) err = Math.sign(d) * Math.min(1, (Math.abs(d) - zone) / div);
    meter.hit = meter.pos; meter.hitErr = Math.abs(err);
    ffK = 1; firedAt = performance.now(); camDZ = 3.6;
    const wn = windNow();       // the gust at the moment of impact is the one the ball flies in
    shot = { aim: aim, power: meter.power, wind: { x: wn.x * gm.wind, y: wn.y * gm.wind }, from: { x: ball.x, y: ball.y, lie: lie, lieQ: lieQ }, club: cl, landed: false, carry: 0, err: err, putt: putting };
    strokes++; trail = []; simAcc = 0; mood = null;
    if (onMoon()) shot.pull = moonPull();
    if (mp && mp.match && mp.match.boss && aiTurn()) { shot.boss = true; shot.wind = { x: 0, y: 0 }; shot.pull = null; }       // home advantage: The Groundskeeper knows every gravity anomaly and knows every building on his course
    if (mp && mp.cur >= 0) { mp.players[mp.cur].swung = true; shot.by = golfer(mp.players[mp.cur]); }
    // a tree the ball is sitting under cannot block the shot: you are playing out from beneath its canopy
    hole.trees.forEach(function (t) { t.hit = Math.hypot(ball.x - t.x, ball.y - t.y) < t.r + 1.5; t.inLeaf = t.hitTrunk = false; t.parts = null; });
    const power = meter.power;
    if (putting) {
      if (lie === 'green') { if (!hs.putts) hs.firstPutt = distPin(); hs.putts++; }
      // your putts (16 Nov: too forgiving): a strike off the sweet spot comes up short, about 6% at a middling miss and 15% at the worst,
      // the pace varies a little more from putt to putt (less with Putting), and the line is pushed or pulled further. Computer players keep the old stroke.
      // No dice for your putts either (27 Nov): the pace comes from the strike (up to 3% weak across the sweet spot, then the mis-hit loss) and the
      // line from the face (PUTT_FACE_K degrees per meter-width off centre, 5% less a Putting point), plus the mis-hit push or pull as before.
      const am = Math.abs(err), dist = power * maxPutt * (cpu ? 1 + gauss() * 0.025 : (1 - 0.15 * Math.pow(am, 1.2)) * (1 - 0.03 * Math.min(1, (d / zone) * (d / zone))));
      const hd0 = aim, v = puttSpeed(dist, hd0);
      const hd = aim + (err * (cpu ? 4 : 6.5) * (1 - 0.04 * sk.putting) + (cpu ? gauss() * 0.5 : d * PUTT_FACE_K) * (1 - 0.05 * sk.putting)) * DEG;
      ball.vx = Math.sin(hd) * v; ball.vy = Math.cos(hd) * v; ball.vz = 0; ball.z = ground(ball.x, ball.y); ball.spin = 0; ball.tilt = 0;
      puttSound(Math.abs(err), power);
    } else {
      const rec = sk.recovery, bad = lie === 'rough' || lie === 'bunker' || lie === 'semi';
      const lf = clamp(lieNominal(lie, cl) + (bad ? gauss() * 0.05 * (1 - 0.06 * rec) : 0), 0.4, 1.02);
      // The worst strikes can go badly wrong: a shank (early, off the hosel, squirts right), a top (late, skims along the ground) or a chunk (late, heavy turf).
      const am = Math.abs(err); let dis = null;
      const tightK = lieQ && lieQ.tight && err < 0 ? 1.5 : 1;      // a bare, tight lie punishes a heavy (late) strike: more distance lost, more chunks
      if (!cpu && am >= 0.8 && Math.random() < (am - 0.75) * 1.6 * (1 - 0.04 * sk.accuracy) * tightK) dis = err > 0 ? 'shank' : Math.random() < 0.5 ? 'top' : 'chunk';
      shot.disaster = dis;
      const ty = TYPES[typeOK(cl, shotType) ? shotType : 'full'], st = stance(), launch0 = dis === 'top' ? 3 : Math.min(62, cl.launch * ty.l + ty.la + (lieQ && lieQ.la ? lieQ.la : 0));      // a fluffy lie pops it up
      // off the sweet spot costs distance as well as line: about 7% for a slight miss, 20% for a clear one, 45% for the worst strike
      const ovs = overswing(), share = powerShare(power);       // share: 1 is the club's full carry (the line on the meter), up to 1.07 in the red
      const carryT = Math.max(1.5, moonK() * cl.carry * powerFactor() * gm.carry * airNow().k * ty.c * lf * share * (1 - (cpu ? 0.14 * err * err : Math.min(0.85, 0.45 * tightK * Math.pow(Math.abs(err), 1.6)))) * (dis === 'shank' ? 0.5 : dis === 'top' ? 0.3 : dis === 'chunk' ? 0.4 : 1) * (cpu ? 1 + gauss() * 0.025 * (1 - 0.04 * sk.accuracy) : 1 - 0.02 * Math.min(1, (d / zone) * (d / zone))));      // your distance comes from the strike: up to 2% short across the sweet spot (no random scatter, 27 Nov)
      let spin = cl.spin * (0.55 + 0.45 * Math.min(1, share)) * (cl.wood ? 1 : 1 + 0.045 * sk.spin) * gm.spin * ty.s;
      // grass between club and ball kills spin: far less from rough, a little less from the first cut
      // (17 Nov: still too much spin from rough) rough cut from 0.4 to 0.25 and the first cut from 0.8 to 0.7, so balls from the rough check far less and run out
      const lieSpin = (lie === 'straw' ? 0.55 : lie === 'rough' ? (cl.wedge && shotType !== 'full' ? 0.35 : 0.12) * cond.r.spin /* short wedge shots keep more (19 Nov: a 43 yd lob from the rough ran 20 yd) */ : lie === 'semi' ? 0.5 : lie === 'bunker' ? 0.3 : 1)      /* sand between ball and face: a splash checks once and runs (19 Nov; was 0.65) */ * (lieQ ? lieQ.spin : 1);
      spin *= lieSpin;
      const mis = Math.abs(err);
      spin *= (cpu ? 1 : 1 - 0.85 * Math.pow(mis, 0.7)) * (dis === 'top' ? 0.2 : 1);           // off the sweet spot the face can't grip the ball (19 Nov: more): 37% less backspin on a slight miss, 60% middling, 85% at the worst (19 Nov, second pass), so it lands hotter and runs
      const v = P.solveSpeed(carryT, launch0, spin);
      // spin the player has dialled in: how much of it takes depends on Spin Control and the lie
      const ctrl = (0.4 + 0.06 * sk.spin) * lieSpin * gm.work * (cpu ? 1 : 1 - 0.85 * Math.pow(mis, 0.7)), sx = spinSet.x * ctrl, sy = spinSet.y * ctrl;      // and dialled-in spin barely takes on a bad strike: 37% less on a slight miss, 60% middling, 85% at the worst (was 70%)
      spin *= 1 + (sy > 0 ? 0.9 : 0.55) * sy;      // dialled spin (19 Nov: it made very little difference): backspin up to 0.9 times its share, topspin 0.55 (both were 0.45)
      const lieDisp = (wxNow.rain ? wearMod('wet') : 1) * (lie === 'straw' ? 1.3 - 0.03 * rec : lie === 'rough' ? (1.75 - 0.05 * rec) * cond.r.disp : lie === 'semi' ? 1.2 : lie === 'bunker' ? 2.2 - 0.07 * rec : 1) * (lieQ ? lieQ.disp : 1);
      const sens = cl.sens * (ty === TYPES.full ? 1 : 0.6);      // short swings are easier to keep straight
      // Strike physics, not dice (27 Nov: in golf a ball goes left because of the face and path at impact, not luck). For human golfers
      // there is no random spread: where you stop the meter sets the face and path. Dead centre flies dead straight; early of centre opens the
      // face (starts right and fades), late closes it (starts left and draws), in proportion to how far off centre, even inside the sweet spot.
      // Outside the sweet spot the mis-hit costs (err) add on top as before. How much a given miss turns the ball (FACE_K degrees per meter-width)
      // grows with swing speed (longSpread(): the driver 280, 8 iron and shorter 156) and shrinks with Accuracy (3.5% a point for the driver,
      // 5% for irons, 6.5% on the irons' curve), the lie, short swings and kit, as the old spread did. Computer players keep their random model.
      const longK = cpu ? 0 : longSpread(cl);
      const sigBase = 2.9 * (1 - 0.05 * sk.accuracy), curveBase = 3 * (1 - 0.065 * sk.accuracy);      // computer players
      const faceK = (1 - longK) * FACE_K * 0.557 * (1 - 0.05 * sk.accuracy) + longK * FACE_K * (1 - 0.035 * sk.accuracy);
      const pathK = (1 - longK) * FACE_K * 0.577 * (1 - 0.065 * sk.accuracy) + longK * FACE_K * (1 - 0.035 * sk.accuracy);
      const sig = sigBase * lieDisp * (0.6 + 0.4 * sens) * gm.disp;
      const face = cpu ? gauss() * sig : d * faceK * lieDisp * (0.6 + 0.4 * sens) * gm.disp * (1 + 0.5 * ovs), path = cpu ? gauss() * curveBase : d * pathK * (1 + 0.5 * ovs);
      // sloping stance: ball above the feet pulls and draws it left, below pushes and fades it right; uphill adds height, downhill takes it off
      const hd = aim + (face + err * (cpu ? 5 : 8) * sens * lieDisp * gm.disp + (dis === 'shank' ? 38 + Math.random() * 12 : 0) - sx * 2.4 - st.c * 25) * DEG, la = clamp(launch0 + (sy > 0 ? 1.5 : 2.5) * sy + st.a * 55, 3, 64) * DEG;
      ball.vx = Math.sin(hd) * v * Math.cos(la); ball.vy = Math.cos(hd) * v * Math.cos(la); ball.vz = v * Math.sin(la);
      ball.z = ground(ball.x, ball.y) + 0.02; ball.spin = spin;
      ball.sbk = lie === 'bunker' ? 0 : { LW: 1, SW: 1, PW: 0.8, '9I': 0.4, '8I': 0.15 }[cl.id] || 0;      // nothing spins back out of sand      // how far this club can make a ball spin back (Physics.bounce)
      flightDir.x = Math.sin(hd); flightDir.y = Math.cos(hd); ball.sdx = flightDir.x; ball.sdy = flightDir.y;
      ball.tilt = clamp((err * (cpu ? 30 : 45) * sens * lieDisp + path + sx * 17 * (0.5 + 0.5 * cl.sens) - st.c * 140 + (lieQ && lieQ.mud ? (Math.random() < 0.5 ? -9 : 9) : 0)) * DEG, -0.7, 0.7);
      strikeSound(cl, lie, Math.abs(err), Math.min(1, share), dis);
      if (lie === 'bunker') View.mark('splash', shot.from.x, shot.from.y, aim);
      else if (!cl.wood && share > 0.3 && (lie === 'fairway' || lie === 'semi' || lie === 'rough')) View.mark('divot', shot.from.x, shot.from.y, aim);
    }
    const a = Math.abs(err);
    if (a === 0) { shot.pure = true; pureFx = performance.now(); }
    shot.quality = shot.disaster ? { shank: 'Shanked it!', top: 'Topped it!', chunk: 'Chunked it!' }[shot.disaster] : a === 0 ? (putting || Math.abs(d) < zone * 0.35 ? 'Perfect strike' : d > 0 ? 'Pure, a touch of fade' : 'Pure, a touch of draw') : a < 0.3 ? 'Good strike' : putting ? (err > 0 ? 'Pushed it' : 'Pulled it')
      : a < 0.7 ? (err > 0 ? 'Fade' : 'Draw') : (err > 0 ? 'Sliced it' : 'Hooked it');
    tvPlan(); hMark('strike');
    state = 'moving'; meter.phase = 'done'; updateHUD();
    toast(shot.quality, 1500);            // feedback the moment the ball is struck
  }

  // ---------- Simulation ----------
  // ---------- Trees ----------
  // Shapes match what is drawn: a trunk, and one or two foliage masses (ellipsoids for broadleaf trees and palm crowns, cones for pines).
  function treeParts(t) {
    if (t.parts) return t.parts;
    if (t.lm) return (t.parts = { leaves: [], tr: 2.6, top: t.gh + 6.5, dense: 1, under: false });      // the Apollo lunar module by the clubhouse
    if (t.rock) return (t.parts = { leaves: [], tr: t.r * 0.85, top: t.gh + t.r * 0.8, dense: 1, under: false });      // a boulder (matches the rock drawn in moonBase)
    if (hole.style.moon) {                   // moon base buildings are solid; each kind has its own footprint and height (matches moonBase in view3d.js)
      const k = Math.floor(t.tone * 5), r = t.r, D = [[r * 0.92, r * 0.85], [r * 1.05, r * 1.1], [r * 0.6, t.h + r * 0.5], [0.45, t.h], [r * 1.0, 3.3]][k];
      return (t.parts = { leaves: [], tr: D[0], top: t.gh + D[1], dense: 1, under: k === 4 || k === 3 });      // a ball can roll under a solar array and past a mast
    }
    if (t.bush) return (t.parts = { leaves: [{ e: 1, x: t.x, y: t.y, z: t.gh + t.h * 0.45, rx: t.r * 0.9, rz: t.h * 0.55 }], tr: 0, top: t.gh - 5, dense: 1.25 });      // azaleas and gorse: dense and low
    const st = hole.style, kind = st.tree, yaw = t.tone * 6.28, thin = st.leafy && cond.s.id === 'winter' ? 0.72 : 1, f = 0.9, P = [];
    if (kind === 'palm') {
      P.push({ e: 1, x: t.x, y: t.y, z: t.gh + t.h * 0.93, rx: t.r * 1.25 * f, rz: t.h * 0.07 + 0.4 });
      P.push({ e: 1, x: t.x, y: t.y, z: t.gh + t.h * 0.99, rx: t.r * 0.6 * f, rz: t.h * 0.07 + 0.3 });
    } else if (kind === 'pine') {
      P.push({ c: 1, x: t.x, y: t.y, z0: t.gh + t.h * 0.18, H: t.h * 0.55, R: t.r * f });
      P.push({ c: 1, x: t.x, y: t.y, z0: t.gh + t.h * 0.5, H: t.h * 0.5, R: t.r * 0.68 * f });
    } else {
      P.push({ e: 1, x: t.x, y: t.y, z: t.gh + t.h * 0.6, rx: t.r * thin * f, rz: t.h * 0.4 * thin * f });
      P.push({ e: 1, x: t.x + Math.cos(yaw) * t.r * 0.35, y: t.y - Math.sin(yaw) * t.r * 0.35, z: t.gh + t.h * 0.82, rx: t.r * 0.62 * thin * f, rz: t.h * 0.2 * thin * f });
    }
    const trunkR = kind === 'palm' ? 0.28 : Math.max(0.1, t.r * 0.09)      /* the drawn trunk's base (view3d.js); was 0.22 and 0.075, a little inside it */, trunkTop = t.gh - 0.3 + (kind === 'palm' ? t.h * 0.95 : t.h * 0.5);
    return (t.parts = { leaves: P, tr: trunkR, top: trunkTop, dense: kind === 'pine' ? 1.3 : kind === 'palm' ? 0.6 : st.leafy && cond.s.id === 'winter' ? 0.55 : 1 });
  }
  function inLeaves(p, x, y, z) {
    const dx = x - p.x, dy = y - p.y;
    if (p.e) { const q = (dx * dx + dy * dy) / (p.rx * p.rx) + (z - p.z) * (z - p.z) / (p.rz * p.rz); return q < 1; }
    const k = (z - p.z0) / p.H; if (k < 0 || k > 1) return false; const R = p.R * (1 - k); return dx * dx + dy * dy < R * R;
  }
  const TREE_SAY = { through: 'Straight through the leaves', clip: 'Clipped the branches', down: 'Knocked down by the branches', trunk: 'Off the trunk!' };
  function treeStep(px0, py0) {
    for (let i = 0; i < hole.trees.length; i++) {
      const t = hole.trees[i], dx0 = ball.x - t.x, dy0 = ball.y - t.y;
      if (dx0 * dx0 + dy0 * dy0 > (t.r * 1.4 + 2) * (t.r * 1.4 + 2) || ball.z > t.gh + t.h + 1) continue;
      const tp = treeParts(t);
      // the trunk is solid: find the closest approach of this step's path to the trunk's centre
      if (!t.hitTrunk && ball.z < tp.top && ball.z > t.gh - 0.3) {
        const sx = ball.x - px0, sy = ball.y - py0, l2 = sx * sx + sy * sy || 1e-9, u = Math.max(0, Math.min(1, ((t.x - px0) * sx + (t.y - py0) * sy) / l2));
        const cx = px0 + sx * u - t.x, cy = py0 + sy * u - t.y, d = Math.hypot(cx, cy), rr = tp.tr + 0.04;
        if (d < rr) {
          const nx = d > 1e-6 ? cx / d : -sx / Math.sqrt(l2), ny = d > 1e-6 ? cy / d : -sy / Math.sqrt(l2), vn = ball.vx * nx + ball.vy * ny;
          ball.x = t.x + nx * (rr + 0.02); ball.y = t.y + ny * (rr + 0.02);
          if (vn < 0) {
            const e = 0.35 + Math.random() * 0.2, k = 0.7;
            ball.vx = (ball.vx - (1 + e) * vn * nx) * k; ball.vy = (ball.vy - (1 + e) * vn * ny) * k;
            turnBall((Math.random() - 0.5) * 0.5, 1);
            ball.vz *= 0.5; ball.spin *= 0.3; ball.tilt = 0;
          }
          t.hitTrunk = true;
          if (t.rock) { sample('stone', 0.6); toast('Off a boulder!', 1600); comm('structure'); }
          else if (onMoon()) { sample('metal', 0.6); tone(620, 0.4, 'triangle', 0.05, 560); burst({ dur: 0.08, type: 'highpass', f: 2500, vol: 0.2 }); toast(t.lm ? 'Clang! Off the lunar module' : t.club ? 'Off the clubhouse!' : 'Clang! Off the moon base', 1600); comm('structure'); }
          else { sfx.trunk(); toast(TREE_SAY.trunk, 1600); comm('tree'); }
          treeEgg();
          continue;
        }
      }
      if (t.hit || t.inLeaf) continue;                 // one roll of the dice per tree per shot
      if (!tp.leaves.some(function (p) { return inLeaves(p, ball.x, ball.y, ball.z); })) continue;
      t.inLeaf = true;
      const sp = Math.hypot(ball.vx, ball.vy, ball.vz), x = Math.random() * tp.dense + (sp > 60 ? -0.12 : sp < 25 ? 0.15 : 0);
      sfx.rustle(Math.min(1.4, 0.4 + sp / 60));
      let res;
      if (x < 0.38) {                                    // threads through, a little slower and slightly off line
        res = 'through'; turnBall((Math.random() - 0.5) * 0.14, 0.88 + Math.random() * 0.08); ball.vz *= 0.9;
      } else if (x < 0.72) {                             // catches branches: slowed and knocked off line
        res = 'clip'; turnBall((Math.random() - 0.5) * 0.7, 0.45 + Math.random() * 0.25); ball.vz = ball.vz * 0.5 - Math.random() * 2; ball.spin *= 0.5; ball.tilt *= 0.3;
      } else {                                           // swallowed and dropped
        res = 'down'; turnBall((Math.random() - 0.5) * 1.6, 0.06 + Math.random() * 0.12); ball.vz = Math.min(ball.vz, 0) * 0.3 - Math.random(); ball.spin = 0; ball.tilt = 0; comm('tree'); treeEgg();
      }
      toast(TREE_SAY[res], 1500);
    }
  }
  // The ground's unit normal at a point, from the terrain height either side (27 Nov: bounces now follow the slope; Physics.bounce()).
  // Measured over 0.4 yd, so a bounce reads the slope the ball lands on rather than tiny bumps.
  function groundNormal(x, y) {
    const e = 0.4, gx = (ground(x + e, y) - ground(x - e, y)) / (2 * e), gy = (ground(x, y + e) - ground(x, y - e)) / (2 * e), L = Math.hypot(gx, gy, 1);
    return { x: -gx / L, y: -gy / L, z: 1 / L };
  }
  // Wind strengthens with height (27 Nov): the wind shown is the speed 10 yd up, as a flag on a pole reads it; near the ground the grass and
  // trees slow it, and higher up it blows harder (a power law, exponent 0.16). So a punch at head height feels about 70% of it and a drive
  // at the top of its flight, 30 yd up, about 120%. Clamped to 50% and 140%. The Moon has no air, so nothing changes there.
  function windAt(h) { return clamp(Math.pow(Math.max(0.3, h) / 10, 0.16), 0.5, 1.4); }
  function turnBall(a, k) { const c = Math.cos(a), s2 = Math.sin(a), vx = ball.vx, vy = ball.vy; ball.vx = (c * vx - s2 * vy) * k; ball.vy = (s2 * vx + c * vy) * k; }
  function simStep(dt) {
    if (shot.cupAnim) return cupStep();
    const g0 = ground(ball.x, ball.y);
    if (ball.z > g0 + 1e-4 || ball.vz > 0) {
      const px0 = ball.x, py0 = ball.y, pz0 = ball.z;
      { const wk = windAt(ball.z - g0); P.stepFlight(ball, { x: shot.wind.x * wk, y: shot.wind.y * wk }, dt); }
      if (shot.pull) { ball.vx += shot.pull.x * dt; ball.vy += shot.pull.y * dt; }
      if (!shot.boss) treeStep(px0, py0); pinStep(px0, py0);
      { const sr = shot.putt ? null : solidStep(px0, py0, pz0); if (sr === 'ob') return hazard('ob'); if (sr && sr.relief) return obstructionRelief(sr.relief); }
      shot.air = (shot.air || 0) + dt; if (shot.air > 25) return obstructionRelief(null);      // a ball somehow kept aloft: never leave it in limbo
      if (!shot.putt && !shot.birdHit && ball.z - ground(ball.x, ball.y) > 4 && View.birdHit(ball.x, ball.y, ball.z)) {
        shot.birdHit = true; ball.vx *= 0.45; ball.vy *= 0.45; ball.vz = Math.min(ball.vz, 0) - 2; vox({ f0: 1700, f1: 900, dur: 0.35, form: 1800, Q: 2, vol: 0.03, type: 'triangle', a: 0.01 }); egg('bird');
      }
      const gh = ground(ball.x, ball.y);
      if (ball.z <= gh) {
        ball.z = gh;
        { const ex = ball.x - hole.pin.x, ey = ball.y - hole.pin.y;         // came down in the hole itself: the cup decides (a dunk, or out off the back wall)
          if (ex * ex + ey * ey < HOLE_R * HOLE_R) { const sp = Math.hypot(ball.vx, ball.vy); ballDir = { x: ball.vx / (sp || 1), y: ball.vy / (sp || 1) };
            if (!shot.landed) { shot.landed = true; shot.carry = Math.hypot(ball.x - shot.from.x, ball.y - shot.from.y); }
            cupPass({ x: ex, y: ey }, ball.vz, 0, 0); return; } }
        const l = C.lieAt(hole, ball.x, ball.y);
        if (!shot.landed) { shot.landed = true; shot.carry = Math.hypot(ball.x - shot.from.x, ball.y - shot.from.y);
          if (l === 'green' || l === 'fringe' || l === 'bunker') View.mark(l === 'bunker' ? 'plug' : 'pitch', ball.x, ball.y, Math.atan2(ball.vx, ball.vy), -ball.vz / 20); }
        if (l === 'water') {                    // a low, fast ball skims off the surface of a lake, like a flat stone
          const vh = Math.hypot(ball.vx, ball.vy), sn = hole.streamAt ? hole.streamAt(ball.x, ball.y) : null;
          if (!onMoon() && !(sn && sn.d <= 0) && vh > 18 && -ball.vz < vh * 0.36 && (shot.skims || 0) < 4) {
            shot.skims = (shot.skims || 0) + 1; ball.vz = Math.abs(ball.vz) * 0.5 + 1.2; ball.vx *= 0.7; ball.vy *= 0.7; ball.z = gh + 0.01;
            burst({ dur: 0.25, type: 'bandpass', f: 900, Q: 0.7, vol: 0.12, a: 0.01 }); return;
          }
        }
        if (l === 'water' || l === 'ob') return hazard(l);
        if (ball.vz > 0) ball.vz = 0;
        { const sf = surf(l);            // The Groundskeeper lands it soft: he has had a thousand years to learn these greens
          const vi = Math.abs(ball.vz) + 0.15 * Math.hypot(ball.vx, ball.vy);
          P.bounce(ball, shot.boss && !shot.putt ? { e: sf.e * 0.45, f: sf.f * 0.5, roll: sf.roll, spin: sf.spin * 1.5 } : sf, l === 'green', groundNormal(ball.x, ball.y)); landSound(l, vi); }
      }
    } else {
      ball.z = g0; ball.vz = 0;
      const l = C.lieAt(hole, ball.x, ball.y);
      if (l === 'water' || l === 'ob') return hazard(l);
      const rx0 = ball.x, ry0 = ball.y;
      const stopped = P.stepRoll(ball, shot.putt ? puttSurf(l) : surf(l), rollSlope(ball.x, ball.y, l), dt);      // a putt is struck rolling: no skid drag
      if (!shot.boss) baseRoll(); if (!hole.style.moon) solidRoll();
      ball.z = ground(ball.x, ball.y);
      const dh = Math.hypot(ball.x - hole.pin.x, ball.y - hole.pin.y);
      if (shot.cupOut && dh > HOLE_R + BALL_R) shot.cupOut = false;      // clear of the hole: a later pass (rolling back down a slope) gets its own go
      if (!shot.cupOut) { const e = rimEntry(rx0, ry0);
        if (e) { const sp = Math.hypot(ball.vx, ball.vy); ballDir = { x: ball.vx / (sp || 1), y: ball.vy / (sp || 1) }; cupPass(e, 0, 0, sp); return; } }
      if (stopped) { if (dh < CUP_R) return holed(); rest(); }
    }
  }
  // ---------- Solid scenery ----------
  // 19 Nov: spectators, grandstands, scoreboards, bridges, the clubhouse, cars, the starter's hut, sheep and stone walls are solid.
  // View.solids() gives yaw-turned boxes fitted round them. In flight the step is swept in short pieces so a fast ball can't pass through
  // a thin rail; the face it came through decides the bounce. A ball that lands on a roof or deck bounces and is nudged off the nearest
  // edge (nothing comes to rest up there); one that lands on top of anything standing out of bounds is out of bounds.
  const SOLID_E = { fan: 0.12, sheep: 0.15, car: 0.45, board: 0.4, stand: 0.35, house: 0.4, hut: 0.35, bridge: 0.4, wall: 0.35 };
  const SOLID_SAY = { fan: 'Fore! Off a spectator', sheep: 'Off a sheep!', car: 'Clang! Into the car park', board: 'Off the scoreboard', stand: 'Into the grandstand', house: 'Off the clubhouse!', hut: 'Off the starter\'s hut', bridge: 'Off the bridge', wall: 'Off the wall' };
  const SOLID_EGG = { fan: 'fan', sheep: 'sheep', car: 'car', house: 'house', stand: 'stand', board: 'stand', bridge: 'bridge' };
  function solidLocal(sd, x, y) { const dx = x - sd.x, dy = y - sd.y; return [dx * sd.c + dy * sd.s, -dx * sd.s + dy * sd.c]; }
  function solidIn(sd, x, y, z) {
    if (z > sd.z1 + BALL_R || z < sd.z0 - BALL_R) return false;
    const l = solidLocal(sd, x, y); return Math.abs(l[0]) < sd.hu + BALL_R && Math.abs(l[1]) < sd.hv + BALL_R;
  }
  function solidFx(sd) {
    shot.solidHit = shot.solidHit || {};
    if (shot.solidHit[sd.id]) return; shot.solidHit[sd.id] = true;
    const k = sd.k;
    if (k === 'fan') { sample('punch', 0.6); vox({ f0: 430, f1: 250, dur: 0.28, form: 900, Q: 3, vol: 0.06, type: 'sawtooth', a: 0.01, t: 0.05 }); if (crowdLv >= 1) groan(); }
    else if (k === 'sheep') { sample('soft', 0.6); vox({ f0: 310, f1: 285, dur: 0.6, form: 1150, Q: 4, vol: 0.05, type: 'sawtooth', a: 0.03, vib: 7, vd: 0.06, t: 0.1 }); }
    else if (k === 'car') { if (!sample('metalHeavy', 0.7)) { tone(880, 0.35, 'triangle', 0.08, 820); tone(1760, 0.25, 'square', 0.025); } }
    else if (k === 'board') sample('plate', 0.7);
    else if (k === 'stand') sample('plateHeavy', 0.7);
    else if (k === 'house' || k === 'wall' || (k === 'bridge' && hole.style.stone)) sample('stone', 0.75);
    else if (k === 'bridge' || k === 'hut') sample('woodHeavy', 0.7);
    else sfx.trunk();
    if (!shot.solidSaid) { shot.solidSaid = true; toast(SOLID_SAY[k] || 'Off the ' + k, 1700); if (SOLID_EGG[k]) egg(SOLID_EGG[k]); }
  }
  function solidStep(px0, py0, pz0) {
    const S = View.solids ? View.solids() : null; if (!S || !S.list.length) return null;
    const a = S.near(ball.x, ball.y), b = S.near(px0, py0); if (!a && !b) return null;
    const set = a && b && a !== b ? a.concat(b) : (a || b);
    const L = Math.hypot(ball.x - px0, ball.y - py0, ball.z - pz0), n = Math.max(1, Math.ceil(L / 0.08));
    for (let j = 1; j <= n; j++) {
      const t = j / n, x = px0 + (ball.x - px0) * t, y = py0 + (ball.y - py0) * t, z = pz0 + (ball.z - pz0) * t;
      for (let i = 0; i < set.length; i++) {
        const sd = set[i]; if (Math.abs(x - sd.x) > sd.r + 0.2 || Math.abs(y - sd.y) > sd.r + 0.2 || !solidIn(sd, x, y, z)) continue;
        // which face it came through, from where it was a piece earlier
        const t0 = (j - 1) / n, x0 = px0 + (ball.x - px0) * t0, y0 = py0 + (ball.y - py0) * t0, z0 = pz0 + (ball.z - pz0) * t0, l0 = solidLocal(sd, x0, y0), l = solidLocal(sd, x, y);
        let nx = 0, ny = 0, nz = 0;
        if (z0 >= sd.z1 + BALL_R - 1e-6) { nz = 1; ball.x = x; ball.y = y; ball.z = sd.z1 + BALL_R + 0.005; }
        else {
          const ou = Math.abs(l0[0]) - (sd.hu + BALL_R), ov = Math.abs(l0[1]) - (sd.hv + BALL_R);
          if (ou >= ov) { const su = l0[0] < 0 ? -1 : 1; nx = su * sd.c; ny = su * sd.s; const u = su * (sd.hu + BALL_R + 0.005); ball.x = sd.x + u * sd.c - l[1] * sd.s; ball.y = sd.y + u * sd.s + l[1] * sd.c; }
          else { const sv = l0[1] < 0 ? -1 : 1; nx = -sv * sd.s; ny = sv * sd.c; const v = sv * (sd.hv + BALL_R + 0.005); ball.x = sd.x + l[0] * sd.c - v * sd.s; ball.y = sd.y + l[0] * sd.s + v * sd.c; }
          ball.z = z;
        }
        const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz, e = SOLID_E[sd.k] || 0.35, soft = sd.k === 'fan' || sd.k === 'sheep';
        if (vn < 0) {
          ball.vx -= (1 + e) * vn * nx; ball.vy -= (1 + e) * vn * ny; ball.vz -= (1 + e) * vn * nz;
          const kt = soft ? 0.3 : 0.75; ball.vx *= kt; ball.vy *= kt; if (!nz) ball.vz *= soft ? 0.3 : 0.8;
        }
        ball.spin *= 0.4; ball.tilt = 0;
        solidFx(sd);
        if (nz) {
          if (C.lieAt(hole, ball.x, ball.y) === 'ob') return 'ob';         // up on something standing out of bounds
          if (sd.k === 'stand') return { relief: sd };                     // landed in the seats: free relief, as for any grandstand
          if (ball.vz < 1.5) {                                              // nothing comes to rest on a roof or a deck: off the nearest edge
            const lu = solidLocal(sd, ball.x, ball.y), byU = sd.hu - Math.abs(lu[0]) < sd.hv - Math.abs(lu[1]), sg = byU ? (lu[0] < 0 ? -1 : 1) : (lu[1] < 0 ? -1 : 1);
            const dx = byU ? sg * sd.c : -sg * sd.s, dy = byU ? sg * sd.s : sg * sd.c, sp = Math.max(2.5, Math.hypot(ball.vx, ball.vy) * 0.6);
            ball.vx = dx * sp; ball.vy = dy * sp; ball.vz = 1.2;
          }
        }
        return 'hit';
      }
    }
    return null;
  }
  // A rolling ball meets something standing on the ground: it bumps off (bridges excepted, so a ball can still run onto one).
  function solidRoll() {
    const S = View.solids ? View.solids() : null; if (!S || !S.list.length) return;
    const set = S.near(ball.x, ball.y); if (!set) return;
    for (let i = 0; i < set.length; i++) {
      const sd = set[i]; if (sd.k === 'bridge' || sd.z0 > ball.z + 0.25 || sd.z1 < ball.z) continue;
      const l = solidLocal(sd, ball.x, ball.y), pu = sd.hu + BALL_R - Math.abs(l[0]), pv = sd.hv + BALL_R - Math.abs(l[1]);
      if (pu <= 0 || pv <= 0) continue;
      let nx, ny;
      if (pu < pv) { const su = l[0] < 0 ? -1 : 1; nx = su * sd.c; ny = su * sd.s; ball.x += nx * (pu + 0.005); ball.y += ny * (pu + 0.005); }
      else { const sv = l[1] < 0 ? -1 : 1; nx = -sv * sd.s; ny = sv * sd.c; ball.x += nx * (pv + 0.005); ball.y += ny * (pv + 0.005); }
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) { ball.vx = (ball.vx - 1.4 * vn * nx) * 0.5; ball.vy = (ball.vy - 1.4 * vn * ny) * 0.5; }
      if (Math.hypot(ball.vx, ball.vy) > 0.6) solidFx(sd);
    }
  }
  // A rolling ball meets a tree trunk or a moon base building: it bumps off and never comes to rest inside one. (Before 19 Nov only the
  // Moon's buildings did this; on Earth a rolling ball passed straight through the foot of a tree.)
  function baseRoll() {
    for (let i = 0; i < hole.trees.length; i++) {
      const t = hole.trees[i], dx = ball.x - t.x, dy = ball.y - t.y, d = Math.hypot(dx, dy); if (d > t.r * 1.1 + 0.5) continue;
      const tp = treeParts(t); if (tp.under || d >= tp.tr + 0.02) continue;
      const nx = d > 1e-6 ? dx / d : 1, ny = d > 1e-6 ? dy / d : 0, vn = ball.vx * nx + ball.vy * ny;
      ball.x = t.x + nx * (tp.tr + 0.02); ball.y = t.y + ny * (tp.tr + 0.02);
      if (vn < -1 && !t.hitTrunk && (t.rock || !onMoon())) { t.hitTrunk = true; if (t.rock) { sample('stone', 0.5); toast('Off a boulder!', 1600); } else { sfx.trunk(); toast(TREE_SAY.trunk, 1600); } }
      if (vn < 0) { ball.vx = (ball.vx - 1.4 * vn * nx) * 0.5; ball.vy = (ball.vy - 1.4 * vn * ny) * 0.5; }
    }
  }
  function hazard(type) {
    if (mp && mp.contest) return contestShot(type);
    state = 'pause'; strokes++; hs.penalties++;
    const sn = type === 'water' && hole.streamAt ? hole.streamAt(ball.x, ball.y) : null, canyon = !!(sn && sn.d <= 0.5 && (sn.s.kind === 'canyon' || sn.s.kind === 'ravine')), ravine = canyon && sn.s.kind === 'ravine';
    if (type === 'water' && !canyon && !onMoon()) { sfx.splash(); const t = save.round && save.round.t; if (t) { t.wet = (t.wet || 0) + 1; if (t.wet >= 5) egg('fish'); } }
    comm(onMoon() && type === 'water' ? 'crater' : ravine ? 'ravine' : canyon ? 'canyon' : type); if (onMoon() && type === 'water') { burst({ dur: 0.5, type: 'lowpass', f: 300, vol: 0.3, a: 0.01 }); const t = save.round && save.round.t; if (t && !canyon) { t.wet = (t.wet || 0) + 1; if (t.wet >= 5) egg('fish'); } } setMood('despair'); if (crowdLv >= 1) groan();
    const entry = type === 'water' ? entryPoint() : null;
    toast((onMoon() && type === 'water' ? (canyon ? 'Down a rille.' : 'Into a bottomless pit.') : ravine ? 'Down in the ravine.' : canyon ? 'Lost in the canyon.' : type === 'water' ? 'In the water.' : 'Out of bounds.') + ' One stroke penalty' + (entry ? '' : ', replaying from the same spot'), 2800);
    later(1.6, function () {
      if (strokes >= hole.par + 5) return finishHole(strokes + 1, true);
      if (matchConcede()) return;
      if (entry) return relief(onMoon() ? (canyon ? 'Down a rille' : 'In a pit') : ravine ? 'In the ravine' : canyon ? 'In the canyon' : 'In the water', entry.x, entry.y, 0.5);
      placeBall(shot.from.x, shot.from.y, shot.from.lie, shot.from.lieQ);
    });
  }
  // ---------- Relief under the Rules ----------
  // A penalty area gives three choices for one stroke: drop within two club-lengths of where the ball last crossed the edge, no nearer the hole;
  // drop back on the line from the hole through that point; or play again from where you were. Out of bounds is always stroke and distance.
  function placeBall(x, y, l, q) {
    ball.x = x; ball.y = y; ball.z = ground(x, y); ball.vx = ball.vy = ball.vz = 0; lie = l || C.lieAt(hole, x, y); lieQ = q || null; trail = [];
    setupShot(false);
  }
  function entryPoint() {                       // where the ball last crossed into the hazard, from its path on this shot
    const wet = function (p) { return C.lieAt(hole, p[0], p[1]) === 'water'; };
    for (let k = trail.length - 1; k > 0; k--) {
      if (wet(trail[k - 1])) continue;
      let a = trail[k - 1], b = trail[k];
      for (let n = 0; n < 10; n++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (wet(m)) b = m; else a = m; }
      return { x: a[0], y: a[1] };
    }
    return null;
  }
  const DROP_OK = { fairway: 1, semi: 1, rough: 1, straw: 1, fringe: 1, green: 1, tee: 1 };
  function canDrop(x, y, flat) {
    if (!DROP_OK[C.lieAt(hole, x, y)]) return false;
    if (flat) { const sl = C.slopeAt(hole, x, y); if (Math.hypot(sl.x, sl.y) / P.G > flat) return false; }      // off the bank: a stance you can play from
    const sn = hole.streamAt(x, y); if (sn && sn.d < (sn.s.kind === 'canyon' || sn.s.kind === 'ravine' ? 5.5 : 0.7)) return false;      // off the bank, and well back from a canyon's edge
    return [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(function (o) { return C.lieAt(hole, x + o[0], y + o[1]) !== 'water'; });
  }
  // Free relief from a grandstand (20 Nov: a ball got stuck in a stand). Under the Rules a grandstand is a temporary immovable
  // obstruction: no penalty, drop at the nearest spot clear of it, no nearer the hole. Searched outward from the ball over level-ish
  // playable ground (rough, fairway and so on), keeping 2 yd clear of every solid box. Also the safety net for a ball kept aloft too long.
  function obstructionRelief(sd) {
    const S = View.solids ? View.solids() : null, d0 = Math.hypot(ball.x - hole.pin.x, ball.y - hole.pin.y) - (sd ? sd.r : 0);
    const clearOf = function (x, y) { const set = S && S.near(x, y); return !set || !set.some(function (q) { const l = solidLocal(q, x, y); return q.k !== 'fan' && Math.abs(l[0]) < q.hu + 2 && Math.abs(l[1]) < q.hv + 2; }); };
    let spot = null;
    for (let r = 1; r <= 60 && !spot; r += 0.75) for (let a = 0; a < 6.28 && !spot; a += 0.15) {
      const x = ball.x + Math.cos(a) * r, y = ball.y + Math.sin(a) * r;
      if (Math.hypot(x - hole.pin.x, y - hole.pin.y) < d0 || !canDrop(x, y, 0.14) || !clearOf(x, y)) continue;
      spot = [x, y];
    }
    if (!spot) spot = [shot.from.x, shot.from.y];
    ball.x = spot[0]; ball.y = spot[1]; ball.z = ground(ball.x, ball.y); ball.vx = ball.vy = ball.vz = 0; ball.spin = 0;
    toast(sd ? 'In the grandstand: free drop' : 'Free drop', 2400);
    return rest();
  }
  function dropNear(ex, ey, minR, maxR) {       // the nearest spot you may drop on, no nearer the hole
    // 19 Nov: the nearest spot was often on the hazard's bank, well above or below the feet, punishing the shot twice. So look first for
    // ground no steeper than 8%, out to 6 yd beyond the usual distance, then 14%, and only then anywhere.
    const d0 = Math.hypot(ex - hole.pin.x, ey - hole.pin.y);
    const pass = function (flat, r1) {
      for (let r = minR; r <= r1; r += 0.4) {
        let best = null;
        for (let a = 0; a < 6.28; a += 0.2) {
          const x = ex + Math.cos(a) * r, y = ey + Math.sin(a) * r, d = Math.hypot(x - hole.pin.x, y - hole.pin.y);
          if (d < d0 || !canDrop(x, y, flat)) continue;
          if (!best || d < best.d) best = { x: x, y: y, d: d };
        }
        if (best) return best;
      }
      return null;
    };
    return pass(0.08, maxR + 6) || pass(0.14, maxR + 6) || pass(0, maxR);
  }
  function dropBack(ex, ey, minT) {                   // straight back from the hole through the reference point: the first fairway within 60 yards, or else the first dry ground
    const dx = ex - hole.pin.x, dy = ey - hole.pin.y, l = Math.hypot(dx, dy) || 1; let any = null, steep = null;
    for (let t = minT || 3; t <= 90; t++) {
      const x = ex + dx / l * t, y = ey + dy / l * t, li = C.lieAt(hole, x, y);
      if (li === 'ob') break;
      if (!canDrop(x, y)) continue;
      if (!canDrop(x, y, 0.1)) { if (!steep) steep = { x: x, y: y }; continue; }      // prefer a level-ish stance; a bank only if nothing else
      if (!any) any = { x: x, y: y };
      if (li === 'fairway' && t <= 60) return { x: x, y: y };
    }
    return any || steep;
  }
  // kind: heading for the card. (ex, ey): the reference point. The stroke has already been added unless onTake is given (unplayable ball), which adds it on choosing.
  function relief(kind, ex, ey, minR, onTake, cancel) {
    const canyonEdge = (function () { const sn = hole.streamAt(ex, ey); return sn && (sn.s.kind === 'canyon' || sn.s.kind === 'ravine'); })();
    const near = dropNear(ex, ey, minR, canyonEdge ? 9 : 2.6), back = dropBack(ex, ey, onTake ? 8 : 3), prev = shot && shot.from.x !== undefined ? shot.from : null;
    const opts = [];
    const desc = function (x, y, l) { const d = Math.hypot(x - hole.pin.x, y - hole.pin.y); return (d < 30 ? Math.round(d * 3) + ' ft' : Math.round(d) + ' yd') + ' to the pin, ' + (LIE_NAMES[l || C.lieAt(hole, x, y)] || '').toLowerCase(); };
    if (near) opts.push({ id: 'near', t: canyonEdge ? 'Drop on the nearest safe ground' : 'Drop within two club-lengths', d: desc(near.x, near.y), go: function () { placeBall(near.x, near.y); } });
    if (back && (!near || Math.hypot(back.x - near.x, back.y - near.y) > 4)) opts.push({ id: 'back', t: 'Drop back on the line', d: desc(back.x, back.y), go: function () { placeBall(back.x, back.y); } });
    if (prev) opts.push({ id: 'prev', t: 'Play again from where you were', d: desc(prev.x, prev.y, prev.lie), go: function () { placeBall(prev.x, prev.y, prev.lie, prev.lieQ); } });
    if (!opts.length) { if (cancel) cancel(); return; }
    const take = function (o) { closeOverlay(); if (onTake) onTake(); o.go(); };
    if (aiTurn() || opts.length === 1 && !cancel) return take(opts[0]);
    const acts = {}; opts.forEach(function (o) { acts[o.id] = function () { take(o); }; });
    if (cancel) acts.cancel = cancel;
    showCard('<div class="sub">' + kind + ' · one stroke penalty</div><h2>Choose your relief</h2>' +
      '<p class="dim">No option may leave you nearer the hole than ' + (onTake ? 'where the ball lies' : 'the point where the ball went in') + '.</p>' +
      '<table>' + opts.map(function (o) { return '<tr><td><b>' + o.t + '</b><div class="dim">' + o.d + '</div></td><td class="n"><button class="btn primary" data-act="' + o.id + '">Choose</button></td></tr>'; }).join('') + '</table>' +
      (cancel ? '<div class="btns"><button class="btn" data-act="cancel">Cancel, play it as it lies</button></div>' : ''), acts);
  }
  function unplayable() {
    if (state !== 'aim' || aiTurn() || (mp && mp.contest)) return closeOverlay();
    relief('Unplayable ball', ball.x, ball.y, 1.2, function () { strokes++; hs.penalties++; }, closeOverlay);
  }
  function rest() {
    state = 'pause';
    lie = C.lieAt(hole, ball.x, ball.y); lieQ = drawLie(lie); if (lie === 'bunker') hs.sand = true;
    const total = Math.hypot(ball.x - shot.from.x, ball.y - shot.from.y), d = distPin();
    if (!mp || !mp.contest) { if (shot.skims) egg('skim'); if (shot.from.lie === 'tee' && !shot.putt && total < 10) egg('whiff'); }
    if (strokes === 1 && hole.par >= 4) {
      hs.fw = lie === 'fairway' || lie === 'green' || lie === 'fringe';
      if (shot.club.id === 'DR' && hs.fw && !onMoon() && !aiTurn()) hs.drive = Math.round(total);        // low-gravity drives stay out of the records
      if (shot.club.id === 'DR' && !onMoon() && !aiTurn()) hs.drv = Math.round(total);                    // every drive, for the driving average
    }
    if (lie === 'green' && strokes <= hole.par - 2) { if (!hs.gir && !shot.putt) hs.prox = d * 3; hs.gir = true; }      // how close the approach finished (feet)
    if (mp && mp.contest) return contestShot(null);
    const left = d < 12 ? Math.round(d * 3) + ' ft' : Math.round(d) + ' yd';
    const fromD = shot.from.x === undefined ? 0 : Math.hypot(shot.from.x - hole.pin.x, shot.from.y - hole.pin.y), drive = shot.from.lie === 'tee' && hole.par >= 4;
    let key;
    if (shot.putt) {
      if (d > 0.5) key = fromD <= 2 ? 'missShort' : d <= 0.8 ? 'lagGood' : d > 2.5 ? 'lagBad' : null;
      if (key === 'missShort') { setMood('despair'); groan(); }
      else if (d > 0.5 && d <= 1.1 && fromD >= 3) ooh();
    } else {
      key = lie === 'green' ? (d <= 2 ? 'stiff' : d <= 9 ? 'onGreen' : 'onFar') : lie === 'fairway' ? (drive ? (total >= 250 ? 'driveLong' : 'driveOk') : 'fairway') : lie;
      if (key === 'stiff' || key === 'driveLong') { setMood('twirl'); applause(1); }
      // candidates for shot of the round
      if (lie === 'green' && fromD >= 40) bestOf(fromD / (d + 1), CLUBS[club].name + ' from ' + Math.round(fromD) + ' yd to ' + Math.max(1, Math.round(d * 3)) + ' ft');
      else if (drive && lie === 'fairway' && total > 200) bestOf((total - 200) * 0.5, 'a ' + Math.round(total) + ' yd drive');
    }
    if (key) comm(key);
    if (shot.putt) toast(left + ' left', 2200);
    else toast('Carry ' + Math.round(shot.carry) + ' yd, total ' + Math.round(total) + ' yd. ' + LIE_NAMES[lie] + ', ' + left + ' to the pin', 3000);
    updateHUD();
    later(1.1, function () {
      if (lie === 'green' && d <= 0.5) {
        strokes++; hs.putts++; shot = { putt: true, from: { lie: 'green' } };
        toast('Tap-in', 1200); return holed();
      }
      if (strokes >= hole.par + 5) return finishHole(strokes + 1, true);
      if (matchConcede()) return;
      setupShot(false);
    });
  }
  function holed() {
    state = 'done'; shot.cupAnim = null; ball.x = hole.pin.x + (ball.x - hole.pin.x) * 0.3; ball.y = hole.pin.y + (ball.y - hole.pin.y) * 0.3; ball.z = ground(hole.pin.x, hole.pin.y) - CUP_DEPTH; ball.vx = ball.vy = ball.vz = 0;      // at rest in the bottom of the cup
    if (!shot.putt || shot.from.lie !== 'green') hs.chipIn = true;
    if (shot.from.x !== undefined) lastShot = { pts: trail.concat([[ball.x, ball.y, ball.z]]), from: shot.from, aim: shot.aim, putt: shot.putt, power: shot.power };
    sfx.cup(); updateHUD();
    if (mp && mp.contest) return contestShot(null, true);
    {
      const fromD = shot.from.x === undefined ? 0 : Math.hypot(shot.from.x - hole.pin.x, shot.from.y - hole.pin.y), df = strokes - hole.par;
      const key = strokes === 1 ? 'ace' : df <= -3 ? 'albatross' : hs.chipIn && df <= 0 ? (shot.putt ? 'puttIn' : 'chipIn') : shot.putt && fromD >= 7 && df <= 0 ? 'bomb' : df === -2 ? 'eagle' : df === -1 ? 'birdie' : df === 0 ? 'par' : df === 1 ? 'bogey' : 'double';
      comm(key); mood = null;
      if (strokes === 1 && hole.par === 4) egg('condor');
      if (shot.putt && shot.from.lie === 'green' && fromD >= 100 / 3) egg('longputt');
      if (df <= -2 && save.round) { if (save.round.lastEagle === holeIdx - 1) egg('eagles'); save.round.lastEagle = holeIdx; }
      if (hs.putts >= 4 && hs.firstPutt !== undefined && hs.firstPutt < 2) egg('yips');
      if (new Date().getHours() < 4) egg('owl');
      applause(strokes === 1 || df <= -3 ? 3 : df === -2 || key === 'chipIn' || key === 'puttIn' || key === 'bomb' ? 2 : df === -1 ? 1.2 : df === 0 ? 0.5 : 0.2);
      if (df <= -1 || key === 'bomb' || key === 'chipIn' || key === 'puttIn') setMood('pump'); else if (df >= 2) setMood('despair');
      if (shot.from.x !== undefined) { if (!shot.putt || shot.from.lie !== 'green') bestOf(60 + fromD, 'holed from ' + Math.round(fromD) + ' yd'); else if (fromD >= 4) bestOf(35 + fromD * 3, 'a ' + Math.round(fromD * 3) + ' ft putt'); }
    }
    if (strokes <= hole.par) applause(strokes < hole.par);
    if (pressure > 0.3 && shot.putt && shot.from.x !== undefined && Math.hypot(shot.from.x - hole.pin.x, shot.from.y - hole.pin.y) >= 5) grant('clutch');
    later(1.0, function () { finishHole(strokes, false); });
  }

  function finishHole(score, pickedUp) {
    state = 'done';
    if (mp) return mpFinishHole(score, pickedUp);
    const par = hole.par, diff = score - par, st = save.stats, r = save.round;
    const items = [['Hole completed', 20]];
    if (!pickedUp) {
      if (score === 1) items.push(['Hole in one', 500]);
      else if (diff <= -3) items.push(['Albatross', 250]);
      else if (diff === -2) items.push(['Eagle', 150]);
      else if (diff === -1) items.push(['Birdie', 80]);
      else if (diff === 0) items.push(['Par', 45]);
      else if (diff === 1) items.push(['Bogey', 20]);
      else if (diff === 2) items.push(['Double bogey', 8]);
      if (hs.fw) items.push(['Fairway hit', 10]);
      if (hs.gir) items.push(['Green in regulation', 15]);
      if (hs.putts === 1) items.push(['One-putt', 10]);
      if (hs.drive >= 250) items.push(['Long drive, ' + hs.drive + ' yd', 10]);
      if (hs.chipIn && score > 1) items.push(['Holed from off the green', 40]);
      if (hs.penalties === 0) items.push(['No penalty strokes', 5]);
    }
    if (!r.career) items.forEach(function (x) { x[1] = Math.round(x[1] * 0.1); });      // free play is practice: a tenth of the XP, no coins
    const xp = items.reduce(function (s, x) { return s + x[1]; }, 0);
    st.holes++; st.strokes += score; st.putts += hs.putts;
    if (hole.par >= 4) { st.fwTry++; if (hs.fw) st.fwHit++; }
    // Shot stats (27 Nov): driving average, approach proximity, scrambling, sand saves and three-putts, kept for the Records screen
    if (hs.drv) { st.drvSum = (st.drvSum || 0) + hs.drv; st.drvN = (st.drvN || 0) + 1; }
    if (hs.prox != null) { st.proxSum = (st.proxSum || 0) + hs.prox; st.proxN = (st.proxN || 0) + 1; }
    if (!hs.gir && !pickedUp) { st.scrTry = (st.scrTry || 0) + 1; if (score <= par) st.scr = (st.scr || 0) + 1; }
    if (hs.sand && !pickedUp) { st.sandTry = (st.sandTry || 0) + 1; if (score <= par) st.sandSave = (st.sandSave || 0) + 1; }
    if (hs.putts >= 3) st.threePutt = (st.threePutt || 0) + 1;
    if (hs.gir) { st.girPutts = (st.girPutts || 0) + hs.putts; }
    if (hs.gir) st.gir++;
    if (!pickedUp) { if (score === 1) st.hio++; if (diff <= -2) st.eagles++; else if (diff === -1) st.birdies++; else if (diff === 0) st.pars++; }
    if (hs.drive > st.longest) st.longest = hs.drive;
    if (r.t) {
      const t = r.t; if (hs.fw) t.fw++; if (hs.gir) t.gir++; if (hs.putts >= 3) t.three++; if (hs.putts === 1) t.one++;
      t.pens += hs.penalties; t.putts += hs.putts; t.longest = Math.max(t.longest, hs.drive);
      if (!pickedUp && diff <= -1) { t.birdies++; t.streak++; t.best = Math.max(t.best, t.streak); if (par === 5) t.par5b++; } else t.streak = 0;
      if (pickedUp || diff >= 2) t.doubles++; if (par === 3 && (pickedUp || diff > 0)) t.par3bad++;
      if (t.best >= 3) grant('streak3');
    }
    if (!pickedUp && hs.sand && diff <= 0) grant('sandsave');
    if (!pickedUp && diff <= -3 && score > 1) grant('albatross');
    r.scores.push(score); r.hole = holeIdx + 1; r.xp += xp;
    const coins = 0;                                      // coins come only from prize money, sponsors and challenges
    achCheckHole(score, diff, pickedUp);
    if (!pickedUp) { st.rec = st.rec || {}; const rc = st.rec[r.course] = st.rec[r.course] || { holes: [] }; if (rc.holes[holeIdx] == null || score < rc.holes[holeIdx]) rc.holes[holeIdx] = score; }
    const ups = addXp(xp); addCoins(coins); persist(); updateHUD();
    if (ups) sfx.level();
    let boardLine = '', proLine = '';
    if (r.career && save.career && save.career.event) {
      const rows = K.board(save.career, roundDiff(), r.scores.length, true), me = rows.find(function (x) { return x.you; }), top = rows[0];
      if (proamNow()) {                            // alternate shot: the team score is your round score
        const pa = r.pa = r.pa || { tp: 0 }; pa.tp = roundDiff();
        proLine = '<p>Pro-am: alternate shot with ' + save.career.event.partner.n + '. Team score ' + fmtPar(pa.tp) + '.</p>';
      }
      boardLine = '<p>Leaderboard after ' + r.scores.length + ': <b class="gold">' + me.label + '</b> of ' + rows.length + (top.you ? ', leading at ' + fmtPar(me.tp) : ', ' + (me.tp - top.tp) + ' behind ' + top.name + ' (' + fmtPar(top.tp) + ')') + '.</p>';
      boardLine += '<div class="btns"><button class="btn" data-act="liveboard">Leaderboard</button></div>';
    }
    const last = holeIdx + 1 >= roundEnd();
    const cls = diff < 0 ? 'good' : diff > 1 ? 'bad' : '';
    showCard(
      '<div class="sub">Hole ' + (holeIdx + 1) + ' · Par ' + par + '</div>' +
      '<h2 class="' + cls + '">' + (pickedUp ? 'Picked up' : scoreName(score, par)) + '</h2>' +
      '<p>' + score + ' strokes' + (pickedUp ? ' (stroke limit reached)' : '') + ', ' + hs.putts + ' putt' + (hs.putts === 1 ? '' : 's') + '. Round: ' + fmtPar(roundDiff()) + ' after ' + r.scores.length + '.</p>' +
      '<table>' + items.map(function (x) { return '<tr><td>' + x[0] + '</td><td class="n gold">+' + x[1] + ' XP</td></tr>'; }).join('') +
      '<tr><td><b>Total</b></td><td class="n gold"><b>+' + xp + ' XP' + (coins ? ' · +' + coins + ' coins' : '') + '</b></td></tr></table>' + (r.career ? '' : '<p class="dim">Free play is practice: a tenth of the usual XP and no coins.</p>') + boardLine + proLine + achHtml() +
      (ups ? '<p class="gold">Level up! You are now level ' + save.level + ' and have ' + save.points + ' skill point' + (save.points === 1 ? '' : 's') + ' to spend.</p>' : '') +
      '<div class="btns"><button class="btn primary" data-act="next">' + (last ? 'Finish round' : 'Next hole') + '</button>' +
      '<button class="btn" data-act="skills">Skills' + (save.points ? '<span class="badge">' + save.points + '</span>' : '') + '</button>' +
      (!pickedUp && lastShot ? '<button class="btn" data-act="replay">Replay shot</button>' : '') + '</div>',
      { replay: startReplay, next: function () { if (last) roundOutro(); else startHole(holeIdx + 1); },
        skills: function () { showSkills(function () { finishHoleAgain(); }); } });
    lastHoleCard = { html: $('card').innerHTML, last: last };
  }
  let lastHoleCard = null;
  function finishHoleAgain() {
    const last = lastHoleCard.last;
    showCard(lastHoleCard.html, { next: function () { if (last) roundOutro(); else startHole(holeIdx + 1); }, skills: function () { showSkills(finishHoleAgain); }, replay: startReplay });
    const b = document.querySelector('#card [data-act="skills"]');
    if (b) b.innerHTML = 'Skills' + (save.points ? '<span class="badge">' + save.points + '</span>' : '');
  }
  function roundDiff() {
    let d = 0; save.round.scores.forEach(function (s, i) { d += s - C.build(i + (save.round.start || 0)).par; }); return d;
  }
  // ---------- Round card ----------
  // A picture of the round to save and share: course, date, score, the card itself and the shot of the round.
  let shareInfo = null, lastBestCap = '';
  function shareBtn() { return shareInfo ? '<button class="btn" data-act="sharecard">Save round card</button>' : ''; }
  function saveShareCard() {
    const I = shareInfo; if (!I) return;
    try {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 630; const g = c.getContext('2d');
      const bg = g.createLinearGradient(0, 0, 0, 630); bg.addColorStop(0, '#1d4a2a'); bg.addColorStop(1, '#0f2a18'); g.fillStyle = bg; g.fillRect(0, 0, 1200, 630);
      for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)'; g.fillRect(i * 100, 0, 100, 630); }
      g.strokeStyle = '#e3c16a'; g.lineWidth = 4; g.strokeRect(18, 18, 1164, 594);
      g.fillStyle = '#e3c16a'; g.font = '700 22px Georgia, serif'; g.textAlign = 'left'; g.fillText('OBVIOUSLY YOU’RE NOT A GOLFER', 56, 76);
      g.fillStyle = 'rgba(243,239,226,0.75)'; g.font = '18px "Segoe UI", sans-serif'; g.fillText(I.kind, 56, 106);
      g.fillStyle = '#f3efe2'; g.font = '700 46px Georgia, serif'; g.fillText(I.course, 56, 176);
      g.font = '20px "Segoe UI", sans-serif'; g.fillStyle = 'rgba(243,239,226,0.8)'; g.fillText(I.sub, 56, 212);
      g.textAlign = 'right'; g.fillStyle = '#f3efe2'; g.font = '700 120px Georgia, serif'; g.fillText(String(I.total), 1140, 190);
      g.fillStyle = '#e3c16a'; g.font = '700 40px Georgia, serif'; g.fillText(fmtPar(I.diff) === 'E' ? 'Level par' : fmtPar(I.diff), 1140, 240);
      // the scorecard: circles for birdies, squares for bogeys
      const n = I.scores.length, cw = Math.min(56, 1088 / n), x0 = 56 + (1088 - cw * n) / 2, y0 = 300;
      g.textAlign = 'center';
      I.scores.forEach(function (s, k) {
        const x = x0 + cw * k + cw / 2, p = I.pars[k];
        g.fillStyle = 'rgba(243,239,226,0.55)'; g.font = '15px "Segoe UI", sans-serif'; g.fillText(String(I.first + k + 1), x, y0);
        g.fillText('par ' + p, x, y0 + 22);
        g.fillStyle = '#f3efe2'; g.font = '700 26px "Segoe UI", sans-serif'; g.fillText(String(s), x, y0 + 66);
        g.strokeStyle = s < p ? '#e3c16a' : 'rgba(243,239,226,0.6)'; g.lineWidth = 2;
        if (s < p) { g.beginPath(); g.arc(x, y0 + 57, 18, 0, 6.3); g.stroke(); if (s < p - 1) { g.beginPath(); g.arc(x, y0 + 57, 23, 0, 6.3); g.stroke(); } }
        else if (s > p) { g.strokeRect(x - 17, y0 + 40, 34, 34); if (s > p + 1) g.strokeRect(x - 22, y0 + 35, 44, 44); }
      });
      g.textAlign = 'left'; g.fillStyle = 'rgba(243,239,226,0.85)'; g.font = '20px "Segoe UI", sans-serif';
      if (I.stats) g.fillText(I.stats, 56, 450);
      if (I.best) { g.fillStyle = '#e3c16a'; g.font = 'italic 22px Georgia, serif'; g.fillText('Shot of the round: ' + I.best, 56, 492); }
      g.fillStyle = 'rgba(243,239,226,0.6)'; g.font = '17px "Segoe UI", sans-serif'; g.fillText(I.who, 56, 580);
      g.textAlign = 'right'; g.fillText('Obviously You’re Not A Golfer · free to play in your browser', 1144, 580);
      const a = document.createElement('a'); a.download = 'not-a-golfer-' + I.file + '.png'; a.href = c.toDataURL('image/png'); document.body.appendChild(a); a.click(); a.remove();
      toastCard('Round card saved as ' + a.download + '.');
    } catch (e) { toastCard('Your browser would not save the picture.'); }
  }
  function setShare(r, total, diff, kind, first) {
    const pars = r.scores.map(function (s, i) { return C.build(i + first).par; }), d = new Date(), t = r.t || {};
    const ds = d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getFullYear();
    shareInfo = { kind: kind, course: C.courses[r.course].name, sub: ds + ' · ' + (WEATHER[r.wx] ? WEATHER[r.wx].name.split(':')[0] : '') + (cond && cond.s ? ' · ' + cond.s.n : ''),
      total: total, diff: diff, scores: r.scores.slice(), pars: pars, first: first, best: lastBestCap,
      stats: (t.putts ? t.putts + ' putts · ' : '') + (t.fw !== undefined ? t.fw + ' fairways · ' : '') + (t.gir !== undefined ? t.gir + ' greens in regulation' : ''),
      who: (save.career && save.career.pname) || 'Level ' + save.level + ' ' + rank(), file: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
  }

  // ---------- Daily challenge ----------
  // Nine holes chosen by the date: the same course, holes, weather, set-up, pins, tees and wind for everyone that day,
  // so scores can be compared. Scored as free play.
  function dayKey() { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  function rngOf(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function dailyOf(key) {
    const r = rngOf(key * 7 + 12345), course = Math.floor(r() * C.courses.filter(function (c) { return !c.secret; }).length), start = r() < 0.5 ? 0 : 9, seed = Math.floor(r() * 1e9);
    let x = r() * 100, wx = 0; for (let i = 0; i < WEATHER.length; i++) { x -= WEATHER[i].w; if (x < 0) { wx = i; break; } }
    return { key: key, course: course, start: start, seed: seed, wx: wx };
  }
  function dayText(key) { return (key % 100) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Math.floor(key / 100) % 100 - 1] + ' ' + Math.floor(key / 10000); }
  function parOf(course, start, n) { const was = C.current; C.setCourse(course); let p = 0; for (let i = start; i < start + n; i++) p += C.build(i).par; C.setCourse(was); return p; }
  function roundEnd() { const r = save.round; return r && (r.daily || r.nine) ? (r.start || 0) + 9 : C.count; }
  function showDaily() {
    const D = dailyOf(dayKey()), name = C.courses[D.course].name, par = parOf(D.course, D.start, 9), mine = (save.daily || {})[D.key];
    showCard('<div class="sub">Daily challenge · ' + dayText(D.key) + '</div><h2>' + (D.start ? 'Back' : 'Front') + ' nine at ' + name + '</h2>' +
      '<p>Par ' + par + '. ' + WEATHER[D.wx].name + '. Everyone who plays today gets the same holes, weather, course set-up, pins, tees and wind, so you can compare scores with friends. A new challenge every day; play it as often as you like, and your best counts.</p>' +
      (mine ? '<p class="gold">Your best today: ' + mine.best + ' (' + fmtPar(mine.best - par) + '), from ' + mine.n + ' attempt' + (mine.n === 1 ? '' : 's') + '.</p>' : '') +
      '<div class="btns"><button class="btn primary" data-act="go">Play today\'s challenge</button>' + (mine ? '<button class="btn" data-act="copy">Copy my score to share</button>' : '') + '<button class="btn" data-act="back">Back</button></div>',
      { back: showMenu, copy: function () { copyText(dailyText(D, mine.best, mine.card)); }, go: function (b) {
        if (save.round && save.round.career && save.round.hole < C.count) return toastCard('Finish your tournament round first.');
        if (save.round && !save.round.daily && save.round.hole < C.count && !b.getAttribute('data-sure')) { b.setAttribute('data-sure', '1'); return toastCard('This abandons your free-play round in progress. Click again to go ahead.'); }
        save.round = { course: D.course, hole: D.start, start: D.start, scores: [], xp: 0, daily: D.key, seed: D.seed, wx: D.wx, tee: 15, obj: [],
          t: { fw: 0, gir: 0, three: 0, one: 0, pens: 0, birdies: 0, doubles: 0, longest: 0, putts: 0, par5b: 0, par3bad: 0, streak: 0, best: 0 } };
        persist(); startHole(D.start);
      } });
  }
  function dailyText(D, total, card) {
    const par = parOf(D.course, D.start, 9);
    return 'Obviously You’re Not A Golfer daily challenge, ' + dayText(D.key) + '\n' + C.courses[D.course].name + ', ' + (D.start ? 'back' : 'front') + ' nine: ' + total + ' (' + fmtPar(total - par) + ')' + (card ? '\n' + card : '');
  }
  function copyText(s) {
    const done = function () { toastCard('Copied. Paste it wherever you like.'); };
    try { navigator.clipboard.writeText(s).then(done, fallback); } catch (e) { fallback(); }
    function fallback() { const t = document.createElement('textarea'); t.value = s; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (e) { toastCard(s); } t.remove(); }
  }
  function dailyFinish(r) {
    const D = dailyOf(r.daily), total = r.scores.reduce(function (a, b) { return a + b; }, 0), par = parOf(r.course, r.start, 9), diff = total - par;
    const card = r.scores.map(function (s, i) { const p = C.build(i + r.start).par; return s < p - 1 ? 'O' : s < p ? 'o' : s > p + 1 ? '#' : s > p ? '+' : '-'; }).join('');
    if (save.career && save.career.age && total <= save.career.age) egg('age');
    save.daily = save.daily || {}; const prev = save.daily[r.daily], best = !prev || total < prev.best;
    save.daily[r.daily] = { best: best ? total : prev.best, card: best ? card : prev.card, n: (prev ? prev.n : 0) + 1 };
    const keys = Object.keys(save.daily).sort(); while (keys.length > 60) delete save.daily[keys.shift()];
    setShare(r, total, diff, 'Daily challenge · ' + (r.start ? 'back' : 'front') + ' nine', r.start);
    const xp = 40, ups = addXp(xp), scores = r.scores.slice();
    save.round = null; persist(); if (ups) sfx.level();
    let hd = '<tr><th>Hole</th>', pr = '<tr><td>Par</td>', sc = '<tr><td>Score</td>';
    scores.forEach(function (s, j) { const p = C.build(j + r.start).par; hd += '<th class="n">' + (j + r.start + 1) + '</th>'; pr += '<td class="n">' + p + '</td>'; sc += '<td class="n ' + (s < p ? 'good' : s > p ? 'bad' : '') + '">' + s + '</td>'; });
    const mine = save.daily[r.daily];
    showCard('<div class="sub">Daily challenge · ' + dayText(r.daily) + ' · ' + C.courses[r.course].name + '</div><h2>' + total + ' <span class="dim">(' + fmtPar(diff) + ')</span></h2>' +
      '<table>' + hd + '<th class="n">Total</th></tr>' + pr + '<td class="n">' + par + '</td></tr>' + sc + '<td class="n"><b>' + total + '</b></td></tr></table>' +
      '<p>' + (best ? (prev ? '<b class="gold">A new best for today.</b>' : 'Your score for today.') : 'Your best today is still ' + mine.best + '.') + ' Come back tomorrow for a new challenge. +' + xp + ' XP.</p>' +
      '<p class="dim">The share code is a line of symbols, one per hole: O eagle or better, o birdie, - par, + bogey, # double or worse.</p>' +
      (ups ? '<p class="gold">Level up! Now level ' + save.level + '.</p>' : '') +
      '<div class="btns"><button class="btn primary" data-act="menu">Clubhouse</button><button class="btn" data-act="copy">Copy score to share</button>' + shareBtn() + '<button class="btn" data-act="again">Play it again</button></div>',
      { menu: showMenu, sharecard: saveShareCard, copy: function () { copyText(dailyText(D, total, card)); }, again: showDaily });
  }
  function finishRound() {
    if (save.round && save.round.daily) return dailyFinish(save.round);
    const r = save.round, st = save.stats, total = r.scores.reduce(function (a, b) { return a + b; }, 0), diff = total - r.scores.reduce(function (a, b, i) { return a + C.build(i + (r.start || 0)).par; }, 0), full18 = r.scores.length === 18;
    const items = [['Round completed', 100]];
    if (diff < 0) items.push(['Under par', 150]);
    st.bestBy = st.bestBy || {};
    const cb = st.bestBy[r.course]; if (cb === undefined || cb === null || total < cb) st.bestBy[r.course] = total;
    const best = full18 && (st.best === null || total < st.best);
    if (best && st.rounds > 0) items.push(['New personal best', 100]);
    let objRes = '';
    if (r.obj && r.t) {
      const done = r.obj.filter(function (id) { return OBJ.find(function (o) { return o.id === id; }).ok(r.t, r.op || OBJ_OLD); });
      const each = r.career && save.career ? [100, 250, 600, 1500][save.career.tier] : 0;
      done.forEach(function () { items.push(['Objective achieved', 60]); });
      objRes = objHtml(r, true) + (done.length && each ? '<p class="gold">Objective bonus: +' + (each * done.length).toLocaleString('en-GB') + ' coins.</p>' : '');
      addCoins(each * done.length); st.objDone = (st.objDone || 0) + done.length;
      if (done.length === 3) grant('obj3'); if (st.objDone >= 25) grant('obj25');
      if (r.t.three === 0) grant('no3putt');
    }
    st.seasons = st.seasons || {}; if (cond.s.id !== 'moon') st.seasons[cond.s.id] = 1; if (Object.keys(st.seasons).length >= 4) grant('seasons4');
    if (r.scores.length === 18 && r.scores.every(function (s, i) { return s === C.build(i).par; })) egg('metronome');
    if (save.career && save.career.age && r.scores.length === 18) { const a = r.scores.slice(0, 9).reduce(function (x, y) { return x + y; }, 0), b = total - a; if (Math.min(a, b) <= save.career.age) egg('age'); }
    if (total < 70) grant('b70'); if (r.course === 6 && total < 80) grant('lev80');
    if (!r.career) items.forEach(function (x) { x[1] = Math.round(x[1] * 0.1); });
    achCheckRound(total, diff, r);
    if (best) st.best = total;
    const xp = items.reduce(function (s, x) { return s + x[1]; }, 0);
    st.rounds++; if (full18) { st.history.push(total); if (st.history.length > 20) st.history.shift(); }
    setShare(r, total, diff, r.career && save.career && save.career.event ? K.currentEvent(save.career).n : 'Free play', 0);
    const wasCareer = !!r.career, pa = r.pa, ups = addXp(xp), roundXp = r.xp + xp, scores = r.scores.slice(); 
    save.round = null; persist(); if (ups) sfx.level();
    let cardHtml = '';
    for (let a = 0; a < scores.length; a += 9) {
      let hd = '<tr><th>Hole</th>', pr = '<tr><td>Par</td>', sc = '<tr><td>Score</td>', tp = 0, ts = 0;
      scores.slice(a, a + 9).forEach(function (s, j) {
        const i = a + j, p = C.build(i).par; tp += p; ts += s;
        hd += '<th class="n">' + (i + 1) + '</th>'; pr += '<td class="n">' + p + '</td>';
        sc += '<td class="n ' + (s < p ? 'good' : s > p ? 'bad' : '') + '">' + s + '</td>';
      });
      cardHtml += '<table>' + hd + '<th class="n">' + (a ? 'In' : 'Out') + '</th></tr>' + pr + '<td class="n">' + tp + '</td></tr>' + sc + '<td class="n"><b>' + ts + '</b></td></tr></table>';
    }
    cardHtml += objRes;
    if (wasCareer) return careerAfterRound(total, diff, cardHtml, pa);
    showCard('<div class="sub">Round complete · ' + C.courses[C.current].name + '</div><h2>' + total + ' <span class="dim">(' + fmtPar(diff) + ')</span></h2>' +
      cardHtml +
      '<table>' + items.map(function (x) { return '<tr><td>' + x[0] + '</td><td class="n gold">+' + x[1] + ' XP</td></tr>'; }).join('') +
      '<tr><td><b>XP earned this round</b></td><td class="n gold"><b>' + roundXp + '</b></td></tr></table>' + achHtml() +
      (ups ? '<p class="gold">Level up! Now level ' + save.level + '.</p>' : '') +
      '<div class="btns"><button class="btn primary" data-act="menu">Clubhouse</button>' + shareBtn() + '</div>', { menu: showMenu, sharecard: saveShareCard });
  }

  // ---------- Overlay screens ----------
  let cardActs = {};
  function showCard(html, acts, cls) { curCard = { html: html, acts: acts }; $('card').className = cls || ''; $('overlay').classList.toggle('main', cls === 'main'); $('card').innerHTML = html; $('card').scrollTop = 0; cardActs = acts || {}; $('overlay').classList.remove('hidden'); overlayOpen = true; }
  function closeOverlay() { $('overlay').classList.add('hidden'); overlayOpen = false; if (save.tips && !save.tips.done) setTimeout(function () { if (state === 'aim' && !aiTurn()) tipCheck(); }, 700); }
  $('card').addEventListener('click', function (e) {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const act = b.getAttribute('data-act');
    if (act === 'fullboard' && lastBoard) return fullBoard(lastBoard.rows, lastBoard.cols);
    if (act === 'liveboard' && save.career && save.career.event && save.round) { const c = save.career; return fullBoard(K.board(c, roundDiff(), save.round.scores.length, true), 'To par', K.currentEvent(c).n + ' · Round ' + (c.event.rnd + 1)); }
    const fn = cardActs[act]; if (fn) fn(b);
  });
  function showMenu() {
    epoch++; state = 'menu'; $('hud').classList.add('hidden');
    if (mp && mp.proam) mp = null;                 // a pro-am round is a career round: keep it, the pairing is rebuilt on return
    else if (mp || (save.round && save.round.mp)) { mp = null; save.round = null; }
    ambSet();
    if (!save.golfer) {
      return showCard('<div class="sub">Obviously You’re Not A Golfer</div><h2>Choose your golfer</h2><p>You can change this at any time in Settings.</p>' +
        '<div class="btns"><button class="btn primary" data-act="m">Man</button><button class="btn primary" data-act="f">Woman</button></div>',
        { m: function () { save.golfer = 'm'; persist(); showMenu(); }, f: function () { save.golfer = 'f'; persist(); showMenu(); } });
    }
    const r = save.round, inRound = r && r.hole < (r.daily || r.nine ? (r.start || 0) + 9 : C.count) && !(r.daily && r.daily !== dayKey());
    const cr = save.career;
    const nc = C.courses.filter(function (c) { return !c.secret; }).length;
    // 29 Nov: the clubhouse as a full-screen title page: the course behind, the main choices down the left with a line on each, the
    // golfer's card on the right and the rest along the bottom.
    const item = function (act, name, line, prim) { return '<button class="btn mmI' + (prim ? ' primary' : '') + '" data-act="' + act + '"><b>' + name + '</b><span>' + line + '</span></button>'; };
    const xpPc = save.level >= MAX_LEVEL ? 100 : Math.min(100, Math.round(100 * save.xp / xpNeed(save.level)));
    showCard('<div class="mm"><div class="mmL">' +
      '<div class="mmLogo"><div class="sub">' + nc + ' courses · ' + nc * 18 + ' holes</div><h1><small>Obviously You’re Not A</small>Golfer</h1></div>' +
      '<div class="mmList">' +
      (inRound ? item('cont', 'Continue', (r.career ? 'Tournament round' : r.daily ? 'The daily challenge' : C.courses[r.course].name) + ', hole ' + (r.hole + 1), true) : '') +
      (moonChallenge() ? item('moon', save.moon.beat ? 'The Groundskeeper' : 'A letter from the Moon', save.moon.beat ? 'Play him again' : 'Somebody up there wants a game', !save.moon.beat) : '') +
      item('career', 'Career', cr ? K.TIERS[cr.tier].name + ': tournaments, sponsors and prize money' : 'Start at the bottom and play your way up the tours', !inRound) +
      item('daily', 'Daily challenge', 'Nine holes, new every day') +
      item('play', 'Free play', 'Practise on any course you have unlocked') +
      item('mp', 'Multiplayer', 'Up to four on one screen, or a match against the computer') +
      '</div></div>' +
      '<div class="mmP"><div class="mmPh">Player card</div><div class="mmLv"><b>' + save.level + '</b><span>Level<br><i>' + rank() + '</i></span></div>' +
      '<div class="mmXp"><div style="width:' + xpPc + '%"></div></div>' +
      '<div class="row"><span>Coins</span><b>' + (save.coins || 0).toLocaleString('en-GB') + '</b></div>' +
      '<div class="row"><span>Best round</span><b>' + (save.stats.best !== null ? save.stats.best : 'None yet') + '</b></div>' +
      (cr ? '<div class="row"><span>Tour</span><b>' + K.TIERS[cr.tier].name + '</b></div>' : '') +
      (save.points ? '<div class="row"><span>Skill points to spend</span><b class="gold">' + save.points + '</b></div>' : '') + '</div>' +
      '<div class="mmBar">' +
      '<button class="btn" data-act="skills">Skills' + (save.points ? '<span class="badge">' + save.points + '</span>' : '') + '</button>' +
      '<button class="btn" data-act="shop">Pro shop' + shopBadge() + '</button>' +
      '<button class="btn" data-act="stats">Records</button><button class="btn" data-act="cab">Trophy cabinet</button><button class="btn" data-act="help">How to play</button><button class="btn" data-act="settings">Settings</button></div></div>',
      { moon: showMoonLetter, daily: showDaily, cab: showTrophies, settings: showSettings, play: showCourses, mp: showMP, career: showCareer, shop: function () { showShop(showMenu); }, cont: function () { startHole(save.round.hole); },
        skills: function () { showSkills(showMenu); }, stats: function () { showStats(showMenu); }, help: function () { showHelp(showMenu); } }, 'main');
  }
  function showPause() {
    if (state === 'menu' || overlayOpen) return;
    cancelSwing();
    showCard('<div class="sub">Paused</div><h2>Hole ' + (holeIdx + 1) + ': ' + hole.name + '</h2>' +
      '<p>' + condText() + ' ' + wxNow.name + '.</p>' + objHtml(save.round) +
      '<div class="btns"><button class="btn primary" data-act="resume">Resume</button>' +
      '<button class="btn" data-act="skills">Skills' + (save.points ? '<span class="badge">' + save.points + '</span>' : '') + '</button>' +
      (save.round && save.round.career && save.career && save.career.event ? '<button class="btn" data-act="board">Leaderboard</button>' : '') +
      '<button class="btn" data-act="shop">Pro shop' + shopBadge() + '</button>' +
      '<button class="btn" data-act="help">How to play</button></div>' +
      '<div class="btns"><button class="btn" data-act="sound">Sound: ' + (save.sound ? 'on' : 'off') + '</button>' +
      (state === 'aim' && !putting && lie !== 'tee' && !(mp && mp.contest) ? '<button class="btn" data-act="unplay">Declare ball unplayable</button>' : '') +
      '<button class="btn" data-act="quit">Save and return to clubhouse</button></div>',
      { unplay: unplayable, resume: closeOverlay, shop: function () { showShop(reopenPause); }, skills: function () { showSkills(reopenPause); }, help: function () { showHelp(reopenPause); },
        sound: function () { save.sound = !save.sound; persist(); ambInit(); ambSet(); reopenPause(); }, quit: showMenu,
        board: function () { showBoard(reopenPause); } });
  }
  function reopenPause() { overlayOpen = false; showPause(); if (state !== 'menu') updateHUD(); }
  function showCourses() {
    if (save.round && save.round.career && save.round.hole < C.count) {
      return showCard('<div class="sub">Free play</div><h2>Tournament round in progress</h2><p>Finish your tournament round before starting a free-play round. Free play is for practice and pays no coins.</p>' +
        '<div class="btns"><button class="btn primary" data-act="cont">Continue tournament round</button><button class="btn" data-act="back">Back</button></div>', { back: showMenu, cont: function () { startHole(save.round.hole); } });
    }
    const bb = save.stats.bestBy || {};
    let h = '<div class="sub">Choose a course</div><h2>Where are we playing?</h2>';
    C.courses.forEach(function (c) {
      if (!courseOpen(c)) return;
      const open = save.level >= c.unlock || (c.secret && courseOpen(c)); C.setCourse(c.index);
      h += '<div class="skill"><div class="txt"><b>' + c.name + '</b> <span class="dim">Par ' + C.par + ' · ' + C.yards.toLocaleString('en-GB') + ' yd' +
        (bb[c.index] != null ? ' · Record ' + bb[c.index] : '') + '</span><div>' + c.blurb + '</div></div>' +
        (open ? '<button class="btn primary" style="flex:0 0 auto" data-act="go" data-id="' + c.index + '">Play</button>'
          : '<span class="dim" style="white-space:nowrap">Unlocks at level ' + c.unlock + '</span>') + '</div>';
    });
    C.setCourse(save.course || 0);
    h += '<div class="btns"><button class="btn" data-act="back">Back</button></div>';
    showCard(h, { back: showMenu, go: function (b) { newRound(+b.getAttribute('data-id')); } });
  }
  // ---------- Achievements ----------
  const ACH = [
    { id: 'birdie', name: 'First birdie', xp: 50 }, { id: 'eagle', name: 'Eagle', xp: 150 }, { id: 'hio', name: 'Hole in one', xp: 500 },
    { id: 'chipin', name: 'Holed from off the green', xp: 80 }, { id: 'd280', name: '280-yard drive', xp: 80 }, { id: 'd320', name: '320-yard drive', xp: 200 },
    { id: 'b100', name: 'Broke 100', xp: 60 }, { id: 'b90', name: 'Broke 90', xp: 120 }, { id: 'b80', name: 'Broke 80', xp: 250 }, { id: 'under', name: 'A round under par', xp: 500 },
    { id: 'clean', name: 'Bogey-free round', xp: 400 }, { id: 'rain', name: 'Finished a round in the rain', xp: 60 }, { id: 'tour5', name: 'Played five different courses', xp: 200 },
    { id: 'win', name: 'Tournament winner', xp: 300 }, { id: 'major', name: 'Major champion', xp: 1000 }, { id: 'promo', name: 'Promoted to a higher tour', xp: 300 },
    { id: 'albatross', name: 'Albatross', xp: 300 }, { id: 'streak3', name: 'Three birdies in a row', xp: 150 }, { id: 'sandsave', name: 'Par or better after finding a bunker', xp: 80 },
    { id: 'no3putt', name: 'A round with no three-putts', xp: 150 }, { id: 'clutch', name: 'Holed a 15-footer under pressure', xp: 200 }, { id: 'b70', name: 'Broke 70', xp: 600 },
    { id: 'lev80', name: 'Broke 80 at Leviathan', xp: 800 }, { id: 'all7', name: 'Played seven different courses', xp: 300 }, { id: 'seasons4', name: 'Played in all four seasons', xp: 150 },
    { id: 'obj3', name: 'All three objectives in one round', xp: 200 }, { id: 'obj25', name: '25 objectives achieved', xp: 500 },
    { id: 'cut', name: 'Made a cut', xp: 150 }, { id: 'top10', name: 'Top-10 finish', xp: 150 }, { id: 'slam', name: 'Four majors in one season', xp: 3000 },
    { id: 'shopper', name: 'Bought new equipment', xp: 50 }, { id: 'fullbag', name: 'Replaced every hand-me-down in the bag', xp: 400 },
    { id: 'tourissue', name: 'Signed for Tour issue equipment', xp: 500 },
    { id: 'playoff', name: 'Won a play-off', xp: 300 }, { id: 'wr10', name: 'Top 10 in the world ranking', xp: 800 }, { id: 'wr1', name: 'World number one', xp: 2000 },
    { id: 'retired', name: 'Into the Hall of Fame', xp: 500 }, { id: 'ngpwin', name: 'Won a tournament as the next generation', xp: 800 }, { id: 'ngpmajor', name: 'Won a major as the next generation', xp: 2000 },
    { id: 'dressed', name: 'Dressed for success', xp: 50 },
    { id: 'majvenues', name: 'Played all four major venues', xp: 400 },
    { id: 'cupteam', name: 'Made the Rider Cupboard team', xp: 300 }, { id: 'cuppoint', name: 'Won a Rider Cupboard match', xp: 250 }, { id: 'cupclean', name: 'Won all three of your Rider Cupboard matches', xp: 1000 },
    { id: 'cupwin', name: 'Won the Rider Cupboard', xp: 1000 },
    { id: 'sponsor', name: 'Signed a sponsor', xp: 100 }, { id: 'match', name: 'Won a match-play challenge', xp: 150 }, { id: 'world', name: 'World Tour champion', xp: 2000 }
  ];
  let achFresh = [];
  // ---------- Curiosities ----------
  // Things to discover, for the completionists: no XP, just a line in the trophy cabinet. Some have a cryptic hint; the secret ones show only ???.
  // Find them all and the gold ball is yours.
  const EGGS = [
    { id: 'bird', name: 'Bird strike', d: 'Hit a bird in flight. It was fine, just offended.', h: 'Look up.' },
    { id: 'pin', name: 'Ring the bell', d: 'Hit the flagstick on the full.', h: 'Aim right at it. No, really at it.' },
    { id: 'skim', name: 'Walking on water', d: 'Skimmed a ball across the water and out the other side.', h: 'Keep it low over the lake.' },
    { id: 'condor', name: 'Condor', d: 'A hole in one on a par 4.', h: 'Rarer than an albatross.' },
    { id: 'longputt', name: 'Long-distance call', d: 'Holed a putt from over 100 feet.', h: 'Hole one from the next postcode.' },
    { id: 'eagles', name: 'Soaring', d: 'Two eagles in a row.', h: 'Two big birds, back to back.' },
    { id: 'yips', name: 'The yips', d: 'Four putts from inside six feet.', h: 'It happens to the best of us.' },
    { id: 'whiff', name: 'Did it move?', d: 'A tee shot that went less than ten yards.', h: 'Barely off the tee.' },
    { id: 'metronome', name: 'The metronome', d: 'A round of eighteen pars.', h: 'Boring, but beautiful.' },
    { id: 'fish', name: 'Fish food', d: 'Five balls in the water in one round.', h: 'Feed the fish.' },
    { id: 'lumber', name: 'Lumberjack', d: 'Hit trees a hundred times.', h: 'Timber, again and again.' },
    { id: 'age', name: 'Nine for your years', d: 'A nine-hole score no higher than your age.', h: 'A golfer\'s proudest number, halved.' },
    { id: 'owl', name: 'Night owl', d: 'Finished a hole between midnight and 4am.', h: 'When everyone else is asleep.' },
    { id: 'xmas', name: 'Season\'s greetings', d: 'Played on Christmas Day. Nice hat.', h: 'Play on a special day in December.' },
    { id: 'spooky', name: 'Trick or treat', d: 'Played on Halloween. The flag turned orange.', h: 'Play on a spooky night in October.' },
    { id: 'fan', name: 'Fore!', d: 'Hit a spectator. They were fine. They got a signed glove.', h: 'The gallery is closer than it looks.' },
    { id: 'stand', name: 'Into the stands', d: 'Hit a grandstand or a scoreboard.', h: 'Find the grandstand.' },
    { id: 'house', name: 'Members only', d: 'Hit the clubhouse.', h: 'Go long on the 18th. Very long.' },
    { id: 'car', name: 'Insurance job', d: 'Hit a car in the clubhouse car park.', h: 'Mind the paintwork.' },
    { id: 'bridge', name: 'Troll toll', d: 'Hit a bridge.', h: 'Over the water, but not quite.' },
    { id: 'sheep', name: 'Woolly', d: 'Hit a sheep. It did not care.', h: 'The links have livestock.' },
    { id: 'satoshi', name: 'Peer-to-peer golf', d: 'Named your golfer after the creator of Bitcoin. Orange ball unlocked in Settings.', h: null },
    { id: 'dude', name: 'Bowled over', d: 'Named your golfer Lebowski. Bowling ball unlocked in Settings.', h: null },
    { id: 'konami', name: 'Old school', d: 'Entered a famous old code on the main menu. Retro mode unlocked in Settings.', h: null },
    { id: 'moon', name: 'One giant leap', d: 'Beat The Groundskeeper on the Moon.', h: null },
    { id: 'all', name: 'Completionist', d: 'Found every other curiosity. The gold ball is yours, in Settings.', h: 'Find all the others.' }
  ];
  function eggs() { save.eggs = save.eggs || { f: {}, trees: 0 }; return save.eggs; }
  let eggTimer = 0;
  function treeEgg() { if (aiTurn()) return; const E = eggs(); E.trees = (E.trees || 0) + 1; if (E.trees >= 100) egg('lumber'); }
  // Commentary for the curiosities (17 Nov). Bird strikes, flagstick hits and water skims get a line every time they happen;
  // the others only when first found, a moment later so the shot's own call (an ace, a splash) is heard first. Menu-only ones stay quiet.
  const EGG_LINES = {"bird": ["Oh! It has hit a bird! The bird seems fine. Mostly offended!", "A direct hit on the local wildlife! They will be talking about that one in the nest!", "Well, I have never seen that before!"], "pin": ["Off the flagstick! You could not do that again if you tried!", "Ding! Straight into the pin!", "It has rattled the flagstick!"], "skim": ["Look at that! It has skipped right across the water!", "Walking on water! I have seen it all now!"], "condor": ["A hole in one on a par four! That is a condor! I never thought I would call one of those!"], "longputt": ["From the next postcode! It is in!"], "eagles": ["Back to back eagles! This is something special!"], "yips": ["Oh dear. Four putts from close range. The yips have arrived."], "whiff": ["Did it move? I think it moved."], "metronome": ["Eighteen pars. Not a blemish, and not a birdie. Remarkable."], "fish": ["That is five in the water today. The fish are eating well."], "lumber": ["That is the hundredth tree. Somebody call the timber yard."], "age": ["Nine holes in no more than your age. A proud number."], "owl": ["Still out here at this hour? That is dedication."], "xmas": ["Golf on Christmas Day. Lovely hat."], "spooky": ["Golf on Halloween. Mind the ghosts in the bunkers."], "all": ["Every curiosity found! A true completionist!"], "fan": ["Fore! Oh, that has hit someone! He is fine. He is waving. Sort of.", "Into the gallery! Somebody will be getting a signed glove for that!"], "stand": ["Off the grandstand! The crowd ducked just in time!", "Right into the stands! That is a souvenir for someone!"], "house": ["Right into the clubhouse! Somebody's lunch has been interrupted!", "Off the clubhouse wall! The members will be writing letters about that."], "car": ["Into the car park! I hope that is not the club captain's car!", "Clang! That is an insurance job."], "bridge": ["Off the bridge! Now where is that going?", "It has clattered the footbridge!"], "sheep": ["It has hit a sheep! The sheep is unimpressed.", "A direct hit on the livestock! Not a flicker from the sheep."]};
  Object.keys(EGG_LINES).forEach(function (k) { LINES['egg_' + k] = EGG_LINES[k]; });
  function eggComm(id, delay) { setTimeout(function () { if (state !== 'menu') comm('egg_' + id); }, delay); }
  function egg(id) {
    if (aiTurn()) return;           // only your own shots find curiosities
    const rep = id === 'bird' || id === 'pin' || id === 'skim' || SOLID_EGG[id] === id || id === 'stand';
    if (rep) eggComm(id, id === 'skim' ? 400 : 0);
    const E = eggs(); if (E.f[id]) return;
    if (!rep && EGG_LINES[id]) eggComm(id, 2500); const e = EGGS.find(function (x) { return x.id === id; }); if (!e) return;
    E.f[id] = Date.now(); persist();
    if (!sample('found', 0.4)) [1047, 1319, 1568, 2093].forEach(function (f, i) { setTimeout(function () { tone(f, 0.16, 'triangle', 0.09); }, i * 90); });
    // its own panel, so a shot message can't knock it off the screen; it stays for 8 seconds, or click to close
    $('eggT').innerHTML = '<b>' + e.name + '</b><br>' + e.d; $('egg').classList.add('show');
    clearTimeout(eggTimer); eggTimer = setTimeout(function () { $('egg').classList.remove('show'); }, 8000);
    if (id !== 'all' && EGGS.every(function (x) { return x.id === 'all' || E.f[x.id]; })) setTimeout(function () { egg('all'); }, 4500);
  }
  function eggsHtml() {
    const E = eggs(), n = EGGS.filter(function (x) { return E.f[x.id]; }).length;
    return '<table><tr><th colspan="2">Curiosities (' + n + ' of ' + EGGS.length + ')</th></tr>' + EGGS.map(function (e) {
      const got = E.f[e.id];
      return '<tr><td class="' + (got ? '' : 'dim') + '">' + (got ? '<b>' + e.name + '</b><div class="dim">' + e.d + '</div>' : e.h ? '<i>' + e.h + '</i>' : '???') + '</td><td class="n ' + (got ? 'gold' : 'dim') + '">' + (got ? 'Found' : '') + '</td></tr>';
    }).join('') + '</table>';
  }
  // names that unlock something
  function nameEggs(n) { n = (n || '').toLowerCase(); if (/satoshi|nakamoto/.test(n)) egg('satoshi'); if (/lebowski/.test(n)) egg('dude'); }
  // the date: a hat at Christmas, an orange flag at Halloween
  function festive() { const d = new Date(), m = d.getMonth() + 1, day = d.getDate(); return m === 12 && day === 25 ? 'xmas' : m === 10 && day === 31 ? 'spooky' : null; }
  // the ball you play: white, or one you have unlocked
  const BALLS = [{ id: 'white', n: 'white' }, { id: 'orange', n: 'Bitcoin orange', egg: 'satoshi' }, { id: 'bowling', n: 'bowling ball', egg: 'dude' }, { id: 'gold', n: 'gold', egg: 'all' }];
  function ballsOpen() { const E = eggs(); return BALLS.filter(function (b) { return !b.egg || E.f[b.egg]; }); }
  // ---------- The hole (18 Nov: a proper review, replacing the earlier patches) ----------
  // Real sizes: the hole is 4.25 in across, the ball 1.68 in, the flagstick 0.5 in. Once the ball's centre is over the hole nothing
  // holds it up, so it falls while it crosses; it drops if it has fallen deep enough by the time it meets the far side, otherwise the
  // rim (or the flagstick) knocks it about and it climbs out. cupRun() simulates exactly that in small steps: gravity, the rim's edge
  // as a hard ring with friction acting on the ball's roll, the cup wall and the flagstick. Tuned to the published figures:
  // a ball over the middle drops at up to about 1.65 m/s (Holmes 1991, with the bounce off the far rim), and on a stimp-10 green a
  // putt heading 1.5 ft past has an effective hole about 25% narrower, one heading 5 ft past about 60% narrower (Trackman).
  // The hole plays 0.14 in wider than it's drawn (0.063 yd against the true 0.0591): playtesting (19 Nov) found putting slightly too hard
  // with the true size. It reads as a ball overhanging the edge and toppling in, and lifts 8 ft putts from about 41% to 45%.
  const HOLE_R = 0.063, BALL_R = 0.0233, STICK_R = 0.0069;   // yards
  const CUP_R = HOLE_R, CUP_DEPTH = 0.111;      // a cup is 4 in deep
  const RIM_E = 0, RIM_MU = 0.4;                // the rim's edge: no bounce, a firm grip on the ball's roll
  const STICK_E = 0.4, STICK_MU = 0.2, STICK_SPIN = 0.5;      // the flagstick soaks up much of a hit (Pelz) and takes some of the roll
  // x, y: ball centre relative to the pin, just inside the rim; h: its height above where it would sit on the green
  function cupRun(x, y, vx, vy, vz, h, roll, noStick) {
    const g = P.G * (onMoon() ? 1 / 2.2 : 1), dt = 1 / 4000, out = { stick: false, rim: 0, depth: 0, path: [] }, r = BALL_R;
    // spin (rad/s about each axis; z up): a rolling ball turns forwards, so its bottom is still against the green
    let wx = 0, wy = 0, wz = 0;
    { const v = Math.hypot(vx, vy); if (v > 1e-6) { wx = -vy / v * roll / r; wy = vx / v * roll / r; } }
    for (let t = 0, k = 0; t < 3; t += dt, k++) {
      if (k % 16 === 0) out.path.push([x, y, h]);          // one frame of the replay every 1/250 s
      let rho = Math.hypot(x, y);
      if (rho < HOLE_R || h < 0) vz -= g * dt;
      x += vx * dt; y += vy * dt; h += vz * dt;
      rho = Math.hypot(x, y);
      if (rho >= HOLE_R && h <= 0 && h > -0.004) { h = 0; if (vz < 0) vz = 0; }       // back up on the green
      if (!noStick && rho < r + STICK_R) {                                             // the flagstick
        const nx = x / rho, ny = y / rho, vn = vx * nx + vy * ny;
        if (vn < 0) { vx -= (1 + STICK_E) * vn * nx; vy -= (1 + STICK_E) * vn * ny; const tx = -ny, ty = nx, vt = vx * tx + vy * ty; vx -= STICK_MU * vt * tx; vy -= STICK_MU * vt * ty;
          wx *= STICK_SPIN; wy *= STICK_SPIN; wz *= STICK_SPIN; if (!out.stick) { out.stick = true; out.stickV = -vn; } }
        x = nx * (r + STICK_R); y = ny * (r + STICK_R); rho = r + STICK_R;
      }
      if (h < 0 && rho > HOLE_R - r) {                                                 // the rim's edge, a ring at green level
        const ux = x / rho, uy = y / rho, dh = rho - HOLE_R, dz = r + h, dist = Math.hypot(dh, dz);
        if (dist < r) {
          const nx = ux * dh / dist, ny = uy * dh / dist, nz = dz / dist, vn = vx * nx + vy * ny + vz * nz;   // n: from the rim to the ball's centre
          if (vn < 0) {
            const j = -(1 + RIM_E) * vn; vx += j * nx; vy += j * ny; vz += j * nz;
            // friction at the contact point (o = -r n from the centre): it works against the slip, which the ball's spin largely sets
            const ox = -r * nx, oy = -r * ny, oz = -r * nz;
            let cx = vx + (wy * oz - wz * oy), cy = vy + (wz * ox - wx * oz), cz = vz + (wx * oy - wy * ox);
            const cn = cx * nx + cy * ny + cz * nz; cx -= cn * nx; cy -= cn * ny; cz -= cn * nz;
            const sl = Math.hypot(cx, cy, cz);
            if (sl > 1e-9) { const m = Math.min(RIM_MU * j, 2 / 7 * sl) / sl, dvx = -cx * m, dvy = -cy * m, dvz = -cz * m;
              vx += dvx; vy += dvy; vz += dvz; const f = 2.5 / (r * r);
              wx += f * (oy * dvz - oz * dvy); wy += f * (oz * dvx - ox * dvz); wz += f * (ox * dvy - oy * dvx); }
            out.rim++;
          }
          const push = r - dist; x += nx * push; y += ny * push; h += nz * push; rho = Math.hypot(x, y);
        }
      }
      out.depth = Math.max(out.depth, -h);
      if (h < -r) { out.in = true; return out; }                                         // below the rim: it can't climb a vertical wall
      if (rho > HOLE_R + 0.002 && h >= 0) { out.x = x; out.y = y; out.vx = vx; out.vy = vy; out.vz = Math.max(0, vz); return out; }
    }
    out.in = true; return out;
  }
  // where a step's path first crosses the rim, if it does
  function rimEntry(x0, y0) {
    const px = hole.pin.x, py = hole.pin.y, dx = ball.x - x0, dy = ball.y - y0, fx = x0 - px, fy = y0 - py;
    const a = dx * dx + dy * dy, bq = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - HOLE_R * HOLE_R;
    if (c <= 0) return { x: fx, y: fy };                       // already over the hole
    if (a < 1e-12) return null;
    const disc = bq * bq - 4 * a * c; if (disc < 0) return null;
    const t = (-bq - Math.sqrt(disc)) / (2 * a); if (t < 0 || t > 1) return null;
    return { x: fx + dx * t, y: fy + dy * t };
  }
  // A ball reaching the hole: run it through the cup and either hole it or send it on its way.
  // The run through the cup is worked out at once, then played back at real speed (cupStep) so the dip, the rattle or the drop can be seen.
  function cupPass(e, vz, h, wr) {
    const o = cupRun(e.x * 0.9999, e.y * 0.9999, ball.vx, ball.vy, vz, h, wr);
    o.v0 = Math.hypot(ball.vx, ball.vy); o.i = 0; o.gz = ground(hole.pin.x, hole.pin.y); shot.cupAnim = o;
  }
  function cupStep() {
    const o = shot.cupAnim, p = o.path[Math.min(o.i, o.path.length - 1)];
    ball.x = hole.pin.x + p[0]; ball.y = hole.pin.y + p[1]; ball.z = o.gz + p[2];
    if (++o.i < o.path.length) return;
    shot.cupAnim = null;
    if (o.in) return holed();
    cupExit(o, o.v0);
  }
  function cupExit(o, v0) {
    shot.cupOut = true;
    ball.x = hole.pin.x + o.x; ball.y = hole.pin.y + o.y; ball.vx = o.vx; ball.vy = o.vy;
    const v1 = Math.hypot(o.vx, o.vy), turn = v1 > 1e-6 ? Math.acos(clamp((o.vx * ballDir.x + o.vy * ballDir.y) / v1, -1, 1)) / DEG : 0;
    ball.z = ground(ball.x, ball.y); ball.vz = 0;
    if (o.vz > 0.05) { shot.landed = true; ball.z += 0.002; ball.vz = o.vz; }     // pops up off the back of the cup (landed: no pitch mark)
    if (o.stick) { tone(1500, 0.15, 'triangle', 0.05); toast('Off the flagstick', 1200); }
    else if (o.rim) { tone(700, 0.08, 'triangle', 0.05); tone(420, 0.12, 'sine', 0.06); if (o.depth > 0.004 || turn > 15) toast(turn > 25 || v1 < v0 * 0.6 ? 'Lipped out!' : 'Over the hole', 1400); }
  }
  let ballDir = { x: 0, y: 1 };
  // ball against the flagstick: it bounces off and drops
  function pinStep(x0, y0) {
    if (!hole || shot.putt || shot.pinHit) return;
    const px = hole.pin.x, py = hole.pin.y, dx = ball.x - x0, dy = ball.y - y0, L2 = dx * dx + dy * dy; if (L2 < 1e-9) return;
    const t = clamp(((px - x0) * dx + (py - y0) * dy) / L2, 0, 1), cx = x0 + dx * t, cy = y0 + dy * t, d = Math.hypot(cx - px, cy - py);
    if (d > 0.04) return;
    const h = ball.z - ground(px, py); if (h < 0.08 || h > 2.35) return;
    const nx = d > 1e-4 ? (cx - px) / d : -dx / Math.sqrt(L2), ny = d > 1e-4 ? (cy - py) / d : -dy / Math.sqrt(L2), vn = ball.vx * nx + ball.vy * ny;
    if (vn >= 0) return;
    ball.vx = (ball.vx - 1.7 * vn * nx) * 0.4; ball.vy = (ball.vy - 1.7 * vn * ny) * 0.4; ball.vz *= 0.5; ball.spin = 0;
    ball.x = px + nx * 0.05; ball.y = py + ny * 0.05;
    shot.pinHit = true; tone(1900, 0.3, 'triangle', 0.06); tone(1290, 0.35, 'triangle', 0.035); egg('pin');
  }
  function grant(id) {
    save.ach = save.ach || {}; if (save.ach[id]) return;
    const a = ACH.find(function (x) { return x.id === id; }); save.ach[id] = 1; addXp(a.xp); achFresh.push(a);
  }
  function achHtml() { const h = achFresh.map(function (a) { return '<p class="gold">Achievement: <b>' + a.name + '</b> (+' + a.xp + ' XP)</p>'; }).join(''); achFresh = []; return h; }
  function achCheckHole(score, diff, pickedUp) {
    if (pickedUp) return;
    if (score === 1) grant('hio'); if (diff <= -2) grant('eagle'); if (diff === -1) grant('birdie');
    if (hs.chipIn && score > 1) grant('chipin'); if (hs.drive >= 280) grant('d280'); if (hs.drive >= 320) grant('d320');
  }
  function achCheckRound(total, diff, r) {
    if (total < 100) grant('b100'); if (total < 90) grant('b90'); if (total < 80) grant('b80'); if (diff < 0) grant('under');
    if (r.scores.every(function (sc, i) { return sc <= C.build(i).par; })) grant('clean');
    if (WEATHER[r.wx] && WEATHER[r.wx].rain) grant('rain');
    const st = save.stats; st.played = st.played || {}; st.played[r.course] = 1; if (Object.keys(st.played).length >= 5) grant('tour5'); if (Object.keys(st.played).length >= 7) grant('all7'); if ([7, 8, 9, 10].every(function (k) { return st.played[k]; })) grant('majvenues');
  }

  // ---------- Career ----------
  function boardTable(rows, cols) {
    const me = rows.findIndex(function (x) { return x.you; }), show = {};
    for (let i = 0; i < Math.min(8, rows.length); i++) show[i] = 1;
    for (let i = me - 1; i <= me + 1; i++) if (i >= 0 && i < rows.length) show[i] = 1;
    lastBoard = { rows: rows, cols: cols };
    let h = '<table><tr><th>Pos</th><th>Player</th><th class="n">' + cols + '</th></tr>', lastI = -1;
    Object.keys(show).map(Number).sort(function (a, b) { return a - b; }).forEach(function (i) {
      if (i > lastI + 1) h += '<tr><td colspan="3" class="dim">...</td></tr>';
      const x = rows[i]; lastI = i;
      h += '<tr' + (x.you ? ' class="gold"' : '') + '><td>' + (x.label || x.pos) + '</td><td>' + (x.you ? '<b>You</b>' : x.name) + '</td><td class="n">' + (x.tp !== undefined ? fmtPar(x.tp) : x.p) + '</td></tr>';
    });
    return h + '</table>' + (rows.length > 8 ? '<div class="btns"><button class="btn" data-act="fullboard">Full leaderboard</button></div>' : '');
  }
  let lastBoard = null, curCard = null;
  function thruText(x) { return x.thru >= 18 ? 'F' : x.thru ? x.thru : '-'; }
  // Every player in the field; Back returns to whichever card you came from.
  function fullBoard(rows, cols, title) {
    const prev = curCard, live = rows.some(function (x) { return x.thru !== undefined; });
    showCard('<div class="sub">' + (title || 'Full leaderboard') + '</div><h2>' + rows.length + ' players</h2>' +
      (live ? '<p class="dim">Thru is holes played today. Earlier starters are further round or finished (F); the last groups out may not have started.</p>' : '') +
      '<table><tr><th>Pos</th><th>Player</th>' + (live ? '<th class="n">Thru</th>' : '') + '<th class="n">' + cols + '</th></tr>' + rows.map(function (x) {
        return '<tr' + (x.you ? ' class="gold"' : '') + '><td>' + (x.label || x.pos) + '</td><td>' + (x.you ? '<b>You</b>' : x.name) + (x.partner ? ' <span class="dim">&amp; ' + x.partner + '</span>' : '') + '</td>' + (live ? '<td class="n">' + thruText(x) + '</td>' : '') + '<td class="n">' + (x.tp !== undefined ? fmtPar(x.tp) : x.p) + '</td></tr>';
      }).join('') + '</table><div class="btns"><button class="btn primary" data-act="back">Back</button></div>', { back: function () { if (prev) showCard(prev.html, prev.acts); else showMenu(); } });
    $('card').scrollTop = 0;
  }
  function sponsorText(sp) {
    const s = K.sponsorById(sp.id), b = K.BONUS[sp.bonusType];
    const CAT = catalogue(s);
    if (!s.cat) return '<b>' + s.name + '</b>: ' + sp.retainer.toLocaleString('en-GB') + ' coins per event, plus ' + sp.bonus.toLocaleString('en-GB') + ' for ' + b.label + '. ' + sp.left + ' events. Money only: no equipment ties.';
    const it = CAT[s.cat].items.find(function (x) { return x.id === s.ids[0]; });
    if (s.elite) return '<b>' + s.name + '</b>: the ' + it.name + ', yours to keep, plus ' + sp.retainer.toLocaleString('en-GB') + ' coins per event and ' + sp.bonus.toLocaleString('en-GB') + ' for ' + b.label + '. ' + sp.left + ' events.';
    return '<b>' + s.name + '</b>: ' + sp.retainer.toLocaleString('en-GB') + ' coins per event, plus ' + sp.bonus.toLocaleString('en-GB') + ' for ' + b.label + '. ' + sp.left + ' events. Requires ' + s.name + ' in the ' + CAT[s.cat].label.toLowerCase() + ' slot (supplied free).';
  }
  function enforceWear() {
    const c = save.career; if (!c || !c.wearDeal) return;
    const s = K.sponsorById(c.wearDeal.id); if (!s) return;
    if (s.ids.indexOf(save.wear.eq[s.cat]) < 0) { save.wear.owned[s.ids[0]] = 1; save.wear.eq[s.cat] = s.ids[0]; }
  }
  function enforceSponsor() {
    const c = save.career; if (!c || !c.sponsor) return;
    const s = K.sponsorById(c.sponsor.id); if (!s || !s.cat) return;
    if (s.ids.indexOf(save.gear.eq[s.cat]) < 0) { save.gear.owned[s.ids[0]] = 1; save.gear.eq[s.cat] = s.ids[0]; }
  }
  function showCareer() {
    epoch++; state = 'menu'; $('hud').classList.add('hidden');
    if (!save.career) {
      return showCard('<div class="sub">Career</div><h2>Turn professional, eventually</h2>' +
        '<p>You start as an amateur on the County Amateur Circuit against 23 club golfers, playing for expense vouchers. Finish the season in the top six on the order of merit and you go to Tour School: get through the first stage, then finish in the top ten of the four-round final stage, and you have your tour card.</p>' +
        '<p>With a card you turn professional on the Regional Tour, then climb to the National Tour and the World Tour with its four majors. Professional events pay prize money by finishing position, each season has one pro-am, and good results bring sponsor offers. Every course is open in career mode whatever your level.</p>' +
        '<div class="btns"><button class="btn primary" data-act="start">Start career</button><button class="btn" data-act="back">Back</button></div>',
        { back: showMenu, start: function () { save.career = K.newSeason(0, 1); persist(); showCareer(); } });
    }
    if (!save.career.pname) return showWhoAreYou();
    const c = save.career; if (c.retired) return showRetired();
    if (c.cup) return showCup();
    if (c.event && c.event.poPending) { const ev0 = K.currentEvent(c), ros = c.event.roster || c.roster; return playoffIntro(c, ev0, [{ you: true, name: 'You', tp: c.event.prev }].concat(c.event.poPending.lead.map(function (i) { return { idx: i, name: ros[i].n, tp: c.event.prev }; })), c.event.poPending.card); }
    if (!c.age) c.age = 18 + c.season - 1;
    const t = K.TIERS[c.tier], ev = K.currentEvent(c), st = K.standings(c), me = st.find(function (x) { return x.you; });
    const live = save.round && save.round.career && c.event, inField = K.qualifies(c);
    const wr = K.worldRank(c);
    // Where you are this week, in one box: the next event, or the round in progress and where you stand.
    let stat;
    if (!c.event) stat = '<div class="dim" style="letter-spacing:.12em;font-size:12px">NEXT EVENT</div>';
    else {
      const holes = live ? save.round.scores.length : 0, rows = K.board(c, live ? roundDiff() : 0, holes, !!live), me2 = rows.find(function (r) { return r.you; });
      const where = c.event.missed ? '<span class="bad">Missed the cut</span>' : me2 ? (me2.label === '1' ? 'You lead the field' : me2.label === 'T1' ? 'You are tied for the lead' : 'You are <b>' + me2.label + '</b> of ' + rows.length) + ' at <b>' + fmtPar(me2.tp) + '</b>' : '';
      const rd = 'Round ' + (c.event.rnd + 1) + ' of ' + ev.r;
      stat = '<div class="gold" style="letter-spacing:.12em;font-size:12px">IN PROGRESS · ' + rd.toUpperCase() + (live ? ' · THROUGH ' + holes + (holes === 1 ? ' HOLE' : ' HOLES') : c.event.rnd > 0 ? ' · NOT STARTED' : '') + '</div>' +
        '<p style="margin:4px 0 0;font-size:17px">' + where + '</p>';
    }
    const sched = t.events.map(function (e, i) {
      const done = i < c.ev, cur = i === c.ev, r = (c.sres || {})[i];
      return '<span style="display:inline-block;padding:3px 8px;margin:2px;border-radius:10px;font-size:12px;' + (cur ? 'background:#e3c16a;color:#1a2a1e;font-weight:600' : done ? 'background:rgba(255,255,255,.08)' : 'border:1px solid rgba(255,255,255,.15);opacity:.7') + '" title="' + e.n + '">' + (i + 1) + '. ' + e.n + (e.major ? ' ★' : '') + (done ? ' · ' + (r || '-') : '') + '</span>';
    }).join('');
    let h = '<div class="sub">Career · Season ' + c.season + ' · ' + c.pname + (save.ngp ? ' ' + '\u2605'.repeat(save.ngp) : '') + ', age ' + c.age + (wr ? ' · World No. ' + wr.toLocaleString('en-GB') : '') + '</div><h2>' + t.name + '</h2>' +
      '<div style="border:1px solid rgba(227,193,106,.45);border-radius:10px;padding:10px 14px;margin:8px 0 6px;background:rgba(227,193,106,.06)">' + stat +
      '<p style="margin:6px 0 0">Event ' + (c.ev + 1) + ' of ' + t.events.length + ': <b>' + ev.n + '</b>' + (ev.major ? ' <span class="badge">Major</span>' : '') + '<br>' + C.courses[ev.c].name + ' · ' + ev.r + ' round' + (ev.r > 1 ? 's' : '') + (ev.r >= 3 && !ev.noCut ? ' · cut after round 2' : '') + ' · field of ' + (ev.qs === 1 ? 40 : ev.qs === 2 ? 20 : ev.finals || t.field) + ' · ' + (ev.purse ? (t.amateur ? 'winner\'s vouchers ' : 'first prize ') + K.prize(ev.purse, 1).toLocaleString('en-GB') + ' coins' : 'no prize money: a tour card is at stake') + '</p></div>' +
      '<div style="margin:0 0 8px">' + sched + '</div>' +
      (ev.proam ? '<p class="gold">Pro-am: on the first day you play alternate shot with a celebrity partner, one ball between you. The team score is your round-one score, and it also plays for a separate team prize.</p>' : '') +
      (ev.qs === 1 ? '<p class="' + (inField ? 'gold' : 'bad') + '">Tour School is for the top ' + ev.entry + ' on the order of merit. ' + (inField ? 'You are in. The top 20 of 40 after two rounds go through to the final stage.' : 'You are ranked ' + me.pos + ' and have not qualified this year.') + '</p>' : '') +
      (ev.qs === 2 ? '<p class="gold">Final stage: 20 players, four rounds, no cut. The top ' + ev.cards + ' and ties earn a tour card.</p>' : '') +
      (ev.finals ? '<p class="' + (inField ? 'gold' : 'bad') + '">Season finale for the top ' + ev.finals + ' on points only, with no cut. ' + (inField ? 'You have qualified.' : 'You are ranked ' + me.pos + ' and have not qualified.') + '</p>' : '') +
      '<p>Season points: <b>' + c.pts + '</b>, ranked ' + me.pos + ' of ' + st.length + '. ' + (t.amateur ? 'The top ' + t.promote + ' on the order of merit go to Tour School to play for a tour card.' : c.tier < K.TIERS.length - 1 ? 'The top ' + t.promote + ' go up to the ' + K.TIERS[c.tier + 1].name + '.' : 'Finish first to be World Tour champion.') +
      '<br>Career: ' + c.wins + ' win' + (c.wins === 1 ? '' : 's') + ', ' + c.earnings.toLocaleString('en-GB') + ' coins earned' + (c.titles ? ', ' + c.titles + ' World Tour title' + (c.titles > 1 ? 's' : '') : '') + '.</p>';
    h += '<p>Sponsor: ' + (c.sponsor ? sponsorText(c.sponsor) : 'none yet. Finish in the top third of a field to attract offers.') + '</p>';
    if (!c.sponsor && c.offers && c.offers.length) {
      h += '<table><tr><th colspan="2">Sponsor offers</th></tr>';
      c.offers.forEach(function (o, i) { h += '<tr><td>' + sponsorText(o) + '</td><td class="n"><button class="btn primary" style="padding:6px 12px" data-act="sign" data-id="' + i + '">Sign</button></td></tr>'; });
      h += '</table>';
    }
    h += '<p>Clothing: ' + (c.wearDeal ? sponsorText(c.wearDeal) : 'no deal yet. Clothing firms come calling from the National Tour, after top-10 finishes.') + '</p>';
    if (!c.wearDeal && c.wearOffers && c.wearOffers.length) {
      h += '<table><tr><th colspan="2">Clothing offers</th></tr>';
      c.wearOffers.forEach(function (o, i) { h += '<tr><td>' + sponsorText(o) + '</td><td class="n"><button class="btn primary" style="padding:6px 12px" data-act="wsign" data-id="' + i + '">Sign</button></td></tr>'; });
      h += '</table>';
    }
    if (c.eliteOffers && c.eliteOffers.length) {
      h += '<table><tr><th colspan="2">Tour issue offers: these stand until you sign</th></tr>';
      c.eliteOffers.forEach(function (o, i) { h += '<tr><td>' + sponsorText(o) + (K.sponsorById(o.id).wear ? (c.wearDeal ? '<br><span class="dim">Signing ends your current clothing contract.</span>' : '') : c.sponsor ? '<br><span class="dim">Signing ends your current contract.</span>' : '') + '</td><td class="n"><button class="btn primary" style="padding:6px 12px" data-act="esign" data-id="' + i + '">Sign</button></td></tr>'; });
      h += '</table>';
    }
    const chs = K.challenges(c), chOpen = chs.filter(function (x) { return !x.done; }).length;
    if (chOpen) h += '<p class="dim">' + chOpen + ' match-play challenge' + (chOpen > 1 ? 's' : '') + ' open this season: see Challenges.</p>';
    h += '<div class="btns">' + (!inField ? '<button class="btn primary" data-act="skip">End the season</button>' : '') + '<button class="btn' + (inField ? ' primary' : ' hidden') + '" data-act="go">' + (live ? 'Continue round ' + (c.event.rnd + 1) + ' (hole ' + (save.round.hole + 1) + ')' : c.event ? 'Play round ' + (c.event.rnd + 1) : 'Play event') + '</button>' +
      (c.event ? '<button class="btn" data-act="board">Leaderboard</button>' : '') + '<button class="btn" data-act="table">Season standings</button>' +
      '<button class="btn" data-act="chals">Challenges' + (chOpen ? '<span class="badge">' + chOpen + '</span>' : '') + '</button>' +
      '<button class="btn" data-act="shop">Pro shop' + shopBadge() + '</button><button class="btn" data-act="skills">Skills' + (save.points ? '<span class="badge">' + save.points + '</span>' : '') + '</button>' +
      (!c.event && !live && (c.age >= 45 || c.titles) ? '<button class="btn" data-act="retire">' + (c.age >= 45 ? 'Retire' : 'Hand over to the next generation') + '</button>' : '') + '<button class="btn" data-act="back">Back</button></div>' +
      (c.age >= 50 ? '<p class="dim">Retirement is compulsory after the season in which you turn 55.</p>' : '');
    showCard(h, { back: showMenu,
      wsign: function (b) { const o = c.wearOffers.splice(+b.getAttribute('data-id'), 1)[0]; c.wearDeal = o; c.wearOffers = []; enforceWear(); grant('dressed'); achFresh = []; persist(); sfx.level(); showCareer(); },
      esign: function (b) { const o = c.eliteOffers.splice(+b.getAttribute('data-id'), 1)[0]; if (K.sponsorById(o.id).wear) { c.wearDeal = o; c.eliteEarned = (c.eliteEarned || []).concat([o.id]); enforceWear(); grant('tourissue'); achFresh = []; persist(); sfx.level(); return showCareer(); } c.sponsor = o; c.offers = []; c.eliteEarned = (c.eliteEarned || []).concat([o.id]); enforceSponsor(); grant('sponsor'); grant('tourissue'); achFresh = []; persist(); sfx.level(); showCareer(); },
      sign: function (b) { const o = c.offers[+b.getAttribute('data-id')]; c.sponsor = o; c.offers = []; enforceSponsor(); grant('sponsor'); achFresh = []; persist(); sfx.level(); showCareer(); },
      table: function () { showCard('<div class="sub">' + t.name + ' · Season ' + c.season + '</div><h2>Season standings</h2>' + boardTable(st, 'Points') + '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>', { back: showCareer }); },
      board: function () { showBoard(showCareer); },
      retire: function (b) { if (!b.getAttribute('data-sure')) { b.setAttribute('data-sure', '1'); return toastCard('This ends ' + c.pname + '\'s career for good. Press again to confirm.'); } c.retired = 'chose'; persist(); showRetired(); },
      skip: function () { K.skipEvent(c); const h2 = endOfSeason(c) + achHtml(); persist(); showCard('<div class="sub">Career</div><h2>Season complete</h2>' + h2 + '<div class="btns">' + newsBtn() + '<button class="btn' + (news.length ? '' : ' primary') + '" data-act="career">Continue</button></div>', { career: function () { news = []; showCareer(); }, paper: function () { showNews(showCareer); } }); },
      go: function (b) {
        if (live) return startHole(save.round.hole);
        if (save.round && !save.round.career && save.round.hole < C.count && !b.getAttribute('data-sure')) { b.setAttribute('data-sure', '1'); return toastCard('Starting this event abandons your free-play round. Press again to confirm.'); }
        enforceSponsor(); enforceWear();
        if (!c.event) K.beginEvent(c); else K.beginRound(c);
        save.course = ev.c; save.round = { course: ev.c, hole: 0, scores: [], xp: 0, career: true, tee: K.teeFor(c.event.rnd, ev.r) }; persist(); startHole(0);
      },
      shop: function () { showShop(showCareer); },
      skills: function () { showSkills(showCareer); },
      chals: function () { showChallenges(c, chs, live); }
    });
  }
  // Match-play challenges get their own screen: a standing invitation from a named rival, one attempt each per season.
  function showChallenges(c, chs, live) {
    let h = '<div class="sub">Career · Season ' + c.season + '</div><h2>Challenges</h2><p>Rivals on tour have laid down a challenge: nine holes of match play, one attempt each this season. Win for coins and season points.</p>';
    chs.forEach(function (ch) {
      h += '<div style="border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:10px 14px;margin:8px 0;display:flex;align-items:center;gap:12px"><div style="flex:1"><div class="dim" style="letter-spacing:.12em;font-size:12px">CHALLENGE</div><b>' + ch.name + '</b> challenges you to 9 holes at ' + C.courses[ch.course].name + '<br><span class="dim">Win: ' + ch.prize.toLocaleString('en-GB') + ' coins and ' + ch.points + ' season points. One attempt.</span></div><div style="width:130px;text-align:right">' +
        (ch.done ? '<span class="' + (ch.done === 'won' ? 'gold' : 'dim') + '">' + (ch.done === 'won' ? 'Won' : ch.done === 'lost' ? 'Lost' : 'Halved') + '</span>' : live ? '<span class="dim">Finish your round first</span>' : '<button class="btn primary" style="padding:6px 12px" data-act="chal" data-id="' + ch.k + '">Accept</button>') + '</div></div>';
    });
    h += '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>';
    showCard(h, { back: showCareer,
      chal: function (b) {
        const ch = chs[+b.getAttribute('data-id')];
        startMatch({ name: ch.name, level: ch.level, course: ch.course, title: 'Challenge: ' + ch.name, onEnd: function (result) {
          c.chDone = c.chDone || {}; c.chDone[ch.k] = result;
          if (result !== 'won') { persist(); return ''; }
          trophy('chal', 'Beat ' + ch.name + ' at match play'); addCoins(ch.prize); c.pts += ch.points; c.earnings += ch.prize; c.chWins = (c.chWins || 0) + 1; addXp(150); grant('match'); persist();
          return '<table><tr><td>Challenge prize</td><td class="n gold">+' + ch.prize.toLocaleString('en-GB') + ' coins</td></tr><tr><td>Season points</td><td class="n">+' + ch.points + '</td></tr><tr><td>Experience</td><td class="n gold">+150 XP</td></tr></table>';
        } });
      }
    });
  }
  function showWhoAreYou() {
    const c = save.career, fresh = c.season === 1 && c.ev === 0 && !c.event, ages = []; for (let a = 16; a <= (save.surname ? 25 : 45); a++) ages.push(a);
    const def = fresh ? 18 : 18 + c.season - 1;
    showCard('<div class="sub">Career</div><h2>Before the press get hold of you</h2><p>The papers will want a name, and your age makes the headlines too: a teenage winner and a 45-year-old winner are very different stories.</p>' +
      (save.surname ? '<p class="gold">The next generation of the ' + save.surname + ' family. Generation ' + (save.gen || 2) + ': harder fields, faster greens, more wind and a smaller sweet spot.</p>' : '') +
      '<p>Your name: <input class="inp" id="pName" maxlength="22" placeholder="First name and surname" value="' + (save.surname ? ' ' + save.surname : '') + '"></p>' +
      '<p>' + (fresh ? 'Age at the start of your career' : 'Your age now') + ': <select class="inp" id="pAge">' + ages.map(function (a) { return '<option' + (a === def ? ' selected' : '') + '>' + a + '</option>'; }).join('') + '</select></p>' +
      '<div class="btns"><button class="btn primary" data-act="ok">Continue</button></div>',
      { ok: function () {
        const n = $('pName').value.trim().replace(/[<>&"]/g, '');
        if (n.split(/\s+/).length < 2) return toastCard('Please give a first name and a surname.');
        c.pname = n; c.age = +$('pAge').value; persist(); nameEggs(n); showCareer();
      } });
  }
  // ---------- Retirement, the Hall of Fame and the next generation ----------
  function careerSummary(c) {
    const g = save.gen || 1, mine = (save.trophies || []).filter(function (x) { return (x.g || 1) === g; });
    return { name: c.pname, gen: g, ngp: save.ngp || 0, from: (c.hist && c.hist[0] && c.hist[0].age) || c.age - (c.retired === 'age' ? c.season - 2 : c.season - 1), to: c.age, seasons: c.retired === 'age' ? c.season - 1 : c.season, wins: c.wins || 0,
      majors: mine.filter(function (x) { return x.k === 'major'; }).length, titles: c.titles || 0, cups: c.cupWins || 0, wr: c.wrBest || null, coins: c.earnings || 0, level: save.level };
  }
  function hallHtml() {
    const L = save.legacy || []; if (!L.length) return '';
    return '<table><tr><th colspan="2">Hall of Fame</th></tr>' + L.map(function (x) {
      return '<tr><td><b>' + x.name + '</b>' + (x.ngp ? ' ' + '★'.repeat(x.ngp) : '') + '<div class="dim">Generation ' + x.gen + ', age ' + x.from + ' to ' + x.to + ', ' + x.seasons + ' seasons. ' + x.wins + ' win' + (x.wins === 1 ? '' : 's') + ', ' + x.majors + ' major' + (x.majors === 1 ? '' : 's') +
        (x.titles ? ', ' + x.titles + ' World Tour title' + (x.titles > 1 ? 's' : '') : '') + (x.cups ? ', ' + x.cups + ' Rider Cupboard win' + (x.cups > 1 ? 's' : '') : '') + (x.wr ? ', best world ranking ' + x.wr : '') + '.</div></td><td class="n gold">' + x.coins.toLocaleString('en-GB') + '</td></tr>';
    }).join('') + '</table>';
  }
  function showRetired() {
    const c = save.career, sm = careerSummary(c);
    if (!c.farewell) { c.farewell = true; addNews('retire', sm); grant('retired'); persist(); }
    const moonNew = sm.wr === 1 && moonUnlock();
    showCard('<div class="sub">' + (c.retired === 'age' ? 'Retirement at 55' : 'Retirement') + '</div><h2>' + c.pname + ': a career in full</h2>' +
      '<table><tr><td>Career</td><td class="n">Age ' + sm.from + ' to ' + sm.to + ', ' + sm.seasons + ' season' + (sm.seasons === 1 ? '' : 's') + '</td></tr><tr><td>Wins</td><td class="n">' + sm.wins + '</td></tr><tr><td>Majors</td><td class="n">' + sm.majors + '</td></tr>' +
      '<tr><td>World Tour titles</td><td class="n">' + sm.titles + '</td></tr><tr><td>Rider Cupboard wins</td><td class="n">' + sm.cups + '</td></tr><tr><td>Best world ranking</td><td class="n">' + (sm.wr || '-') + '</td></tr>' +
      '<tr><td>Career earnings</td><td class="n gold">' + sm.coins.toLocaleString('en-GB') + ' coins</td></tr></table>' + careerHistory() + achHtml() +
      (sm.wr === 1 ? '<p class="gold"><b>A letter has arrived.</b> The envelope is grey, gritty and very cold, and the postmark says Tranquility. ' + (save.moon && save.moon.beat ? 'The Groundskeeper wants a rematch.' : 'An invitation to play The Groundskeeper.') + ' It stands until you start the next generation.</p>' : '') +
      '<p>Your trophies, press cuttings and this record go into the family Hall of Fame. The next generation starts again from the County Amateur Circuit, at level 1 with hand-me-down clubs, against stronger fields, on faster greens, thicker rough and more wind, with a smaller sweet spot and 20% less XP and coins.</p>' +
      '<div class="btns">' + newsBtn() + (sm.wr === 1 ? '<button class="btn primary" data-act="moon">Open the letter</button>' : '') + '<button class="btn' + (news.length || sm.wr === 1 ? '' : ' primary') + '" data-act="next">Start the next generation</button><button class="btn" data-act="back">Back</button></div>',
      { back: function () { news = []; showMenu(); }, paper: function () { showNews(showRetired); }, moon: function () { news = []; showMoonLetter(); }, next: function (b) {
        if (!b.getAttribute('data-sure')) { b.setAttribute('data-sure', '1'); return toastCard('Your level, skills, equipment and coins start again from nothing. Press again to begin.'); }
        newGeneration(sm);
      } });
  }
  function newGeneration(sm) {
    const keep = { moon: save.moon, eggs: save.eggs, ball: save.ball, retro: save.retro, perf: save.perf, tips: save.tips, grass: save.grass, gfx: save.gfx, sound: save.sound, voice: save.voice, voiceName: save.voiceName, ach: save.ach, stats: save.stats, trophies: save.trophies, cuttings: save.cuttings, legacy: (save.legacy || []).concat([sm]) };
    save = Object.assign(blankSave(), keep);
    save.gen = sm.gen + 1; save.ngp = (sm.ngp || 0) + 1; save.surname = sm.name.split(' ').pop();
    K.setNgp(save.ngp); news = []; persist(); sfx.level(); showMenu();
  }
  function toastCard(msg) { const p = document.createElement('p'); p.className = 'gold'; p.textContent = msg; $('card').appendChild(p); }
  function showBoard(back) {
    const c = save.career, ev = K.currentEvent(c), live = save.round && save.round.career;
    const rows = K.board(c, live ? roundDiff() : 0, live ? save.round.scores.length : 0, !!live);
    curCard = { html: '', acts: {} }; fullBoard(rows, 'To par', ev.n + ' · Round ' + (c.event.rnd + 1) + ' of ' + ev.r); cardActs = { back: back };
  }
  // ---------- The press ----------
  // Big moments make the front page of The Daily Divot. Headlines play on your age, the stage you are on and how you won. Every front page is kept in the trophy cabinet.
  let news = [];
  const pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
  function surname() { const n = (save.career && save.career.pname) || 'You'; return n.split(' ').pop().toUpperCase(); }
  function pron() { return save.golfer === 'f' ? { he: 'she', his: 'her', him: 'her', He: 'She', His: 'Her' } : { he: 'he', his: 'his', him: 'him', He: 'He', His: 'His' }; }
  function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  const QUOTES = ['I just tried to hit it straight and hope for the best', 'The putter was hot. I may sleep with it tonight', 'My caddie deserves a pay rise. He will not be getting one',
    'I was shaking over that last putt. Do not tell anyone', 'I have dreamed about this since I was knee-high to a tee peg', 'Honestly? I thought I had thrown it away on the back nine',
    'Tonight I celebrate. Tomorrow I fix that slice', 'Thank you to my mum, my coach and whoever invented the rescue club',
    'I did not look at a leaderboard all day. Mostly because I could not find one', 'The secret? Fewer shots than everybody else', 'I owe the greenkeepers a drink. Possibly several',
    'I hit one tree all week, and it kicked me back onto the fairway. Somebody up there likes me', 'I would like to thank my driver, my irons and my putter. Not my wedges. They know what they did',
    'My hands stopped shaking around the fourteenth. They started again on the eighteenth', 'I am going to frame the scorecard. And then probably lose it', 'It has not sunk in yet. Ask me again on Tuesday',
    'I told myself one shot at a time. I lost count around the turn', 'There were a few nervy moments, mostly every single one of them', 'I am just glad nobody saw the practice round',
    'I had a lucky ball marker in my pocket. It is now a very lucky ball marker', 'You dream of moments like that last putt. Usually it lips out', 'The crowd were brilliant. Even the one who shouted in my backswing'];
  const CAPTIONS = ['Our photographer was in the car park', 'Our photographer was stuck in the buggy queue', 'Picture unavailable: our photographer was in the bar', 'Our photographer was looking for a lost ball',
    'Photo lost in the water on the 17th', 'Our photographer took 400 pictures of a squirrel instead', 'Picture to follow, once the rain stops', 'Our photographer went to the wrong course',
    'Camera confiscated by an angry marshal', 'Our photographer was hit by a stray drive (he is fine)', 'Lens cap left on. Again', 'Our photographer was queuing for a bacon roll'];
  // a headline that has not been used on the last twenty front pages, where possible
  function fresh(opts) { const recent = (save.cuttings || []).slice(-20).map(function (c) { return c.head; }), f = opts.filter(function (o) { return recent.indexOf(o) < 0; }); return pick(f.length ? f : opts); }
  const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  function parWords(tp) { return tp === 'E' ? 'level par' : tp.charAt(0) === '-' ? tp.slice(1) + ' under par' : tp.replace('+', '') + ' over par'; }
  function story(kind, d) {
    const S = surname(), name = (save.career && save.career.pname) || 'You', age = (save.career && save.career.age) || 18, P = pron();
    const young = age <= 19, kid = age <= 17, vet = age >= 40, old = age >= 50;
    let head, sub, body;
    if (kind === 'win') {
      const ev = d.ev.toUpperCase(), CO = d.course.toUpperCase(), tpN = d.tp === 'E' ? 0 : parseInt(d.tp, 10) || 0, PW = parWords(d.tp).toUpperCase();
      const tierHeads = [
        [S + ' SCOOPS THE ' + ev, 'CLUB HERO ' + S + ' LIFTS ' + ev, 'AMATEUR HOUR? NOT FOR ' + S, 'CLUBHOUSE CHEERS FOR ' + S, 'THE BAR\'S OPEN! ' + S + ' WINS ' + ev, 'COUNTY CHAMPION ' + S,
          'FROM MONTHLY MEDAL TO ' + ev + ': ' + S, 'HANDICAP? WHAT HANDICAP? ' + S + ' WINS', S + ' IS THE TALK OF THE 19TH HOLE', 'SANDWICHES ON ' + S + ' AFTER ' + ev + ' WIN'],
        [S + ' STORMS TO VICTORY', S + ' DOES IT AT ' + CO, 'LOCAL HERO ' + S + ' TAKES THE TITLE', 'REGIONAL ROYALTY: ' + S, 'PAY DAY FOR ' + S, S + ' PICKS UP THE CHEQUE AT ' + CO,
          'ON THE MAP: ' + S + ' WINS ' + ev, S + ' PAYS THE BILLS IN STYLE', 'THE PRO WHO CAME TO ' + CO + ' AND CONQUERED'],
        [S + ' MAKES A NATIONAL NAME', S + ' TAMES THE ' + ev, 'NATIONAL TREASURE ' + S, 'THE NATION HAILS ' + S, S + ' HITS THE BIG TIME', 'BIG STAGE, BIG FINISH: ' + S,
          S + ' STEALS THE SHOW AT ' + CO, 'HEADLINE ACT: ' + S, S + ' IS READY FOR THE WORLD'],
        [S + ' CONQUERS THE WORLD', 'THE WORLD AT ' + S + '\'S FEET', S + ' SHOWS THE STARS HOW IT\'S DONE', S + ' BEATS THE BEST', 'GLOBAL STAR ' + S + ' WINS ' + ev, 'WORLD-BEATER ' + S,
          S + ' RULES THE WORLD AT ' + CO, 'THE WORLD STOPS FOR ' + S, 'STAR-STUDDED FIELD, ONE STAR: ' + S]][d.tier];
      const anyTier = [S + ' DOES THE BUSINESS', 'ARISE, ' + S, 'FORE-MIDABLE! ' + S + ' WINS', 'TEE-RIFIC ' + S + '!', S + ' PUTTS THE FIELD AWAY', 'HOLE LOTTA LOVE FOR ' + S, 'NO BOGEYMAN: ' + S + ' WINS ' + ev,
        S + ' CLEANS UP AT ' + CO, 'FAIRWAY TO HEAVEN FOR ' + S, S + ' IRONS OUT THE OPPOSITION', 'PAR EXCELLENCE! ' + S, 'BIRDIE SONG FOR ' + S, S + ' DRIVES HOME THE ADVANTAGE',
        'SAND AND DELIVER: ' + S + ' WINS', 'WEDGE OF GLORY FOR ' + S, 'THE ' + ev + ' BELONGS TO ' + S, 'GREENS WITH ENVY: THE FIELD WATCHES ' + S + ' WIN', S + ' HOLES OUT FOR GLORY', 'ALL HAIL ' + S];
      const opts = d.major ? ['MAJOR ' + S + '!', 'IT\'S A MAJOR! ' + S + ' MAKES HISTORY', S + ' ENTERS GOLF\'S HALL OF HEROES', 'MAJOR TRIUMPH FOR ' + S, 'IMMORTAL! ' + S + ' WINS A MAJOR',
        'THE BIG ONE! ' + S + ' LANDS A MAJOR', S + ' WRITES ' + P.his.toUpperCase() + ' NAME IN HISTORY'] : tierHeads.concat(anyTier);
      if (d.prize) {
        const P2 = { 'the Green Blazer': ['GREEN BLAZER FOR ' + S + '!', S + ' SUITS GREEN', 'JACKET POTATO? NO, JACKET ' + S, 'AZALEA ADORES ' + S], 'the Claret Mug': ['MUG SHOT! ' + S + ' LIFTS THE CLARET MUG', S + ' TAMES THE GALE', 'CHAMPION GOLFER OF THE YEAR: ' + S, 'GONE WITH THE WIND? NOT ' + S],
          'the National Open Plate': [S + ' SURVIVES THE NATIONAL OPEN', 'LAST ONE STANDING: ' + S, S + ' CONQUERS CEDAR HOLLOW', 'ROUGH JUSTICE: ' + S + ' WINS THE NATIONAL OPEN'], 'the Wanamaker Bucket': [S + ' KICKS THE BUCKET (AND LIFTS IT)', 'BUCKET LIST TICKED: ' + S + ' WINS', S + ' MAKES A SPLASH AT KETTLE LAKES', 'WATER WORLD: ' + S + ' STAYS DRY TO WIN'] }[d.prize];
        if (P2) opts.push.apply(opts, P2.concat(P2));
      }
      if (d.wins === 1) opts.push('MAIDEN VICTORY FOR ' + S, 'FIRST OF MANY? ' + S + ' BREAKS DUCK', 'AT LAST! ' + S + ' GETS OFF THE MARK');
      else if (d.wins === 2) opts.push('TWO FOR ' + S, 'NO FLUKE: ' + S + ' WINS AGAIN');
      else if (d.wins === 3) opts.push('HAT-TRICK HERO ' + S);
      else if (d.wins % 5 === 0) opts.push(d.wins + ' AND COUNTING FOR ' + S, 'WIN NUMBER ' + d.wins + ' FOR ' + S);
      else opts.push('NUMBER ' + d.wins + ' FOR ' + S, S + ' MAKES IT ' + d.wins);
      if (d.margin >= 8) opts.push('MASSACRE AT ' + CO, S + ' WINS BY ' + d.margin + '! THE REST WENT HOME EARLY');
      if (d.margin >= 5) opts.push(S + ' WINS BY A COUNTRY MILE', 'NOBODY ELSE IN THE PICTURE: ' + S + ' ROMPS HOME', 'PROCESSION! ' + S + ' CRUISES IN');
      else if (d.margin === 1) opts.push(S + ' HOLDS NERVE TO EDGE IT', 'BY A WHISKER! ' + S + ' HANGS ON', 'NAIL-BITER! ' + S + ' SURVIVES', 'ONE SHOT, ONE WINNER: ' + S);
      else opts.push('MEASURED MASTERCLASS FROM ' + S, S + ' NEVER LOOKS BACK');
      if (tpN <= -15) opts.push(S + ' GOES LOW: ' + PW, 'RED NUMBERS EVERYWHERE FOR ' + S, 'BIRDIE BLITZ! ' + S + ' FINISHES ' + d.tp);
      else if (tpN >= 0) opts.push('GRINDING GLORY: ' + S + ' WINS ON ' + PW, 'UGLY BUT EFFECTIVE: ' + S + ' WINS', 'WAR OF ATTRITION: ' + S + ' SURVIVES ' + CO);
      const ageOpts = [];
      if (kid) ageOpts.push('SCHOOL\'S OUT! ' + S + ', ' + age + ', WINS ' + ev, 'WONDERKID ' + S + '!', 'HOMEWORK CAN WAIT: ' + S + ' WINS AT ' + age, 'TOO YOUNG TO DRIVE, OLD ENOUGH TO WIN: ' + S, 'POCKET MONEY NO MORE: ' + S + ' WINS');
      else if (young) ageOpts.push('TEEN SENSATION ' + S + '!', 'KID GLOVES OFF: ' + S + ', ' + age + ', TAKES ' + ev, 'FRESH-FACED ' + S + ' WINS ' + ev, 'THE FUTURE IS NOW: ' + S + ', ' + age);
      if (old) ageOpts.push('GOLDEN OLDIE ' + S + ' SHOWS \'EM HOW', 'BUS PASS BIRDIES! ' + S + ', ' + age + ', WINS', 'OLD MAN AND THE TEE: ' + S + ' TRIUMPHS', 'VINTAGE ' + S + '!', 'SILVER FOX ' + S + ' WINS ' + ev);
      else if (vet) ageOpts.push('LIFE BEGINS AT ' + age + '! ' + S + ' WINS ' + ev, S + ' ROLLS BACK THE YEARS', 'OLD HAND ' + S + ' DOES IT AGAIN', 'EXPERIENCE COUNTS: ' + S + ' WINS AT ' + age);
      head = fresh(ageOpts.length && Math.random() < 0.3 ? ageOpts : opts.concat(ageOpts));
      const theEv = /^The /.test(d.ev) ? d.ev : 'the ' + d.ev, by = d.margin + ' shot' + (d.margin > 1 ? 's' : '');
      sub = pick([age + '-year-old ' + (d.tier === 0 ? 'amateur ' : '') + 'wins by ' + by + ' at ' + d.course, name + ' wins on ' + parWords(d.tp) + ' at ' + d.course,
        (d.margin === 1 ? 'One shot the difference' : 'A ' + d.margin + '-shot win') + ' for the ' + age + '-year-old at ' + d.course, 'Finishes on ' + parWords(d.tp) + ', ' + by + ' clear of ' + d.runner,
        d.runner + ' left in ' + name + '\'s wake at ' + d.course]);
      const open = pick([
        name + ', ' + age + ', won ' + theEv + (d.major ? ', one of golf\'s four majors,' + (d.prize ? ' and with it ' + d.prize + ',' : '') : '') + ' at ' + d.course + ' on ' + parWords(d.tp) + ', ' + by + ' clear of ' + d.runner + '.',
        'It was ' + name + '\'s day at ' + d.course + '. The ' + age + '-year-old finished on ' + parWords(d.tp) + ' to win ' + theEv + (d.major ? ', a major' + (d.prize ? ' worth ' + d.prize : '') + ',' : '') + ' by ' + by + ', with ' + d.runner + ' the best of the rest.',
        d.runner + ' gave chase, but nobody could live with ' + name + ' at ' + d.course + '. A total of ' + parWords(d.tp) + ' was good enough for ' + (d.margin === 1 ? 'a one-shot' : 'a ' + d.margin + '-shot') + ' win in ' + theEv + (d.major ? ', ' + P.his + (d.prize ? ' ticket to ' + d.prize : ' place among the major winners') : '') + '.',
        'They will be talking about this one in the bar at ' + d.course + ' for years. ' + name + ' (' + age + ') took ' + theEv + (d.major ? ', a major,' : '') + ' on ' + parWords(d.tp) + ', ' + by + ' ahead of ' + d.runner + '.']);
      const count = d.wins === 1 ? pick(['A first title, and surely not the last.', 'Remember the name: it is ' + P.his + ' first win.', 'It is ' + P.his + ' first win, and ' + P.he + ' looked like ' + P.he + ' had been doing it for years.'])
        : pick(['It is ' + P.his + ' ' + (NTH[d.wins] || ordinal(d.wins)) + ' win as a ' + (d.tier === 0 ? 'golfer' : 'professional') + '.', 'That makes ' + d.wins + ' wins and counting.', 'Win number ' + d.wins + ' goes in the bag.', 'That is ' + d.wins + ' titles now, and the mantelpiece is getting crowded.']);
      const colour = d.margin >= 5 ? pick(['The rest of the field were playing for second from the turn. ', 'It was over long before the last putt dropped. ', '']) : d.margin === 1 ? pick(['It went right down to the wire. ', 'Nobody in the gallery dared breathe on the last green. ', '']) : pick(['The crowd stayed long after the final putt. ', 'The champagne was warm, but nobody minded. ', 'The scorers were home in time for tea. ', '', '']);
      body = open + ' ' + count + ' ' + colour + (kid ? 'Asked how ' + P.he + ' would celebrate, ' + P.he + ' said ' + P.he + ' had a maths test on Monday. ' : old ? 'Rivals half ' + P.his + ' age were left scratching their heads. ' : '') + '"' + pick(QUOTES) + '," said ' + S.charAt(0) + S.slice(1).toLowerCase() + ' afterwards.';
    } else if (kind === 'card') {
      head = fresh((young ? [age + '-YEAR-OLD ' + S + ' TURNS PRO', 'SCHOOL OF HARD KNOCKS: ' + S + ' PASSES TOUR SCHOOL'] : age >= 30 ? ['NEVER TOO LATE: ' + S + ', ' + age + ', EARNS TOUR CARD', S + ' GETS THE CARD AT LAST'] : []).concat([S + ' EARNS TOUR CARD', 'TOUR SCHOOL GRADUATE ' + S + ' TURNS PRO', 'CARD SHARP! ' + S + ' MAKES IT', S + ' JOINS THE PAID RANKS', 'PRO-FESSIONAL: ' + S + ' GETS THE CARD']));
      sub = 'Top ten at Tour School: ' + name + ' joins the professional ranks'; body = name + ', ' + age + ', came through four nerve-shredding rounds to earn a place on the Regional Tour. "Now the hard work starts," ' + P.he + ' said, before being reminded the hard work had just finished.';
    } else if (kind === 'promo') {
      head = fresh([S + ' STEPS UP TO THE ' + d.tier.toUpperCase(), 'GOING UP! ' + S + ' PROMOTED', S + ' CLIMBS THE LADDER', 'MOVING ON UP: ' + S, 'NEXT STOP, THE ' + d.tier.toUpperCase() + ', FOR ' + S, S + ' OUTGROWS THE OLD TOUR', 'UPWARDLY MOBILE ' + S]);
      sub = 'A season to remember earns a place on the ' + d.tier; body = name + ', ' + age + ', finished ' + ordinal(d.rank) + ' on the season\'s points list and moves up to the ' + d.tier + ' next season. The bigger purses await, and so do the bigger names.';
    } else if (kind === 'retire') {
      head = fresh(['THE LAST ROUND: ' + S + ' BOWS OUT', 'THANKS FOR THE MEMORIES, ' + S, S + ' HANGS UP THE SPIKES', 'END OF AN ERA: ' + S + ' RETIRES', 'FAREWELL, ' + S, S + ' CALLS IT A DAY']);
      sub = d.wins + ' win' + (d.wins === 1 ? '' : 's') + (d.majors ? ', ' + d.majors + ' major' + (d.majors > 1 ? 's' : '') : '') + ' in ' + d.seasons + ' season' + (d.seasons === 1 ? '' : 's');
      body = name + ' has retired at ' + d.to + '. ' + (d.majors ? 'A major champion, ' + P.he + ' leaves the game as one of its greats. ' : d.wins ? 'A tour winner who gave it everything. ' : 'Never a winner, but never short of effort. ') +
        '"I will miss it," ' + P.he + ' said, "but not the three-putts." Word is that another ' + S.charAt(0) + S.slice(1).toLowerCase() + ' is already practising on the range.';
    } else if (kind === 'wr1') {
      head = fresh([S + ' IS WORLD NUMBER ONE', 'TOP OF THE WORLD: ' + S, 'NUMERO UNO! ' + S + ' CLIMBS TO THE SUMMIT', 'NOBODY BETTER: ' + S + ' IS NUMBER ONE', 'THE VIEW FROM THE TOP: ' + S, S + ' TOPS THE WORLD RANKING']);
      sub = 'The new world number one, at ' + age; body = name + ' has gone to the top of the world ranking for the first time. ' + (young ? 'Nobody so young has been there in years.' : vet ? 'Proof, if any were needed, that it is never too late.' : 'The hard part now is staying there.');
    } else if (kind === 'champ') {
      head = fresh([S + ' IS WORLD CHAMPION', 'TOP OF THE WORLD! ' + S + ' TAKES THE TITLE', 'CHAMPION OF THE WORLD: ' + S, 'SEASON OF ' + S, 'THE YEAR OF ' + S, S + ' CROWNED THE BEST ON THE PLANET']);
      sub = 'World Tour champion at ' + age; body = name + ' finished the season top of the World Tour points list. ' + (young ? 'At just ' + age + ', the rest of the tour may be in for a long decade.' : vet ? 'At ' + age + ', it is the crowning moment of a long career.' : 'It is the biggest prize in the game.');
    } else if (kind === 'moon') {
      head = fresh([S + ' CONQUERS THE MOON', 'ONE GIANT LEAP FOR ' + S, 'OUT OF THIS WORLD! ' + S + ' BEATS THE GROUNDSKEEPER', 'LUNATIC! ' + S + ' WINS ON THE MOON', 'THE GROUNDSKEEPER IS BEATEN']);
      sub = 'The legend of Tranquility loses for the first time' + (d.tries > 1 ? ', at attempt number ' + d.tries : '');
      body = 'Nobody had ever beaten The Groundskeeper on his own course. Then came ' + name + '. Nine holes on the Moon, drives hanging in a black sky, gravity that pulls the ball sideways, and a man who has mown those fairways for a thousand years. ' + P.He + ' beat him. "I would like to thank gravity, or the lack of it," ' + P.he + ' said, with the Earth rising behind ' + P.him + '.';
    } else if (kind === 'cup') {
      head = fresh(['HOME HEROES! CUPBOARD IS OURS', S + ' AND CO. BRING HOME THE CUPBOARD', 'CUPBOARD LOVE! HOME WIN THE CUP', 'THE CUPBOARD IS FULL!', 'HOME SWEET HOME: THE CUP STAYS WITH US', 'TEAM SPIRIT! ' + S + ' HELPS HOME TO GLORY']);
      sub = 'Home beat the Rest of the World ' + d.score; body = 'Home won ' + K.CUP.name + ' ' + d.score + ' at ' + d.course + ', with ' + name + ' contributing ' + d.mine + ' point' + (d.mine === 1 ? '' : 's') + '. The celebrations went on long into the night, and the trophy was briefly lost in the hotel lift.';
    }
    return { head: head, sub: sub, body: body, cap: pick(CAPTIONS), s: save.career ? save.career.season : 0, age: age };
  }
  function addNews(kind, d) { const st = story(kind, d); news.push(st); save.cuttings = (save.cuttings || []).concat([st]); }
  function paperHtml(st) {
    return '<div style="background:#f3eedf;color:#1b1b1b;padding:18px 20px;border-radius:6px;font-family:Georgia,serif;box-shadow:inset 0 0 40px rgba(120,100,60,0.25)">' +
      '<div style="text-align:center;border-bottom:3px double #1b1b1b;padding-bottom:6px"><div style="font:900 34px/1 Georgia,serif;letter-spacing:2px">THE DAILY DIVOT</div>' +
      '<div style="display:flex;justify-content:space-between;font-size:11px;margin-top:6px;text-transform:uppercase;letter-spacing:1px"><span>Season ' + st.s + '</span><span>Golf\'s favourite newspaper</span><span>50p</span></div></div>' +
      '<div style="font:900 30px/1.08 Georgia,serif;text-transform:uppercase;margin:14px 0 8px">' + st.head + '</div>' +
      '<div style="font:italic 16px Georgia,serif;margin-bottom:10px;border-bottom:1px solid #1b1b1b;padding-bottom:8px">' + st.sub + '</div>' +
      '<div style="display:flex;gap:14px;align-items:flex-start"><div style="flex:0 0 120px;height:120px;background:repeating-linear-gradient(45deg,#cfc7b0,#cfc7b0 2px,#ddd5bf 2px,#ddd5bf 6px);display:flex;align-items:center;justify-content:center;font:italic 11px Georgia,serif;color:#555;text-align:center;padding:6px">' + (st.cap || 'Our photographer was in the car park') + '</div>' +
      '<div style="font:15px/1.45 Georgia,serif;column-count:1">' + st.body + '</div></div></div>';
  }
  // Shows any front pages waiting, one after another, then carries on.
  function showNews(then) {
    if (!news.length) return then();
    const st = news.shift();
    showCard('<div class="sub">Tomorrow\'s paper</div>' + paperHtml(st) + '<p class="dim">Saved to the press cuttings in your trophy cabinet.</p><div class="btns"><button class="btn primary" data-act="next">' + (news.length ? 'Next page' : 'Continue') + '</button></div>', { next: function () { showNews(then); } });
    $('card').scrollTop = 0;
  }
  function newsBtn() { return news.length ? '<button class="btn primary" data-act="paper">Read tomorrow\'s paper</button>' : ''; }

  // ---------- The Rider Cupboard ----------
  function half(x) { const w = Math.floor(x + 1e-9); return (w || x < 0.5 ? w : '') + (x - w > 0.25 ? '½' : ''); }
  function cupNames(team, idx) { return idx.map(function (i) { return team[i].you ? '<b>You</b>' : team[i].n; }).join(' & '); }
  function cupBoardHtml(c) {
    const cu = c.cup, s = cu.sess[cu.day]; if (!s) return '';
    const L = K.cupLive(c);
    return '<p>Cup: <b style="color:#5b8fe0">Home ' + half(L.done[0]) + '</b> · <b style="color:#ef6a5c">Rest of the World ' + half(L.done[1]) + '</b> <span class="dim">(projected ' + half(L.proj[0]) + '-' + half(L.proj[1]) + ')</span></p>' +
      '<table><tr><th>' + K.CUP.fmtName[s.fmt] + '</th><th class="n">Score</th></tr>' + s.matches.map(function (m) {
        const lead = m.up > 0 ? 0 : m.up < 0 ? 1 : -1, ym = m.you && mp && mp.match && mp.match.cup ? mp.match : null, up = ym ? ym.up : m.up;
        const txt = ym ? (up ? Math.abs(up) + ' UP' : 'All square') + (ym.played ? ' thru ' + ym.played : '') : K.cupMargin(m), ld = ym ? (up > 0 ? 0 : up < 0 ? 1 : -1) : lead;
        return '<tr><td>' + cupNames(c.cup.home, m.h) + ' <span class="dim">v</span> ' + cupNames(c.cup.away, m.a) + '</td><td class="n" style="color:' + (ld === 0 ? '#5b8fe0' : ld === 1 ? '#ef6a5c' : '') + '">' + (m.done && m.up === 0 ? 'Halved' : txt) + '</td></tr>';
      }).join('') + '</table>';
  }
  function cupSaveLive() {
    const c = save.career; if (!c || !c.cup || !mp || !mp.match) return;
    c.cup.live = { players: JSON.parse(JSON.stringify(mp.players)), up: mp.match.up, played: mp.match.played, round: { wx: save.round.wx, seed: save.round.seed, cond: save.round.cond, tee: save.round.tee } };
    persist();
  }
  function cupMatchSetup(c) {
    const cu = c.cup, s = K.cupSession(c), m = s.matches.find(function (x) { return x.you; });
    const mk = function (a, side) { return a.you ? { name: 'You', side: side, scores: [] } : Object.assign(aiGolfer(a.n, K.cupLevel(a.s)), { side: side, scores: [] }); };
    const H = m.h.map(function (i) { return mk(cu.home[i], 0); }), A = m.a.map(function (i) { return mk(cu.away[i], 1); });
    H.sort(function (a) { return a.name === 'You' ? -1 : 1; });
    let players;
    if (s.fmt === 'foursomes') players = [{ name: 'You & ' + H[1].name, side: 0, crew: H, scores: [] }, { name: A[0].name + ' & ' + A[1].name, side: 1, crew: A, scores: [] }];
    else players = H.concat(A);
    const nm = function (g) { return g.map(function (x) { return x.name; }).join(' and '); };
    return { players: players, fmt: s.fmt, sideNames: [s.fmt === 'singles' ? 'You' : 'You and ' + H[1].name, nm(A)], m: m };
  }
  function startCupMatch(c) {
    const cu = c.cup, live = cu.live, st = cupMatchSetup(c), title = K.CUP.name + ' · ' + K.CUP.fmtName[st.fmt];
    const o = { players: st.players, fmt: st.fmt, len: 18, halve: true, cup: true, title: title, sideNames: st.sideNames, course: cu.course, onEnd: cupMatchEnd };
    if (live) { o.players = live.players; o.up = live.up; o.played = live.played; o.round = live.round; }
    startTeamMatch(o);
  }
  function cupMatchEnd(result, m) {
    const c = save.career, cu = c.cup, day = cu.day, s = K.cupFinishSession(c, { up: m.up, played: m.played });
    const xp = result === 'won' ? 400 : result === 'halved' ? 200 : 100; addXp(xp);
    cu.mine = (cu.mine || []).concat([result]);
    if (result === 'won') grant('cuppoint');
    if (cu.mine.length === 3 && cu.mine.every(function (r) { return r === 'won'; })) grant('cupclean');
    let h = '<table><tr><td>Your point</td><td class="n gold">' + (result === 'won' ? '1' : result === 'halved' ? '½' : '0') + '</td></tr><tr><td>Experience</td><td class="n gold">+' + xp + ' XP</td></tr></table>' +
      '<p>' + K.CUP.fmtName[s.fmt] + ' finished. ' + (cu.over ? '' : 'After day ' + (day + 1) + ':') + '</p>' + cupScoreHtml(c) + sessionTable(c, s);
    if (cu.over) h += cupOverHtml(c);
    persist(); return h;
  }
  function cupScoreHtml(c) { const p = c.cup.pts; return '<h2><span style="color:#5b8fe0">Home ' + half(p[0]) + '</span> <span class="dim">-</span> <span style="color:#ef6a5c">' + half(p[1]) + ' Rest of the World</span></h2>'; }
  function sessionTable(c, s) {
    return '<table><tr><th>' + K.CUP.fmtName[s.fmt] + '</th><th class="n">Result</th></tr>' + s.matches.map(function (m) {
      return '<tr><td>' + cupNames(c.cup.home, m.h) + ' <span class="dim">v</span> ' + cupNames(c.cup.away, m.a) + '</td><td class="n" style="color:' + (m.r === 1 ? '#5b8fe0' : m.r === 0 ? '#ef6a5c' : '') + '">' + (m.r === 0.5 ? 'Halved' : (m.r === 1 ? 'Home ' : 'RoW ') + K.cupMargin(m)) + '</td></tr>';
    }).join('') + '</table>';
  }
  function cupOverHtml(c) {
    const cu = c.cup, won = cu.winner === 0, kept = cu.winner < 0;
    let h = '<p class="' + (won || (kept && cu.holder === 0) ? 'gold' : 'bad') + '"><b>' + (kept ? 'Twelve points each: the cup is shared and ' + (cu.holder === 0 ? 'Home keep it' : 'the Rest of the World keep it') + ' as holders.' : won ? 'Home win ' + K.CUP.name + '!' : 'The Rest of the World win ' + K.CUP.name + '.') + '</b></p>';
    if (cu.youIn && won) { trophy('cup', K.CUP.name + ' winner'); grant('cupwin'); addXp(1500); addNews('cup', { score: half(cu.pts[0]) + '-' + half(cu.pts[1]), course: C.courses[cu.course].name, mine: (cu.mine || []).reduce(function (t, r) { return t + (r === 'won' ? 1 : r === 'halved' ? 0.5 : 0); }, 0) }); h += '<p class="gold">Cup winner\'s bonus: +1,500 XP.</p>'; sfx.cup(); }
    if (cu.youIn && kept && cu.holder === 0) { trophy('cup', K.CUP.name + ' retained'); addXp(750); h += '<p class="gold">Holders retain: +750 XP.</p>'; }
    return h;
  }
  // The season is over: in a cup year that comes first, then the season's verdict.
  function endOfSeason(c) {
    if (K.cupYear(c) && !c.cup) {
      const cu = K.cupBegin(c);
      if (cu.youIn) {
        grant('cupteam'); if (c.sponsor) addCoins(20000);
        return '<p class="gold"><b>Season over, and you have been ' + (cu.picked ? 'handed a captain\'s pick' : 'selected automatically, ' + cu.rank + ' on the home points list,') + ' for ' + K.CUP.name + '!</b> Home against the Rest of the World, twelve a side, three days at ' + C.courses[cu.course].name + '. Go to the career screen to play your matches.' + (c.sponsor ? ' Your sponsor pays a 20,000-coin team bonus.' : '') + '</p>';
      }
      K.cupSimAll(c);
      return '<p><b>' + K.CUP.name + '</b>: you were ' + cu.rank + ' on the home points list and ' + (cu.rank <= 16 ? 'missed out on a captain\'s pick.' : 'nowhere near the team.') + ' The result without you: Home ' + half(cu.pts[0]) + ', Rest of the World ' + half(cu.pts[1]) + '.</p>' + seasonEnd(c);
    }
    return seasonEnd(c);
  }
  function showCup() {
    const c = save.career, cu = c.cup, hdr = '<div class="sub">' + K.CUP.name + ' · ' + C.courses[cu.course].name + ' · holders: ' + (cu.holder === 0 ? 'Home' : 'Rest of the World') + '</div>';
    if (cu.over) {
      return showCard(hdr + cupScoreHtml(c) + cu.sess.map(function (s) { return sessionTable(c, s); }).join('') + '<div class="btns"><button class="btn primary" data-act="fin">Finish the season</button></div>',
        { fin: function () { const h = seasonEnd(c) + achHtml(); persist(); showCard('<div class="sub">Career</div><h2>Season complete</h2>' + h + '<div class="btns">' + newsBtn() + '<button class="btn' + (news.length ? '' : ' primary') + '" data-act="career">Continue</button></div>', { career: function () { news = []; showCareer(); }, paper: function () { showNews(showCareer); } }); } });
    }
    const s = K.cupSession(c), st = cupMatchSetup(c), opp = st.sideNames[1], live = cu.live;
    const teams = '<table><tr><th style="color:#5b8fe0">Home</th><th style="color:#ef6a5c">Rest of the World</th></tr>' + cu.home.map(function (a, i) { return '<tr><td>' + (a.you ? '<b>You</b>' : a.n) + '</td><td>' + cu.away[i].n + '</td></tr>'; }).join('') + '</table>';
    const desc = { fourball: 'Fourballs: you and your partner each play your own ball; the better score of the two counts on each hole.', foursomes: 'Foursomes: you and your partner share one ball and take alternate shots. You tee off on the odd holes, your partner on the even ones.', singles: 'Singles: twelve head-to-head matches. You are out last, so your match may decide the cup.' }[s.fmt];
    persist();
    showCard(hdr + cupScoreHtml(c) + '<p><b>Day ' + (cu.day + 1) + ' of 3.</b> ' + desc + ' All matches are over 18 holes, and a match level after 18 is halved for half a point each. 12½ points wins the cup; at 12-12 the holders keep it.</p>' +
      '<p>Your match: <b>' + st.sideNames[0] + '</b> against <b>' + opp + '</b>' + (live ? ', ' + (live.up ? (live.up > 0 ? 'you are ' : 'you are down ') + Math.abs(live.up) + (live.up > 0 ? ' up' : '') : 'all square') + ' after ' + live.played + '.' : '.') + '</p>' + cupBoardHtml(c) +
      '<div class="btns"><button class="btn primary" data-act="play">' + (live ? 'Continue your match (hole ' + (live.played + 1) + ')' : 'Play your match') + '</button><button class="btn" data-act="teams">Teams</button><button class="btn" data-act="back">Back</button></div>',
      { back: showMenu, play: function () { startCupMatch(c); },
        teams: function () { showCard(hdr + '<h2>The teams</h2>' + teams + '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>', { back: showCup }); } });
  }
  function trophy(kind, name) {
    { const rank = kind === 'major' || kind === 'champ' || kind === 'cup' ? 3 : kind === 'win' ? 2 : 1;      // a fanfare for the moment: one at a time, the biggest wins
      if (!(fanfareNow && !fanfareNow.ended && !fanfareNow.paused && fanfareNow.rank >= rank)) {
        if (fanfareNow) fanfareNow.pause(); fanfareNow = sample(rank === 3 ? 'fanfareBig' : rank === 2 ? 'fanfare' : 'fanfareSmall', rank === 3 ? 0.5 : 0.42); if (fanfareNow) fanfareNow.rank = rank; } }
    save.trophies = save.trophies || []; save.trophies.push({ k: kind, n: name, s: save.career ? save.career.season : 0, g: save.gen || 1, who: save.career ? save.career.pname : '' }); if ((save.ngp || 0) > 0 && (kind === 'win' || kind === 'major')) grant(kind === 'major' ? 'ngpmajor' : 'ngpwin'); }
  function seasonEnd(c) {
    const ns = K.nextSeason(c); save.career = ns.career;
    if (ns.career.age > 55) { ns.career.age = 55; ns.career.retired = 'age'; }        // nobody plays on for ever
    if (ns.promoted) { grant('promo'); if (!ns.amateur) { trophy('promo', 'Promoted to the ' + K.TIERS[ns.career.tier].name); addNews('promo', { tier: K.TIERS[ns.career.tier].name, rank: ns.rank }); } }
    if (ns.champion) { grant('world'); trophy('champ', 'World Tour champion'); c.age = ns.career.age - 1; addNews('champ', {}); }
    if (ns.promoted || ns.champion) sfx.level();
    const agel = ns.career.retired ? ' At 55, that was your final season: time to retire.' : ' You are now ' + ns.career.age + '.';
    if (ns.amateur) return '<p class="gold"><b>Season over: you finished ' + ns.rank + ' on the order of merit.</b> ' + (ns.promoted ? 'With your tour card in your pocket you turn professional: next season is on the ' + K.TIERS[ns.career.tier].name + '!' : 'No tour card this year, so it is another season as an amateur.') + agel + '</p>';
    return '<p class="gold"><b>Season over: you finished ' + ns.rank + ' on points.</b> ' + (ns.promoted ? 'Promoted to the ' + K.TIERS[ns.career.tier].name + '!' : ns.champion ? 'You are World Tour champion!' : 'Not enough for promotion this year, so it is another season on the ' + ns.tierName + '.') + agel + '</p>';
  }
  function careerAfterRound(total, diff, cardHtml, pa) {
    const c = save.career, ev = K.currentEvent(c), rnd = c.event.rnd + 1;
    if (pa && c.event.partner && c.event.rnd === 0) {          // pro-am day: settle the team competition
      const pr = K.proamResult(c, pa.tp); addCoins(pr.prize); c.earnings += pr.prize;
      if (pr.pos === 1) trophy('proam', ev.n + ' team prize, with ' + c.event.partner.n);
      cardHtml += '<p class="gold">Pro-am: you and ' + c.event.partner.n + ' finished ' + pr.pos + ' of ' + pr.teams + ' teams at ' + fmtPar(pa.tp) + '. Team prize +' + pr.prize.toLocaleString('en-GB') + ' coins.</p>';
    }
    K.endRound(c, diff, total);
    { const ss = c.ss = c.ss || { events: 0, rounds: 0, toPar: 0, wins: 0, top10: 0, cuts: 0, money: 0 }; ss.rounds++; ss.toPar += diff; }
    const missed = !!c.event.missed; if (missed) K.simRest(c);
    if (ev.r >= 3 && rnd === 2 && !missed && !ev.noCut) grant('cut');
    const cutNote = ev.r >= 3 && rnd === 2 && !missed && !ev.noCut ? '<p class="gold">You made the cut, which fell at ' + fmtPar(c.event.cutLine) + '.</p>' : ev.r >= 3 && rnd === 1 ? '<p class="dim">The cut comes after round 2: the top half and ties play on, and missing it means no prize money.</p>' : '';
    if (!missed && rnd < ev.r) {
      const rows = K.board(c, 0, 0), me = rows.find(function (x) { return x.you; }); persist();
      return showCard('<div class="sub">' + ev.n + ' · Round ' + rnd + ' of ' + ev.r + '</div><h2>' + total + ' <span class="dim">(' + fmtPar(diff) + ')</span></h2>' + cardHtml +
        '<p>You are <b class="gold">' + me.label + '</b> of ' + rows.length + ' at ' + fmtPar(me.tp) + ' with ' + (ev.r - rnd) + ' round' + (ev.r - rnd > 1 ? 's' : '') + ' to play.</p>' + cutNote + boardTable(rows, 'To par') +
        '<div class="btns"><button class="btn primary" data-act="career">Continue</button>' + shareBtn() + '</div>', { career: showCareer, sharecard: saveShareCard });
    }
    if (!ev.qs && !c.event.po) {
      const rows0 = K.board(c, 0, 0), lead = rows0.filter(function (x) { return x.tp === rows0[0].tp; });
      if (lead.length > 1 && lead.some(function (x) { return x.you; })) return playoffIntro(c, ev, lead, cardHtml);
    }
    eventResult(c, ev, cardHtml);
  }
  function eventResult(c, ev, cardHtml) {
    const board = K.board(c, 0, 0), res = K.finishEvent(c);
    addCoins(res.prize + res.sponsorPay + (res.wearPay || 0));
    const ss = c.ss = c.ss || { events: 0, rounds: 0, toPar: 0, wins: 0, top10: 0, cuts: 0, money: 0 };
    ss.events++; ss.money += res.prize + res.sponsorPay + (res.wearPay || 0); if (res.missed) ss.cuts++; else if (!res.qs) { if (res.pos === 1) ss.wins++; if (res.pos <= 10) ss.top10++; }
    if (res.wr && res.wr <= 10) grant('wr10'); if (res.wr === 1 && res.wrBefore !== 1) { grant('wr1'); addNews('wr1', {}); }
    const exBase = [300, 600, 1000, 1500][c.tier], exF = res.missed ? 0 : res.qs ? (res.card ? 0.8 : res.advanced ? 0.3 : 0.1) * 3 : res.pos === 1 ? 1 : res.pos <= 3 ? 0.6 : res.pos <= 10 ? 0.35 : res.pos <= res.field / 2 ? 0.15 : 0.05;
    const evXp = Math.round(exBase * exF * (res.major ? 2 : 1) / 10) * 10; if (evXp) addXp(evXp);
    if (res.pos === 1 && !res.qs) {
      trophy(res.major ? 'major' : 'win', res.name + (ev.prize ? ', ' + ev.prize : ''));
      if (ev.c === 7) save.blazer = true;
      const rival = board.find(function (x) { return !x.you; }), me2 = board.find(function (x) { return x.you; });
      addNews('win', { prize: ev.prize, ev: res.name, tier: c.tier, major: !!res.major, course: C.courses[ev.c].name, tp: fmtPar(res.toPar), margin: Math.max(1, rival.tp - me2.tp), runner: rival.name, wins: c.wins });
    }
    if (res.qs === 2 && res.card) { trophy('card', 'Tour card earned at Tour School'); addNews('card', {}); }
    if (res.pos === 1 && !res.qs) { grant('win'); if (res.major) { grant('major'); save.career.majors = (save.career.majors || 0) + 1; if (save.career.majors >= 4) grant('slam'); } }
    if (!res.missed && res.pos <= 10 && !res.qs) grant('top10');
    let h = '<div class="sub">' + res.name + ' · Final result</div><h2 class="' + (res.missed ? 'bad' : res.pos <= 3 ? 'good' : '') + '">' + (res.missed ? 'Missed the cut' : res.pos === 1 && !res.qs ? 'You won!' : 'Finished ' + res.label + ' of ' + res.field) + '</h2>' + cardHtml +
      (res.qs === 1 ? '<p class="' + (res.advanced ? 'gold' : 'bad') + '"><b>' + (res.advanced ? 'You are through to the final stage of Tour School.' : 'Not in the top 20: Tour School ends here for this year.') + '</b></p>' : '') +
      (res.qs === 2 ? '<p class="' + (res.card ? 'gold' : 'bad') + '"><b>' + (res.card ? 'You have earned your tour card!' : 'Outside the top ten: no tour card this year.') + '</b></p>' : '') +
      (res.missed ? '<p>The cut fell at ' + fmtPar(res.cutLine) + ' and you were ' + fmtPar(res.toPar) + ' after two rounds, ' + (res.toPar - res.cutLine) + ' too many. No prize money, no sponsor payment and no season points.</p>' : '') +
      '<p>' + (res.pos === 1 ? 'Winning score ' : res.missed ? 'Your 36-hole total ' : 'Your total ') + fmtPar(res.toPar) + (res.pos === 1 ? '' : '. Won by ' + res.winner + ' at ' + fmtPar(res.winTp)) + '.</p>' +
      '<table>' + (res.qs ? '' : '<tr><td>' + (res.amateur ? 'Expense vouchers' : 'Prize money') + '</td><td class="n gold">+' + res.prize.toLocaleString('en-GB') + ' coins</td></tr>') +
      (res.wearPay ? '<tr><td>' + res.wearName + ' clothing contract</td><td class="n gold">+' + res.wearPay.toLocaleString('en-GB') + ' coins</td></tr>' : '') +
      (res.sponsorPay ? '<tr><td>' + res.sponsorName + (res.bonusHit ? ' retainer and bonus' : ' retainer') + '</td><td class="n gold">+' + res.sponsorPay.toLocaleString('en-GB') + ' coins</td></tr>' : '') +
      (res.qs ? '' : '<tr><td>Season points</td><td class="n">+' + res.points + '</td></tr>') + (res.wr ? '<tr><td>World ranking</td><td class="n">' + res.wr.toLocaleString('en-GB') + (res.wrBefore && res.wrBefore !== res.wr ? ' <span class="' + (res.wr < res.wrBefore ? 'good' : 'bad') + '">(' + (res.wr < res.wrBefore ? 'up ' : 'down ') + Math.abs(res.wrBefore - res.wr).toLocaleString('en-GB') + ')</span>' : '') + '</td></tr>' : '') + (evXp ? '<tr><td>Finishing position' + (res.major ? ' (major: double)' : '') + '</td><td class="n gold">+' + evXp.toLocaleString('en-GB') + ' XP</td></tr>' : '') + '</table>' + boardTable(board, 'To par') +
      (res.eliteNew && res.eliteNew.length ? '<p class="gold"><b>' + res.eliteNew.join(' and ') + (res.eliteNew.length > 1 ? ' want' : ' wants') + ' you in their Tour issue equipment.</b> See the offer on the career screen.</p>' : '') +
      (res.wearEnded ? '<p>Your ' + res.wearName + ' clothing contract has ended. You keep the kit.</p>' : '') +
      (res.sponsorEnded ? '<p>Your ' + res.sponsorName + ' contract has ended.</p>' : '') +
      (c.offers.length ? '<p class="gold">You have ' + c.offers.length + ' sponsor offer' + (c.offers.length > 1 ? 's' : '') + ' waiting in the career screen.</p>' : '');
    if (res.seasonOver) h += endOfSeason(c);
    h += achHtml();
    persist(); if (res.pos === 1 && !res.qs) sfx.cup();
    showCard(h + '<div class="btns">' + newsBtn() + '<button class="btn' + (news.length ? '' : ' primary') + '" data-act="career">Continue</button></div>', { career: function () { news = []; showCareer(); }, paper: function () { showNews(showCareer); } });
  }

  // ---------- Play-off ----------
  // Tied for the lead after the last round: sudden death on the 18th. Lowest score on a hole goes on; everyone else is out.
  function rivalLevel(c, s) { const t = K.TIERS[c.tier]; return clamp(Math.round([3, 5, 7, 8.5][c.tier] + (t.avg - s) * 0.5), 1, 10); }
  function playoffIntro(c, ev, lead, cardHtml) {
    c.event.poPending = { lead: lead.filter(function (x) { return !x.you; }).map(function (x) { return x.idx; }), card: cardHtml }; persist();
    const names = lead.map(function (x) { return x.you ? '<b>You</b>' : x.name; });
    showCard('<div class="sub">' + ev.n + ' · Final round</div><h2>Play-off!</h2><p>' + names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] + ' are tied for the lead at ' + fmtPar(lead[0].tp) + '.</p>' +
      '<p>Sudden death on the 18th: the lowest score on each play-off hole goes through, everyone else is out. The last one standing takes the title.</p>' +
      '<div class="btns"><button class="btn primary" data-act="go">To the 18th tee</button></div>', { go: function () { startPlayoff(c, ev); } });
  }
  function startPlayoff(c, ev) {
    const po = c.event.poPending, ros = c.event.roster || c.roster;
    const players = [{ name: 'You', scores: [] }].concat(po.lead.map(function (i) { return Object.assign(aiGolfer(ros[i].n, rivalLevel(c, ros[i].s)), { idx: i, scores: [] }); }));
    mp = { cur: -1, players: players, playoff: { n: 1, ev: ev, idxs: po.lead.slice() } };
    save.round = { course: ev.c, hole: C.count - 1, scores: [], xp: 0, mp: true, tee: K.teeFor(ev.r - 1, ev.r) };
    startHole(C.count - 1);
    toast('Play-off hole 1. ' + golfer(mp.players[mp.cur]).name + ' to play', 3000);
  }
  function playoffHoleDone() {
    const P = mp.playoff, sc = mp.players.map(function (q) { return q.scores[q.scores.length - 1]; }), lo = Math.min.apply(null, sc);
    const stay = mp.players.filter(function (q, i) { return sc[i] === lo; }), out = mp.players.filter(function (q, i) { return sc[i] !== lo; });
    const you = stay.some(function (q) { return q.name === 'You'; }), c = save.career;
    let h = '<div class="sub">' + P.ev.n + ' · Play-off hole ' + P.n + '</div>';
    const tbl = '<table>' + mp.players.map(function (q, i) { return '<tr><td>' + q.name + '</td><td class="n ' + (sc[i] === lo ? 'good' : 'bad') + '">' + sc[i] + '</td></tr>'; }).join('') + '</table>';
    if (you && stay.length > 1) {                      // still alive: back to the tee with whoever matched you
      mp.players = stay; P.n++;
      return showCard(h + '<h2>Still all square</h2>' + tbl + (out.length ? '<p>' + out.map(function (q) { return q.name; }).join(' and ') + (out.length > 1 ? ' are' : ' is') + ' out.</p>' : '') +
        '<p>Back to the 18th tee for play-off hole ' + P.n + '.</p><div class="btns"><button class="btn primary" data-act="go">Play on</button></div>', { go: function () { startHole(C.count - 1); } });
    }
    let win;
    if (you) { win = 'you'; h += '<h2 class="good">You win the play-off!</h2>' + tbl; grant('playoff'); }
    else { const w = stay[Math.floor(Math.random() * stay.length)]; win = w.idx; h += '<h2 class="bad">' + w.name + ' wins the play-off</h2>' + tbl + (stay.length > 1 ? '<p>' + w.name + ' came through the rest of the play-off after you went out.</p>' : ''); }
    const card = c.event.poPending.card + '<p class="gold">Play-off: ' + (win === 'you' ? 'won' : 'lost') + ' at the ' + ordinal(P.n) + ' extra hole.</p>';
    c.event.po = { win: win }; delete c.event.poPending; mp = null; save.round = null; persist();
    showCard(h + '<div class="btns"><button class="btn primary" data-act="go">Final result</button></div>', { go: function () { eventResult(c, P.ev, card); } });
  }

  // How many items in the pro shop you could buy right now: not owned, for sale, not blocked by a sponsor contract, and within your coins.
  function shopCount() {
    const coins = save.coins || 0, c = save.career, spn = c && c.sponsor ? K.sponsorById(c.sponsor.id) : null, wd = c && c.wearDeal ? K.sponsorById(c.wearDeal.id) : null;
    let n = 0;
    const scan = function (set, owned, deal) {
      Object.keys(set).forEach(function (cat) { set[cat].items.forEach(function (it) {
        if (owned[it.id] || it.elite || !(it.price > 0) || it.price > coins) return;
        if (deal && deal.cat === cat && deal.ids.indexOf(it.id) < 0) return;
        n++;
      }); });
    };
    scan(GEAR, save.gear.owned, spn); scan(APPAREL, save.wear.owned, wd);
    return n;
  }
  function shopBadge() { const n = shopCount(); return n ? '<span class="badge" title="Items you can afford">' + n + '</span>' : ''; }
  function showShop(back) {
    let h = '<div class="sub">Pro shop</div><h2>' + (save.coins || 0).toLocaleString('en-GB') + ' coins</h2>' +
      '<p>Coins come from career mode: tournament prize money, sponsors and challenge matches. Anything you buy is yours to keep, and you can swap between items you own at any time. The very best equipment, marked Tour issue, is never for sale: it comes only from a sponsor, and only after a big result on the World Tour.</p>';
    Object.keys(GEAR).forEach(function (cat) {
      h += '<table><tr><th colspan="3">' + GEAR[cat].label + '</th></tr>';
      GEAR[cat].items.forEach(function (it) {
        const own = save.gear.owned[it.id], eq = save.gear.eq[cat] === it.id;
        const spn = save.career && save.career.sponsor ? K.sponsorById(save.career.sponsor.id) : null, locked = spn && spn.cat === cat && spn.ids.indexOf(it.id) < 0;
        const el = it.elite ? K.SPONSORS.find(function (x) { return x.elite && x.ids[0] === it.id; }) : null;
        h += '<tr><td><b>' + it.name + '</b>' + (it.elite ? ' <span class="badge">Tour issue</span>' : '') + '<br><span class="dim">' + it.desc + (el && !own ? ' Offered by ' + el.name + ' after ' + el.need + ' on the World Tour.' : '') + '</span></td><td class="n">' + (own || it.elite ? '' : it.price.toLocaleString('en-GB')) + '</td><td class="n" style="width:110px">' +
          (eq ? '<span class="gold">In the bag</span>' : locked ? '<span class="dim">' + spn.name + ' contract</span>' : it.elite && !own ? '<span class="dim">Sponsor only</span>' : own ? '<button class="btn" style="padding:6px 12px" data-act="equip" data-cat="' + cat + '" data-id="' + it.id + '">Use</button>'
            : '<button class="btn primary" style="padding:6px 12px" data-act="buy" data-cat="' + cat + '" data-id="' + it.id + '"' + ((save.coins || 0) < it.price ? ' disabled' : '') + '>Buy</button>') + '</td></tr>';
      });
      h += '</table>';
    });
    h += '<h2 style="margin-top:18px">Apparel</h2><p class="dim">Mostly about the look, with small effects: cap for the sweet spot, shirt for pressure, trousers for rain, shoes for sloping lies, glove for tempo. The best item in each slot comes only from a clothing sponsor.</p>';
    const wd = save.career && save.career.wearDeal ? K.sponsorById(save.career.wearDeal.id) : null;
    Object.keys(APPAREL).forEach(function (cat) {
      h += '<table><tr><th colspan="3">' + APPAREL[cat].label + '</th></tr>';
      APPAREL[cat].items.forEach(function (it) {
        const own = save.wear.owned[it.id], eq = save.wear.eq[cat] === it.id, locked = wd && wd.cat === cat && wd.ids.indexOf(it.id) < 0;
        const el = it.elite ? K.SPONSORS.find(function (x) { return x.elite && x.ids[0] === it.id; }) : null;
        const sw = '<span style="display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px;border:1px solid rgba(255,255,255,.3);background:#' + ('00000' + it.col.toString(16)).slice(-6) + '"></span>';
        h += '<tr><td>' + sw + '<b>' + it.name + '</b>' + (it.elite ? ' <span class="badge">Tour issue</span>' : '') + '<br><span class="dim">' + it.desc + (el && !own ? ' Offered by ' + el.name + ' after ' + el.need + ' on the World Tour.' : '') + '</span></td><td class="n">' + (own || it.elite ? '' : it.price.toLocaleString('en-GB')) + '</td><td class="n" style="width:110px">' +
          (eq ? '<span class="gold">Wearing</span>' : locked ? '<span class="dim">' + wd.name + ' contract</span>' : it.elite && !own ? '<span class="dim">Sponsor only</span>' : own ? '<button class="btn" style="padding:6px 12px" data-act="wequip" data-cat="' + cat + '" data-id="' + it.id + '">Wear</button>'
            : '<button class="btn primary" style="padding:6px 12px" data-act="wbuy" data-cat="' + cat + '" data-id="' + it.id + '"' + ((save.coins || 0) < it.price ? ' disabled' : '') + '>Buy</button>') + '</td></tr>';
      });
      h += '</table>';
    });
    h += '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>';
    const top = $('card').scrollTop;
    showCard(h, { back: back,
      equip: function (b) { save.gear.eq[b.getAttribute('data-cat')] = b.getAttribute('data-id'); persist(); sfx.tick(); showShop(back); },
      wequip: function (b) { save.wear.eq[b.getAttribute('data-cat')] = b.getAttribute('data-id'); persist(); sfx.tick(); showShop(back); },
      wbuy: function (b) {
        const cat = b.getAttribute('data-cat'), it = APPAREL[cat].items.find(function (x) { return x.id === b.getAttribute('data-id'); });
        if ((save.coins || 0) < it.price) return;
        sample('buy', 0.4); save.coins -= it.price; save.wear.owned[it.id] = 1; save.wear.eq[cat] = it.id; grant('dressed'); achFresh = []; persist(); sfx.level(); showShop(back);
      },
      buy: function (b) {
        const cat = b.getAttribute('data-cat'), it = GEAR[cat].items.find(function (x) { return x.id === b.getAttribute('data-id'); });
        if (!it || save.coins < it.price) return;
        sample('buy', 0.4); save.coins -= it.price; save.gear.owned[it.id] = 1; save.gear.eq[cat] = it.id;
        grant('shopper'); if (Object.keys(GEAR).every(function (k) { return save.gear.eq[k] !== GEAR[k].items[0].id; })) grant('fullbag');
        achFresh = []; persist(); sfx.level(); showShop(back);
      } });
    $('card').scrollTop = top;
  }
  function showSkills(back) {
    let h = '<div class="sub">Level ' + save.level + ' · ' + rank() + '</div><h2>Skills</h2>' +
      '<p>Skill points available: <b class="gold">' + save.points + '</b>. You earn one each time you level up. Level ' + MAX_LEVEL + ' is the ceiling, which gives ' + (MAX_LEVEL - 1) + ' points for ' + SKILLS.length * MAX_SKILL + ' slots, so choose what kind of golfer you want to be.' + (save.level < MAX_LEVEL ? ' Next level: ' + save.xp.toLocaleString('en-GB') + ' of ' + xpNeed(save.level).toLocaleString('en-GB') + ' XP.' : ' You have reached it.') + '</p>';
    SKILLS.forEach(function (s) {
      const l = save.skills[s.id]; let pips = '';
      for (let i = 0; i < MAX_SKILL; i++) pips += '<i class="' + (i < l ? 'on' : '') + '"></i>';
      h += '<div class="skill"><div class="txt"><b>' + s.name + '</b> <span class="dim">' + l + '/' + MAX_SKILL + '</span><div>' + s.desc + '</div><div class="pips">' + pips + '</div></div>' +
        '<button data-act="up" data-id="' + s.id + '"' + (save.points < 1 || l >= MAX_SKILL ? ' disabled' : '') + '>+</button></div>';
    });
    h += '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>';
    showCard(h, { back: back, up: function (b) {
      const id = b.getAttribute('data-id');
      if (save.points > 0 && save.skills[id] < MAX_SKILL) { save.skills[id]++; save.points--; persist(); sfx.tick(); showSkills(back); }
    } });
  }
  // Season by season: where you played, how you scored and what you won. The current season is shown as it stands.
  function careerHistory() {
    const c = save.career; if (!c) return '';
    const rows = (c.hist || []).slice(), cur = c.ss ? Object.assign({ s: c.season, tour: K.TIERS[c.tier].name, age: c.age, rank: null, pts: c.pts, wr: K.worldRank(c), live: true }, c.ss) : null;
    if (cur) rows.push(cur);
    if (!rows.length) return '';
    const best = c.wrBest ? '<p class="dim">Best world ranking: ' + c.wrBest.toLocaleString('en-GB') + '.</p>' : '';
    return '<table><tr><th>Season</th><th>Tour</th><th class="n">Age</th><th class="n">Events</th><th class="n">Avg</th><th class="n">Wins</th><th class="n">Top 10</th><th class="n">Cuts missed</th><th class="n">Coins</th><th class="n">Finish</th><th class="n">World</th></tr>' +
      rows.map(function (r) {
        const avg = r.rounds ? (r.toPar / r.rounds >= 0 ? '+' : '') + (r.toPar / r.rounds).toFixed(1) : '-';
        return '<tr><td>' + r.s + (r.live ? ' (now)' : '') + '</td><td>' + r.tour.replace(' Circuit', '').replace(' Tour', '') + '</td><td class="n">' + (r.age || '') + '</td><td class="n">' + (r.events || 0) + '</td><td class="n">' + avg + '</td><td class="n">' + (r.wins || 0) + '</td><td class="n">' + (r.top10 || 0) + '</td><td class="n">' + (r.cuts || 0) + '</td><td class="n">' + (r.money || 0).toLocaleString('en-GB') + '</td><td class="n">' + (r.rank ? ordinal(r.rank) : '-') + '</td><td class="n">' + (r.wr ? r.wr.toLocaleString('en-GB') : '-') + '</td></tr>';
      }).join('') + '</table>' + best;
  }
  function showStats(back) {
    const s = save.stats, pct = function (a, b) { return b ? Math.round(100 * a / b) + '%' : '-'; };
    const recent = s.history.slice(-5), avg = recent.length ? recent.reduce(function (a, b) { return a + b; }, 0) / recent.length : null;
    const rows = [['Rounds played', s.rounds], ['Best round', s.best === null ? '-' : s.best + ' (' + fmtPar(s.best - 72) + ')'],
      ['Average, last 5 rounds', avg === null ? '-' : avg.toFixed(1)],
      ['Estimated handicap', avg === null ? '-' : Math.max(0, avg - 72).toFixed(1)],
      ['Fairways hit', pct(s.fwHit, s.fwTry)], ['Greens in regulation', pct(s.gir, s.holes)],
      ['Putts per hole', s.holes ? (s.putts / s.holes).toFixed(2) : '-'], ['Longest drive', s.longest ? s.longest + ' yd' : '-'],
      ['Driving distance (average)', s.drvN ? Math.round(s.drvSum / s.drvN) + ' yd' : '-'],
      ['Approach finish when on in regulation', s.proxN ? Math.round(s.proxSum / s.proxN) + ' ft' : '-'],
      ['Putts per green in regulation', s.gir ? ((s.girPutts || 0) / s.gir).toFixed(2) : '-'],
      ['Scrambling (par or better after missing the green)', pct(s.scr || 0, s.scrTry || 0)],
      ['Sand saves', pct(s.sandSave || 0, s.sandTry || 0)],
      ['Three-putts', s.holes ? (s.threePutt || 0) + ' (' + pct(s.threePutt || 0, s.holes) + ' of holes)' : '-'],
      ['Pars', s.pars], ['Birdies', s.birdies], ['Eagles or better', s.eagles], ['Holes in one', s.hio]];
    const bb = s.bestBy || {}, rec = s.rec || {};
    let cr = '<table><tr><th>Course records</th><th class="n">Best round</th><th class="n">Best ball</th></tr>';
    C.courses.forEach(function (c) {
      if (!courseOpen(c) && !(save.moon && save.moon.beat)) return;
      const hs2 = (rec[c.index] || {}).holes || [], full = hs2.filter(function (x) { return x != null; }).length === 18;
      cr += '<tr><td>' + c.name + '</td><td class="n">' + (bb[c.index] != null ? bb[c.index] : '-') + '</td><td class="n">' + (full ? hs2.reduce(function (a, b) { return a + b; }, 0) : '-') + '</td></tr>';
    });
    cr += '</table><p class="dim">Best ball is your lowest score on each hole added together.</p>';
    const got = save.ach || {};
    const al = '<table><tr><th colspan="2">Achievements: ' + ACH.filter(function (a) { return got[a.id]; }).length + ' of ' + ACH.length + '</th></tr>' +
      ACH.map(function (a) { return '<tr><td class="' + (got[a.id] ? 'gold' : 'dim') + '">' + a.name + '</td><td class="n ' + (got[a.id] ? 'gold' : 'dim') + '">' + (got[a.id] ? 'Done' : '+' + a.xp + ' XP') + '</td></tr>'; }).join('') + '</table>';
    showCard('<div class="sub">Level ' + save.level + ' · ' + rank() + '</div><h2>Records</h2><table>' +
      rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td class="n">' + r[1] + '</td></tr>'; }).join('') + '</table>' + cr + careerHistory() + al +
      '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>', { back: back });
  }
  function showTrophies() {
    const cup = '<svg width="20" height="20" viewBox="0 0 24 24" style="vertical-align:-4px;margin-right:8px"><path fill="#e3c16a" d="M6 3h12v5a6 6 0 0 1-12 0zM11 13.5h2V18h-2zM8 18h8v3H8z"/><path fill="none" stroke="#e3c16a" stroke-width="1.6" d="M6 5H3.5v1.5A3.5 3.5 0 0 0 7 10.5M18 5h2.5v1.5A3.5 3.5 0 0 1 17 10.5"/></svg>';
    const T = save.trophies || [], c = save.career, sec = function (title, kinds) {
      const rows = T.filter(function (x) { return kinds.indexOf(x.k) >= 0; });
      return '<table><tr><th colspan="2">' + title + ' (' + rows.length + ')</th></tr>' + (rows.length ? rows.map(function (x) { return '<tr><td>' + cup + x.n + (save.gen > 1 && x.who ? ' <span class="dim">· ' + x.who + '</span>' : '') + '</td><td class="n dim">' + (x.s ? 'Season ' + x.s : '') + '</td></tr>'; }).join('') : '<tr><td class="dim" colspan="2">Nothing on this shelf yet.</td></tr>') + '</table>';
    };
    const got = ACH.filter(function (a) { return save.ach[a.id]; });
    showCard('<div class="sub">Trophy cabinet</div><h2>' + (T.length ? T.length + ' in the cabinet' : 'An empty cabinet, for now') + '</h2>' +
      (c && c.wins > T.filter(function (x) { return x.k === 'win' || x.k === 'major'; }).length ? '<p class="dim">Career wins: ' + c.wins + '. Wins from before the cabinet was built are counted here but have no trophy.</p>' : '') +
      hallHtml() + sec('Majors', ['major']) + sec('Tournament wins', ['win']) + sec('Tour cards, promotions and titles', ['card', 'promo', 'champ', 'cup']) + sec('Match play and pro-am', ['chal', 'proam']) + (T.some(function (x) { return x.k === 'moon'; }) ? sec('Beyond the Earth', ['moon']) : '') +
      '<table><tr><th colspan="2">Press cuttings (' + (save.cuttings || []).length + ')</th></tr>' + ((save.cuttings || []).length ? save.cuttings.map(function (x, i) { return '<tr><td><i>' + x.head + '</i><div class="dim">' + x.sub + '</div></td><td class="n"><button class="btn" style="padding:6px 12px" data-act="cut" data-id="' + i + '">Read</button></td></tr>'; }).reverse().join('') : '<tr><td class="dim" colspan="2">Win something and the papers will notice.</td></tr>') + '</table>' +
      eggsHtml() + '<table><tr><th colspan="2">Achievements (' + got.length + ' of ' + ACH.length + ')</th></tr>' + ACH.map(function (a) { return '<tr><td class="' + (save.ach[a.id] ? '' : 'dim') + '">' + a.name + '</td><td class="n ' + (save.ach[a.id] ? 'gold' : 'dim') + '">' + (save.ach[a.id] ? 'Unlocked' : 'Locked') + '</td></tr>'; }).join('') + '</table>' +
      '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>', { back: showMenu,
      cut: function (b) { const st = save.cuttings[+b.getAttribute('data-id')]; showCard('<div class="sub">Press cuttings</div>' + paperHtml(st) + '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>', { back: showTrophies }); $('card').scrollTop = 0; } });
  }
  if (window.speechSynthesis) speechSynthesis.onvoiceschanged = function () { voicePick = null; };
  function showSettings() {
    const sure = function (b, label, fn) { if (b.getAttribute('data-sure')) fn(); else { b.setAttribute('data-sure', '1'); b.textContent = label; } };
    showCard('<div class="sub">Settings</div><h2>Settings</h2>' +
      '<div class="btns"><button class="btn" data-act="sound">Sound: ' + (save.sound ? 'on' : 'off') + '</button><button class="btn" data-act="voice">Commentary voice: ' + (save.voice === false ? 'off' : 'on') + '</button>' +
      '<button class="btn" data-act="stick">Controller swing: ' + (save.stick ? 'right stick' : 'three presses') + '</button><button class="btn" data-act="golfer">Golfer: ' + (save.golfer === 'f' ? 'woman' : 'man') + '</button><button class="btn" data-act="grass">Grass: ' + ({ off: 'off', low: 'low', high: 'high' })[save.grass || 'low'] + '</button><button class="btn" data-act="gfx">Graphics: ' + ({ low: 'Low', medium: 'Medium', high: 'High' })[save.gfx || 'medium'] + '</button>' + (ballsOpen().length > 1 ? '<button class="btn" data-act="ballsel">Ball: ' + (BALLS.find(function (b) { return b.id === save.ball; }) || BALLS[0]).n + '</button>' : '') + (eggs().f.konami ? '<button class="btn" data-act="retro">Retro mode: ' + (save.retro ? 'on' : 'off') + '</button>' : '') + '</div>' +
      (save.perf ? '<p class="dim">The graphics detail was lowered automatically because the game was running slowly (' + (save.perf >= 2 ? 'no shadows, ' : '') + (save.perf >= 3 ? 'reduced' : 'standard') + ' resolution). <button class="btn" data-act="perf">Restore full detail</button></p>' : '') +
      '<p>Commentator: <select class="inp" id="voiceSel"><option value=""' + (save.voiceName ? '' : ' selected') + '>Lewis (recorded)</option>' + (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter(function (v) { return /^en/i.test(v.lang); }).map(function (v) {
        return '<option' + (v.name === save.voiceName ? ' selected' : '') + '>' + v.name.replace(/</g, '') + '</option>'; }).join('') + '</select> <button class="btn" data-act="vtest">Test</button></p>' +
      '<p class="dim">The commentary always appears as a caption. Lewis is recorded and sounds the same everywhere; the other voices are your browser\'s own and vary from one computer to another. Either way it needs sound switched on.</p>' +
      '<p>Back up your progress: your save lives in this browser, and clearing your browsing data, or some browsers\' privacy settings, can wipe it. Export a save file now and then, and import it to carry on here or on another computer.</p>' +
      '<p>Make it easier or harder: a switch for each aid.</p><div class="btns"><button class="btn" data-act="diff">Difficulty' + (Object.keys(save.aid || {}).length ? ': ' + Object.keys(save.aid).length + ' changed' : ': standard') + '</button></div>' +
      '<div class="btns"><button class="btn" data-act="hitch">Pause log' + (hitches.length ? ': ' + hitches.length : '') + '</button></div>' +
      '<div class="btns"><button class="btn" data-act="exp">Export save file</button><button class="btn" data-act="imp">Import save file</button><button class="btn" data-act="tips">Show the first-time tips again</button></div><input type="file" id="impFile" accept=".json,application/json" style="display:none">' +
      '<p>Start again: these cannot be undone.</p>' +
      '<div class="btns"><button class="btn danger" data-act="rstats">Reset records and statistics</button><button class="btn danger" data-act="rcareer">Reset career mode</button></div>' +
      '<div class="btns"><button class="btn danger" data-act="rall">Reset everything and start from scratch</button></div>' +
      '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>',
      { back: showMenu, diff: showDifficulty, hitch: function () { showHitches(); }, sound: function () { save.sound = !save.sound; persist(); showSettings(); },
        voice: function () { save.voice = save.voice === false; persist(); if (save.voice) speak('Welcome to Obviously You’re Not A Golfer.'); showSettings(); },
        vtest: function () { const v = $('voiceSel').value; save.voiceName = v || null; voicePick = null; persist(); const was = save.voice; save.voice = true; speak('Oh, that has found the cabbage.'); save.voice = was; },
        golfer: function () { save.golfer = save.golfer === 'f' ? 'm' : 'f'; persist(); showSettings(); },
        stick: function () { save.stick = !save.stick; persist(); showSettings(); },
        ballsel: function () { const o = ballsOpen(), i = o.findIndex(function (b) { return b.id === save.ball; }); save.ball = o[(i + 1) % o.length].id; View.setBall(save.ball); persist(); showSettings(); },
        retro: function () { save.retro = !save.retro; persist(); resize(); showSettings(); },
        gfx: function () { save.gfx = ({ low: 'medium', medium: 'high', high: 'low' })[save.gfx || 'medium']; View.setQuality(save.gfx); resize(); persist(); showSettings(); },
        grass: function () { save.grass = ({ low: 'high', high: 'off', off: 'low' })[save.grass || 'low']; View.setGrass(save.grass); persist(); showSettings(); },
        exp: function () { exportSave(); },
        perf: function () { save.perf = 0; if (save.perfFrom) { save.gfx = save.perfFrom.gfx; save.grass = save.perfFrom.grass; save.perfFrom = null; } else if (save.grass === 'off') save.grass = 'low'; applyDetail(); persist(); perfHold = 12; perfStop = true; showSettings(); },
        tips: function (b) { save.tips = {}; persist(); b.textContent = 'Tips will show on your next round'; },
        imp: function () { importSave(); },
        rstats: function (b) { sure(b, 'Click again to clear all records', function () { save.stats = blankSave().stats; save.ach = {}; save.trophies = []; save.cuttings = []; persist(); showSettings(); }); },
        rcareer: function (b) { sure(b, 'Click again to wipe your career', function () { save.career = null; if (save.round && save.round.career) save.round = null; persist(); showSettings(); }); },
        rall: function (b) { sure(b, 'Click again to wipe level, skills, coins, equipment, career and records', function () { save = blankSave(); persist(); showMenu(); }); } });
  }
  // 29 Nov: the 2D layer's effects that first appear at the strike (the gold line and PURE with their glows, the meter's flash, the symbols)
  // are drawn once, all but invisibly, in the first frames of each hole, so the browser builds what it needs for them before the swing.
  let warm2 = 0;
  function warm2d() {
    ctx.save(); ctx.globalAlpha = 0.02; ctx.translate(40, 40);
    ctx.strokeStyle = 'rgba(244,205,96,0.9)'; ctx.lineWidth = 3; ctx.shadowColor = '#f4cd60'; ctx.shadowBlur = 8; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(60, 30); ctx.lineTo(160, 10); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.setLineDash([9, 8]); ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(160, 50); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,248,214,0.5)'; ctx.beginPath(); ctx.roundRect(0, 60, 160, 30, 10); ctx.fill();
    ctx.font = '900 30px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(14,30,20,0.9)'; ctx.strokeText('PURE PERFECT', 120, 130);
    ctx.fillStyle = '#f4cd60'; ctx.shadowColor = '#fff1b8'; ctx.shadowBlur = 14; ctx.fillText('PURE PERFECT', 120, 130);
    ctx.fillStyle = '#fff7d6'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 8; ctx.fillRect(0, 150, 5, 30); ctx.shadowBlur = 0;
    ctx.font = '600 13px "Segoe UI", sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText('\u25B2 \u25BC \u2605 \u2212 \u00B0 \u00B7 0123456789 yd ft', 120, 200);
    ctx.restore();
  }
  function showDifficulty() {
    const acts = { back: showSettings, std: function () { save.aid = {}; persist(); spData = 0; showDifficulty(); } };
    AIDS.forEach(function (a) {
      acts['aid_' + a.id] = function () {
        const cur = (save.aid && save.aid[a.id]) || a.o[0][0], i = a.o.findIndex(function (o) { return o[0] === cur; }), nx = a.o[(i + 1) % a.o.length][0];
        save.aid = save.aid || {}; if (nx === a.o[0][0]) delete save.aid[a.id]; else save.aid[a.id] = nx;
        persist(); spData = 0; showDifficulty();
      };
    });
    showCard('<div class="sub">Settings</div><h2>Difficulty</h2>' +
      '<p>A switch for each aid, all standard to start with. No effect on XP, coins, records or the computer players. ' + (save.round && save.round.daily ? '<b>You are in a daily challenge, which always plays on standard.</b>' : 'The daily challenge always plays on standard.') + '</p>' +
      AIDS.map(function (a) {
        const cur = (save.aid && save.aid[a.id]) || a.o[0][0], o = a.o.find(function (o) { return o[0] === cur; }) || a.o[0], std = cur === a.o[0][0];
        return '<div class="aid"><div><b>' + a.n + '</b><div class="dim">' + a.t + '</div></div><button class="btn' + (std ? '' : ' primary') + '" data-act="aid_' + a.id + '">' + o[1].charAt(0).toUpperCase() + o[1].slice(1) + '</button></div>';
      }).join('') +
      '<div class="btns"><button class="btn" data-act="std">All standard</button><button class="btn primary" data-act="back">Back</button></div>', acts);
  }
  function showHelp(back) {
    showCard('<div class="sub">How to play</div><h2>Three clicks to swing</h2>' +
      '<p>Press <b>Space</b> (or the Swing button) to start the meter, again to set your power, then, after the marker pauses for a moment, a third time as it returns to the white line. Stop early and the ball fades or slices right. Stop late and it draws or hooks left.</p>' +
      '<div class="keys"><b>Click the course or map</b><span>Aim at that spot</span><b>&larr; &rarr;</b><span>Fine-tune aim (hold Shift for bigger steps)</span>' +
      '<b>&uarr; &darr;</b><span>Change club</span><b>Spin ball</b><span>Click the ball, bottom left, or use W A S D (Q resets): back or top spin, draw or fade</span><b>T</b><span>Shot type: full, punch (low, under trees), pitch, chip (low and running) or flop (high and soft). The game suggests one near the green</span><b>Space</b><span>Swing</span><b>Esc</b><span>Cancel a swing, or pause</span></div>' +
      '<p>A controller works too; press any button on it to wake it.</p><div class="keys"><b>A</b><span>Swing, and press the outlined button in menus</span><b>B</b><span>Cancel a swing, close a tip, or go back in menus</span><b>Left stick</b><span>Aim: the further you push, the faster it turns. Hold the left trigger for fine steps. The d-pad left and right also aims</span><b>Bumpers</b><span>Change club (or d-pad up and down)</span><b>Right stick</b><span>Spin: push and hold to add it. Y clears it</span><b>X</b><span>Shot type</span><b>Start</b><span>Pause</span></div>' +
      '<p>Settings has a <b>Controller swing</b> switch for swinging with the right stick instead of three presses. Pull the stick all the way back and hold it while the meter fills, a little quicker with the longer clubs, then push it forward through the middle when the power is right. How straight you push is the strike. Hold it back and to the left and push through to the front right for a draw, back and to the right for a fade; the further off straight, the more it bends. Let the stick go back to the middle, or press B, to cancel. With the stick swing on, the d-pad up and down sets top and back spin, and the bumpers change club.</p>' +
      '<p>The power scale shows the full carry of the club in hand from a good lie, and the gold marker shows the distance to the pin. On a full swing the line near the top of the scale is that full carry. Go past it into the red and the ball flies up to 7% further, but the sweet spot shrinks and a mis-hit curves more. Holes climb and drop: an uphill shot comes down short and a downhill one flies on, so the Plays figure, the gold pin marker on the meter and the landing ring all allow for the slope. They do not allow for the lie: that is yours to judge. Rough and sand cost distance, control and spin, and the first cut a little of each; the Lie effect, top right, gives the likely loss of carry as a range, and how the ball is sitting tells you where in the range it falls (sitting up near the top, sitting down or plugged near the bottom). The air matters as well: warm air and the thin air of the mountain and desert courses carry the ball further, cold air shortens it, and the Air line in the conditions panel gives the effect when there is one; the meter does not allow for it. Conditions also shift a little through a round: the greens quicken and the ground firms as it dries (in rain both soften), the wind usually picks up, and the air warms. A sloping stance shows its effect there too: ball above your feet pulls and draws, below pushes and fades, uphill flies higher and shorter. Move the mouse over the course or the map to measure any spot: the distance from your ball, the climb or drop to it, and what is left from there to the pin. Backspin flies higher and stops quickly, topspin flies lower and runs.</p>' +
      '<p>On the green a faint grid of 3 ft squares runs from your ball towards the hole, and a bead runs along every side of every square. A bead runs the way the ground falls along its line, faster where the fall is steeper, and sits still where the ground is level. So the beads on the lines towards the hole show whether the putt climbs or falls, and the beads on the lines across it show which way it will break and how sharply. The panel, top right, gives the facts: the distance in feet, how far the hole is above or below the ball, the green\'s speed as a stimpmeter reading (the higher the number, the quicker the green; it changes with the set-up, the weather and through the round) and which way the grain runs. A putt runs on a little with the grain, holds up into it and drifts with it across; it is strongest on the warm-weather greens of Red Mesa, Coral Bay and Azalea National, and there is none on the Moon. The gold dotted line is the start of your read: the path a putt takes along your aim at the pace for the distance. It shows only the first part of the roll, and more of it with each point of Putting skill; the rest of the break, and the pace, are yours to judge. The same grid shows for chips and pitches from close to the green.</p>' +
      '<p>Every hole earns XP for scoring, fairways, greens in regulation and one-putts. Each level gives a skill point to spend on Power, Accuracy, Spin Control, Recovery, Putting or Composure. You also earn coins to spend in the pro shop on clubs, balls and apparel (cap, shirt, trousers, shoes and glove, each with a small effect), and new courses unlock in free play at levels 4, 8, 10, 12, 16 and 20. Coins come only from career mode: tournaments pay by finishing position, sponsors pay on top, and each season brings a few match-play challenges. Tees move back with each round of a tournament, and events of three or four rounds have a cut after round two. Crowds, grandstands and scoreboards grow as you climb the tours. Free play is practice and earns a tenth of the XP. Pins and tees move every round, and the wind gusts, so check it before you swing. Every round also has its own season and course set-up (green speed, firmness, rough), three objectives worth a bonus, and the odd good or bad lie. Late in a tournament or a tight match the pressure builds: the meter quickens and the sweet spot shrinks, unless you have trained Composure. In water, a stream or a canyon you take a one-stroke penalty and choose your relief: drop within two club-lengths of where the ball went in, drop back on the line from the hole, or play again from where you were, never nearer the hole. Out of bounds, marked by white stakes and a dotted line, is always stroke and distance. If you are stuck, the pause menu lets you declare the ball unplayable for the same choices. Each World Tour major has its own course and its own conditions every year: The Invitational at Azalea National (pine straw, greens like glass), The Pros\' Championship at Kettle Lakes (long, soft, water everywhere), The National Open at Cedar Hollow (brutal rough, par 70) and The Breakwater Open at Royal Breakwater (a gale, rock-hard fairways, deep pot bunkers, gorse). They unlock for free play at levels 24 to 36. After every second World Tour season comes The Rider Cupboard: Home against the Rest of the World, twelve a side, with fourballs, foursomes and singles over 18 holes, if you make the team. Wins and big moments make the front page of The Daily Divot, and every page is kept in your trophy cabinet. Multiplayer has 2 v 2 fourballs and foursomes too. A commentator passes judgement on your shots (the voice can be switched off in Settings), the label above the meter tells you what the stroke is for whenever it could go in, and your best shot is replayed at the end of the round. Multiplayer also has skins, a long-drive contest and closest to the pin. The Daily challenge on the main menu gives everyone the same nine holes, weather and set-up each day, so you can compare scores. Progress saves automatically in this browser; export a save file from Settings now and then to keep it safe.</p>' +
      '<p>Too easy or too hard? Settings has a Difficulty page with a switch for each aid: the pin marker, slope help, the aim line and landing ring, the putting grid, the putt read, the wind, the sweet spot and the meter speed. The daily challenge always plays on the standard settings.</p>' +
      '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>', { back: back });
  }

  // ---------- HUD ----------
  function updateHUD() {
    if (!hole) return;
    $('hHole').textContent = 'Hole ' + (holeIdx + 1); $('hPar').textContent = 'Par ' + hole.par + ' · ' + hole.yards + ' yd';
    $('hName').textContent = hole.name + (mp && mp.cur >= 0 ? ' · ' + golfer(mp.players[mp.cur]).name : '');
    { const ft = forText(); $('hStroke').textContent = (state === 'aim' || state === 'swing' ? strokes + 1 : strokes) + (ft ? ' · ' + ft : ''); }
    $('hScore').textContent = mp && mp.match ? matchText(mp.cur >= 0 && mp.players[mp.cur].side === 1 ? -mp.match.up : mp.match.up) + (dormie(mp.match) ? ', dormie' : '') : mp && mp.proam && mp.cur === 0 ? fmtPar(roundDiff()) : mp && mp.cur >= 0 ? fmtPar(mpToPar(mp.players[mp.cur])) : save.round && save.round.scores.length ? fmtPar(roundDiff()) : 'E';
    windShown = -1; windHUD();
    const d = distPin();
    $('hDist').textContent = d < 20 && (lie === 'green' || lie === 'fringe') ? Math.round(d * 3) + ' ft' : Math.round(d) + ' yd';
    $('hLie').textContent = (LIE_NAMES[lie] || lie) + (lieQ ? ', ' + lieQ.n : '') + (lie === 'green' && grainText() ? ', ' + grainText() : '');
    const c = CLUBS[club], av = availClubs(), k = av.indexOf(club);
    $('clubName').textContent = c.name;
    $('clubDist').textContent = c.putter ? 'Up to ' + Math.round(maxPutt * 3) + ' ft' : Math.round(shownCarryOf(c)) + ' yd carry';
    $('shotBtn').textContent = c.putter ? 'Putt' : TYPES[shotType].name; $('shotBtn').disabled = !!c.putter;
    stanceText = stanceLabel(); $('hStance').textContent = putting || lie === 'tee' ? 'Level' : stanceText; playsHUD();
    { const lr = lieRange(c), sf = stanceFx(c);
      $('hLieFx').textContent = lr ? lr + ' carry' : ''; $('hLieFxRow').classList.toggle('hidden', !lr);
      const at = putting ? '' : airText(); $('hAir').textContent = at; $('hAirRow').classList.toggle('hidden', !at);
      $('hStanceFx').textContent = sf; $('hStanceFxRow').classList.toggle('hidden', !sf); }
    $('clubPrev').disabled = k <= 0; $('clubNext').disabled = k >= av.length - 1;
    const inCareer = save.round && save.round.career && save.career && save.career.event;
    $('hPosRow').classList.toggle('hidden', !inCareer);
    if (inCareer) { const rows = K.board(save.career, roundDiff(), save.round.scores.length, true), me = rows.find(function (x) { return x.you; }); $('hPos').textContent = me.label + ' of ' + rows.length; }
    $('hLevel').textContent = 'Level ' + save.level; $('hCoins').textContent = (save.coins || 0).toLocaleString('en-GB');
    $('hPoints').textContent = save.points ? save.points + ' skill pt' + (save.points === 1 ? '' : 's') : rank();
    $('xpFill').style.width = (save.level >= MAX_LEVEL ? 100 : Math.min(100, Math.round(100 * save.xp / xpNeed(save.level)))) + '%';
  }
  const wctx = $('windCv').getContext('2d');
  function drawWind() {
    const c = wctx; c.clearRect(0, 0, 72, 72);
    c.strokeStyle = 'rgba(243,239,226,0.25)'; c.lineWidth = 1.5; c.beginPath(); c.arc(36, 36, 31, 0, 6.3); c.stroke();
    const wn = windNow();
    if (wn.mph < 1) return;
    c.save(); c.translate(36, 36); c.rotate(wn.dir - camYaw);
    const L = 10 + Math.min(16, wn.mph);
    c.strokeStyle = c.fillStyle = '#e3c16a'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, L); c.lineTo(0, -L + 6); c.stroke();
    c.beginPath(); c.moveTo(0, -L - 4); c.lineTo(9, -L + 9); c.lineTo(-9, -L + 9); c.closePath(); c.fill();
    c.restore();
  }

  // ---------- Putt read ----------
  // Slower grass between the ball and the green, along a line: the extra green-yards of pace it costs to roll through it.
  function offGreenCost(dir, upTo) {
    if (C.lieAt(hole, ball.x, ball.y) === 'green') return 0;
    const gr = surf('green').roll, sx = Math.sin(dir), sy = Math.cos(dir); let c = 0;
    for (let k = 0.25; k < Math.min(upTo, 25); k += 0.25) {
      const l = C.lieAt(hole, ball.x + sx * k, ball.y + sy * k); if (l === 'green') break;
      c += Math.max(0, surf(l).roll - gr) / gr * 0.25;
    }
    return c;
  }
  // Putter speed for a putt that should run `dist` yards on the green. From the fringe, half of the slower grass is allowed for
  // automatically; the other half is yours to judge, so a putt hit to the marker from off the green comes up a little short.
  const FRINGE_HELP = 0.5;
  // Grain on the greens (27 Nov: yes, but don't overdo it). Each green's grass leans one way (hole.grainA, set from the hole number), and
  // a rolling ball feels it as a very slight slope that way: about 0.15% on most courses, 0.3% on the warm-weather greens (Red Mesa, Coral Bay,
  // Azalea National). Down-grain putts run a touch faster, into the grain a touch slower, across it they drift a little with it. The read
  // line includes it. None on the Moon, or off the green.
  const GRAIN = { desert: 0.003, tropic: 0.003, azalea: 0.003, moon: 0 };
  function grainK() { return hole ? (GRAIN[hole.sid] !== undefined ? GRAIN[hole.sid] : 0.0015) : 0; }
  function grainAngle() { const h = (Math.sin((holeIdx + 1) * 12.9898 + (save.round ? save.round.course || 0 : 0) * 78.233) * 43758.5453) % 1; return Math.abs(h) * Math.PI * 2; }
  function rollSlope(x, y, l) {
    const sl = C.slopeAt(hole, x, y), k = l === 'green' ? grainK() : 0; if (!k) return sl;
    const a = grainAngle(); return { x: sl.x + Math.sin(a) * k * P.G, y: sl.y + Math.cos(a) * k * P.G };
  }
  // Which way the grain runs against the aim, as a fact (27 Nov: no "a touch quicker"; what it does to the putt is the player's to know).
  function grainDir() {
    if (!grainK()) return '';
    const a = grainAngle(), along = Math.cos(a - aim), side = Math.sin(a - aim);
    return along > 0.7 ? 'with' : along < -0.7 ? 'into' : side > 0 ? 'lr' : 'rl';
  }
  function grainText() {
    if (!putting) return '';
    return { 'with': 'down-grain', into: 'into the grain', lr: 'grain left to right', rl: 'grain right to left' }[grainDir()] || '';
  }
  function puttSpeed(dist, dir) { return Math.sqrt(2 * surf('green').roll * (dist + FRINGE_HELP * offGreenCost(dir, dist))); }
  // The read: the path of a putt struck along the aim at the pace for the distance. The player is shown the first part of it as a dotted
  // line, 15% at no Putting skill and 5% more for each point (27 Nov: taken out with the slope arrows, then put back; the arrows stayed
  // out and the contour grid shows the slopes). The computer players use the whole path.
  function calcPuttPath(whole) {
    const d = distPin(), v = puttSpeed(d + 0.5, aim);
    const b = { x: ball.x, y: ball.y, vx: Math.sin(aim) * v, vy: Math.cos(aim) * v }, pts = [[b.x, b.y]];
    for (let i = 0; i < 4000; i++) {
      const l = C.lieAt(hole, b.x, b.y);
      if (l === 'ob' || l === 'water') break;
      if (P.stepRoll(b, puttSurf(l), rollSlope(b.x, b.y, l), 1 / 120)) break;
      if (i % 4 === 0) pts.push([b.x, b.y]);
    }
    puttPath = whole ? pts : pts.slice(0, Math.max(2, Math.ceil(pts.length * (0.15 + 0.05 * play.skills.putting))));
    puttPath.aim = aim;
  }

  // ---------- Update ----------
  function update(dt) {
    let k = 1 - Math.exp(-dt * 5);
    if (state === 'menu') {
      menuT += dt * 0.05;
      camPosT.x = Math.sin(menuT) * 70; camPosT.y = -40 + Math.cos(menuT) * 30; camPosT.z = 26;
      camLookT.x = 0; camLookT.y = 190; camLookT.z = 0;
    } else if (!overlayOpen) {
      if (state === 'aim') {
        const turn = ((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0)) * (keys.Shift ? 4 : 1) + pad.turn;
        if (turn && !aiTurn()) { aim += turn * dt * (putting ? 5 : 9) * DEG; }
        aimCamera(false);
        const sl = stanceLabel(); if (sl !== stanceText) { stanceText = sl; $('hStance').textContent = sl; }
        if ((stanceFxT += dt) > 0.2) {            // the effect line follows the aim too, a few times a second
          stanceFxT = 0; const sf = stanceFx(CLUBS[club]); if ($('hStanceFx').textContent !== sf) { $('hStanceFx').textContent = sf; $('hStanceFxRow').classList.toggle('hidden', !sf); }
          if (lie === 'green') { const lt = (LIE_NAMES[lie] || lie) + (lieQ ? ', ' + lieQ.n : '') + (grainText() ? ', ' + grainText() : ''); if ($('hLie').textContent !== lt) $('hLie').textContent = lt; } }
        playsHUD();
      } else if (state === 'swing') {
        const sk = play.skills;
        if (meter.stick) { /* the stick drives the meter: see padSwing */ }
        else if (meter.phase === 'up') { meter.pos += (1 - ACC) / 1.3 * dt * aidK('meter'); if (meter.pos >= 1) { meter.pos = 1; lockPower(); } }
        else if (meter.phase === 'down' && meter.hold > 0) meter.hold -= dt;
        else if (meter.phase === 'down') {
          meter.pos -= meterDown() * dt;
          if (meter.pos <= 0) { meter.pos = 0; fire(-ACC); }
        }
      } else if (state === 'moving') {
        simAcc += dt * ffK; let n = 0;
        while (simAcc >= 1 / 240 && state === 'moving' && n++ < 40 * ffK) { simStep(1 / 240); simAcc -= 1 / 240; }
        trail.push([ball.x, ball.y, ball.z]); if (trail.length > 900) trail.shift();
        if (!shot.high && ball.z - ground(ball.x, ball.y) > 1.5) shot.high = true;
        if (shot.tv && tvStep()) k = 1 - Math.exp(-dt * 7);
        else if (!shot.putt) { chaseCamera(dt); k = 1 - Math.exp(-dt * (shot.landed ? 2.2 : 3.2)); }
      }
    }
    // golfer: backswing follows the meter up, downswing follows it back, then a follow-through
    if (state === 'swing' && meter) {
      const top = putting ? 0.4 : 3.5, pw = function (p) { return clamp((p - ACC) / (1 - ACC), 0, 1); };
      if (meter.phase === 'up') { swingS = top * Math.sin(pw(meter.pos) * Math.PI / 2); swingTop = swingS; }
      else if (meter.phase === 'down' && meter.hold <= 0) swingS = swingTop * clamp((meter.pos - ACC) / Math.max(0.01, meter.power * (1 - ACC)), -0.08, 1);
    } else if ((state === 'moving' || state === 'pause' || state === 'replay') && shot) {
      swingS += ((shot.putt ? -0.35 : -3.3 * (0.35 + 0.65 * (shot.power || 1))) - swingS) * (1 - Math.exp(-dt * 13));
    } else swingS += (0 - swingS) * (1 - Math.exp(-dt * 10));
    if (state === 'replay' && rp && !overlayOpen) {
      rp.t += dt * 55; const pts = rp.s.pts, i = Math.min(pts.length - 1, Math.floor(rp.t));
      ball.x = pts[i][0]; ball.y = pts[i][1]; ball.z = pts[i][2]; trail = pts.slice(0, i + 1);
      camLookT.x = ball.x; camLookT.y = ball.y; camLookT.z = ball.z; k = 1 - Math.exp(-dt * 8);
      if (i >= pts.length - 1) { rp.end += dt; if (rp.end > 1.3) endReplay(); }
    }
    ambTick(dt); if (state !== 'menu' && hole) windHUD();
    if ((state === 'moving' || state === 'done' || state === 'menu' || overlayOpen) && $('tip').classList.contains('show')) tipHide();
    ['x', 'y', 'z'].forEach(function (a) { camPos[a] += (camPosT[a] - camPos[a]) * k; camLook[a] += (camLookT[a] - camLook[a]) * k; });
    camYaw = Math.atan2(camLook.x - camPos.x, camLook.y - camPos.y);
  }

  // ---------- Rendering ----------
  function pathOf(pts, close) {
    let pen = false; ctx.beginPath();
    pts.forEach(function (p) {
      const q = View.project(p[0], p[1], p[2]);
      if (!q[2]) { pen = false; return; }
      if (pen) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); pen = true;
    });
    if (close) ctx.closePath();
  }
  function render() {
    if (!hole) return;
    View.setCamera(camPos, camLook);
    const ball0 = mp && mp.cur >= 0 ? mp.players[mp.cur] : null, moving = state === 'moving' || state === 'pause' || state === 'replay' || state === 'done';
    const who = ball0 ? (moving && shot && shot.by ? shot.by : golfer(ball0)) : null, fem = who ? (who.name === 'You' ? save.golfer === 'f' : !!who.fem) : save.golfer === 'f';
    const col = ball0 ? (mp.proam ? (who && who.ai ? MP_SHIRTS[1] : undefined) : mp.match && mp.match.team ? [0x1f4f9b, 0xc23a2e][ball0.side] : MP_SHIRTS[mp.cur]) : save.blazer && save.round && save.round.course === 7 ? 0x1e6b34 : undefined;      // a past champion wears the green blazer at Azalea National
    const bossCol = mp && mp.match && mp.match.boss && who && who.ai ? 0x3a4a2c : undefined;
    const kit = who && who.name !== 'You' ? null : { lower: wearItem('trousers').col, cap: wearItem('cap').col, shoes: wearItem('shoes').col, glove: wearItem('glove').col, shirt: wearItem('shirt').col };
    if (kit && festive() === 'xmas') { kit.cap = 0xc8102e; kit.pom = true; }
    if (state === 'aim' || state === 'swing') View.setGolfer({ x: ball.x, y: ball.y, aim: aim, s: swingS, idle: state === 'aim', putt: putting, club: CLUBS[club].id, col: bossCol !== undefined ? bossCol : col === undefined && kit ? kit.shirt : col, fem: fem, kit: kit });
    else if ((state === 'moving' || state === 'pause' || state === 'replay' || (state === 'done' && mood)) && shot && shot.from.x !== undefined)
      View.setGolfer({ x: shot.from.x, y: shot.from.y, aim: shot.aim, s: swingS, putt: shot.putt, club: shot.club ? shot.club.id : CLUBS[club].id, col: bossCol !== undefined ? bossCol : col === undefined && kit ? kit.shirt : col, fem: fem, kit: kit, mood: mood && state !== 'moving' && state !== 'replay' ? { type: mood.type, t: (performance.now() - mood.t0) / 1000 } : null });
    else View.setGolfer(null);
    // the tracer: drawn while the ball is in the air and for a moment after, then faded out (not on putts or chips along the ground)
    { const live = state === 'moving' && shot && !shot.putt; if (live) tracerT = performance.now();
      const age = (performance.now() - tracerT) / 1000, op = live ? 1 : Math.max(0, 1 - (age - 1.2) / 1.5);
      // 27 Nov: one line per shot, not two. The tracer takes over from the flat line below whenever it is showing; putts, low runners,
      // replays and pure strikes (whose line turns gold) keep the flat line and have no tracer.
      tracerOn = !!(shot && !shot.putt && save.tracer !== false && shot.high && !shot.pure);
      View.tracer(tracerOn ? trail : null, op); }
    // on and around the green: the putting grid, with beads that run downhill along its lines (27 Nov; it replaces the slope arrows)
    View.greenGrid((state === 'aim' || state === 'swing') && (putting || distPin() <= 35) && (aiTurn() || aid('grid') === 'on'), ball.x, ball.y, hole.pin.x, hole.pin.y);
    { const wn = windNow(), g0 = performance.now(); if (onMoon()) wn.mph = 0; View.frame(ball, state !== 'menu' && (state !== 'done' || Math.hypot(ball.x - hole.pin.x, ball.y - hole.pin.y) < HOLE_R), wn.dir, wn.mph); hGl += performance.now() - g0; }      // a holed ball stays visible, sitting in the cup
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
    if (state === 'menu') return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const aiming = state === 'aim' || state === 'swing', dx = Math.sin(aim), dy = Math.cos(aim);

    if (aiming) {
      const c = CLUBS[club], flat = putting ? 0 : shownCarryOf(c), len = putting ? Math.min(maxPutt, distPin() * 1.15) : aid('slope') === 'on' ? landLen(flat) : flat, pts = [], ra = aiTurn() ? 'on' : aid('ring');
      for (let i = 0; i <= 60; i++) { const d = 0.3 + (len - 0.3) * i / 60, x = ball.x + dx * d, y = ball.y + dy * d; pts.push([x, y, ground(x, y) + 0.06]); }
      if (putting) {                                  // on the green: longer dashes on a dark edge, easier on the eye
        ctx.setLineDash([14, 9]); ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(10,30,15,0.35)'; ctx.lineWidth = 4.5; pathOf(pts); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.5; pathOf(pts); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
      } else if (ra !== 'off') { ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.setLineDash([9, 8]); pathOf(pts); ctx.stroke(); ctx.setLineDash([]); }
      if (!putting) { if (ra === 'on') {
        const ex = ball.x + dx * len, ey = ball.y + dy * len, ez = ground(ex, ey), rr = Math.max(1.5, len * 0.035), ring = [];
        for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832, x = ex + Math.cos(a) * rr, y = ey + Math.sin(a) * rr; ring.push([x, y, ground(x, y) + 0.08]); }
        ctx.strokeStyle = '#e3c16a'; ctx.lineWidth = 2.5; pathOf(ring, true); ctx.stroke();
        const b0 = View.project(ex, ey, ez), b1 = View.project(ex, ey, ez + Math.max(2, len * 0.03));
        if (b0[2] && b1[2]) {
          ctx.beginPath(); ctx.moveTo(b0[0], b0[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke();
          ctx.font = '600 12px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
          const dz = ez - ground(ball.x, ball.y), rise = Math.abs(dz) >= 0.5 ? (dz > 0 ? '  \u25B2 ' : '  \u25BC ') + Math.abs(dz).toFixed(Math.abs(dz) < 10 ? 1 : 0) + ' yd' : '';      // height of the landing spot against where you stand
          const label = Math.round(len) + ' yd' + rise, tw = ctx.measureText(label).width + 18;
          ctx.fillStyle = 'rgba(14,30,20,0.8)'; ctx.beginPath(); ctx.roundRect(b1[0] - tw / 2, b1[1] - 22, tw, 18, 9); ctx.fill();
          ctx.fillStyle = '#e3c16a'; ctx.fillText(label, b1[0], b1[1] - 9);
        }
      } } else if (aiTurn() || aid('read') === 'on') {
        // the read: where a putt along the aim, at the pace for the distance, starts out. How much of it shows grows with the Putting skill.
        if (!puttPath || puttPath.aim !== aim) calcPuttPath();
        const pp = puttPath.map(function (p) { return [p[0], p[1], ground(p[0], p[1]) + 0.07]; });
        ctx.setLineDash([10, 7]); ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(10,30,15,0.4)'; ctx.lineWidth = 5.5; pathOf(pp); ctx.stroke();
        ctx.strokeStyle = '#f0cc6e'; ctx.lineWidth = 3.5; pathOf(pp); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
      }
    }
    if (warm2 > 0) { warm2--; warm2d(); }
    if (trail.length > 1 && !tracerOn) { const pu = shot && shot.pure; ctx.strokeStyle = pu ? 'rgba(244,205,96,0.9)' : 'rgba(255,255,255,0.6)'; ctx.lineWidth = pu ? 3 : 2; if (pu) { ctx.shadowColor = '#f4cd60'; ctx.shadowBlur = 8; } pathOf(trail); ctx.stroke(); ctx.shadowBlur = 0; }
    if (mp) mp.players.forEach(function (p, i) {        // where the other players' balls lie
      if (i === mp.cur || p.done || !p.strokes) return;
      const q = View.project(p.x, p.y, ground(p.x, p.y) + 0.05); if (!q[2]) return;
      ctx.fillStyle = MP_COLS[i]; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(q[0], q[1], 4, 0, 6.3); ctx.fill(); ctx.stroke();
      ctx.font = '600 11px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(14,30,20,0.8)'; const tw = ctx.measureText(p.name).width + 12;
      ctx.beginPath(); ctx.roundRect(q[0] - tw / 2, q[1] - 26, tw, 16, 8); ctx.fill(); ctx.fillStyle = MP_COLS[i]; ctx.fillText(p.name, q[0], q[1] - 14);
    });

    if ((state === 'moving' || state === 'pause') && shot && shot.from.x !== undefined) {
      const run = Math.hypot(ball.x - shot.from.x, ball.y - shot.from.y), dp = distPin(), ft = shot.putt;
      const fmt = function (v) { return ft || v < 12 ? Math.round(v * 3) + ' ft' : Math.round(v) + ' yd'; };
      ctx.font = '600 22px Georgia, serif'; ctx.textAlign = 'center';
      const a = fmt(run), b = fmt(dp) + ' to pin', wa = ctx.measureText(a).width, wb = ctx.measureText(b).width, tw = wa + wb + 60, x0 = W / 2 - tw / 2;
      ctx.fillStyle = 'rgba(14,30,20,0.8)'; ctx.beginPath(); ctx.roundRect(x0, 62, tw, 40, 20); ctx.fill();
      ctx.fillStyle = '#f3efe2'; ctx.fillText(a, x0 + 20 + wa / 2, 90);
      ctx.fillStyle = 'rgba(243,239,226,0.3)'; ctx.fillRect(x0 + 30 + wa, 72, 1, 20);
      ctx.fillStyle = '#e3c16a'; ctx.fillText(b, x0 + 40 + wa + wb / 2, 90);
    }
    if (state === 'aim' && !putting) drawSpin();
    shotPanel();
    if (meter && (state === 'swing' || state === 'moving')) drawMeter();
    else if (state === 'aim') drawMeter(true);
    drawMini(aiming);
    drawRangefinder();
    drawLowerThird();
    drawWind();
  }
  // Rangefinder: next to the mouse pointer, the distance to that spot, its height against the ball, and what is left from there to the pin.
  let rfAt = null, rfKey = '', rfN = 0;
  function drawRangefinder() {
    if (state !== 'aim' || putting || overlayOpen || aiTurn() || !mouse.on || (mp && mp.contest)) { rfAt = null; return; }
    const m = miniRect, mx = mouse.x, my = mouse.y, onMap = m && mx >= m.x && mx <= m.x + m.w && my >= m.y && my <= m.y + m.h;
    const key = mx + ',' + my + ',' + ball.x.toFixed(1) + ',' + ball.y.toFixed(1);
    if (key !== rfKey || ++rfN % 8 === 0) {                    // the 3D pick is the costly part: only when the pointer moves, or now and then as the camera turns
      rfKey = key; rfAt = onMap ? [m.x0 + (mx - m.x) / m.sc, m.y0 + m.sh - (my - m.y) / m.sc] : View.pick(mx, my);
    }
    const w = rfAt; if (!w) return;
    const d = Math.hypot(w[0] - ball.x, w[1] - ball.y); if (d < 3) return;
    const dz = ground(w[0], w[1]) - ground(ball.x, ball.y), left = Math.hypot(hole.pin.x - w[0], hole.pin.y - w[1]);
    const l1 = Math.round(d) + ' yd' + (Math.abs(dz) >= 0.5 ? '  ' + (dz > 0 ? '\u25B2 ' : '\u25BC ') + Math.abs(dz).toFixed(Math.abs(dz) < 10 ? 1 : 0) + ' yd' : '');
    const l2 = left < 1 ? 'at the pin' : (left < 12 ? Math.round(left * 3) + ' ft' : Math.round(left) + ' yd') + ' to pin';
    ctx.font = '600 13px "Segoe UI", sans-serif'; ctx.textAlign = 'left';
    const tw = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width) + 16, bx = Math.min(mx + 16, W - tw - 6), by = Math.max(6, my - 44);
    ctx.fillStyle = 'rgba(14,30,20,0.82)'; ctx.beginPath(); ctx.roundRect(bx, by, tw, 38, 8); ctx.fill();
    ctx.fillStyle = '#f3efe2'; ctx.fillText(l1, bx + 8, by + 16);
    ctx.fillStyle = '#e3c16a'; ctx.fillText(l2, bx + 8, by + 32);
  }

  // Where the club meets the ball: back or top spin, draw or fade.
  // Pre-shot card (27 Nov, second pass: data only). The facts for the shot in hand, with nothing worked out for the player: the club's
  // plain full carry (no allowance for elevation, wind, air or lie), and when the green is in reach the distances to its front, the pin and
  // its back along the line to the pin, with the height of the pin against the ball. Out of reach, the height of the landing spot at the
  // club's full carry along the aim instead. Then the wind (speed and where it blows from against the aim), the air, and the lie.
  // On the Moon the wind row is the gravity drift. Human turns only, full and part shots (not putts).
  let pcKey = '', pcData = null;
  function playsCard() {
    const c = CLUBS[club]; if (!c || c.putter || !hole) return null;
    const key = [club, shotType, ball.x.toFixed(1), ball.y.toFixed(1), Math.round(aim / DEG), wind.mph.toFixed(1), wind.dir.toFixed(2), lie, lieQ ? lieQ.n : '', hole.pin.x, hole.pin.y].join('|');
    if (key === pcKey) return pcData;
    pcKey = key;
    const full = shownCarryOf(c), d = distPin(), z0 = ground(ball.x, ball.y), moon = onMoon();
    // the green along the line to the pin: where it starts in front of the pin and where it ends behind it
    const ux = (hole.pin.x - ball.x) / (d || 1), uy = (hole.pin.y - ball.y) / (d || 1), onG = function (t) { return C.lieAt(hole, ball.x + ux * t, ball.y + uy * t) === 'green'; };
    let front = d, back = d;
    while (front > 0 && onG(front - 0.5)) front -= 0.5;
    while (back < d + 80 && onG(back + 0.5)) back += 0.5;
    const inReach = front <= full * 1.12 + 8;
    const ht = function (dz) { return Math.abs(dz) < 0.5 ? 'level' : Math.abs(dz).toFixed(Math.abs(dz) < 10 ? 1 : 0) + ' yd ' + (dz > 0 ? 'up' : 'down'); };
    const rows = [[c.name + ', full carry', Math.round(full) + ' yd']], green = [];
    let windSub = '';
    if (inReach) {
      // 27 Nov: in order of distance, so the pin sits above the middle when it is short of it and below when it is past it
      const gd = [['To the front', front], ['To the middle', (front + back) / 2], ['To the pin', d], ['To the back', back]];
      gd.sort(function (a, b) { return a[1] - b[1]; });
      gd.forEach(function (q, i) { rows.push([q[0], Math.round(q[1]) + ' yd', i === 0]); });
      rows.push(['Pin height', ht(ground(hole.pin.x, hole.pin.y) - z0)]);
    } else rows.push(['Landing spot height', ht(ground(ball.x + Math.sin(aim) * full, ball.y + Math.cos(aim) * full) - z0), true]);
    for (let i = 1; i < rows.length; i++) green.push(rows[i]);
    const cond0 = rows.length;                 // the conditions start a new section (a third element true marks the first row of a section)
    const sa = Math.sin(aim), ca = Math.cos(aim);
    const rel = function (vx, vy) {          // a direction against the aim: along (+ with the shot) and across (+ to the right)
      const al = vx * sa + vy * ca, ac = vx * ca - vy * sa, ang = Math.atan2(ac, al) / DEG, aa = Math.abs(ang);
      return { aa: aa, side: ang > 0 ? 'right' : 'left' };
    };
    if (moon) {
      const pl = moonPull(), pct = driftPct();
      if (pct >= 1) { const r = rel(pl.x, pl.y), tx = 'pulling ' + (r.aa < 30 ? 'forward' : r.aa > 150 ? 'back' : r.aa < 70 ? 'forward and ' + r.side : r.aa > 110 ? 'back and ' + r.side : r.side); rows.push(['Gravity drift', pct + '%, ' + tx]); windSub = tx; }
      else rows.push(['Gravity drift', 'none']);
    } else if (wind.mph < 1) rows.push(['Wind', 'calm']);
    else {
      const r = rel(Math.sin(wind.dir), Math.cos(wind.dir)), from = r.side === 'right' ? 'left' : 'right';      // it blows towards one side, so it comes from the other
      const ga = hole.style.windAdd > 5 ? 0.4 : 0.3, gl = Math.max(0, Math.round(wind.mph * (1 - ga))), gh = Math.round(wind.mph * (1 + ga));
      const tx = r.aa < 30 ? 'helping' : r.aa > 150 ? 'into' : r.aa < 70 ? 'helping, from the ' + from : r.aa > 110 ? 'into, from the ' + from : 'from the ' + from;
      rows.push(['Wind, gusting ' + gl + ' to ' + gh, Math.round(wind.mph) + ' mph, ' + tx]); windSub = tx + ', gusting ' + gl + ' to ' + gh;
    }
    const air = airNow(), airTx = air.t !== null ? air.t + '\u00b0C' + (air.alt ? ', ' + air.alt.toLocaleString('en-GB') + ' ft' : ', sea level') : ''; if (airTx) rows.push(['Air', airTx]);
    rows.push(['Lie', (LIE_NAMES[lie] || lie) + (lieQ ? ', ' + lieQ.n : '')]);
    rows[cond0][2] = true;
    pcData = { rows: rows, club: rows[0], green: green, hasPin: inReach, wind: windSub, air: airTx };
    return pcData;
  }
  // 27 Nov (late): the pre-shot card and the conditions panel showed much the same things in two places, so the card's facts now live in the
  // conditions panel, top right, in three sections: the club; the green (front, middle, pin and back in order of distance, the pin's
  // height, and the Plays figure); the lie, air and stance. The wind's direction and gust range sit under the wind speed. On the green the
  // putt's facts take the place of the middle section. Human turns only; it is refreshed while aiming and left as it was while the shot is played.
  let spData = 0;
  function shotPanel() {
    if (state !== 'aim') return;
    const pc = save.playsCard !== false && !aiTurn() ? (putting ? puttCard() : playsCard()) : null;
    if (pc === spData) return; spData = pc;
    const esc = function (t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
    const row = function (r) { return '<div class="row"><span>' + esc(r[0]) + '</span><b' + (r[0] === 'To the pin' || r[0] === 'To the hole' ? ' class="pin"' : '') + '>' + esc(r[1]) + '</b></div>'; };
    $('hShotA').innerHTML = pc && pc.club ? row(pc.club) + '<div class="rule"></div>' : '';
    $('hShotB').innerHTML = pc ? (pc.green || pc.rows).map(row).join('') : '';
    $('hDistRow').classList.toggle('hidden', !!pc && (putting || pc.hasPin));
    $('hPlaysRow').classList.toggle('hidden', putting || aid('slope') !== 'on');
    const sub = pc && pc.wind ? pc.wind.charAt(0).toUpperCase() + pc.wind.slice(1) : ''; $('hWindSub').textContent = sub; $('hWindSub').classList.toggle('hidden', !sub);
    if (pc && !putting && pc.air) { const at = airText() || pc.air; $('hAir').textContent = at; $('hAirRow').classList.remove('hidden'); }
  }
  // Putt card (27 Nov: putting as a sim). The facts for the putt in hand and nothing worked out from them: the distance in feet, how far
  // the hole is above or below the ball, the green's speed as a stimpmeter reading (how many feet a ball rolls on the flat from the
  // standard 6 ft/s release: 6 divided by the green's rolling deceleration in yd/s^2, so it moves with the set-up, the weather and the
  // round), which way the grain runs against the aim, from off the green how much fringe lies on the line to the hole, and the size of the
  // grid's squares. Human turns only. Shown in the conditions panel, top right (shotPanel).
  let ptKey = '', ptData = null;
  function puttCard() {
    if (!putting || !hole) return null;
    const key = [ball.x.toFixed(2), ball.y.toFixed(2), hole.pin.x, hole.pin.y, Math.round(aim / DEG), surf('green').roll.toFixed(4), lie].join('|');
    if (key === ptKey) return ptData;
    ptKey = key;
    const d = distPin(), ft = d * 3, dz = (ground(hole.pin.x, hole.pin.y) - ground(ball.x, ball.y)) * 36, inch = Math.round(Math.abs(dz));
    const hgt = inch < 1 ? 'level with the ball' : (inch >= 12 ? Math.floor(inch / 12) + ' ft' + (inch % 12 ? ' ' + inch % 12 + ' in' : '') : inch + ' in') + (dz > 0 ? ' above the ball' : ' below the ball');
    const rows = [['To the hole', (ft < 10 ? ft.toFixed(1) : Math.round(ft)) + ' ft'], ['The hole is', hgt], ['Green speed', 'Stimp ' + (6 / surf('green').roll).toFixed(1)]];
    const gd = grainDir(); if (gd) rows.push(['Grain', { 'with': 'with the putt', into: 'against the putt', lr: 'left to right', rl: 'right to left' }[gd]]);
    if (lie !== 'green') {
      const ux = (hole.pin.x - ball.x) / (d || 1), uy = (hole.pin.y - ball.y) / (d || 1); let off = 0;
      while (off < d && C.lieAt(hole, ball.x + ux * off, ball.y + uy * off) !== 'green') off += 0.1;
      if (off >= 0.15) rows.push(['Before the green', (off * 3 < 10 ? (off * 3).toFixed(1) : Math.round(off * 3)) + ' ft of ' + (LIE_NAMES[lie] || lie).toLowerCase()]);
    }
    if (aid('grid') === 'on') rows.push(['Grid', '3 ft squares']);
    ptData = { rows: rows };
    return ptData;
  }
  function spinGeom() { return { x: 74, y: H - 172, r: 34 }; }
  function drawSpin() {
    const g = spinGeom(), sk = play.skills;
    ctx.fillStyle = 'rgba(14,30,20,0.8)'; ctx.strokeStyle = 'rgba(243,239,226,0.2)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(14, g.y - g.r - 22, 120, g.r * 2 + 44, 10); ctx.fill(); ctx.stroke();
    const gr = ctx.createRadialGradient(g.x - 9, g.y - 10, 3, g.x, g.y, g.r); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#b9c0b4');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, 6.3); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.moveTo(g.x - g.r, g.y); ctx.lineTo(g.x + g.r, g.y); ctx.moveTo(g.x, g.y - g.r); ctx.lineTo(g.x, g.y + g.r); ctx.stroke();
    ctx.fillStyle = '#d8372a'; ctx.beginPath(); ctx.arc(g.x + spinSet.x * (g.r - 7), g.y + spinSet.y * (g.r - 7), 6, 0, 6.3); ctx.fill();
    ctx.font = '10px "Segoe UI", sans-serif'; ctx.fillStyle = 'rgba(243,239,226,0.75)'; ctx.textAlign = 'center';
    ctx.fillText('TOP', g.x, g.y - g.r - 8); ctx.fillText('BACK', g.x, g.y + g.r + 16);
    ctx.save(); ctx.translate(g.x - g.r - 10, g.y); ctx.rotate(-Math.PI / 2); ctx.fillText('DRAW', 0, 0); ctx.restore();
    ctx.save(); ctx.translate(g.x + g.r + 10, g.y); ctx.rotate(Math.PI / 2); ctx.fillText('FADE', 0, 0); ctx.restore();
    void sk;
  }
  function setSpinAt(px, py) {
    const g = spinGeom(); let x = (px - g.x) / (g.r - 7), y = (py - g.y) / (g.r - 7); const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    spinSet.x = Math.abs(x) < 0.12 ? 0 : x; spinSet.y = Math.abs(y) < 0.12 ? 0 : y;
  }

  // Overhead map: the whole hole for full shots, the green for putts.
  let miniGreen = false, miniKey = '', miniFront = 0;
  function drawMini(aiming) {
    const mi = View.map; if (!mi) return;
    const b = hole.bounds, g = hole.green;
    let x0 = b.minX, y0 = b.minY, sw = b.maxX - b.minX, sh = b.maxY - b.minY;
    if (putting) { const r = Math.max(g.rx, g.ry) + 7; x0 = g.x - r; y0 = g.y - r; sw = sh = 2 * r; }
    else if (state !== 'menu') {
      // The club in hand can reach the green or close to it: the close-up of the green, to see where the shot will land on it.
      // 27 Nov (late): the complaint was never the close-up, it was that the map switched to it while the tee shot was still in the air, as
      // the ball flew into range. So the choice is made only while aiming and holds until the next shot is being aimed. (An earlier change
      // the same day had replaced the close-up with a wider view of ball, landing area and green; that is undone.)
      // 2 Dec: it was zooming in when the green was out of reach (anything within 12% and 12 yd of the club's distance counted). Now only
      // when the club in hand can carry to the front of the green along the line to the pin, counting the most the red end of the meter gives.
      if (state === 'aim') {
        const d = distPin(), key = ball.x.toFixed(1) + '|' + ball.y.toFixed(1) + '|' + hole.pin.x + '|' + hole.pin.y;
        if (key !== miniKey) {
          miniKey = key; const ux = (hole.pin.x - ball.x) / (d || 1), uy = (hole.pin.y - ball.y) / (d || 1); let f = d;
          while (f > 0 && C.lieAt(hole, ball.x + ux * (f - 0.5), ball.y + uy * (f - 0.5)) === 'green') f -= 0.5;
          miniFront = f;
        }
        miniGreen = miniFront <= shownCarryOf(CLUBS[club]) * (zoned() ? 1 + OVER : 1) + 2;
      }
      if (miniGreen) { const r = Math.max(g.rx, g.ry) + 18; x0 = g.x - r; y0 = g.y - r; sw = sh = 2 * r; }
    }
    // the map sits below the conditions panel, which grows when the lie, air and stance lines show
    const top = Math.max(150, Math.round($('cond').getBoundingClientRect().bottom) + 10);
    const maxW = Math.min(300, W * 0.26), maxH = Math.max(120, H - top - 130), sc = Math.min(maxW / sw, maxH / sh);
    const pw = sw * sc, phh = sh * sc, px = W - 14 - pw, py = top;
    const X = function (x) { return px + (x - x0) * sc; }, Y = function (y) { return py + (y0 + sh - y) * sc; };
    miniRect = { x: px, y: py, w: pw, h: phh, x0: x0, y0: y0, sh: sh, sc: sc };
    ctx.save();
    ctx.beginPath(); ctx.roundRect(px, py, pw, phh, 8); ctx.clip();
    ctx.drawImage(mi.canvas, (x0 - mi.x0) * mi.S, (mi.y0 + mi.h - (y0 + sh)) * mi.S, sw * mi.S, sh * mi.S, px, py, pw, phh);
    ctx.fillStyle = hole.style.col.mini;
    hole.trees.forEach(function (t) { ctx.beginPath(); ctx.arc(X(t.x), Y(t.y), Math.max(1, t.r * sc * 0.8), 0, 6.3); ctx.fill(); });
    if (aiming) {
      const flat = putting ? 0 : shownCarryOf(CLUBS[club]), len = putting ? Math.min(maxPutt, distPin() * 1.15) : aid('slope') === 'on' ? landLen(flat) : flat;
      const ex = ball.x + Math.sin(aim) * len, ey = ball.y + Math.cos(aim) * len;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(X(ball.x), Y(ball.y)); ctx.lineTo(X(ex), Y(ey)); ctx.stroke(); ctx.setLineDash([]);
      if (!putting && (aiTurn() || aid('ring') === 'on')) { ctx.strokeStyle = '#e3c16a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(ex), Y(ey), Math.max(4, len * 0.035 * sc), 0, 6.3); ctx.stroke(); }
    }
    if (trail.length > 1) { ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); trail.forEach(function (p, i) { if (i) ctx.lineTo(X(p[0]), Y(p[1])); else ctx.moveTo(X(p[0]), Y(p[1])); }); ctx.stroke(); }
    const fx = X(hole.pin.x), fy = Y(hole.pin.y);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 11); ctx.stroke();
    ctx.fillStyle = '#d8372a'; ctx.beginPath(); ctx.moveTo(fx, fy - 11); ctx.lineTo(fx + 7, fy - 8); ctx.lineTo(fx, fy - 5); ctx.fill();
    if (mp) mp.players.forEach(function (p, i) { if (i === mp.cur || p.done || !p.strokes) return; ctx.fillStyle = MP_COLS[i]; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 3, 0, 6.3); ctx.fill(); ctx.stroke(); });
    ctx.fillStyle = mp ? MP_COLS[mp.cur] : '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(X(ball.x), Y(ball.y), 3.2, 0, 6.3); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(243,239,226,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(px, py, pw, phh, 8); ctx.stroke();
  }

  function drawMeter(idle) {
    const mw = Math.min(520, W - 40), x0 = (W - mw) / 2, y = H - 150, h = 22;
    const X = function (p) { return x0 + p * mw; };
    ctx.fillStyle = 'rgba(14,30,20,0.85)'; ctx.strokeStyle = 'rgba(243,239,226,0.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x0 - 8, y - 8, mw + 16, h + 34, 10); ctx.fill(); ctx.stroke();
    const gr = ctx.createLinearGradient(X(ACC), 0, X(1), 0); gr.addColorStop(0, '#3f8a45'); gr.addColorStop(0.75, '#d9c35a'); gr.addColorStop(1, '#d8553a');
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(X(0), y, mw, h);
    ctx.fillStyle = gr; ctx.globalAlpha = 0.55; ctx.fillRect(X(ACC), y, mw * (1 - ACC), h); ctx.globalAlpha = 1;
    if (zoned()) {      // the power zone: the line is the club's full carry, and past it you are going after it
      const xs = X(ACC + SMOOTH * (1 - ACC)); ctx.fillStyle = 'rgba(216,85,58,0.28)'; ctx.fillRect(xs, y, X(1) - xs, h);
      ctx.fillStyle = 'rgba(243,239,226,0.75)'; ctx.fillRect(xs - 1, y, 2, h);
    }
    const zone = sweet(), good = zone + 0.3 * missDiv();      // matches the miss scale in fire()       // pale band = a good strike, bright centre = perfect
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(X(ACC - good), y, mw * good * 2, h);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(X(ACC - zone), y, mw * zone * 2, h);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(X(ACC) - 1, y - 4, 2, h + 8);
    const c = CLUBS[club], full = putting ? maxPutt * 3 : shownCarryOf(c), unit = putting ? ' ft' : ' yd';
    ctx.font = '11px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(243,239,226,0.8)';
    const zn = zoned();                   // full swings: the marks run up to the line (the full carry), with the most the red end gives at the far end
    [0.25, 0.5, 0.75, 1].forEach(function (p) {
      const xx = X(ACC + sharePos(p) * (1 - ACC)); ctx.fillRect(xx - 0.5, y + h, 1, 5);
      ctx.fillText(Math.round(full * p) + unit, zn ? xx : Math.min(xx, x0 + mw - 14), y + h + 18);
    });
    if (zn) { ctx.fillStyle = '#f0a38c'; ctx.fillRect(X(1) - 1, y + h, 1, 5); ctx.textAlign = 'right'; ctx.fillText(String(Math.round(full * (1 + OVER))), x0 + mw + 2, y + h + 18); ctx.textAlign = 'center'; }
    const hint = putting ? distPin() / maxPutt : (aid('slope') === 'on' ? playsLike() : distPin()) / (full || 1), top = zn ? 1 + OVER : 1;
    if (hint <= top + 0.02 && (aiTurn() || aid('pin') === 'on')) {
      const xx = X(ACC + sharePos(Math.min(top, hint)) * (1 - ACC)); ctx.fillStyle = '#e3c16a';
      ctx.beginPath(); ctx.moveTo(xx, y + 1); ctx.lineTo(xx - 6, y - 9); ctx.lineTo(xx + 6, y - 9); ctx.closePath(); ctx.fill();
    }
    { const ft = forText(); if (ft) { ctx.font = '700 13px "Segoe UI", sans-serif'; ctx.textAlign = 'right'; const tw = ctx.measureText(ft.toUpperCase()).width;
      ctx.fillStyle = 'rgba(14,30,20,0.85)'; ctx.beginPath(); ctx.roundRect(x0 + mw + 8 - tw - 20, y - 34, tw + 20, 22, 11); ctx.fill();
      ctx.fillStyle = '#e3c16a'; ctx.fillText(ft.toUpperCase(), x0 + mw - 2, y - 18); } }
    if (pressure > 0.05) {
      // a pill to match the 'for par' label: five bars filling amber to red, pulsing gently when it is at its worst
      const n = Math.max(1, Math.round(pressure * 5)), pw = 132, ph = 22, px = x0 - 8, py = y - 34;
      const cols = ['#e3c16a', '#e8a95a', '#ec8f4f', '#ee7650', '#e5503f'];
      ctx.fillStyle = 'rgba(14,30,20,0.85)'; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 11); ctx.fill();
      if (n >= 4) { ctx.strokeStyle = 'rgba(229,80,63,' + (0.35 + 0.35 * Math.sin(performance.now() / 260)) + ')'; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.font = '700 11px "Segoe UI", sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = cols[n - 1];
      ctx.fillText('PRESSURE', px + 11, py + 15);
      for (let i = 0; i < 5; i++) {
        const bh = 5 + i * 2, bx = px + 80 + i * 9;
        ctx.fillStyle = i < n ? cols[i] : 'rgba(243,239,226,0.18)';
        ctx.beginPath(); ctx.roundRect(bx, py + 17 - bh, 6, bh, 1.5); ctx.fill();
      }
    }
    if (idle) return;
    if (meter.phase !== 'up') { const xx = X(ACC + meter.power * (1 - ACC)); ctx.fillStyle = '#ffffff'; ctx.fillRect(xx - 1.5, y - 3, 3, h + 6); }
    if (meter.hit !== undefined) {              // where you actually stopped it
      const xx = X(meter.hit), col = meter.hitErr === 0 ? '#7be07a' : meter.hitErr < 0.3 ? '#e3c16a' : '#ee6a55';
      ctx.fillStyle = col; ctx.fillRect(xx - 2, y - 6, 4, h + 12);
      ctx.beginPath(); ctx.moveTo(xx, y + h + 6); ctx.lineTo(xx - 6, y + h + 15); ctx.lineTo(xx + 6, y + h + 15); ctx.closePath(); ctx.fill();
    }
    { const k = (performance.now() - pureFx) / 1000;             // a perfect strike: the meter flashes and PURE pops up above it
      if (k >= 0 && k < 1.6) {
        if (k < 0.35) { ctx.fillStyle = 'rgba(255,248,214,' + (0.75 * (1 - k / 0.35)).toFixed(3) + ')'; ctx.beginPath(); ctx.roundRect(x0 - 8, y - 8, mw + 16, h + 34, 10); ctx.fill(); }
        const sc = k < 0.18 ? 0.6 + 0.6 * (k / 0.18) : k < 0.3 ? 1.2 - (k - 0.18) / 0.12 * 0.2 : 1, al = k < 1.1 ? 1 : 1 - (k - 1.1) / 0.5, word = putting ? 'PERFECT' : 'PURE';
        ctx.save(); ctx.translate(X(ACC), y - 52 - k * 10); ctx.scale(sc, sc); ctx.globalAlpha = Math.max(0, al);
        ctx.font = '900 30px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(14,30,20,0.9)'; ctx.strokeText(word, 0, 0);
        ctx.fillStyle = '#f4cd60'; ctx.shadowColor = '#fff1b8'; ctx.shadowBlur = 14; ctx.fillText(word, 0, 0); ctx.restore();
      } }
    if (meter.phase !== 'done') { ctx.fillStyle = '#fff7d6'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 8; ctx.fillRect(X(meter.pos) - 2.5, y - 6, 5, h + 12); ctx.shadowBlur = 0; }
  }

  // ---------- Input ----------
  let konami = '';
  window.addEventListener('keydown', function (e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;          // typing a player name
    if (state === 'menu') { konami = (konami + ',' + e.key.toLowerCase()).split(',').slice(-10).join(','); if (konami === 'arrowup,arrowup,arrowdown,arrowdown,arrowleft,arrowright,arrowleft,arrowright,b,a') egg('konami'); }
    if (state === 'replay' && e.key === 'Escape') return endReplay();
    if (e.key === 'F9') { e.preventDefault(); if (!overlayOpen) showHitches(closeOverlay); return; }
    keys[e.key] = true;
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault(); if (e.repeat) return;
      if (overlayOpen) { const b = document.querySelector('#card .btn.primary'); if (b) b.click(); } else action(e.timeStamp);
    } else if (e.key === 'ArrowUp') { e.preventDefault(); changeClub(-1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); changeClub(1); }
    else if (state === 'aim' && !overlayOpen && !putting && !aiTurn() && 'wasdq'.indexOf(e.key.toLowerCase()) >= 0 && e.key.length === 1) {
      const kk = e.key.toLowerCase(), st = 0.25;
      if (kk === 'q') { spinSet.x = spinSet.y = 0; }
      else { spinSet.x = clamp(spinSet.x + (kk === 'd' ? st : kk === 'a' ? -st : 0), -1, 1); spinSet.y = clamp(spinSet.y + (kk === 's' ? st : kk === 'w' ? -st : 0), -1, 1); }
      const l = Math.hypot(spinSet.x, spinSet.y); if (l > 1) { spinSet.x /= l; spinSet.y /= l; }
    }
    else if (e.key.toLowerCase() === 't') cycleType();
    else if (e.key.toLowerCase() === 'f' && state === 'moving') toggleFF();
    else if (e.key === 'Escape') { if (state === 'swing') cancelSwing(); else if (overlayOpen && cardActs.resume) closeOverlay(); else showPause(); }
  });
  window.addEventListener('keyup', function (e) { keys[e.key] = false; });
  window.addEventListener('blur', function () { for (const k in keys) keys[k] = false; });
  // ---------- Controller (29 Nov) ----------
  // Any standard pad (Xbox, PlayStation and the like), read once a frame. In play: A swings, B cancels a swing (or closes a tip), X changes
  // the shot type, Y clears the spin, the bumpers or the d-pad up and down change club, the left stick or d-pad left and right aims (the
  // further the stick, the faster; hold the left trigger for fine steps), the right stick sets the spin and Start pauses. In the menus the
  // stick or d-pad moves a gold outline from button to button, A presses it, B goes back and the right stick scrolls. Nothing runs, and
  // nothing is shown, until a pad is touched; a key press or a click hands control back and the outline goes.
  function padUse(on) {
    if (pad.on === on) return; pad.on = on; document.body.classList.toggle('pad', on);
    if (!on) { if (pad.foc) pad.foc.classList.remove('padFoc'); pad.foc = null; pad.turn = 0; }
  }
  function padWords(h) { return !pad.on ? h : save.stick ? h.replace(/Your first swing\. Press <b>Space<\/b>.*?white line<\/b>\./, 'Your first swing. Pull the <b>right stick</b> all the way back and hold it while the meter fills, then push it forward through the middle when the power is right. Push straight for a clean strike.') : h.replace('Press <b>Space</b> (or Swing)', 'Press <b>A</b>'); }
  window.addEventListener('keydown', function () { padUse(false); }, true);
  window.addEventListener('pointerdown', function (e) { if (e.isTrusted) padUse(false); }, true);
  function padGet() {
    if (!navigator.getGamepads) return null;
    const l = navigator.getGamepads(); let any = null;
    for (let i = 0; i < l.length; i++) { const g = l[i]; if (!g || !g.connected || g.buttons.length < 10) continue; if (g.mapping === 'standard') return g; any = any || g; }
    return any;
  }
  function padEls() { return Array.prototype.filter.call($('card').querySelectorAll('button, select, input:not([type=file])'), function (e) { return !e.disabled && e.offsetParent !== null; }); }
  function padFocus(el, els) {
    if (pad.foc) pad.foc.classList.remove('padFoc');
    pad.foc = el; if (!el) return;
    el.classList.add('padFoc'); el.scrollIntoView({ block: 'nearest' });
    pad.key = { id: el.id, act: el.getAttribute('data-act'), i: els ? els.indexOf(el) : 0 };
  }
  function padMenu(step, hit, ry, dt) {
    const card = $('card'), els = padEls();
    if (pad.foc && els.indexOf(pad.foc) < 0) {             // the card was redrawn: stay on the same control if it is still there
      const k = pad.key || {}; let el = null;
      if (k.id) el = els.filter(function (e) { return e.id === k.id; })[0];
      if (!el && k.act && k.act !== 'back') { const same = els.filter(function (e) { return e.getAttribute('data-act') === k.act; }); same.sort(function (a, b) { return Math.abs(els.indexOf(a) - k.i) - Math.abs(els.indexOf(b) - k.i); }); el = same[0]; }
      pad.foc.classList.remove('padFoc'); pad.foc = null; if (el) padFocus(el, els);
    }
    if (!pad.foc && els.length) { const pr = card.querySelector('.btn.primary:not(:disabled)'); padFocus(pr && els.indexOf(pr) >= 0 ? pr : els[0], els); }
    const f = pad.foc, sel = f && f.tagName === 'SELECT';
    const turnSel = function (d, wrap) { const n = f.options.length; let i = f.selectedIndex + d; i = wrap ? (i + n) % n : clamp(i, 0, n - 1); if (i !== f.selectedIndex) { f.selectedIndex = i; f.dispatchEvent(new Event('change', { bubbles: true })); } };
    if (step && f) {
      if (sel && (step === 'left' || step === 'right')) turnSel(step === 'right' ? 1 : -1, false);
      else {
        const r = f.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, hz = step === 'left' || step === 'right', sg = step === 'left' || step === 'up' ? -1 : 1;
        let best = null, bs = 1e9;
        els.forEach(function (e) {
          if (e === f) return;
          const q = e.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy, along = (hz ? dx : dy) * sg;
          if (along < 6) return;
          // how far off line it is: nothing if the two overlap on the other axis
          const off = hz ? Math.max(0, Math.max(q.top - r.bottom, r.top - q.bottom)) : Math.max(0, Math.max(q.left - r.right, r.left - q.right));
          if (hz && off > 0) return;                    // left and right stay on the row
          const sc = along * (hz ? 1 : 3) + off + Math.abs(hz ? dy : dx) * 0.25;
          if (sc < bs) { bs = sc; best = e; }
        });
        if (best) padFocus(best, els);
      }
    }
    if (hit(0) && f) { if (sel) turnSel(1, true); else if (f.tagName === 'INPUT' && f.type !== 'checkbox') f.focus(); else f.click(); }
    else if (hit(1)) { const k = card.querySelector('[data-act="back"]:not(:disabled), [data-act="resume"], [data-act="cancel"], [data-act="close"], [data-act="no"]'); if (k) k.click(); }
    else if (hit(9) && cardActs.resume) closeOverlay();
    if (ry) card.scrollTop += ry * dt * 900;
  }
  // The stick swing (29 Nov), a switch in Settings. Pull the right stick all the way back and hold it: the meter fills by itself, a little
  // quicker with the longer clubs, to the line and on into the red. Push forward through the middle to hit: the power is whatever the meter
  // had reached, and the strike is how well the push kept to the line from where the stick was held, through the middle, to the point
  // opposite. Held back and to the left and pushed through to the front right is a draw, back and right a fade (it sets the side spin).
  // The push is turned into the same figure a three-press swing gives fire(): 0.09 of the stick's travel off line is 0.02 of the meter, the
  // middle of the sweet spot's range, so skills, pressure, the red zone and the Difficulty switches all count exactly as they do there.
  const STICK_K = 0.028 / 0.09;        // 3 Dec: 0.028 is the middle of the wider sweet spot's range, so the stick asks for the same straightness as before
  function stickShape(tx) { const a = Math.abs(tx); return a < 0.14 ? 0 : Math.min(1, (a - 0.14) / 0.42) * (tx < 0 ? -1 : 1); }
  function padSwing(x, y, dt) {
    const r = Math.hypot(x, y), back = y > 0.45 && r > 0.7, w = pad.sw, now = performance.now();
    if (state === 'aim') {
      if (r < 0.25) w.armed = true;
      if (w.armed && back && (!View.settled || View.settled())) { w.armed = false; meter = { phase: 'up', pos: ACC, power: 0, hold: 0, last: now, stick: true }; state = 'swing'; sfx.tick(); w.top = y; w.topX = x; }
    } else if (state === 'swing' && meter && meter.stick) {
      if (meter.phase === 'up') {
        if (back) {
          const top = CLUBS.reduce(function (a, c) { return Math.max(a, c.carry || 0); }, 1), quick = 0.9 + 0.22 * (putting ? 0 : (CLUBS[club].carry || 0) / top);
          meter.pos = Math.min(1, meter.pos + (1 - ACC) / 1.3 * dt * aidK('meter') * quick); w.top = y; w.topX = x;
          if (!putting) { spinSet.x = stickShape(x); const l = Math.hypot(spinSet.x, spinSet.y); if (l > 1) { spinSet.x /= l; spinSet.y /= l; } }
        } else {
          meter.power = clamp((meter.pos - ACC) / (1 - ACC), 0, 1);
          if (meter.power < 0.04) return cancelSwing();
          meter.phase = 'down'; meter.hold = 0; w.t = now; w.idle = 0; w.path = [[x, y]]; sfx.tick();
        }
      } else if (meter.phase === 'down') {
        w.path.push([x, y]);
        const ty = Math.max(0.3, w.top);
        meter.pos = ACC + meter.power * (1 - ACC) * clamp((y + 0.6) / (ty + 0.6), 0, 1);           // the golfer comes down with the stick
        if (y < -0.6) {
          const mid = w.path.reduce(function (a, q) { return a + q[0] - w.topX * (q[1] / ty); }, 0) / w.path.length;
          let d = ((x - w.topX * (y / ty)) * 0.7 + mid * 0.3) * STICK_K * (putting ? 1 : 1 + 0.15 * Math.abs(stickShape(w.topX)));
          const slow = clamp((now - w.t - 450) / 400, 0, 1);                    // a slow push loses a little distance and is harder to keep on line
          meter.power *= 1 - 0.15 * slow; d *= 1 + 0.25 * slow;
          meter.pos = clamp(ACC + d, 0, 1); fire(d);
        }
        else if (r < 0.25) { w.idle += dt; if (w.idle > 0.22) cancelSwing(); }
        else w.idle = 0;
        if (state === 'swing' && now - w.t > 1500) cancelSwing();
      }
    }
  }
  function padPoll(dt) {
    const g = padGet(); pad.turn = 0; if (!g) return;
    const b = g.buttons, ax = g.axes;
    const dn = function (i) { return !!(b[i] && (b[i].pressed || b[i].value > 0.5)); }, hit = function (i) { return dn(i) && !pad.prev[i]; };
    const dz = function (v) { v = v || 0; return Math.abs(v) < 0.22 ? 0 : (v - Math.sign(v) * 0.22) / 0.78; };
    const lx = dz(ax[0]), ly = dz(ax[1]), rx = dz(ax[2]), ry = dz(ax[3]);
    let any = !!(lx || ly || rx || ry); for (let i = 0; i < 16 && !any; i++) any = dn(i);
    if (any) padUse(true);
    if (pad.on && !document.hidden) {
      const mx = (dn(15) || lx > 0.5 ? 1 : 0) - (dn(14) || lx < -0.5 ? 1 : 0), my = (dn(13) || ly > 0.5 ? 1 : 0) - (dn(12) || ly < -0.5 ? 1 : 0);
      const d = my < 0 ? 'up' : my > 0 ? 'down' : mx < 0 ? 'left' : mx > 0 ? 'right' : ''; let step = '';
      if (d !== pad.dir) { pad.dir = d; pad.rep = 0.38; step = d; } else if (d) { pad.rep -= dt; if (pad.rep <= 0) { pad.rep = 0.13; step = d; } }
      if (state === 'replay') { if (hit(0) || hit(1) || hit(9)) endReplay(); }
      else if (overlayOpen) padMenu(step, hit, ry, dt);
      else {
        const tipUp = $('tip').classList.contains('show');
        if (hit(0)) action();
        if (hit(1)) { if (state === 'swing') cancelSwing(); else if (tipUp) tipHide(); }
        if (hit(2)) cycleType();
        const stk = !!save.stick && !aiTurn();          // stick swing: the right stick swings, so the d-pad up and down sets top and back spin
        if (hit(4) || (!stk && hit(12))) changeClub(-1);
        if (hit(5) || (!stk && hit(13))) changeClub(1);
        if (stk) padSwing(ax[2] || 0, ax[3] || 0, dt);
        if (hit(9) || hit(8)) showPause();
        if (state === 'aim' && !aiTurn()) {
          pad.turn = (Math.sign(lx) * lx * lx * 4 + (dn(15) ? 1 : 0) - (dn(14) ? 1 : 0)) * (dn(6) ? 0.25 : 1);
          if (!putting) {
            if (hit(3) || hit(11)) spinSet.x = spinSet.y = 0;
            if (stk) { if (hit(12) || hit(13)) { spinSet.y = clamp(spinSet.y + (hit(13) ? 0.25 : -0.25), -1, 1); const l = Math.hypot(spinSet.x, spinSet.y); if (l > 1) { spinSet.x /= l; spinSet.y /= l; } } }
            else if (rx || ry) {
              spinSet.x = clamp(spinSet.x + rx * dt * 1.6, -1, 1); spinSet.y = clamp(spinSet.y + ry * dt * 1.6, -1, 1);
              const l = Math.hypot(spinSet.x, spinSet.y); if (l > 1) { spinSet.x /= l; spinSet.y /= l; }
            }
          }
        }
      }
    }
    for (let i = 0; i < 17; i++) pad.prev[i] = dn(i);
  }
  window.addEventListener('gamepadconnected', function () { if (state !== 'menu' && !overlayOpen) toast('Controller connected. A to swing, Start to pause', 3500); });
  let dragging = false;
  function pointAim(e) {
    const m = miniRect; let w;
    if (m && e.clientX >= m.x && e.clientX <= m.x + m.w && e.clientY >= m.y && e.clientY <= m.y + m.h)
      w = [m.x0 + (e.clientX - m.x) / m.sc, m.y0 + m.sh - (e.clientY - m.y) / m.sc];     // clicked the overhead map
    else w = View.pick(e.clientX, e.clientY);
    if (!w) return;
    const dx = w[0] - ball.x, dy = w[1] - ball.y;
    if (Math.hypot(dx, dy) < (putting ? 0.3 : 3)) return;
    aim = Math.atan2(dx, dy);
  }
  cv.addEventListener('pointerdown', function (e) {
    if (overlayOpen) return;
    if (state === 'aim' && aiTurn()) return;
    if (state === 'aim') {
      const g = spinGeom();
      if (!putting && Math.hypot(e.clientX - g.x, e.clientY - g.y) <= g.r + 6) { spinDrag = true; setSpinAt(e.clientX, e.clientY); }
      else { dragging = true; pointAim(e); }
    } else if (state === 'swing') action();
  });
  window.addEventListener('pointermove', function (e) { mouse.x = e.clientX; mouse.y = e.clientY; if (spinDrag && state === 'aim') setSpinAt(e.clientX, e.clientY); });
  cv.addEventListener('pointermove', function (e) { mouse.on = true; if (dragging && state === 'aim' && !overlayOpen) pointAim(e); });
  cv.addEventListener('pointerleave', function () { mouse.on = false; });
  window.addEventListener('pointerup', function () { dragging = false; spinDrag = false; });
  $('swingBtn').addEventListener('pointerdown', function (e) { e.preventDefault(); action(e.timeStamp); });
  $('clubPrev').addEventListener('click', function () { changeClub(-1); });
  $('clubNext').addEventListener('click', function () { changeClub(1); });
  $('menuBtn').addEventListener('click', showPause);
  $('shotBtn').addEventListener('click', function () { cycleType(); this.blur(); });
  window.addEventListener('resize', resize);

  // ---------- Boot ----------
  let lastT = 0;
  // ---------- Automatic detail ----------
  // 3 Dec: rebuilt after the game was unplayably jumpy on an old laptop. It used to act only below 24 frames a second, took five seconds a
  // step, never went to Low graphics and never dropped the resolution, so a weak computer sat at 25 to 35 jumpy frames for good. Now: if
  // play runs below 42 frames a second over two and a half seconds it lowers the detail a step (two steps below 22), in the order that buys
  // the most for the least loss: High graphics to Medium, high grass to low, standard resolution on sharp screens, Low graphics, no grass,
  // no shadows, then the 3D view drawn at three quarters and finally at 60% of the screen's size. If two steps running make no real
  // difference the screen or browser is holding the rate (a 30 frame cap, battery saver) and it stops. It says so once, and Settings
  // puts everything back.
  let perfN = 0, perfAcc = 0, perfHold = 4, perfTold = false, perfWas = 0, perfFlat = 0, perfStop = false;
  function perfWatch(raw) {
    if (state === 'menu' || overlayOpen || document.hidden || raw > 0.5 || !(raw > 0) || perfStop) { perfN = perfAcc = 0; return; }
    if (perfHold > 0) { perfHold -= raw; return; }
    perfAcc += raw; perfN++;
    if (perfAcc >= 2.5) {
      const fps = perfN / perfAcc; perfAcc = perfN = 0;
      if (perfWas) { if (fps < perfWas * 1.08) { if (++perfFlat >= 2) { perfStop = true; return; } } else perfFlat = 0; }
      if (fps < 42) { perfWas = fps; if (!lowerDetail() || (fps < 22 && !lowerDetail())) perfStop = true; } else perfWas = 0;
    }
  }
  function lowerDetail() {
    if (!save.perfFrom) save.perfFrom = { gfx: save.gfx, grass: save.grass };      // what to put back
    if (save.gfx === 'high') save.gfx = 'medium';
    else if (save.grass === 'high') save.grass = 'low';
    else if (!(save.perf >= 1)) save.perf = 1;
    else if (save.gfx !== 'low') save.gfx = 'low';
    else if (save.grass === 'low') save.grass = 'off';
    else if (!(save.perf >= 2)) save.perf = 2;
    else if (!(save.perf >= 3)) save.perf = 3;
    else if (!(save.perf >= 4)) save.perf = 4;
    else return false;
    applyDetail(); persist(); perfHold = 2.5;
    if (!perfTold) { perfTold = true; toast('Running slowly on this computer, so the graphics detail is being lowered. You can change it in Settings.', 5000); }
    return true;
  }
  function applyDetail() { View.setQuality(save.gfx); View.setGrass(save.grass); View.setShadows(!(save.perf >= 2)); View.setBall(save.ball); resize(); }
  // The pause log (29 Nov). A pause in play cannot be reproduced on the slow test machine, so the game keeps its own record: whenever more
  // than 70 ms passes between two frames during play (a smooth game takes 7 to 17), it notes when, what was going on, how long the game's
  // own work took in the frame before (moving the game on, drawing the 2D layer, handing the 3D scene to the graphics card) and how many
  // graphics programs existed. Time not accounted for by those was spent outside the game: in the browser, the graphics driver or the
  // sound system. F9, or Settings, shows the last 40.
  const hitches = [], hEv = { name: 'start', at: 0 }, hPrev = { u: 0, d: 0, gl: 0, st: 'menu', progs: 0, heap: 0, ph: '' };
  let hGl = 0, hAvg = 0.0167, hLong = 0, hSaves = 0, swingWant = 0, frameT = 0;
  // 2 Dec: the log is kept between visits (it used to be lost on a reload), and each entry now says what kind of pause it was: the longest
  // spell the browser reports its main thread as busy during the gap, and the script memory before and after (a fall means the browser was
  // clearing memory). A gap with no busy spell was not in the page at all: the graphics driver, the browser's drawing or the computer.
  try { const old = JSON.parse(localStorage.getItem('golfHitch') || '[]'); if (Array.isArray(old)) old.slice(-40).forEach(function (h) { hitches.push(h); }); } catch (e) { /* no log kept */ }
  // the browser reports a busy spell a moment after it ends, often after the gap has been logged, so each report is matched to the gap it overlaps
  const hTasks = []; let hLast = null;
  const hBusy = function (t0, t1) { let b = 0; hTasks.forEach(function (e) { if (e[0] < t1 && e[0] + e[1] > t0) b = Math.max(b, e[1]); }); return Math.round(b); };
  try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { hTasks.push([e.startTime, e.duration]); if (hTasks.length > 20) hTasks.shift(); });
    if (hLast) { const b = hBusy(hLast.t0, hLast.t1); if (b > hLast.busy) { hLast.busy = b; try { localStorage.setItem('golfHitch', JSON.stringify(hitches)); } catch (e) { /* not kept */ } } } }).observe({ entryTypes: ['longtask'] }); } catch (e) { hLong = -1; }
  const heapNow = function () { return performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0; };
  function hMark(name) { hEv.name = name; hEv.at = performance.now(); }
  function frame(t) {
    const raw = (t - lastT) / 1000, dt = Math.min(0.05, raw || 0); lastT = t; frameT = t; perfWatch(raw);
    if (raw > 0.07 && raw < 5 && !document.hidden && hPrev.st !== 'menu' && !overlayOpen) {
      const progs = View.progs ? View.progs() : 0, d = new Date();
      // A pause in the middle of your own swing must never cost a shot (2 Dec): the swing is called off and nothing is counted. Only for a
      // gap well beyond this computer's usual frame, so a slow machine is not forever having its swings cancelled, and not more than three
      // times on a hole.
      let saved = false;
      if (state === 'swing' && meter && !aiTurn() && raw > 0.1 && raw > hAvg * 4 && hSaves < 3) {
        hSaves++; saved = true; cancelSwing(); pad.sw.armed = false;
        toast('The game stuttered, so that swing was not counted. Swing again.', 4200);
      }
      hitches.push({ when: d.getDate() + '/' + (d.getMonth() + 1) + ' ' + d.toTimeString().slice(0, 8), ms: Math.round(raw * 1000), st: hPrev.st + (hPrev.ph ? ' ' + hPrev.ph : ''), ev: hEv.name, since: (performance.now() - hEv.at) / 1000, u: hPrev.u, d: hPrev.d, gl: hPrev.gl, progs: progs, grew: progs - hPrev.progs, hole: holeIdx + 1,
        busy: hLong < 0 ? -1 : hBusy(t - raw * 1000, t), t0: t - raw * 1000, t1: t, h0: Math.round(hPrev.heap), h1: Math.round(heapNow()), saved: saved });
      hLast = hitches[hitches.length - 1]; if (hitches.length > 40) hitches.shift();
      try { localStorage.setItem('golfHitch', JSON.stringify(hitches)); } catch (e) { /* not kept */ }
    }
    if (raw > 0 && !document.hidden) hAvg += (Math.min(raw, 0.25) - hAvg) * 0.05;          // this computer's usual frame
    if (swingWant) { if (state !== 'aim' || overlayOpen || t - swingWant > 1500) swingWant = 0; else if (View.settled()) { swingWant = 0; action(); } }
    View.live = state === 'swing' || state === 'moving';           // the 3D view puts off anything new (a flock of birds) while a shot is live
    hPrev.progs = View.progs ? View.progs() : 0; padPoll(dt); const a = performance.now(); hGl = 0; update(dt); const b = performance.now(); ffLabel(); render(); const c = performance.now();
    hPrev.u = b - a; hPrev.d = c - b - hGl; hPrev.gl = hGl; hPrev.st = state; hPrev.ph = state === 'swing' && meter ? (meter.phase === 'up' ? 'backswing' : meter.hold > 0 ? 'top' : 'downswing') : ''; hPrev.heap = heapNow();
    requestAnimationFrame(frame);
  }
  function showHitches(back) {
    const rows = hitches.slice().reverse().map(function (h) {
      const own = h.u + h.d + h.gl;
      return h.when + '  hole ' + h.hole + '  ' + h.ms + ' ms  ' + h.st + ', ' + h.since.toFixed(2) + ' s after ' + h.ev + '  |  game ' + h.u.toFixed(0) + ', 2D ' + h.d.toFixed(0) + ', 3D ' + h.gl.toFixed(0) + ', outside ' + Math.max(0, h.ms - own).toFixed(0) + (h.grew ? '  |  +' + h.grew + ' shaders built' : '') +
        (h.busy === undefined ? '' : '  |  page busy ' + (h.busy < 0 ? 'n/a' : h.busy + ' ms') + (h.h0 ? ', memory ' + h.h0 + ' to ' + h.h1 + ' MB' : '') + (h.saved ? '  |  swing called off' : ''));
    });
    showCard('<div class="sub">Settings</div><h2>Pause log</h2><p>The last 40 pauses of more than 70 ms during play, newest first, kept between visits. If the game stutters, send a screenshot of this.</p>' +
      '<div id="hitchLog">' + (rows.length ? rows.join('\n') : 'No pauses recorded.') + '</div>' +
      '<div class="btns"><button class="btn primary" data-act="back">Back</button></div>', { back: back || showSettings });
  }
  // Keep playing in a background tab (20 Nov). The browser stops drawing frames when the tab is hidden, which froze the game; a
  // timer now carries the game on (the browser runs it about once a second, so each tick catches up the time since the last), without
  // drawing. A swing in progress is held rather than left to fire itself.
  setInterval(function () {
    if (!document.hidden) return;
    const now = performance.now(); let left = Math.min(120, (now - lastT) / 1000); lastT = now;
    if (!(state === 'moving' || (state === 'swing' && aiTurn()))) return;      // only a ball in motion or the computer's swing needs carrying on
    while (left > 0 && (state === 'moving' || (state === 'swing' && aiTurn()))) { const d = Math.min(0.05, left); update(d); left -= d; }
  }, 250);
  View.init($('gl')); load(); applyDetail();
  if (save.career && save.career.pname) setTimeout(function () { nameEggs(save.career.pname); }, 1500);
  $('egg').addEventListener('click', function (e) { e.stopPropagation(); $('egg').classList.remove('show'); });
  $('tipOk').addEventListener('click', function (e) { e.stopPropagation(); tipHide(); });
  C.setCourse(save.course || 0); hole = C.build(0); View.setHole(hole); ball = { x: 0, y: 0, z: hole.heightAt(0, 0), vx: 0, vy: 0, vz: 0 };
  showMenu(); requestAnimationFrame(frame);

  // Small hook for automated checks.
  window.__golf = { get: function () { return { pressure: pressure, lieQ: lieQ, cond: cond, state: state, strokes: strokes, lie: lie, ball: ball, hole: holeIdx, club: CLUBS[club].id, meter: meter, save: save, putting: putting, dist: hole ? distPin() : 0 }; }, action: action,
    testRound: function (over) { save.round.scores = []; for (let i = 0; i < C.count; i++) save.round.scores.push(C.build(i).par + (i < over ? 1 : i < -over ? -1 : 0)); holeIdx = C.count - 1; finishRound(); },
    sink: function () { strokes++; shot = { putt: true, from: { lie: 'green' } }; holed(); },
    bestTest: function (h) { const hh = C.build(h); C.setup(hh, save.round.seed, save.round.tee); const pts = []; for (let i = 0; i <= 60; i++) { const x = hh.pin.x - 6 + i * 0.1, y = hh.pin.y - 40 + i * 0.6667; pts.push([x, y, hh.heightAt(x, y) + Math.sin(i / 60 * Math.PI) * 8]); } bestShot = { score: 99, cap: 'hole ' + (h + 1) + ', a test shot', hole: h, pts: pts, from: { x: pts[0][0], y: pts[0][1], lie: 'fairway' }, aim: 0.15, putt: false, power: 0.6 }; },
    wet: function (x0, y0, x1, y1) { shot = { putt: false, from: { x: x0, y: y0, lie: C.lieAt(hole, x0, y0) }, aim: 0, power: 1, club: CLUBS[club] }; trail = []; for (let i = 0; i <= 60; i++) trail.push([x0 + (x1 - x0) * i / 60, y0 + (y1 - y0) * i / 60, 0]); ball.x = x1; ball.y = y1; strokes = Math.max(1, strokes); hazard('water'); },
    treeTest: function (n, zOff, side) {           // fire n balls level through the biggest tree near the fairway, return what happened
      const t = hole.trees.filter(function (q) { return Math.abs(q.x) < 80 && q.y > 60; }).sort(function (a, b) { return b.r - a.r; })[0], out = {}, tp = treeParts(t);
      const say = toast; toast = function (m) { out[m] = (out[m] || 0) + 1; }; const snd = save.sound; save.sound = false;
      for (let k = 0; k < n; k++) {
        hole.trees.forEach(function (q) { q.hit = q.inLeaf = q.hitTrunk = false; });
        ball.x = t.x + (side || 0); ball.y = t.y - 25; ball.z = t.gh + t.h * zOff; ball.vx = 0; ball.vy = 45; ball.vz = 0; ball.spin = 0; ball.tilt = 0;
        for (let s2 = 0; s2 < 400 && ball.y < t.y + 12; s2++) { const px = ball.x, py = ball.y; ball.x += ball.vx / 240; ball.y += ball.vy / 240; ball.z += ball.vz / 240; treeStep(px, py); }
        const sp = Math.round(Math.hypot(ball.vx, ball.vy)); out['speed ' + (sp > 35 ? '>35' : sp > 15 ? '15-35' : '<15')] = (out['speed ' + (sp > 35 ? '>35' : sp > 15 ? '15-35' : '<15')] || 0) + 1;
      }
      toast = say; save.sound = snd; return JSON.stringify({ kind: hole.style.tree, r: +t.r.toFixed(1), h: +t.h.toFixed(1), trunk: +tp.tr.toFixed(2), out: out });
    },
    rig: function () { const c = save.career; c.event.ai.forEach(function (a, i) { a.prev = 0; a.h = i === 0 ? 'CCCCCCCCCCCCCCCCCC' : 'FFFFFFFFFFFFFFFFFF'; }); },
    matchJump: function (up, played) { mp.match.up = up; mp.match.played = played; startHole(played); },
    mpInfo: function () { return mp ? JSON.stringify({ cur: mp.cur, hitter: golfer(mp.players[mp.cur]).name, ai: aiTurn(), players: mp.players.map(function (p) { return [p.name, p.side, p.strokes, p.done, p.pick, p.turn]; }), up: mp.match && mp.match.up, played: mp.match && mp.match.played }) : 'none'; },
    pureTest: function () { pureFx = performance.now(); if (shot) shot.pure = true; strikeSound(CLUBS[0], 'tee', 0, 1); },
    comm: comm, mood: function (t) { setMood(t); state = 'pause'; shot = { putt: putting, from: { x: ball.x, y: ball.y, lie: lie }, aim: aim, power: 0.5 }; },
    replayTest: function () { const pts = []; for (let i = 0; i <= 40; i++) { const x = hole.pin.x - 8 + i * 0.2, y = hole.pin.y - 12 + i * 0.3; pts.push([x, y, ground(x, y)]); } lastShot = { pts: pts, from: { x: pts[0][0], y: pts[0][1], lie: 'green' }, aim: 0.6, putt: true, power: 0.5 }; shot = { putt: true, from: lastShot.from, aim: 0.6, power: 0.5 }; startReplay(); },
    mp: function () { return mp; },
    noPerf: function () { perfHold = 1e9; },
    gfx: function (q) { save.gfx = q; View.setQuality(q); resize(); },
    redo: function () { startHole(holeIdx); },
    go: function (course, h) { newRound(course); if (h) startHole(h); },
    playsCard: function () { pcKey = ''; return playsCard(); },
    pin: function () { return { x: hole.pin.x, y: hole.pin.y, g: hole.green }; },
    place: function (x, y) { ball.x = x; ball.y = y; ball.z = ground(x, y); ball.vx = ball.vy = ball.vz = 0; lie = C.lieAt(hole, x, y); lieQ = null; strokes = Math.max(strokes, 1); setupShot(true); } };
})();

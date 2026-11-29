/* Career mode: tours, tournaments, a simulated field of rivals, prize money, season points and sponsors.
   Pure data and maths; game.js owns the screens and the save file. All rival names are invented. */
(function (root) {
  'use strict';
  function mulberry32(a) {
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }

  // Rivals. Club golfers on the amateur circuit; on the professional tours, names that may ring a bell but belong to nobody.
  const AMS = ['Duff Shankley', 'Chip Divot', 'Sandy Bunker', "Mulligan O'Toole", 'Hook Slicer', 'Bogey McBogeyface', 'Par Larsson', 'Albert Ross', 'Birdie Finch', 'Eagle-Eye Edwards',
    'Phil D. Hole', 'Wayne Delay', 'Miss D. Cutt', 'Doug Divots', 'Frank Shankton', 'Topper Thinley', 'Yips Malone', 'Hacker Harrison', 'Gimme Gibson', 'Dormie Dawson', 'Stymie Stevens',
    'Fore-Left Freddie', 'Three-Putt Trevor', 'Lip-Out Larry', 'Sclaff MacDuff', 'Worm-Burner Wally', 'Fried-Egg Fergus', 'Plugged-Lie Percy', 'Out-of-Bounds Barry', 'Provisional Pat',
    'Lost-Ball Lionel', 'Casual Walter', 'Rufus Roughley', 'Fairway Fay', 'Greenside Gary', 'Dog-Leg Doug', 'Niblick Nigel', 'Mashie Mabel', 'Brassie Betty', 'Cleek Clive'];
  const PROS = ['Tigger Wood', 'Roary McIlwrong', 'Scotty Shuffler', 'Jon Ramm', 'Bison DeShampoo', 'Phil Michelin', 'Gordon Speef', 'Justin Tomorrow', 'Dusty Jonson', 'Brook Cupcake',
    'Colin Moreacourse', 'Tommy Fleetfoot', 'Shane Lowscore', 'Justin Thorn', 'Sergio Garlic', 'Ian Poultry', 'Lee Eastwood', 'Viktor Hoverland', 'Zander Shovelly', 'Ludvig Iceberg',
    'Matt Fitzpatio', 'Tyrrell Hatstand', 'Adam Scotch', 'Rickie Growler', 'Patrick Cantplay', 'Cameron Smythe', 'Max Homer', 'Tony Finale', 'Bubba Whatson', 'Ernie Eels',
    'Nick Faldough', 'Colin Montgolfier', 'Greg Normal', 'Jack Nickless', 'Arnold Palmtree', 'Gary Prayer', 'Tom Whatsit', 'John Daily', 'Padraig Herringbone', 'Darren Clerk',
    'Henrik Stetson', 'Bob MacEntire', 'Sam Burnt', 'Windy Clark', 'Jason Knight', 'Keegan Badly', 'Zach Jonsson', 'Jim Furious', 'Vijay Swing', 'Retief Gosling',
    'Francesco Mulligani', 'Martin Kaymore', 'Bernhard Longer', 'Fred Singles', 'Davis Loathe III', 'Sandy Lie', 'Ian Woosnap', 'Paul Kasey', 'Luke McDonald', 'Graeme McTowel',
    'Will Zalatortoise', 'Billy Horseshoe', 'Corey Corners', 'Harris Scottish', 'Brian Harmless', 'Danny Wallet', 'Thomas Bjorn-Again', 'Aaron Wry', 'Jose Maria Olazabalance', 'Lee Trevinyl',
    'Tom Kite-Flyer', 'Ben Crenshore', 'Curtis Strangeways', "Mark O'Mirror", 'David Duvet', 'Stewart Sink', 'Steve Stickler', 'Matt Cooker', 'Webb Simson', 'Hunter Mayhem',
    'Jason Dufflecoat', 'Louis Oosthousen', 'Kevin Kissner', 'Russell Hedley', 'Nelly Cordial', 'Lydia K.O.', 'Annika Sorenstamp', 'Charley Hill', 'Lexi Tomsen', 'Michelle Whee',
    'Laura Daveys', 'Georgia Hallway'];
  // Tour School hopefuls: journeymen, ex-college players and mini-tour grinders. Nobody you have heard of, yet.
  const HOPEFULS = ['Monday Q. Lifer', 'Grant Grinder', 'Kevin Conditional', 'Dale Dormie', 'Barry Backmarker', 'Trent Tourcard', 'Rich Rookie', 'Mini-Tour Mitch', 'Callum Caddyshack',
    'Stan Standby', 'Wade Waitlist', 'Toby Tiebreak', 'Nathan Nearmiss', 'Owen Overdraft', 'Spencer Sponsorless', 'Colin Campervan', 'Robbie Rangeball', 'Lenny Layup', 'Pete Plodder',
    'Gavin Grindstone', 'Dean Dreamer', 'Aaron Almost', 'Bert Bubble', 'Marty Monday', 'Sid Second-Stage', 'Fergus Fallback', 'Neville Nextyear', 'Clive Couchsurf', 'Harvey Hopeful',
    'Jake Journeyman', 'Brad Bridesmaid', 'Simon Sixth-Attempt', 'Terry Teaching-Pro', 'Ricky Ramen', 'Norman Noodles', 'Phil Fillin', 'Darren Daydream', 'Greg Grit', 'Larry Longshot',
    'Wes Walk-On', 'Kyle Kitbag', 'Murray Mortgage', 'Andy Also-Ran', 'Sam Sleeper', 'Ollie Overdue'];
  // Pro-am partners: famous for something other than golf.
  const CELEBS = ['Gareth Bail', 'Justin Timberlane', 'Bill Murrayfield', 'Samuel L. Jacksonville', 'Niall Hoorahan', 'Harry Cane', 'Hugh Granted', 'Michael Bubble-Wrap', 'Alice Cooperage',
    'Jamie Redcap', 'Freddie Flintoffee', 'Andy Hurry', 'Tom Hollandaise', 'Steph Curried'];
  const CELEB_LINES = ['has never broken 90 but owns exactly the right trousers', 'arrives with a film crew and a brand new set of clubs', 'has had one lesson and feels it went well',
    'is mostly here for the lunch', 'will sign autographs between shots, and during yours', 'has borrowed a set of clubs and a great deal of confidence'];
  // Everyone else's pro-am partner: the other celebrities first, then local amateurs, fixed for the event.
  const AM_FIRST = ['Clive', 'Brenda', 'Nigel', 'Sandra', 'Derek', 'Pauline', 'Graham', 'Lorraine', 'Trevor', 'Gillian', 'Malcolm', 'Janice', 'Keith', 'Hilary', 'Roger', 'Wendy'];
  const AM_LAST = ['Pemberton', 'Hargreaves', 'Fotheringham', 'Bagshaw', 'Ollerenshaw', 'Crabtree', 'Whitworth', 'Pickles', 'Sidebottom', 'Ramsbottom', 'Thistlewood', 'Mottram'];
  function proamPartner(c, idx) {
    const ev = c.event, r = mulberry32((c.season * 97 + c.ev * 13 + 7) | 0), others = shuffled(CELEBS.filter(function (n) { return n !== ev.partner.n; }), r);
    if (idx < others.length) return others[idx];
    const k = idx - others.length; return AM_FIRST[(k * 7 + c.ev) % AM_FIRST.length] + ' ' + AM_LAST[(k * 5 + c.season) % AM_LAST.length] + ' (am)';
  }
  function shuffled(list, r) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  // avg = how many over par a typical rival shoots on the parkland course; c = course index; r = rounds.
  const TIERS = [
    { name: 'County Amateur Circuit', amateur: true, field: 24, avg: 16, sd: 3.5, promote: 6, events: [
      { n: 'Oakmere Club Championship', c: 0, r: 1, purse: 2000 }, { n: 'Saltmarsh Amateur Open', c: 1, r: 1, purse: 2000 },
      { n: 'Pine Ridge Scratch Cup', c: 2, r: 1, purse: 2000 }, { n: 'Kingsmoor County Strokeplay', c: 5, r: 1, purse: 2300 },
      { n: 'Autumn Medal Final', c: 1, r: 1, purse: 3000 },
      // Tour School: the top six on the order of merit play for a tour card
      { n: 'Tour School: First Stage', c: 2, r: 2, purse: 0, qs: 1, entry: 6, adv: 20 },
      { n: 'Tour School: Final Stage', c: 5, r: 4, purse: 0, qs: 2, cards: 10, noCut: true }] },
    { name: 'Regional Tour', field: 40, avg: 7, sd: 2.8, promote: 8, events: [
      { n: 'Oakmere Classic', c: 0, r: 2, purse: 15000 }, { n: 'Coastal Open', c: 1, r: 2, purse: 15000 }, { n: 'Highland Invitational', c: 2, r: 2, purse: 15000 },
      { n: 'Kingsmoor Heath Trophy', c: 5, r: 2, purse: 16000 }, { n: 'Dunes Pro-Am', c: 1, r: 2, purse: 16000, proam: true }, { n: 'Regional Tour Championship', c: 2, r: 2, purse: 24000 }] },
    { name: 'National Tour', field: 60, avg: 1.5, sd: 2.4, promote: 10, events: [
      { n: 'National Season Opener', c: 0, r: 2, purse: 40000 }, { n: 'Saltmarsh International', c: 1, r: 2, purse: 40000 }, { n: 'Kingsmoor Pro-Am', c: 5, r: 2, purse: 40000, proam: true },
      { n: 'Red Mesa Invitational', c: 3, r: 2, purse: 45000 }, { n: 'Links Championship', c: 1, r: 2, purse: 45000 }, { n: 'Mountain Classic', c: 2, r: 2, purse: 45000 },
      { n: 'National Tour Finals at Coral Bay', c: 4, r: 2, purse: 70000 }] },
    { name: 'World Tour', field: 80, avg: -3, sd: 2.2, promote: 1, events: [
      { n: 'Oakmere World Classic', c: 0, r: 3, purse: 100000 }, { n: 'The Invitational', c: 7, r: 4, purse: 220000, major: true, prize: 'the Green Blazer' },
      { n: 'Red Mesa Desert Classic', c: 3, r: 3, purse: 100000 }, { n: 'The Pros\' Championship', c: 10, r: 4, purse: 200000, major: true, prize: 'the Wanamaker Bucket' },
      { n: 'Kingsmoor Celebrity Pro-Am', c: 5, r: 3, purse: 110000, proam: true }, { n: 'The National Open', c: 9, r: 4, purse: 220000, major: true, prize: 'the National Open Plate' },
      { n: 'Coral Bay Champions Trophy', c: 4, r: 3, purse: 120000 }, { n: 'The Breakwater Open', c: 8, r: 4, purse: 250000, major: true, prize: 'the Claret Mug' },
      { n: 'The Champions Final at Leviathan', c: 6, r: 4, purse: 400000, major: true, finals: 30, noCut: true }] }
  ];
  const COURSE_ADJ = [0, 1.5, 2, 1.5, 2, 1, 4.5, 3, 3.5, 4, 1];           // the links and the mountain course play harder

  // Sponsors. On the amateur circuit and the Regional Tour they are local firms paying money only. From the National Tour, equipment makers pay you to use
  // their kit (ids: that brand's items in the category; the first is supplied free). Tour issue deals (elite) are offered only for big World Tour results.
  const SPONSORS = [
    { id: 'wilson', name: 'Divot & Sons Builders', tier: 0, base: 1 }, { id: 'cleveland', name: 'The Nineteenth Hole', tier: 0, base: 1.1 }, { id: 'shanks', name: 'Shanks Motors', tier: 0, base: 1.2 },
    { id: 'fore', name: 'Fore Sale Estate Agents', tier: 1, base: 1.25 }, { id: 'brew', name: 'Bunker Mentality Coffee', tier: 1, base: 1.35 },
    { id: 'cobra', name: 'Cobbler', tier: 2, cat: 'driver', ids: ['dCob'], base: 1.2 },
    { id: 'ping', name: 'Pong', tier: 2, cat: 'driver', ids: ['dPing'], base: 1.3 },
    { id: 'mizuno', name: 'Missedyou', tier: 2, cat: 'irons', ids: ['iS3'], base: 1.3 },
    { id: 'callaway', name: 'Calamity', tier: 2, cat: 'ball', ids: ['bChrome', 'bChromeX', 'bSoft'], base: 1.4 },
    { id: 'taylormade', name: 'TailorMaid', tier: 3, cat: 'driver', ids: ['dQi', 'dQiLS'], base: 1.5 },
    { id: 'titleist', name: 'Titlefight', tier: 3, cat: 'ball', ids: ['bProV1', 'bProV1x', 'bAVX', 'bVel'], base: 1.6 },
    // Clothing deals (wear): a second contract alongside the equipment one, from the National Tour. The item is supplied free and kept.
    { id: 'aPeak', wear: true, name: 'Peaky Caps', tier: 2, cat: 'cap', ids: ['cp3'], base: 1 },
    { id: 'aSwing', wear: true, name: 'Swingtime Clothing', tier: 2, cat: 'trousers', ids: ['tr3'], base: 1.1 },
    { id: 'aTail', wear: true, name: 'TailorMaid Apparel', tier: 2, cat: 'shirt', ids: ['sh3'], base: 1.2 },
    { id: 'aFoot', wear: true, name: 'FootLoose', tier: 3, cat: 'shoes', ids: ['so4'], base: 1.2 },
    { id: 'aGrip', wear: true, name: 'Grip Tight', tier: 3, cat: 'glove', ids: ['gl4'], base: 1.1 },
    { id: 'xwCap', elite: true, wear: true, tier: 9, name: 'Peaky Caps Tour', cat: 'cap', ids: ['cpX'], base: 1.2, need: 'reaching the world top 50', ok: function (w, c) { const r = worldRank(c); return !!r && r <= 50; } },
    { id: 'xwShirt', elite: true, wear: true, tier: 9, name: 'TailorMaid Apparel Tour', cat: 'shirt', ids: ['shX'], base: 1.3, need: 'a win', ok: function (w) { return w.wins >= 1; } },
    { id: 'xwTrousers', elite: true, wear: true, tier: 9, name: 'Swingtime Tour', cat: 'trousers', ids: ['trX'], base: 1.2, need: 'five top-10 finishes', ok: function (w) { return w.top10 >= 5; } },
    { id: 'xwShoes', elite: true, wear: true, tier: 9, name: 'FootLoose Tour', cat: 'shoes', ids: ['soX'], base: 1.3, need: 'a top-10 finish in a major', ok: function (w) { return (w.majTop10 || 0) >= 1; } },
    { id: 'xwGlove', elite: true, wear: true, tier: 9, name: 'Grip Tight Tour', cat: 'glove', ids: ['glX'], base: 1.3, need: 'two wins', ok: function (w) { return w.wins >= 2; } },
    { id: 'eBall', elite: true, tier: 9, name: 'Titlefight Tour', cat: 'ball', ids: ['xBl'], base: 1.8, need: 'a win', ok: function (w) { return w.wins >= 1; } },
    { id: 'eWedge', elite: true, tier: 9, name: 'Titlefight Wedge Works', cat: 'wedges', ids: ['xWg'], base: 1.8, need: 'eight top-10 finishes', ok: function (w) { return w.top10 >= 8; } },
    { id: 'eIrons', elite: true, tier: 9, name: 'Missedyou Tour', cat: 'irons', ids: ['xIr'], base: 2, need: 'a top-5 finish in a major', ok: function (w) { return w.majTop5 >= 1; } },
    { id: 'eWoods', elite: true, tier: 9, name: 'Calamity Tour', cat: 'woods', ids: ['xWd'], base: 2, need: 'a top-5 finish in The Champions Final', ok: function (w) { return w.finTop5 >= 1; } },
    { id: 'eDriver', elite: true, tier: 9, name: 'TailorMaid Tour', cat: 'driver', ids: ['xDr'], base: 2.2, need: 'three wins', ok: function (w) { return w.wins >= 3; } },
    { id: 'ePutter', elite: true, tier: 9, name: 'Spotty Cameroon Tour', cat: 'putter', ids: ['xPt'], base: 2.2, need: 'winning a major', ok: function (w) { return w.majWins >= 1; } }
  ];
  const RETAINER = [150, 500, 1500, 5000];
  const BONUS = { top10: { label: 'a top-10 finish', k: 2, pos: 10 }, top5: { label: 'a top-5 finish', k: 4, pos: 5 }, win: { label: 'a win', k: 8, pos: 1 } };

  // New Game Plus: each generation after the first faces stronger fields.
  let NG = 0;
  function setNgp(n) { NG = n || 0; }
  // Who plays where (16 Nov): the famous names are World Tour stars. The Regional Tour is journeymen nobody has heard of,
  // and the National Tour mixes journeymen with the lesser-known and veteran names. PROS runs roughly from today's stars to veterans.
  const JOURNEY = ['Gary Grindle', 'Neil Nearly', 'Dave Dropzone', 'Keith Clubhouse', 'Phil Pitchmark', 'Lee Layoff', 'Craig Carry', 'Martin Middling', 'Steve Sandtrap',
    'Andy Approach', 'Paul Pinhigh', 'Mark Midiron', 'Stuart Spikemark', 'Ian Inbetween', 'Tony Tapin', 'Rory Regular', 'Gareth Greenkeeper', 'Barry Backspin', 'Jonny Just-Missed',
    'Ray Rainjacket', 'Colin Courtesy-Car', 'Matt Monday-Finish', 'Ben Bagtag', 'Danny Dogleg', 'Chris Cutline', 'Alan Average', 'Graham Grain', 'Nick Nineiron', 'Shaun Shortgame',
    'Rob Rakeman', 'Liam Lagputt', 'Tom Tidyround', 'Ed Eventually', 'Simon Steady', 'Dom Draw', 'Will Wedgewood', 'Josh Practice-Green', 'Kieran Keeps-Card', 'Ollie Oneshot',
    'Harry Hybrid', 'Ricky Regional', 'Scott Sponsorpatch', 'Dean Divotbag', 'Luke Lowpoint', 'Frankie Fairwayfinder'];
  const STARS = 30;                // the first 30 of PROS only ever appear on the World Tour
  function rosterNames(tier, season, n) {
    const r = mulberry32(tier * 1000 + season * 77 + 5);
    if (tier === 0) return shuffled(AMS, r).concat(shuffled(JOURNEY, r)).slice(0, n);
    if (tier === 1) return shuffled(JOURNEY, r).concat(shuffled(AMS, r)).slice(0, n);
    if (tier === 2) return shuffled(JOURNEY.concat(PROS.slice(STARS)), r).concat(shuffled(AMS, r)).slice(0, n);
    return shuffled(PROS, r).concat(shuffled(JOURNEY, r)).slice(0, n);
  }
  function newSeason(tier, season) {
    const t = TIERS[tier], r = mulberry32(tier * 1000 + season * 77 + 9), names = rosterNames(tier, season, t.field - 1);
    const roster = names.map(function (name) { return { n: name, s: Math.round((t.avg - 1.5 * NG + gauss(r) * t.sd) * 10) / 10, p: 0 }; });
    return { nv: 3, tier: tier, season: season, ev: 0, pts: 0, roster: roster, event: null, sponsor: null, offers: [], wins: 0, earnings: 0, best: null };
  }
  // Careers saved before the rivals were renamed: give the same field its new names.
  function rename(c) {
    if (c && c.event && c.event.roster && !c.event.hn) {          // a Tour School field drawn before the hopefuls existed
      const map = {}, hn = shuffled(HOPEFULS, Math.random);
      c.event.roster.forEach(function (a, i) { map[a.n] = hn[i]; a.n = hn[i]; });
      (c.qsField || []).forEach(function (a) { if (map[a.n]) a.n = map[a.n]; });
    }
    if (c && c.event && c.event.roster) c.event.hn = true;
    if (!c || c.nv === 3) return;
    // careers from before 16 Nov: re-draw the names on the lower tours, where famous names no longer play (World Tour fields keep theirs)
    if (c.nv !== 2 || c.tier === 1 || c.tier === 2) { const names = rosterNames(c.tier, c.season, c.roster.length); c.roster.forEach(function (a, i) { a.n = names[i]; }); }
    c.nv = 3;
  }
  // Who is in this event: normally the tour's roster, but Tour School has a field of its own.
  function fld(c) { return (c.event && c.event.roster) || c.roster; }

  // One rival's 18 holes as a string, one character per hole (C = par, B = birdie, D = bogey ...).
  function genRound(skill, adj) {
    const R = Math.random;
    let total = Math.round(skill + adj + gauss(R) * 2.8), birdies = Math.max(0, Math.round(2.2 - skill * 0.15 + gauss(R)));
    let over = total + birdies; if (over < 0) { birdies -= over; over = 0; }
    birdies = Math.min(birdies, 12);
    const h = new Array(18).fill(0);
    for (let k = 0; k < birdies; k++) { let i; do { i = Math.floor(R() * 18); } while (h[i] !== 0); h[i] = -1; }
    for (let k = 0, guard = 0; k < over && guard < 500; guard++) { const i = Math.floor(R() * 18); if (h[i] >= 0 && h[i] < 3) { h[i]++; k++; } }
    return h.map(function (v) { return String.fromCharCode(67 + v); }).join('');
  }
  function sumHoles(str, thru) { let s = 0; for (let i = 0; i < thru && i < str.length; i++) s += str.charCodeAt(i) - 67; return s; }

  function currentEvent(c) { return TIERS[c.tier].events[c.ev]; }
  function beginEvent(c) {
    const ev = currentEvent(c);
    c.event = { rnd: 0, prev: 0, strokes: 0, hn: true };
    if (ev.qs === 1) {                             // hopefuls and journeymen chasing a card
      const r = Math.random; c.event.roster = shuffled(HOPEFULS, r).slice(0, 39).map(function (n) { return { n: n, s: Math.round((10.5 - 1.5 * NG + gauss(r) * 3) * 10) / 10 }; });
    } else if (ev.qs === 2) c.event.roster = c.qsField || [];
    c.event.ai = fld(c).map(function () { return { prev: 0, h: '' }; });
    if (ev.finals) {                              // season finale: only the top players on points are in the field
      const inField = {}; standings(c).slice(0, ev.finals).forEach(function (r) { inField[r.name] = 1; });
      c.roster.forEach(function (a, i) { if (!inField[a.n]) c.event.ai[i].cut = true; });
    }
    if (ev.proam) c.event.partner = { n: CELEBS[Math.floor(Math.random() * CELEBS.length)], line: CELEB_LINES[Math.floor(Math.random() * CELEB_LINES.length)] };
    beginRound(c);
  }
  // Are you in the field for the next event? The season finale and Tour School have qualifying marks.
  function qualifies(c) {
    const ev = currentEvent(c), pos = function () { return standings(c).find(function (r) { return r.you; }).pos; };
    if (ev.qs === 1) return pos() <= ev.entry;
    if (ev.qs === 2) return !!c.qsAdv;
    return !ev.finals || pos() <= ev.finals;
  }
  function skipEvent(c) {
    c.event = null; c.ev++;
    const evs = TIERS[c.tier].events;
    while (c.ev < evs.length && evs[c.ev].qs && !qualifies(c)) c.ev++;      // no way into the later stages of Tour School either
    return c.ev >= evs.length;
  }
  // Pro-am day (round one): alternate shot, so every pro's round-one score is their team's score.
  function proamResult(c, teamTp) {
    const ev = currentEvent(c); let pos = 1, teams = 1;
    c.event.ai.forEach(function (a) { if (a.cut) return; teams++; if (sumHoles(a.h, 18) < teamTp) pos++; });
    return { pos: pos, teams: teams, prize: Math.round(prize(ev.purse * 0.25, pos) / 10) * 10 };
  }
  // Tee for each round: the tees go back as the event goes on (18 = forward, 9 = middle, 0 = back, -9 = championship).
  function teeFor(rnd, total) { return (total >= 4 ? [30, 15, 0, -15] : total === 3 ? [30, 15, 0] : total === 2 ? [15, 0] : [15])[Math.min(rnd, total - 1)]; }
  // Majors play harder for the field than their courses do in a normal week, so winning scores land near real ones:
  // about -11 at Azalea, -12 at Kettle Lakes, -4 at Cedar Hollow (par 70), -7 at Royal Breakwater and -13 in the Champions Final.
  const MAJOR_ADJ = { 6: 0.5, 7: 3.3, 8: 3.75, 9: 4, 10: 5 };
  // Pro-am day is alternate shot with an amateur partner, which costs every pro shots (an estimate; the lever if pro-am rounds look out of line).
  const PROAM_ADJ = 6;
  function roundAdj(c) { const ev = currentEvent(c); return COURSE_ADJ[ev.c] + (ev.major ? MAJOR_ADJ[ev.c] || 0 : 0) + (ev.proam && c.event.rnd === 0 ? PROAM_ADJ : 0) + (9 - teeFor(c.event.rnd, ev.r)) / 9 * 0.4; }      // longer tees cost the field shots too
  function beginRound(c) {
    const adj = roundAdj(c);
    c.event.ai.forEach(function (a, i) { a.h = a.cut ? '' : genRound(fld(c)[i].s, adj); });
    // Tee times in threes: a random draw on day one, then worst scores out first so the leaders tee off last.
    const first = c.event.rnd === 0, order = [];
    c.event.ai.forEach(function (a, i) { if (!a.cut) order.push({ i: i, k: first ? Math.random() : -a.prev + Math.random() * 0.5 }); });
    if (!c.event.missed) order.push({ you: true, k: first ? Math.random() : -c.event.prev + 0.6 });
    order.sort(function (a, b) { return a.k - b.k; });
    order.forEach(function (o, n) { const g = Math.floor(n / 3); if (o.you) c.event.slot = g; else c.event.ai[o.i].g = g; });
    c.event.groups = Math.ceil(order.length / 3);
  }
  // Leaderboard with the field level with you: playerToPar is this round so far, thru = holes completed.
  // With live set, the rest of the field is where its tee time puts it: groups ahead of you are further round or finished, groups behind have played fewer.
  function board(c, playerToPar, thru, live) {
    const rows = [], stag = live && c.event.slot !== undefined;
    fld(c).forEach(function (a, i) {
      const e = c.event.ai[i]; if (e.cut) return;
      const t = stag ? Math.max(0, Math.min(18, Math.round(thru + (c.event.slot - e.g) * 0.7))) : thru;
      rows.push({ name: a.n, idx: i, tp: e.prev + sumHoles(e.h, t), thru: live ? t : undefined });
    });
    if (!c.event.missed) rows.push({ name: 'You', you: true, tp: c.event.prev + playerToPar, thru: live ? thru : undefined });
    if (c.event.partner && c.event.rnd === 0) rows.forEach(function (r) { r.partner = r.you ? c.event.partner.n : proamPartner(c, r.idx); });      // pro-am day: show each pro's partner
    rows.sort(function (a, b) { return a.tp - b.tp || (a.you ? -1 : b.you ? 1 : 0); });
    rows.forEach(function (r, i) {
      r.pos = i > 0 && rows[i - 1].tp === r.tp ? rows[i - 1].pos : i + 1;
    });
    if (c.event.po && rows.length > 1 && rows[1].tp === rows[0].tp) {          // a play-off settled the tie for first: winner alone at the top, the rest second
      const w = rows.findIndex(function (r) { return r.tp === rows[0].tp && (c.event.po.win === 'you' ? r.you : r.idx === c.event.po.win); });
      if (w > 0) rows.unshift(rows.splice(w, 1)[0]);
      rows.forEach(function (r, i) { if (i > 0 && r.tp === rows[0].tp) r.pos = 2; });
    }
    rows.forEach(function (r, i) {
      const tied = (i > 0 && rows[i - 1].pos === r.pos) || (i < rows.length - 1 && rows[i + 1].pos === r.pos);
      r.label = (tied ? 'T' : '') + r.pos;
    });
    return rows;
  }
  function endRound(c, playerToPar, strokes) {
    c.event.ai.forEach(function (a) { a.prev += sumHoles(a.h, 18); a.h = ''; });
    c.event.prev += playerToPar; c.event.strokes += strokes; c.event.rnd++;
    // events of three or four rounds have a cut after round two: the top half and ties play on
    const ev = currentEvent(c);
    if (ev.r >= 3 && c.event.rnd === 2 && !ev.noCut) {
      const rows = board(c, 0, 0), line = rows[Math.ceil(rows.length / 2) - 1].tp;
      c.event.cutLine = line;
      c.event.ai.forEach(function (a) { if (a.prev > line) a.cut = true; });
      if (c.event.prev > line) c.event.missed = true;
    }
  }
  // You missed the cut: play out the rest of the event for those still in it.
  function simRest(c) {
    const ev = currentEvent(c);
    while (c.event.rnd < ev.r) {
      const adj = roundAdj(c);
      c.event.ai.forEach(function (a, i) { if (!a.cut) a.prev += sumHoles(genRound(fld(c)[i].s, adj), 18); });
      c.event.rnd++;
    }
  }
  // World ranking: your average ranking points over your last 40 events (divided by at least 20, so it takes a while to climb), turned into a place.
  // Points are season points weighted by tour; nobody else is simulated, the table of averages stands in for the rest of the world.
  const WRW = [0.03, 0.12, 0.4, 1], WR_TABLE = [[0, 3000], [3, 2000], [8, 1200], [15, 700], [25, 400], [40, 180], [60, 100], [80, 60], [120, 25], [160, 12], [200, 6], [250, 2], [300, 1]];
  function worldRank(c) {
    const l = c.wrp || []; if (!l.length) return null;
    const avg = l.reduce(function (a, b) { return a + b; }, 0) / Math.max(20, l.length);
    for (let i = 1; i < WR_TABLE.length; i++) {
      const a = WR_TABLE[i - 1], b = WR_TABLE[i];
      if (avg <= b[0]) return Math.max(1, Math.round(Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * (avg - a[0]) / (b[0] - a[0]))));
    }
    return 1;
  }
  function prize(purse, pos) { return Math.round(purse * 0.19 * Math.pow(pos, -0.6) / 10) * 10; }
  function points(pos, major) { return Math.round(500 * Math.pow(pos, -0.7)) * (major ? 2 : 1); }

  // Close out the event after its last round: points for everyone, money and sponsor pay for you.
  function finishEvent(c) {
    const ev = currentEvent(c), rows = board(c, 0, 0), missed = !!c.event.missed;
    const you = missed ? { pos: rows.length + 1, label: 'MC', tp: c.event.prev } : rows.find(function (r) { return r.you; });
    if (!ev.qs) rows.forEach(function (r) { if (!r.you) c.roster[r.idx].p += points(r.pos, ev.major); });
    const wrBefore = worldRank(c);
    if (!ev.qs) { c.wrp = (c.wrp || []).concat([missed ? 0 : Math.round(points(you.pos, ev.major) * WRW[c.tier] * 10) / 10]).slice(-40); }
    const res = { qs: ev.qs || 0, amateur: !!TIERS[c.tier].amateur, missed: missed, cutLine: c.event.cutLine, pos: you.pos, label: you.label, field: ev.qs ? rows.length : ev.finals || TIERS[c.tier].field, prize: missed ? 0 : prize(ev.purse, you.pos), points: missed || ev.qs ? 0 : points(you.pos, ev.major),
      toPar: you.tp, strokes: c.event.strokes, name: ev.n, major: !!ev.major, winner: rows[0].you ? 'You' : rows[0].name, winTp: rows[0].tp, sponsorPay: 0, bonusHit: false, sponsorEnded: false };
    if (ev.qs === 1) {                             // top twenty go through to the final stage
      res.advanced = you.pos <= ev.adv; c.qsAdv = res.advanced;
      c.qsField = rows.filter(function (r) { return !r.you; }).slice(0, ev.adv - 1).map(function (r) { return c.event.roster[r.idx]; });
    }
    if (ev.qs === 2) { res.card = you.pos <= ev.cards; c.card = res.card; }
    c.pts += res.points; c.earnings += res.prize; if (you.pos === 1 && !ev.qs) c.wins++;
    if (!missed && (c.best === null || you.pos < c.best)) c.best = you.pos;
    if (c.sponsor) {
      const sp = c.sponsor, b = BONUS[sp.bonusType];
      res.sponsorPay = missed ? 0 : sp.retainer; res.sponsorName = sponsorById(sp.id).name;      // no weekend, no cheque
      if (!missed && you.pos <= b.pos) { res.sponsorPay += sp.bonus; res.bonusHit = true; }
      c.earnings += res.sponsorPay; sp.left--;
      if (sp.left <= 0) { c.sponsor = null; res.sponsorEnded = true; }
    }
    // World Tour record, for the Tour issue deals
    if (c.tier === TIERS.length - 1 && !missed && !ev.qs) {
      const w = c.wt = c.wt || { wins: 0, top10: 0, majTop5: 0, majWins: 0, finTop5: 0 };
      if (you.pos === 1) w.wins++; if (you.pos <= 10) w.top10++;
      if (ev.major && you.pos <= 10) w.majTop10 = (w.majTop10 || 0) + 1;
      if (ev.major && you.pos <= 5) w.majTop5++; if (ev.major && !ev.finals && you.pos === 1) w.majWins++; if (ev.finals && you.pos <= 5) w.finTop5++;
      c.eliteEarned = c.eliteEarned || []; c.eliteOffers = c.eliteOffers || []; res.eliteNew = [];
      SPONSORS.forEach(function (s) {
        if (!s.elite || !s.ok(w, c) || c.eliteEarned.indexOf(s.id) >= 0 || c.eliteOffers.some(function (o) { return o.id === s.id; })) return;
        const ret = Math.round(RETAINER[3] * s.base * (s.wear ? 0.4 : 1) / 10) * 10; c.eliteOffers.push({ id: s.id, retainer: ret, bonusType: 'win', bonus: ret * BONUS.win.k, left: 8 }); res.eliteNew.push(s.name);
      });
    }
    if (c.wearDeal) {                          // the clothing contract pays a smaller retainer, and a bonus for its target
      const wd = c.wearDeal, b = BONUS[wd.bonusType];
      res.wearPay = missed ? 0 : wd.retainer + (!missed && you.pos <= b.pos ? wd.bonus : 0); res.wearName = sponsorById(wd.id).name; c.earnings += res.wearPay; wd.left--;
      if (wd.left <= 0) { c.wearDeal = null; res.wearEnded = true; }
    }
    if (!c.wearDeal && c.tier >= 2 && !missed && !ev.qs && you.pos <= 10 && Math.random() < 0.4) {
      const pool = SPONSORS.filter(function (s) { return s.wear && !s.elite && s.tier <= c.tier; }), s = pool[Math.floor(Math.random() * pool.length)];
      const ret = Math.round(RETAINER[c.tier] * 0.4 * s.base / 10) * 10, bt = ['top10', 'top5'][Math.floor(Math.random() * 2)];
      c.wearOffers = [{ id: s.id, retainer: ret, bonusType: bt, bonus: ret * BONUS[bt].k, left: 5 + Math.floor(Math.random() * 3) }];
    }
    // new offers follow good results
    if (!c.sponsor) {
      const pool = SPONSORS.filter(function (s) { return s.tier <= c.tier && !s.wear; }).sort(function (a, b) { return b.tier - a.tier || Math.random() - 0.5; });
      const good = !missed && you.pos <= Math.ceil(TIERS[c.tier].field / 3);
      const count = good ? (you.pos <= 3 ? 2 : 1) : (Math.random() < 0.2 ? 1 : 0);
      c.offers = pool.slice(0, 4).sort(function () { return Math.random() - 0.5; }).slice(0, count).map(function (s) {
        const ret = Math.round(RETAINER[c.tier] * s.base * (you.pos <= 3 ? 1.3 : 1) / 10) * 10, bt = ['top10', 'top5', 'win'][Math.floor(Math.random() * 3)];
        return { id: s.id, retainer: ret, bonusType: bt, bonus: ret * BONUS[bt].k, left: 4 + Math.floor(Math.random() * 3) };
      });
    }
    (c.sres = c.sres || {})[c.ev] = missed ? 'MC' : you.label;          // for the season strip on the career screen
    c.event = null; c.ev++;
    { const evs = TIERS[c.tier].events; while (c.ev < evs.length && evs[c.ev].qs === 2 && !c.qsAdv) c.ev++; }
    res.wr = worldRank(c); res.wrBefore = wrBefore; if (res.wr) c.wrBest = Math.min(c.wrBest || 99999, res.wr);
    res.seasonOver = c.ev >= TIERS[c.tier].events.length;
    return res;
  }
  function standings(c) {
    const rows = c.roster.map(function (a) { return { name: a.n, p: a.p }; });
    rows.push({ name: 'You', you: true, p: c.pts });
    rows.sort(function (a, b) { return b.p - a.p || (a.you ? -1 : 1); });
    rows.forEach(function (r, i) { r.pos = i + 1; });
    return rows;
  }
  // Season is over: work out promotion and return the next season's career object (money and records carry over).
  function nextSeason(c) {
    const rank = standings(c).find(function (r) { return r.you; }).pos, t = TIERS[c.tier];
    const up = c.tier < TIERS.length - 1 && (t.amateur ? !!c.card : rank <= t.promote), champion = c.tier === TIERS.length - 1 && rank === 1;
    const n = newSeason(up ? c.tier + 1 : c.tier, c.season + 1);
    n.wrp = c.wrp; n.wrBest = c.wrBest; n.hist = (c.hist || []).concat([Object.assign({ s: c.season, tour: t.name, age: c.age || 18, rank: rank, pts: c.pts, wr: worldRank(c) }, c.ss || {})]); n.wearDeal = c.wearDeal; n.wearOffers = c.wearOffers; n.wt = c.wt; n.eliteEarned = c.eliteEarned; n.eliteOffers = c.eliteOffers; n.pname = c.pname; n.age = (c.age || 18) + 1; n.cuts = c.cuts || 0; n.cupHolder = c.cupHolder; n.cupHist = (c.cupHist || []).concat(c.cup ? [{ s: c.season, pts: c.cup.pts, youIn: c.cup.youIn }] : []); n.cupWins = (c.cupWins || 0) + (c.cup && c.cup.youIn && c.cup.winner === 0 ? 1 : 0);
    n.chWins = c.chWins || 0; n.wins = c.wins; n.earnings = c.earnings; n.best = c.best; n.sponsor = c.sponsor; n.offers = c.offers; n.titles = (c.titles || 0) + (champion ? 1 : 0);
    return { career: n, rank: rank, promoted: up, champion: champion, tierName: t.name, amateur: !!t.amateur };
  }
  // Head-to-head match-play challenges from the best players on the tour: a few each season, each playable once.
  function challenges(c) {
    const t = TIERS[c.tier], n = [2, 2, 3, 3][c.tier], order = c.roster.map(function (a, i) { return i; }).sort(function (a, b) { return c.roster[a].s - c.roster[b].s; });
    const paid = t.events.filter(function (e) { return e.purse > 0; }), avg = paid.reduce(function (s, e) { return s + e.purse; }, 0) / paid.length, out = [];
    for (let k = 0; k < n; k++) {
      const idx = order[(n - 1 - k) * 3];          // later challengers are stronger
      out.push({ k: k, name: c.roster[idx].n, course: (k * 2 + c.season + c.tier) % 6, prize: Math.round(prize(avg, 1) * 0.5 / 10) * 10, points: 120,
        level: Math.min(10, [2, 4, 6, 8][c.tier] + k), done: (c.chDone || {})[k] });
    }
    return out;
  }
  function sponsorById(id) { return SPONSORS.find(function (s) { return s.id === id; }); }

  // ---------- The Rider Cupboard: team match play after every second World Tour season ----------
  // Home against the Rest of the World, twelve a side, three days: fourballs, foursomes, singles, all over 18 holes. 24 points; 12½ wins it, 12-12 and the holders keep it.
  const CUP = { name: 'The Rider Cupboard', sides: ['Home', 'Rest of the World'], fmts: ['fourball', 'foursomes', 'singles'],
    fmtName: { fourball: 'Fourballs', foursomes: 'Foursomes', singles: 'Singles' }, courses: [5, 4] };
  function cupYear(c) { return c.tier === TIERS.length - 1 && c.season % 2 === 0; }
  function cupLevel(s) { return Math.max(6, Math.min(10, Math.round(8 + (-3 - s) * 0.8))); }
  function cupBegin(c) {
    const pool = function (par) { return c.roster.filter(function (a, i) { return i % 2 === par; }).map(function (a) { return { n: a.n, s: a.s, p: a.p }; }); };
    const home = pool(0); home.push({ n: 'You', s: -3, p: c.pts, you: true });
    home.sort(function (a, b) { return b.p - a.p || (a.you ? -1 : b.you ? 1 : 0); });
    const rank = home.findIndex(function (a) { return a.you; }) + 1;
    let team = home.slice(0, 8), picked = false;
    const cands = home.slice(8, 16), youCand = cands.find(function (a) { return a.you; });
    if (youCand && Math.random() < (rank <= 12 ? 0.65 : 0.3)) { team.push(youCand); picked = true; }
    cands.filter(function (a) { return !a.you; }).sort(function (a, b) { return a.s - b.s; }).forEach(function (a) { if (team.length < 12) team.push(a); });
    const ap = pool(1).sort(function (a, b) { return b.p - a.p; }), away = ap.slice(0, 8).concat(ap.slice(8, 16).sort(function (a, b) { return a.s - b.s; }).slice(0, 4));      // their captain picks the same way
    const byS = function (a, b) { return a.s - b.s; };
    team.sort(byS); away.sort(byS);
    const youIn = team.some(function (a) { return a.you; });
    c.cup = { home: team, away: away, day: 0, sess: [], pts: [0, 0], youIn: youIn, rank: rank, picked: picked, auto: rank <= 8,
      holder: c.cupHolder === undefined ? (Math.random() < 0.5 ? 0 : 1) : c.cupHolder, course: CUP.courses[(c.season / 2) % 2], over: false };
    return c.cup;
  }
  function cupSession(c) {
    const cu = c.cup; if (cu.sess[cu.day]) return cu.sess[cu.day];
    const fmt = CUP.fmts[cu.day], adj = COURSE_ADJ[cu.course], ms = [];
    const pairs = fmt === 'fourball' ? [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11]] : fmt === 'foursomes' ? [[0, 2], [1, 3], [4, 6], [5, 7], [8, 10], [9, 11]] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (i) { return [i]; });
    const ordA = pairs.map(function (p, k) { return pairs[(k + cu.day) % pairs.length]; });      // the away captain sends his players out in a different order each day
    pairs.forEach(function (hp, k) {
      const ap = ordA[k], m = { h: hp, a: ap, up: 0, pl: 0, done: false, r: null, you: hp.some(function (i) { return cu.home[i].you; }) };
      const strs = function (team, idx) {
        if (fmt === 'foursomes') { const s = idx.reduce(function (t, i) { return t + team[i].s; }, 0) / idx.length; return [genRound(s + 2, adj)]; }
        return idx.map(function (i) { return genRound(team[i].s, adj); });
      };
      if (!m.you) m.hs = [strs(cu.home, hp), strs(cu.away.map(function (x) { return { s: x.s - (cu.youIn ? 0.3 : 0) }; }), ap)];      // with you in the side, the rest of the home team is a touch stronger on paper: even it up
      ms.push(m);
    });
    if (fmt === 'singles') { const k = ms.findIndex(function (m) { return m.you; }); if (k >= 0) ms.push(ms.splice(k, 1)[0]); }      // you are the anchor, last man out
    return (cu.sess[cu.day] = { fmt: fmt, matches: ms });
  }
  function cupStep(m) {
    const side = function (s) { return Math.min.apply(null, m.hs[s].map(function (str) { return str.charCodeAt(m.pl) - 67; })); };
    const a = side(0), b = side(1); m.up += (a < b ? 1 : 0) - (a > b ? 1 : 0); m.pl++;
    if (Math.abs(m.up) > 18 - m.pl || m.pl >= 18) { m.done = true; m.r = m.up > 0 ? 1 : m.up < 0 ? 0 : 0.5; }
  }
  // The other matches move on a hole for every hole of yours.
  function cupAdvance(c, n) { cupSession(c).matches.forEach(function (m) { for (let k = 0; k < n && !m.you && !m.done; k++) cupStep(m); }); }
  function cupFinishSession(c, yours) {
    const cu = c.cup, s = cupSession(c);
    s.matches.forEach(function (m) {
      if (m.you) { if (yours) { m.up = yours.up; m.pl = yours.played; m.done = true; m.r = yours.up > 0 ? 1 : yours.up < 0 ? 0 : 0.5; } }
      else while (!m.done) cupStep(m);
      cu.pts[0] += m.r; cu.pts[1] += 1 - m.r;
    });
    cu.day++; cu.live = null;
    if (cu.day >= 3) {
      cu.over = true; cu.winner = cu.pts[0] > 12 ? 0 : cu.pts[1] > 12 ? 1 : -1;
      c.cupHolder = cu.winner >= 0 ? cu.winner : cu.holder;
    }
    return s;
  }
  function cupSimAll(c) { while (!c.cup.over) { cupSession(c); cupFinishSession(c, null); } }
  // Points banked, and where it would stand if every match finished as it is now.
  function cupLive(c) {
    const cu = c.cup, done = cu.pts.slice(), proj = cu.pts.slice();
    if (!cu.over && cu.sess[cu.day]) cu.sess[cu.day].matches.forEach(function (m) {
      if (m.done) { done[0] += m.r; done[1] += 1 - m.r; proj[0] += m.r; proj[1] += 1 - m.r; }
      else { const r = m.up > 0 ? 1 : m.up < 0 ? 0 : 0.5; proj[0] += r; proj[1] += 1 - r; }
    });
    return { done: done, proj: proj };
  }
  function cupMargin(m) {
    if (!m.done) return (m.up ? Math.abs(m.up) + ' UP' : 'All square') + (m.pl ? ' thru ' + m.pl : '');
    if (!m.up) return 'Halved';
    const left = 18 - m.pl; return left > 0 ? Math.abs(m.up) + ' & ' + left : Math.abs(m.up) + ' UP';
  }

  root.Career = { setNgp: setNgp, worldRank: worldRank, CUP: CUP, cupYear: cupYear, cupLevel: cupLevel, cupBegin: cupBegin, cupSession: cupSession, cupAdvance: cupAdvance, cupFinishSession: cupFinishSession, cupSimAll: cupSimAll, cupLive: cupLive, cupMargin: cupMargin, rename: rename, proamResult: proamResult, qualifies: qualifies, skipEvent: skipEvent, teeFor: teeFor, simRest: simRest, challenges: challenges, TIERS: TIERS, SPONSORS: SPONSORS, BONUS: BONUS, newSeason: newSeason, currentEvent: currentEvent, beginEvent: beginEvent, beginRound: beginRound,
    board: board, endRound: endRound, finishEvent: finishEvent, standings: standings, nextSeason: nextSeason, sponsorById: sponsorById, prize: prize, points: points, genRound: genRound, sumHoles: sumHoles };
})(typeof window !== 'undefined' ? window : globalThis);

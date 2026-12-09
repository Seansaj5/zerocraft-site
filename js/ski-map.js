// The Ski Resort's trail map: the mountain drawn in light, from data/ski.json (written by tools/ski-map.mjs out of
// the plugin's own ski package). A real resort's trail map is a picture of the mountain seen from in front and
// above, with the lodge at the bottom; this is that picture, made of the hill's own rings, with the forest as stars
// and the three runs as lanes of light cleared through it.
//
//   drawMap(data, { mini })   the picture. Returns { node, select(id), ski(id), rest(), wake() }.
//   mountSkiPlace({ link, place, data })
//                             the Ski Resort's card on the home page (a quiet live map: only the chairs move), and
//                             the full map it opens: a panel on a desk, a sheet on a phone, and on an open
//                             foldable the map on the left screen and the words on the right.
//
// The full map answers a tap, the pointer or a key: choose a run, the lift, the lodge or the summit (on the map or
// in the list) for what it is, how long, how steep and what is on it. Choosing a run sends a skier down it.
// Under the mountain it shows the Abominable's Hollow: the cavern, the chute down to it and the old mine the chute
// starts at. Choosing it says how to get down there, with a link to the Hollow's own view (js/inside.js).
// Dragging across the map (or moving the pointer over it) turns the mountain a little, to look round its back.
// Its address is index.html#place/ski-resort; Escape, the cross, a tap outside, a pull down on a phone, or the
// browser's Back closes it, and the card gets the focus back.
// With reduced motion nothing moves by itself: the chairs hang where the game hangs them, no skier is sent, the
// mountain does not turn, and the map opens and closes at once.
const NS = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2, .7, .2, 1)';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// How the mountain is looked at: from the south and above. "flat" is how much the ground is foreshortened, "tall"
// how much screen a height takes. The card's small map is looked at from lower down, so it is as wide as the builds
// beside it. A mountain radius of 1 is UNIT wide in the picture.
const VIEWS = { full: { flat: 0.45, tall: 1.45, side: 1.07, over: 0.11, under: 0.1 }, mini: { flat: 0.36, tall: 1.24, side: 1.02, over: 0.05, under: 0.025 } };
const UNIT = 1000;
const TURN = 0.3;          // how far the mountain can be turned to look round it, in radians, either way
const LAMP = '#ffd166', FIRE = '#ff8a1f';   // the game's own map draws its lanterns and fires in these

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'style') node.style.cssText = value; else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...kids.flat(Infinity).filter((kid) => kid !== null && kid !== false && kid !== undefined));
  return node;
}
function svg(tag, attrs = {}, ...kids) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== false && value != null) node.setAttribute(key, value);
  node.append(...kids.flat(Infinity).filter(Boolean));
  return node;
}

/** A run's colour as light. The black run's own colour is a dark grey (it is for text on white): on this sky it is drawn pale. */
function light(hex) {
  const n = parseInt(hex.slice(1), 16), luma = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return luma < 0.3 ? '#efe9ff' : hex;
}

// ---- the picture --------------------------------------------------------------------------------------------------

export function drawMap(data, { mini = false } = {}) {
  const { mountain, runs, lift, summit, foot, hollow } = data;
  const { flat: FLAT, tall: TALL, side, over, under } = mini ? VIEWS.mini : VIEWS.full;
  // The window onto the picture: the mountain's width, from just over its summit to the front of the flat ground at its foot.
  const frameTop = -(summit.up + over) * TALL, frameFoot = foot.apron.b[1] * FLAT + under;
  const FRAME = { left: -side * UNIT, top: frameTop * UNIT, wide: side * 2 * UNIT, high: (frameFoot - frameTop) * UNIT };
  let yaw = 0, sin = 0, cos = 1;
  /** A point of the mountain, [east, south, up], as a place in the picture. */
  const P = (p) => { const x = p[0] * cos - p[1] * sin, z = p[0] * sin + p[1] * cos; return [x * UNIT, (z * FLAT - p[2] * TALL) * UNIT]; };
  const xy = (p) => { const q = P(p); return `${q[0].toFixed(1)} ${q[1].toFixed(1)}`; };
  const line = (points) => points.map((p, i) => `${i ? 'L' : 'M'}${xy(p)}`).join('');
  const dot = (p) => `M${xy(p)}h.01`;
  const raised = (p, by) => [p[0], p[1], p[2] + by];

  // The hill's outline, to read heights and slopes off.
  const profile = mountain.profile;
  const upAt = (r) => {
    if (r <= profile[0][0]) return profile[0][1];
    for (let i = 1; i < profile.length; i++) if (r <= profile[i][0]) { const a = profile[i - 1], b = profile[i]; return a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0]); }
    return 0;
  };
  const steep = (r) => (r <= profile[0][0] || r >= 1 ? 0 : (upAt(r - 0.01) - upAt(r + 0.01)) / 0.02);
  /** True where the hill itself is in the way: on its far side, where it is steeper than the line of sight. */
  const behind = (p) => { const r = Math.hypot(p[0], p[1]); if (r < 0.02) return false; const z = p[0] * sin + p[1] * cos; return TALL * steep(r) * (-z / r) > FLAT; };

  const onto = { viewBox: [FRAME.left, FRAME.top, FRAME.wide, FRAME.high].map((v) => v.toFixed(0)).join(' '), 'aria-hidden': 'true', focusable: 'false' };
  const root = svg('svg', { class: mini ? 'sm mini' : 'sm', ...onto });
  const drawn = [];   // [node, () => its "d"]: everything that moves when the mountain is turned
  const path = (cls, d, attrs = {}) => { const node = svg('path', { class: cls, ...attrs }); drawn.push([node, d]); return node; };

  // The rings: the hill at every tenth of its height. A ring is a circle round the summit, so turning does not move it.
  const ringD = (far) => mountain.rings.map(([r, up]) => `M${(-r * UNIT).toFixed(1)} ${(-up * TALL * UNIT).toFixed(1)}A${(r * UNIT).toFixed(1)} ${(r * FLAT * UNIT).toFixed(1)} 0 0 ${far ? 1 : 0} ${(r * UNIT).toFixed(1)} ${(-up * TALL * UNIT).toFixed(1)}`).join('');
  const dome = svg('g', { class: 'sm-dome' },
    mountain.rings.map(([r, up]) => svg('ellipse', { cx: 0, cy: (-up * TALL * UNIT).toFixed(1), rx: (r * UNIT).toFixed(1), ry: (r * FLAT * UNIT).toFixed(1) })).reverse(),
    svg('ellipse', { class: 'sm-plateau', cx: 0, cy: (-summit.up * TALL * UNIT).toFixed(1), rx: (summit.plateau * UNIT).toFixed(1), ry: (summit.plateau * FLAT * UNIT).toFixed(1) }));
  const rings = svg('g', { class: 'sm-rings' }, svg('path', { class: 'far', d: ringD(true) }), svg('path', { class: 'near', d: ringD(false) }));

  // The skyline: the edge of the hill against the sky, which is where its far side goes out of sight.
  const skyline = () => {
    let d = '';
    for (let i = -50; i <= 50; i++) {
      const x = i / 50;
      let top = 0;
      for (let r = Math.max(Math.abs(x), mountain.plateau); r <= 1.0001; r += 0.01) top = Math.min(top, -TALL * upAt(r) - FLAT * Math.sqrt(Math.max(0, r * r - x * x)));
      d += `${i === -50 ? 'M' : 'L'}${(x * UNIT).toFixed(1)} ${(top * UNIT).toFixed(1)}`;
    }
    return d;
  };
  const edge = svg('path', { class: 'sm-skyline', d: skyline() });

  // The foot of the mountain: the flat ground the runs end on.
  const corners = (box, up = box.a[2]) => [[box.a[0], box.a[1], up], [box.b[0], box.a[1], up], [box.b[0], box.b[1], up], [box.a[0], box.b[1], up]];
  const apron = path('sm-apron', () => `${line(corners(foot.apron))}Z`);

  // The forest: every tree the builder plants, a needle of light. Those the hill hides are fainter.
  const trees = mini ? data.trees.filter((_, i) => i % 2 === 0) : data.trees;
  const needle = 0.02;
  const forest = svg('g', { class: 'sm-forest' },
    path('far', () => trees.filter(behind).map((t) => `M${xy(t)}L${xy(raised(t, needle))}`).join('')),
    path('near', () => trees.filter((t) => !behind(t)).map((t) => `M${xy(t)}L${xy(raised(t, needle))}`).join('')));

  // The runs. Each is its real width: the two edges are worked out from the middle line and drawn as a ribbon.
  const between = (points, t) => { const at = clamp(t, 0, 1) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(at)), k = at - i, a = points[i], b = points[i + 1]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
  const sideways = (points, t) => { const a = between(points, t - 0.01), b = between(points, t + 0.01), n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / n, (b[0] - a[0]) / n]; };
  const off = (points, t, by, lift = 0) => { const p = between(points, t), s = sideways(points, t); return [p[0] + s[0] * by, p[1] + s[1] * by, p[2] + lift]; };
  const runNodes = new Map();
  const runLayer = svg('g', { class: 'sm-runs' }, runs.map((run) => {
    const pts = run.path, n = pts.length - 1, beam = 0.02;
    const edge = (sign) => pts.map((_, i) => off(pts, i / n, sign * run.half));
    const parts = (far) => { let d = '', open = false; for (let i = 0; i < n; i++) { const hid = behind(between(pts, (i + 0.5) / n)); if (hid === far) { d += `${open ? 'L' : `M${xy(pts[i])}L`}${xy(pts[i + 1])}`; open = true; } else open = false; } return d; };
    const gate = (g) => `M${xy(g.a)}L${xy(raised(g.a, beam))}L${xy(raised(g.b, beam))}L${xy(g.b)}`;
    const jump = run.features.find((f) => f.kind === 'jump'), bumps = run.features.find((f) => f.kind === 'moguls');
    const group = svg('g', { class: 'sm-run', 'data-stop': run.id, style: `--c: ${light(run.color)}` },
      path('ribbon', () => `${line(edge(-1))}L${line(edge(1).reverse()).slice(1)}Z`),
      path('line far', () => parts(true)),
      path('glow', () => parts(false)),
      path('line', () => parts(false)),
      bumps && path('bumps', () => { let d = ''; for (let i = 0, t = bumps.from + 0.012; t < bumps.to; t += 0.022, i++) for (const by of i % 2 ? [-0.55, 0.2] : [-0.2, 0.55]) d += dot(off(pts, t, by * run.half, 0.004)); return d; }),
      !mini && path('lamps', () => run.lanterns.map((p) => dot(raised(p, 0.012))).join('')),
      path('gate', () => gate(run.start)),
      path('gate finish', () => gate(run.finish)),
      jump && path('jump', () => `M${xy(off(pts, jump.at - 0.022, -0.4 * run.half))}L${xy(off(pts, jump.at, 0, jump.tall / mountain.drop * summit.up))}L${xy(off(pts, jump.at - 0.022, 0.4 * run.half))}`),
      !mini && path('hit', () => line(pts), { 'data-hit': run.id }));
    runNodes.set(run.id, group);
    return group;
  }));

  // The lift: the cable over its pylons, a station at each end, and the chairs.
  const cable = lift.cable.map((p) => raised(p, lift.high)), chairHang = lift.high * 0.62;
  const chairsD = () => chairSpots().map((p) => `M${xy(p)}L${xy(raised(p, -lift.high * 0.2))}`).join('');
  const chairs = path('chairs', chairsD);
  let ride = 0;   // how far the chairs have gone, counted in gaps between two of them
  const gap = lift.chairs.length > 1 ? lift.chairs[1] - lift.chairs[0] : 0.2;
  function chairSpots() {
    const spots = [];
    // A chair every gap, as the game hangs them along the line; here they ride up it.
    for (let t = (ride * gap) % gap; t < 1; t += gap) if (t > 0.03 && t < 0.97) spots.push(raised(between(lift.cable, t), chairHang));
    return spots;
  }
  const station = (p) => { const w = 0.016, roof = 0.02; return `M${xy([p[0] - w, p[1], p[2]])}L${xy([p[0] - w, p[1], p[2] + roof])}L${xy([p[0] + w, p[1], p[2] + roof])}L${xy([p[0] + w, p[1], p[2]])}`; };
  const liftLayer = svg('g', { class: 'sm-lift', 'data-stop': 'lift' },
    path('pylons', () => lift.pylons.map((p) => `M${xy(p)}L${xy(raised(p, lift.high))}`).join('')),
    path('cable', () => line(cable)),
    path('station', () => station(lift.base) + station(lift.top)),
    !mini && path('hit', () => line(cable), { 'data-hit': 'lift' }));

  // The lodge (a cabin: four walls and a ridge), the lane of lamps, the arch, the fire pit, the board, the hut.
  const cabin = (box, wall, ridge) => {
    const low = corners(box), high = corners(box, box.a[2] + wall), mid = (box.a[1] + box.b[1]) / 2, top = box.a[2] + wall + ridge;
    const west = [box.a[0], mid, top], east = [box.b[0], mid, top];
    return `${line(low)}Z${line(high)}Z${low.map((p, i) => `M${xy(p)}L${xy(high[i])}`).join('')}M${xy(high[0])}L${xy(west)}L${xy(high[3])}M${xy(high[1])}L${xy(east)}L${xy(high[2])}M${xy(west)}L${xy(east)}`;
  };
  const footLayer = svg('g', { class: 'sm-foot', 'data-stop': 'foot' },
    path('posts', () => foot.lamps.map((p) => `M${xy(p)}L${xy(raised(p, 0.013))}`).join('')),
    path('lamps', () => foot.lamps.map((p) => dot(raised(p, 0.015))).join('')),
    path('arch', () => `M${xy(foot.arch.a)}L${xy(raised(foot.arch.a, foot.arch.high))}L${xy(raised(foot.arch.b, foot.arch.high))}L${xy(foot.arch.b)}`),
    path('cabin-fill', () => `${line(corners(foot.lodge, 0.022))}Z`),
    path('cabin', () => cabin(foot.lodge, 0.022, 0.024)),
    path('fire', () => dot(foot.firePit) + dot(raised(foot.rental, 0.006))),
    path('board', () => `M${xy(foot.board)}L${xy(raised(foot.board, 0.016))}`),
    !mini && path('hit', () => `${line(corners(foot.lodge, 0.02))}Z`, { 'data-hit': 'foot' }));
  const summitLayer = svg('g', { class: 'sm-summit', 'data-stop': 'summit' },
    path('cabin', () => cabin(summit.hut, 0.012, 0.008)),
    !mini && path('hit', () => dot([0, 0, summit.up]), { 'data-hit': 'summit' }));

  // Under the mountain: the Abominable's Hollow. A cavern seen through the hill (its floor, and its dome over it),
  // the chute that drops to it from the old mine on the mountainside, and the mine's mouth. It is drawn in dashes:
  // none of it can be seen from the snow. The small map on the card leaves it out.
  const round = (c, r) => { const q = P(c), rx = (r * UNIT).toFixed(1), ry = (r * FLAT * UNIT).toFixed(1); return `M${(q[0] - r * UNIT).toFixed(1)} ${q[1].toFixed(1)}A${rx} ${ry} 0 1 0 ${(q[0] + r * UNIT).toFixed(1)} ${q[1].toFixed(1)}A${rx} ${ry} 0 1 0 ${(q[0] - r * UNIT).toFixed(1)} ${q[1].toFixed(1)}`; };
  const vault = (c, r, high) => { const q = P(c); return `M${(q[0] - r * UNIT).toFixed(1)} ${q[1].toFixed(1)}A${(r * UNIT).toFixed(1)} ${(high * TALL * UNIT).toFixed(1)} 0 0 1 ${(q[0] + r * UNIT).toFixed(1)} ${q[1].toFixed(1)}`; };
  const wayDown = () => [hollow.mouth, ...hollow.chute, hollow.chamber, hollow.gate];
  const hollowLayer = hollow && !mini ? svg('g', { class: 'sm-hollow', 'data-stop': 'hollow' },
    path('floor', () => round(hollow.floor, hollow.radius)),
    path('vault', () => vault(hollow.floor, hollow.radius, hollow.roof)),
    path('chute', () => line(wayDown())),
    path('mouth', () => { const p = hollow.mouth, w = 0.014, tall = 0.02; return `M${xy([p[0] - w, p[1], p[2]])}L${xy([p[0] - w, p[1], p[2] + tall])}L${xy([p[0] + w, p[1], p[2] + tall])}L${xy([p[0] + w, p[1], p[2]])}`; }),
    path('hit', () => round(hollow.floor, hollow.radius) + line(wayDown()), { 'data-hit': 'hollow' })) : null;

  // Where a warp sets you down, and the skier.
  const arrive = path('sm-arrive', () => dot(foot.arrival));
  const trail = path('sm-trail', () => trailD()), skier = path('sm-skier', () => skierD());
  let skiing = null;   // { run, points, t0, ms, at }: the skier on the way down
  const trailD = () => (skiing && skiing.tail.length > 1 ? line(skiing.tail) : '');
  const skierD = () => (skiing && skiing.tail.length ? dot(skiing.tail.at(-1)) : '');

  root.append(...[apron, dome, rings, edge, forest, hollowLayer, footLayer, runLayer, liftLayer, summitLayer, arrive].filter(Boolean));
  // What moves all the time (the chairs, the skier) is a picture of its own over the first: the mountain, with its
  // thousand trees, is then not drawn again for every step a chair takes.
  const live = svg('svg', { class: mini ? 'sm mini sm-live' : 'sm sm-live', ...onto }, svg('g', { class: 'sm-lift', 'data-stop': 'lift' }, chairs), trail, skier);

  function render() { for (const [node, d] of drawn) node.setAttribute('d', d()); place(); }

  // ---- what is written on it: pins over the picture, placed where the thing is ----
  const pins = [];
  const pinsBox = mini ? null : el('div', { class: 'sm-pins' });
  function pin(node, where) { pins.push([node, where]); pinsBox.append(node); place(); return node; }
  function place() {
    for (const [node, where] of pins) {
      const q = P(where());
      node.style.left = `${((q[0] - FRAME.left) / FRAME.wide * 100).toFixed(2)}%`;
      node.style.top = `${((q[1] - FRAME.top) / FRAME.high * 100).toFixed(2)}%`;
    }
  }
  const spots = {};   // where each stop's badge sits
  if (!mini) {
    // Half way down a run on this side of the mountain; the lift a third of the way up.
    const front = { green: 0.74, blue: 0.5, black: 0.42 };
    for (const run of runs) spots[run.id] = () => raised(between(run.path, front[run.id] ?? 0.5), 0.004);
    spots.lift = () => raised(between(lift.cable, 0.13), lift.high);
    spots.foot = () => [foot.lodge.a[0] - 0.1, (foot.lodge.a[1] + foot.lodge.b[1]) / 2, 0.02];
    spots.summit = () => [0, 0, summit.up + 0.07];
    if (hollow) {
      // The badge sits on the cavern's floor, clear of the mine's mouth above it, which is named: it is where the way down starts.
      spots.hollow = () => hollow.floor;
      pin(el('span', { class: 'sm-word mine' }, 'Old mine'), () => [hollow.mouth[0] - 0.024, hollow.mouth[1], hollow.mouth[2] + 0.012]);
    }
    pin(el('span', { class: 'sm-word arrive' }, data.warp), () => [foot.arrival[0], foot.arrival[1] + 0.085, 0]);
  }

  // ---- what moves ----
  let running = false, frame = 0, last = 0, aim = 0;
  const tick = (now) => {
    frame = 0;
    if (!running) return;
    const dt = Math.min(64, now - (last || now));
    last = now;
    ride = (ride + dt / 5200) % 1000;
    let all = false;
    if (yaw !== aim) { yaw = Math.abs(aim - yaw) > 0.0008 ? yaw + (aim - yaw) * Math.min(1, dt / 130) : aim; sin = Math.sin(yaw); cos = Math.cos(yaw); all = true; }
    if (skiing) stepSkier(now);
    if (all) render(); else { chairs.setAttribute('d', chairsD()); trail.setAttribute('d', trailD()); skier.setAttribute('d', skierD()); }
    frame = requestAnimationFrame(tick);
  };
  const wake = () => { if (calm || running) return; running = true; last = 0; frame = requestAnimationFrame(tick); };
  const rest = () => { running = false; cancelAnimationFrame(frame); frame = 0; };

  /** Turns the mountain towards `to` (-1 to 1: as far as it goes, either way). It eases there. */
  function turn(to) {
    if (calm) return;
    aim = clamp(to, -1, 1) * TURN;
    wake();
  }

  // The skier: down the middle of the run in long turns, quicker where it is steeper, and into the air off a jump.
  function ski(id, done) {
    const run = runs.find((r) => r.id === id);
    if (!run || calm) return false;
    const pts = run.path, n = pts.length - 1, jump = run.features.find((f) => f.kind === 'jump');
    // How long each step of the run takes: the steeper, the quicker.
    const pace = [0];
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[i + 1], fall = Math.max(0, a[2] - b[2]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1); pace.push(pace[i] + 1 / (0.34 + fall)); }
    skiing = { run, pts, n, pace, jump, t0: performance.now(), ms: 3400 + run.length * 13, tail: [], done };
    root.dataset.skiing = id;
    wake();
    return true;
  }
  function stepSkier(now) {
    const s = skiing, p = clamp((now - s.t0) / s.ms, 0, 1), want = p * s.pace[s.n];
    let i = 1;
    while (i < s.n && s.pace[i] < want) i++;
    const t = clamp((i - 1 + (want - s.pace[i - 1]) / (s.pace[i] - s.pace[i - 1])) / s.n, s.run.start.far, s.run.finish.far);
    const carve = Math.sin(t * s.run.length / 6.2) * 0.5 * s.run.half * Math.min(1, (t - s.run.start.far) * 30, (s.run.finish.far - t) * 30);
    const air = s.jump && t > s.jump.at && t < s.jump.at + 0.07 ? Math.sin((t - s.jump.at) / 0.07 * Math.PI) * 0.03 : 0;
    s.tail.push(off(s.pts, t, carve, 0.006 + air));
    if (s.tail.length > 26) s.tail.shift();
    if (p >= 1) { const { done } = s; skiing = null; delete root.dataset.skiing; done?.(); }
  }

  function select(id) {
    for (const picture of [root, live]) {
      for (const group of picture.querySelectorAll('[data-stop]')) group.classList.toggle('on', group.dataset.stop === id);
      if (id) picture.dataset.on = id; else delete picture.dataset.on;
    }
  }

  const node = el('span', { class: mini ? 'sm-box mini' : 'sm-box', style: `--ar: ${(FRAME.wide / FRAME.high).toFixed(4)}` }, root, live, pinsBox);
  render();
  return { node, svg: root, select, ski, turn, wake, rest, pin, spots, runGroup: (id) => runNodes.get(id), peek: () => ({ yaw, running, ride, skiing: skiing?.run.id ?? null }) };
}

// ---- the card, and the full map it opens ----------------------------------------------------------------------------

const HASH = '#place/';
/** The place a page address asks for: "ski-resort" for index.html#place/ski-resort, or null. */
export const placeInHash = (hash = location.hash) => (hash.startsWith(HASH) ? decodeURIComponent(hash.slice(HASH.length)) : null);

/**
 * `link` is the card's picture: a link to #place/<id>. It gets the quiet map, and opens the full one.
 * `place` is the entry in data/places.json; `data` is data/ski.json.
 */
export function mountSkiPlace({ link, place, data }) {
  const root = document.documentElement, address = `${HASH}${place.id}`;

  // ---- the card ----
  const small = drawMap(data, { mini: true });
  link.prepend(small.node);
  link.dataset.map = 'ready';
  // Only the chairs move, and only while the card is on screen.
  if (!calm && 'IntersectionObserver' in window) new IntersectionObserver((entries) => { if (entries.at(-1).isIntersecting && !isOpen()) small.wake(); else small.rest(); }, { rootMargin: '10% 0px' }).observe(link);

  // ---- the full map, made the first time it is asked for ----
  let layer = null, sheet = null, scrim = null, big = null, title = null, detail = null, scroller = null, stage = null;
  let opener = null, pushed = false, inerted = [], chosen = null;
  const buttons = new Map(), badges = new Map();
  const isOpen = () => layer?.dataset.open === 'true';
  const isSheet = () => getComputedStyle(sheet).getPropertyValue('--sheet').trim() === '1';

  const stops = [
    ...data.runs.map((run) => ({ id: run.id, kind: 'run', name: run.name, mark: run.symbol, tint: light(run.color), about: run.about, on: run.on, run,
      tag: run.level, facts: [['Length', `${run.length} blocks`], ['Drop', `${run.drop} blocks`], [run.steady ? 'Slope' : 'Steepest', `${run.pitch}°`], ['Width', `${run.wide} blocks`]] })),
    { id: 'lift', kind: 'lift', name: data.lift.name, mark: '↑', tag: 'The way up', about: data.lift.about, on: data.lift.on, facts: [['Length', `${data.lift.length} blocks`], ['Ride', `${data.lift.seconds} seconds`]] },
    { id: 'foot', kind: 'foot', name: data.foot.name, mark: '⌂', tag: 'The bottom', about: data.foot.about, on: data.foot.on, facts: [] },
    { id: 'summit', kind: 'summit', name: data.summit.name, mark: '▲', tag: 'The top', about: data.summit.about, on: data.summit.on, facts: [['Height', `${data.mountain.drop} blocks above the lodge`]] },
    // What is under the mountain: the boss's cavern, which has a view of its own (js/inside.js) that the link opens.
    ...(data.hollow ? [{ id: 'hollow', kind: 'hollow', name: data.hollow.name, mark: '◆', tint: '#ff8fe0', tag: data.hollow.tag, about: data.hollow.about, on: data.hollow.on, link: data.hollow.link,
      facts: [['Depth', `${data.hollow.deep} blocks`], ['Cavern', `${data.hollow.wide} blocks across`], ['The chute', `${data.hollow.drop} blocks down`]] }] : []),
  ];
  const byId = new Map(stops.map((stop) => [stop.id, stop]));

  function make() {
    title = el('h2', { id: 'ski-title', tabindex: '-1' }, place.name);
    const shut = el('button', { class: 'ski-x', type: 'button' }, el('span', { class: 'sr' }, 'Close the trail map'), el('i', { 'aria-hidden': 'true' }), el('i', { 'aria-hidden': 'true' }));
    const top = el('header', { class: 'ski-top' }, el('span', { class: 'ski-grab', 'aria-hidden': 'true' }), el('div', { class: 'ski-name' }, el('p', { class: 'how' }, 'Trail map'), title), shut);

    big = drawMap(data);
    for (const stop of stops) {
      const badge = el('button', { class: 'sm-badge', type: 'button', tabindex: '-1', 'aria-hidden': 'true', 'data-stop': stop.id, style: stop.tint ? `--c: ${stop.tint}` : null }, el('i', {}, stop.mark));
      big.pin(badge, big.spots[stop.id]);
      badges.set(stop.id, badge);
    }
    const hint = el('p', { class: 'ski-hint', 'aria-hidden': 'true' }, calm ? 'Tap a run, the lift or the lodge' : 'Tap a run. Drag to look round the mountain.');
    const north = el('span', { class: 'ski-north', 'aria-hidden': 'true' }, 'N');
    stage = el('div', { class: 'ski-stage', role: 'group', 'aria-label': `Trail map of the ${place.name}, seen from the lodge side: north is at the top. Choose a run, the lift, the lodge, the summit or the Hollow under the mountain from the list for what is there.` }, big.node, north, hint);

    const list = el('ul', { class: 'ski-stops' }, stops.map((stop) => {
      const button = el('button', { type: 'button', 'aria-pressed': 'false', 'data-stop': stop.id, style: stop.tint ? `--c: ${stop.tint}` : null },
        el('i', { 'aria-hidden': 'true' }, stop.mark), el('span', {}, stop.name), (stop.kind === 'run' || stop.kind === 'hollow') && el('small', {}, stop.tag));
      buttons.set(stop.id, button);
      return el('li', {}, button);
    }));

    detail = el('article', { class: 'ski-detail', 'aria-live': 'polite' });
    const how = el('section', { class: 'ski-how', 'aria-labelledby': 'ski-how-h' },
      el('h3', { id: 'ski-how-h' }, 'How skiing works'),
      el('ol', { class: 'ski-steps' }, data.how.map((step) => el('li', {}, el('b', {}, step.title), el('span', {}, step.text)))),
      el('ul', { class: 'ski-gear' }, data.gear.map((gear) => el('li', {}, el('b', {}, gear.name), el('span', {}, gear.about)))),
      el('p', { class: 'ski-warp' }, el('b', { class: 'cmd' }, data.warp), ' takes you there. Like every teleport, it asks you to stand still for five seconds first. ',
        el('a', { class: 'more', href: 'guide.html#cmd/warp' }, 'How warps work')));
    const words = el('div', { class: 'ski-words' }, detail, how);
    scroller = el('div', { class: 'ski-scroll' }, list, words);
    sheet = el('section', { class: 'ski-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ski-title', tabindex: '-1' }, top, stage, scroller);
    scrim = el('div', { class: 'ski-scrim' });
    layer = el('div', { class: 'ski-layer', 'data-ski-layer': true, hidden: true }, scrim, sheet);
    document.body.append(layer);
    fill(null);

    // -- what can be pressed --
    shut.addEventListener('click', () => close());
    scrim.addEventListener('click', () => close());
    scrim.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
    for (const [id, button] of buttons) {
      button.addEventListener('click', () => choose(id, { send: true, from: 'list' }));
      button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') choose(id); });
    }
    for (const [id, badge] of badges) badge.addEventListener('click', () => choose(id, { send: true }));
    // The map itself: a press on a run, the lift, the lodge or the summit chooses it; the pointer over one shows it.
    const under = (event) => event.target.closest?.('[data-hit]')?.dataset.hit ?? null;
    big.svg.addEventListener('click', (event) => { const id = under(event); if (id && !dragged()) choose(id, { send: true }); });
    big.svg.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse' && !drag) { const id = under(event); if (id) choose(id); } });
    mountTurn();
    mountPull(top);
    document.addEventListener('keydown', onKey);
  }

  /** Shows what a stop is. `send`: it was pressed, not just pointed at, so a run gets its skier. */
  function choose(id, { send = false, from = null } = {}) {
    const stop = id ? byId.get(id) : null;
    if (stop === chosen && !send) return;
    const fresh = stop !== chosen;
    chosen = stop;
    big.select(stop?.id ?? null);
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === stop?.id));
    for (const [key, badge] of badges) badge.classList.toggle('on', key === stop?.id);
    if (fresh) fill(stop);
    if (stop?.kind === 'run' && send) sendSkier(stop);
    // On a phone the words are under the map: chosen on the map, they are brought back to their top.
    if (send && from !== 'list' && fresh && scroller.scrollTop > 0) scroller.scrollTo({ top: 0, behavior: calm ? 'instant' : 'smooth' });
  }
  /** The words for a stop; for none, what the resort is. */
  function words(stop) {
    if (!stop) {
      const longest = data.runs.reduce((a, b) => (b.length > a.length ? b : a));
      return [
        el('p', { class: 'ski-intro' }, place.tagline),
        el('dl', { class: 'ski-facts' }, [['Top to bottom', `${data.mountain.drop} blocks`], ['Longest run', `${longest.length} blocks`], ['Lift ride', `${data.lift.seconds} seconds`]].map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
        el('p', { class: 'ski-ask' }, 'Choose a run, the lift, the lodge or the summit.')];
    }
    const again = stop.kind === 'run' && !calm && el('button', { class: 'btn quiet ski-send', type: 'button', 'data-send': stop.id }, 'Send a skier down');
    if (again) again.addEventListener('click', () => sendSkier(stop));
    return [
      el('p', { class: 'how ski-tag', style: stop.tint ? `--c: ${stop.tint}` : null }, (stop.kind === 'run' || stop.kind === 'hollow') && el('i', { 'aria-hidden': 'true' }, stop.mark), stop.tag),
      el('h3', {}, stop.name),
      stop.facts.length > 0 && el('dl', { class: 'ski-facts' }, stop.facts.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
      el('p', { class: 'ski-about' }, stop.about),
      el('ul', { class: 'ski-on' }, stop.on.map((text) => el('li', {}, text))),
      // A stop that is a place of its own: the way to its view. (The address changes, this map closes, that opens.)
      stop.link && el('p', { class: 'ski-go' }, el('a', { class: 'btn quiet', href: stop.link.href, 'data-go': stop.id }, stop.link.text)),
      again].filter(Boolean);
  }
  function fill(stop) {
    detail.replaceChildren(...words(stop));
    if (stop) detail.dataset.stop = stop.id; else delete detail.dataset.stop;
    if (stop && !calm) detail.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: EASE });
  }
  /**
   * Where the words are a pane of their own, room is kept for the longest description: nothing below it moves as
   * runs are pointed at. All of them are set out of sight at once and measured in one go.
   */
  function reserve() {
    detail.style.minHeight = '';
    if (!layer || layer.hidden || getComputedStyle(scroller).display !== 'contents') return;
    const sizer = el('div', { class: 'ski-sizer', 'aria-hidden': 'true' }, [null, ...stops].map((stop) => el('div', { class: 'ski-detail' }, words(stop))));
    detail.after(sizer);
    const tallest = Math.max(...[...sizer.children].map((node) => node.offsetHeight));
    sizer.remove();
    detail.style.minHeight = `${tallest}px`;
  }
  function sendSkier(stop) {
    const button = detail.querySelector('[data-send]');
    if (!big.ski(stop.id, () => { if (button?.isConnected) button.textContent = 'Send another'; })) return;
    if (button) button.textContent = 'On the way down';
  }

  // Turning the mountain: the pointer over the map leans it; a finger (or a held mouse) dragged across it turns it,
  // and it settles back when let go. Up and down still scrolls the sheet.
  let drag = null, lastDrag = -1000;
  const dragged = () => performance.now() - lastDrag < 300;
  function mountTurn() {
    if (calm) return;
    const box = () => stage.getBoundingClientRect();
    stage.addEventListener('pointerdown', (event) => { if (event.pointerType === 'mouse' && event.button !== 0) return; drag = { id: event.pointerId, x: event.clientX, moved: false }; });
    stage.addEventListener('pointermove', (event) => {
      const b = box();
      if (drag && event.pointerId === drag.id) {
        const dx = event.clientX - drag.x;
        if (!drag.moved && Math.abs(dx) < 8) return;
        drag.moved = true;
        stage.classList.add('turning');
        big.turn(-dx / (b.width * 0.42));
      } else if (!drag && event.pointerType === 'mouse') big.turn(((event.clientX - b.left) / b.width * 2 - 1) * -0.45);
    });
    const drop = (event) => {
      if (drag && event.pointerId === drag.id) { if (drag.moved) lastDrag = performance.now(); drag = null; stage.classList.remove('turning'); big.turn(0); }
    };
    for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, drop);
    stage.addEventListener('pointerleave', (event) => { if (!drag && event.pointerType === 'mouse') big.turn(0); });
  }

  // On a phone the sheet can be pulled down by its top to put it away.
  function mountPull(top) {
    let pull = null;
    top.addEventListener('pointerdown', (event) => {
      if (!isSheet() || event.target.closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
      pull = { id: event.pointerId, y: event.clientY, by: 0 };
      try { top.setPointerCapture(event.pointerId); } catch { /* a finger that has already gone */ }
    });
    top.addEventListener('pointermove', (event) => { if (pull && event.pointerId === pull.id) { pull.by = Math.max(0, event.clientY - pull.y); sheet.style.transform = `translateY(${pull.by}px)`; } });
    const drop = (event) => {
      if (!pull || event.pointerId !== pull.id) return;
      const by = pull.by;
      pull = null;
      sheet.style.transform = '';
      if (by > 90) close({ pulled: by });
      else if (by > 0 && !calm) sheet.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
    };
    top.addEventListener('pointerup', drop);
    top.addEventListener('pointercancel', drop);
  }

  function onKey(event) {
    if (!isOpen()) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    const tabStops = [...sheet.querySelectorAll('button, [href], [tabindex="0"]')].filter((node) => node.tabIndex >= 0 && node.getClientRects().length > 0), first = tabStops[0], end = tabStops.at(-1), at = document.activeElement;
    if (!tabStops.includes(at)) { event.preventDefault(); (event.shiftKey ? end : first).focus(); }
    else if (event.shiftKey && at === first) { event.preventDefault(); end.focus(); }
    else if (!event.shiftKey && at === end) { event.preventDefault(); first.focus(); }
  }

  // ---- opening and closing ----

  function open({ push = true, instant = false, from = null } = {}) {
    if (isOpen()) return;
    if (!layer) make();
    opener = from ?? link;
    choose(null);
    scroller.scrollTop = 0;
    const words = sheet.querySelector('.ski-words');
    if (words) words.scrollTop = 0;
    // The page keeps its width when its scrollbar goes.
    const bar = innerWidth - root.clientWidth;
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
    layer.hidden = false;
    layer.dataset.open = 'true';
    root.classList.add('ski-open');
    inerted = [...document.body.children].filter((node) => node !== layer && !node.hasAttribute('inert') && !node.matches('script, style, link'));
    for (const node of inerted) node.setAttribute('inert', '');
    if (location.hash !== address) {
      try { if (push) { history.pushState({ ...(history.state ?? {}), zcPlace: place.id }, '', address); pushed = true; } else history.replaceState(history.state, '', address); } catch { /* a page that may not touch its history still shows the map */ }
    }
    small.rest();
    big.wake();
    reserve();
    for (const a of [...sheet.getAnimations(), ...scrim.getAnimations()]) a.cancel();
    if (!calm && !instant) {
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease' });
      sheet.animate(isSheet() ? [{ transform: 'translateY(100%)' }, { transform: 'none' }] : [{ opacity: 0, transform: 'translateY(18px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: isSheet() ? 520 : 460, easing: EASE });
    }
    title.focus({ preventScroll: true });
  }

  /** `viaHistory`: the browser has already stepped back. `pulled`: how far down a finger has drawn the sheet. */
  function close({ viaHistory = false, pulled = 0 } = {}) {
    if (!isOpen()) return;
    layer.dataset.open = 'closing';
    root.classList.remove('ski-open');
    document.body.style.paddingRight = '';
    for (const node of inerted) node.removeAttribute('inert');
    inerted = [];
    big.rest();
    const back = opener;
    opener = null;
    const refocus = () => {
      if (isOpen()) return;
      const at = document.activeElement;
      if (back?.isConnected && (!at || at === document.body || layer.contains(at))) back.focus({ preventScroll: true });
    };
    if (!viaHistory && pushed) {
      // The browser steps back over the map's address; it may drop the focus as it does, so the focus goes back twice.
      pushed = false;
      const late = () => { removeEventListener('popstate', late); setTimeout(refocus, 0); };
      addEventListener('popstate', late);
      setTimeout(late, 400);
      refocus();
      history.back();
    } else {
      // Opened from its address (a link from another page): there is no step to go back over. The address becomes the section's.
      if (!viaHistory) { try { history.replaceState(history.state, '', '#places'); } catch { /* as it was */ } }
      pushed = false;
      refocus();
      if (viaHistory) setTimeout(refocus, 0);
    }
    const done = () => { if (layer.dataset.open === 'closing') { delete layer.dataset.open; layer.hidden = true; if (!calm) small.wake(); } };
    if (calm) done();
    else {
      scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease', fill: 'forwards' });
      const out = isSheet() ? [{ transform: `translateY(${pulled}px)` }, { transform: 'translateY(100%)' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(14px) scale(.985)' }];
      sheet.animate(out, { duration: 240, easing: 'cubic-bezier(.5, 0, .9, .45)', fill: 'forwards' }).finished.then(done, done);
    }
  }

  /** The address changed under the page (Back, Forward, a link): the map follows it. */
  function follow() {
    if (placeInHash() === place.id) { if (!isOpen()) open({ push: false }); } else if (isOpen()) close({ viaHistory: true });
  }
  let wide = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; if (isOpen()) reserve(); } });
  addEventListener('zc:duo', () => { if (isOpen()) reserve(); });
  document.fonts?.ready.then(() => { if (isOpen()) reserve(); });
  addEventListener('popstate', follow);
  addEventListener('hashchange', follow);

  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    open({ from: link });
  });
  // Arrived by its address: the map is simply there, over the card it belongs to.
  if (placeInHash() === place.id) open({ push: false, instant: true });

  return { open, close, isOpen, small, big: () => big };
}

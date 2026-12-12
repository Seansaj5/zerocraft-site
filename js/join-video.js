// "How to join ZeroCraft": a half-minute film made of the page itself, not a video file. It opens on the eclipse, then
// shows the plain Java Edition way on drawings of the screens (ours: no game art, no logo), with a cursor doing each
// thing and the words underneath. Put <div data-join-video></div> on a page with css/base.css, css/join-video.css and
// this script; it builds itself inside.
//
// Everything on screen is worked out from one number, the time, so playing, pausing and dragging the bar are the same
// code. It starts when it is scrolled to, rests when it is off screen, and with reduced motion it is a still list.
import { ADDRESS, DISCORD, LAUNCH, VERSION } from './config.js';
import { createEclipse } from './eclipse.js';

export const DURATION = 30;

// Where each part begins, and what is said. The bar is cut at these.
export const CHAPTERS = [
  { id: 'start', name: 'Start', at: 0, say: 'How to join ZeroCraft, on Java Edition.' },
  { id: 'whitelist', name: 'Whitelist', at: 2.6, say: 'First, get whitelisted: ask in the Discord and give your Java username.' },
  { id: 'open', name: 'Open the game', at: 8.8, say: `Open Minecraft Java Edition ${VERSION}.` },
  { id: 'multiplayer', name: 'Multiplayer', at: 12.3, say: 'Choose Multiplayer.' },
  { id: 'add', name: 'Add Server', at: 14.5, say: 'Choose Add Server.' },
  { id: 'address', name: 'Address', at: 16.8, say: `Type ${ADDRESS} as the server address, then press Done.` },
  { id: 'join', name: 'Join', at: 22.3, say: 'Pick the server and press Join Server.' },
  { id: 'in', name: 'You are in', at: 27.2, say: 'You are in. Type /menu to get started.' },
];
// Said in the middle of a chapter.
const ASIDES = [{ at: 24.7, to: 27.2, say: 'Say Yes to the server’s resource pack. It is required.' }];

// Which drawing is up, from when to when. The eclipse (card) opens and closes.
const SCENES = [
  ['intro', 0, 2.6], ['discord', 2.6, 8.8], ['launcher', 8.8, 12.3], ['title', 12.3, 14.5], ['servers', 14.5, 16.8],
  ['add', 16.8, 22.3], ['list', 22.3, 24.7], ['pack', 24.7, 27.2], ['end', 27.2, DURATION],
];
// The cursor: what it presses and when. `quiet` moves without pressing.
export const CLICKS = [
  { at: 3.3, on: 'message' }, { at: 6.0, on: 'send' },
  { at: 9.5, on: 'version' }, { at: 10.5, on: 'pick' }, { at: 11.6, on: 'play' },
  { at: 13.6, on: 'multiplayer' },
  { at: 15.9, on: 'add' },
  { at: 17.5, on: 'name' }, { at: 18.8, on: 'address' }, { at: 21.6, on: 'done' },
  { at: 23.2, on: 'entry' }, { at: 24.1, on: 'joinserver' },
  { at: 26.1, on: 'yes' },
];
const TRAVEL = 0.6;          // seconds the cursor takes to get somewhere
const PRESS = 0.22;          // how long a press shows
const FADE = 0.3;            // one drawing giving way to the next
const MESSAGE = 'Can I be whitelisted? My Java username is YourName.';
const HEIGHT = 320;          // the drawings are laid out this tall, then scaled to the screen
const NARROWEST = 300;       // and between these two widths, as the screen is shaped
const WIDEST = 440;

// The quiet settings of the eclipse: dim, little bloom, no grain.
const ECLIPSE = { colors: ['#8000ff', '#ff5fd2'], backgroundColor: '#020106', size: 0.37, intensity: 0.22, bloom: 0.05, ambient: 0.08, corona: 0.65, rim: 0.6, grain: 0, wobble: 0.02 };

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const out = (k) => 1 - (1 - k) ** 3;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const chapterAt = (t) => CHAPTERS.reduce((found, c, i) => (t >= c.at ? i : found), 0);
export const captionAt = (t) => ASIDES.find((a) => t >= a.at && t < a.to)?.say ?? CHAPTERS[chapterAt(t)].say;

const ICONS = {
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  pause: '<path d="M7 5.5h3.5v13H7zM13.5 5.5H17v13h-3.5z"/>',
  replay: '<path d="M12 5a7 7 0 1 1-6.700 9h2.100A5 5 0 1 0 12 7c-1.400 0-2.600.55-3.500 1.450L11 11H5V5l2.100 2.100A7 7 0 0 1 12 5z"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// ---- the drawings --------------------------------------------------------------------------------------------------

const win = (title, body) => `<div class="jv-win"><p class="jv-bar">${title}</p><div class="jv-body">${body}</div></div>`;
const button = (name, words, more = '') => `<span class="jv-key ${more}" ${name ? `data-t="${name}"` : ''}>${words}</span>`;

const drawings = () => ({
  intro: '<p class="jv-title"><span>How to join</span> <span>ZeroCraft</span></p><p class="jv-under">Java Edition ' + VERSION + '</p>',
  discord: win('ZeroCraft Discord', `
    <div class="jv-talk">
      <p class="jv-say mine" data-p="mine"><b>You</b>${MESSAGE}</p>
      <p class="jv-say" data-p="reply"><b>Staff</b>You are on the whitelist.</p>
    </div>
    <div class="jv-write"><span class="jv-field" data-t="message"><span data-p="draft"></span><i data-p="caret-message"></i><em data-p="hint">Message</em></span>${button('send', 'Send')}</div>`),
  launcher: win('Minecraft Launcher', `
    <p class="jv-head">Java Edition</p>
    <p class="jv-label">Version</p>
    <div class="jv-pick">
      <span class="jv-field jv-select" data-t="version"><span data-p="chosen">Latest release</span><svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5 6 6.500l5-5"/></svg></span>
      <span class="jv-list" data-p="list"><span>Latest release</span><span data-t="pick">${VERSION}</span></span>
    </div>
    ${button('play', 'Play', 'go wide')}`),
  title: win(`Java Edition ${VERSION}`, `
    <div class="jv-menu">${button('', 'Singleplayer', 'wide')}${button('multiplayer', 'Multiplayer', 'wide')}${button('', 'Options', 'wide')}${button('', 'Quit Game', 'wide')}</div>`),
  servers: win('Multiplayer', `
    <div class="jv-servers"><p class="jv-none">No servers yet</p></div>
    <div class="jv-row">${button('', 'Back')}${button('add', 'Add Server')}</div>`),
  add: win('Add Server', `
    <p class="jv-label">Server name</p>
    <span class="jv-field" data-t="name"><span data-p="name">Minecraft Server</span><i data-p="caret-name"></i></span>
    <p class="jv-label">Server address</p>
    <span class="jv-field" data-t="address"><span data-p="address"></span><i data-p="caret-address"></i></span>
    <div class="jv-row">${button('', 'Cancel')}${button('done', 'Done', 'go')}</div>`),
  list: win('Multiplayer', `
    <div class="jv-servers"><span class="jv-entry" data-t="entry" data-p="entry"><b>ZeroCraft</b><span>${ADDRESS}</span></span></div>
    <div class="jv-row">${button('', 'Back')}${button('joinserver', 'Join Server', 'go')}</div>`),
  pack: win('Server resource pack', `
    <p class="jv-ask">This server requires a resource pack.</p>
    <p class="jv-note">Saying yes downloads it.</p>
    <div class="jv-row">${button('', 'No')}${button('yes', 'Yes', 'go')}</div>`),
  end: `<p class="jv-title"><span>You are in.</span></p><p class="jv-under">${ADDRESS}</p>${Date.now() < Date.parse(LAUNCH) ? '<p class="jv-opens">Opens Friday 18 December, 3:30 PM EST</p>' : ''}`,
});

// ---- the player ----------------------------------------------------------------------------------------------------

const CARDS = new Set(['intro', 'end']);   // words on the eclipse; the rest are windows

export function mountJoinVideo(root) {
  if (!root || root.zcVideo) return root?.zcVideo;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let player = null;
  const api = { get mode() { return player ? 'player' : 'still'; } };
  root.zcVideo = api;

  const build = () => {
    player?.destroy();
    player = null;
    root.classList.add('jv');
    root.classList.toggle('jv-still', still.matches);
    if (still.matches) { root.replaceChildren(...steps()); return; }
    player = makePlayer(root);
    Object.assign(api, player.api);
  };
  still.addEventListener?.('change', build);
  build();
  return api;
}

/** The same steps as words: what reduced motion shows, and what a screen reader is read beside the film. */
function steps(plain = false) {
  const title = document.createElement('p');
  title.className = 'jv-steps-h';
  title.textContent = 'How to join ZeroCraft';
  const list = document.createElement('ol');
  list.className = 'jv-steps';
  const said = [
    CHAPTERS[1].say, CHAPTERS[2].say, CHAPTERS[3].say, CHAPTERS[4].say, CHAPTERS[5].say, CHAPTERS[6].say, ASIDES[0].say, CHAPTERS[7].say,
  ];
  said.forEach((words, i) => {
    const item = document.createElement('li');
    item.innerHTML = `<span class="jv-n" aria-hidden="true">${i + 1}</span><p></p>`;
    item.lastChild.textContent = words;
    if (i === 0 && !plain) {
      const link = document.createElement('a');
      link.className = 'btn quiet';
      link.href = DISCORD;
      link.rel = 'noopener';
      link.textContent = 'Join the Discord';
      item.lastChild.after(link);
    }
    list.append(item);
  });
  return [title, list];
}

function makePlayer(root) {
  const scenes = drawings();
  root.innerHTML = `
    <div class="jv-stage">
      <div class="jv-sky" aria-hidden="true"></div>
      <div class="jv-world" aria-hidden="true">
        ${SCENES.map(([id]) => `<div class="jv-scene ${CARDS.has(id) ? 'jv-card' : ''}" data-scene="${id}">${scenes[id]}</div>`).join('')}
        <svg class="jv-cursor" viewBox="0 0 18 26"><path d="M1.5 1.500v19l5-4.500 3.500 8 3.800-1.700-3.500-7.800H17z"/></svg>
      </div>
    </div>
    <div class="jv-side">
      <p class="jv-caption" data-caption></p>
      <div class="jv-controls">
        <div class="jv-track" role="slider" tabindex="0" aria-label="Position in the video" aria-valuemin="0" aria-valuemax="${DURATION}" aria-valuenow="0">
          ${CHAPTERS.map((c, i) => `<span class="jv-seg" title="${c.name}" style="flex-grow: ${((CHAPTERS[i + 1]?.at ?? DURATION) - c.at).toFixed(2)}"><i></i></span>`).join('')}
          <b class="jv-thumb"></b>
        </div>
        <div class="jv-buttons">
          <button class="btn quiet jv-btn" type="button" data-play aria-label="Play">${icon('play')}</button>
          <button class="btn quiet jv-btn" type="button" data-replay aria-label="Play from the start">${icon('replay')}</button>
          <span class="jv-chapter" data-chapter></span>
          <span class="jv-time" data-time></span>
        </div>
      </div>
      <ol class="jv-chapters" aria-label="Chapters">${CHAPTERS.map((c) => `<li><button type="button" data-at="${c.at}"><span>${c.name}</span><span>${clock(c.at)}</span></button></li>`).join('')}</ol>
    </div>
    <div class="sr"></div>`;
  const $ = (sel) => root.querySelector(sel), $$ = (sel) => [...root.querySelectorAll(sel)];
  $('.sr').append(...steps(true));

  const stage = $('.jv-stage'), sky = $('.jv-sky'), world = $('.jv-world'), cursor = $('.jv-cursor'), track = $('.jv-track'), thumb = $('.jv-thumb');
  const caption = $('[data-caption]'), chapterName = $('[data-chapter]'), time = $('[data-time]'), playButton = $('[data-play]');
  const fills = $$('.jv-seg i'), chapterButtons = $$('.jv-chapters button');
  const layer = Object.fromEntries($$('[data-scene]').map((el) => [el.dataset.scene, el]));
  const target = Object.fromEntries($$('[data-t]').map((el) => [el.dataset.t, el]));
  const part = Object.fromEntries($$('[data-p]').map((el) => [el.dataset.p, el]));

  let eclipse = createEclipse(sky, ECLIPSE);

  let t = 0, playing = false, held = false, seen = false, frame = 0, last = 0, spots = {}, wide = 0;

  // Where the cursor goes for each thing, in the drawing's own measure (which scaling does not change).
  const spot = (name) => {
    if (spots[name]) return spots[name];
    const el = target[name];
    let x = 0, y = 0;
    for (let node = el; node && node !== world; node = node.offsetParent) { x += node.offsetLeft; y += node.offsetTop; }
    const along = el.classList.contains('jv-field') || el.classList.contains('jv-entry') ? 0.62 : 0.58;
    return (spots[name] = [x + el.offsetWidth * along, y + el.offsetHeight * 0.55]);
  };

  const fit = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    wide = Math.round(clamp((HEIGHT * w) / h, NARROWEST, WIDEST));
    const scale = Math.min((w * 0.94) / wide, (h * 0.94) / HEIGHT, 1.75);
    world.style.width = `${wide}px`;
    world.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(4)})`;
    spots = {};
  };

  const paint = () => {
    // The drawings: each fades up a little way as it takes over.
    for (const [id, from, to] of SCENES) {
      const el = layer[id];
      const inK = from === 0 ? 1 : out(clamp((t - from) / FADE)), outK = to === DURATION ? 1 : clamp((to - t) / FADE);
      const on = t >= from && (t < to || to === DURATION);
      const shown = on ? Math.min(inK, outK) : 0;
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
      el.style.opacity = shown.toFixed(3);
      el.style.transform = CARDS.has(id) ? '' : `translateY(${((1 - inK) * 10).toFixed(2)}px)`;
    }

    // The eclipse, only while a card is up: it lights slowly and stays dim.
    const opening = t < 2.6, closing = t >= 27.2;
    sky.style.opacity = (opening ? clamp((2.6 - t) / FADE) : clamp((t - 27.2) / 0.6)).toFixed(3);
    if (opening || closing) eclipse?.draw({ time: t, bloom: out(clamp(opening ? t / 1.8 : (t - 27.2) / 1.2)) });

    // The title rises out of it.
    for (const [id, from] of [['intro', 0.35], ['end', 27.35]]) {
      const [title, ...under] = layer[id].children;
      const k = out(clamp((t - from) / 0.9));
      title.style.opacity = k.toFixed(3);
      title.style.transform = `translateY(${((1 - k) * 28).toFixed(2)}px)`;
      under.forEach((el) => { el.style.opacity = out(clamp((t - from - 0.45) / 0.6)).toFixed(3); });
    }

    // Writing.
    const typed = (words, from, to) => words.slice(0, Math.round(words.length * clamp((t - from) / (to - from))));
    const sent = t >= 6.0;
    part.draft.textContent = sent ? '' : typed(MESSAGE, 3.5, 5.6);
    part.hint.hidden = !!part.draft.textContent || (t >= 3.3 && !sent);
    for (const [el, from] of [[part.mine, 6.05], [part.reply, 7.1]]) {
      const k = out(clamp((t - from) / 0.35));
      el.style.opacity = k.toFixed(3);
      el.style.transform = `translateY(${((1 - k) * 8).toFixed(2)}px)`;
    }
    part.chosen.textContent = t >= 10.5 ? VERSION : 'Latest release';
    part.list.style.visibility = t >= 9.55 && t < 10.8 ? '' : 'hidden';
    part.name.textContent = t < 17.5 ? 'Minecraft Server' : typed('ZeroCraft', 17.65, 18.25);
    part.address.textContent = typed(ADDRESS, 19.0, 20.9);
    part['caret-message'].hidden = !(t >= 3.3 && !sent);
    part['caret-name'].hidden = !(t >= 17.5 && t < 18.8);
    part['caret-address'].hidden = !(t >= 18.8 && t < 21.6);
    part.entry.classList.toggle('picked', t >= 23.2);

    // The cursor: at rest until the next thing is due, then it glides there.
    const rest = [wide * 0.8, HEIGHT * 0.9];
    let from = rest, to = rest, k = 1;
    for (const click of CLICKS) {
      if (t >= click.at) { from = to = spot(click.on); continue; }
      if (t > click.at - TRAVEL) { to = spot(click.on); k = ease((t - (click.at - TRAVEL)) / TRAVEL); }
      break;
    }
    const x = from[0] + (to[0] - from[0]) * k, y = from[1] + (to[1] - from[1]) * k;
    const pressed = CLICKS.find((c) => t >= c.at && t < c.at + PRESS);
    cursor.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${pressed ? 0.9 : 1})`;
    cursor.style.opacity = (t < 2.6 || t >= 27.2 ? 0 : clamp((t - 2.6) / FADE)).toFixed(3);
    for (const [name, el] of Object.entries(target)) el.classList.toggle('pressed', pressed?.on === name);

    // Under the stage.
    const chapter = chapterAt(t), words = captionAt(t);
    if (caption.textContent !== words) caption.textContent = words;
    chapterName.textContent = CHAPTERS[chapter].name;
    time.textContent = `${clock(t)} / ${clock(DURATION)}`;
    CHAPTERS.forEach((c, i) => { const end = CHAPTERS[i + 1]?.at ?? DURATION; fills[i].style.transform = `scaleX(${clamp((t - c.at) / (end - c.at)).toFixed(4)})`; });
    thumb.style.left = `${((t / DURATION) * 100).toFixed(3)}%`;
    track.setAttribute('aria-valuenow', String(Math.round(t)));
    track.setAttribute('aria-valuetext', `${clock(t)}, ${CHAPTERS[chapter].name}`);
    chapterButtons.forEach((b, i) => { if (i === chapter) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    root.dataset.part = CHAPTERS[chapter].id;
  };

  const face = () => {
    const what = playing ? 'pause' : 'play';
    playButton.innerHTML = icon(what);
    playButton.setAttribute('aria-label', playing ? 'Pause' : t >= DURATION ? 'Play again' : 'Play');
    root.dataset.playing = String(playing);
  };

  const tick = (now) => {
    frame = 0;
    if (!playing) return;
    if (last) t = Math.min(DURATION, t + Math.min(0.25, Math.max(0, (now - last) / 1000)));
    last = now;
    paint();
    if (t >= DURATION) { stop(); return; }
    frame = requestAnimationFrame(tick);
  };
  const run = () => {
    if (playing) return;
    if (t >= DURATION) t = 0;
    playing = true; last = 0; face();
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    playing = false;
    cancelAnimationFrame(frame);
    frame = 0;
    face();
  };
  // What the visitor asks for is remembered: a film they paused stays paused when they scroll back to it.
  const play = () => { held = false; run(); };
  const pause = () => { held = true; stop(); };
  const toggle = () => (playing ? pause() : play());
  const seek = (to) => { t = clamp(to, 0, DURATION); last = 0; paint(); face(); };

  playButton.addEventListener('click', toggle);
  $('[data-replay]').addEventListener('click', () => { seek(0); play(); });
  stage.addEventListener('click', toggle);
  chapterButtons.forEach((b) => b.addEventListener('click', () => { seek(Number(b.dataset.at) + 0.01); play(); }));

  let drag = null;
  const under = (event) => { const box = track.getBoundingClientRect(); return clamp((event.clientX - box.left) / box.width) * DURATION; };
  track.addEventListener('pointerdown', (event) => {
    if (event.button > 0) return;
    drag = { id: event.pointerId, was: playing };
    try { track.setPointerCapture(event.pointerId); } catch { /* a pointer that is already gone: the press still counts */ }
    stop();
    seek(under(event));
  });
  track.addEventListener('pointermove', (event) => { if (drag?.id === event.pointerId) seek(under(event)); });
  const letGo = (event) => {
    if (drag?.id !== event.pointerId) return;
    const { was } = drag;
    drag = null;
    if (was && t < DURATION) run();
  };
  track.addEventListener('pointerup', letGo);
  track.addEventListener('pointercancel', letGo);
  track.addEventListener('keydown', (event) => {
    const to = { ArrowLeft: t - 2, ArrowDown: t - 2, ArrowRight: t + 2, ArrowUp: t + 2, Home: 0, End: DURATION, PageDown: CHAPTERS[Math.max(0, chapterAt(t) - 1)].at, PageUp: CHAPTERS[chapterAt(t) + 1]?.at ?? DURATION }[event.key];
    if (to !== undefined) { event.preventDefault(); seek(to); } else if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); toggle(); }
  });

  // On screen: starts when half of it shows, rests when less than a quarter does.
  const watch = new IntersectionObserver(([entry]) => {
    // (A player taller than the window can never show half of itself, so a window half full of it counts too.)
    const share = Math.max(entry.intersectionRatio, entry.intersectionRect.height / (entry.rootBounds?.height || innerHeight));
    if (share >= 0.5) { if (!seen) { seen = true; if (!held && t < DURATION) run(); } } else if (share < 0.25) { seen = false; if (playing) stop(); }
  }, { threshold: [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 1] });
  watch.observe(stage);

  // An open foldable: the film on one screen and its words and controls on the other, so nothing lies on the hinge.
  const folded = matchMedia('(horizontal-viewport-segments: 2), (min-width: 600px) and (max-width: 720px) and (min-height: 560px)');
  const layout = () => {
    const box = root.getBoundingClientRect(), mid = document.documentElement.clientWidth / 2;
    const two = (folded.matches || document.documentElement.dataset.duo === 'inner') && mid - box.left >= 240 && box.right - mid >= 240;
    root.classList.toggle('jv-fold', two);
    if (two) root.style.setProperty('--jv-in', `${box.left.toFixed(2)}px`); else root.style.removeProperty('--jv-in');
    fit();
    paint();
  };
  const sized = new ResizeObserver(layout);
  sized.observe(root);
  sized.observe(stage);
  addEventListener('resize', layout);
  document.fonts?.ready.then(layout);
  layout();
  face();

  return {
    api: { play, pause, seek: (to) => { stop(); held = true; seek(to); }, state: () => ({ t, playing, chapter: CHAPTERS[chapterAt(t)].id }) },
    destroy() {
      stop();
      watch.disconnect();
      sized.disconnect();
      removeEventListener('resize', layout);
      eclipse?.destroy();
      eclipse = null;
    },
  };
}

for (const root of document.querySelectorAll('[data-join-video]')) mountJoinVideo(root);

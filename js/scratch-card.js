// A scratch-off over part of a page: the owner's "ScratchCard" component (React) in plain JS. The drawing is theirs,
// unchanged; only the React shell around it is replaced.
//
//   mountScratch(host, { label })   what was in `host` (the elements given by `take`) goes under the foil
//
// Scratch with the mouse or a finger; Enter or Space reveals it too. Fires "scratchreveal" when it opens.



const TAU = Math.PI * 2;
const FALL = 120;
const SIDE = 84;
const RISE = 48;
const SHARD_GRAVITY = 1700;
const CRUMBLE_MS = 2600;
const MAX_FLAKES = 420;
const EDGE_POINTS = 20;
const GRAVITY = 1500;
const REVEAL_MS = 720;
const RESTORE_MS = 620;
const SWEEP_MS = 2600;
const SWEEP_GAP = 5200;
const BAND_ANGLE = 0.36;
const SHIFT = 0.7;
const STOP_POSITIONS = [0, 0.18, 0.38, 0.55, 0.76, 1];
const FAMILY = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';

const FINISHES                                                                                                                = {
  silver: { stops: ["#AEB2BA", "#E6E8EC", "#C3C6CD", "#F4F5F7", "#B3B7BF", "#D9DCE1"], band: "cool", film: false, flakes: ["#F4F5F7", "#878B94"] },
  gold: { stops: ["#B48C45", "#EAD197", "#C6A15B", "#F5E3B0", "#A9843F", "#DDBD7A"], band: "warm", film: false, flakes: ["#F7E7BA", "#866630"] },
  holographic: { stops: ["#B6BAC4", "#ECEDF2", "#C8CBD4", "#F6F6F9", "#BABEC8", "#DEE0E7"], band: "spectral", film: true, flakes: ["#F6F6F9", "#959BA7"] },
  graphite: { stops: ["#2A2C31", "#4A4D55", "#33363C", "#585B64", "#25272B", "#41444B"], band: "soft", film: false, flakes: ["#73767F", "#202226"] },
};

const BANDS                                                        = {
  cool: [
    [0, "rgb(255 255 255 / 0)"],
    [0.36, "rgb(255 255 255 / 0.08)"],
    [0.5, "rgb(255 255 255 / 0.62)"],
    [0.64, "rgb(255 255 255 / 0.08)"],
    [1, "rgb(255 255 255 / 0)"],
  ],
  warm: [
    [0, "rgb(255 246 222 / 0)"],
    [0.36, "rgb(255 246 222 / 0.1)"],
    [0.5, "rgb(255 251 238 / 0.66)"],
    [0.64, "rgb(255 246 222 / 0.1)"],
    [1, "rgb(255 246 222 / 0)"],
  ],
  spectral: [
    [0, "rgb(255 170 215 / 0)"],
    [0.3, "rgb(255 170 215 / 0.2)"],
    [0.42, "rgb(255 218 176 / 0.34)"],
    [0.5, "rgb(255 255 255 / 0.6)"],
    [0.58, "rgb(164 228 255 / 0.36)"],
    [0.7, "rgb(172 255 214 / 0.2)"],
    [1, "rgb(172 255 214 / 0)"],
  ],
  soft: [
    [0, "rgb(255 255 255 / 0)"],
    [0.36, "rgb(255 255 255 / 0.04)"],
    [0.5, "rgb(255 255 255 / 0.32)"],
    [0.64, "rgb(255 255 255 / 0.04)"],
    [1, "rgb(255 255 255 / 0)"],
  ],
};

const FILM = ["#FF92CF", "#90D4FF", "#9EFFD2", "#FFF29C", "#FFB291", "#C79EFF", "#90D4FF"];

const clamp = (value        , min        , max        ) => Math.min(max, Math.max(min, value));

const finite = (value                    , fallback        ) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

const ease = (t        ) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const subscribeToMotion = (notify            ) => {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

const readMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const parse = (color        , probe                                 ) => {
  if (!probe) return null;
  probe.fillStyle = "#010203";
  probe.fillStyle = color;
  if (String(probe.fillStyle) === "#010203" && color.trim().toLowerCase() !== "#010203") return null;
  probe.clearRect(0, 0, 1, 1);
  probe.fillRect(0, 0, 1, 1);
  const pixel = probe.getImageData(0, 0, 1, 1).data;
  return [pixel[0], pixel[1], pixel[2], pixel[3] / 255];
};

const luminance = (rgba                 ) => {
  if (!rgba || rgba[3] < 0.5) return -1;
  const linear = (value        ) => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linear(rgba[0]) + 0.7152 * linear(rgba[1]) + 0.0722 * linear(rgba[2]);
};

const readBackdrop = (root             , probe                                 ) => {
  let node                 = root.parentElement;
  let view                = root.ownerDocument.defaultView;
  for (let hop = 0; hop < 4 && view; hop += 1) {
    while (node) {
      const value = luminance(parse(view.getComputedStyle(node).backgroundColor, probe));
      if (value >= 0) return value < 0.35;
      node = node.parentElement;
    }
    let frame                 = null;
    try {
      frame = view.frameElement;
    } catch {
      frame = null;
    }
    if (!frame) break;
    node = frame.parentElement;
    view = frame.ownerDocument.defaultView;
  }
  const doc = root.ownerDocument;
  const html = doc.documentElement;
  const own = doc.defaultView ?? window;
  if (html.classList.contains("dark")) return true;
  if (html.classList.contains("light")) return false;
  const scheme = own.getComputedStyle(html).colorScheme;
  if (scheme === "dark" || scheme === "light") return scheme === "dark";
  return own.matchMedia("(prefers-color-scheme: dark)").matches;
};

const mix = (a          , b          , t        ) =>
  `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)}, ${Math.round(a[1] + (b[1] - a[1]) * t)}, ${Math.round(a[2] + (b[2] - a[2]) * t)})`;

const resolvePalette = (finish               , foilColor                    , probe                                 )          => {
  const preset = FINISHES[finish] ?? FINISHES.silver;
  const custom = foilColor ? parse(foilColor, probe) : null;
  const white = Array(3).fill(255);
  const black = [0, 0, 0];
  let stops = preset.stops;
  let band = BANDS[preset.band];
  let flakes                       = [parse(preset.flakes[0], probe) ?? white, parse(preset.flakes[1], probe) ?? black];
  let film = preset.film;
  let darkFoil = finish === "graphite";
  if (custom) {
    stops = [mix(custom, black, 0.2), mix(custom, white, 0.2), mix(custom, black, 0.06), mix(custom, white, 0.34), mix(custom, black, 0.24), mix(custom, white, 0.12)];
    darkFoil = luminance(custom) < 0.18;
    band = darkFoil ? BANDS.soft : BANDS.cool;
    flakes = [parse(mix(custom, white, 0.6), probe) ?? white, parse(mix(custom, black, 0.4), probe) ?? black];
    film = false;
  }
  const shades = Array.from({ length: 8 }, (_, index) => mix(flakes[1], flakes[0], index / 7));
  return {
    stops,
    band,
    ink: darkFoil ? "rgb(255 255 255 / 0.96)" : "rgb(38 40 46 / 0.44)",
    glow: darkFoil ? "rgb(0 0 0 / 0.6)" : "rgb(255 255 255 / 0.62)",
    shades,
    film,
  };
};


const idleControl = { reveal: () => {}, reset: () => {}, repaint: () => {}, wake: () => {} };

const FASTEST = 2400;   // the quickest a scratch is taken to move, in pixels a second
const DEFAULTS = { take: null, label: 'Scratch to reveal', describe: 'Scratch to reveal. Press Enter to reveal.', finish: 'silver', foilColor: undefined, corner: 14, brushSize: 26, threshold: 0.45, flakes: true, shimmer: true, revealStyle: 'crumble' };

export function mountScratch(host, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const make = (tag, className) => Object.assign(document.createElement(tag), { className });
  const card = make('div', 'scratch'), content = make('div', 'scratch-content'), face = make('div', 'scratch-foil'), foilCanvas = make('canvas', ''), dustCanvas = make('canvas', 'scratch-dust');
  content.append(...(o.take ? host.querySelectorAll(o.take) : host.childNodes));
  face.tabIndex = 0;
  face.setAttribute('role', 'button');
  face.setAttribute('aria-label', o.describe);
  dustCanvas.setAttribute('aria-hidden', 'true');
  face.append(foilCanvas);
  card.append(content, face, dustCanvas);
  host.prepend(card);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rootRef = { current: card }, surfaceRef = { current: face }, foilRef = { current: foilCanvas }, dustRef = { current: dustCanvas }, contentRef = { current: content };
  const revealedRef = { current: false }, introRef = { current: false }, playedRef = { current: false }, controlRef = { current: idleControl };
  const lookRef = { current: { finish: o.finish, foilColor: o.foilColor, label: o.label, dark: true, corner: o.corner } };
  const settingsRef = { current: { brushSize: o.brushSize, threshold: o.threshold, flakes: o.flakes, shimmer: o.shimmer, trigger: 'press', resetDelay: 0, revealStyle: o.revealStyle } };
  const setEntered = () => {};
  const setRevealed = (open) => {
    content.inert = !open;
    face.tabIndex = open ? -1 : 0;
    face.setAttribute('aria-hidden', String(open));
    face.style.pointerEvents = open ? 'none' : '';
    card.classList.toggle('revealed', open);
    if (open) card.dispatchEvent(new CustomEvent('scratchreveal', { bubbles: true }));
  };
  setRevealed(false);

  const run = () => {
    const root = rootRef.current;
    const surface = surfaceRef.current;
    const foil = foilRef.current;
    const dust = dustRef.current;
    if (!root || !surface || !foil || !dust) return;
    const doc = root.ownerDocument;
    const viewport = doc.defaultView ?? window;
    const ctx = foil.getContext("2d");
    const dctx = dust.getContext("2d");
    const probe = doc.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const detail = doc.createElement("canvas");
    const layer = doc.createElement("canvas");
    const spare = doc.createElement("canvas");
    const tctx = detail.getContext("2d");
    const lctx = layer.getContext("2d");
    const sctx = spare.getContext("2d");
    if (!ctx || !dctx || !tctx || !lctx || !sctx) return;

    let cssW = 0;
    let cssH = 0;
    let dpr = 1;
    let W = 0;
    let H = 0;
    const gx = 64;
    let gy = 40;
    let grid = new Uint8Array(gx * gy).fill(1);
    let cleared = 0;
    let lastReport = -1;
    let stage                                                     = revealedRef.current ? "revealed" : "covered";
    let foilAlpha = revealedRef.current ? 0 : 1;
    let stageStart = 0;
    let palette = resolvePalette(lookRef.current.finish, lookRef.current.foilColor, probe);
    const particles          = [];
    let dustLive = false;
    const sheen = { pos: 0.5, vel: 0, glint: 0 };
    let sweepStart = -1;
    let sweepKind                            = "idle";
    let sweepTimer = 0;
    let resetTimer = 0;
    let hovering = false;
    let hoverU = 0.5;
    let pressing = false;
    let pointerId = -1;
    let last                                             = null;
    let origin                                  = null;
    let touchScratch = false;
    let shards          = [];
    const remains = doc.createElement("canvas");
    const remainsCtx = remains.getContext("2d");
    let entering = introRef.current && !reduced && !revealedRef.current && !playedRef.current;
    let dirty = true;
    let visible = false;
    let painted = false;
    let first = true;
    let raf = 0;
    let ticking = false;
    let lastTime = 0;
    let disposed = false;

    const clock = () => viewport.performance.now();

    const paintDetail = () => {
      detail.width = W;
      detail.height = H;
      const grain = tctx.createImageData(W, H);
      const data = grain.data;
      for (let p = 0; p < data.length; p += 4) {
        const tone = Math.random() > 0.5 ? 255 : 0;
        data[p] = tone;
        data[p + 1] = tone;
        data[p + 2] = tone;
        data[p + 3] = Math.random() * 7;
      }
      tctx.putImageData(grain, 0, 0);
      const streaks = Math.round((H / dpr) * 2.4);
      for (let i = 0; i < streaks; i += 1) {
        const y = Math.random() * H;
        const x0 = Math.random() * W * 1.1 - W * 0.05;
        const length = (0.12 + Math.random() * 0.6) * W;
        const alpha = 0.016 + Math.random() * 0.05;
        tctx.strokeStyle = Math.random() > 0.5 ? `rgb(255 255 255 / ${alpha})` : `rgb(0 0 0 / ${alpha * 0.7})`;
        tctx.lineWidth = dpr * (0.4 + Math.random() * 0.9);
        tctx.beginPath();
        tctx.moveTo(x0, y);
        tctx.lineTo(x0 + length, y + (Math.random() - 0.5) * dpr * 0.8);
        tctx.stroke();
      }
      const edge = tctx.createLinearGradient(0, 0, 0, H);
      edge.addColorStop(0, "rgb(255 255 255 / 0.5)");
      edge.addColorStop(0.5, "rgb(255 255 255 / 0)");
      edge.addColorStop(1, "rgb(0 0 0 / 0.14)");
      tctx.strokeStyle = edge;
      tctx.lineWidth = dpr;
      tctx.beginPath();
      const inset = dpr * 0.5;
      const round = Math.max(0, lookRef.current.corner * dpr - inset);
      if (typeof tctx.roundRect === "function") tctx.roundRect(inset, inset, W - inset * 2, H - inset * 2, round);
      else tctx.rect(inset, inset, W - inset * 2, H - inset * 2);
      tctx.stroke();
      const text = lookRef.current.label;
      if (text) {
        const size = Math.min(19, Math.max(15, cssW * 0.052)) * dpr;
        tctx.font = `600 ${size}px ${FAMILY}`;
        tctx.textAlign = "center";
        tctx.textBaseline = "middle";
        tctx.fillStyle = palette.glow;
        tctx.fillText(text, W / 2, H / 2 + dpr);
        tctx.fillStyle = palette.ink;
        tctx.fillText(text, W / 2, H / 2);
      }
    };

    const applyLayer = (preserve         ) => {
      if (preserve && painted) {
        spare.width = W;
        spare.height = H;
        sctx.drawImage(layer, 0, 0, W, H);
        layer.width = W;
        layer.height = H;
        lctx.drawImage(spare, 0, 0);
        spare.width = 1;
        spare.height = 1;
      } else {
        layer.width = W;
        layer.height = H;
        lctx.fillStyle = "#fff";
        lctx.fillRect(0, 0, W, H);
      }
      painted = true;
      dirty = true;
    };

    const regrid = () => {
      const nextY = Math.max(8, Math.round((gx * cssH) / Math.max(1, cssW)));
      if (nextY === gy) return;
      const next = new Uint8Array(gx * nextY);
      let count = 0;
      for (let r = 0; r < nextY; r += 1) {
        const source = Math.min(gy - 1, Math.floor((r / nextY) * gy));
        for (let c = 0; c < gx; c += 1) {
          next[r * gx + c] = grid[source * gx + c];
          if (!next[r * gx + c]) count += 1;
        }
      }
      grid = next;
      gy = nextY;
      cleared = count;
    };

    const mirrored = (target                          , from                  , to                  , colors          , positions          , offset        ) => {
      const dx = to[0] - from[0];
      const dy = to[1] - from[1];
      const g = target.createLinearGradient(from[0] + dx * (offset - 1), from[1] + dy * (offset - 1), from[0] + dx * (offset + 2), from[1] + dy * (offset + 2));
      colors.forEach((color, index) => {
        const p = positions[index] ?? index / Math.max(1, colors.length - 1);
        g.addColorStop(p / 3, color);
        g.addColorStop(1 / 3 + (1 - p) / 3, color);
        g.addColorStop(2 / 3 + p / 3, color);
      });
      return g;
    };

    const bandGradient = (target                          , pos        ) => {
      const dirX = Math.cos(BAND_ANGLE);
      const dirY = Math.sin(BAND_ANGLE);
      const span = W * Math.abs(dirX) + H * Math.abs(dirY);
      const cx = W / 2 + dirX * (pos - 0.5) * span;
      const cy = H / 2 + dirY * (pos - 0.5) * span;
      const half = span * 0.3;
      const g = target.createLinearGradient(cx - dirX * half, cy - dirY * half, cx + dirX * half, cy + dirY * half);
      palette.band.forEach(([offset, color]) => g.addColorStop(offset, color));
      return g;
    };

    const paintFoil = (target                          , alpha        , shadow         ) => {
      const shift = (sheen.pos - 0.5) * SHIFT;
      target.fillStyle = mirrored(target, [0, 0], [W, H * 0.7], palette.stops, STOP_POSITIONS, shift);
      target.fillRect(0, 0, W, H);
      if (palette.film) {
        target.globalCompositeOperation = "soft-light";
        target.globalAlpha = 0.85;
        target.fillStyle = mirrored(target, [0, H], [W, 0], FILM, [], -shift * 1.6);
        target.fillRect(0, 0, W, H);
        target.globalAlpha = 1;
        target.globalCompositeOperation = "source-over";
      }
      target.drawImage(detail, 0, 0);
      if (sheen.glint > 0.01) {
        target.globalAlpha = sheen.glint;
        target.fillStyle = bandGradient(target, sheen.pos);
        target.fillRect(0, 0, W, H);
      }
      target.globalCompositeOperation = "destination-in";
      target.globalAlpha = alpha;
      target.drawImage(layer, 0, 0);
      if (shadow && cleared > 0) {
        target.globalCompositeOperation = "destination-over";
        target.shadowColor = lookRef.current.dark ? "rgb(0 0 0 / 0.6)" : "rgb(24 24 32 / 0.3)";
        target.shadowBlur = 3 * dpr;
        target.shadowOffsetX = W + 0.6 * dpr;
        target.shadowOffsetY = 1.4 * dpr;
        target.drawImage(layer, -W, 0);
        target.shadowColor = "rgb(0 0 0 / 0)";
        target.shadowBlur = 0;
        target.shadowOffsetX = 0;
        target.shadowOffsetY = 0;
      }
      target.globalCompositeOperation = "source-over";
      target.globalAlpha = 1;
    };

    const drawFoil = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (!W || !H) return;
      if (shards.length) {
        if (remains.width === W && remains.height === H) ctx.drawImage(remains, 0, 0);
        return;
      }
      if (foilAlpha <= 0.001) return;
      paintFoil(ctx, foilAlpha, true);
    };

    const edgeFade = (x        , y        ) => {
      const below = y > cssH ? clamp(1 - (y - cssH) / FALL, 0, 1) : 1;
      const outside = x < 0 ? -x : x > cssW ? x - cssW : 0;
      return below * clamp(1 - outside / SIDE, 0, 1) * (y < 0 ? clamp(1 + y / RISE, 0, 1) : 1);
    };

    const drawShards = () => {
      for (const shard of shards) {
        if (!shard.loose) continue;
        const fade = edgeFade(shard.x, shard.y) * clamp(1 - (shard.life - 1.1) / 0.5, 0, 1);
        if (fade <= 0.01) continue;
        const face = Math.cos(shard.flip);
        const lift = shard.loose ? 1 + 0.07 * Math.sin(clamp(shard.life / 0.16, 0, 1) * Math.PI * 0.5) : 1;
        dctx.save();
        dctx.translate(shard.x, shard.y);
        dctx.rotate(shard.angle + shard.axis);
        dctx.scale(lift, lift * Math.max(0.06, Math.abs(face)));
        dctx.rotate(-shard.axis);
        dctx.globalAlpha = fade;
        dctx.beginPath();
        for (let k = 0; k < shard.points.length; k += 2) {
          if (k === 0) dctx.moveTo(shard.points[k], shard.points[k + 1]);
          else dctx.lineTo(shard.points[k], shard.points[k + 1]);
        }
        dctx.closePath();
        if (face >= 0) {
          dctx.drawImage(shard.sprite, shard.ox, shard.oy, shard.w, shard.h);
          const turn = 1 - Math.abs(face);
          if (turn > 0.02) {
            dctx.fillStyle = `rgb(0 0 0 / ${(turn * 0.38).toFixed(3)})`;
            dctx.fill();
          }
        } else {
          dctx.fillStyle = palette.shades[Math.round(clamp(0.15 + 0.35 * -face, 0, 1) * 7)];
          dctx.fill();
        }
        dctx.restore();
      }
    };

    const drawDust = () => {
      dctx.setTransform(1, 0, 0, 1, 0, 0);
      dctx.clearRect(0, 0, dust.width, dust.height);
      if (!particles.length && !shards.length) return;
      dctx.setTransform(dpr, 0, 0, dpr, SIDE * dpr, RISE * dpr);
      if (shards.length) drawShards();
      for (const flake of particles) {
        const fade = Math.pow(clamp(1 - flake.life / flake.max, 0, 1), 0.6) * edgeFade(flake.x, flake.y);
        if (fade <= 0.01) continue;
        const face = Math.cos(flake.flip);
        dctx.save();
        dctx.translate(flake.x, flake.y);
        dctx.rotate(flake.angle);
        dctx.scale(1, Math.max(0.12, Math.abs(face)));
        dctx.globalAlpha = fade;
        dctx.fillStyle = palette.shades[Math.round(clamp((face + 1) / 2, 0, 1) * 7)];
        dctx.beginPath();
        const s = flake.size;
        dctx.moveTo(flake.shape[0] * s, -flake.shape[1] * s);
        dctx.lineTo(flake.shape[2] * s, flake.shape[3] * s);
        dctx.lineTo(-flake.shape[4] * s, flake.shape[5] * s);
        dctx.lineTo(-flake.shape[6] * s, -flake.shape[7] * s);
        dctx.closePath();
        dctx.fill();
        dctx.restore();
      }
    };

    const spawn = (x        , y        , vx        , vy        , burst         ) => {
      if (!settingsRef.current.flakes || reduced || particles.length >= MAX_FLAKES) return;
      const long = 1.3 + Math.random() * 0.9;
      const thin = 0.35 + Math.random() * 0.35;
      const shape = [long * (0.7 + Math.random() * 0.3), thin, long * (0.6 + Math.random() * 0.4), thin * (0.6 + Math.random() * 0.5), long * (0.7 + Math.random() * 0.3), thin, long * (0.5 + Math.random() * 0.5), thin * (0.6 + Math.random() * 0.5)];
      particles.push({
        x: x + (Math.random() - 0.5) * 5,
        y: y + (Math.random() - 0.5) * 5,
        vx: vx * 0.1 + (Math.random() - 0.5) * (burst ? 120 : 50),
        vy: vy * 0.08 - (burst ? 40 + Math.random() * 130 : 20 + Math.random() * 70),
        angle: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 12,
        flip: Math.random() * TAU,
        flipSpeed: 9 + Math.random() * 16,
        size: 0.7 + Math.random() * 1.1,
        life: 0,
        max: 0.8 + Math.random() * 0.7,
        shape,
      });
    };

    const report = () => {
      const progress = cleared / (gx * gy);
      if (Math.abs(progress - lastReport) < 0.01 && progress < 1) return progress;
      lastReport = progress;
      settingsRef.current.onScratch?.(progress);
      return progress;
    };

    const stamp = (x        , y        , r        , vx        , vy        ) => {
      const X = x * dpr;
      const Y = y * dpr;
      const R = r * dpr;
      lctx.globalCompositeOperation = "destination-out";
      lctx.fillStyle = "#000";
      lctx.beginPath();
      const turn = Math.random() * TAU;
      for (let k = 0; k < EDGE_POINTS; k += 1) {
        const a = turn + (k / EDGE_POINTS) * TAU;
        const reach = R * (0.84 + Math.random() * 0.16);
        if (k === 0) lctx.moveTo(X + Math.cos(a) * reach, Y + Math.sin(a) * reach);
        else lctx.lineTo(X + Math.cos(a) * reach, Y + Math.sin(a) * reach);
      }
      lctx.closePath();
      lctx.fill();
      lctx.globalCompositeOperation = "source-over";
      dirty = true;
      const cw = cssW / gx;
      const ch = cssH / gy;
      const c0 = Math.max(0, Math.floor((x - r) / cw));
      const c1 = Math.min(gx - 1, Math.floor((x + r) / cw));
      const r0 = Math.max(0, Math.floor((y - r) / ch));
      const r1 = Math.min(gy - 1, Math.floor((y + r) / ch));
      for (let row = r0; row <= r1; row += 1) {
        for (let col = c0; col <= c1; col += 1) {
          const index = row * gx + col;
          if (!grid[index]) continue;
          const cx = (col + 0.5) * cw;
          const cy = (row + 0.5) * ch;
          if (Math.hypot(cx - x, cy - y) > r * 0.86) continue;
          grid[index] = 0;
          cleared += 1;
          if (Math.random() < 0.32) spawn(cx, cy, vx, vy, false);
        }
      }
    };

    const scratch = (point                                     ) => {
      if (stage !== "covered" || !cssW) return;
      const r = clamp(finite(settingsRef.current.brushSize, 22), 4, 90);
      let vx = 0;
      let vy = 0;
      if (last) {
        const dt = Math.max(1, point.t - last.t) / 1000;
        vx = clamp((point.x - last.x) / dt, -FASTEST, FASTEST);
        vy = clamp((point.y - last.y) / dt, -FASTEST, FASTEST);
        const distance = Math.hypot(point.x - last.x, point.y - last.y);
        const steps = Math.max(1, Math.ceil(distance / (r * 0.3)));
        for (let s = 1; s <= steps; s += 1) {
          const t = s / steps;
          stamp(last.x + (point.x - last.x) * t, last.y + (point.y - last.y) * t, r, vx, vy);
        }
      } else stamp(point.x, point.y, r, vx, vy);
      last = point;
      origin = { x: point.x, y: point.y };
      const progress = report();
      if (progress >= clamp(finite(settingsRef.current.threshold, 0.6), 0.05, 1)) reveal();
      wake();
    };

    const armSweep = (delay = SWEEP_GAP) => {
      viewport.clearTimeout(sweepTimer);
      sweepTimer = 0;
      if (!settingsRef.current.shimmer || reduced || stage !== "covered" || hovering || pressing || !visible || disposed) return;
      sweepTimer = viewport.setTimeout(() => {
        sweepTimer = 0;
        if (hovering || pressing || stage !== "covered" || !visible || doc.hidden) return;
        sweepKind = "idle";
        sweepStart = clock();
        wake();
      }, delay);
    };

    const crumble = () => {
      const snap = doc.createElement("canvas");
      snap.width = W;
      snap.height = H;
      const snapCtx = snap.getContext("2d");
      if (!snapCtx) return false;
      snapCtx.save();
      snapCtx.beginPath();
      const round = Math.max(0, lookRef.current.corner * dpr);
      if (typeof snapCtx.roundRect === "function") snapCtx.roundRect(0, 0, W, H, round);
      else snapCtx.rect(0, 0, W, H);
      snapCtx.clip();
      paintFoil(snapCtx, 1, false);
      snapCtx.restore();
      if (remainsCtx) {
        remains.width = W;
        remains.height = H;
        remainsCtx.drawImage(snap, 0, 0);
      }
      const cell = Math.min(40, Math.max(20, cssW / 12));
      const nx = Math.max(3, Math.round(cssW / cell));
      const ny = Math.max(2, Math.round(cssH / cell));
      const vx           = [];
      const vy           = [];
      for (let j = 0; j <= ny; j += 1) {
        for (let i = 0; i <= nx; i += 1) {
          const edgeX = i === 0 || i === nx;
          const edgeY = j === 0 || j === ny;
          vx.push((i / nx) * cssW + (edgeX ? 0 : (Math.random() - 0.5) * 0.62 * (cssW / nx)));
          vy.push((j / ny) * cssH + (edgeY ? 0 : (Math.random() - 0.5) * 0.62 * (cssH / ny)));
        }
      }
      const at = (i        , j        ) => j * (nx + 1) + i;
      const tear = (a        , b        , border         ) => {
        const mx = (vx[a] + vx[b]) / 2;
        const my = (vy[a] + vy[b]) / 2;
        if (border) return [mx, my];
        const ex = vx[b] - vx[a];
        const ey = vy[b] - vy[a];
        const length = Math.hypot(ex, ey) || 1;
        const bend = (Math.random() - 0.5) * 0.34 * length;
        return [mx + (-ey / length) * bend, my + (ex / length) * bend];
      };
      const across             = [];
      const down             = [];
      for (let j = 0; j <= ny; j += 1) for (let i = 0; i < nx; i += 1) across[j * nx + i] = tear(at(i, j), at(i + 1, j), j === 0 || j === ny);
      for (let j = 0; j < ny; j += 1) for (let i = 0; i <= nx; i += 1) down[j * (nx + 1) + i] = tear(at(i, j), at(i, j + 1), i === 0 || i === nx);
      const polygons             = [];
      for (let j = 0; j < ny; j += 1) {
        for (let i = 0; i < nx; i += 1) {
          const a = at(i, j);
          const b = at(i + 1, j);
          const c = at(i + 1, j + 1);
          const d = at(i, j + 1);
          const top = across[j * nx + i];
          const bottom = across[(j + 1) * nx + i];
          const left = down[j * (nx + 1) + i];
          const right = down[j * (nx + 1) + i + 1];
          polygons.push([vx[a], vy[a], top[0], top[1], vx[b], vy[b], right[0], right[1], vx[c], vy[c], bottom[0], bottom[1], vx[d], vy[d], left[0], left[1]]);
        }
      }
      const from = origin ?? { x: cssW / 2, y: cssH / 2 };
      const cw = cssW / gx;
      const ch = cssH / gy;
      shards = [];
      for (const polygon of polygons) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let sumX = 0;
        let sumY = 0;
        const n = polygon.length / 2;
        for (let k = 0; k < polygon.length; k += 2) {
          minX = Math.min(minX, polygon[k]);
          maxX = Math.max(maxX, polygon[k]);
          minY = Math.min(minY, polygon[k + 1]);
          maxY = Math.max(maxY, polygon[k + 1]);
          sumX += polygon[k];
          sumY += polygon[k + 1];
        }
        let covered = 0;
        for (let row = Math.max(0, Math.floor(minY / ch)); row <= Math.min(gy - 1, Math.floor(maxY / ch)); row += 1) {
          for (let col = Math.max(0, Math.floor(minX / cw)); col <= Math.min(gx - 1, Math.floor(maxX / cw)); col += 1) covered += grid[row * gx + col];
        }
        if (!covered) continue;
        const cx = sumX / n;
        const cy = sumY / n;
        const bw = maxX - minX + 2;
        const bh = maxY - minY + 2;
        const sprite = doc.createElement("canvas");
        sprite.width = Math.max(1, Math.ceil(bw * dpr));
        sprite.height = Math.max(1, Math.ceil(bh * dpr));
        const spriteCtx = sprite.getContext("2d");
        if (!spriteCtx) continue;
        spriteCtx.setTransform(dpr, 0, 0, dpr, (1 - minX) * dpr, (1 - minY) * dpr);
        spriteCtx.beginPath();
        for (let k = 0; k < polygon.length; k += 2) {
          if (k === 0) spriteCtx.moveTo(polygon[k], polygon[k + 1]);
          else spriteCtx.lineTo(polygon[k], polygon[k + 1]);
        }
        spriteCtx.closePath();
        spriteCtx.save();
        spriteCtx.clip();
        spriteCtx.setTransform(1, 0, 0, 1, (1 - minX) * dpr, (1 - minY) * dpr);
        spriteCtx.drawImage(snap, 0, 0);
        spriteCtx.restore();
        const points           = [];
        for (let k = 0; k < polygon.length; k += 2) points.push(polygon[k] - cx, polygon[k + 1] - cy);
        const dx = cx - from.x;
        const dy = cy - from.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const push = 30 + Math.random() * 90;
        shards.push({
          sprite,
          points,
          ox: minX - 1 - cx,
          oy: minY - 1 - cy,
          w: bw,
          h: bh,
          x: cx,
          y: cy,
          vx: (dx / distance) * push + (Math.random() - 0.5) * 50,
          vy: -(40 + Math.random() * 110) + (dy / distance) * 40,
          angle: 0,
          spin: (Math.random() - 0.5) * 5,
          flip: 0,
          flipSpeed: (3 + Math.random() * 6) * (Math.random() < 0.5 ? -1 : 1),
          axis: Math.random() * Math.PI,
          phase: Math.random() * TAU,
          delay: distance * 1.25 + Math.random() * 90,
          life: 0,
          loose: false,
        });
      }
      return shards.length > 0;
    };

    const pop = () => {
      const content = contentRef.current;
      if (!content || typeof content.animate !== "function") return;
      content.animate(
        [
          { transform: "scale(0.955)", filter: "saturate(0.6)" },
          { transform: "scale(1.018)", filter: "saturate(1)", offset: 0.55 },
          { transform: "scale(1)" },
        ],
        { duration: 820, delay: 90, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
      );
    };

    const reveal = () => {
      if (stage === "revealing" || stage === "revealed") return;
      viewport.clearTimeout(sweepTimer);
      sweepTimer = 0;
      stage = "revealing";
      stageStart = clock();
      const shatter = !reduced && settingsRef.current.revealStyle !== "fade" && W > 0 && crumble();
      if (shatter) {
        sweepStart = -1;
        sheen.glint = 0;
        foilAlpha = 0;
        dirty = true;
        const remaining           = [];
        for (let i = 0; i < grid.length; i += 1) if (grid[i]) remaining.push(i);
        const picks = Math.min(70, remaining.length);
        for (let k = 0; k < picks; k += 1) {
          const index = remaining[Math.floor(Math.random() * remaining.length)];
          spawn(((index % gx) + 0.5) * (cssW / gx), (Math.floor(index / gx) + 0.5) * (cssH / gy), 0, 0, true);
        }
        pop();
        if (touchScratch && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(14);
      } else {
        sweepKind = "exit";
        sweepStart = reduced ? -1 : stageStart;
        const remaining           = [];
        for (let i = 0; i < grid.length; i += 1) if (grid[i]) remaining.push(i);
        const picks = Math.min(120, remaining.length);
        for (let k = 0; k < picks; k += 1) {
          const index = remaining[Math.floor(Math.random() * remaining.length)];
          spawn(((index % gx) + 0.5) * (cssW / gx), (Math.floor(index / gx) + 0.5) * (cssH / gy), 0, 0, true);
        }
        if (!reduced) pop();
      }
      revealedRef.current = true;
      setRevealed(true);
      settingsRef.current.onReveal?.();
      wake();
    };

    const reset = () => {
      viewport.clearTimeout(resetTimer);
      resetTimer = 0;
      grid.fill(1);
      cleared = 0;
      lastReport = -1;
      last = null;
      origin = null;
      shards = [];
      if (W && H) applyLayer(false);
      stage = reduced ? "covered" : "restoring";
      stageStart = clock();
      foilAlpha = reduced ? 1 : 0;
      sweepKind = "enter";
      sweepStart = reduced ? -1 : stageStart;
      revealedRef.current = false;
      setRevealed(false);
      settingsRef.current.onScratch?.(0);
      dirty = true;
      if (reduced) armSweep();
      wake();
    };

    const step = (time        , dt        ) => {
      let busy = false;
      if (stage === "revealing" && shards.length) {
        const elapsed = time - stageStart;
        for (let i = shards.length - 1; i >= 0; i -= 1) {
          const shard = shards[i];
          if (!shard.loose) {
            if (elapsed < shard.delay) continue;
            shard.loose = true;
            if (remainsCtx) {
              remainsCtx.save();
              remainsCtx.setTransform(dpr, 0, 0, dpr, shard.x * dpr, shard.y * dpr);
              remainsCtx.globalCompositeOperation = "destination-out";
              remainsCtx.beginPath();
              for (let k = 0; k < shard.points.length; k += 2) {
                if (k === 0) remainsCtx.moveTo(shard.points[k], shard.points[k + 1]);
                else remainsCtx.lineTo(shard.points[k], shard.points[k + 1]);
              }
              remainsCtx.closePath();
              remainsCtx.fill();
              remainsCtx.lineWidth = 0.6;
              remainsCtx.stroke();
              remainsCtx.restore();
            }
            dirty = true;
          }
          shard.life += dt;
          shard.vy += SHARD_GRAVITY * dt;
          shard.vy *= Math.exp(-0.9 * dt);
          shard.vx += Math.sin(shard.life * 9 + shard.phase) * 150 * dt;
          shard.vx *= Math.exp(-1.1 * dt);
          shard.x += shard.vx * dt;
          shard.y += shard.vy * dt;
          shard.angle += shard.spin * dt;
          shard.flip += shard.flipSpeed * dt;
          if (shard.y - Math.max(shard.w, shard.h) > cssH + FALL || shard.life > 1.6) shards.splice(i, 1);
        }
        if (!shards.length || elapsed > CRUMBLE_MS) {
          shards = [];
          remains.width = 1;
          remains.height = 1;
          dirty = true;
          stage = "revealed";
          foilAlpha = 0;
          const delay = finite(settingsRef.current.resetDelay, 0);
          if (delay > 0) resetTimer = viewport.setTimeout(reset, Math.max(400, delay));
        }
        busy = true;
      } else if (stage === "revealing") {
        const t = reduced ? 1 : clamp((time - stageStart) / REVEAL_MS, 0, 1);
        foilAlpha = 1 - ease(t);
        dirty = true;
        if (t >= 1) {
          stage = "revealed";
          foilAlpha = 0;
          const delay = finite(settingsRef.current.resetDelay, 0);
          if (delay > 0) resetTimer = viewport.setTimeout(reset, Math.max(400, delay));
        } else busy = true;
      } else if (stage === "restoring") {
        const t = clamp((time - stageStart) / RESTORE_MS, 0, 1);
        foilAlpha = ease(t);
        dirty = true;
        if (t >= 1) {
          stage = "covered";
          foilAlpha = 1;
          armSweep();
        } else busy = true;
      }
      if (sweepStart >= 0) {
        const duration = sweepKind === "idle" ? SWEEP_MS : sweepKind === "exit" ? REVEAL_MS : RESTORE_MS;
        const t = clamp((time - sweepStart) / duration, 0, 1);
        if (sweepKind === "idle") {
          sheen.pos = 0.5 + 0.36 * Math.sin(TAU * ease(t));
          sheen.glint = 0.7 * Math.pow(Math.sin(Math.PI * t), 1.2);
        } else if (sweepKind === "exit") {
          sheen.pos = 0.5 + 0.7 * ease(t);
          sheen.glint = Math.sin(Math.PI * t);
        } else {
          sheen.pos = 0.5 - 0.5 * (1 - ease(t));
          sheen.glint = 0.8 * Math.sin(Math.PI * t);
        }
        sheen.vel = 0;
        dirty = true;
        if (t >= 1) {
          sweepStart = -1;
          sheen.glint = 0;
          if (sweepKind !== "exit") armSweep();
        } else busy = true;
      } else {
        const target = hovering && stage === "covered" ? hoverU : 0.5;
        const goal = hovering && stage === "covered" ? 0.55 : 0;
        const accel = 90 * (target - sheen.pos) - 2 * Math.sqrt(90) * sheen.vel;
        sheen.vel += accel * dt;
        sheen.pos += sheen.vel * dt;
        sheen.glint += (goal - sheen.glint) * (1 - Math.exp(-dt * 6));
        if (Math.abs(target - sheen.pos) > 0.0008 || Math.abs(sheen.vel) > 0.002 || Math.abs(goal - sheen.glint) > 0.004) {
          busy = true;
          dirty = true;
        } else {
          sheen.pos = target;
          sheen.vel = 0;
          sheen.glint = goal;
        }
      }
      if (particles.length || shards.length) {
        for (let i = particles.length - 1; i >= 0; i -= 1) {
          const flake = particles[i];
          flake.vy += GRAVITY * dt;
          flake.vx *= Math.exp(-1.4 * dt);
          flake.vy *= Math.exp(-0.5 * dt);
          flake.x += flake.vx * dt;
          flake.y += flake.vy * dt;
          flake.angle += flake.spin * dt;
          flake.flip += flake.flipSpeed * dt;
          flake.life += dt;
          if (flake.life >= flake.max || flake.y > cssH + FALL) particles.splice(i, 1);
        }
        busy = true;
        dustLive = true;
        drawDust();
      } else if (dustLive) {
        dustLive = false;
        drawDust();
      }
      return busy;
    };

    const tick = (time        ) => {
      raf = 0;
      ticking = true;
      const dt = Math.min(0.05, lastTime ? (time - lastTime) / 1000 : 1 / 60);
      lastTime = time;
      const busy = step(time, dt);
      if (dirty) {
        drawFoil();
        dirty = false;
      }
      ticking = false;
      if (busy && visible && !doc.hidden && !disposed) raf = viewport.requestAnimationFrame(tick);
      else lastTime = 0;
    };

    const wake = () => {
      if (raf || ticking || disposed) return;
      if (!visible || doc.hidden) {
        if (dirty) {
          drawFoil();
          dirty = false;
        }
        return;
      }
      raf = viewport.requestAnimationFrame(tick);
    };

    const resize = () => {
      const nextW = surface.clientWidth;
      const nextH = surface.clientHeight;
      if (!nextW || !nextH) return;
      const nextDpr = Math.min(2, viewport.devicePixelRatio || 1);
      if (nextW === cssW && nextH === cssH && nextDpr === dpr && painted) return;
      cssW = nextW;
      cssH = nextH;
      dpr = nextDpr;
      W = Math.max(1, Math.round(cssW * dpr));
      H = Math.max(1, Math.round(cssH * dpr));
      foil.width = W;
      foil.height = H;
      dust.width = Math.round((cssW + SIDE * 2) * dpr);
      dust.height = Math.round((cssH + FALL + RISE) * dpr);
      regrid();
      paintDetail();
      applyLayer(true);
      drawFoil();
      dirty = false;
      if (particles.length) drawDust();
    };

    const repaint = () => {
      palette = resolvePalette(lookRef.current.finish, lookRef.current.foilColor, probe);
      if (!W || !H) return;
      paintDetail();
      dirty = true;
      wake();
    };

    controlRef.current = {
      reveal,
      reset,
      repaint,
      wake: () => {
        if (settingsRef.current.shimmer) armSweep(1200);
        else {
          viewport.clearTimeout(sweepTimer);
          sweepTimer = 0;
        }
      },
    };

    const locate = (event              ) => {
      const rect = surface.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top, t: event.timeStamp };
    };

    const onMove = (event              ) => {
      const point = locate(event);
      if (event.pointerType === "mouse") {
        if (!hovering) {
          viewport.clearTimeout(sweepTimer);
          sweepTimer = 0;
          if (sweepStart >= 0 && sweepKind === "idle") sweepStart = -1;
        }
        hovering = true;
        hoverU = clamp(0.08 + (point.x / Math.max(1, cssW)) * 0.7 + (point.y / Math.max(1, cssH)) * 0.14, 0, 1);
        if (sweepStart < 0) wake();
      }
      if (pressing && event.pointerId === pointerId) scratch(point);
      else if (!pressing && settingsRef.current.trigger === "hover" && event.pointerType === "mouse") scratch(point);
    };

    const onDown = (event              ) => {
      if (stage !== "covered") return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      touchScratch = event.pointerType === "touch";
      pressing = true;
      pointerId = event.pointerId;
      last = null;
      viewport.clearTimeout(sweepTimer);
      sweepTimer = 0;
      try {
        surface.setPointerCapture(event.pointerId);
      } catch {
        pointerId = event.pointerId;
      }
      event.preventDefault();
      scratch(locate(event));
    };

    const onUp = (event              ) => {
      if (event.pointerId !== pointerId) return;
      pressing = false;
      pointerId = -1;
      last = null;
      try {
        if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
      } catch {
        pointerId = -1;
      }
      if (!hovering) armSweep();
    };

    const onLeave = (event              ) => {
      if (event.pointerType !== "mouse") return;
      hovering = false;
      if (!pressing) {
        last = null;
        armSweep();
      }
      wake();
    };

    surface.addEventListener("pointermove", onMove);
    surface.addEventListener("pointerdown", onDown);
    surface.addEventListener("pointerup", onUp);
    surface.addEventListener("pointercancel", onUp);
    surface.addEventListener("pointerleave", onLeave);

    const observer = new ResizeObserver(() => resize());
    observer.observe(surface);
    const sight = new IntersectionObserver((entries) => {
      const was = visible;
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible && !was) {
        if (entering) {
          entering = false;
          playedRef.current = true;
          if (typeof root.animate === "function") {
            root.animate(
              [
                { opacity: 0, transform: "translateY(18px) scale(0.96) rotate(-1.4deg)" },
                { opacity: 1, transform: "none" },
              ],
              { duration: 860, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
            );
          }
          setEntered(true);
          armSweep(420);
        } else armSweep(first ? 900 : SWEEP_GAP);
        first = false;
        wake();
      }
      if (!visible) {
        viewport.clearTimeout(sweepTimer);
        sweepTimer = 0;
      }
    });
    sight.observe(root);
    const onVisibility = () => {
      if (!doc.hidden) {
        armSweep();
        wake();
      }
    };
    doc.addEventListener("visibilitychange", onVisibility);
    resize();

    const destroy = () => {
      disposed = true;
      viewport.cancelAnimationFrame(raf);
      viewport.clearTimeout(sweepTimer);
      viewport.clearTimeout(resetTimer);
      surface.removeEventListener("pointermove", onMove);
      surface.removeEventListener("pointerdown", onDown);
      surface.removeEventListener("pointerup", onUp);
      surface.removeEventListener("pointercancel", onUp);
      surface.removeEventListener("pointerleave", onLeave);
      observer.disconnect();
      sight.disconnect();
      doc.removeEventListener("visibilitychange", onVisibility);
      controlRef.current = idleControl;
      detail.width = 1;
      layer.width = 1;
    };
    return { reveal, reset, destroy };
  };
  const handle = run();
  if (!handle) { host.prepend(...content.childNodes); card.remove(); return null; }
  face.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    handle.reveal();
  });
  document.fonts?.ready.then(() => controlRef.current.repaint());
  return handle;
}

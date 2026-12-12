// Big words on a drum that turns as you scroll, each coming to the front in turn. A plain-JS version of the owner's
// "3D text reveal" component: position: sticky instead of a pinned ScrollTrigger, and no libraries.
//
//   <link rel="stylesheet" href="css/reel3d.css">
//   <section class="reel3d" data-reel3d aria-label="What is inside">
//     <ul><li><a href="#relics">Relics</a></li> <li>...</li></ul>
//   </section>
//   <script type="module" src="js/reel3d.js"></script>
//
// Words may be links (only the front one can be pressed; tabbing to one brings it round). Without script, or with
// reduced motion, the section is an ordinary centred list.

const GAP = 27;    // degrees between one word and the next
const LEAD = 62;   // how far round the drum is before the first word, and after the last

export function mountReel(section) {
  const list = section.querySelector('ul, ol'), items = [...(list?.children || [])];
  if (section.classList.contains('is-3d') || items.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const stage = document.createElement('div');
  stage.className = 'reel3d-stage';
  list.before(stage);
  stage.append(list);
  section.classList.add('is-3d');
  section.style.setProperty('--words', items.length);

  const from = -LEAD, to = (items.length - 1) * GAP + LEAD;
  let radius = 0, shown = from, target = from, raf = 0, last = 0;
  const travel = () => Math.max(1, section.offsetHeight - stage.offsetHeight);

  function draw() {
    list.style.transform = `translateZ(${-radius}px) rotateX(${shown.toFixed(2)}deg)`;
    let front = 0;
    items.forEach((item, i) => {
      const off = (i * GAP - shown) * Math.PI / 180;
      item.style.opacity = (Math.max(0, Math.cos(off)) ** 6).toFixed(3);
      if (Math.abs(i * GAP - shown) < Math.abs(front * GAP - shown)) front = i;
    });
    items.forEach((item, i) => item.classList.toggle('front', i === front));
  }

  function tick(time) {
    const dt = last ? Math.min(0.05, (time - last) / 1000) : 1 / 60;
    last = time;
    shown += (target - shown) * (1 - Math.exp(-dt / 0.14));
    if (Math.abs(target - shown) < 0.05) shown = target;
    draw();
    raf = shown === target ? 0 : requestAnimationFrame(tick);
    if (!raf) last = 0;
  }

  function aim() {
    const done = Math.min(1, Math.max(0, -section.getBoundingClientRect().top / travel()));
    target = from + (to - from) * done;
    if (!raf && target !== shown) raf = requestAnimationFrame(tick);
  }

  function lay() {
    const size = parseFloat(getComputedStyle(items[0]).fontSize);
    radius = Math.max(size * 2.5, innerHeight * 0.3);
    items.forEach((item, i) => { item.style.transform = `translate(-50%, -50%) rotateX(${-i * GAP}deg) translateZ(${radius}px)`; });
    aim();
    draw();
  }

  items.forEach((item, i) => item.addEventListener('focusin', () => {
    if (item.classList.contains('front')) return;
    scrollTo({ top: scrollY + section.getBoundingClientRect().top + travel() * ((i * GAP - from) / (to - from)), behavior: 'smooth' });
  }));
  addEventListener('scroll', aim, { passive: true });
  addEventListener('resize', lay, { passive: true });
  lay();
  shown = target;
  draw();
  document.fonts?.ready.then(lay);
  return { lay };
}

for (const section of document.querySelectorAll('[data-reel3d]')) mountReel(section);

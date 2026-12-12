// The postcards of the in-game /warp menu, in its order: the places anyone can go (data/practice.json's "warps"),
// drawn from the pack's own card art (img/warps/). A tap on one warps you there in the practice chat, with the five
// seconds of standing still. A place may lead on to more about it (the Ski Resort to its trail map).
// A hidden place never has a postcard here: only a place the practice chat can warp to is drawn (the /warp command's
// "arrive" in data/commands.json), and what stands for the rest is the menu's own locked card, which names nothing.
//
//   mountPostcards({ warps, locked, places, run })
//     places   the ids /warp can take here; run(line) sends a line into the practice chat
import { $, el } from './guide-kit.js';

export function mountPostcards({ warps, locked, places, run }) {
  const box = $('[data-postcards]'), list = $('[data-postcard-list]');
  const shown = (Array.isArray(warps) ? warps : []).filter((w) => w && places.has(w.id) && typeof w.art === 'string' && typeof w.name === 'string');
  if (!box || !list || !shown.length) return;
  const picture = (art) => el('span', { class: 'postcard-art' }, el('img', { src: art, alt: '', width: '54', height: '36', loading: 'lazy', decoding: 'async' }));
  list.append(...shown.map((warp) => el('li', { class: 'postcard' },
    el('button', { class: 'postcard-go', type: 'button', 'data-warp': warp.id, 'data-press': true },
      el('span', { class: 'postcard-frame' }, picture(warp.art), el('b', { class: 'postcard-name' }, warp.name)),
      warp.about && el('span', { class: 'postcard-about' }, warp.about),
      el('code', {}, el('span', { class: 'sr' }, 'Try '), `/warp ${warp.id}`)),
    warp.more?.href && el('a', { class: 'postcard-more', href: warp.more.href }, warp.more.say ?? 'More about it'))));
  if (locked?.art) {
    list.append(el('li', { class: 'postcard locked' },
      el('span', { class: 'postcard-frame' }, picture(locked.art), el('b', { class: 'postcard-name' }, el('span', { 'aria-hidden': 'true' }, '? ? ?'), el('span', { class: 'sr' }, 'A locked card'))),
      locked.about && el('span', { class: 'postcard-about' }, locked.about)));
  }
  list.addEventListener('click', (event) => {
    const card = event.target.closest('[data-warp]');
    if (card) run(`/warp ${card.dataset.warp}`);
  });
  box.hidden = false;
}

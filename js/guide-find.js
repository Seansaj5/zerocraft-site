// Finding a command from what somebody typed. No page in here: js/guide.js gives it data/commands.json and
// data/goals.json and shows what it finds, and tests/guide-find.test.mjs asks it questions directly.
//
//   nameOf(cmd)            "/mail" for "/mail send <player> <message>": the command itself, as a card is addressed by it.
//   baseOf(cmd)            "/mail send": what is typed before anything it takes.
//   holesOf(text)          the things a line takes: [{ name, needed, text }] for every <needed> and [optional] in it.
//   distance(a, b)         how many slips of the finger apart two words are (a swap of two neighbours counts as one).
//   makeIndex(commands, { groups, goals })
//   search(index, typed)   { terms, results: [{ entry, score }], loose, near } with the best first.
//
// What a word of the search is looked for in, strongest first: the command's own name, its other names, the words
// players use for it ("tags": cash, tp, dm), its short title, its group, and what it says it does. Only when a word
// is found nowhere at all is it taken for a slip of the finger and the nearest words tried ("teleprot", "hmoe").
// A search that starts with a slash looks at names only, as chat does.

/** Words that say nothing about which command is wanted: "how do i go home" is "go home". */
const FILLER = new Set(['i', 'want', 'to', 'how', 'do', 'does', 'a', 'an', 'the', 'my', 'me', 'can', 'is', 'of', 'for', 'in', 'on', 'it', 'you', 'your', 'please', 'what', 'where', 'with', 'some', 'someone', 'somebody', 'something', 'and', 'or', 'whats', 'wanna', 'need', 'get', 'see']);

export const nameOf = (cmd) => String(cmd).split(' ')[0];
export const baseOf = (cmd) => { const at = String(cmd).search(/ [<[]/); return at < 0 ? String(cmd) : String(cmd).slice(0, at); };
export const holesOf = (text) => [...String(text).matchAll(/<([^>]+)>|\[([^\]]+)\]/g)].map((m) => ({ name: m[1] ?? m[2], needed: m[1] !== undefined, text: m[0] }));
const wordsOf = (text) => String(text).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * The words of a command's tags, each with what it is worth. The first two tags are the ones players say most, so
 * they count a little more ("money" finds /candycanes before the other commands that have to do with money). The
 * small words of a longer tag ("a" in "set a home") are not words to search by.
 */
function tagWords(tags) {
  const out = new Map();
  tags.forEach((tag, i) => {
    const words = wordsOf(tag), worth = 72 + Math.max(0, 4 - 2 * i);
    for (const word of words) if (words.length === 1 || !FILLER.has(word)) out.set(word, Math.max(out.get(word) ?? 0, worth));
  });
  return out;
}

/** Slips of the finger between two words: a letter wrong, missing or extra, or two neighbours swapped, each count one. */
export function distance(a, b) {
  let before = null, row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (before && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    before = row; row = next;
  }
  return row[b.length];
}

/**
 * Everything the search needs to know about each command, worked out once. `groups` is [[id, title], ...];
 * `goals` (data/goals.json) lends each goal's words to the commands that answer it, the first of them most of all.
 */
export function makeIndex(commands, { groups = [], goals = [] } = {}) {
  const titles = new Map(groups);
  const entries = commands.map((command, order) => {
    const name = nameOf(command.cmd).slice(1), base = baseOf(command.cmd);
    return {
      command, order, id: name, name, base,
      names: wordsOf(base),                                           // "mail", "send"
      others: (command.aliases ?? []).map((a) => a.slice(1).toLowerCase()),
      phrases: (command.tags ?? []).map((t) => t.toLowerCase()),
      tagWords: tagWords(command.tags ?? []),                         // word -> how much it counts
      titleWords: wordsOf(command.title ?? '').filter((word) => !FILLER.has(word)),
      groupWords: wordsOf(titles.get(command.group) ?? command.group ?? ''),
      what: String(command.what ?? '').toLowerCase(),
      goalWords: new Map(),                                           // word -> how much it counts (first answer 1, the rest less)
    };
  });
  const byName = new Map(entries.map((e) => [`/${e.name}`, e]));
  for (const goal of goals) {
    (goal.use ?? []).forEach((use, i) => {
      const entry = byName.get(use);
      if (!entry) return;
      entry.phrases.push(goal.goal.toLowerCase());
      for (const word of wordsOf(goal.goal)) if (!FILLER.has(word)) entry.goalWords.set(word, Math.max(entry.goalWords.get(word) ?? 0, i === 0 ? 1 : 0.6));
    });
  }
  // Every word a slip of the finger could have been meant as, with the commands it belongs to.
  const lexicon = new Map();
  for (const entry of entries) {
    for (const word of [...entry.names, ...entry.others, ...entry.tagWords.keys(), ...entry.titleWords, ...entry.goalWords.keys()]) {
      if (word.length < 3) continue;
      if (!lexicon.has(word)) lexicon.set(word, new Set());
      lexicon.get(word).add(entry);
    }
  }
  return { entries, byName, lexicon };
}

/** How well one word of the search fits one command: 0 is not at all. */
function fit(entry, term) {
  let best = 0;
  const up = (n) => { if (n > best) best = n; };
  if (entry.name === term) up(100);
  else if (entry.name.startsWith(term)) up(term.length > 1 ? 84 : 60);
  else if (term.length > 1 && entry.name.includes(term)) up(46);
  for (const word of entry.names.slice(1)) if (word === term) up(70); else if (term.length > 1 && word.startsWith(term)) up(50);
  for (const other of entry.others) if (other === term) up(90); else if (term.length > 1 && other.startsWith(term)) up(56);
  if (entry.tagWords.has(term)) up(entry.tagWords.get(term));
  else if (term.length > 2) for (const word of entry.tagWords.keys()) if (word.startsWith(term)) { up(48); break; }
  if (entry.goalWords.has(term)) up(58 + 16 * entry.goalWords.get(term));
  for (const word of entry.titleWords) if (word === term) up(66); else if (term.length > 2 && word.startsWith(term)) up(44);
  for (const word of entry.groupWords) if (word === term || (term.length > 2 && word.startsWith(term))) up(22);
  if (term.length > 2 && entry.what.includes(term)) up(new RegExp(`\\b${term}`).test(entry.what) ? 30 : 16);
  return best;
}

/**
 * The commands that answer what was typed, best first.
 *   terms    the words that were looked for (for marking them in the results);
 *   loose    true when no command had every word, so these have only some of them;
 *   near     true when a word was found nowhere and was taken for a slip of the finger, so these are the nearest.
 */
export function search(index, typed) {
  const text = String(typed ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!text) return { terms: [], results: [], loose: false, near: false };
  const rank = (scored) => scored.filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.entry.order - b.entry.order);

  // A slash: names only, as chat would complete them. "/home base" is still /home.
  if (text.startsWith('/')) {
    const line = text.replace(/^\/+/, ''), first = line.split(' ')[0];
    const results = rank(index.entries.map((entry) => {
      const base = entry.base.slice(1).toLowerCase();
      let score = 0;
      if (base === line || line.startsWith(`${base} `)) score = 100;
      else if (base.startsWith(line)) score = 90;
      else if (entry.name === first) score = 80;
      else if (entry.others.some((o) => o === first)) score = 70;
      else if (entry.others.some((o) => o.startsWith(line))) score = 50;
      return { entry, score };
    }));
    if (results.length || first.length < 3) return { terms: first ? [`/${first}`] : [], results, loose: false, near: false };
    // Not the start of anything: the nearest names ("/warpp", "/hoem").
    const near = rank(index.entries.map((entry) => {
      const d = Math.min(distance(first, entry.name), ...entry.others.map((o) => distance(first, o)));
      return { entry, score: d <= (first.length > 5 ? 2 : 1) ? 40 - d * 10 : 0 };
    }));
    return { terms: [], results: near, loose: false, near: near.length > 0 };
  }

  const all = wordsOf(text);
  const terms = all.filter((word) => !FILLER.has(word));
  if (!terms.length) {
    // Only small words. That is something players say word for word ("what can i do"), or the first letter of a
    // name on its way to being typed ("i" for /ignore), or nothing to go on.
    const one = all.length === 1 ? all[0] : null;
    const results = rank(index.entries.map((entry) => ({ entry, score: entry.phrases.includes(text) ? 200 : one && (entry.name.startsWith(one) || entry.others.some((o) => o.startsWith(one))) ? 60 : 0 })));
    return { terms: one ? [one] : [], results, loose: false, near: false };
  }
  let slips = 0;

  // For each word: how well it fits each command. A word that fits nothing is tried as a slip of the finger.
  const fits = terms.map((term) => {
    let scores = index.entries.map((entry) => fit(entry, term));
    if (scores.every((s) => s === 0) && term.length >= 4) {
      const reach = term.length > 5 ? 2 : 1, near = new Map();
      for (const [word, owners] of index.lexicon) {
        if (Math.abs(word.length - term.length) > reach) continue;
        const d = distance(term, word);
        if (d > reach) continue;
        for (const entry of owners) near.set(entry, Math.max(near.get(entry) ?? 0, (entry.name === word ? 44 : 34) - d * 8));
      }
      scores = index.entries.map((entry) => near.get(entry) ?? 0);
      if (near.size) slips += 1;
    }
    return scores;
  });
  // The whole of what was typed, said the way players say it ("send money", "random teleport").
  const said = terms.join(' ');
  const bonus = (entry) => (terms.length < 2 ? 0 : entry.phrases.includes(said) || entry.phrases.includes(text) ? 60 : entry.phrases.some((p) => p.includes(said)) ? 30 : 0);

  // (Said word for word as players say it, a command is found whatever its small words are: "set a home".)
  const whole = (entry) => (all.length > 1 && entry.phrases.includes(text) ? 200 : 0);
  const every = rank(index.entries.map((entry, i) => ({ entry, score: whole(entry) + (fits.every((scores) => scores[i] > 0) ? fits.reduce((sum, scores) => sum + scores[i], 0) + bonus(entry) : 0) })));
  if (every.length) return { terms, results: every, loose: false, near: slips > 0 };
  // Nothing has every word: those that have some, most words first.
  const some = rank(index.entries.map((entry, i) => {
    const hit = fits.filter((scores) => scores[i] > 0).length;
    return { entry, score: hit ? hit * 1000 + fits.reduce((sum, scores) => sum + scores[i], 0) : 0 };
  }));
  return { terms, results: some, loose: some.length > 0 && terms.length > 1, near: slips > 0 };
}

// How each command is typed, worked out from data/commands.json: what can come next at any point of a line. No page
// in here. The practice chat asks it what to suggest and what to show greyed after the cursor, a card's builder asks
// it for the choices at each step, the basics game asks it whether a line is the answer, and
// tests/guide-grammar.test.mjs asks it questions directly.
//
// A command's ways of being typed are its own line and its other forms ("/arena", "/arena leave", "/arena records
// <mode>"). Each is words that are typed as they are and holes that take something (<needed>, [optional]). What a hole
// can take comes from its entry in the command's "args":
//   "values": [...]   the only things it can be (a place, a pack, a mode);
//   "from": "players" a list lent by data/practice.json (made-up players, home names): examples, anything may be typed;
//   "eg": [...]       examples of its own, anything may be typed;
//   "many": true      it takes every word to the end of the line (a message).
//
//   makeGrammar(commands, lists)
//     .resolve(word)          the command a first word is, by its name or one of its other names; or null
//     .step(entry, done)      what can follow the words typed after the name: { options, hole, complete, hint }
//     .suggest(text)          for a line being typed: { entry, before, word, options, ghost }
//     .wayOf(entry, words)    which way of typing it a whole line is: { use, what, main }
//     .canon(line)            the line with its first word as the command's own name ("/canes top" is "/candycanes top")
//   fits(pattern, line)       whether a line is what a pattern asks for ("/sethome [name]", "/msg Alex <message>")
import { nameOf } from './guide-find.js';

const TOKEN = /<[^>]+>|\[[^\]]+\]|\S+/g;
const wordsOf = (text) => String(text).trim().split(/\s+/).filter(Boolean);

/** A way of typing a command, as its parts after the name: words typed as they are, and holes. */
function parts(use, args) {
  return (String(use).match(TOKEN) ?? []).slice(1).map((text) => {
    const hole = text.match(/^<(.+)>$|^\[(.+)\]$/);
    if (!hole) return { lit: text.toLowerCase(), text };
    const name = hole[1] ?? hole[2], arg = args.get(name) ?? {};
    const closed = Array.isArray(arg.values);
    return { hole: name, needed: hole[1] !== undefined, text, many: arg.many === true, open: !closed, from: typeof arg.from === 'string' ? arg.from : null, values: closed ? arg.values : arg.listed ?? [] };
  });
}

export function makeGrammar(commands, lists = {}) {
  const entries = commands.map((command) => {
    // What each hole can take: its own values or examples, or a list lent by name.
    const args = new Map((command.args ?? []).map((a) => [a.name, { ...a, listed: (Array.isArray(a.eg) ? a.eg : Array.isArray(lists[a.from]) ? lists[a.from] : []).map(String) }]));
    const name = nameOf(command.cmd);
    const way = (use, what, main) => ({ use, what, main, tokens: parts(use, args) });
    return { command, name, key: name.toLowerCase(), aliases: (command.aliases ?? []).map((a) => a.toLowerCase()), ways: [way(command.cmd, command.what, true), ...(command.forms ?? []).map((f) => way(f.use, f.what, false))] };
  });
  const byWord = new Map();
  for (const entry of entries) { for (const alias of entry.aliases) byWord.set(alias, entry); }
  for (const entry of entries) byWord.set(entry.key, entry);
  const resolve = (word) => byWord.get(String(word).toLowerCase()) ?? null;

  /**
   * The ways still open after `done` (whole words typed after the name), each with the part that comes next (`at`).
   * A way is closed when a word of its own was typed differently, or when more was typed than it takes.
   */
  function open(entry, done) {
    const out = [];
    for (const way of entry.ways) {
      let at = 0, alive = true, exact = 0;
      for (const word of done) {
        const token = way.tokens[at];
        if (!token) { alive = false; break; }
        if (token.lit !== undefined) { if (token.lit !== word.toLowerCase()) { alive = false; break; } exact += 1; at += 1; } else if (!token.many) at += 1;   // a message takes every word after it
      }
      if (alive) out.push({ way, at, exact });
    }
    return out;
  }

  /**
   * What can follow `done`:
   *   options   [{ text, lit, what }] words that can be typed next: a way's own word, or one of a hole's values;
   *   hole      the hole that comes next, where there is one: { name, needed, text, many, open, from, examples };
   *   complete  true when the line can be sent as it stands;
   *   hint      what is still to come, as chat shows it greyed: "<player> <message>", "[leave|records]".
   */
  function step(entry, done = []) {
    const ways = open(entry, done), options = [], seen = new Set();
    let hole = null, holeWay = null;
    const complete = ways.some(({ way, at }) => way.tokens.slice(at).every((t) => t.hole !== undefined && (!t.needed || (t.many && at < done.length))));
    for (const { way, at } of ways) {
      const token = way.tokens[at];
      if (!token) continue;
      const inside = token.many && done.length > at;   // already typing the message: nothing to suggest
      if (token.lit !== undefined) {
        if (!seen.has(token.lit)) { seen.add(token.lit); options.push({ text: token.text, lit: true, what: way.tokens.length === at + 1 ? way.what : '' }); }
        continue;
      }
      if (!hole) { hole = { name: token.hole, needed: token.needed, text: token.text, many: token.many, open: token.open, from: token.from, inside, examples: token.values }; holeWay = { way, at }; }
      if (inside || token.many) continue;   // a message is written, not chosen: its examples are for a card's builder
      for (const value of token.values) if (!seen.has(value.toLowerCase())) { seen.add(value.toLowerCase()); options.push({ text: value, lit: false, what: '', hole: token.hole }); }
    }
    let hint = '';
    if (hole && !hole.inside) hint = holeWay.way.tokens.slice(holeWay.at).map((t, i) => (i === 0 && complete && t.needed ? `[${t.hole}]` : t.text)).join(' ');   // what need not be typed is shown as optional
    else if (!hole) { const words = options.filter((o) => o.lit).map((o) => o.text); if (words.length) hint = complete ? `[${words.join('|')}]` : `<${words.join('|')}>`; }
    return { options, hole, complete, hint };
  }

  /**
   * Which way of typing a command a whole line is (`words`: what was typed after the name): the one whose own words
   * were all typed and that accounts best for the rest. With none of them typed, it is the command as it is listed.
   */
  function wayOf(entry, words) {
    let best = entry.ways[0], score = -1;
    for (const way of entry.ways) {
      const own = way.tokens.filter((t) => t.lit !== undefined), holes = way.tokens.length - own.length;
      if (own.some((t, i) => (words[i] ?? '').toLowerCase() !== t.lit)) continue;
      const extra = words.length - own.length;
      const s = own.length * 10 + (holes && extra > 0 ? 5 : 0) + (!holes && extra === 0 ? 6 : 0) + (way.main ? 1 : 0);
      if (s > score) { best = way; score = s; }
    }
    return best;
  }

  /**
   * What to offer for a line as it is being typed (the caret at its end). Null when it does not start with a slash.
   *   entry     the command, once its name is whole; null while the name is being typed (or is not one);
   *   before    what was typed before the word being finished; `word` that word;
   *   options   [{ text, show, what, fill, more, entry? }] `fill` is the whole line with the option taken, `more`
   *             whether something can still follow it;
   *   ghost     what chat shows greyed after the cursor: the rest of the first option, then what is still to come.
   */
  function suggest(text) {
    const line = String(text).replace(/^\s+/, '');
    if (!line.startsWith('/')) return null;
    const cut = line.search(/\s/);
    if (cut < 0) {
      // Still the command itself: names that start with it, then other names that do, then names that hold it.
      const typed = line.toLowerCase(), inner = typed.slice(1);
      const option = (entry, text, what) => {
        const first = step(entry, []), more = first.options.length > 0 || !!first.hole;
        return { text, show: text === entry.name ? entry.command.cmd : text, what, fill: more ? `${text} ` : text, more, entry, hint: first.hint };
      };
      const starts = entries.filter((e) => e.key.startsWith(typed));
      const others = typed.length > 1 ? entries.flatMap((e) => e.aliases.filter((a) => a.startsWith(typed)).map((a) => [e, a])) : [];
      const holds = entries.filter((e) => !starts.includes(e) && inner.length > 1 && e.key.includes(inner));
      const options = [...starts.map((e) => option(e, e.name, e.command.title ?? '')), ...others.map(([e, a]) => option(e, a, `Same as ${e.name}`)), ...holds.map((e) => option(e, e.name, e.command.title ?? ''))];
      const top = options[0];
      const ghost = top && top.text.toLowerCase().startsWith(typed) ? `${top.text.slice(line.length)}${top.hint ? ` ${top.hint}` : ''}` : '';
      return { entry: null, before: '', word: line, options, ghost };
    }
    const entry = resolve(line.slice(0, cut));
    const rest = line.slice(cut).replace(/^\s+/, ''), tail = /\s$/.test(line) || rest === '';
    const typedWords = wordsOf(rest), word = tail ? '' : typedWords.at(-1), done = tail ? typedWords : typedWords.slice(0, -1);
    const before = line.slice(0, line.length - word.length);
    if (!entry) return { entry: null, before, word, options: [], ghost: '', unknown: true };
    const now = step(entry, done), low = word.toLowerCase();
    const options = now.options.filter((o) => o.text.toLowerCase().startsWith(low)).map((o) => {
      const next = step(entry, [...done, o.text]), more = next.options.length > 0 || !!next.hole;
      return { text: o.text, show: o.text, what: o.lit ? o.what : now.hole?.from === 'players' ? 'A made-up player' : now.hole?.open ? 'For example' : '', fill: `${before}${o.text}${more ? ' ' : ''}`, more, hint: next.hint, lit: o.lit };
    });
    let ghost = '';
    if (!word) ghost = now.hint;
    else if (options[0]) ghost = `${options[0].text.slice(word.length)}${options[0].hint ? ` ${options[0].hint}` : ''}`;
    else if (now.hole && !now.hole.inside) { const after = step(entry, [...done, word]).hint; ghost = after ? ` ${after}` : ''; }
    return { entry, before, word, options, ghost, hole: now.hole, complete: now.complete };
  }

  /** A line with its first word as the command's own name: "/CANES top" is "/candycanes top". Unknown commands are left as typed. */
  function canon(line) {
    const words = wordsOf(line);
    if (!words.length) return '';
    const entry = resolve(words[0]);
    return [entry ? entry.name : words[0], ...words.slice(1)].join(' ');
  }

  return { entries, resolve, step, suggest, wayOf, canon };
}

/**
 * Whether `line` is what `pattern` asks for. A pattern is a line with holes: its own words have to be typed (capitals
 * do not matter), <needed> takes one word (or, at the end, one or more), [optional] at the end takes any or none.
 * The first word of both is taken as it is: give the line through `canon` first if other names should count.
 */
export function fits(pattern, line) {
  const want = String(pattern).match(TOKEN) ?? [], got = wordsOf(line);
  let at = 0;
  for (let i = 0; i < want.length; i++) {
    const token = want[i], last = i === want.length - 1;
    if (/^\[.+\]$/.test(token)) { if (!last) { if (at < got.length) at += 1; continue; } return true; }
    if (/^<.+>$/.test(token)) { if (at >= got.length) return false; at = last ? got.length : at + 1; continue; }
    if (got[at] === undefined || got[at].toLowerCase() !== token.toLowerCase()) return false;
    at += 1;
  }
  return at === got.length;
}

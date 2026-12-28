export default async function (root) {
// ---------- The map ----------
// Drawn from the article's data, the same in every window:
// one finger or the mouse moves it, two fingers, Ctrl and the wheel, or the buttons make it larger and smaller.
const atlas = root.querySelector('.atlas');
try {
  draws(JSON.parse(atlas.dataset.map));
} catch (error) {
  atlas.classList.add('plain');                // the list of areas and questions takes its place
  atlas.querySelector('.board')?.remove();
  console.error(error);
}

function draws({ stages, questions, solutions, relations, more, comma, colon, words }) {
  const say = words.map;
  const fill = (text, value) => text.replace(/\{(n|name)\}/, () => value);
  const safe = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const make = (tag, name, html = '') => { const e = document.createElement(tag); e.className = name; e.innerHTML = html; return e; };
  const mark = (status) => (status && !['use', 'effect'].includes(status) ? `<span class="sign ${status}">${safe(words.status[status])}</span>` : '');
  const source = (address) => (address ? ` <a href="${safe(address)}">${safe(words.source)}</a>` : '');
  const label = (text) => `<p class="cap">${safe(text)}</p>`;
  const clamp = (low, value, high) => Math.max(low, Math.min(high, value));
  const Q = Object.fromEntries(questions.map((q) => [q.id, q]));
  const to = (id) => `<button type="button" class="go-to" data-go="${safe(id)}">${safe(T[id].name)}</button>`;

  // ---------- What hangs on what ----------
  const T = {};
  const hang = (id, parent, facts) => { T[id] = { id, parent, kids: [], ...facts }; if (parent) T[parent].kids.push(id); };
  hang('root', null, { depth: 0, name: say.root });
  stages.forEach((stage, i) => {
    const inside = questions.filter((q) => q.stage === stage), stuck = inside.filter((q) => q.status === 'unsolved').length;
    hang(stage, 'root', {
      depth: 1, name: words.stages[stage].name, number: i < stages.length - 1 ? i + 1 : 0, ask: words.stages[stage].ask,
      size: fill(say.count, inside.length) + (stuck ? comma + fill(say.unsolved_count, stuck) : ''),
    });
    for (const q of inside) {
      const text = words.questions[q.id];
      hang(q.id, stage, { depth: 2, name: text.name, status: q.status });
      text.parts.forEach((part, j) => hang(`${q.id}/${j}`, q.id, {
        depth: 3, leaf: true, name: part, status: q.parts[j], own: q.id, note: text.part_notes?.[j], sources: q.part_sources?.[j],
      }));
      // Solutions that compete stand next to each other, with a little room around them.
      const team = (s) => q.mix?.compete?.find((some) => some.includes(s.id));
      const found = solutions.flatMap((s) => s.for.filter((use) => use.question === q.id).map((use) => ({ s, use })));
      const uses = found.filter(({ s }, i) => !team(s) || found.findIndex((other) => team(other.s) === team(s)) === i).flatMap((one) => (team(one.s) ? found.filter((other) => team(other.s) === team(one.s)) : [one]));
      if (uses.length) hang(`${q.id}/+`, q.id, { depth: 3, folder: true, name: say.solutions, own: q.id });
      uses.forEach(({ s, use }, i) => hang(`${q.id}/+${s.id}`, `${q.id}/+`, { depth: 4, leaf: true, name: words.solutions[s.id].name, solution: s, use, own: q.id, apart: !!uses[i + 1] && team(s) !== team(uses[i + 1].s) }));
      hang(`${q.id}/money`, q.id, { depth: 3, leaf: true, money: true, name: say.money, own: q.id });
    }
  });

  // ---------- State and elements ----------
  const LEAST = .35, MOST = 2, READABLE = .85;     // below READABLE the smallest words are under 11 pixels
  const open = new Set(['root']), els = {};
  let chosen = null, only = false, around = null, hits = [], hit = 0, trail = [];
  let scale = 1, size = [0, 0], shift = [0, 0], x = [], y = {}, wide = {}, high = {}, before = null, below = null, snug = null;
  const board = make('div', 'board', `<div class="bar">
    <button type="button" data-do="collapse">${safe(say.collapse)}</button><button type="button" data-do="expand">${safe(say.expand)}</button>
    <button type="button" data-do="only" aria-pressed="false">${safe(say.only_unsolved)}</button>
    <div class="finder" role="search"><input type="search" placeholder="${safe(say.search)}" aria-label="${safe(say.search)}"><span class="found"></span>
    <button type="button" data-do="previous" aria-label="${safe(say.previous)}" hidden>↑</button><button type="button" data-do="next" aria-label="${safe(say.next)}" hidden>↓</button></div></div>
    <div class="canvas"><div class="view"><div class="ground"><div class="sheet"><svg aria-hidden="true"></svg></div></div></div>
    <div class="zooms"><button type="button" data-do="out" aria-label="${safe(say.zoom_out)}">−</button><output class="level"></output><button type="button" data-do="in" aria-label="${safe(say.zoom_in)}">+</button>
    <button type="button" data-do="fit">${safe(say.fit)}</button><button type="button" data-do="full">${safe(say.full)}</button></div></div>
    <div class="panel" role="region" aria-label="${safe(say.details)}"><button type="button" class="lid" data-do="lid" aria-expanded="false"></button><div class="told"></div></div>
    <output class="hush"></output>`);
  const [view, ground, sheet, lines, panel, lid, told, search] = ['.view', '.ground', '.sheet', 'svg', '.panel', '.lid', '.told', 'input'].map((s) => board.querySelector(s));
  const found = board.querySelector('.found'), level = board.querySelector('.level'), live = board.querySelector('output.hush');
  const tell = (text) => { live.textContent = text; };
  const button = (what) => board.querySelector(`[data-do="${what}"]`);
  const isFull = () => board.classList.contains('full');
  const setOnly = (value) => { only = value; button('only').setAttribute('aria-pressed', value); };
  const setLid = (value) => lid.setAttribute('aria-expanded', value);
  const under = (id, does) => { for (let p = T[id].parent; p; p = T[p].parent) does(p); };

  /** What hangs visibly on a node: all of it, only the unsolved questions, or only those related to the chosen one. */
  function shown(id) {
    if (!open.has(id)) return [];
    const { kids, depth } = T[id];
    if (around && depth < 2) return kids.filter((k) => (depth ? around.has(k) : T[k].kids.some((q) => around.has(q))));
    if (only && depth < 2) return kids.filter((k) => (depth ? T[k].status === 'unsolved' : T[k].kids.some((q) => T[q].status === 'unsolved')));
    return kids;
  }

  function node(id) {
    if (els[id]) return els[id];
    const t = T[id];
    const inner = t.depth === 1
      ? `<b>${t.number ? `${t.number} · ` : ''}${safe(t.name)}</b><small>${safe(t.ask)}</small><small>${t.number ? '' : safe(say.across + comma)}${safe(t.size)}</small>`
      : `<span>${safe(t.name)}</span>${mark(t.status)}<span class="bond"></span>`;
    const e = make('div', `node d${t.depth}${t.leaf ? ' leaf' : ''}`, `<button type="button" class="name">${inner}</button>${t.kids.length && t.depth ? '<button type="button" class="count"></button>' : ''}`);
    e.dataset.id = id;
    return els[id] = e;
  }

  /** Which questions the chosen one touches, and how, in words. */
  function bonds() {
    const all = {};
    if (Q[chosen]) for (const r of relations) {
      if (r.from === chosen) (all[r.to] ??= new Set()).add(words.relation_types[r.type][0]);
      if (r.to === chosen) (all[r.from] ??= new Set()).add(words.relation_types[r.type][1]);
    }
    return all;
  }
  function dress(id, bound) {
    const e = node(id), count = e.querySelector('.count'), bond = e.querySelector('.bond');
    e.classList.toggle('chosen', id === chosen);
    e.classList.toggle('bound', !!bound[id]);
    e.classList.toggle('hit', hits.includes(id));
    e.classList.toggle('current', hits[hit] === id);
    e.classList.toggle('fresh', !!before && !before.has(id));
    if (id === chosen) e.firstChild.setAttribute('aria-current', 'true'); else e.firstChild.removeAttribute('aria-current');
    if (bond) bond.textContent = bound[id] ? [...bound[id]].join(comma) : '';
    if (count) {
      const is = open.has(id);
      count.dataset.sign = is ? '−' : T[id].kids.length;
      count.setAttribute('aria-expanded', is);
      count.setAttribute('aria-label', fill(is ? say.close : say.open, T[id].name) + (is ? '' : comma + T[id].kids.length));
    }
    return e;
  }

  // ---------- Drawing, from left to right ----------
  const left = (id) => x[T[id].depth], right = (id) => left(id) + wide[id];

  /** Draw the map. With an anchor, that node stays where it is on the screen, and what it opens comes into view. */
  function draw(anchor) {
    const was = anchor && y[anchor] != null && before?.has(anchor) ? [left(anchor) * scale + shift[0] - view.scrollLeft, y[anchor] * scale + shift[1] - view.scrollTop] : null;
    const all = [], walk = (id) => { all.push(id); shown(id).forEach(walk); }, bound = bonds();
    walk('root');
    const here = new Set(all), had = document.activeElement;
    for (const e of [...sheet.children]) if (e !== lines && !here.has(e.dataset.id)) e.remove();
    all.forEach((id, i) => { const e = dress(id, bound); if (sheet.children[i + 1] !== e) sheet.insertBefore(e, sheet.children[i + 1] ?? null); });
    if (had !== document.activeElement && sheet.contains(had)) had.focus({ preventScroll: true });
    before = here;
    const widest = [];
    [high, wide, y] = [{}, {}, {}];
    for (const id of all) { high[id] = els[id].offsetHeight; wide[id] = els[id].offsetWidth; widest[T[id].depth] = Math.max(widest[T[id].depth] ?? 0, wide[id]); }
    const margin = snug ? 12 : 18, gap = snug ? 38 : 52;
    x = [margin];
    for (let d = 1; d < widest.length; d++) x[d] = x[d - 1] + widest[d - 1] + gap;
    let at = 18;
    const move = (id, by) => { y[id] += by; shown(id).forEach((k) => move(k, by)); };
    (function place(id) {
      const kids = shown(id), h = high[id], start = at;
      if (!kids.length) { y[id] = at + h / 2; at += h + (T[id].leaf ? (T[id].apart ? 13 : 3) : 10); return; }
      kids.forEach(place);
      let middle = (y[kids[0]] + y[kids.at(-1)]) / 2;
      if (middle - h / 2 < start) { const by = start - middle + h / 2; kids.forEach((k) => move(k, by)); middle += by; at += by; }
      y[id] = middle;
      at = Math.max(at, middle + h / 2 + 10) + (T[id].depth <= 2 ? 6 : 0);
    })('root');
    // A line is drawn like a brush stroke: it starts broad and gets thinner.
    let paths = '';
    for (const id of all) {
      els[id].style.transform = `translate(${left(id)}px, ${y[id] - high[id] / 2}px)`;
      for (const k of shown(id)) {
        const a = right(id), b = left(k), m = b - gap / 2, turn = Math.max(a, m - 16), ya = y[id], yb = y[k], w = T[id].depth ? 1 : 1.5;
        paths += `<path class="thread" d="M${a} ${ya - w}H${turn}C${m} ${ya - w} ${m} ${yb - .35} ${b} ${yb - .35}V${yb + .35}C${m - w} ${yb + .35} ${m - w} ${ya + w} ${turn - w} ${ya + w}H${a}Z"/>`;
      }
    }
    if (here.has(chosen)) {
      const done = new Set([T[chosen].parent]);
      for (const id of Object.keys(bound)) {
        const end = here.has(id) ? id : T[id].parent;
        if (done.has(end) || !here.has(end)) continue;
        done.add(end);
        const same = T[end].depth === T[chosen].depth, a = left(chosen), b = same ? left(end) : right(end), bend = same ? Math.min(90, 26 + Math.abs(y[end] - y[chosen]) / 9) : 40;
        paths += `<path class="dashed" d="M${a} ${y[chosen]}C${a - bend} ${y[chosen]} ${same ? b - bend : b + bend} ${y[end]} ${b} ${y[end]}"/>`;
      }
    }
    lines.innerHTML = paths;
    size = [x.at(-1) + widest.at(-1) + margin, at + 18];
    lines.setAttribute('width', size[0]);
    lines.setAttribute('height', size[1]);
    spread();
    if (!was) return;
    view.scrollLeft = left(anchor) * scale + shift[0] - was[0];
    view.scrollTop = y[anchor] * scale + shift[1] - was[1];
    look([anchor, ...shown(anchor)], anchor);
  }

  // ---------- Moving and zooming ----------
  /** Give the sheet its size on the screen. A map smaller than the window lies in its middle; below it there is room for the buttons that lie on it. */
  const foot = (room) => (below ? 0 : room);
  function spread() {
    const room = [view.clientWidth, view.clientHeight], now = [size[0] * scale, size[1] * scale + foot(56)];
    shift = [Math.max(0, (room[0] - now[0]) / 2), Math.max(0, (room[1] - now[1]) / 2)];
    sheet.style.transform = `translate(${shift[0]}px, ${shift[1]}px) scale(${scale})`;
    ground.style.width = `${Math.max(now[0], room[0])}px`;
    ground.style.height = `${Math.max(now[1], room[1])}px`;
    level.textContent = `${Math.round(scale * 100)}%`;
    button('out').disabled = scale <= LEAST;
    button('in').disabled = scale >= MOST;
  }
  /** Zoom and keep the point under the pointer, or between two fingers, where it is. */
  function zoom(value, clientX, clientY) {
    const box = view.getBoundingClientRect(), px = (clientX ?? box.left + box.width / 2) - box.left, py = (clientY ?? box.top + box.height / 2) - box.top;
    const at = [(view.scrollLeft + px - shift[0]) / scale, (view.scrollTop + py - shift[1]) / scale];
    scale = clamp(LEAST, value, MOST);
    spread();
    view.scrollLeft = at[0] * scale + shift[0] - px;
    view.scrollTop = at[1] * scale + shift[1] - py;
  }
  const widthFits = () => view.clientWidth / size[0];
  /** The whole width, at most natural size, or somewhat larger in a large full screen. */
  function fit() {
    scale = clamp(LEAST, widthFits(), isFull() ? 1.3 : 1);
    spread();
    view.scrollLeft = 0;
  }
  /** As fit(), but never so small that nobody can read it; from the top, with the centre of the map in the window. */
  function begin() {
    fit();
    // Smaller, if that brings the centre into the window without cutting off the first area.
    scale = Math.max(READABLE, Math.min(scale, (view.clientHeight - foot(64)) / (y.root + high.root)));
    spread();
    view.scrollLeft = 0;
    view.scrollTop = Math.max(0, (y.root + high.root) * scale + shift[1] + foot(64) - view.clientHeight);
  }
  /** Bring nodes into view, as little movement as possible. When there is no room for all, the main one goes first, whole. */
  function look(ids, main) {
    const near = 12, low = foot(60) || near;   // the zoom buttons lie over the lowest part
    const edges = (some) => [Math.min(...some.map(left)) * scale + shift[0] - near, Math.max(...some.map((id) => right(id) + 4)) * scale + shift[0] + near,
      Math.min(...some.map((id) => y[id] - high[id] / 2)) * scale + shift[1] - near, Math.max(...some.map((id) => y[id] + high[id] / 2)) * scale + shift[1] + low];
    for (const some of [ids.filter((id) => els[id]?.isConnected), [main]]) {
      const [l, r, t, b] = edges(some);
      if (r > view.scrollLeft + view.clientWidth) view.scrollLeft = r - view.clientWidth;
      if (l < view.scrollLeft) view.scrollLeft = l;
      if (b > view.scrollTop + view.clientHeight) view.scrollTop = b - view.clientHeight;
      if (t < view.scrollTop) view.scrollTop = t;
    }
  }
  const reveal = (id) => { if (before.has(id)) look([id], id); };

  // ---------- Details ----------
  const against = (text, address) => (text ? label(say.counter) + `<p>${safe(text)}${source(address)}</p>` : '');
  const belongs = (id) => `<p class="faint">${safe(say.part_of).replace('{name}', () => to(id))}</p>`;
  const list = (rows) => `<ul>${rows.map((row) => `<li>${row}</li>`).join('')}</ul>`;
  /** Where a solution hangs: on this question, or on the first one it is meant for. */
  const spot = (s, id) => `${s.for.some((use) => use.question === id) ? id : s.for[0].question}/+${s.id}`;
  const one = (id) => solutions.find((s) => s.id === id);
  /** Who pays and who receives. A label says when the money is not simply spent: an estimate, a promise, a guarantee, a proposal. */
  const fact = (id, i, pays = '') => {
    const { flag, source: address } = Q[id].money[i];
    return `<p class="money">${flag ? `<span class="flag">${safe(words.money_flags[flag])}</span> ` : ''}${safe(words.questions[id].money[i])}${source(address)}${pays}</p>`;
  };
  const paid = (id) => Q[id].money.map(({ solution }, i) => fact(id, i, solution && ` <span class="pays"><span class="faint">${safe(say.pays + colon)}</span>${to(spot(one(solution), id))}</span>`)).join('');
  const paidFor = (solution) => questions.flatMap((q) => q.money.map((m, i) => (m.solution === solution ? fact(q.id, i) : ''))).join('');
  function details(id) {
    const t = T[id];
    let html = `<p class="title">${safe(t.name)}</p>`;
    if (!t.depth) {
      const stuck = questions.filter((q) => q.status === 'unsolved');
      html = `<p class="title">${safe(say.reading_h)}</p><p>${safe(say.reading_p)}</p><p>${safe(say.reading_note)}</p>${label(fill(say.unsolved_h, stuck.length))}`
        + list(stuck.map((q) => `${to(q.id)}<br><span class="faint">${safe(T[q.stage].name)}</span>`));
    } else if (t.depth === 1) {
      html += `<p>${safe(t.ask)}</p><p>${safe(words.stages[id].note)}</p>${label(say.inside)}`
        + list(t.kids.map((k) => `<span class="pair">${to(k)}${mark(T[k].status)}</span>`));
    } else if (t.solution) {
      const text = words.solutions[t.solution.id];
      html = belongs(t.own) + html + `<p>${safe(text.what)}</p>${label(say.stage_reached)}<p>${safe(words.market[t.use.market])}</p>${label(say.works)}<p>${safe(words.maturity[t.use.maturity])}</p>`
        + `${label(say.evidence + colon + words.strength[t.solution.strength])}<p>${safe(text.evidence)}${source(t.solution.source)}</p>`;
      const money = paidFor(t.solution.id);
      if (money) html += label(say.money) + money;
    } else if (t.money) {
      html = belongs(t.own) + html + paid(t.own);
    } else if (t.leaf) {
      html = belongs(t.own) + html + `<p>${mark(t.status)}</p>${t.note ? `<p>${safe(t.note[0])}${source(t.sources?.[0])}</p>${against(t.note[1], t.sources?.[1])}` : ''}`;
    } else html = question(id, html);
    const last = trail.at(-1);
    told.innerHTML = (last ? `<p><button type="button" class="go-to" data-back>← ${safe(fill(say.back, T[last.id].name))}</button></p>` : '') + html;
    panel.scrollTop = 0;
    lid.textContent = t.depth ? t.name : say.reading_h;
  }
  function question(id, html) {
    const q = Q[id], text = words.questions[id], into = relations.map((r, i) => ({ ...r, i })).filter((r) => r.to === id), from = relations.map((r, i) => ({ ...r, i })).filter((r) => r.from === id);
    html = `<p class="faint">${safe(T[q.stage].name)}</p>${html}<p>${safe(text.one)}</p>${mark(q.status) && `<p>${mark(q.status)}</p>`}`;
    html += text.evidence.length ? text.evidence.map((proof, i) => `<p>${safe(proof)}${source(q.sources[i])}</p>`).join('') : `<p class="faint">${safe(words.evidence_none)}</p>`;
    html += against(text.counter, q.counter);
    // What is aimed at it hangs on the map here, or elsewhere when it only helps.
    const aimed = [...(T[`${id}/+`]?.kids ?? []), ...solutions.filter((s) => s.also.includes(id) && !s.for.some((use) => use.question === id)).map((s) => spot(s, id))];
    if (aimed.length) html += label(say.solutions) + list(aimed.map(to));
    if (text.mix) html += label(say.relate) + `<p>${safe(text.mix)}</p>`;
    html += label(say.money) + paid(id);
    const how = (r, side) => safe(words.relation_types[r.type][side]);
    if (into.length) html += label(say.affected_by) + list(into.map((r) => `${to(r.from)}<br><span class="faint">${how(r, 1)}${safe(colon)}</span>${safe(words.relations[r.i])}`));
    if (from.length) html += label(say.affects) + list(from.map((r) => `${to(r.to)}<br><span class="faint">${how(r, 0)}${safe(colon)}</span>${safe(words.relations[r.i])}`));
    if (into.length + from.length) html += `<p><button type="button" class="go-to" data-around>${safe(say.show_related)}</button></p>`;
    const noted = text.parts.map((name, i) => [name, q.parts[i], text.part_notes?.[i], q.part_sources?.[i]]).filter((part) => part[2]);
    if (noted.length) html += label(say.smaller) + noted.map(([name, status, note, sources]) => `<p><b>${safe(name)}</b> ${mark(status)}<br>${safe(note[0])}${source(sources?.[0])}`
      + `${note[1] ? `<br><span class="faint">${safe(say.counter + colon)}${safe(note[1])}${source(sources?.[1])}</span>` : ''}</p>`).join('');
    if (more[id]) html += label(words.more) + `<p><a href="${safe(more[id][0])}">${safe(more[id][1])}</a></p>`;
    return html;
  }

  // ---------- What the reader does ----------
  const choose = (id) => {
    chosen = id;
    around = null;
    details(id ?? 'root');
    if (below) setLid(!!id);
    if (id) tell(T[id].name + (Q[id] || T[id].leaf && words.status[T[id].status] ? comma + words.status[T[id].status] : ''));
  };
  function go(id) {
    under(id, (p) => open.add(p));
    if (only && T[id].depth === 2 && T[id].status !== 'unsolved') setOnly(false);
    choose(id === 'root' ? null : id);
    draw();
    reveal(id);
  }
  function press(e) {
    const box = e.target.closest('.node');
    if (!box) return;
    const id = box.dataset.id, t = T[id], again = chosen === id && !around;
    around = null;
    if (e.target.closest('.count') || t.folder) {
      if (!open.delete(id)) open.add(id);
      return draw(id);
    }
    trail = [];
    choose(t.depth ? id : null);
    if (t.kids.length && t.depth) { if (again && open.has(id)) open.delete(id); else open.add(id); }
    draw(id);
  }
  function step(by) {
    if (!hits.length) return;
    hit = (hit + by + hits.length) % hits.length;
    found.textContent = `${hit + 1} / ${hits.length}`;
    around = null;
    under(hits[hit], (p) => open.add(p));
    draw();
    reveal(hits[hit]);
    tell(`${found.textContent}${comma}${T[hits[hit]].name}`);
  }
  function seek() {
    const plain = (text) => text.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"'), wanted = plain(search.value.trim());
    // Questions first, then their solutions, then the smaller questions.
    const rank = (t) => (t.depth === 2 ? 0 : t.solution ? 1 : 2);
    hits = wanted ? Object.values(T).filter((t) => t.depth > 1 && !t.folder && !t.money && plain(t.name).includes(wanted)).sort((a, b) => rank(a) - rank(b)).map((t) => t.id) : [];
    hit = 0;
    around = null;
    for (const what of ['previous', 'next']) button(what).hidden = hits.length < 2;
    if (hits.length) { setOnly(false); openOnly([]); for (const id of hits) under(id, (p) => open.add(p)); }
    found.textContent = wanted && !hits.length ? say.none_found : '';
    tell(found.textContent);
    if (hits.length) return step(0);
    if (!wanted) { openOnly([]); return first(); }
    draw();                                    // nothing found: the map stays as it is
  }
  /** The buttons zoom around the chosen card when it is in view, and else around the middle. */
  function closer(times) {
    const card = els[chosen]?.isConnected && els[chosen].getBoundingClientRect(), box = view.getBoundingClientRect();
    const [cx, cy] = card ? [(card.left + card.right) / 2, (card.top + card.bottom) / 2] : [];
    if (!card || cx < box.left || cx > box.right || cy < box.top || cy > box.bottom) return zoom(scale * times);
    zoom(scale * times, cx, cy);
    reveal(chosen);
  }
  const covered = [];                          // the page under a full screen: nobody can get into it
  const openOnly = (ids) => { open.clear(); for (const id of ['root', ...ids]) open.add(id); };
  const act = {
    collapse() { openOnly([]); setOnly(false); trail = []; choose(null); draw(); begin(); },
    expand() { openOnly(stages); setOnly(false); around = null; draw(); begin(); },
    only() { setOnly(!only); around = null; if (only) openOnly(stages); draw(); begin(); },
    in: () => closer(1.25),
    out: () => closer(1 / 1.25),
    fit() { fit(); if (chosen) reveal(chosen); },
    previous: () => step(-1),
    next: () => step(1),
    lid() { setLid(lid.getAttribute('aria-expanded') !== 'true'); spread(); if (chosen) reveal(chosen); },
    // The map fills the window it is in, also inside a frame that may not ask the browser for the whole screen.
    full() {
      const on = !isFull();
      board.classList.toggle('full', on);
      if (on) {
        board.popover = 'manual';
        board.showPopover();
        for (let e = board; e !== document.body; e = e.parentElement) covered.push(...[...e.parentElement.children].filter((other) => other !== e && !other.inert));
        for (const e of covered) e.inert = true;
      } else {
        for (const e of covered.splice(0)) e.inert = false;
        board.hidePopover();
        board.removeAttribute('popover');
      }
      document.documentElement.style.overflow = on ? 'hidden' : '';
      button('full').textContent = on ? say.exit_full : say.full;
      shape();
      if (chosen) { fit(); if (scale < READABLE) { scale = READABLE; spread(); } reveal(chosen); } else begin();
      button('full').focus({ preventScroll: true });
    },
  };
  /** Only the related questions and their stages, all in one view. */
  function gather() {
    around = new Set([chosen, ...Object.keys(bonds())]);
    for (const id of around) under(id, (p) => open.add(p));
    open.delete(chosen);
    setOnly(false);
    if (below) setLid(false);
    draw();
    scale = clamp(LEAST, Math.min(widthFits(), view.clientHeight / (size[1] + foot(56))), 1);
    spread();
    view.scrollLeft = view.scrollTop = 0;
  }

  let from = null, moved = false;
  board.addEventListener('click', (e) => {
    if (moved) return;                         // the end of a drag
    const does = e.target.closest('[data-do]')?.dataset.do, next = e.target.closest('[data-go]')?.dataset.go;
    if (does) act[does]();
    else if (next) {
      trail.push({ id: chosen ?? 'root', top: panel.scrollTop });
      go(next);
      told.querySelector('[data-back]').focus({ preventScroll: true });
    } else if (e.target.closest('[data-back]')) {
      const { id, top } = trail.pop();
      go(id);
      if (below) setLid(true);
      panel.scrollTop = top;
      (told.querySelector('[data-back]') ?? els[id].firstChild).focus({ preventScroll: true });
    } else if (e.target.closest('[data-around]')) gather();
    else press(e);
  });
  board.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === search && !e.isComposing) { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
  });
  document.addEventListener('keydown', (e) => {
    if (!isFull()) return;
    if (e.key === 'Escape') act.full();
    if (e.key !== 'Tab') return;
    // From the last button to the first and back, so that nobody drops out of the map.
    const all = [...board.querySelectorAll('button, input, a[href]')].filter((b) => !b.disabled && b.getClientRects().length), end = e.shiftKey ? all[0] : all.at(-1);
    if (document.activeElement !== end && board.contains(document.activeElement)) return;
    e.preventDefault();
    (e.shiftKey ? all.at(-1) : all[0]).focus();
  });
  search.addEventListener('input', (e) => { if (!e.isComposing) seek(); });
  search.addEventListener('compositionend', seek);
  view.addEventListener('focusin', (e) => { const id = e.target.closest('.node')?.dataset.id; if (id && e.target.matches(':focus-visible')) reveal(id); });

  // The mouse takes hold of the map.
  view.addEventListener('pointerdown', (e) => { moved = false; if (e.pointerType === 'mouse' && e.button === 0) from = [e.clientX, e.clientY, view.scrollLeft, view.scrollTop]; });
  view.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dx = e.clientX - from[0], dy = e.clientY - from[1];
    if (!moved && Math.abs(dx) + Math.abs(dy) > 5) { moved = true; view.classList.add('drag'); view.setPointerCapture(e.pointerId); }
    if (moved) { view.scrollLeft = from[2] - dx; view.scrollTop = from[3] - dy; }
  });
  const release = () => { from = null; view.classList.remove('drag'); setTimeout(() => { moved = false; }); };
  view.addEventListener('pointerup', release);
  view.addEventListener('pointercancel', release);
  view.addEventListener('pointerleave', () => { if (!moved) from = null; });

  // Ctrl and the wheel, or two fingers on a trackpad. The plain wheel scrolls the map, and at its end the page.
  view.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(scale * Math.exp(-clamp(-60, e.deltaY, 60) * .01), e.clientX, e.clientY); } }, { passive: false });
  let pinch = null, start = 1;
  view.addEventListener('gesturestart', (e) => { e.preventDefault(); start = scale; });                                  // Safari on a Mac
  view.addEventListener('gesturechange', (e) => { e.preventDefault(); if (!pinch) zoom(start * e.scale, e.clientX, e.clientY); });

  // Two fingers on the glass: the point between them stays between them. One finger scrolls by itself.
  const spanned = ([a, b]) => ({ far: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
  view.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { e.preventDefault(); pinch = { ...spanned(e.touches), scale }; } }, { passive: false });
  view.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const now = spanned(e.touches);
    zoom(pinch.scale * now.far / pinch.far, pinch.x, pinch.y);
    view.scrollLeft -= now.x - pinch.x;
    view.scrollTop -= now.y - pinch.y;
    pinch = { ...now, scale };
  }, { passive: false });
  for (const end of ['touchend', 'touchcancel']) view.addEventListener(end, (e) => { if (e.touches.length < 2) pinch = null; });

  // ---------- The room there is ----------
  function shape() {
    const room = isFull() ? board.offsetWidth : document.documentElement.clientWidth, was = [below, snug];     // never a width that depends on the answer
    [below, snug] = [room < 940, room < 1200];
    board.classList.toggle('below', below);
    board.classList.toggle('snug', snug);
    if (was[0] !== below || was[1] !== snug) draw();
    else spread();
  }
  atlas.append(board);
  details('root');
  shape();
  function first() {
    // The most telling area is open at the start, when it can be read without hiding how the map is made.
    open.add('S');
    draw();
    if (widthFits() < READABLE) { open.delete('S'); draw(); }
    begin();
  }
  first();
  let touched = false;
  board.addEventListener('pointerdown', () => { touched = true; });
  board.addEventListener('keydown', () => { touched = true; });
  board.addEventListener('wheel', () => { touched = true; }, { passive: true });
  new ResizeObserver(() => { const old = view.clientWidth; shape(); if (!touched && old) first(); }).observe(board);
  document.fonts.ready.then(() => { draw(); if (!touched) first(); });
}
}

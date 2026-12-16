/* Lexicon web front end.
 * Every action calls the Java WebServer, which runs the same Trie_map / database / FileManager
 * code as the console menu. The "Under the hood" card explains which part of that code ran. */

const $ = (sel, el = document) => el.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = s => s.trim().toLowerCase();
const isValidWord = w => /^[a-z]{1,100}$/.test(w);

const state = { words: [], db: null, op: null };

/* ---------- API ---------- */
async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  const type = res.headers.get('content-type') || '';
  const body = type.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw new Error(body && body.error ? body.error : `Request failed (${res.status})`);
  return body;
}
const form = obj => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(obj).toString()
});

async function refresh() {
  try {
    const [status, words] = await Promise.all([api('/api/status'), api('/api/words')]);
    state.words = words;
    state.db = status.db;
    $('#word-count').textContent = status.count;
    const chip = $('#db-chip');
    chip.className = 'chip ' + (status.db ? 'ok' : 'warn');
    $('#db-label').textContent = status.db ? 'MySQL connected' : 'In-memory mode (no MySQL)';
    chip.title = status.db ? 'Every change is saved to the storage table' : 'MySQL could not be reached: changes last until the server stops';
  } catch (e) {
    $('#db-chip').className = 'chip bad';
    $('#db-label').textContent = 'Server not reachable';
  }
}
const wordSet = () => new Set(state.words.map(w => w.word));

/* ---------- Java HashMap maths (for the trace) ---------- */
function javaHash(s) {
  let h = 0;
  for (const ch of s) h = (Math.imul(31, h) + ch.charCodeAt(0)) | 0;
  return h;
}
function bucketOf(word) {
  const h = javaHash(word);
  const spread = h ^ (h >>> 16);
  let cap = 16;
  while (state.words.length > cap * 0.75) cap *= 2;
  return { h, cap, idx: spread & (cap - 1) };
}
// how many letters of `word` already have a node in the trie
function sharedPrefixLen(word, except = null) {
  let best = 0;
  for (const { word: w } of state.words) {
    if (w === except) continue;
    let i = 0;
    while (i < w.length && i < word.length && w[i] === word[i]) i++;
    if (i > best) best = i;
  }
  return best;
}

/* ---------- trace card ---------- */
function trace(title, steps) {
  $('#trace-op').textContent = title;
  $('#trace').innerHTML = steps.map((s, i) => `
    <li class="${s.kind || ''}" style="animation-delay:${i * 70}ms">
      <span class="what">${s.what}</span>
      ${s.code ? `<code class="code">${s.code}</code>` : ''}
    </li>`).join('');
}
const S = v => `<span class="s">"${esc(v)}"</span>`;
const R = v => `<span class="r">${esc(v)}</span>`;
const KW = v => `<span class="kw">${v}</span>`;

function hashStep(word, found) {
  const b = bucketOf(word);
  return {
    kind: 'hash',
    what: `HashMap looks up <b>${esc(word)}</b>: hashes it to one bucket, no scanning`,
    code: `map.containsKey(${S(word)}) → ${R(found)}\nhashCode = ${b.h}, bucket ${b.idx} of ${b.cap}`
  };
}
function sqlStep(sql, args) {
  if (!state.db) return { kind: 'sql', what: 'MySQL is not connected, so this change stays in memory only', code: `${KW('database.online')} = false` };
  return { kind: 'sql', what: 'Saved to MySQL with a PreparedStatement (safe from SQL injection)', code: `${sql}\n-- ? = ${args.map(a => S(a)).join(', ')}` };
}

/* ---------- trie drawing ---------- */
async function drawTrie(prefix = '', focus = '') {
  const wrap = $('#trie');
  let depth = 3;
  if (focus && focus.startsWith(prefix)) depth = Math.min(8, Math.max(3, focus.length - prefix.length));
  let sub;
  try { sub = await api(`/api/trie?p=${encodeURIComponent(prefix)}&depth=${depth}`); }
  catch { wrap.innerHTML = '<p class="none">Could not load the trie.</p>'; return; }

  $('#trie-caption').textContent = prefix ? `root → ${prefix.split('').join(' → ')}` : 'root';
  if (!sub) { wrap.innerHTML = `<p class="none">No node for “${esc(prefix)}”: no word starts with it.</p>`; return; }

  // ancestors from root down to the prefix node, drawn as a chain
  const words = wordSet();
  let tree = sub;
  if (prefix) {
    tree.ch = prefix[prefix.length - 1];
    for (let i = prefix.length - 1; i >= 0; i--) {
      const path = prefix.slice(0, i);
      tree = { ch: i === 0 ? '' : path[path.length - 1], path, end: words.has(path), childCount: 1, children: [tree], chain: true };
    }
  }
  tree.root = true;
  const target = focus || prefix;

  // layout: leaves get a column each, parents sit over their children
  const DX = 34, DY = 54, R = 14;
  let col = 0, maxDepth = 0;
  (function place(n, d) {
    n.d = d; maxDepth = Math.max(maxDepth, d);
    const kids = n.children || [];
    if (!kids.length) { n.x = col++; return; }
    kids.forEach(k => place(k, d + 1));
    n.x = (kids[0].x + kids[kids.length - 1].x) / 2;
  })(tree, 0);

  const W = Math.max(col * DX + 40, 300), H = maxDepth * DY + 70;
  const X = n => 20 + DX / 2 + n.x * DX + (W - 40 - col * DX) / 2, Y = n => 28 + n.d * DY;
  const on = n => target.startsWith(n.path) && (n.path.length > 0 || true);
  let edges = '', nodes = '';
  (function draw(n) {
    for (const k of n.children || []) {
      const hot = on(k) && target.length > 0;
      edges += `<path class="te${hot ? ' on' : ''}" d="M${X(n)},${Y(n) + R} C${X(n)},${Y(n) + DY / 2} ${X(k)},${Y(k) - DY / 2} ${X(k)},${Y(k) - R}"/>`;
      draw(k);
    }
    const hidden = n.childCount - (n.children ? n.children.length : 0);
    const cls = ['tn', n.root && 'root', n.end && 'end', on(n) && target && !n.root && 'on'].filter(Boolean).join(' ');
    nodes += `<g class="${cls}" data-path="${n.path}" data-end="${n.end}">
      <title>${n.root ? 'root' : esc(n.path)}${n.end ? ' (a word)' : ''}</title>
      <circle cx="${X(n)}" cy="${Y(n)}" r="${R}"/>
      <text x="${X(n)}" y="${Y(n)}">${n.root ? '•' : esc(n.ch)}</text>
      ${hidden > 0 && !n.chain ? `<text class="more" x="${X(n)}" y="${Y(n) + R + 11}">+${hidden}</text>` : ''}
    </g>`;
  })(tree);

  wrap.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${edges}${nodes}</svg>`;
  wrap.querySelectorAll('.tn').forEach(g => g.addEventListener('click', () => {
    const p = g.dataset.path;
    if (g.dataset.end === 'true') { show('define', p); } else { show('prefix', p); }
  }));
  // keep the focused word in view
  const hot = [...wrap.querySelectorAll('.tn.on')].pop();
  if (hot) { const c = hot.querySelector('circle'); wrap.scrollLeft = Math.max(0, +c.getAttribute('cx') - wrap.clientWidth / 2); }
}

/* ---------- small UI helpers ---------- */
let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = 'toast', 2600);
}
const debounce = (fn, ms = 160) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const hl = (word, prefix) => prefix && word.startsWith(prefix) ? `<b>${esc(prefix)}</b>${esc(word.slice(prefix.length))}` : esc(word);

function header(n, title, lede, badges) {
  const b = { hash: 'HashMap', trie: 'Trie', sql: 'MySQL' };
  return `<p class="eyebrow">MENU OPTION <b>${n}</b></p>
    <div class="badges">${badges.map(k => `<span class="badge ${k}"><i class="tag-dot t-${k}"></i>${b[k]}</span>`).join('')}</div>
    <h2>${title}</h2><p class="lede">${lede}</p>`;
}

// word input with live Trie suggestions underneath
function attachSuggest(input, onPick) {
  const box = document.createElement('div');
  box.className = 'suggest';
  input.parentElement.appendChild(box);
  let items = [], hi = -1;
  const render = () => {
    box.innerHTML = items.map((w, i) => `<button type="button" class="${i === hi ? 'hl' : ''}" data-w="${w.word}">
      <span class="w">${hl(w.word, clean(input.value))}</span><span class="d">${esc(w.def)}</span></button>`).join('');
    box.classList.toggle('open', items.length > 0);
  };
  input.addEventListener('input', debounce(async () => {
    const p = clean(input.value);
    if (!p || !isValidWord(p)) { items = []; render(); return; }
    try { items = (await api(`/api/prefix?p=${p}&defs=1`)).words.filter(w => w.word !== p).slice(0, 7); } catch { items = []; }
    hi = -1; render();
  }));
  input.addEventListener('keydown', e => {
    if (!box.classList.contains('open')) return;
    if (e.key === 'ArrowDown') { hi = (hi + 1) % items.length; render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { hi = (hi - 1 + items.length) % items.length; render(); e.preventDefault(); }
    else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); pick(items[hi].word); }
    else if (e.key === 'Escape') { items = []; render(); }
  });
  const pick = w => { input.value = w; items = []; render(); onPick(w); };
  box.addEventListener('mousedown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); pick(b.dataset.w); } });
  input.addEventListener('blur', () => setTimeout(() => { items = []; render(); }, 120));
}

/* ---------- the 8 options ---------- */
const ops = {

  /* 1. insert */
  insert(panel) {
    panel.innerHTML = header(1, 'Insert a word',
      'The word is added to the Trie letter by letter, its definition goes into the HashMap, and the pair is saved as a row in MySQL.',
      ['hash', 'trie', 'sql']) + `
      <form id="f">
        <div class="field"><label for="w">Word <span class="muted">(letters a–z, stored in lowercase)</span></label>
          <input class="input big" id="w" autocomplete="off" placeholder="e.g. algorithm" maxlength="100">
          <span class="hint" id="wh">&nbsp;</span></div>
        <div class="field"><label for="d">Definition</label>
          <textarea class="textarea" id="d" placeholder="A step-by-step procedure for solving a problem"></textarea></div>
        <button class="btn" id="go">Insert word</button>
      </form>
      <div class="result" id="out"></div>`;
    const w = $('#w'), d = $('#d'), wh = $('#wh');
    const check = () => {
      const v = clean(w.value);
      if (!v) { wh.innerHTML = '&nbsp;'; wh.className = 'hint'; return; }
      if (!isValidWord(v)) { wh.textContent = 'A word can only contain letters a–z.'; wh.className = 'hint err'; }
      else if (wordSet().has(v)) { wh.textContent = `“${v}” is already in the dictionary.`; wh.className = 'hint err'; }
      else { const k = sharedPrefixLen(v); wh.textContent = k ? `Shares the path “${v.slice(0, k)}” with existing words, ${v.length - k} new node(s) needed.` : `${v.length} new node(s) will be created.`; wh.className = 'hint'; }
    };
    w.addEventListener('input', debounce(() => { check(); const v = clean(w.value); if (isValidWord(v)) drawTrie(v.slice(0, Math.max(0, v.length - 3)), v); }, 120));
    $('#f').addEventListener('submit', async e => {
      e.preventDefault();
      const word = clean(w.value), def = d.value.trim();
      const shared = sharedPrefixLen(word);
      try {
        await api('/api/words', form({ word, def }));
        trace(`insert("${word}")`, [
          { kind: 'hash', what: 'Checked the word: a–z only, and not already in the HashMap', code: `isValidWord(${S(word)}) → ${R('true')}\nmap.containsKey(${S(word)}) → ${R('false')}` },
          { kind: 'trie', what: `Walked the Trie: <b>${shared}</b> node(s) reused, <b>${word.length - shared}</b> new node(s) created, last one marked as a word end`, code: `for each letter: idx = ch - 'a'\n${word.split('').map((c, i) => `${c}[${c.charCodeAt(0) - 97}]${i < shared ? '' : '+'}`).join(' → ')}\ncur.isEnd = ${R('true')}` },
          { kind: 'hash', what: `Stored the definition in the HashMap (bucket ${bucketOf(word).idx})`, code: `map.put(${S(word)}, ${S(def.length > 28 ? def.slice(0, 28) + '…' : def)})` },
          sqlStep(`${KW('insert into')} storage ${KW('values')}(?, ?);`, [word, def.length > 20 ? def.slice(0, 20) + '…' : def])
        ]);
        await refresh();
        $('#out').innerHTML = entry(word, def, 'just added');
        toast(`“${word}” inserted`);
        w.value = ''; d.value = ''; check();
        drawTrie(word.slice(0, Math.max(0, word.length - 3)), word);
      } catch (err) {
        toast(err.message, true);
        trace(`insert("${word}")`, [{ kind: 'fail', what: esc(err.message) }]);
      }
    });
    w.focus();
  },

  /* 2. exists */
  exists(panel, preset) {
    panel.innerHTML = header(2, 'Check if a word exists',
      'A single <code>map.containsKey()</code> call. The HashMap hashes the word to one bucket, so the answer takes the same time for 10 words or 10 million.',
      ['hash']) + `
      <form id="f" class="field"><div class="row">
        <input class="input big" id="w" autocomplete="off" placeholder="Type a word…">
        <button class="btn">Check</button></div></form>
      <div class="result" id="out"></div>`;
    const w = $('#w');
    const run = async word => {
      word = clean(word); if (!word) return;
      const r = await api(`/api/exists?word=${encodeURIComponent(word)}`);
      $('#out').innerHTML = r.exists
        ? `<div class="verdict yes"><div class="icon">✓</div><div><h3>“${esc(word)}” exists</h3><p>Found in the HashMap.</p></div></div>`
        : `<div class="verdict no"><div class="icon">✕</div><div><h3>“${esc(word)}” does not exist</h3><p>Not in the dictionary. You can add it with option 1.</p></div></div>`;
      trace(`search("${word}")`, [hashStep(word, r.exists)]);
      drawTrie(r.exists ? word.slice(0, Math.max(0, word.length - 3)) : '', r.exists ? word : '');
    };
    attachSuggest(w, run);
    $('#f').addEventListener('submit', e => { e.preventDefault(); run(w.value); });
    if (preset) { w.value = preset; run(preset); }
    w.focus();
  },

  /* 3. define */
  define(panel, preset) {
    panel.innerHTML = header(3, 'Get the definition of a word',
      'Look up a word: suggestions come from the Trie as you type, and the definition is read straight out of the HashMap.',
      ['hash']) + `
      <form id="f" class="field"><div class="row">
        <input class="input big" id="w" autocomplete="off" placeholder="Look up a word…">
        <button class="btn">Define</button></div></form>
      <div class="result" id="out"></div>`;
    const w = $('#w');
    const run = async word => {
      word = clean(word); if (!word) return;
      try {
        const r = await api(`/api/define?word=${encodeURIComponent(word)}`);
        $('#out').innerHTML = entry(r.word, r.def);
        trace(`getDefination("${word}")`, [hashStep(word, true),
          { kind: 'hash', what: 'Read the definition from the same bucket', code: `map.get(${S(word)})\n→ ${S(r.def.length > 34 ? r.def.slice(0, 34) + '…' : r.def)}` }]);
        drawTrie(word.slice(0, Math.max(0, word.length - 3)), word);
      } catch (err) {
        $('#out').innerHTML = `<div class="verdict no"><div class="icon">?</div><div><h3>No entry for “${esc(word)}”</h3><p>${esc(err.message)}</p></div></div>`;
        trace(`getDefination("${word}")`, [hashStep(word, false), { kind: 'fail', what: 'Nothing to return, the word is not a key in the map' }]);
      }
    };
    attachSuggest(w, run);
    $('#f').addEventListener('submit', e => { e.preventDefault(); run(w.value); });
    if (preset) { w.value = preset; run(preset); } else drawTrie('');
    w.focus();
  },

  /* 4. prefix */
  prefix(panel, preset) {
    panel.innerHTML = header(4, 'Words that start with a prefix',
      'The Trie walks down one node per letter of the prefix, then a depth-first search collects every word below that node. Results update as you type.',
      ['trie']) + `
      <div class="field"><input class="input big" id="w" autocomplete="off" placeholder="Type a prefix, e.g. ap"></div>
      <div class="result" id="out"></div>`;
    const w = $('#w');
    const run = async () => {
      const p = clean(w.value);
      if (!p) { $('#out').innerHTML = `<div class="empty-state">Start typing to see suggestions from the Trie.</div>`; drawTrie(''); return; }
      if (!isValidWord(p)) { $('#out').innerHTML = `<div class="empty-state">A prefix can only contain letters a–z.</div>`; return; }
      const r = await api(`/api/prefix?p=${p}&defs=1`);
      $('#out').innerHTML = r.words.length
        ? `<p class="count-line"><b>${r.words.length}</b> word${r.words.length > 1 ? 's' : ''} start with “${esc(p)}”, in A–Z order</p>
           <div class="word-grid">${r.words.map(x => `<button class="word-card" data-w="${x.word}"><span class="w">${hl(x.word, p)}</span><span class="d">${esc(x.def)}</span></button>`).join('')}</div>`
        : `<div class="empty-state">No words match “${esc(p)}”.</div>`;
      $('#out').querySelectorAll('.word-card').forEach(b => b.addEventListener('click', () => show('define', b.dataset.w)));
      const walk = [];
      for (let i = 0; i < p.length; i++) walk.push(`${p[i]}[${p.charCodeAt(i) - 97}]`);
      trace(`allPrefixWords("${p}")`, [
        { kind: r.startsWith ? 'trie' : 'fail', what: r.startsWith ? `Walked ${p.length} node(s) down from the root` : 'The walk stopped: a child slot was null, so no word has this prefix', code: `root → ${walk.join(' → ')}${r.startsWith ? '' : ' ✕'}` },
        ...(r.startsWith ? [{ kind: 'trie', what: `Depth-first search below “${esc(p)}”, children visited a→z, so results are already sorted`, code: `dfs(cur, ${S(p)}, res)\nres.size() = ${R(r.words.length)}` }] : [])
      ]);
      drawTrie(r.startsWith ? p : '', p);
    };
    w.addEventListener('input', debounce(run, 120));
    if (preset) w.value = preset;
    run(); w.focus();
  },

  /* 5. all words */
  async all(panel) {
    await refresh();
    const ws = state.words;
    const groups = {};
    ws.forEach(x => (groups[x.word[0]] ||= []).push(x));
    panel.innerHTML = header(5, 'All words, A to Z',
      '<code>allWords()</code> is a depth-first search from the root that visits the 26 child slots in order a→z, so the words come out sorted with no sort step.',
      ['trie', 'hash']) + `
      <div class="az-bar">${'abcdefghijklmnopqrstuvwxyz'.split('').map(c => groups[c] ? `<a href="#g-${c}">${c.toUpperCase()}</a>` : `<span>${c.toUpperCase()}</span>`).join('')}</div>
      ${ws.length ? Object.keys(groups).map(c => `
        <section class="letter-group" id="g-${c}">
          <h3>${c.toUpperCase()} <small>${groups[c].length} word${groups[c].length > 1 ? 's' : ''}</small></h3>
          <ul class="dict-list">${groups[c].map(x => `<li><span class="w" data-w="${x.word}">${esc(x.word)}</span><span class="d">${esc(x.def)}</span><button class="x" data-w="${x.word}" title="Remove ${x.word}">Remove</button></li>`).join('')}</ul>
        </section>`).join('') : `<div class="empty-state">The dictionary is empty. Add a word with option 1.</div>`}`;
    panel.querySelectorAll('.az-bar a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $(a.getAttribute('href')).scrollIntoView({ behavior: 'smooth' }); }));
    panel.querySelectorAll('.dict-list .w').forEach(s => s.addEventListener('click', () => show('define', s.dataset.w)));
    panel.querySelectorAll('.dict-list .x').forEach(b => b.addEventListener('click', () => show('remove', b.dataset.w)));
    trace('allWords()', [
      { kind: 'trie', what: 'Called with an empty prefix, so the search starts at the root', code: `allWords() → allPrefixWords(${S('')})` },
      { kind: 'trie', what: 'DFS visits childs[0] (a) to childs[25] (z) at every node', code: `dfs(root, ${S('')}, res)\n${Object.keys(groups).length} first letters, ${ws.length} words` },
      { kind: 'hash', what: 'Each word’s definition is fetched from the HashMap', code: `for (w : all) tm.getDefination(w)` }
    ]);
    drawTrie('');
  },

  /* 6. remove */
  remove(panel, preset) {
    panel.innerHTML = header(6, 'Remove a word',
      'The word is unmarked in the Trie and nodes no other word needs are pruned on the way back up, then it is removed from the HashMap and deleted from MySQL.',
      ['hash', 'trie', 'sql']) + `
      <div class="field"><div class="row">
        <input class="input big" id="w" autocomplete="off" placeholder="Word to remove…">
      </div></div>
      <div class="result" id="out"></div>`;
    const w = $('#w');
    const load = word => {
      word = clean(word);
      const hit = state.words.find(x => x.word === word);
      if (!word) { $('#out').innerHTML = ''; return; }
      if (!hit) { $('#out').innerHTML = `<div class="empty-state">“${esc(word)}” is not in the dictionary.</div>`; return; }
      const keep = sharedPrefixLen(word, word);
      $('#out').innerHTML = entry(hit.word, hit.def) + `
        <div class="actions"><button class="btn danger" id="rm">Remove “${esc(word)}”</button><button class="btn ghost" id="cancel">Cancel</button></div>
        <p class="hint" style="margin-top:10px">${keep === word.length ? 'Other words continue past this one, so only its end mark is cleared.' : `${word.length - keep} node(s) will be pruned from the Trie.`}</p>`;
      drawTrie(word.slice(0, Math.max(0, word.length - 3)), word);
      $('#cancel').onclick = () => { w.value = ''; $('#out').innerHTML = ''; };
      $('#rm').onclick = async () => {
        try {
          await api(`/api/words?word=${encodeURIComponent(word)}`, { method: 'DELETE' });
          trace(`remove("${word}")`, [
            hashStep(word, true),
            { kind: 'trie', what: keep === word.length ? 'Cleared the end mark; the nodes stay because longer words use them' : `Recursed to the last letter, then pruned <b>${word.length - keep}</b> node(s) that had no other word`, code: `removeFromTrie(root, ${S(word)}, 0)\ncur.isEnd = ${R('false')}\nif (!child.isEnd && !hasChilds(child))
    cur.childs[idx] = null` },
            { kind: 'hash', what: 'Removed the key from the HashMap', code: `map.remove(${S(word)})` },
            sqlStep(`${KW('delete from')} storage ${KW('where')} word = ?;`, [word])
          ]);
          await refresh();
          toast(`“${word}” removed`);
          $('#out').innerHTML = `<div class="verdict yes"><div class="icon">✓</div><div><h3>“${esc(word)}” was removed</h3><p>${state.db ? 'Deleted from the HashMap, the Trie and the MySQL table.' : 'Deleted from the HashMap and the Trie.'}</p></div></div>`;
          w.value = '';
          drawTrie(word.slice(0, Math.max(0, keep - 1)), word.slice(0, keep));
        } catch (err) { toast(err.message, true); }
      };
    };
    attachSuggest(w, load);
    w.addEventListener('input', debounce(() => load(w.value), 200));
    if (preset) { w.value = preset; load(preset); }
    w.focus();
  },

  /* 7. import */
  import(panel) {
    panel.innerHTML = header(7, 'Import words from a file',
      'Each line is <code>word: definition</code>. <code>FileManager.importFile()</code> adds every new, valid word to the Trie and HashMap and saves it to MySQL. Existing or invalid lines are skipped.',
      ['trie', 'hash', 'sql']) + `
      <label class="drop" id="drop"><input type="file" id="file" accept=".txt,text/plain" hidden>
        <b>Choose a .txt file</b> or drop it here</label>
      <div class="field"><label for="t">…or paste lines</label>
        <textarea class="textarea mono" id="t" placeholder="debug: To find and fix errors in a program&#10;encapsulation: Wrapping data and methods together in one class&#10;polymorphism: The ability of a method to take many forms"></textarea></div>
      <div id="prev"></div>
      <div class="actions"><button class="btn sql" id="go" disabled>Import</button>
        <button class="btn ghost" id="sample">Use sample-import.txt</button></div>
      <div class="result" id="out"></div>`;
    const t = $('#t'), drop = $('#drop');
    const preview = () => {
      const seen = wordSet(), rows = [];
      for (let line of t.value.split(/\r?\n/)) {
        line = line.replace(/﻿/g, '').trim();
        if (!line) continue;
        const c = line.indexOf(':');
        if (c < 0) { rows.push({ word: line, def: '', s: 'bad', why: 'no colon' }); continue; }
        const word = line.slice(0, c).trim().toLowerCase(), def = line.slice(c + 1).trim();
        let s = 'add', why = 'new';
        if (!isValidWord(word)) { s = 'bad'; why = 'not a–z'; }
        else if (!def) { s = 'bad'; why = 'no definition'; }
        else if (seen.has(word)) { s = 'skip'; why = 'already exists'; }
        else seen.add(word);
        rows.push({ word, def, s, why });
      }
      const n = rows.filter(r => r.s === 'add').length;
      $('#go').disabled = n === 0;
      $('#go').textContent = n ? `Import ${n} word${n > 1 ? 's' : ''}` : 'Import';
      $('#prev').innerHTML = rows.length ? `<div class="preview"><table><thead><tr><th>Word</th><th>Definition</th><th></th></tr></thead><tbody>
        ${rows.map(r => `<tr><td class="w">${esc(r.word)}</td><td>${esc(r.def)}</td><td><span class="pill ${r.s}">${r.why}</span></td></tr>`).join('')}</tbody></table></div>` : '';
    };
    const readFile = f => f && f.text().then(txt => { t.value = txt; preview(); });
    t.addEventListener('input', debounce(preview, 150));
    $('#file').addEventListener('change', e => readFile(e.target.files[0]));
    ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
    drop.addEventListener('drop', e => { e.preventDefault(); readFile(e.dataTransfer.files[0]); });
    $('#sample').addEventListener('click', () => {
      t.value = 'debug: To find and fix errors in a program\nencapsulation: Wrapping data and methods together in one class\npolymorphism: The ability of a method to take many forms';
      preview();
    });
    $('#go').addEventListener('click', async () => {
      try {
        const r = await api('/api/import', { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: t.value });
        trace('FileManager.importFile()', [
          { kind: 'trie', what: 'Read every line, split at the first colon, lowercased the word', code: `Files.readAllLines(file)\nline.indexOf(':')` },
          { kind: 'hash', what: `Skipped ${r.skipped} line(s): invalid word, empty definition, or <code>tm.search(word)</code> already true` },
          { kind: 'trie', what: `Inserted <b>${r.added}</b> new word(s) into the Trie and HashMap`, code: `tm.insert(word, def)` },
          r.saved ? { kind: 'sql', what: `Saved ${r.added} row(s) to MySQL`, code: `database.saveInDB(word, def)` } : sqlStep()
        ]);
        await refresh();
        toast(`${r.added} word(s) imported`);
        $('#out').innerHTML = `<div class="verdict yes"><div class="icon">${r.added}</div><div><h3>${r.added} new word${r.added === 1 ? '' : 's'} imported</h3><p>${r.skipped} line(s) skipped (already present or invalid).</p></div></div>`;
        preview();
        drawTrie('');
      } catch (err) { toast(err.message, true); }
    });
  },

  /* 8. export */
  async export(panel) {
    await refresh();
    const ws = state.words;
    panel.innerHTML = header(8, 'Export words to a file',
      '<code>FileManager.exportFile()</code> writes one <code>word: definition</code> line per word, in A–Z order from the Trie. The file can be imported again with option 7.',
      ['trie', 'hash']) + `
      <p class="count-line"><b>${ws.length}</b> line${ws.length === 1 ? '' : 's'} · dictionary-export.txt</p>
      <div class="file-box">${ws.map(x => `<span class="k">${esc(x.word)}</span>: ${esc(x.def)}`).join('\n') || '(empty)'}</div>
      <div class="actions"><a class="btn" id="dl" href="/api/export" download>Download .txt</a>
        <button class="btn ghost" id="copy">Copy to clipboard</button></div>`;
    $('#dl').addEventListener('click', () => {
      trace('FileManager.exportFile()', [
        { kind: 'trie', what: 'Got every word in A–Z order from the Trie', code: 'tm.allWords()' },
        { kind: 'hash', what: 'Added each definition from the HashMap', code: `word + ": " + tm.getDefination(word)` },
        { kind: '', what: `Wrote ${ws.length} line(s) as UTF-8 and sent the file to the browser`, code: 'Files.write(path, lines, UTF_8)' }
      ]);
      toast('Export downloaded');
    });
    $('#copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(ws.map(x => `${x.word}: ${x.def}`).join('\n')); toast('Copied'); }
      catch { toast('Copy is not allowed here', true); }
    });
    trace('exportFile() preview', [
      { kind: 'trie', what: 'Lines come from <code>allWords()</code>, already sorted by the Trie', code: `${ws.length} words` }
    ]);
    drawTrie('');
  }
};

function entry(word, def, note) {
  const b = bucketOf(word);
  return `<article class="entry"><h3 class="word">${esc(word)}</h3>
    <p class="meta">${note ? esc(note) + ' · ' : ''}${word.length} letters · HashMap bucket ${b.idx}/${b.cap}</p>
    <p class="def">${esc(def)}</p></article>`;
}

/* ---------- navigation ---------- */
function show(op, preset) {
  state.op = op;
  document.querySelectorAll('#menu button').forEach(b => b.classList.toggle('active', b.dataset.op === op));
  const panel = $('#panel');
  panel.style.animation = 'none'; void panel.offsetWidth; panel.style.animation = '';
  $('#trace-op').textContent = 'waiting';
  $('#trace').innerHTML = '<li class="empty">Run this option to see each step the Java code takes.</li>';
  ops[op](panel, preset);
  if (location.hash !== '#' + op) history.replaceState(null, '', '#' + op);
  if (window.innerWidth < 820) panel.scrollIntoView({ behavior: 'smooth' });
}
document.querySelectorAll('#menu button').forEach(b => b.addEventListener('click', () => show(b.dataset.op)));

// keyboard: press 1-8 like the console menu (when not typing)
document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  const names = Object.keys(ops), n = parseInt(e.key, 10);
  if (n >= 1 && n <= 8) show(names[n - 1]);
});

refresh().then(() => {
  const start = location.hash.slice(1);
  show(ops[start] ? start : 'define');
});

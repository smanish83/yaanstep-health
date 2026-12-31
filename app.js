(function () {
'use strict';
const P = window.Program, $ = document.getElementById('app'), toastEl = document.getElementById('toast');
const store = {get(k) { try { return localStorage.getItem(k); } catch (e) { return null; }}, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} }};
/* The key arrives after # (never sent to the web host), is remembered on this device and removed from the address bar. */
const m = location.hash.match(/k=([\w-]{32,})/);
let key = m ? m[1] : store.get('hk'); if (m) { store.set('hk', key); history.replaceState(null, '', '/'); }
const S = {list: [], claude: false, id: null, d: null, view: 'home', day: P.iso(new Date()), chart: 'weight', dirty: false, chat: []};
const today = () => P.iso(new Date());

function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  for (const k in a || {}) { const v = a[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = !!v; else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
function sv(tag, a, ...kids) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) e.setAttribute(k, a[k]); e.append(...kids); return e; }
let tt; const toast = t => { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('on'), 3500); };
async function api(action, data) {
  let r; try { r = await fetch(window.HEALTH_API, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({key, action, ...data})}); r = await r.json(); } catch (e) { throw new Error('Could not reach your data. Check your connection and try again.'); }
  if (!r.ok) { if (r.error === 'private') { store.del('hk'); key = null; locked(); } throw new Error(r.error === 'private' ? 'This link is not valid.' : r.error); }
  return r.data;
}
const show = (...x) => { $.replaceChildren(...x.flat(9).filter(Boolean)); };
const fmt = (s, o) => P.D(s).toLocaleDateString('en-US', o || {month: 'short', day: 'numeric'});
const num = (v, d = 1) => v == null || isNaN(v) ? '–' : (+v).toFixed(d).replace(/\.0$/, '');
const dirtyOk = () => !S.dirty || confirm('You have entries that are not saved. Leave without saving?');

function locked() { show(h('div', {class: 'pick'}, h('h1', {}, 'This page is private'), h('p', {class: 'muted'}, 'Open it with the full link you were given.'))); }
async function start() {
  if (!key) return locked();
  if (!window.HEALTH_API) return show(h('div', {class: 'pick'}, h('h1', {}, 'Almost ready'), h('p', {class: 'muted'}, 'The data connection has not been set up yet.')));
  show(h('div', {class: 'pick'}, h('p', {class: 'muted'}, 'Opening…')));
  try { const r = await api('profiles'); S.list = r.profiles; S.claude = r.claude; } catch (e) { if (key) show(h('div', {class: 'pick'}, h('h1', {}, 'Could not open'), h('p', {}, e.message), h('button', {class: 'btn', onclick: start}, 'Try again'))); return; }
  const last = store.get('hp'); if (S.list.some(p => p.id === last)) open(last); else picker();
}
const avatar = p => h('span', {class: 'av b' + S.list.findIndex(x => x.id === p.id)}, p.name[0]);
function picker() {
  S.id = null; S.d = null; document.title = 'Health';
  show(h('main', {class: 'pick'}, h('h1', {}, 'Who is checking in?'), h('div', {class: 'ps'}, S.list.map(p => h('button', {onclick: () => open(p.id)}, avatar(p), p.name, h('span', {class: 'small muted'}, p.ready ? 'Open my plan' : 'Set up my goals')))), h('p', {class: 'small muted'}, 'Profiles have no passwords, so everyone with this link can see and edit every profile.')));
}
async function open(id) {
  if (S.id !== id) S.chat = [];
  S.id = id; store.set('hp', id); show(h('div', {class: 'pick'}, h('p', {class: 'muted'}, 'Loading…')));
  try { S.d = await api('load', {profile: id}); } catch (e) { if (key) show(h('div', {class: 'pick'}, h('p', {}, e.message), h('button', {class: 'btn', onclick: () => open(id)}, 'Try again'), h('button', {class: 'btn ghost', onclick: picker}, 'Choose a profile'))); return; }
  S.day = today(); S.dirty = false; S.view = S.d.profile.setupDone ? 'home' : 'settings'; render();
}
const me = () => S.list.find(p => p.id === S.id);
function render() {
  document.title = me().name + ' · Health';
  const go = v => { if (dirtyOk()) { S.dirty = false; S.view = v; render(); scrollTo(0, 0); } };
  const body = {home, ask, settings}[S.view]();
  const title = {home: greeting(), ask: 'Ask Claude', settings: S.d.profile.setupDone ? 'Goals and settings' : 'Let’s set your goals'}[S.view];
  show(h('div', {class: 'wrap'}, h('header', {class: 'top'}, h('h1', {}, title), h('button', {class: 'who', onclick: () => { if (dirtyOk()) { S.dirty = false; picker(); } }, 'aria-label': 'Change profile, now ' + me().name}, avatar(me()), me().name)), body),
    h('nav', {class: 'nav', 'aria-label': 'Pages'}, [['home', 'Home'], ['ask', 'Ask Claude'], ['settings', 'Goals']].map(([k, l]) => h('button', {onclick: () => go(k), 'aria-current': S.view === k ? 'page' : null}, l))));
}
const greeting = () => { const x = new Date().getHours(); return (x < 12 ? 'Good morning, ' : x < 17 ? 'Good afternoon, ' : 'Good evening, ') + me().name; };

/* ---------- Home ---------- */
const MEAS = [['weight', 'Weight', 'lb', 'Weight'], ['waist', 'Waist', 'in', 'Waist'], ['stomach', 'Stomach', 'in', 'Stomach'], ['hips', 'Hips', 'in', 'Hips']];
const series = k => (k === 'weight' ? S.d.log : S.d.body).filter(r => typeof r[k] === 'number').map(r => ({d: r.date, v: r[k]})).sort((a, b) => a.d < b.d ? -1 : 1);
const goalOf = (k, l) => { const p = S.d.profile, a = p['start' + l], b = p['target' + l]; return typeof a === 'number' && typeof b === 'number' ? {a, b} : null; };
function home() {
  const p = S.d.profile;
  if (!p.setupDone) return h('div', {class: 'card'}, h('p', {}, 'Set up your goals first.'), h('button', {class: 'btn', onclick: () => { S.view = 'settings'; render(); }}, 'Set my goals'));
  return h('main', {class: 'grid'}, progress(), h('div', {class: 'grid two'}, h('div', {class: 'stack'}, todayCard(), split()), h('div', {class: 'stack'}, workoutCard(), foodCard(), chartCard())), groceryCard());
}
function progress() {
  const p = S.d.profile, g = goalOf('weight', 'Weight'), gate = P.gate(p), t = today();
  if (gate || !g) return h('section', {class: 'card'}, h('h2', {}, 'Your progress'), h('p', {}, gate ? gate.why : 'Add a goal weight in Goals to see your timeline.'));
  const a = P.avg(S.d.log, t) || (() => { const s = series('weight').slice(-1)[0]; return s ? {v: s.v, n: 1} : null; })(), exp = P.expected(g.a, g.b, p.startDate, p.targetDate, t);
  const frac = v => Math.max(0, Math.min(1, (g.a - v) / ((g.a - g.b) || 1))), e = frac(exp), y = a ? frac(a.v) : 0, left = Math.max(0, P.days(t, p.targetDate));
  const pin = (f, c, x) => { const at = Math.max(13, Math.min(87, f * 100)), q = h('span', {class: 'pin ' + c, style: 'left:' + at + '%'}, x); return q; };
  const diff = a ? (a.v - exp) * Math.sign(g.a - g.b || 1) : 0, st = !a ? ['Weigh in to start', ''] : P.days(p.startDate, t) < 7 ? ['Just getting started', ''] : diff <= .5 ? [diff < -1 ? 'Ahead of plan' : 'On track', 'good'] : ['A little behind plan', 'warn'];
  const rv = P.review(p, S.d.log, t);
  return h('section', {class: 'card'}, h('div', {class: 'head'}, h('h2', {}, 'From ' + num(g.a) + ' to ' + num(g.b) + ' lb'), h('span', {class: 'pill ' + st[1]}, st[0])),
    h('div', {class: 'road', role: 'img', 'aria-label': 'You are at ' + (a ? num(a.v) : 'no weight yet') + ' pounds. The plan for today is ' + num(exp) + '.'}, h('span', {class: 'fill', style: 'width:' + y * 100 + '%'}), pin(y, 'you', a ? 'You ' + num(a.v) : 'You'), pin(e, 'exp', 'Plan today ' + num(exp))),
    h('div', {class: 'ends'}, h('span', {}, fmt(p.startDate) + ' · ' + num(g.a) + ' lb'), h('span', {}, fmt(p.targetDate) + ' · ' + num(g.b) + ' lb')),
    h('div', {class: 'stats', style: 'margin-top:16px'}, [[a ? num(g.a - a.v) + ' lb' : '–', a && a.n > 2 ? 'lost, by 7-day average' : 'lost so far'], [a ? num(Math.max(0, a.v - g.b)) + ' lb' : '–', 'to go'], [Math.ceil(left / 7), 'weeks left']].concat(MEAS.slice(1).map(([k, l]) => { const s = series(k).slice(-1)[0], x = goalOf(k, l); return s ? [num(s.v) + '″', l.toLowerCase() + (x ? ', goal ' + num(x.b) + '″' : '')] : null; }).filter(Boolean)).map(([b, l]) => h('div', {class: 'stat'}, h('b', {}, b), h('span', {class: 'small muted'}, l)))),
    rv && h('div', {class: 'note', style: 'margin-top:14px'}, h('h3', {}, 'Your plan check'), h('p', {}, rv.text), rv.cal && h('button', {class: 'btn ghost', onclick: async ev => { ev.target.disabled = true; try { S.d.profile = await api('saveProfile', {profile: S.id, data: {calories: rv.cal, adjustments: (p.adjustments || []).concat({date: t, calories: rv.cal, why: rv.kind}).slice(-12)}}); toast('Your plan is updated'); render(); } catch (x) { toast(x.message); ev.target.disabled = false; } }}, 'Change my plan to ' + rv.cal + ' calories')));
}
function chartCard() {
  const box = h('div', {}), tabs = h('div', {class: 'tabs'}, MEAS.map(([k, l]) => h('button', {'aria-pressed': S.chart === k, onclick: () => { S.chart = k; draw(); }}, l)));
  function draw() { [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', MEAS[i][0] === S.chart)); const [k, l, u] = MEAS.find(x => x[0] === S.chart); box.replaceChildren(chart(k, l, u)); }
  draw();
  return h('section', {class: 'card stack'}, h('h2', {}, 'Progress graph'), tabs, box, h('div', {class: 'key'}, h('span', {}, h('i', {style: 'background:var(--turmeric)'}), 'Plan'), h('span', {}, h('i', {style: 'background:var(--leaf)'}), 'You')));
}
function chart(k, l, u) {
  const p = S.d.profile, s = series(k).filter(r => r.d >= P.add(p.startDate || today(), -7)), g = P.gate(p) ? null : goalOf(k, l);
  if (!s.length && !g) return h('p', {class: 'muted'}, 'Add your ' + l.toLowerCase() + ' below to start this graph.');
  const x0 = [p.startDate || today(), s.length ? s[0].d : today()].sort()[0], x1 = [p.targetDate || P.add(today(), 30), today()].sort()[1], vs = s.map(r => r.v).concat(g ? [g.a, g.b] : []);
  let lo = Math.min(...vs), hi = Math.max(...vs); const pad = Math.max(1, (hi - lo) * .12); lo -= pad; hi += pad;
  const X = d => 40 + P.days(x0, d) / Math.max(1, P.days(x0, x1)) * 440, Y = v => 14 + (hi - v) / (hi - lo) * 186, e = sv('svg', {viewBox: '0 0 500 230', role: 'img', 'aria-label': l + ' graph. Latest ' + (s.length ? num(s[s.length - 1].v) + ' ' + u : 'none')});
  for (let i = 0; i < 4; i++) { const v = lo + (hi - lo) * i / 3, t = sv('text', {x: 34, y: Y(v) + 4, 'text-anchor': 'end'}); t.textContent = num(v, 0); e.append(sv('line', {x1: 40, x2: 480, y1: Y(v), y2: Y(v), stroke: 'var(--line)'}), t); }
  [0, .5, 1].forEach(f => { const d = P.add(x0, Math.round(P.days(x0, x1) * f)), t = sv('text', {x: X(d), y: 222, 'text-anchor': f ? f === 1 ? 'end' : 'middle' : 'start'}); t.textContent = fmt(d); e.append(t); });
  if (g) e.append(sv('line', {x1: X(p.startDate), y1: Y(g.a), x2: X(p.targetDate), y2: Y(g.b), stroke: 'var(--turmeric)', 'stroke-width': 3, 'stroke-dasharray': '7 6'}));
  if (s.length > 1) e.append(sv('polyline', {points: s.map(r => X(r.d) + ',' + Y(r.v)).join(' '), fill: 'none', stroke: 'var(--leaf)', 'stroke-width': 3, 'stroke-linejoin': 'round'}));
  s.forEach(r => { const t = sv('title', {}); t.textContent = fmt(r.d) + ': ' + num(r.v) + ' ' + u; e.append(sv('circle', {cx: X(r.d), cy: Y(r.v), r: 5, fill: 'var(--leaf)', stroke: 'var(--card)', 'stroke-width': 2}, t)); });
  return e;
}
/* ---------- Today's entry ---------- */
const EX = {breakfast: '½ cup oats, 1 cup milk, 1 scoop pea protein, 1 date', morning: '1 orange, 10 almonds', lunch: '2 chapatis, 1 cup dal, bhindi sabzi, salad', afternoon: '¾ cup plain yogurt', dinner: '1 chapati, 150 g tofu bhurji, salad', extras: '1 biscuit, 2 sips juice'};
const NUMS = [['weight', 'Weight (lb)', '169.5'], ['sleep', 'Sleep (hours)', '7.5'], ['water', 'Water (liters)', '2'], ['minutes', 'Workout (minutes)', '45'], ['tv', 'TV (minutes)', '60'], ['wasted', 'Wasted time (minutes)', '30']];
const MORE = [['waist', 'Waist (in)', '37'], ['stomach', 'Stomach (in)', '39'], ['hips', 'Hips (in)', '40'], ['bpTop', 'BP top', '120'], ['bpBottom', 'BP bottom', '78'], ['glucose', 'Sugar (mg/dL)', '98']];
const SLOTS = P.SLOT.map(([k, l, t]) => [k, l, t]).concat([['extras', 'Anything extra', '']]);
const rowOf = d => S.d.log.find(r => r.date === d) || {}, bodyOf = d => S.d.body.find(r => r.date === d) || {}, foodOf = (d, k) => S.d.food.filter(f => f.date === d && f.slot === k).slice(-1)[0];
function todayCard() {
  const d = S.day, r = {...rowOf(d), ...bodyOf(d)}, F = {}, M = {}, msg = h('span', {class: 'small muted', role: 'status'}, 'Change anything, any time.');
  const mark = () => { S.dirty = true; msg.textContent = 'Not saved yet'; msg.className = 'small err'; };
  const nf = ([k, l, ex]) => h('label', {}, l, F[k] = h('input', {inputmode: 'decimal', placeholder: 'e.g. ' + ex, value: r[k] ?? '', oninput: mark}));
  const tf = (k, l, ex) => h('label', {}, l, F[k] = h('textarea', {rows: 2, placeholder: 'e.g. ' + ex, maxlength: 2500, oninput: mark}, r[k] ?? ''));
  const meals = SLOTS.map(([k, l, t]) => {
    const f = foodOf(d, k), o = M[k] = {was: String(r[k] ?? ''), manual: false, by: f ? f.by : ''};
    const n = (q, lab) => h('label', {}, lab, o[q] = h('input', {inputmode: 'decimal', value: f && String(f.food) === o.was ? f[q] : '', placeholder: '–', oninput: () => { o.manual = true; mark(); }}));
    return h('div', {class: 'meal'}, h('label', {for: 'm-' + k}, h('span', {}, l, t && h('small', {}, '  around ' + t))), o.text = h('textarea', {id: 'm-' + k, rows: 2, maxlength: 800, placeholder: 'e.g. ' + EX[k], oninput: mark}, o.was), h('div', {class: 'nums'}, n('cal', 'Calories'), n('protein', 'Protein g'), n('carbs', 'Carbs g'), n('fat', 'Fat g')));
  });
  const save = h('button', {class: 'btn', onclick: go}, 'Save');
  async function go() {
    const fields = {}, meals = {}, need = {};
    for (const k in F) { let v = F[k].value.trim(); const was = r[k] == null ? '' : String(r[k]); if (v === was) continue; if (F[k].tagName === 'INPUT') { v = v.replace(',', '.'); if (v && isNaN(v)) { F[k].focus(); return toast('Please use a number, like ' + F[k].placeholder.slice(5)); } fields[k] = v === '' ? null : +v; } else fields[k] = P.tidy(v); }
    for (const k in M) { const o = M[k], v = o.text.value.trim(), ch = v !== o.was; if (ch && v && !o.manual) need[k] = v; else if (v && !o.manual && !o.cal.value) need[k] = v; if (ch) fields[k] = P.tidy(v); if (o.manual || (ch && !v)) meals[k] = {food: P.tidy(v), cal: v ? o.cal.value : 0, protein: v ? o.protein.value : 0, carbs: v ? o.carbs.value : 0, fat: v ? o.fat.value : 0, by: 'You'}; }
    if (!Object.keys(fields).length && !Object.keys(meals).length && !Object.keys(need).length) return toast('Nothing to save yet');
    save.disabled = true; save.textContent = 'Saving…';
    let ai = {}; const later = [];
    if (Object.keys(need).length) {
      if (S.claude) try { ai = (await api('understand', {profile: S.id, meals: need})).meals || {}; } catch (e) { later.push('Claude was busy, so calories are a simple estimate.'); }
      for (const k in need) { const x = ai[k]; if (x) { meals[k] = x; if (need[k] !== M[k].was) { fields[k] = x.food; } else x.food = M[k].was; } else { const e = P.estimate(need[k]), food = need[k] !== M[k].was ? fields[k] : M[k].was; meals[k] = {food, cal: e.cal, protein: e.protein, carbs: e.carbs, fat: e.fat, by: 'Simple estimate'}; if (!e.items.length && !/nothing|none|skipped/i.test(food)) later.push('No calories found for ' + SLOTS.find(z => z[0] === k)[1].toLowerCase() + '. You can type them in.'); } }
    }
    try {
      await api('saveDay', {profile: S.id, date: d, fields, meals}); S.dirty = false;
      S.d = await api('load', {profile: S.id}); const y = scrollY; render(); scrollTo(0, y); toast(later[0] || 'Saved to ' + me().name + '’s sheet');
      const now = {...rowOf(d)}; warn(now);
    } catch (e) { save.disabled = false; save.textContent = 'Save'; toast(e.message); }
  }
  const mo = h('details', {open: MORE.some(([k]) => r[k] != null) || null}, h('summary', {style: 'font-weight:600;min-height:44px;cursor:pointer'}, 'Measurements, BP and sugar'), h('div', {class: 'fields'}, MORE.map(nf)), h('div', {style: 'margin-top:12px'}, tf('glucoseWhen', 'When was the sugar reading?', 'fasting, or 2 hours after lunch')));
  return h('section', {class: 'card'}, h('div', {class: 'head'}, h('h2', {}, d === today() ? 'Today' : fmt(d, {weekday: 'long', month: 'short', day: 'numeric'})), h('input', {type: 'date', value: d, max: today(), 'aria-label': 'Day', style: 'width:auto', onchange: e => { if (!e.target.value || !dirtyOk()) { e.target.value = d; return; } S.dirty = false; S.day = e.target.value; const y = scrollY; render(); scrollTo(0, y); }})),
    h('p', {class: 'small muted'}, 'Write food in your own words with amounts. ' + (S.claude ? 'Claude tidies the wording and estimates calories when you save.' : 'Spelling and calories are estimated when you save.')), h('div', {class: 'fields', style: 'margin-top:14px'}, NUMS.map(nf)), h('div', {style: 'margin-top:8px'}, meals),
    h('div', {class: 'fields wide'}, tf('workout', 'What workout did you do?', 'Bench 95 lb × 10, 3 sets. Walk 15 min'), tf('symptoms', 'Medicines and how you feel', 'Morning medicine taken. No headache')), h('div', {style: 'margin-top:12px'}, tf('notes', 'Notes about your day', 'Good mood. Busy afternoon')), h('div', {style: 'margin-top:12px'}, mo), h('div', {class: 'savebar'}, save, msg));
}
function warn(r) {
  let t = ''; if (r.bpTop >= 180 || r.bpBottom >= 120) t = 'Your blood pressure is very high. Rest 5 minutes and check again. If it is still this high, get medical care now. Call 911 if you have chest pain, breathlessness, weakness, confusion, trouble seeing or speaking, or a severe headache.';
  else if (r.bpTop && r.bpTop < 90) t = 'That blood pressure is low. Sit or lie down, and call a doctor. Call 911 if you faint.';
  else if (r.glucose && r.glucose < 70) t = 'That sugar is low. Have half a cup of juice or 3-4 glucose tablets now, check again in 15 minutes, and call a doctor.';
  else if (r.glucose >= 300) t = 'That sugar is very high. Call a doctor now, and go to the ER if you are vomiting, very thirsty, confused or breathing fast.';
  if (t) alert(t);
}
function split() {
  const t = P.targets(S.d.profile), d = S.day, got = SLOTS.map(([k, l]) => ({k, l, f: foodOf(d, k), text: rowOf(d)[k]})).filter(x => x.k !== 'extras' || x.f), sum = q => Math.round(got.reduce((s, x) => s + (x.f ? x.f[q] : 0), 0)), miss = got.filter(x => x.text && !x.f);
  const bar = (v, m) => h('div', {class: 'bar'}, h('i', {class: v > m * 1.1 ? 'over' : null, style: 'width:' + Math.min(100, m ? v / m * 100 : 0) + '%'}));
  return h('section', {class: 'card stack'}, h('div', {class: 'head'}, h('h2', {}, 'Calories'), t && h('span', {class: 'pill'}, sum('cal') + ' of ' + t.cal)), h('div', {class: 'split'}, got.map(x => h('div', {class: 'r'}, h('span', {}, x.l), t ? bar(x.f ? x.f.cal : 0, t.split[x.k] || 100) : h('span'), h('b', {}, (x.f ? Math.round(x.f.cal) : 0) + (t && t.split[x.k] ? ' / ' + t.split[x.k] : ''))))),
    h('h3', {}, 'Protein, carbs and fat'), h('div', {class: 'split'}, [['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']].map(([k, l]) => h('div', {class: 'r'}, h('span', {}, l), t ? bar(sum(k), t[k]) : h('span'), h('b', {}, sum(k) + (t ? ' / ' + t[k] : '') + ' g')))), miss.length > 0 && h('p', {class: 'small'}, 'Not counted yet: ' + miss.map(x => x.l.toLowerCase()).join(', ') + '. Press Save above to estimate.'), h('p', {class: 'small muted'}, 'Estimates only. You can correct any number under each meal.' + (t ? ' Your safe minimum is ' + t.floor + ' calories a day.' : '')));
}
function workoutCard() { const w = P.workout(S.d.profile, today(), S.d.log); return h('section', {class: 'card stack'}, h('h2', {}, 'Today’s workout'), h('h3', {}, w.title), h('ul', {class: 'list'}, w.warm && h('li', {}, 'Warm up with 5-10 minutes of easy walking'), w.list.map(x => h('li', {}, x)), w.warm && h('li', {}, 'Finish with 10 minutes of easy walking')), w.notes.map(n => h('p', {class: 'small'}, n)), h('p', {class: 'small muted'}, 'Stop for dizziness. Call 911 for chest pain, fainting or severe breathlessness.')); }
function foodCard() {
  const p = S.d.profile, g = P.gate(p); if (g) return h('section', {class: 'card stack'}, h('h2', {}, 'Suggested food'), h('p', {}, g.why));
  const mn = P.menu(p, today()), n = P.foodNotes(p);
  return h('section', {class: 'card stack'}, h('div', {class: 'head'}, h('h2', {}, 'Suggested food today'), h('span', {class: 'small muted'}, 'about ' + mn.reduce((s, x) => s + x.cal, 0) + ' cal, ' + mn.reduce((s, x) => s + x.protein, 0) + ' g protein')), h('div', {class: 'plan'}, mn.map(x => h('div', {}, h('time', {}, x.time), h('div', {}, h('b', {}, x.label), h('p', {}, x.items.map(P.amt).join(', ')), h('p', {class: 'small muted'}, x.cal + ' cal, ' + x.protein + ' g protein'))))), n.length > 0 && h('ul', {class: 'list small'}, n.map(x => h('li', {}, x))));
}
function groceryCard() {
  const p = S.d.profile; if (P.gate(p)) return null;
  const from = P.add(today(), -((P.D(today()).getDay() + 6) % 7)), sk = 'g-' + S.id + from; let done = {}; try { done = JSON.parse(store.get(sk) || '{}'); } catch (e) {}
  return h('section', {class: 'card stack'}, h('div', {class: 'head'}, h('h2', {}, 'This week’s groceries'), h('span', {class: 'small muted'}, 'for one person, ' + fmt(from) + ' to ' + fmt(P.add(from, 6)))), h('div', {class: 'buy'}, Object.entries(P.groceries(p, from)).map(([k, v]) => h('div', {}, h('h3', {}, k), v.map(i => h('label', {}, h('input', {type: 'checkbox', checked: done[i.name], onchange: e => { done[i.name] = e.target.checked; store.set(sk, JSON.stringify(done)); }}), h('span', {}, i.name + ', ' + i.q)))))));
}
/* ---------- Goals ---------- */
function settings() {
  const p = {startDate: today(), targetDate: P.add(today(), 120), trainDays: 3, conditions: [], ...S.d.profile}; let edit = !p.setupDone; const root = h('main', {class: 'stack'});
  function view() {
    const t = P.targets(p), g = P.gate(p), li = x => h('li', {}, x), pair = ([k, l, u]) => typeof p['target' + l] === 'number' ? li(l + ': from ' + num(p['start' + l]) + ' to ' + num(p['target' + l]) + ' ' + u) : null;
    root.replaceChildren(h('section', {class: 'card stack'}, h('div', {class: 'head'}, h('h2', {}, 'My goals'), h('button', {class: 'btn', onclick: () => { edit = true; paint(); }}, 'Edit')), g ? h('p', {}, g.why) : null, h('ul', {class: 'list'}, !g && MEAS.map(pair), !g && li('Timeline: ' + fmt(p.startDate, {month: 'long', day: 'numeric', year: 'numeric'}) + ' to ' + fmt(p.targetDate, {month: 'long', day: 'numeric', year: 'numeric'})), t && li('Food: ' + t.cal + ' calories and ' + t.protein + ' g protein a day' + (t.own ? '' : ' (suggested)')), li('Weights: ' + (p.trainDays ?? 3) + ' days a week, with easy walks between'), String(p.goalNotes || '').split(/\n+/).filter(Boolean).map(li))),
      h('section', {class: 'card stack'}, h('h2', {}, 'About me'), h('ul', {class: 'list'}, li(num(p.age, 0) + ' years old, ' + Math.floor(p.heightIn / 12) + '′' + num(p.heightIn % 12) + '″'), li('Eats: ' + ({eggs: 'vegetarian with eggs', vegetarian: 'vegetarian, no eggs', vegan: 'vegan', everything: 'everything'}[p.diet] || 'not set')), p.avoid && li('Avoids: ' + p.avoid), li('Health: ' + ((p.conditions || []).map(k => (P.CONDITIONS.find(c => c[0] === k) || [])[1]).filter(Boolean).join(', ') || 'none added')), p.medicines && li('Medicines: ' + p.medicines))), (p.adjustments || []).length > 0 && h('section', {class: 'card stack'}, h('h2', {}, 'Plan changes'), h('ul', {class: 'list'}, p.adjustments.map(a => li(fmt(a.date) + ': ' + a.calories + ' calories a day')))));
  }
  function form() {
    const F = {}, f = (k, l, ex, hint, a) => h('label', {}, l, hint && h('small', {}, hint), F[k] = h('input', {inputmode: 'decimal', placeholder: 'e.g. ' + ex, value: p[k] ?? '', ...a})), sel = (k, l, o) => h('label', {}, l, F[k] = h('select', {}, h('option', {value: ''}, 'Choose'), o.map(([v, x]) => h('option', {value: v, selected: String(p[k] ?? '') === String(v)}, x)))), ta = (k, l, ex, hint) => h('label', {}, l, hint && h('small', {}, hint), F[k] = h('textarea', {rows: 2, placeholder: 'e.g. ' + ex}, p[k] ?? ''));
    const ft = h('input', {inputmode: 'numeric', placeholder: '5', value: p.heightIn ? Math.floor(p.heightIn / 12) : ''}), inch = h('input', {inputmode: 'decimal', placeholder: '5', value: p.heightIn ? num(p.heightIn % 12) : ''}), err = h('div', {class: 'err', role: 'alert'});
    const none = h('input', {type: 'checkbox', checked: p.conditionsAnswered && !(p.conditions || []).length}), cs = P.CONDITIONS.map(([k, l]) => [k, h('input', {type: 'checkbox', checked: (p.conditions || []).includes(k), onchange: () => { none.checked = false; }}), l]); none.addEventListener('change', () => { if (none.checked) cs.forEach(c => { c[1].checked = false; }); });
    const save = h('button', {class: 'btn', onclick: go}, 'Save my goals');
    async function go() {
      const q = {}; for (const k in F) { const v = F[k].value.trim(); q[k] = F[k].inputMode === 'decimal' || k === 'trainDays' ? (v === '' ? null : +v.replace(',', '.')) : v; if (typeof q[k] === 'number' && isNaN(q[k])) { err.textContent = 'Please use numbers only for ' + F[k].parentNode.firstChild.textContent.toLowerCase() + '.'; F[k].focus(); return; } }
      q.heightIn = (+ft.value || 0) * 12 + (+inch.value || 0); q.conditions = cs.filter(c => c[1].checked).map(c => c[0]); q.conditionsAnswered = none.checked || q.conditions.length > 0;
      const e = P.checkGoal(q); if (!q.sex) e.push('Choose the body type used for the calorie formula.'); if (!q.diet) e.push('Choose what you eat.'); if (!q.conditionsAnswered) e.push('Tick your health conditions, or “None of these”.'); const fl = P.floorCal(q); if (q.calories && q.calories < fl) e.push('The safe minimum for you is ' + fl + ' calories a day.');
      if (e.length) { err.replaceChildren(...e.map(x => h('p', {}, x))); err.scrollIntoView({block: 'center'}); return; }
      save.disabled = true; save.textContent = 'Saving…'; try { S.d.profile = await api('saveProfile', {profile: S.id, data: {...q, name: me().name, setupDone: true}}); me().ready = true; toast('Goals saved'); S.view = p.setupDone ? 'settings' : 'home'; render(); scrollTo(0, 0); } catch (x) { save.disabled = false; save.textContent = 'Save my goals'; err.textContent = x.message; }
    }
    root.replaceChildren(h('section', {class: 'card stack'}, h('h2', {}, '1. About you'), h('div', {class: 'fields'}, f('age', 'Age', '40'), h('label', {}, 'Height (feet)', ft), h('label', {}, 'Height (inches)', inch), sel('sex', 'Calorie formula', [['female', 'Female'], ['male', 'Male']]), sel('activity', 'Your usual day', [['low', 'Mostly sitting'], ['medium', 'On my feet a lot'], ['high', 'Physical work']]), sel('trainDays', 'Days for weights', [0, 1, 2, 3, 4, 5].map(n => [n, n + ' a week'])))),
      h('section', {class: 'card stack'}, h('h2', {}, '2. Your health'), h('p', {class: 'muted'}, 'This keeps your food and exercise suggestions safe. Tick all that apply.'), h('div', {class: 'checks'}, cs.map(c => h('label', {}, c[1], c[2])), h('label', {}, none, 'None of these')), ta('medicines', 'Medicines and supplements', 'Metformin 500 mg at night, vitamin D', 'Optional'), h('p', {class: 'small muted'}, 'This site does not replace your doctor. Never change a medicine because of a suggestion here.')),
      h('section', {class: 'card stack'}, h('h2', {}, '3. Your goals'), h('div', {class: 'fields'}, f('startWeight', 'Weight now (lb)', '150'), f('targetWeight', 'Goal weight (lb)', '140'), f('startWaist', 'Waist now (in)', '34'), f('targetWaist', 'Goal waist (in)', '32'), f('startStomach', 'Stomach now (in)', '36'), f('targetStomach', 'Goal stomach (in)', '34'), f('startHips', 'Hips now (in)', '40'), f('targetHips', 'Goal hips (in)', '39')), h('div', {class: 'fields'}, h('label', {}, 'Start date', F.startDate = h('input', {type: 'date', value: p.startDate})), h('label', {}, 'Goal date', F.targetDate = h('input', {type: 'date', value: p.targetDate}))), ta('goalNotes', 'Other goals, one on each line', 'Walk after dinner every day\nSleep by 10:30', 'These show as a list you can edit')),
      h('section', {class: 'card stack'}, h('h2', {}, '4. Your food'), h('div', {class: 'fields wide'}, sel('diet', 'What do you eat?', [['eggs', 'Vegetarian with eggs'], ['vegetarian', 'Vegetarian, no eggs'], ['vegan', 'Vegan'], ['everything', 'Everything']]), f('avoid', 'Allergies and foods to avoid', 'nuts, mushrooms', '', {inputmode: 'text'}), f('calories', 'Calories a day', '1600', 'Leave blank for a suggestion'), f('protein', 'Protein a day (g)', '90', 'Leave blank for a suggestion'))),
      h('div', {class: 'card stack'}, err, h('div', {class: 'head'}, save, p.setupDone && h('button', {class: 'btn ghost', onclick: () => { edit = false; paint(); }}, 'Cancel'))));
  }
  const paint = () => edit ? form() : view(); paint(); return root;
}
/* ---------- Ask Claude ---------- */
function questions() {
  const p = S.d.profile, r = rowOf(today()), q = [], hr = new Date().getHours(); if (!p.conditionsAnswered) q.push('Which health conditions should my plan consider?');
  if (r.weight == null) q.push('Ask me my morning check-in questions'); if (hr > 13 && !r.lunch) q.push('I have not had lunch yet. What should I eat?'); if (hr > 17) q.push('What should I have for dinner to finish today well?'); q.push('How am I doing this week?', 'What should I prepare for tomorrow?'); return q.slice(0, 4);
}
function ask() {
  if (!S.claude) return h('main', {class: 'card stack'}, h('h2', {}, 'Claude is not connected yet'), h('p', {}, 'Your plan, saving, graphs and calorie estimates all work without it. Once an Anthropic API key is added to the private script, you can chat here about your own data.'));
  const list = h('div', {class: 'chat'}), box = h('textarea', {rows: 1, maxlength: 2000, placeholder: 'e.g. I had 2 samosas. What should dinner be?', 'aria-label': 'Your question'}), send = h('button', {class: 'btn', onclick: () => go(box.value)}, 'Ask');
  const paint = wait => list.replaceChildren(...S.chat.map(x => h('div', {class: 'msg ' + (x.role === 'user' ? 'me' : 'ai')}, x.content)), ...(wait ? [h('div', {class: 'msg ai muted'}, 'Thinking…')] : []));
  async function go(t) { t = t.trim(); if (!t || send.disabled) return; const id = S.id; S.chat.push({role: 'user', content: t}); box.value = ''; send.disabled = true; paint(true); try { const a = await api('coach', {profile: id, messages: S.chat, today: today(), floor: P.floorCal(S.d.profile)}); if (S.id === id) S.chat.push({role: 'assistant', content: a.text}); } catch (e) { toast(e.message); S.chat.pop(); box.value = t; } send.disabled = false; paint(); }
  paint(); return h('main', {class: 'stack'}, h('p', {class: 'muted'}, 'Claude can see your goals, health details and last 10 days. It is not a doctor.'), list, h('div', {class: 'tabs'}, questions().map(q => h('button', {onclick: () => go(q)}, q))), h('div', {class: 'ask'}, box, send));
}
addEventListener('beforeunload', e => { if (S.dirty) e.preventDefault(); });
addEventListener('hashchange', () => location.reload());
start();
})();

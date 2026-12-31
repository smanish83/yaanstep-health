/* Program engine: targets, pace, menus, workouts, groceries. No personal data here. */
(function (g) {
'use strict';
const DAY = 864e5, D = s => new Date(s + 'T12:00:00'), iso = d => { const z = new Date(d - d.getTimezoneOffset() * 6e4); return z.toISOString().slice(0, 10); };
const days = (a, b) => Math.round((D(b) - D(a)) / DAY), add = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), has = (p, k) => (p.conditions || []).includes(k);

const CONDITIONS = [['bp','High blood pressure'],['cholesterol','High cholesterol'],['prediabetes','Prediabetes or high fasting sugar'],['diabetes','Diabetes'],['insulin','I take insulin or a sulfonylurea'],['kidney','Kidney disease'],['heart','Heart disease or stroke'],['reflux','Acid reflux'],['thyroid','Thyroid condition'],['pcos','PCOS'],['anemia','Low iron or anemia'],['joint','Joint or back pain'],['pregnant','Pregnant or trying'],['breastfeeding','Breastfeeding'],['ed','Eating disorder, now or in the past'],['other','Something else']];

/* Reasons not to set numbers automatically */
function gate(p) {
  if (!p.conditionsAnswered) return {ask: true, why: 'Tell us about any health conditions first, so the plan is safe for you.'};
  if (p.age && p.age < 18) return {why: 'This site does not set weight targets for anyone under 18. Please ask a doctor.'};
  const w = [['pregnant','pregnancy'],['breastfeeding','breastfeeding'],['ed','a history of an eating disorder'],['kidney','kidney disease'],['insulin','insulin or a sulfonylurea']].filter(([k]) => has(p, k)).map(x => x[1]);
  if (w.length) return {why: 'With ' + w.join(' and ') + ', calorie and weight targets need to come from your doctor or dietitian. You can still log your days here.'};
  return null;
}
const bmi = (lb, inch) => lb / (inch * inch) * 703;
function checkGoal(p) {
  const e = [];
  if (!(p.age >= 1 && p.age <= 110)) e.push('Enter your age.');
  if (!(p.heightIn >= 48 && p.heightIn <= 84)) e.push('Enter your height.');
  if (!(p.startWeight >= 70 && p.startWeight <= 600)) e.push('Enter your current weight.');
  if (gate(p)) return e;
  if (!(p.targetWeight >= 70 && p.targetWeight <= 600)) { e.push('Enter a goal weight.'); return e; }
  if (p.heightIn && bmi(p.targetWeight, p.heightIn) < 18.5) e.push('That goal weight is below the healthy range for your height. The lowest healthy weight is about ' + Math.ceil(18.5 * p.heightIn * p.heightIn / 703) + ' lb.');
  const wk = days(p.startDate, p.targetDate) / 7;
  if (!(wk >= 2)) { e.push('Choose a goal date at least 2 weeks away.'); return e; }
  const rate = (p.startWeight - p.targetWeight) / wk, max = Math.min(2, p.startWeight * .01);
  if (rate > max + .01) e.push('That pace is ' + rate.toFixed(1) + ' lb a week. For safety choose ' + add(p.startDate, Math.ceil((p.startWeight - p.targetWeight) / max * 7)) + ' or later.');
  return e;
}
function floorCal(p) { const kg = (p.startWeight || 150) / 2.2046, cm = (p.heightIn || 65) * 2.54, b = 10 * kg + 6.25 * cm - 5 * (p.age || 40) + (p.sex === 'male' ? 5 : -161); return Math.round(Math.max(p.sex === 'male' ? 1600 : 1300, b) / 50) * 50; }
function targets(p) {
  if (gate(p) || !p.startWeight || !p.targetWeight || !p.heightIn || !p.age) return null;
  const kg = p.startWeight / 2.2046, cm = p.heightIn * 2.54, b = 10 * kg + 6.25 * cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  const use = b * ({low: 1.35, medium: 1.5, high: 1.65}[p.activity] || 1.35), wk = Math.max(1, days(p.startDate, p.targetDate) / 7);
  const cut = clamp((p.startWeight - p.targetWeight) / wk * 500, -300, 600), floor = floorCal(p);
  const cal = p.calories ? Math.max(floor, p.calories) : Math.max(floor, Math.round((use - cut) / 50) * 50);
  const protein = p.protein || Math.round(p.targetWeight / 2.2046 * 1.4 / 5) * 5;
  const fat = Math.round(cal * .28 / 9), carbs = Math.round((cal - protein * 4 - fat * 9) / 4);
  const split = {breakfast: .28, morning: .08, lunch: .32, afternoon: .07, dinner: .25};
  return {cal, protein, fat, carbs, floor, own: !!p.calories, split: Object.fromEntries(Object.entries(split).map(([k, v]) => [k, Math.round(cal * v / 5) * 5]))};
}
const expected = (s, t, a, b, d) => s + (t - s) * clamp(days(a, d) / Math.max(1, days(a, b)), 0, 1);
/* Average of up to 7 days ending on d */
function avg(log, d) { const v = log.filter(r => typeof r.weight === 'number' && days(r.date, d) >= 0 && days(r.date, d) < 7).map(r => r.weight); return v.length ? {v: v.reduce((x, y) => x + y, 0) / v.length, n: v.length} : null; }
/* One suggested change, only from a trend, never from one day */
function review(p, log, today) {
  const t = targets(p); if (!t || days(p.startDate, today) < 14) return null;
  const last = (p.adjustments || []).slice(-1)[0]; if (last && days(last.date, today) < 14) return null;
  const a = avg(log, today), b = avg(log, add(today, -14)), c = avg(log, add(today, -21));
  if (!a || !b || a.n < 3 || b.n < 3) return {kind: 'data', text: 'Weigh yourself at least 3 mornings a week, and your plan can adjust to your progress.'};
  const rate = (b.v - a.v) / 2, max = Math.min(2, p.startWeight * .01);
  if (a.v <= p.targetWeight) return {kind: 'done', text: 'You reached your goal weight. Raise your food slowly and set a new goal in Settings.', cal: t.cal + 200};
  if (rate > max) return {kind: 'more', text: 'You are losing about ' + rate.toFixed(1) + ' lb a week, which is too fast and can cost muscle. Eat about 150 calories more a day.', cal: t.cal + 150};
  if (c && c.n >= 3 && c.v - a.v < .5 && p.startWeight > p.targetWeight) {
    if (t.cal - 100 >= t.floor) return {kind: 'less', text: 'Your average has been flat for 3 weeks. Try about 100 calories less a day, for example 1 chapati less at lunch.', cal: t.cal - 100};
    return {kind: 'move', text: 'Your average has been flat for 3 weeks, and your food is already at the safe minimum. Add two 20-minute walks a week instead.'};
  }
  return {kind: 'keep', text: 'Your pace is good. Keep the same plan.'};
}

/* ---- Menus: [food, amount, unit, calories, protein, grocery, buy amount, buy unit, flexible] ---- */
const I = (n, q, u, c, p, gn, gq, gu, f) => ({n, q, u, c, p, g: gn, gq, gu, f: !!f});
const chap = q => I('chapati', q, 'small', 100, 3.5, 'Atta (whole wheat flour)', 30, 'g', true);
const oats = () => [I('rolled oats, soaked', .5, 'cup', 300, 10, 'Rolled oats', 80, 'g'), I('low-fat milk', 1, 'cup', 105, 8, 'Low-fat milk', 1, 'cup'), I('pea protein', 1, 'scoop', 90, 20, 'Pea protein', 1, 'scoop'), I('date', 1, '', 25, 0, 'Dates', 1, '')];
const veg = (n, c = 100) => I(n + ' sabzi', 1, 'cup', c, 3, n[0].toUpperCase() + n.slice(1), 200, 'g'), salad = () => I('salad', 1, 'bowl', 25, 1, 'Salad vegetables', 150, 'g');
const dal = (n, c = 220, p = 13) => I(n, 1, 'cup', c, p, n[0].toUpperCase() + n.slice(1) + ' (dry)', 65, 'g');
const am = () => [I('orange', 1, '', 65, 1, 'Oranges', 1, ''), I('almonds, unsalted', 10, '', 7, .3, 'Almonds, unsalted', 1.2, 'g')], pm = () => [I('plain nonfat Greek yogurt', .75, 'cup', 100, 17, 'Plain nonfat Greek yogurt', .75, 'cup')];
const tofu = g => I('tofu', g, 'g', 1.2, .115, 'Firm tofu', 1, 'g'), paneer = () => I('low-fat paneer', 100, 'g', 1.8, .2, 'Low-fat paneer', 1, 'g');
const egg = () => I('egg bhurji (1 egg and 4 whites)', 1, 'plate', 150, 21, 'Eggs', 5, '');
const MENU = [ /* Sunday first */
 [[I('moong chilla', 2, '', 110, 7, 'Moong dal (dry)', 35, 'g'), I('low-fat curd', .5, 'cup', 150, 12, 'Low-fat curd', 1, 'cup'), I('pea protein', 1, 'scoop', 90, 20, 'Pea protein', 1, 'scoop')], [chap(2), dal('lobia'), veg('baingan'), salad()], [I('homemade bhaji', 1.5, 'cup', 133, 4, 'Bhaji vegetables', 200, 'g'), I('whole-wheat pav', 1, '', 130, 5, 'Whole-wheat pav', 1, ''), paneer()]],
 [oats(), [chap(2), dal('masoor dal'), veg('cauliflower'), salad()], [chap(1), tofu(150), veg('green peas'), salad()]],
 [oats(), [chap(2), dal('toor dal'), veg('carrots and beans'), salad()], [chap(1), egg(), veg('spinach')]],
 [oats(), [chap(2), dal('moong dal'), veg('bhindi'), salad()], [chap(1), tofu(150), veg('capsicum'), salad()]],
 [oats(), [chap(2), dal('rajma'), veg('cabbage'), salad()], [chap(1), paneer(), veg('spinach'), salad()]],
 [oats(), [chap(2), dal('chana', 240), veg('cucumber and tomato', 60)], [chap(1), egg(), veg('green beans')]],
 [[I('poha with peas', 1, 'bowl', 250, 6, 'Poha', 60, 'g'), I('boiled egg', 1, '', 70, 6, 'Eggs', 1, ''), I('pea protein', 1, 'scoop', 90, 20, 'Pea protein', 1, 'scoop')], [I('plain dosa', 2, 'small', 130, 3, 'Dosa batter', 80, 'g', true), I('vegetable sambar', 1.5, 'cup', 133, 7, 'Toor dal (dry)', 30, 'g')], [chap(1), dal('moong dal', 200, 11), tofu(100)]]
];
const SWAPS = {
  vegan: [[/low-fat milk/i, {n: 'unsweetened soy milk', g: 'Unsweetened soy milk'}], [/yogurt|curd/i, {n: 'plain soy yogurt', g: 'Plain soy yogurt'}], [/paneer/i, {n: 'tofu', c: 1.2, p: .115, g: 'Firm tofu'}], [/egg/i, {n: 'tofu bhurji', q: 150, u: 'g', c: 1.2, p: .115, g: 'Firm tofu', gq: 1, gu: 'g'}]],
  vegetarian: [[/egg/i, {n: 'low-fat paneer bhurji', q: 100, u: 'g', c: 1.8, p: .2, g: 'Low-fat paneer', gq: 1, gu: 'g'}]],
  everything: [[/^tofu/i, {n: 'chicken breast, cooked', q: 110, u: 'g', c: 1.65, p: .31, g: 'Chicken breast', gq: 1.3, gu: 'g'}]]
};
const AVOID = [
  [/gluten|wheat|atta/i, /chapati|pav|wheat/i, {n: 'jowar or bajra roti', u: 'small', c: 100, p: 3, g: 'Jowar or bajra flour', gq: 35, gu: 'g'}],
  [/nut|almond/i, /almond/i, {n: 'roasted chana', q: 2, u: 'tbsp', c: 35, p: 2, g: 'Roasted chana', gq: 10, gu: 'g'}],
  [/soy|tofu/i, /tofu|soy/i, {n: 'low-fat paneer', q: 100, u: 'g', c: 1.8, p: .2, g: 'Low-fat paneer', gq: 1, gu: 'g'}],
  [/milk|dairy|lactose/i, /milk|yogurt|curd|paneer/i, null], [/egg/i, /egg/i, {n: 'tofu bhurji', q: 150, u: 'g', c: 1.2, p: .115, g: 'Firm tofu', gq: 1, gu: 'g'}],
  [/orange|citrus/i, /orange/i, {n: 'apple', c: 80, p: 0, g: 'Apples'}]
];
function fix(i, p) {
  let x = {...i};
  for (const [re, o] of SWAPS[p.diet] || []) if (re.test(x.n)) { x = {...x, ...o}; break; }
  const words = String(p.avoid || '').split(/[,;\n]+/).map(s => s.trim()).filter(s => s.length > 2);
  for (const w of words) {
    const rule = AVOID.find(r => r[0].test(w));
    if (rule && rule[1].test(x.n)) { if (rule[2]) x = {...x, ...rule[2]}; else for (const [re, o] of SWAPS.vegan) if (re.test(x.n)) { x = {...x, ...o}; break; } }
    const stem = w.toLowerCase().replace(/e?s$/, '');
    if (x.n.toLowerCase().includes(stem)) x = {...x, n: 'another food in place of ' + w, g: 'Your replacement for ' + w};
  }
  return x;
}
const SLOT = [['breakfast', 'Breakfast', '8:00'], ['morning', 'Morning snack', '11:00'], ['lunch', 'Lunch', '1:00'], ['afternoon', 'Afternoon snack', '4:30'], ['dinner', 'Dinner', '7:00']];
function menu(p, date) {
  const t = targets(p), [b, l, d] = MENU[D(date).getDay()];
  const m = {breakfast: b, morning: am(), lunch: l, afternoon: pm(), dinner: d};
  for (const k in m) m[k] = m[k].map(i => fix(i, p));
  if (t) { /* bring the day near the target by changing chapatis, dosa or nuts */
    const tot = () => Object.values(m).flat().reduce((s, i) => s + i.q * i.c, 0), flex = [...m.lunch, ...m.dinner].filter(i => i.f), sugar = has(p, 'prediabetes') || has(p, 'diabetes'), cap = i => sugar ? (m.dinner.includes(i) ? 1 : 2) : 4;
    for (let n = 0; n < 8 && flex.length; n++) { const gap = t.cal - tot(); if (Math.abs(gap) < 70) break; const i = flex[n % flex.length], q = i.q + Math.sign(gap); if (q >= 1 && q <= cap(i)) i.q = q; else if (flex.every(z => gap < 0 ? z.q <= 1 : z.q >= cap(z))) break; }
    if (t.cal - tot() > 90) m.afternoon.push(fix(I('roasted chana', Math.min(5, Math.round((t.cal - tot()) / 35)), 'tbsp', 35, 2, 'Roasted chana', 10, 'g'), p));
  }
  return SLOT.map(([k, label, time]) => ({k, label, time, items: m[k], cal: Math.round(m[k].reduce((s, i) => s + i.q * i.c, 0)), protein: Math.round(m[k].reduce((s, i) => s + i.q * i.p, 0))}));
}
const amt = i => (i.q === .5 ? '½' : i.q === .75 ? '¾' : i.q === 1.5 ? '1½' : String(Math.round(i.q * 10) / 10)) + (i.u ? ' ' + i.u : '') + ' ' + i.n + (i.q > 1 && /chapati|roti|chilla|dosa|egg$|date$/.test(i.n) ? 's' : '');
function groceries(p, date) {
  const o = {};
  for (let n = 0; n < 7; n++) for (const m of menu(p, add(date, n))) for (const i of m.items) { const k = i.g + '|' + i.gu; (o[k] = o[k] || {name: i.g, u: i.gu, q: 0}).q += i.q * i.gq; }
  const kind = n => /tofu|paneer|egg|protein|yogurt|curd|chicken|milk/i.test(n) ? 'Protein and dairy' : /dry\)|chana|dal/i.test(n) ? 'Dal and beans' : /oats|atta|flour|poha|batter|pav/i.test(n) ? 'Grains' : /orange|apple|almond|date/i.test(n) ? 'Fruit and nuts' : 'Vegetables';
  const res = {};
  Object.values(o).sort((a, b) => a.name.localeCompare(b.name)).forEach(x => { const q = x.u === 'g' ? Math.ceil(x.q / 50) * 50 + ' g' : Math.ceil(x.q * 2) / 2 + (x.u ? ' ' + x.u + (x.q > 1 ? 's' : '') : ''); (res[kind(x.name)] = res[kind(x.name)] || []).push({name: x.name, q}); });
  res.Basics = [{name: 'Onion, tomato, ginger, garlic, lemon, spices', q: 'as needed'}, {name: 'Cooking oil', q: '1 tsp per meal'}];
  return res;
}

/* ---- Workouts ---- */
const W = {
  lower: ['Lower body weights', ['Hip thrust or glute drive, 3 × 10', 'Leg press or squat, 3 × 10', 'Romanian deadlift, 3 × 10', 'Leg curl, 3 × 10', 'Calf raise, 2 × 12']],
  upper: ['Upper body weights', ['Bench press, 3 × 8-10', 'Seated row, 3 × 10', 'Lat pulldown or pull-ups, 3 sets', 'Shoulder press, light, 2 × 10', 'Curls and triceps, 2 × 12 each']],
  full: ['Full body weights', ['Hip thrust, 3 × 10', 'Lunges, 2 × 10 each side', 'Push-ups or bench press, 3 × 8-10', 'Cable row, 3 × 10', 'Plank, 3 × 30 seconds']],
  joint: ['Joint-friendly strength', ['Sit to stand from a chair, 3 × 10', 'Glute bridge, 3 × 10', 'Band row, 3 × 10', 'Wall push-ups, 3 × 10', 'Gentle stretching, 5 minutes']],
  walk: ['Easy walk', ['30-40 minutes at a pace where you can talk']], rest: ['Rest or a gentle walk', ['10-20 minutes if you feel like it']]
};
const STRONG = /bench|press|squat|deadlift|thrust|glute|curl|row|pull|weights|strength|lunge/i;
function workout(p, date, log) {
  const n = clamp(p.trainDays == null ? 3 : p.trainDays, 0, 5), at = {0: [], 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6]}[n], wd = D(date).getDay(), idx = at.indexOf(wd);
  const y = (log || []).find(r => r.date === add(date, -1)), notes = [];
  let k = idx < 0 ? (wd === 0 ? 'rest' : 'walk') : has(p, 'joint') ? 'joint' : n === 4 || n === 5 ? ['lower', 'upper', 'full', 'lower', 'upper'][idx] : ['lower', 'upper', 'full'][idx];
  if (idx >= 0 && y && STRONG.test(y.workout || '') && n < 4) { k = 'walk'; notes.push('You lifted yesterday, so today is a walk. Lift tomorrow if you feel good.'); }
  if (!p.conditionsAnswered) { k = 'walk'; notes.push('Answer the health questions in Settings to get a full plan.'); }
  if (has(p, 'pregnant') || has(p, 'heart') || has(p, 'ed')) { k = 'rest'; notes.push('Please ask your doctor which exercise is right for you.'); }
  if (has(p, 'bp') && !['walk', 'rest'].includes(k)) notes.push('Breathe out as you lift, keep 2-3 reps in reserve, and skip heavy sets of 1-5 reps.');
  if ((has(p, 'insulin') || has(p, 'diabetes')) && k !== 'rest') notes.push('Check your sugar before exercise and carry something sweet, as your doctor advised.');
  return {kind: k, title: W[k][0], list: W[k][1], notes, warm: !['walk', 'rest'].includes(k)};
}
function foodNotes(p) {
  const n = [];
  if (has(p, 'prediabetes') || has(p, 'diabetes')) n.push('Eat dal, vegetables and protein first and chapati last, then walk 10 minutes.');
  if (has(p, 'bp')) n.push('Keep salt low: skip pickle, papad and packaged snacks. No potassium "lite" salt unless your doctor agrees.');
  if (has(p, 'cholesterol')) n.push('1 tsp oil per meal, and skip fried food, butter and ghee.');
  if (has(p, 'reflux')) n.push('Smaller, less spicy meals, and stay upright for 3 hours after dinner.');
  if (has(p, 'anemia')) n.push('Have lemon or orange with dal and greens, and tea or coffee an hour away from meals.');
  if (has(p, 'thyroid')) n.push('Keep soy, calcium and iron about 4 hours away from thyroid tablets.');
  return n;
}

/* ---- Offline word tidying and calorie estimates (used when Claude is not connected) ---- */
const WORDS = {chapathi:'chapati',chapaties:'chapatis',chapti:'chapati',subji:'sabzi',sabji:'sabzi',sabjee:'sabzi',daal:'dal',dhal:'dal',protien:'protein',protin:'protein',biscut:'biscuit',biscuts:'biscuits',buscutes:'biscuits',buiscuit:'biscuit',paav:'pav',vada:'vada',mashroom:'mushroom',yoghurt:'yogurt',avacado:'avocado',cofee:'coffee',coffe:'coffee',tee:'tea',oatmeal:'oatmeal',oat:'oats',bannana:'banana',bananna:'banana',panner:'paneer',panir:'paneer',tommato:'tomato',potatoe:'potato',brocoli:'broccoli',letuce:'lettuce',chese:'cheese',sandwitch:'sandwich',shak:'shake',brekfast:'breakfast',lunh:'lunch',dinnar:'dinner',tofoo:'tofu',eg:'egg',egs:'eggs',fruites:'fruits',fruite:'fruit',milck:'milk',chikki:'chikki',chiccki:'chikki',lasi:'lassi',rotis:'rotis',sambhar:'sambar',suger:'sugar',spoon:'spoon',sppon:'spoon',warter:'water',walter:'water',peice:'piece',peices:'pieces',boild:'boiled',glas:'glass'};
function tidy(t) {
  t = String(t || '').trim().replace(/\s+/g, ' '); if (!t) return '';
  t = t.replace(/[A-Za-z]+/g, w => { const f = WORDS[w.toLowerCase()]; return f && f !== w.toLowerCase() ? f : w; }).replace(/\bi\b/g, 'I').replace(/\s+([,.;])/g, '$1').replace(/([,;])(?=\S)/g, '$1 ');
  return t[0].toUpperCase() + t.slice(1);
}
/* name, calories, protein, carbs, fat for 1 usual unit; pattern */
const FOODS = [['vada pav',300,8,40,12,/vada pav/],['pav bhaji',400,10,55,15,/pav bhaji/],['bhel',200,5,35,5,/bhel/],['gluten-free chapati',110,2.5,23,1,/gluten.?free chapatis?/],['chapati',100,3.5,18,2,/chapatis?|rotis?|phulkas?/],['paratha',220,5,30,9,/parathas?/],['puri',100,2,12,5,/puris?/],['plain dosa',130,3,22,3,/dosas?/],['idli',60,2,12,.3,/idlis?/],['poha',250,5,45,6,/poha/],['upma',220,6,35,6,/upma/],['khichdi',220,8,38,4,/khichdi/],['fried rice',330,8,50,11,/fried rice/],['biryani',350,10,48,13,/biryani/],['rice',205,4,45,.4,/rice/],['sambar',130,6,20,3,/sambar/],['dal',210,13,32,4,/dal|rajma|chana masala|chole|lobia|usal/],['moong chilla',110,7,14,3,/chillas?|cheelas?/],['egg white',17,3.6,.2,0,/egg whites?/],['egg',72,6,.4,5,/eggs?/],['tofu',145,15,4,8,/tofu/],['paneer',220,18,4,15,/paneer/],['chicken',185,34,0,4,/chicken/],['fish',180,30,0,6,/fish|salmon/],['pea or whey protein',90,20,2,1,/(?:naked |pea |whey |scoops? )*(?:pea |whey )?protein(?: shake| powder)?|scoops?/],['Greek yogurt',130,22,9,1,/greek yogurt/],['lassi',160,8,14,8,/lassi/],['yogurt',150,8,12,8,/yogurt|curd|dahi/],['milkshake',500,12,80,14,/milk ?shake/],['milk',120,8,12,5,/milk/],['oats',300,10,54,5,/oatmeal|oats/],['banana',105,1,27,.3,/bananas?/],['orange',65,1,16,.2,/oranges?/],['apple',95,.5,25,.3,/apples?/],['mango drink',60,0,15,0,/mango (?:drink|juice|pulp)/],['date',35,.3,9,0,/dates?/],['almonds',7,.25,.25,.6,/almonds?|cashews?/],['chia',60,2,5,4,/chia(?: seeds?)?/],['honey',60,0,17,0,/honey/],['jaggery or sugar',45,0,12,0,/sugar|jaggery/],['chikki',90,2,11,5,/chikki/],['biscuit',35,.5,5,1.5,/biscuits?|cookies?/],['bread',80,3,15,1,/bread|toast/],['butter',70,0,0,8,/butter|ghee/],['avocado',240,3,12,22,/avocado/],['cheese pizza slice',300,13,35,12,/pizza/],['fries',12,.15,1.5,.6,/fries/],['samosa',260,5,30,14,/samosas?/],['soup',120,5,18,3,/soup/],['salad',30,1,6,.3,/salad/],['sabzi',110,3,14,5,/(?:sabzi|bhaji|vegetables?|veggies|potato(?:es)?|aloo|cauliflower|gobi|bhindi|okra|spinach|palak|cabbage|carrots?|beans|peas|capsicum|baingan|eggplant)(?:(?:\s*(?:,|and|&|with)\s*|\s+)(?:sabzi|bhaji|vegetables?|veggies|potato(?:es)?|aloo|cauliflower|gobi|bhindi|okra|spinach|palak|cabbage|carrots?|beans|peas|capsicum|baingan|eggplant))*/],['coffee with milk',50,2,5,2,/coffee/],['black or green tea',2,0,0,0,/(?:black|green) tea/],['tea with milk',45,1.5,6,1.5,/chai|tea/],['juice or soda',120,0,30,0,/juice|soda|coke/],['ice cream',200,4,24,11,/ice ?cream/],['cake',250,3,35,11,/cake/],['mixed sweets',150,2,22,6,/macaron|sweets?|laddu|barfi|jalebi/]];
function estimate(text) {
  let t = ' ' + tidy(text).toLowerCase().replace(/½/g, ' .5').replace(/¾/g, ' .75').replace(/¼/g, ' .25').replace(/(\d+)\s+(\d)\/(\d)/g, (m, a, b, c) => +a + b / c).replace(/(\d)\/(\d)/g, (m, a, b) => String(a / b)).replace(/\d{1,2}(:\d\d)?\s*(am|pm)\b/g, ' ').replace(/\bhalf\b/g, '.5').replace(/\b(lassi|milk ?shake|smoothie|sabzi|bhaji|bhel|soup|salad)\s*\([^)]*\)/g, '$1') + ' ';
  if (/\b(nothing|none|skipped|no food)\b/.test(t)) return {items: [], cal: 0, protein: 0, carbs: 0, fat: 0};
  const items = [];
  for (const [n, c, p, cb, f, re] of FOODS) {
    const r = new RegExp('(?:(\\d*\\.?\\d+)\\s*(?:[-x]\\s*\\d*\\.?\\d+\\s*)?(g|grams?)?\\s*(?:(cups?|bowls?|plates?|pieces?|slices?|glass(?:es)?|scoops?|spoons?|tbsp|tsp|sips?|small|big|large|medium|boiled|whole|plain|of)\\s*)*(?:of\\s+)?)?\\b(?:' + re.source + ')\\b', 'g');
    t = t.replace(r, (m, q, g, u) => {
      let k = q ? +q : 1; if (g) k = k / (/tofu|paneer|chicken|fish/.test(n) ? 100 : 150);
      if (/sip/.test(u || '')) k *= .08; else if (/spoon|tbsp|tsp/.test(u || '') && !/chia|honey|sugar|protein/.test(n)) k *= .08;
      k = Math.min(k, n === 'almonds' || n === 'fries' ? 60 : 12); if (!q && n === 'almonds') k = 10; if (!q && n === 'fries') k = 25;
      items.push({n, k: Math.round(k * 100) / 100, cal: c * k, protein: p * k, carbs: cb * k, fat: f * k}); return ' ';
    });
  }
  const s = k => Math.round(items.reduce((a, i) => a + i[k], 0));
  return {items, cal: s('cal'), protein: s('protein'), carbs: s('carbs'), fat: s('fat')};
}
g.Program = {iso, days, add, D, CONDITIONS, SLOT, gate, bmi, checkGoal, floorCal, targets, expected, avg, review, menu, amt, groceries, workout, foodNotes, tidy, estimate};
if (typeof module !== 'undefined') module.exports = g.Program;
})(typeof window !== 'undefined' ? window : globalThis);

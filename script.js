/* =====================================================================
   Kasrlar Penaltisi 3D
   - 3D sahna: Three.js (stadion, darvoza, to'r, to'p, tomoshabinlar)
   - Odamlar: real avatar (yuz, ko'z, soch, kiyim) va studiyada yozib
     olingan harakatlar (mocap); zarba va sakrash — skelet orqali
   - O'yin mantig'i: kasrlar ustida amallar (asl o'yindan), 5 zarbali seriya
   ===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* =====================================================================
   1. Yordamchi funksiyalar
   ===================================================================== */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOut = t => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const rand = (a, b) => a + Math.random() * (b - a);
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; };
const lcm = (a, b) => a / gcd(a, b) * b;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerpAngle = (a, b, t) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
/* Model -Z tomonga qaraydi: from nuqtadan to nuqtaga qarash uchun Y burchak */
const yawTo = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));

/* =====================================================================
   2. Kasrlar matematikasi (asl o'yindagi mantiq)
   ===================================================================== */
const LEVELS = {
  easy: { label: 'Oson', ops: 1, maxDen: 8, finN: 120, finD: 40, mid: 400 },
  mid: { label: "O'rta", ops: 2, maxDen: 10, finN: 300, finD: 40, mid: 600 },
  hard: { label: 'Qiyin', ops: 3, maxDen: 12, finN: 500, finD: 60, mid: 800 }
};
function F(n, d) { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d) || 1; return { n: n / g, d: d / g }; }
const ARITH = {
  '+': (a, b) => F(a.n * b.d + b.n * a.d, a.d * b.d),
  '−': (a, b) => F(a.n * b.d - b.n * a.d, a.d * b.d),
  '×': (a, b) => F(a.n * b.n, a.d * b.d),
  '÷': (a, b) => F(a.n * b.d, a.d * b.n)
};
const PREC = { '+': 1, '−': 1, '×': 2, '÷': 2 };
const OPS = ['+', '−', '×', '÷'];
const ri = rnd;
function wpick(list) {
  let sum = 0;
  for (const it of list) sum += it[1];
  let r = Math.random() * sum;
  for (const it of list) { r -= it[1]; if (r <= 0) return it[0]; }
  return list[0][0];
}
function coprime(lo, hi, d) {
  for (let i = 0; i < 60; i++) { const n = ri(lo, hi); if (gcd(n, d) === 1) return n; }
  return lo === 1 ? 1 : d + 1;
}

/* turli ko'rinishdagi sonlar */
const QUARTERS = [['0,25', 25], ['0,75', 75], ['1,25', 125], ['1,75', 175], ['2,25', 225], ['2,75', 275]];
function leafOf(form, maxDen) {
  let d, n;
  if (form === 'prop') { d = ri(2, maxDen); n = coprime(1, d - 1, d); return { leaf: 1, form, v: F(n, d), n, d }; }
  if (form === 'imp') { d = ri(2, maxDen); n = coprime(d + 1, 2 * d + Math.floor(d / 2), d); return { leaf: 1, form, v: F(n, d), n, d }; }
  if (form === 'mix') { d = ri(2, maxDen); const p = coprime(1, d - 1, d), w = ri(1, 4); return { leaf: 1, form, v: F(w * d + p, d), w, p, d }; }
  if (form === 'dec') {
    if (Math.random() < 0.7) {
      let t; do { t = ri(1, 39); } while (t % 10 === 0);
      return { leaf: 1, form, v: F(t, 10), disp: (t / 10).toFixed(1).replace('.', ',') };
    }
    const q = QUARTERS[ri(0, QUARTERS.length - 1)];
    return { leaf: 1, form, v: F(q[1], 100), disp: q[0] };
  }
  const k = ri(2, 9);
  return { leaf: 1, form: 'int', v: F(k, 1), k };
}
const makeLeaf = maxDen => leafOf(wpick([['prop', 30], ['imp', 16], ['mix', 24], ['dec', 22], ['int', 8]]), maxDen);

/* ifoda daraxtlari */
function pickOps(k) {
  let list;
  do {
    list = [];
    for (let i = 0; i < k; i++) list.push(Math.random() < 0.3 ? '÷' : OPS[ri(0, 2)]);
  } while (k > 1 && list.every(o => o === list[0]));
  return list;
}
function gen(k, L, st) {
  if (k === 0) return makeLeaf(L.maxDen);
  const op = st.ops[st.i++], left = ri(0, k - 1);
  const l = gen(left, L, st), r = gen(k - 1 - left, L, st);
  return { op, l, r };
}
function leavesOf(t, out) {
  if (t.leaf) { out.push(t); return out; }
  leavesOf(t.l, out); leavesOf(t.r, out); return out;
}
function evalT(t, L) {
  if (t.leaf) return t.v;
  const a = evalT(t.l, L); if (!a) return null;
  const b = evalT(t.r, L); if (!b) return null;
  if (t.op === '−' && a.n * b.d <= b.n * a.d) return null;
  const r = ARITH[t.op](a, b);
  if (r.n <= 0 || r.n > L.mid || r.d > L.mid) return null;
  t.v = r;
  return r;
}
function makeQuestion(level) {
  const L = LEVELS[level];
  for (let tries = 0; tries < 8000; tries++) {
    const relax = tries > 5000 ? 3 : 1;
    const t = gen(L.ops, L, { ops: pickOps(L.ops), i: 0 });
    const forms = {};
    leavesOf(t, []).forEach(x => { forms[x.form] = 1; });
    if (Object.keys(forms).length < 2) continue;
    const r = evalT(t, { mid: L.mid * relax });
    if (!r || r.n > L.finN * relax || r.d > L.finD * relax) continue;
    return { tree: t, ans: r, level };
  }
  const a = leafOf('prop', 6), b = leafOf('mix', 6), tt = { op: '+', l: a, r: b };
  return { tree: tt, ans: evalT(tt, { mid: 99999 }), level };
}

/* ko'rinish (HTML) */
const fracHTML = (n, d) => `<span class="frac"><span class="n">${n}</span><span class="d">${d}</span></span>`;
const valHTML = v => v.d === 1 ? String(v.n) : fracHTML(v.n, v.d);
function leafHTML(l) {
  if (l.form === 'prop' || l.form === 'imp') return fracHTML(l.n, l.d);
  if (l.form === 'mix') return `<span class="mix">${l.w}${fracHTML(l.p, l.d)}</span>`;
  if (l.form === 'dec' || l.form === 'per') return l.disp;
  return String(l.k);
}
function exprHTML(t) {
  if (t.leaf) return `<span class="tk">${leafHTML(t)}</span>`;
  const side = (c, sd) => {
    const s = exprHTML(c);
    if (!c.leaf && (PREC[c.op] < PREC[t.op] || (PREC[c.op] === PREC[t.op] && sd === 'r'))) return `<span class="par">(</span>${s}<span class="par">)</span>`;
    return s;
  };
  return side(t.l, 'l') + `<span class="op">${t.op}</span>` + side(t.r, 'r');
}
function mixedHTML(v) {
  const w = Math.floor(v.n / v.d), r = v.n - w * v.d;
  return `<span class="mix">${w}${fracHTML(r, v.d)}</span>`;
}
/* o'nli kasr: maxraj 10, 100 yoki 1000 ni bo'lsa */
function decPlaces(v, max = 3) {
  for (let k = 1; k <= max; k++) { if (v.d > 1 && Math.pow(10, k) % v.d === 0) return k; }
  return 0;
}
function decText(v) {
  const k = decPlaces(v, 6), p = Math.pow(10, k), tot = v.n * (p / v.d), w = Math.floor(tot / p);
  let f = String(tot - w * p);
  while (f.length < k) f = '0' + f;
  return w + ',' + f;
}
/* yechim qadamlari: [{t: izoh, h: ifoda}] */
function solutionSteps(q) {
  const ops = [], conv = [], pers = [], out = [];
  const decSec = q.sec === 'dec';
  (function walk(n) {
    if (n.leaf) {
      const dup = arr => arr.some(x => leafHTML(x) === leafHTML(n));   // bir xil son ikki marta aylantirilmaydi
      if (n.form === 'per') { if (!dup(pers)) pers.push(n); }
      else if ((n.form === 'mix' || (n.form === 'dec' && !decSec)) && !dup(conv)) conv.push(n);
      return;
    }
    walk(n.l); walk(n.r); ops.push(n);
  })(q.tree);
  const E = '<span class="eq">=</span>';
  if (pers.length) out.push({ t: "Davriy kasrlarni oddiy kasrga aylantiramiz: suratga verguldan keyingi son ayirilgan davrgacha bo'lgan son, maxrajga davrdagi raqamlar soniga teng 9 lar va davrgacha raqamlar soniga teng 0 lar yoziladi",
    h: pers.map(l => {
      const p = perRaw(l.disp), parts = [leafHTML(l), (p.w ? p.w + '<span class="op">+</span>' : '') + fracHTML(p.num, p.den)];
      if (p.w || gcd(p.num, p.den) > 1) parts.push(valHTML(l.v));
      return parts.join(E);
    }).join('<span class="sep">;</span>') });
  if (conv.length) out.push({ t: "Aralash son va o'nli kasrlarni oddiy kasrga aylantiramiz", h: conv.map(l => leafHTML(l) + E + valHTML(l.v)).join('<span class="sep">;</span>') });
  const dv = v => v.d === 1 ? String(v.n) : decText(v);
  ops.forEach((n, i) => {
    let h, t = `${i + 1}-amal`;
    if (decSec) {
      h = dv(n.l.v) + `<span class="op">${n.op}</span>` + dv(n.r.v) + E;
      if (n.op === '÷' && n.r.v.d > 1) {
        const k = decPlaces(n.r.v, 6), p = Math.pow(10, k);
        h += dv(F(n.l.v.n * p, n.l.v.d)) + '<span class="op">÷</span>' + dv(F(n.r.v.n * p, n.r.v.d)) + E;
        t += `: bo'luvchidagi vergulni yo'qotish uchun ikkala sonni ${p} ga ko'paytiramiz`;
      } else if (n.op === '×') t += ": vergulni hisobga olmay ko'paytiramiz, so'ng ikkala ko'paytuvchidagi verguldan keyingi raqamlar soni qadar raqamni vergul bilan ajratamiz";
      else if (n.op !== '÷') t += ': vergulni vergul ostiga yozib hisoblaymiz';
      h += dv(n.v);
    } else {
      h = valHTML(n.l.v) + `<span class="op">${n.op}</span>` + valHTML(n.r.v) + E;
      if (n.op === '÷') h += valHTML(n.l.v) + '<span class="op">×</span>' + valHTML(F(n.r.v.d, n.r.v.n)) + E;
      h += valHTML(n.v);
      if (n.op === '÷') t += ": bo'lish — teskari kasrga ko'paytirish";
    }
    out.push({ t, h });
  });
  if (q.fmt === 'mixed') out.push({ t: "Javobni aralash son ko'rinishida yozamiz", h: valHTML(q.ans) + E + mixedHTML(q.ans) });
  if (q.fmt === 'dec' && !decSec) out.push({ t: "Javobni o'nli kasr ko'rinishida yozamiz", h: valHTML(q.ans) + E + decText(q.ans) });
  if (q.fmt === 'per') out.push({ t: "Javobni davriy kasr ko'rinishida yozamiz: suratni maxrajga bo'lamiz, takrorlanuvchi raqamlar qavsga olinadi", h: valHTML(q.ans) + E + perText(q.ans) });
  return out;
}
const hasOp = (t, o) => !t.leaf && (t.op === o || hasOp(t.l, o) || hasOp(t.r, o));
const hasForm = (t, f) => leavesOf(t, []).some(x => x.form === f);
/* javob savoldagi sonlar ko'rinishida so'raladi */
function pickFmt(q) {
  const a = q.ans;
  if (a.d === 1) return 'int';
  if (decPlaces(a) > 0 && hasForm(q.tree, 'dec') && Math.random() < 0.8) return 'dec';
  if (a.n < a.d) return 'proper';
  const wm = 1 + (hasForm(q.tree, 'mix') ? 2 : 0), wi = 1 + (hasForm(q.tree, 'imp') ? 2 : 0);
  return Math.random() * (wm + wi) < wm ? 'mixed' : 'improper';
}
function buildQuestions(level, total) {
  let out = [];
  const seen = {};
  const add = q => {
    const key = exprHTML(q.tree);
    if (seen[key]) return false;
    seen[key] = 1; q.html = key; q.fmt = pickFmt(q); out.push(q); return true;
  };
  while (out.length < total) add(makeQuestion(level));
  const has = f => out.some(x => x.fmt === f);
  // har seriyada kamida bitta o'nli kasr va iloji bo'lsa bitta aralash son javob
  if (total >= 3 && !has('dec')) {
    for (let i = 0; i < 4000; i++) {
      const q = makeQuestion(level), key = exprHTML(q.tree);
      if (seen[key] || !(decPlaces(q.ans) > 0 && hasForm(q.tree, 'dec'))) continue;
      const cand = [];
      out.forEach((x, j) => { if (x.fmt !== 'mixed') cand.push(j); });
      if (!cand.length) break;
      seen[key] = 1; q.html = key; q.fmt = 'dec'; out[cand[ri(0, cand.length - 1)]] = q;
      break;
    }
  }
  if (total >= 3 && !has('mixed')) {
    for (const x of out) { const a = x.ans; if (x.fmt === 'improper' && a.d > 1 && a.n > a.d) { x.fmt = 'mixed'; break; } }
  }
  // har seriyada bo'lishli misollar (5 va undan ko'p zarbada kamida ikkita)
  const needDiv = total >= 5 ? 2 : total >= 2 ? 1 : 0;
  const cnt = f => out.filter(f).length;
  const isDiv = x => hasOp(x.tree, '÷');
  for (let g = 0; g < 4000 && cnt(isDiv) < needDiv; g++) {
    const dq = makeQuestion(level), dkey = exprHTML(dq.tree);
    if (seen[dkey] || !hasOp(dq.tree, '÷')) continue;
    const spare = [];
    out.forEach((x, j) => {
      if (isDiv(x)) return;
      if (x.fmt === 'dec' && cnt(y => y.fmt === 'dec') < 2) return;
      if (x.fmt === 'mixed' && cnt(y => y.fmt === 'mixed') < 2) return;
      spare.push(j);
    });
    if (!spare.length) break;
    seen[dkey] = 1; dq.html = dkey; dq.fmt = pickFmt(dq);
    out[spare[ri(0, spare.length - 1)]] = dq;
  }
  return out;
}

/* =====================================================================
   2b. Bo'limlar: aralash kasrlar, o'nli kasrlar, davriy kasrlar, umumiy
   Har bir savol e'lon qilinishidan oldin tekshiriladi:
     1) savoldagi har bir son yozuvi qaytadan o'qilib, qiymati solishtiriladi;
     2) ifoda qaytadan hisoblanadi va javob bilan solishtiriladi;
     3) javob so'ralgan ko'rinishda yozilib, qayta o'qiladi — qiymati bir xil bo'lishi shart.
   ===================================================================== */
/* Kasr turlari va amallar: har bir tur uchun amallar alohida tanlanadi */
const TYPES = { mix: "Aralash kasrlar", dec: "O'nli kasrlar", per: 'Davriy kasrlar' };
const OP_NAMES = { '+': "Qo'shish", '−': 'Ayirish', '×': "Ko'paytirish", '÷': "Bo'lish" };
const ALL_SEL = [];
for (const t in TYPES) for (const o of OPS) ALL_SEL.push(t + o);
const LI = { easy: 0, mid: 1, hard: 2 };

/* ---------- davriy kasr: bo'lish orqali yozuv va qayta o'qish ---------- */
function perParts(v) {
  const w = Math.floor(v.n / v.d);
  let r = v.n - w * v.d;
  const digits = [], seen = new Map();
  while (r !== 0 && !seen.has(r) && digits.length < 60) { seen.set(r, digits.length); r *= 10; digits.push(Math.floor(r / v.d)); r %= v.d; }
  if (r === 0) return { w, pre: digits.join(''), per: '' };
  const s = seen.get(r);
  return { w, pre: digits.slice(0, s).join(''), per: digits.slice(s).join('') };
}
const perText = v => { const p = perParts(v); return p.w + ',' + p.pre + '(' + p.per + ')'; };
const isTerm = v => { let d = v.d; while (d % 2 === 0) d /= 2; while (d % 5 === 0) d /= 5; return d === 1; };
/* "12", "1,25", "0,(3)", "1,2(45)" → oddiy kasr (yoki null) */
function parseNum(s) {
  const m = /^(\d+)(?:,(\d*)(?:\((\d+)\))?)?$/.exec(s);
  if (!m) return null;
  const w = parseInt(m[1], 10), a = m[2] || '', c = m[3] || '';
  if (s.indexOf(',') >= 0 && !a && !c) return null;
  if (!c) return F(parseInt(m[1] + a, 10), Math.pow(10, a.length));
  const num = parseInt(a + c, 10) - parseInt(a || '0', 10), den = (Math.pow(10, c.length) - 1) * Math.pow(10, a.length);
  return F(w * den + num, den);
}
/* davriy kasrni oddiy kasrga aylantirish (yechim uchun): surat va maxraj qisqartirilmasdan */
function perRaw(text) {
  const m = /^(\d+),(\d*)\((\d+)\)$/.exec(text);
  const w = +m[1], a = m[2], c = m[3];
  const num = parseInt(a + c, 10) - parseInt(a || '0', 10), den = (Math.pow(10, c.length) - 1) * Math.pow(10, a.length);
  return { w, a, c, num, den };
}
const sameV = (x, y) => x && y && x.n === y.n && x.d === y.d;

/* ---------- sonlar (barglar) ---------- */
function mixLeaf(li, wMax) {
  const d = ri(2, [8, 10, 12][li]), p = coprime(1, d - 1, d), w = ri(1, wMax);
  return { leaf: 1, form: 'mix', v: F(w * d + p, d), w, p, d };
}
function propLeaf(li) { const d = ri(2, [8, 10, 12][li]), n = coprime(1, d - 1, d); return { leaf: 1, form: 'prop', v: F(n, d), n, d }; }
function intLeaf(lo, hi) { const k = ri(lo, hi); return { leaf: 1, form: 'int', v: F(k, 1), k }; }
/* o'nli kasr: m / 10^p, oxiri 0 bilan tugamaydi */
function decLeaf(maxPlaces, maxM) {
  const p = ri(1, maxPlaces);
  let m; do { m = ri(1, maxM); } while (m % 10 === 0);
  const v = F(m, Math.pow(10, p));
  return { leaf: 1, form: 'dec', v, disp: decText(v) };
}
/* davriy kasr: maxraji 2 va 5 dan boshqa ko'paytuvchiga ega, davri va davrgacha qismi qisqa */
const PER_DENS = [[3, 9, 6], [3, 6, 9, 11, 12, 15, 18, 30], [3, 6, 9, 11, 12, 15, 18, 22, 30, 33, 36, 45, 90]];
function perLeaf(li) {
  for (let i = 0; i < 50; i++) {
    const d = PER_DENS[li][ri(0, PER_DENS[li].length - 1)], n = coprime(1, d - 1, d), w = ri(0, [1, 2, 3][li]);
    const v = F(w * d + n, d);
    if (isTerm(v)) continue;
    const pp = perParts(v);
    if (pp.pre.length > (li ? 2 : 1) || pp.per.length > 2) continue;
    return { leaf: 1, form: 'per', v, disp: perText(v) };
  }
  return { leaf: 1, form: 'per', v: F(1, 3), disp: '0,(3)' };
}

/* ---------- ifoda daraxti ---------- */
function genT(k, leafFn, st) {
  if (k === 0) return leafFn();
  const op = st.ops[st.i++], left = ri(0, k - 1);
  return { op, l: genT(left, leafFn, st), r: genT(k - 1 - left, leafFn, st) };
}
/* amallar: bir xil bo'lmasin; 1 ta amalda seriya bo'yicha navbat bilan almashadi */
function opsFor(k, allowed, idx) {
  if (k === 1 || allowed.length === 1) return Array(k).fill(allowed[idx % allowed.length]);
  let list;
  do { list = []; for (let i = 0; i < k; i++) list.push(allowed[ri(0, allowed.length - 1)]); } while (list.every(o => o === list[0]));
  return list;
}
/* hisoblash: ayirma musbat, oraliq natijalar chegarada; o'nli bo'limda har bir natija chekli o'nli kasr */
function evalS(t, L) {
  if (t.leaf) return t.v;
  const a = evalS(t.l, L); if (!a) return null;
  const b = evalS(t.r, L); if (!b) return null;
  if (t.op === '−' && a.n * b.d <= b.n * a.d) return null;
  const r = ARITH[t.op](a, b);
  if (r.n <= 0 || r.n > L.mid || r.d > L.mid) return null;
  if (L.term && !(r.d === 1 || decPlaces(r, 6) > 0)) return null;
  t.v = r;
  return r;
}
/* bo'limlar bo'yicha sozlamalar: barglar, chegaralar */
const SEC_GEN = {
  mixAS: li => ({ leaf: () => wpick([[() => mixLeaf(li, [4, 6, 9][li]), 60], [() => propLeaf(li), 25], [() => intLeaf(1, 9), 15]])(),
    need: t => leavesOf(t, []).some(x => x.form === 'mix'), mid: [300, 600, 900][li], finN: [150, 300, 500][li], finD: [40, 60, 80][li] }),
  mixMD: li => ({ leaf: () => wpick([[() => mixLeaf(li, [3, 4, 5][li]), 60], [() => propLeaf(li), 25], [() => intLeaf(2, 6), 15]])(),
    need: t => leavesOf(t, []).some(x => x.form === 'mix'), mid: [300, 600, 1000][li], finN: [120, 300, 500][li], finD: [40, 60, 80][li] }),
  decAS: li => ({ leaf: () => Math.random() < 0.12 ? intLeaf(1, 20) : decLeaf([2, 2, 3][li], [99, 999, 9999][li]),
    need: t => leavesOf(t, []).some(x => x.form === 'dec'), term: true, mid: 1e7, finN: 1e7, finD: 1e4, maxVal: [20, 100, 100][li] }),
  decMD: li => ({ leaf: () => Math.random() < 0.2 ? intLeaf(2, 12) : decLeaf([1, 2, 2][li], [99, 99, 199][li]),
    need: t => leavesOf(t, []).some(x => x.form === 'dec'), term: true, mid: 1e7, finN: 1e7, finD: 1e4, maxVal: [100, 200, 300][li] }),
  perAS: li => ({ leaf: () => wpick([[() => perLeaf(li), 60], [() => decLeaf(1, 39), 15], [() => propLeaf(li), 13], [() => intLeaf(1, 5), 12]])(),
    need: t => leavesOf(t, []).some(x => x.form === 'per'), mid: [300, 600, 900][li], finN: [150, 300, 500][li], finD: [90, 90, 180][li] }),
  perMD: li => ({ leaf: () => wpick([[() => perLeaf(li), 60], [() => decLeaf(1, 39), 12], [() => propLeaf(li), 13], [() => intLeaf(2, 6), 15]])(),
    need: t => leavesOf(t, []).some(x => x.form === 'per'), mid: [300, 600, 900][li], finN: [150, 300, 500][li], finD: [90, 90, 180][li] })
};
/* type: mix | dec | per; allowed: shu tur uchun tanlangan amallar */
function makeSecQuestion(type, allowed, level, idx) {
  const li = LI[level], k = LEVELS[level].ops;
  for (let tries = 0; tries < 20000; tries++) {
    const ops = opsFor(k, allowed, idx + (tries > 10000 ? tries : 0));
    const md = ops.some(o => o === '×' || o === '÷'), cfg = SEC_GEN[type + (md ? 'MD' : 'AS')](li);
    const t = genT(k, cfg.leaf, { ops, i: 0 });
    if (!cfg.need(t)) continue;
    const r = evalS(t, { mid: cfg.mid, term: cfg.term });
    if (!r || r.n > cfg.finN || r.d > cfg.finD) continue;
    if (cfg.maxVal && r.n / r.d > cfg.maxVal) continue;
    if (cfg.term && r.d > 1 && !(decPlaces(r, 4) > 0)) continue;
    return { tree: t, ans: r, level, sec: type, ops: [...new Set(ops)] };
  }
  return null;
}
/* javob ko'rinishi bo'limga qarab */
function fmtFor(q) {
  const a = q.ans, s = q.sec;
  if (s === 'orig') return pickFmt(q);
  if (a.d === 1) return 'int';
  if (s === 'dec') return 'dec';
  if (s === 'per') {
    if (isTerm(a) && decPlaces(a, 4) > 0) return 'dec';
    if (isTerm(a)) return a.n < a.d ? 'proper' : 'mixed';
    const p = perParts(a);
    if (p.pre.length <= 2 && p.per.length <= 3 && Math.random() < 0.6) return 'per';
    return a.n < a.d ? 'proper' : 'mixed';
  }
  return a.n < a.d ? 'proper' : 'mixed';
}
/* javobni so'ralgan ko'rinishda matn qilib yozish (tekshiruv uchun) */
function ansText(q) {
  const a = q.ans;
  if (q.fmt === 'int') return String(a.n);
  if (q.fmt === 'dec') return decText(a);
  if (q.fmt === 'per') return perText(a);
  if (q.fmt === 'mixed') { const w = Math.floor(a.n / a.d); return w + ' ' + (a.n - w * a.d) + '/' + a.d; }
  return a.n + '/' + a.d;
}
function readAnsText(s) {
  let m = /^(\d+) (\d+)\/(\d+)$/.exec(s); if (m) return F(+m[1] * +m[3] + +m[2], +m[3]);
  m = /^(\d+)\/(\d+)$/.exec(s); if (m) return F(+m[1], +m[2]);
  return parseNum(s);
}
/* Savolni tekshirish (e'lon qilishdan oldin) */
function checkQ(q) {
  try {
    for (const l of leavesOf(q.tree, [])) {
      if (l.form === 'dec' && !sameV(parseNum(l.disp), l.v)) return false;
      if (l.form === 'per' && (!sameV(parseNum(l.disp), l.v) || l.disp !== perText(l.v))) return false;
      if (l.form === 'mix' && !sameV(F(l.w * l.d + l.p, l.d), l.v)) return false;
    }
    // ifodani qaytadan hisoblash (boshqa yo'l: umumiy maxrajsiz, to'g'ridan-to'g'ri)
    const re = t => {
      if (t.leaf) return t.form === 'dec' || t.form === 'per' ? parseNum(t.disp) : t.v;
      const a = re(t.l), b = re(t.r);
      if (t.op === '+') return F(a.n * b.d + b.n * a.d, a.d * b.d);
      if (t.op === '−') return F(a.n * b.d - b.n * a.d, a.d * b.d);
      if (t.op === '×') return F(a.n * b.n, a.d * b.d);
      return F(a.n * b.d, a.d * b.n);
    };
    const r = re(q.tree);
    if (!sameV(r, q.ans) || r.n <= 0) return false;
    if (!sameV(readAnsText(ansText(q)), q.ans)) return false;
    if (q.fmt === 'dec' && decPlaces(q.ans, 4) === 0) return false;
    return true;
  } catch (e) { return false; }
}
/* Seriya uchun savollar: tanlangan amallar (masalan 'mix+', 'per÷'); hammasi tanlansa — umumiy */
function buildSecQuestions(sel, level, total) {
  sel = (sel || []).filter(x => ALL_SEL.includes(x));
  const general = !sel.length || sel.length === ALL_SEL.length;
  if (!sel.length) sel = ALL_SEL.slice();
  const byType = {};
  for (const x of sel) (byType[x.slice(0, 3)] = byType[x.slice(0, 3)] || []).push(x.slice(3));
  const types = Object.keys(byType), cnt = {};
  const out = [], seen = {};
  let bag = [];
  for (let guard = 0; out.length < total && guard < 400; guard++) {
    if (!bag.length) bag = (general ? ['orig', ...types] : types.slice()).sort(() => Math.random() - 0.5);
    const s = bag[0];
    cnt[s] = cnt[s] || 0;
    const q = s === 'orig' ? makeQuestion(level) : makeSecQuestion(s, byType[s], level, cnt[s]);
    if (!q) { bag.shift(); continue; }
    q.sec = s;
    const key = exprHTML(q.tree);
    if (seen[key]) continue;
    q.html = key; q.fmt = fmtFor(q);
    if (!checkQ(q)) continue;
    seen[key] = 1; out.push(q); cnt[s]++; bag.shift();
  }
  while (out.length < total) { const q = makeQuestion(level); q.sec = 'orig'; q.html = exprHTML(q.tree); q.fmt = pickFmt(q); out.push(q); }
  return out;
}

/* =====================================================================
   3. Ovoz effektlari (Web Audio, fayllarsiz)
   ===================================================================== */
class Sfx {
  constructor() { this.on = true; this.ctx = null; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.8 : 0; this.out.connect(c.destination);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    // stadion shovqini (doimiy, past)
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 620; bp.Q.value = 0.5;
    this.amb = c.createGain(); this.amb.gain.value = 0.045;
    src.connect(bp).connect(this.amb).connect(this.out); src.start();
  }
  setOn(v) { this.on = v; if (this.out) this.out.gain.setTargetAtTime(v ? 0.8 : 0, this.ctx.currentTime, 0.05); }
  noise(dur, type, f, q, peak, attack = 0.01, when = 0, sweepTo = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
    if (sweepTo) fl.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(freq, dur, type = 'sine', peak = 0.2, when = 0, toFreq = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  }
  click() { this.tone(950, 0.04, 'square', 0.025); }
  warn() { this.tone(330, 0.1, 'triangle', 0.15); this.tone(262, 0.14, 'triangle', 0.15, 0.1); }
  whistle() {
    const c = this.ctx; if (!c) return;
    [[0, 0.16], [0.26, 0.5]].forEach(([w, d]) => {
      const t = c.currentTime + w;
      const o = c.createOscillator(); o.frequency.value = 2950;
      const lfo = c.createOscillator(); lfo.frequency.value = 32;
      const lg = c.createGain(); lg.gain.value = 160; lfo.connect(lg).connect(o.frequency);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.02);
      g.gain.setValueAtTime(0.11, t + d - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(this.out); o.start(t); lfo.start(t); o.stop(t + d + 0.02); lfo.stop(t + d + 0.02);
    });
  }
  kick() { this.tone(150, 0.2, 'sine', 0.7, 0, 45); this.noise(0.06, 'highpass', 1600, 0.7, 0.3, 0.002); }
  net() { this.noise(0.4, 'lowpass', 900, 0.8, 0.3, 0.01); }
  /* Olomon ovozi: o'nlab "odam" (ovoz to'lqinlari) bir unli tovushni aytadi — formant filtrlari bilan */
  voices(vowel, dur, peak, f0, f1, n = 16, when = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const F = { a: [760, 1250], u: [330, 780], o: [480, 900] }[vowel];
    const bus = c.createGain(); bus.gain.value = 1 / n;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(peak, t + 0.35);
    env.gain.setValueAtTime(peak, t + dur * 0.55); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    F.forEach((fq, i) => {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = i ? 7 : 4;
      const g = c.createGain(); g.gain.value = i ? 0.6 : 1;
      bus.connect(bp).connect(g).connect(env);
    });
    env.connect(this.out);
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(); o.type = 'sawtooth';
      const r = rand(0.82, 1.3);
      o.frequency.setValueAtTime(f0 * r, t); o.frequency.exponentialRampToValueAtTime(f1 * r, t + dur);
      const lfo = c.createOscillator(); lfo.frequency.value = rand(4, 7);
      const lg = c.createGain(); lg.gain.value = f0 * r * 0.025;
      lfo.connect(lg).connect(o.frequency);
      o.connect(bus); o.start(t + rand(0, 0.15)); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
    }
  }
  /* stadion shovqinini vaqtincha kuchaytirish */
  swell(level, hold) {
    if (!this.amb) return;
    const g = this.amb.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(level, t + 0.3); g.setValueAtTime(level, t + hold);
    g.linearRampToValueAtTime(0.045, t + hold + 2.2);
  }
  /* Gol: olomon bo'kiradi — shovqin balandlashadi va "aaaa!" hayqirig'i */
  cheer() {
    this.swell(0.24, 3.2);
    this.noise(4.2, 'bandpass', 1050, 0.45, 0.85, 0.2);
    this.noise(3.8, 'bandpass', 2300, 0.8, 0.35, 0.3);
    this.noise(3.0, 'lowpass', 400, 0.7, 0.45, 0.15);
    this.voices('a', 3.6, 0.55, 300, 360, 18);
  }
  /* Gol bo'lmasa: "uuuuuvvvv" — afsuslangan olomon hayqirig'i */
  groan() {
    this.swell(0.12, 1.2);
    this.voices('u', 2.6, 0.6, 270, 170, 18, 0.05);
    this.noise(2.4, 'bandpass', 420, 1.0, 0.3, 0.3, 0.05, 220);
  }
  save() { this.tone(120, 0.16, 'sine', 0.45, 0, 70); this.noise(0.12, 'lowpass', 800, 0.7, 0.35, 0.003); }
  post() {
    this.noise(0.05, 'highpass', 2200, 0.5, 0.35, 0.002);
    [520, 1187, 1843, 2795].forEach((f, i) => this.tone(f, 1.3 - i * 0.22, 'sine', 0.2 / (i + 1)));
  }
}

/* =====================================================================
   4. 3D: teksturalar
   ===================================================================== */
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.userData.redraw = () => { draw(c.getContext('2d'), w, h); t.needsUpdate = true; };
  return t;
}
const grassTexture = () => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#2e7d3b'; g.fillRect(0, 0, w, h / 2);
  g.fillStyle = '#27703a'; g.fillRect(0, h / 2, w, h / 2);
  for (let i = 0; i < 22000; i++) {
    const x = Math.random() * w, y = Math.random() * h, l = 2 + Math.random() * 4;
    const k = Math.random();
    g.strokeStyle = k < 0.5 ? `rgba(18,60,24,${0.18 + Math.random() * 0.2})` : `rgba(120,190,110,${0.08 + Math.random() * 0.12})`;
    g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 1.5, y - l); g.stroke();
  }
});
const netTexture = () => canvasTex(64, 64, (g, w, h) => {
  // olti burchakli (romb) to'r katagi
  g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2.5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
});
const glowTexture = () => canvasTex(128, 128, (g, w) => {
  const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,246,214,0.75)');
  gr.addColorStop(0.45, 'rgba(255,230,170,0.18)'); gr.addColorStop(1, 'rgba(255,230,170,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
});
const skyTexture = () => canvasTex(8, 512, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#02040b'); gr.addColorStop(0.55, '#0a1430'); gr.addColorStop(1, '#22335f');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});
const boardTexture = () => canvasTex(1024, 128, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0d1630'); gr.addColorStop(1, '#070b18');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // matnni o'lchab, kenglikka sig'diramiz (shrift har xil bo'lsa ham ustma-ust tushmaydi)
  const parts = [['KASRLAR KUBOGI', '#f2b84b'], ['½  ⅓  ¾', '#e8ecf3'], ['MATEMATIK LIGA', '#7fb2ff']];
  let size = 74, widths, gap;
  for (; size > 30; size -= 2) {
    g.font = `700 ${size}px "Saira Condensed", "Arial Narrow", Impact, sans-serif`;
    widths = parts.map(p => g.measureText(p[0]).width);
    gap = (w - widths.reduce((a, b) => a + b, 0)) / parts.length;
    if (gap >= 40) break;
  }
  g.textBaseline = 'middle';
  let x = gap / 2;
  parts.forEach(([txt, col], i) => { g.fillStyle = col; g.fillText(txt, x, h / 2 + 3); x += widths[i] + gap; });
  g.fillStyle = 'rgba(255,255,255,0.06)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
});

/* =====================================================================
   5. 3D: o'yinchi — real odam modeli + harakat yozuvi (mocap) animatsiyalari
   Model: Ready Player Me avatari (yuz, ko'z, soch, kiyim teksturalari bilan)
   Animatsiyalar: Ready Player Me Animation Library (studiyada yozib olingan
   haqiqiy odam harakatlari): turish, yugurish, quvonish, afsuslanish.
   Zarba va darvozabon sakrashi — suyaklarni burish orqali (protsedural).
   ===================================================================== */
const RAW = 'https://raw.githubusercontent.com/';
const RPM_ANIM = RAW + 'readyplayerme/animation-library/master/masculine/glb/';
// Har bir fayl uchun bir nechta manzil: birinchisi ishlamasa, keyingisi sinab ko'riladi
const ASSETS = {
  avatar: ['assets/avatar.glb', RAW + 'wass08/r3f-lipsync-tutorial/main/public/models/646d9dcdc8a5f5bddbfac913.glb'],
  idle: ['assets/idle.glb', RPM_ANIM + 'idle/M_Standing_Idle_001.glb'],
  run: ['assets/run.glb', RPM_ANIM + 'locomotion/M_Run_001.glb'],
  hooray: ['assets/hooray.glb', RPM_ANIM + 'expression/M_Standing_Expressions_010.glb'],
  dance: ['assets/dance.glb', RPM_ANIM + 'dance/M_Dances_001.glb'],
  facepalm: ['assets/facepalm.glb', RPM_ANIM + 'expression/M_Standing_Expressions_008.glb'],
  upset: ['assets/upset.glb', RPM_ANIM + 'expression/M_Standing_Expressions_007.glb'],
  jump: ['assets/jump.glb', RPM_ANIM + 'dance/M_Dances_009.glb'],
  fans: ['assets/fans.glb', RPM_ANIM + 'expression/M_Standing_Expressions_013.glb'],
  salute: ['assets/salute.glb', RPM_ANIM + 'expression/M_Standing_Expressions_016.glb'],
  flex: ['assets/flex.glb', RPM_ANIM + 'expression/M_Standing_Expressions_006.glb']
};
const ONE_SHOT = ['hooray', 'facepalm', 'upset', 'fans', 'salute', 'flex'];

/* Golni nishonlashning 10 xil uslubi (har gal tasodifiy tanlanadi) */
const CELEB = {
  hooray: 'Ura! Qo\'llar osmonga', dance: 'Disko raqsi', jump: 'Sakrab raqs', fans: 'Muxlislarga salom', salute: 'Harbiy salom',
  flex: "G'alaba ishorasi", airplane: 'Samolyot', slide: 'Tizzada sirpanish', siuu: 'SIUUU!', flip: 'Salto'
};
const CELEB_CLIP = { hooray: 'hooray', dance: 'dance', jump: 'jump', fans: 'fans', salute: 'salute', flex: 'flex' };

/* Kiyim ranglari: zarba beruvchi — qizil forma, darvozabon — yashil-sariq forma */
/* Forma: futbolka, shorti, getra (paypoq) va butsi. Raqam va ism futbolkaning orqasida */
const LOOK = {
  kicker: { top: 0xc8102e, bottom: 0xf4f4f4, socks: 0xc8102e, band: 0xf4f4f4, shoes: 0x15171c, ink: '#ffffff', edge: 'rgba(60,0,10,0.55)' },
  keeper: { top: 0x9fdc2a, bottom: 0x1c1f26, socks: 0x1c1f26, band: 0x9fdc2a, shoes: 0x15171c, hair: 0.4, skin: [0.86, 0.74, 0.66], ink: '#11140c', edge: 'rgba(255,255,255,0.35)' }
};
function dress(m, look) {
  const solid = c => { m.map = null; m.color.setHex(c); m.needsUpdate = true; };
  if (m.name === 'Wolf3D_Outfit_Top') { solid(look.top); m.roughness = 0.7; }
  else if (m.name === 'Wolf3D_Outfit_Bottom') solid(look.bottom);
  else if (m.name === 'Wolf3D_Outfit_Footwear') solid(look.shoes);
  else if (m.name === 'Wolf3D_Hair' && look.hair) m.color.multiplyScalar(look.hair);
  else if ((m.name === 'Wolf3D_Skin' || m.name === 'Wolf3D_Body') && look.skin) m.color.setRGB(...look.skin);
}
/* Getra: oyoqning tizzadan pastki qismini (Leg/Foot suyaklariga bog'langan nuqtalar) paypoq rangiga bo'yaymiz */
const GET = ['getX', 'getY', 'getZ', 'getW'];
function addSocks(mesh, look) {
  const g = mesh.geometry, sk = mesh.skeleton;
  if (!g.attributes.sockM) {
    sk.update(); mesh.updateMatrixWorld(true);
    const knee = sk.bones.find(b => b.name === 'LeftLeg');
    g.userData.kneeY = knee ? knee.getWorldPosition(V()).y : 0.5;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = si.count, mk = new Float32Array(n), ys = new Float32Array(n), p = V();
    const legBones = new Set(['LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase']);
    for (let i = 0; i < n; i++) {
      // oyoq suyaklarining umumiy ta'siri — paypoq hududi
      let leg = 0;
      for (let c = 0; c < 4; c++) { const b = sk.bones[si[GET[c]](i)]; if (b && legBones.has(b.name)) leg += sw[GET[c]](i); }
      mk[i] = leg;
      mesh.getVertexPosition(i, p); mesh.localToWorld(p); ys[i] = p.y;
    }
    g.setAttribute('sockM', new THREE.BufferAttribute(mk, 1));
    g.setAttribute('pY', new THREE.BufferAttribute(ys, 1));
  }
  const kneeY = g.userData.kneeY;
  const m = mesh.material, sockC = new THREE.Color(look.socks), bandC = new THREE.Color(look.band);
  m.customProgramCacheKey = () => 'socks';
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { sockColor: { value: sockC }, bandColor: { value: bandC }, sockTop: { value: kneeY - 0.06 }, bandLow: { value: kneeY - 0.115 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float sockM;\nattribute float pY;\nvarying float vSM;\nvarying float vPY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSM = sockM; vPY = pY;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSM;\nvarying float vPY;\nuniform vec3 sockColor;\nuniform vec3 bandColor;\nuniform float sockTop;\nuniform float bandLow;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (vSM > 0.5 && vPY < sockTop) diffuseColor.rgb = vPY > bandLow ? bandColor : sockColor;');
  };
  m.needsUpdate = true;
}
/* Shorti: yuqori 8,5 sm qismi futbolka rangida — futbolka belidan pastga tushib turgandek ko'rinadi.
   Geometriya o'zgarmaydi, shuning uchun harakatda kiyimlar bir-biridan o'tib ketmaydi */
function paintShorts(mesh, look) {
  const g = mesh.geometry;
  let maxY = g.userData.maxY;
  if (!g.attributes.pY) {
    mesh.skeleton.update(); mesh.updateMatrixWorld(true);
    const n = g.attributes.position.count, ys = new Float32Array(n), p = V();
    maxY = -Infinity;
    for (let i = 0; i < n; i++) { mesh.getVertexPosition(i, p); mesh.localToWorld(p); ys[i] = p.y; maxY = Math.max(maxY, p.y); }
    g.setAttribute('pY', new THREE.BufferAttribute(ys, 1));
    g.userData.maxY = maxY;
  }
  const m = mesh.material, shirt = new THREE.Color(look.top), hem = maxY - 0.085;
  m.customProgramCacheKey = () => 'shortsHem';
  m.onBeforeCompile = sh => {
    sh.uniforms.shirtColor = { value: shirt }; sh.uniforms.hemY = { value: hem };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float pY;\nvarying float vPY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPY = pY;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPY;\nuniform vec3 shirtColor;\nuniform float hemY;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (vPY > hemY) diffuseColor.rgb = shirtColor * (vPY < hemY + 0.012 ? 0.82 : 1.0);');
  };
  m.needsUpdate = true;
}
/* Futbolkadagi yozuv (ism va raqam) uchun kanvas */
function drawKit(ctx, w, h, name, num, look, front) {
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const fam = '"Saira Condensed", "Arial Narrow", Impact, sans-serif';
  const put = (txt, y, size, maxW) => {
    let sz = size; ctx.font = `700 ${sz}px ${fam}`;
    while (ctx.measureText(txt).width > maxW && sz > 20) { sz -= 4; ctx.font = `700 ${sz}px ${fam}`; }
    ctx.lineWidth = Math.max(4, sz * 0.07); ctx.strokeStyle = look.edge; ctx.strokeText(txt, w / 2, y);
    ctx.fillStyle = look.ink; ctx.fillText(txt, w / 2, y);
  };
  if (front) { if (num) put(String(num), h / 2, 210, w * 0.9); return; }
  // yon tomonlari tanaga burilib ketadi, shuning uchun ism markaziy yarmida
  if (name) put(name.toUpperCase(), h * 0.13, 92, w * 0.5);
  if (num) put(String(num), h * 0.6, 390, w * 0.6);
}
/* Animatsiyani joyida bajariladigan qilamiz (faqat Hips balandligi qoladi) */
function prepClip(clip) {
  clip.tracks = clip.tracks.filter(t => !t.name.endsWith('.position') || t.name.startsWith('Hips.'));
  const hp = clip.tracks.find(t => t.name === 'Hips.position');
  if (hp) { const v = hp.values, x0 = v[0], z0 = v[2]; for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; } }
  return clip;
}

const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm',
  'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'];

/* Pozalar — tana o'qlarida (radian): X — yonlama o'q (+: oyoq/qo'l orqaga, tana oldinga egiladi, tizza bukiladi),
   Z — old tekislik (o'ng qo'l: − ko'tariladi, + tushadi; chap qo'l: + ko'tariladi, − tushadi) */
const POSE = {
  ready: { Spine: [0.3, 0, 0], Neck: [-0.3, 0, 0], RightUpLeg: [-0.6, 0, -0.15], LeftUpLeg: [-0.6, 0, 0.15], RightLeg: [1.1, 0, 0], LeftLeg: [1.1, 0, 0],
    RightFoot: [-0.5, 0, 0], LeftFoot: [-0.5, 0, 0], RightArm: [-0.6, 0, 0.1], LeftArm: [-0.6, 0, -0.1], RightForeArm: [-0.6, 0, 0], LeftForeArm: [-0.6, 0, 0] },
  kickBack: { Spine: [0.05, 0, 0], RightUpLeg: [0.75, 0, 0], RightLeg: [1.7, 0, 0], RightFoot: [0.3, 0, 0], LeftUpLeg: [-0.35, 0, 0], LeftLeg: [0.45, 0, 0], LeftFoot: [-0.1, 0, 0],
    LeftArm: [-0.3, 0, 0.5], RightArm: [0.4, 0, -0.3], RightForeArm: [-0.3, 0, 0], LeftForeArm: [-0.3, 0, 0] },
  kickMid: { Spine: [-0.05, 0, 0], RightUpLeg: [0.1, 0, 0], RightLeg: [1.35, 0, 0], RightFoot: [0.35, 0, 0], LeftUpLeg: [-0.3, 0, 0], LeftLeg: [0.4, 0, 0], LeftFoot: [-0.1, 0, 0],
    LeftArm: [-0.25, 0, 0.55], RightArm: [0.3, 0, -0.4], RightForeArm: [-0.3, 0, 0], LeftForeArm: [-0.3, 0, 0] },
  kickHit: { Spine: [-0.15, 0, 0], RightUpLeg: [-0.45, 0, 0], RightLeg: [0.3, 0, 0], RightFoot: [0.35, 0, 0], LeftUpLeg: [-0.25, 0, 0], LeftLeg: [0.4, 0, 0], LeftFoot: [-0.1, 0, 0],
    LeftArm: [-0.2, 0, 0.6], RightArm: [0.2, 0, -0.5], RightForeArm: [-0.3, 0, 0], LeftForeArm: [-0.3, 0, 0] },
  kickFollow: { Spine: [-0.25, 0, 0], RightUpLeg: [-1.25, 0, 0], RightLeg: [0.15, 0, 0], RightFoot: [0.3, 0, 0], LeftUpLeg: [-0.05, 0, 0], LeftLeg: [0.3, 0, 0], LeftFoot: [0, 0, 0],
    LeftArm: [-0.2, 0, 0.6], RightArm: [0.3, 0, -0.5], RightForeArm: [-0.3, 0, 0], LeftForeArm: [-0.3, 0, 0] },
  dive: { RightArm: [0, 0, -2.3], LeftArm: [0, 0, 2.3], RightForeArm: [0, 0, 0], LeftForeArm: [0, 0, 0], RightUpLeg: [0, 0, -0.12], LeftUpLeg: [-0.25, 0, 0.12],
    LeftLeg: [0.5, 0, 0], RightLeg: [0.1, 0, 0], RightFoot: [0.3, 0, 0], LeftFoot: [0.3, 0, 0], Spine: [0, 0, 0], Neck: [-0.15, 0, 0] }
};
Object.assign(POSE, {
  airplane: { RightArm: [0, -0.3, -0.8], LeftArm: [0, 0.3, 0.8], RightForeArm: [0, 0, 0], LeftForeArm: [0, 0, 0] },
  kneel: { RightUpLeg: [0.15, 0, -0.15], LeftUpLeg: [0.15, 0, 0.15], RightLeg: [1.55, 0, 0], LeftLeg: [1.55, 0, 0], RightFoot: [0.6, 0, 0], LeftFoot: [0.6, 0, 0],
    Spine: [-0.35, 0, 0], Neck: [-0.35, 0, 0], RightArm: [0, 0, -1.7], LeftArm: [0, 0, 1.7], RightForeArm: [0, 0, 0], LeftForeArm: [0, 0, 0] },
  airUp: { RightArm: [0, 0, -2.0], LeftArm: [0, 0, 2.0], RightUpLeg: [-0.5, 0, 0], LeftUpLeg: [-0.5, 0, 0], RightLeg: [0.9, 0, 0], LeftLeg: [0.9, 0, 0] },
  siuu: { RightUpLeg: [-0.15, 0, -0.3], LeftUpLeg: [-0.15, 0, 0.3], RightLeg: [0.25, 0, 0], LeftLeg: [0.25, 0, 0], RightFoot: [-0.1, 0, 0.25], LeftFoot: [-0.1, 0, -0.25],
    RightArm: [0, -0.25, -0.3], LeftArm: [0, 0.25, 0.3], RightForeArm: [0, 0, 0], LeftForeArm: [0, 0, 0], Spine: [-0.2, 0, 0], Neck: [-0.15, 0, 0] },
  crouch: { RightUpLeg: [-0.9, 0, 0], LeftUpLeg: [-0.9, 0, 0], RightLeg: [1.6, 0, 0], LeftLeg: [1.6, 0, 0], RightFoot: [-0.7, 0, 0], LeftFoot: [-0.7, 0, 0],
    Spine: [0.4, 0, 0], RightArm: [0.6, 0, 0.3], LeftArm: [0.6, 0, -0.3] },
  tuck: { RightUpLeg: [-1.9, 0, 0], LeftUpLeg: [-1.9, 0, 0], RightLeg: [2.2, 0, 0], LeftLeg: [2.2, 0, 0], Spine: [0.6, 0, 0], Neck: [0.3, 0, 0],
    RightArm: [-1.2, 0, 0.2], LeftArm: [-1.2, 0, -0.2], RightForeArm: [-0.8, 0, 0], LeftForeArm: [-0.8, 0, 0] },
  armsUp: { RightArm: [0, 0, -2.1], LeftArm: [0, 0, 2.1], RightForeArm: [0, 0, 0], LeftForeArm: [0, 0, 0], Spine: [-0.1, 0, 0] },
  // o'rnidan turish: tizzalarni yig'ish → bir tizzaga turish → qad rostlash
  gather: { RightUpLeg: [-1.3, 0, 0], LeftUpLeg: [-1.0, 0, 0], RightLeg: [1.8, 0, 0], LeftLeg: [1.6, 0, 0], Spine: [0.3, 0, 0],
    RightArm: [-0.8, 0, 0.4], LeftArm: [-0.8, 0, -0.4], RightForeArm: [-0.4, 0, 0], LeftForeArm: [-0.4, 0, 0] },
  halfKneel: { LeftUpLeg: [-1.45, 0, 0.1], LeftLeg: [1.5, 0, 0], LeftFoot: [-0.1, 0, 0], RightUpLeg: [0.05, 0, -0.1], RightLeg: [1.55, 0, 0], RightFoot: [0.6, 0, 0],
    Spine: [0.25, 0, 0], RightArm: [-0.6, 0, 0.35], LeftArm: [-0.7, 0, -0.3], RightForeArm: [-0.5, 0, 0], LeftForeArm: [-0.6, 0, 0] }
});
// Zarba: to'pga tegish vaqtiga nisbatan kalit kadrlar [vaqt, poza, egri]
const KICK = [[-0.36, POSE.kickBack], [-0.12, POSE.kickMid], [0, POSE.kickHit, 'lin'], [0.2, POSE.kickFollow]];
const KEEP_Y = -0.13;   // darvozabon cho'kkalaganda tanani pasaytirish

function mixPose(a, b, t) {
  const o = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const p = a[k] || [0, 0, 0], q = b[k] || [0, 0, 0];
    o[k] = [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  }
  return o;
}
function keyPose(frames, t) {
  if (t <= frames[0][0]) return frames[0][1];
  for (let i = 1; i < frames.length; i++) {
    if (t <= frames[i][0]) {
      const [t0, p0] = frames[i - 1], [t1, p1, ease] = frames[i];
      const u = (t - t0) / (t1 - t0);
      return mixPose(p0, p1, ease === 'lin' ? u : easeInOut(u));
    }
  }
  return frames[frames.length - 1][1];
}

class Player {
  constructor(gltf, clips, look, fallbackColor) {
    this.root = new THREE.Group();   // joylashuv, burilish, darvozabon sakrashi
    this.body = new THREE.Group();   // modelning yo'nalishi
    this.pivot = new THREE.Group();  // salto uchun bel atrofida aylanish nuqtasi
    this.pivot.position.y = 0.95; this.body.position.y = -0.95;
    this.root.add(this.pivot); this.pivot.add(this.body);
    this.cur = {}; this.tgt = {}; this.rate = 10; this.faces = []; this.expr = {}; this.exprT = {}; this.shout = false; this.ft = 0;
    this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = V();
    this.bones = {};
    if (!gltf) { this.model = mannequin(fallbackColor); this.body.add(this.model); return; }
    this.model = cloneSkinned(gltf.scene);
    this.model.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      o.material = o.material.clone();
      dress(o.material, look);
      o.material.envMapIntensity = 0.6;
      if (o.material.name === 'Wolf3D_Body') this.legMesh = o;
      if (o.morphTargetDictionary && 'viseme_aa' in o.morphTargetDictionary) this.faces.push(o);
    });
    this.body.add(this.model);
    for (const k of BONES) this.bones[k] = this.model.getObjectByName(k);
    // dam olish holatidagi (bind) burilishlar: mahalliy va tana o'qlariga nisbatan
    this.root.updateMatrixWorld(true);
    const inv = this.model.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.rest = {}; this.restW = {}; this.restWi = {};
    for (const k of BONES) {
      const b = this.bones[k]; if (!b) continue;
      this.rest[k] = b.quaternion.clone();
      this.restW[k] = inv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion()));
      this.restWi[k] = this.restW[k].clone().invert();
    }
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const [name, clip] of Object.entries(clips)) {
      const a = this.mixer.clipAction(clip);
      if (ONE_SHOT.includes(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.actions[name] = a;
    }
    this.current = null;
    this.look = look;
    if (this.legMesh) addSocks(this.legMesh, look);
    this.model.traverse(o => { if (o.isSkinnedMesh && o.material.name === 'Wolf3D_Outfit_Bottom') paintShorts(o, look); });
    this.buildKit();
  }
  /* Futbolkaga ism va raqam: orqa va old tomondagi egilgan "yamoq", ko'krak suyagiga biriktiriladi */
  buildKit() {
    let top = null;
    this.model.traverse(o => { if (o.isSkinnedMesh && o.material.name === 'Wolf3D_Outfit_Top') top = o; });
    const spine = this.bones.Spine2 || this.bones.Spine1;
    if (!top || !spine) return;
    this.root.updateMatrixWorld(true); top.skeleton.update();
    const sp = spine.getWorldPosition(V()), p = V(), pos = top.geometry.attributes.position;
    let back = Infinity, front = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      top.getVertexPosition(i, p); top.localToWorld(p);
      if (Math.abs(p.y - (sp.y - 0.06)) > 0.1 || Math.abs(p.x - sp.x) > 0.07) continue;
      back = Math.min(back, p.z); front = Math.max(front, p.z);
    }
    if (!isFinite(back)) return;
    const R = 0.2, mk = (w, h, th0, thl, H, cy, axisZ) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 24, 1, true, th0, thl),
        new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      mesh.position.set(sp.x, cy, axisZ); mesh.renderOrder = 2;
      spine.attach(mesh);
      return { c, tex, mesh };
    };
    // avatar +Z ga qaraydi: orqa tomoni −Z
    this.kitBack = mk(512, 640, Math.PI - 0.78, 1.56, 0.42, sp.y - 0.1, back - 0.014 + R);
    this.kitFront = mk(256, 256, -0.27, 0.54, 0.11, sp.y + 0.02, front + 0.014 - R);
  }
  setKit(name, num) {
    if (!this.kitBack) return;
    for (const [k, fr] of [[this.kitBack, false], [this.kitFront, true]]) {
      drawKit(k.c.getContext('2d'), k.c.width, k.c.height, name, num, this.look, fr);
      k.tex.needsUpdate = true;
    }
  }
  snapAnim(name) {
    if (!this.mixer) return;
    this.mixer.stopAllAction();
    const a = this.actions[name];
    if (a) { a.reset(); a.setEffectiveTimeScale(1); a.setEffectiveWeight(1); a.play(); a.time = Math.random() * a.getClip().duration; }
    this.current = a ? name : null;
  }
  play(name, fade = 0.3, ts = 1, startFrac = 0) {
    const next = this.actions && this.actions[name];
    if (!next) return;
    if (this.current === name) { next.setEffectiveTimeScale(ts); return; }
    next.reset(); next.setEffectiveTimeScale(ts); next.setEffectiveWeight(1); next.play();
    next.time = startFrac * next.getClip().duration;
    const prev = this.current && this.actions[this.current];
    if (prev) prev.crossFadeTo(next, fade, false); else next.fadeIn(fade);
    this.current = name;
  }
  setPose(p, rate) { this.tgt = p || {}; if (rate) this.rate = rate; }
  snapPose(p) {
    this.tgt = p || {}; this.cur = {};
    for (const k in this.tgt) { const v = this.tgt[k]; this.cur[k] = { x: v[0], y: v[1], z: v[2], w: 1 }; }
  }
  /* Yuz ifodasi: 'shout' — og'zini katta ochib baqiradi, 'sad' — lablarini burishtiradi, 'none' — tinch */
  face(kind) {
    this.shout = kind === 'shout';
    this.exprT = kind === 'shout' ? { viseme_aa: 1 } : kind === 'sad' ? { viseme_U: 0.55, viseme_PP: 0.25 } : {};
  }
  update(dt) {
    if (!this.mixer) return;
    this.mixer.update(dt);
    const k = 1 - Math.exp(-this.rate * dt);
    for (const key of new Set([...Object.keys(this.cur), ...Object.keys(this.tgt)])) {
      const b = this.bones[key]; if (!b) continue;
      const c = this.cur[key] || (this.cur[key] = { x: 0, y: 0, z: 0, w: 0 });
      const t = this.tgt[key];
      if (t) { c.x += (t[0] - c.x) * k; c.y += (t[1] - c.y) * k; c.z += (t[2] - c.z) * k; c.w += (1 - c.w) * k; }
      else { c.w -= c.w * k; if (c.w < 0.003) { delete this.cur[key]; continue; } }
      // tana o'qlaridagi burilishni suyakning mahalliy o'qlariga o'tkazamiz
      this._e.set(c.x, c.y, c.z); this._q.setFromEuler(this._e);
      this._q2.copy(this.restWi[key]).multiply(this._q).multiply(this.restW[key]);
      this._q.copy(this.rest[key]).multiply(this._q2);
      b.quaternion.slerp(this._q, c.w);
    }
    // yuz ifodasi
    this.ft += dt;
    const km = 1 - Math.exp(-8 * dt);
    for (const key of new Set([...Object.keys(this.expr), ...Object.keys(this.exprT)])) {
      let tv = this.exprT[key] || 0;
      if (this.shout && key === 'viseme_aa') tv *= 0.7 + 0.3 * Math.sin(this.ft * 7);   // "Gooool!" — to'lqinsimon baqiriq
      this.expr[key] = (this.expr[key] || 0) + (tv - (this.expr[key] || 0)) * km;
    }
    for (const f of this.faces) {
      const d = f.morphTargetDictionary;
      for (const key in this.expr) if (key in d) f.morphTargetInfluences[d[key]] = this.expr[key];
    }
  }
  handsPos(out) {
    const L = this.bones.LeftHand, R = this.bones.RightHand;
    if (L && R) { L.getWorldPosition(out); R.getWorldPosition(this._v); return out.add(this._v).multiplyScalar(0.5); }
    this.root.updateWorldMatrix(true, false);
    return this.root.localToWorld(out.set(0, 1.95, 0));
  }
}

/* Model yuklanmasa — oddiy manekin (o'yin baribir ishlashi uchun) */
function mannequin(color) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const add = (geo, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); };
  add(new THREE.CapsuleGeometry(0.2, 0.45, 4, 10), 0, 1.2, 0);
  add(new THREE.SphereGeometry(0.13, 16, 12), 0, 1.68, 0);
  add(new THREE.CapsuleGeometry(0.08, 0.72, 4, 8), -0.11, 0.46, 0);
  add(new THREE.CapsuleGeometry(0.08, 0.72, 4, 8), 0.11, 0.46, 0);
  add(new THREE.CapsuleGeometry(0.06, 0.55, 4, 8), -0.3, 1.12, 0);
  add(new THREE.CapsuleGeometry(0.06, 0.55, 4, 8), 0.3, 1.12, 0);
  return g;
}

/* To'r uchun to'rtburchak geometriya (4 burchakdan bilinear) */
function quadGeo(p00, p10, p01, p11, sx, sy, cell) {
  const g = new THREE.PlaneGeometry(1, 1, sx, sy);
  const pos = g.attributes.position, uv = g.attributes.uv;
  const wU = p00.distanceTo(p10) / cell, wV = p00.distanceTo(p01) / cell;
  const a = V(), b = V(), v = V();
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i), w = uv.getY(i);
    a.lerpVectors(p00, p10, u); b.lerpVectors(p01, p11, u); v.lerpVectors(a, b, w);
    pos.setXYZ(i, v.x, v.y, v.z); uv.setXY(i, u * wU, w * wV);
  }
  g.computeVertexNormals();
  return g;
}
function tube(a, b, r, mat) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

/* =====================================================================
   6. 3D: stadion va rejissyor (kamera + zarba ketma-ketligi)
   ===================================================================== */
const HALF = 3.66, GOAL_H = 2.44;
const SPOT = V(0, 0.11, 11);
const RUN_FROM = V(-1.55, 0, 14.5), KICK_AT = V(-0.14, 0, 11.38);
const KEEPER_AT = V(0, 0, 0.3);
const IDLE_POS = V(1.7, 2.35, 20.6), IDLE_LOOK = V(-0.25, 1.05, 3.0);
const netZ = y => -2.2 + 0.8 * clamp(y / 2.3, 0, 1);
const T0 = 0.5, RUN = 1.2, TC = T0 + RUN;   // yugurish boshlanishi va to'pga tegish vaqti

/* Sifat darajalari: piksel byudjeti (bir kadrda chiziladigan nuqtalar soni), soyalar, tomoshabinlar zichligi */
const QUALITY = {
  high: { label: 'Yuqori', budget: 2.6e6, dpr: 2, shadows: true, shadowSize: 2048, crowd: 1 },
  mid: { label: "O'rta", budget: 1.4e6, dpr: 1.5, shadows: true, shadowSize: 1024, crowd: 0.7 },
  low: { label: 'Past', budget: 0.75e6, dpr: 1, shadows: false, shadowSize: 1024, crowd: 0.45 }
};
const QORDER = ['high', 'mid', 'low'];

class Stadium {
  constructor(el, canvas) {
    this.el = el; this.canvas = canvas;
    this.ok = false; this.ready = false; this.seq = null;
    this.clock = new THREE.Clock(); this.time = 0;
    this.excite = 0; this.ballMode = 'rest'; this.ballV = V(); this.ballInNet = false;
    this.onBanner = () => {}; this.onCloseUp = () => {}; this.sfx = null;
    this.small = Math.min(innerWidth, innerHeight) < 600;
  }

  init() {
    let r;
    try { r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { console.warn('WebGL mavjud emas', e); return false; }
    this.r = r;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;

    const s = this.scene = new THREE.Scene();
    s.background = skyTexture();
    s.fog = new THREE.FogExp2(0x0b1328, 0.0075);
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;

    this.cam = new THREE.PerspectiveCamera(31, 2.4, 0.1, 500);
    this.cv = { pos: IDLE_POS.clone(), look: IDLE_LOOK.clone(), tp: IDLE_POS.clone(), tl: IDLE_LOOK.clone(), rate: 2, lrate: 2, shake: 0 };

    this.buildLights(); this.buildPitch(); this.buildGoal(); this.buildStands();
    this.buildBoards(); this.buildFloodlights(); this.buildBall(); this.buildFx();

    let saved = 'auto';
    try { saved = localStorage.getItem('kp3d-quality') || 'auto'; } catch (e) { /* */ }
    this.setQuality(QUALITY[saved] || saved === 'auto' ? saved : 'auto');
    this.startLevel = this.level;
    new ResizeObserver(() => this.resize()).observe(this.el);
    r.setAnimationLoop(() => this.frame());
    this.ok = true;
    return true;
  }

  /* ---------- sifat va tezlik ---------- */
  // mode: 'auto' | 'high' | 'mid' | 'low'
  setQuality(mode) {
    this.mode = mode;
    if (mode === 'auto') {
      // katta ekranda (masalan, interaktiv doska) o'rta sifatdan boshlaymiz
      const px = innerWidth * innerHeight * Math.pow(devicePixelRatio || 1, 2);
      this.level = px > 3.5e6 ? 'mid' : 'high';
    } else this.level = mode;
    this.scale = 1; this.good = 0;
    this.applyLevel();
  }
  applyLevel() {
    if (!this.r) return;
    const Q = QUALITY[this.level];
    if (this.keyLight) {
      this.keyLight.castShadow = Q.shadows;
      const sh = this.keyLight.shadow;
      if (sh.mapSize.x !== Q.shadowSize) { sh.mapSize.set(Q.shadowSize, Q.shadowSize); if (sh.map) { sh.map.dispose(); sh.map = null; } }
    }
    if (this.crowdB) {
      const n = Math.floor(this.seats.length * Q.crowd);
      this.crowdB.count = n; this.crowdH.count = n;
    }
    this.resize();
  }
  /* Har 2 soniyada kadrlar tezligini (FPS) o'lchab, avtomatik rejimda sifatni moslaymiz */
  monitor(raw) {
    if (!this.ready || document.hidden || raw > 1) return;
    this.fpsT = (this.fpsT || 0) + raw; this.fpsN = (this.fpsN || 0) + 1;
    if (this.fpsT < 2) return;
    const fps = this.fpsN / this.fpsT;
    this.fps = fps; this.fpsT = 0; this.fpsN = 0;
    if (this.mode !== 'auto') return;
    const i = QORDER.indexOf(this.level);
    if (fps < 40) {
      this.good = 0;
      if (this.scale > 0.75) { this.scale = Math.max(0.75, this.scale * 0.85); this.resize(); }
      else if (i < QORDER.length - 1) { this.level = QORDER[i + 1]; this.scale = 1; this.applyLevel(); }
      else if (this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * 0.85); this.resize(); }
    } else if (fps > 56) {
      if (++this.good >= 4) {
        this.good = 0;
        if (this.scale < 1) { this.scale = Math.min(1, this.scale * 1.12); this.resize(); }
        else if (i > 0 && this.level !== this.startLevel) { this.level = QORDER[i - 1]; this.applyLevel(); }
      }
    } else this.good = 0;
  }
  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h || !this.r) return;
    // ekran qanchalik katta bo'lmasin, chiziladigan piksellar soni byudjetdan oshmaydi
    const Q = QUALITY[this.level || 'high'];
    const pr = Math.max(0.35, Math.min(devicePixelRatio || 1, Q.dpr, Math.sqrt(Q.budget / (w * h))) * (this.scale || 1));
    this.r.setPixelRatio(pr);
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.fov = w / h < 2 ? 40 : 31;
    this.cam.updateProjectionMatrix();
  }

  /* ---------- yorug'lik ---------- */
  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xa9bbff, 0x1d3320, 0.55));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.7);
    key.position.set(-14, 26, 24); key.target.position.set(0, 0, 6);
    key.castShadow = true; this.keyLight = key;
    const sh = key.shadow, sz = this.small ? 1024 : 2048;
    sh.mapSize.set(sz, sz);
    Object.assign(sh.camera, { left: -15, right: 15, top: 17, bottom: -17, near: 5, far: 80 });
    sh.bias = -0.0004; sh.normalBias = 0.03;
    s.add(key, key.target);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.9); fill.position.set(18, 20, 16); s.add(fill);
    const rim = new THREE.DirectionalLight(0xffe2b0, 1.5); rim.position.set(6, 18, -30); s.add(rim);
  }

  /* ---------- maydon va chiziqlar ---------- */
  buildPitch() {
    const s = this.scene;
    const tex = grassTexture();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(110 / 11, 140 / 11); tex.offset.set(0, 0.27);
    tex.anisotropy = this.r.capabilities.getMaxAnisotropy();
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(110, 140),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0, envMapIntensity: 0.25 }));
    pitch.rotation.x = -Math.PI / 2; pitch.position.set(0, 0, 26); pitch.receiveShadow = true;
    s.add(pitch);

    const lm = new THREE.MeshStandardMaterial({ color: 0xf1f5f1, roughness: 0.85, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2 });
    const line = (x1, z1, x2, z2, w = 0.12) => {
      const dx = x2 - x1, dz = z2 - z1;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.hypot(dx, dz) + w, w).rotateX(-Math.PI / 2), lm);
      m.position.set((x1 + x2) / 2, 0.006, (z1 + z2) / 2); m.rotation.y = -Math.atan2(dz, dx); m.receiveShadow = true;
      s.add(m);
    };
    line(-34, 0, 34, 0);
    line(-9.16, 0, -9.16, 5.5); line(9.16, 0, 9.16, 5.5); line(-9.16, 5.5, 9.16, 5.5);
    line(-20.16, 0, -20.16, 16.5); line(20.16, 0, 20.16, 16.5); line(-20.16, 16.5, 20.16, 16.5);
    line(-34, 0, -34, 52.5); line(34, 0, 34, 52.5); line(-34, 52.5, 34, 52.5);
    const a = Math.acos(5.5 / 9.15);
    const arc = new THREE.Mesh(new THREE.RingGeometry(9.09, 9.21, 64, 1, 1.5 * Math.PI - a, 2 * a).rotateX(-Math.PI / 2), lm);
    arc.position.set(0, 0.006, 11); arc.receiveShadow = true; s.add(arc);
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24).rotateX(-Math.PI / 2), lm);
    spot.position.set(0, 0.007, 11); s.add(spot);
    const circle = new THREE.Mesh(new THREE.RingGeometry(9.09, 9.21, 96).rotateX(-Math.PI / 2), lm);
    circle.position.set(0, 0.006, 52.5); s.add(circle);
    // maydon atrofidagi yo'lak
    const track = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshStandardMaterial({ color: 0x13241a, roughness: 1 }));
    track.rotation.x = -Math.PI / 2; track.position.set(0, -0.02, 26); s.add(track);
  }

  /* ---------- darvoza va to'r ---------- */
  buildGoal() {
    const s = this.scene, R = 0.06;
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.1, envMapIntensity: 0.7 });
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(R, R, GOAL_H + R, 20), white);
      p.position.set(sx * HALF, (GOAL_H + R) / 2, 0); p.castShadow = true; s.add(p);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(R, R, HALF * 2 + 2 * R, 20), white);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, GOAL_H, 0); bar.castShadow = true; s.add(bar);

    const grey = new THREE.MeshStandardMaterial({ color: 0x8d96a3, roughness: 0.5, metalness: 0.5 });
    s.add(tube(V(-HALF, 2.3, -1.4), V(HALF, 2.3, -1.4), 0.025, grey));
    s.add(tube(V(-HALF, 0.02, -2.2), V(HALF, 0.02, -2.2), 0.025, grey));
    for (const sx of [-1, 1]) {
      s.add(tube(V(sx * HALF, GOAL_H, 0), V(sx * HALF, 2.3, -1.4), 0.022, grey));
      s.add(tube(V(sx * HALF, 2.3, -1.4), V(sx * HALF, 0.02, -2.2), 0.022, grey));
      s.add(tube(V(sx * HALF, 0.02, 0), V(sx * HALF, 0.02, -2.2), 0.022, grey));
    }

    const tex = netTexture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
    const nm = new THREE.MeshStandardMaterial({ map: tex, color: 0xdde3ea, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9, envMapIntensity: 0.5 });
    const cell = 0.2;
    this.netBack = new THREE.Mesh(quadGeo(V(-HALF, 0, -2.2), V(HALF, 0, -2.2), V(-HALF, 2.3, -1.4), V(HALF, 2.3, -1.4), 48, 18, cell), nm);
    this.netBase = Float32Array.from(this.netBack.geometry.attributes.position.array);
    s.add(this.netBack);
    s.add(new THREE.Mesh(quadGeo(V(-HALF, GOAL_H, 0), V(HALF, GOAL_H, 0), V(-HALF, 2.3, -1.4), V(HALF, 2.3, -1.4), 24, 4, cell), nm));
    for (const sx of [-1, 1]) s.add(new THREE.Mesh(quadGeo(V(sx * HALF, 0, 0), V(sx * HALF, 0, -2.2), V(sx * HALF, GOAL_H, 0), V(sx * HALF, 2.3, -1.4), 8, 10, cell), nm));
    this.netHit = null; this.netAmp = 0;
  }
  hitNet(x, y) { this.netHit = { x, y, t: 0 }; }
  updateNet(dt) {
    const h = this.netHit; if (!h) return;
    h.t += dt;
    const amp = this.netAmp = 0.55 * Math.exp(-2.4 * h.t) * (0.72 + 0.28 * Math.cos(11 * h.t));
    const pos = this.netBack.geometry.attributes.position, arr = pos.array, base = this.netBase;
    const done = h.t > 3.5;
    for (let i = 0; i < arr.length; i += 3) {
      const dx = base[i] - h.x, dy = base[i + 1] - h.y;
      const f = done ? 0 : amp * Math.exp(-(dx * dx + dy * dy) / 0.55);
      arr[i] = base[i]; arr[i + 1] = base[i + 1] + f * 0.3; arr[i + 2] = base[i + 2] - f * 0.95;
    }
    pos.needsUpdate = true;
    if (done) { this.netHit = null; this.netAmp = 0; }
  }
  resetNet() { this.netHit = { x: 0, y: 0, t: 99 }; this.updateNet(0); }

  /* ---------- tribunalar va tomoshabinlar ---------- */
  buildStands() {
    const boxes = [], seats = [], dens = this.small ? 0.62 : 0.88, sp = 0.72;
    const stand = (axis, front, back, from, to, rows, h0 = 1.1, rise = 0.48, depth = 0.9) => {
      const len = to - from, mid = (from + to) / 2;
      let top = 0;
      for (let i = 0; i < rows; i++) {
        const h = h0 + i * rise, c = front + back * (i * depth + depth / 2);
        top = h;
        boxes.push(axis === 'x' ? new THREE.BoxGeometry(len, h, depth).translate(mid, h / 2, c) : new THREE.BoxGeometry(depth, h, len).translate(c, h / 2, mid));
        for (let a = from + 0.4; a < to - 0.3; a += sp) {
          if (Math.random() > dens) continue;
          const j = a + rand(-0.12, 0.12), cc = c + rand(-0.08, 0.08);
          seats.push(axis === 'x' ? { x: j, y: h, z: cc, ph: Math.random() } : { x: cc, y: h, z: j, ph: Math.random() });
        }
      }
      // orqa devor va tom
      const backC = front + back * (rows * depth + 0.4), roofY = top + 5.5, roofD = rows * depth * 0.75;
      if (axis === 'x') {
        boxes.push(new THREE.BoxGeometry(len, roofY, 0.8).translate(mid, roofY / 2, backC));
        boxes.push(new THREE.BoxGeometry(len, 0.5, roofD).translate(mid, roofY, backC - back * roofD / 2));
      } else {
        boxes.push(new THREE.BoxGeometry(0.8, roofY, len).translate(backC, roofY / 2, mid));
        boxes.push(new THREE.BoxGeometry(roofD, 0.5, len).translate(backC - back * roofD / 2, roofY, mid));
      }
      // tom ostidagi chiroqlar qatori
      const strip = new THREE.Mesh(axis === 'x' ? new THREE.BoxGeometry(len, 0.12, 0.25) : new THREE.BoxGeometry(0.25, 0.12, len),
        new THREE.MeshBasicMaterial({ color: 0xfff1cf }));
      const sc = backC - back * (roofD - 0.3);
      if (axis === 'x') strip.position.set(mid, roofY - 0.3, sc); else strip.position.set(sc, roofY - 0.3, mid);
      this.scene.add(strip);
    };
    stand('x', -7.6, -1, -62, 62, 22);           // darvoza ortidagi asosiy tribuna
    stand('x', 61, 1, -62, 62, 16);              // qarama-qarshi tribuna
    stand('z', -40, -1, -8, 60, 14, 1.0);        // chap yon
    stand('z', 40, 1, -8, 60, 14, 1.0);          // o'ng yon
    const standMesh = new THREE.Mesh(mergeGeometries(boxes), new THREE.MeshStandardMaterial({ color: 0x171e2c, roughness: 0.95, envMapIntensity: 0.2 }));
    this.scene.add(standMesh);

    // tasodifiy tartib: past sifatda tomoshabinlar bir tekis siyraklashadi
    for (let i = seats.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [seats[i], seats[j]] = [seats[j], seats[i]]; }
    this.seats = seats;
    const n = seats.length;
    const bodyG = new THREE.CylinderGeometry(0.15, 0.19, 0.62, 6).translate(0, 0.31, 0);
    const headG = new THREE.IcosahedronGeometry(0.115, 0).translate(0, 0.76, 0);
    this.crowdB = new THREE.InstancedMesh(bodyG, new THREE.MeshLambertMaterial(), n);
    this.crowdH = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial(), n);
    const shirts = ['#f2b84b', '#f2b84b', '#2f6fd6', '#2f6fd6', '#e9edf5', '#d44f4f', '#3fb68b', '#262c3a', '#ffcf6e', '#7fb2ff'];
    const skins = ['#f1c7a5', '#d9a27f', '#b97c58', '#8a5a3c'];
    const m = new THREE.Matrix4(), c = new THREE.Color(), grey = new THREE.Color(0x4a5060);
    seats.forEach((st, i) => {
      const sc = rand(0.88, 1.1);
      m.makeScale(sc, sc, sc).setPosition(st.x, st.y, st.z);
      this.crowdB.setMatrixAt(i, m); this.crowdH.setMatrixAt(i, m);
      // televizordagidek: ranglar xira, past kontrast
      this.crowdB.setColorAt(i, c.set(pick(shirts)).lerp(grey, 0.5).multiplyScalar(rand(0.22, 0.42)));
      this.crowdH.setColorAt(i, c.set(pick(skins)).lerp(grey, 0.3).multiplyScalar(0.42));
    });
    for (const im of [this.crowdB, this.crowdH]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scene.add(im); }
    // tribunalar oldida havo pardasi (projektor nuri tumani) — tomoshabinlar televizordagidek xiraroq ko'rinadi
    const hazeTex = canvasTex(4, 256, (g2, w, h) => {
      const gr = g2.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(40,52,86,0.75)'); gr.addColorStop(0.6, 'rgba(34,44,74,0.55)'); gr.addColorStop(1, 'rgba(28,36,60,0.35)');
      g2.fillStyle = gr; g2.fillRect(0, 0, w, h);
    });
    const hazeM = new THREE.MeshBasicMaterial({ map: hazeTex, transparent: true, depthWrite: false, fog: false });
    const haze = (wd, ht, x, z, ry) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(wd, ht), hazeM); p.position.set(x, ht / 2, z); p.rotation.y = ry; p.renderOrder = 1; this.scene.add(p); };
    haze(130, 22, 0, -7.0, 0);
    haze(130, 20, 0, 60.4, Math.PI);
    haze(76, 18, -39.4, 26, Math.PI / 2);
    haze(76, 18, 39.4, 26, -Math.PI / 2);
  }
  updateCrowd(dt) {
    this.excite = Math.max(0, this.excite - dt * 0.2);
    const A = this.crowdB.instanceMatrix.array, B = this.crowdH.instanceMatrix.array, T = this.time, E = this.excite;
    // past sifatda tomoshabinlarni har ikkinchi kadrda yangilaymiz
    if (this.level === 'low' && E < 0.01 && (this.frameNo & 1)) return;
    for (let i = 0, n = this.crowdB.count; i < n; i++) {
      const s = this.seats[i];
      const y = s.y + E * Math.abs(Math.sin(T * (6 + s.ph * 4) + s.ph * 9)) * 0.42 + 0.025 * Math.sin(T * 1.6 + s.ph * 25);
      A[i * 16 + 13] = y; B[i * 16 + 13] = y;
    }
    this.crowdB.instanceMatrix.needsUpdate = true; this.crowdH.instanceMatrix.needsUpdate = true;
  }

  /* ---------- reklama taxtalari ---------- */
  buildBoards() {
    const tex = this.boardTex = boardTexture();
    tex.wrapS = THREE.RepeatWrapping;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => tex.userData.redraw());
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const backM = new THREE.MeshStandardMaterial({ color: 0x0a0d14, roughness: 0.6 });
    const board = (len, x, z, ry) => {
      const g = new THREE.Group();
      const geo = new THREE.PlaneGeometry(len, 0.9);
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 8);
      const f = new THREE.Mesh(geo, mat); f.position.set(0, 0.45, 0.08); g.add(f);
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.15), backM); b.position.set(0, 0.45, 0); b.castShadow = true; g.add(b);
      g.position.set(x, 0, z); g.rotation.y = ry; this.scene.add(g);
    };
    board(72, 0, -5.2, 0);
    board(64, -37, 26, Math.PI / 2);
    board(64, 37, 26, -Math.PI / 2);
    board(72, 0, 58, Math.PI);
  }

  /* ---------- projektor minoralari ---------- */
  buildFloodlights() {
    const glow = glowTexture();
    const mastM = new THREE.MeshStandardMaterial({ color: 0x2a303c, roughness: 0.7, metalness: 0.4 });
    const panelM = new THREE.MeshBasicMaterial({ color: 0xfff7e0, toneMapped: false });
    for (const [x, y, z] of [[-48, 31, -20], [48, 31, -20], [-52, 33, 70], [52, 33, 70]]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, y, 10), mastM);
      mast.position.set(x, y / 2, z); this.scene.add(mast);
      const head = new THREE.Group(); head.position.set(x, y, z); head.lookAt(0, 0, 20);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(7.5, 3.8, 0.5), mastM); head.add(frame);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.2), panelM); panel.position.z = 0.27; head.add(panel);
      this.scene.add(head);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff0c8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      sp.scale.set(30, 30, 1); sp.position.set(x, y, z).lerp(V(0, 0, 20), 0.02); this.scene.add(sp);
    }
    // yulduzlar
    const N = 500, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const th = Math.random() * Math.PI * 2, ph = rand(0.12, 1.2);
      pos.set([Math.cos(th) * Math.cos(ph) * 300, Math.sin(ph) * 300, Math.sin(th) * Math.cos(ph) * 300], i * 3);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7 })));
  }

  /* ---------- to'p ---------- */
  buildBall() {
    const g = new THREE.IcosahedronGeometry(0.11, 5);
    const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position;
    const dirs = [];
    for (let i = 0; i < ico.count; i++) {
      const v = V(ico.getX(i), ico.getY(i), ico.getZ(i)).normalize();
      if (!dirs.some(d => d.distanceTo(v) < 1e-3)) dirs.push(v);
    }
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), n = V();
    for (let i = 0; i < pos.count; i++) {
      n.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      let best = -1; for (const d of dirs) best = Math.max(best, n.dot(d));
      const k = best > 0.935 ? 0.05 : best > 0.925 ? 0.35 : 0.95;
      col.set([k, k, k * 1.02], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.ball = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.7 }));
    this.ball.castShadow = true;
    this.ball.position.copy(SPOT);
    this.scene.add(this.ball);
  }
  stepBall(dt) {
    const p = this.ball.position, v = this.ballV;
    v.y -= 9.81 * dt;
    p.addScaledVector(v, dt);
    if (p.y < 0.11) {
      p.y = 0.11;
      if (v.y < -0.8) v.y = -v.y * 0.5; else v.y = 0;
      const f = Math.exp(-1.6 * dt); v.x *= f; v.z *= f;
    }
    if (this.ballInNet) {
      const nz = netZ(p.y) + 0.12;
      if (p.z < nz) { p.z = nz; v.z = Math.abs(v.z) * 0.15; }
      if (Math.abs(p.x) > HALF - 0.15) { p.x = Math.sign(p.x) * (HALF - 0.15); v.x *= -0.2; }
      if (p.z > -0.15) { p.z = -0.15; v.z = 0; }
    } else if (p.z < -5.0 && p.y < 1.0) { p.z = -5.0; v.z = Math.abs(v.z) * 0.3; v.x *= 0.5; }
    this.ball.rotation.x += v.z * dt / 0.11;
    this.ball.rotation.z -= v.x * dt / 0.11;
  }

  /* ---------- effektlar: konfetti, fotoapparat chaqnashlari ---------- */
  buildFx() {
    const N = 320;
    this.conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.12), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), N);
    this.conf.count = 0; this.conf.frustumCulled = false;
    const cols = ['#f2b84b', '#ffffff', '#3fb68b', '#7fb2ff', '#ef6b61', '#ffd889'], c = new THREE.Color();
    this.confP = [];
    for (let i = 0; i < N; i++) { this.conf.setColorAt(i, c.set(pick(cols))); this.confP.push({ p: V(), r: new THREE.Euler(), rv: V(), ph: 0, vy: 0 }); }
    this.scene.add(this.conf);

    const F = 60;
    this.flashPos = new Float32Array(F * 3).fill(-999); this.flashLife = new Float32Array(F);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(this.flashPos, 3));
    this.flash = new THREE.Points(fg, new THREE.PointsMaterial({ map: glowTexture(), size: 1.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff, fog: false }));
    this.flash.frustumCulled = false;
    this.scene.add(this.flash);
    this.flashRate = 2;
  }
  confetti() {
    this.conf.count = this.confP.length;
    for (const q of this.confP) {
      q.p.set(rand(-9, 9), rand(5, 10), rand(-4, 9));
      q.r.set(rand(0, 6), rand(0, 6), rand(0, 6)); q.rv.set(rand(-6, 6), rand(-6, 6), rand(-6, 6));
      q.ph = rand(0, 6); q.vy = rand(0.9, 1.6);
    }
  }
  updateFx(dt) {
    if (this.conf.count) {
      const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), one = V(1, 1, 1);
      this.confP.forEach((q, i) => {
        if (q.p.y > 0.02) {
          q.p.y -= q.vy * dt; q.p.x += Math.sin(this.time * 2 + q.ph) * 0.7 * dt; q.p.z += Math.cos(this.time * 1.7 + q.ph) * 0.4 * dt;
          q.r.x += q.rv.x * dt; q.r.y += q.rv.y * dt; q.r.z += q.rv.z * dt;
        } else { q.p.y = 0.015; q.r.set(-Math.PI / 2, 0, q.r.z); }
        m.compose(q.p, qq.setFromEuler(q.r), one); this.conf.setMatrixAt(i, m);
      });
      this.conf.instanceMatrix.needsUpdate = true;
    }
    // chaqnashlar
    const P = this.flashPos, L = this.flashLife, rate = 2 + this.flashRate * this.excite;
    for (let i = 0; i < L.length; i++) {
      if (L[i] > 0) { L[i] -= dt; if (L[i] <= 0) P[i * 3 + 1] = -999; }
      else if (Math.random() < rate * dt / L.length * 6) {
        const s = this.seats[(Math.random() * this.seats.length) | 0];
        P.set([s.x, s.y + 0.9, s.z], i * 3); L[i] = 0.07;
      }
    }
    this.flash.geometry.attributes.position.needsUpdate = true;
  }

  /* ---------- o'yinchilarni yuklash ---------- */
  async loadPlayers(onProgress) {
    const loader = new GLTFLoader();
    // ichki teksturalar oddiy <img> orqali o'qilsin (qat'iy xavfsizlik siyosatli sahifalarda ham ishlaydi)
    loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'img_textures' }; });
    const keys = Object.keys(ASSETS), prog = {};
    const report = () => onProgress(keys.reduce((a, k) => a + (prog[k] || 0) * (k === 'avatar' ? 6 : 1), 0) / (keys.length + 5));
    const load = async key => {
      for (const url of ASSETS[key]) {
        try {
          const g = await loader.loadAsync(url, e => { if (e.total) { prog[key] = e.loaded / e.total; report(); } });
          prog[key] = 1; report(); return g;
        } catch (e) { console.warn('Yuklanmadi:', url, e); }
      }
      prog[key] = 1; report(); return null;
    };
    const res = await Promise.all(keys.map(load)), G = {};
    keys.forEach((k, i) => { G[k] = res[i]; });
    const clips = {};
    for (const k of keys) if (k !== 'avatar' && G[k] && G[k].animations[0]) clips[k] = prepClip(G[k].animations[0]);
    this.kicker = new Player(G.avatar, clips, LOOK.kicker, 0xc8102e);
    this.keeper = new Player(G.avatar, clips, LOOK.keeper, 0x9fdc2a);
    this.kicker.body.rotation.y = Math.PI;   // avatar +Z ga qaraydi; zarba beruvchi darvozaga (−Z) qarashi kerak
    this.scene.add(this.kicker.root, this.keeper.root);
    this.keeper.setKit('Darvozabon', 1);
    this.kicker.setKit(this.kit ? this.kit.name : '', this.kit ? this.kit.num : 10);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.keeper.setKit('Darvozabon', 1); this.setKit(this.kit); });
    this.ready = true;
    this.reset(true);
    return !!G.avatar;
  }

  setKit(kit) {
    this.kit = kit;
    if (this.kicker && kit) this.kicker.setKit(kit.name, kit.num);
  }

  /* ---------- kamera ---------- */
  shot(p, l, rate = 2, lrate = rate) {
    const c = this.cv; c.tp.copy(p); c.tl.copy(l);
    if (rate <= 0) { c.pos.copy(p); c.look.copy(l); } else { c.rate = rate; c.lrate = lrate; }
  }
  updateCam(dt) {
    const c = this.cv;
    c.pos.lerp(c.tp, 1 - Math.exp(-c.rate * dt));
    c.look.lerp(c.tl, 1 - Math.exp(-c.lrate * dt));
    this.cam.position.copy(c.pos);
    if (c.shake > 0.001) {
      this.cam.position.x += (Math.random() - 0.5) * c.shake; this.cam.position.y += (Math.random() - 0.5) * c.shake;
      c.shake *= Math.exp(-dt * 8);
    }
    this.cam.lookAt(c.look);
  }

  /* ---------- boshlang'ich holat ---------- */
  reset(instant = false) {
    // to'xtatilgan zarba kutayotgan joy osilib qolmasin
    if (this.seq && !this.seq.f.done) { this.seq.f.done = 1; this.seq.done(); }
    this.seq = null;
    if (!this.ready) return;
    const k = this.kicker, g = this.keeper;
    k.snapAnim('idle'); k.snapPose({}); k.face('none');
    k.root.position.copy(RUN_FROM); k.root.rotation.set(0, yawTo(RUN_FROM, KICK_AT), 0); k.pivot.rotation.set(0, 0, 0);
    g.snapAnim('idle'); g.snapPose(POSE.ready); g.face('none');
    g.root.position.copy(KEEPER_AT); g.root.rotation.set(0, 0, 0); g.pivot.rotation.set(0, 0, 0);
    this.ball.position.copy(SPOT); this.ball.rotation.set(rand(0, 6), rand(0, 6), 0);
    this.ballMode = 'rest'; this.ballV.set(0, 0, 0); this.ballInNet = false;
    this.resetNet();
    this.conf.count = 0; this.excite = 0;
    this.shot(IDLE_POS, IDLE_LOOK, instant ? 0 : 1.6);
  }
  idle() {
    const T = this.time;
    const g = this.keeper;
    g.root.position.x = 0.14 * Math.sin(T * 1.6);
    g.root.position.y = KEEP_Y + 0.015 * Math.sin(T * 3.1);
    this.cv.tp.set(IDLE_POS.x + Math.sin(T * 0.21) * 0.35, IDLE_POS.y + Math.sin(T * 0.33) * 0.08, IDLE_POS.z);
    this.cv.tl.copy(IDLE_LOOK);
  }

  /* ---------- zarba rejasi ---------- */
  plan(outcome) {
    const s = Math.random() < 0.5 ? -1 : 1;
    const P = { outcome, s, arc: rand(0.22, 0.42), curve: rand(-0.25, 0.25), flight: 0.5, catch: false };
    if (outcome === 'goal') {
      P.target = V(s * rand(2.3, 3.15), rand(0.35, 1.95), 0);
      P.kt = V(-s * rand(1.6, 2.6), rand(0.4, 1.3), 0); P.ks = TC - 0.04; P.dive = 0.45;
    } else if (outcome === 'save') {
      P.target = V(s * rand(0.9, 2.5), rand(0.35, 1.6), 0);
      P.kt = P.target.clone(); P.ks = TC + 0.03; P.flight = 0.52; P.dive = TC + P.flight - P.ks;
      P.catch = Math.abs(P.target.x) < 1.8 && P.target.y < 1.5 && Math.random() < 0.6;
    } else if (outcome === 'post') {
      P.target = V(s * (HALF - 0.17), rand(0.6, 1.9), 0.02);
      P.kt = V(s * rand(1.4, 2.0), rand(0.5, 1.2), 0); P.ks = TC + 0.08; P.dive = 0.45;
    } else {
      const over = Math.random() < 0.55;
      P.target = over ? V(s * rand(1.0, 3.0), rand(2.8, 3.1), 0) : V(s * rand(4.2, 4.8), rand(0.4, 1.6), 0);
      P.kt = V(s * rand(1.2, 2.0), rand(0.5, 1.1), 0); P.ks = TC + 0.1; P.dive = 0.45; P.flight = 0.55;
    }
    if (P.target.y > 1.6) P.arc = 0.15;
    return P;
  }

  /* Zarbani o'ynatish: Promise animatsiya tugaganda bajariladi */
  playShot(outcome) {
    if (!this.ok || !this.ready) {
      return new Promise(res => { setTimeout(() => this.onBanner(outcome), 300); setTimeout(res, 1400); });
    }
    return new Promise(res => {
      const P = this.plan(outcome);
      this.seq = { t: 0, P, f: {}, done: res, TA: TC + P.flight, end: TC + P.flight + ({ goal: 3.9, save: 4.7 }[outcome] ?? 3.6) };
      this.sfx?.whistle();
    });
  }

  runSeq(dt) {
    const q = this.seq, P = q.P, f = q.f, k = this.kicker, g = this.keeper;
    q.t += dt;
    const t = q.t, TA = q.TA, s = P.s;

    /* --- zarba beruvchi: yugurish --- */
    if (t >= T0 && !f.run) { f.run = 1; k.play('run', 0.22, 1.0); k.setPose({}, 9); this.shot(V(2.5, 1.85, 17.6), V(-0.3, 1.0, 2), 1.1); }
    if (t >= T0 && t <= TC) {
      const u = clamp((t - T0) / (RUN - 0.04), 0, 1);
      k.root.position.lerpVectors(RUN_FROM, KICK_AT, smooth(0, 1, u));
      k.root.rotation.y = lerpAngle(yawTo(RUN_FROM, KICK_AT), 0, smooth(TC - 0.5, TC - 0.12, t));
      g.root.position.y = KEEP_Y + 0.025 * Math.sin(t * 14);   // darvozabon oyoq uchida tebranadi
    }
    /* --- zarba --- */
    if (t >= TC - 0.36 && !f.kick) { f.kick = 1; k.play('idle', 0.2); }
    if (f.kick && t < TC + 0.55) {
      k.setPose(keyPose(KICK, t - TC), 40);
      k.root.position.z = KICK_AT.z - 0.35 * smooth(TC, TC + 0.5, t);
      k.root.position.y = -0.03;
    }
    if (t >= TC + 0.55 && !f.rel) { f.rel = 1; k.setPose({}, 5); k.root.position.y = 0; }
    if (t >= TC && !f.hit) {
      f.hit = 1; this.ballMode = 'flight';
      this.sfx?.kick(); this.cv.shake = 0.06; this.excite = 0.25;
      this.shot(V(2.0, 1.5, 13.9), SPOT, 2.2, 6);
    }

    /* --- darvozabon --- */
    if (t < P.ks) {
      if (t < T0) g.root.position.x = lerp(g.root.position.x, 0, 1 - Math.exp(-4 * dt));
      q.kx0 = g.root.position.x;
    } else if (f.kup) {
      // darvozabon o'rnidan turadi: bel atrofida qad rostlaydi, oyoqlarini ostiga yig'adi
      const tt = t - q.kupT, a = easeInOut(clamp((tt - 0.25) / 0.5, 0, 1));
      g.pivot.rotation.z = lerp(q.kupFrom.th, 0, a);
      g.root.position.y = tt < 0.75 ? lerp(q.kupFrom.y0, -0.45, a) : lerp(-0.45, 0, smooth(0.75, 1.2, tt));
      if (tt > 0.3 && !f.kup2) { f.kup2 = 1; g.setPose(POSE.halfKneel, 7); }
      if (tt > 0.8 && !f.kup3) { f.kup3 = 1; g.setPose({}, 4); }
    } else {
      if (!f.dive) { f.dive = 1; g.setPose(POSE.dive, 14); }
      const u = clamp((t - P.ks) / P.dive, 0, 1), e = easeOut(u);
      const kt = P.kt, ds = Math.sign(kt.x) || 1, H = 2.1;
      const phi = Math.acos(clamp((kt.y - 0.15) / H, 0.12, 0.98));
      let fx = kt.x - ds * H * Math.sin(phi);
      if (ds * (fx - q.kx0) < -0.2) fx = q.kx0 - ds * 0.2;
      let ang = phi * e, x = lerp(q.kx0, fx, e), y = (kt.y > 0.8 ? 0.45 : 0.22) * Math.sin(Math.PI * u) + lerp(KEEP_Y, 0, e);
      const fu = clamp((t - P.ks - P.dive) / 0.38, 0, 1);
      if (fu > 0) { const ef = fu * fu; ang = lerp(phi, Math.PI / 2 - 0.08, ef); y = lerp(0, 0.17, ef); x = fx + ds * 0.25 * ef; }
      g.root.position.set(x, y, KEEPER_AT.z + 0.15 * e);
      g.root.rotation.z = -ds * ang;
    }

    /* --- darvozabon emotsiyasi: tursa — natijaga qarab quvonadi yoki afsuslanadi --- */
    const UP = TA + (P.outcome === 'goal' ? 1.1 : P.outcome === 'save' ? 0.75 : 0.95);
    if (t >= UP && !f.kup) {
      f.kup = 1; q.kupT = t;
      // aylanish markazini oyoqdan belga ko'chiramiz (ko'rinish o'zgarmaydi)
      const th = g.root.rotation.z, rp = g.root.position;
      const hx = rp.x - 0.95 * Math.sin(th), hy = rp.y + 0.95 * Math.cos(th);
      g.root.rotation.z = 0; g.pivot.rotation.z = th;
      rp.set(hx, hy - 0.95, rp.z);
      q.kupFrom = { th, y0: hy - 0.95 };
      g.play('idle', 0.5); g.setPose(POSE.gather, 9);
    }
    if (t >= UP + 1.2 && !f.kreact) {
      f.kreact = 1;
      if (P.outcome === 'goal') { g.play(Math.random() < 0.5 ? 'upset' : 'facepalm', 0.35, 1.1, 0.12); g.face('sad'); }
      else if (P.outcome === 'save') { const c = Math.random() < 0.5 ? 'hooray' : 'flex'; g.play(c, 0.3, 1.15, c === 'hooray' ? 0.2 : 0.3); g.face('shout'); this.excite = Math.max(this.excite, 0.5); }
      else { g.play('flex', 0.3, 1.15, 0.3); g.face('shout'); }   // to'p tashqariga ketdi — yengil tortib quvonadi
    }

    /* --- to'p parvozi --- */
    if (this.ballMode === 'flight') {
      const u = clamp((t - TC) / P.flight, 0, 1), b = this.ball.position;
      b.lerpVectors(SPOT, P.target, u);
      b.y += P.arc * 4 * u * (1 - u);
      b.x += P.curve * Math.sin(Math.PI * u);
      this.ball.rotation.x -= dt * 32; this.ball.rotation.y += dt * P.curve * 25;
      this.cv.tl.copy(b);
    }

    /* --- natija --- */
    if (t >= TA && !f.arrive) {
      f.arrive = 1;
      this.onBanner(P.outcome);
      const vEnd = P.target.clone().sub(SPOT).divideScalar(P.flight);
      if (P.outcome === 'goal') {
        this.ballMode = 'intoNet';
        q.nIn = this.ball.position.clone();
        const ny = clamp(P.target.y * 0.92 + 0.05, 0.2, 2.15);
        q.nOut = V(clamp(P.target.x * 1.05, -HALF + 0.2, HALF - 0.2), ny, netZ(ny) + 0.12);
        this.sfx?.net(); this.sfx?.cheer();
        this.excite = 1; this.flashRate = 60;
      } else if (P.outcome === 'save') {
        this.sfx?.save(); this.sfx?.groan(); this.excite = 0.2;
        if (P.catch) this.ballMode = 'held';
        else { this.ballMode = 'phys'; this.ballV.set(s * rand(2, 3.5), rand(2.2, 3.4), rand(4, 6.5)); }
      } else if (P.outcome === 'post') {
        this.sfx?.post(); this.sfx?.groan(); this.cv.shake = 0.03; this.excite = 0.15;
        this.ballMode = 'phys'; this.ballV.set(-s * rand(1.5, 3), rand(0.8, 2), rand(4.5, 6.5));
      } else {
        this.sfx?.groan(); this.excite = 0.1;
        this.ballMode = 'phys'; this.ballV.copy(vEnd).multiplyScalar(0.9);
      }
    }
    if (this.ballMode === 'intoNet') {
      const u = clamp((t - TA) / 0.13, 0, 1);
      this.ball.position.lerpVectors(q.nIn, q.nOut, u);
      this.ball.rotation.x -= dt * 20;
      if (u >= 1) { this.hitNet(q.nOut.x, q.nOut.y); this.ballMode = 'netHold'; q.holdT = t; }
    }
    if (this.ballMode === 'netHold') {
      this.ball.position.set(q.nOut.x, q.nOut.y + this.netAmp * 0.3, q.nOut.z - this.netAmp * 0.95);
      if (t - q.holdT > 0.22) { this.ballMode = 'phys'; this.ballInNet = true; this.ballV.set(0, 0, 0.4); }
    }
    if (f.arrive && this.ballMode === 'phys' && t < TA + 0.9) this.cv.tl.lerp(this.ball.position, 0.15);

    /* --- rejissyor: kamera rakurslari va o'yinchi reaksiyasi --- */
    if (P.outcome === 'goal') {
      if (t >= TA + 0.12 && !f.c1) { f.c1 = 1; this.confetti(); }
      if (t >= TA + 0.28 && !f.c2) {
        f.c2 = 1;
        const cp = V(-s * 1.9 + P.target.x * 0.25, 1.55, -4.8);
        this.shot(cp, V(P.target.x * 0.4, 1.0, 5), 0);
        this.shot(cp.clone().add(V(0, 0.1, 0.9)), V(P.target.x * 0.3, 1.1, 6), 0.45);
      }
      if (t >= TA + 0.35 && !f.cel) {
        f.cel = 1; k.root.position.y = 0;
        q.style = this.pickCeleb();
        k.play('run', 0.25, 1.0); k.setPose(q.style === 'airplane' ? POSE.airplane : {}, 6); k.face('shout');
        q.side = Math.random() < 0.5 ? 1 : -1;
        q.dir = V(0.82 * q.side, 0, 0.57).normalize(); q.celT = t; q.spin = 0;
      }
      if (f.cel) {
        this.celebrate(q, t - q.celT, dt);
        if (t >= TA + 1.45) {
          const kp = k.root.position, side = V(-q.dir.z, 0, q.dir.x);
          const far = q.style === 'flip' || q.style === 'siuu' || q.style === 'slide' ? 6.2 : 5;
          const cp = V(kp.x, 0, kp.z).addScaledVector(q.dir, far).addScaledVector(side, 1.4).setY(1.45);
          const look = V(kp.x, 1.0, kp.z);
          if (!f.c3) { f.c3 = 1; this.shot(cp, look, 0); this.onCloseUp(); }
          this.shot(cp, look, 3, 5);
        }
      }
    } else {
      const SAVE = P.outcome === 'save';
      // qaytarishda avval darvozabon ko'rsatiladi, keyin zarba beruvchining afsuslanishi
      if (t >= (SAVE ? TA + 3.1 : TA + 0.3) && !f.sad) {
        f.sad = 1; k.setPose({}, 5); k.face('sad');
        k.play(Math.random() < 0.5 ? 'facepalm' : 'upset', 0.35, 1.1, 0.12);
      }
      if (t >= (SAVE ? TA + 1.0 : TA + 2.3) && !f.c4) {
        f.c4 = 1;
        const gp = g.root.position;
        this.shot(V(gp.x + 1.3, 1.45, gp.z + 4.4), V(gp.x, 1.05, gp.z), 0);
        this.shot(V(gp.x + 1.1, 1.45, gp.z + 3.8), V(gp.x, 1.1, gp.z), 0.5);
      }
      if (P.outcome !== 'miss' && t >= TA + 0.12 && !f.c2) {
        f.c2 = 1;
        const look = P.outcome === 'post' ? V(s * HALF, 1.0, 0) : V(s * 1.3, 0.7, 0.2);
        const cp = V(s * 6.8, 1.35, 5.6);
        this.shot(cp, look, 0);
        this.shot(cp.clone().add(V(-s * 0.6, 0, -0.6)), look, 0.5);
      }
      if (t >= TA + (SAVE ? 3.4 : P.outcome === 'miss' ? 0.9 : 1.3) && !f.c3) {
        f.c3 = 1;
        const kp = k.root.position;
        this.shot(V(kp.x + 1.9, 1.45, kp.z - 5.4), V(kp.x, 1.0, kp.z), 0);
        this.shot(V(kp.x + 1.6, 1.45, kp.z - 4.8), V(kp.x, 1.05, kp.z), 0.6);
      }
    }

    if (t >= q.end && !f.done) { f.done = 1; q.done(); }
  }

  /* ---------- golni nishonlash ---------- */
  pickCeleb() {
    const all = Object.keys(CELEB).filter(c => c !== this.lastCeleb && (!CELEB_CLIP[c] || this.kicker.actions?.[CELEB_CLIP[c]]));
    const c = pick(all.length ? all : Object.keys(CELEB));
    this.lastCeleb = c;
    return c;
  }
  celebrate(q, ct, dt) {
    const k = this.kicker, st = q.style, f = q.f;
    const runFor = { slide: 1.35, siuu: 1.5, flip: 1.5, airplane: 2.9 }[st] ?? 1.9;
    // yugurish (sirpanishda — tizzada sirpanib sekinlashish)
    let sp;
    if (st === 'slide') sp = ct < runFor ? 4.8 * smooth(0, 0.35, ct) : 4.8 * Math.max(0, 1 - (ct - runFor) / 1.1);
    else sp = ct < runFor ? 4.2 * smooth(0, 0.4, ct) : 4.2 * (1 - smooth(runFor, runFor + 0.45, ct));
    if (st === 'airplane' && ct < runFor) q.dir.applyAxisAngle(V(0, 1, 0), -q.side * 0.6 * dt);   // aylana bo'ylab "uchish"
    k.root.position.addScaledVector(q.dir, sp * dt);
    k.root.rotation.y = lerpAngle(k.root.rotation.y, Math.atan2(-q.dir.x, -q.dir.z) + q.spin, 1 - Math.exp(-6 * dt));

    if (CELEB_CLIP[st]) {
      if (ct > runFor + 0.3 && !f.cel2) { f.cel2 = 1; k.play(CELEB_CLIP[st], 0.35, 1, st === 'dance' || st === 'jump' ? 0 : 0.08); }
    } else if (st === 'airplane') {
      if (ct > runFor + 0.4 && !f.cel2) { f.cel2 = 1; k.play('idle', 0.4); k.setPose(POSE.armsUp, 4); }
    } else if (st === 'slide') {
      if (ct > runFor && !f.cel2) { f.cel2 = 1; k.play('idle', 0.2); k.setPose(POSE.kneel, 10); }
      if (f.cel2) k.root.position.y = lerp(k.root.position.y, -0.45, 1 - Math.exp(-12 * dt));
    } else if (st === 'siuu') {
      const J = runFor + 0.6;
      if (ct > runFor && !f.cel2) { f.cel2 = 1; k.play('idle', 0.3); k.setPose({}, 6); }
      if (ct > J - 0.15 && !f.cel3) { f.cel3 = 1; k.setPose(POSE.airUp, 12); }
      if (ct > J && ct < J + 0.6) { const u = (ct - J) / 0.6; k.root.position.y = 0.6 * Math.sin(Math.PI * u); q.spin = Math.PI * easeInOut(u); }
      if (ct >= J + 0.6 && !f.cel4) { f.cel4 = 1; k.root.position.y = -0.06; q.spin = Math.PI; k.setPose(POSE.siuu, 14); this.cv.shake = 0.04; }
    } else if (st === 'flip') {
      const C = runFor + 0.45, F0 = C + 0.25, D = 0.75;
      if (ct > runFor && !f.cel2) { f.cel2 = 1; k.play('idle', 0.3); }
      if (ct > C && !f.cel3) { f.cel3 = 1; k.setPose(POSE.crouch, 12); }
      if (ct > C && ct < F0) k.root.position.y = lerp(0, -0.3, (ct - C) / 0.25);
      if (ct >= F0 && ct < F0 + D) {
        if (!f.cel4) { f.cel4 = 1; k.setPose(POSE.tuck, 16); }
        const u = (ct - F0) / D;
        k.pivot.rotation.x = Math.PI * 2 * easeInOut(u);
        k.root.position.y = 1.0 * Math.sin(Math.PI * u) - 0.3 * (1 - u);
      }
      if (ct >= F0 + D && !f.cel5) { f.cel5 = 1; k.pivot.rotation.x = 0; k.root.position.y = 0; k.setPose(POSE.armsUp, 8); this.cv.shake = 0.04; }
    }
  }

  /* ---------- asosiy sikl ---------- */
  frame() {
    const raw = this.clock.getDelta(), dt = Math.min(raw, 0.05);
    this.frameNo = (this.frameNo || 0) + 1;
    this.monitor(raw);
    this.time += dt;
    if (this.ready) {
      if (this.seq) this.runSeq(dt); else this.idle();
      this.kicker.update(dt); this.keeper.update(dt);
      if (this.ballMode === 'phys') this.stepBall(dt);
      if (this.ballMode === 'held') {
        this.keeper.handsPos(this.ball.position);
        this.ball.position.z += 0.12;
        this.ball.position.y = Math.max(0.11, this.ball.position.y);
      }
      this.updateNet(dt);
    }
    this.updateCrowd(dt);
    this.updateFx(dt);
    this.boardTex.offset.x = (this.boardTex.offset.x + dt * 0.045) % 1;
    this.updateCam(dt);
    this.r.render(this.scene, this.cam);
  }
}

/* =====================================================================
   7. Interfeys va o'yin jarayoni
   ===================================================================== */
const $ = id => document.getElementById(id);
const sfx = new Sfx();
const stadium = new Stadium($('scene'), $('stage'));

let total = 5, gameId = 0;
let phase = 'idle', round = 0, qs = [], results = [], goals = 0, saves = 0, curLevel = 'mid', curSec = [];
let inp = { w: '', n: '', d: '', s: '' }, field = 'n', hintTimer = 0, nextTimer = 0, wrongWhy = '';
const HINTS = {
  mixed: "Butun qism va kasr qismini yozing. Kasr qismi qisqargan to'g'ri kasr bo'lsin, aks holda xato hisoblanadi.",
  improper: "Surat va maxrajni yozing. Qisqarmagan kasr xato hisoblanadi, aralash songa aylantirmang.",
  proper: "Surat va maxrajni yozing. Qisqarmagan kasr xato hisoblanadi.",
  int: 'Javob butun son. Raqamlarni kiriting.',
  dec: "O'nli kasrni vergul bilan yozing, masalan 0,25.",
  per: "Davriy kasrni vergul va qavs bilan yozing: davr qavs ichida, masalan 0,(3) yoki 1,2(45). Davr eng qisqa ko'rinishda bo'lsin."
};
const QNAMES = {
  mixed: "Javobni aralash son ko'rinishida yozing",
  improper: "Javobni noto'g'ri kasr ko'rinishida yozing",
  proper: "Javobni qisqargan kasr ko'rinishida yozing",
  int: "Javobni butun son ko'rinishida yozing",
  dec: "Javobni o'nli kasr ko'rinishida yozing",
  per: "Javobni davriy kasr ko'rinishida yozing"
};
const curFmt = () => (qs[round] ? qs[round].fmt : 'proper');
const hintText = () => HINTS[curFmt()];
const fieldsOf = fmt => fmt === 'mixed' ? ['w', 'n', 'd'] : (fmt === 'int' || fmt === 'dec' || fmt === 'per') ? ['s'] : ['n', 'd'];
/* Amallarni tanlash: 'mix+', 'dec÷' ...; hammasi tanlansa — Umumiy */
let opSel = ALL_SEL.slice();
try { const sv = JSON.parse(localStorage.getItem('kp3d-ops') || 'null'); if (Array.isArray(sv)) { const f = sv.filter(x => ALL_SEL.includes(x)); if (f.length) opSel = f; } } catch (e) { /* */ }
const isGeneral = () => opSel.length === ALL_SEL.length;
function renderOpSel() {
  const gen = isGeneral();
  document.querySelectorAll('#opsel [data-x]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.x === 'all' ? gen : !gen && opSel.includes(b.dataset.x))));
  document.querySelectorAll('#opsel [data-g]').forEach(b => b.setAttribute('aria-pressed', String(!gen && OPS.every(o => opSel.includes(b.dataset.g + o)))));
}
$('opsel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const gen = isGeneral();
  if (b.dataset.x === 'all') opSel = ALL_SEL.slice();
  else if (b.dataset.g) {
    const grp = OPS.map(o => b.dataset.g + o);
    if (gen) opSel = grp;
    else if (grp.every(x => opSel.includes(x))) opSel = opSel.filter(x => !grp.includes(x));
    else opSel = [...new Set([...opSel, ...grp])];
  } else {
    const x = b.dataset.x;
    opSel = gen ? [x] : opSel.includes(x) ? opSel.filter(y => y !== x) : [...opSel, x];
  }
  if (!opSel.length) opSel = ALL_SEL.slice();
  opSel.sort((a, c) => ALL_SEL.indexOf(a) - ALL_SEL.indexOf(c));
  try { localStorage.setItem('kp3d-ops', JSON.stringify(opSel)); } catch (err) { /* */ }
  sfx.click && sfx.click();
  renderOpSel();
});
renderOpSel();
const selSummary = () => isGeneral() ? 'Umumiy' : Object.keys(TYPES).filter(t => opSel.some(x => x.startsWith(t))).map(t => TYPES[t] + ': ' + opSel.filter(x => x.startsWith(t)).map(x => x.slice(3)).join(' ')).join('; ');
const chosenCount = () => { const r = document.querySelector('input[name="count"]:checked'); return r ? +r.value : 5; };
const chosenLevel = () => { const r = document.querySelector('input[name="level"]:checked'); return r ? r.value : 'mid'; };

/* Banner (GOL! / QAYTARDI! ...) */
const BANNER = { goal: ['goal', 'GOL!'], save: ['save', 'QAYTARDI!'], post: ['post', 'SHTANGA!'], miss: ['save', "O'TIB KETDI!"] };
function showBanner(outcome) {
  const [cls, text] = BANNER[outcome], b = $('banner'), t = $('bannerText');
  b.className = 'banner ' + cls; t.textContent = text; b.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { b.hidden = true; }, 2200);   // yuzni yopmasligi uchun
}
let bannerTimer = 0;
stadium.onBanner = showBanner;
stadium.onCloseUp = () => { clearTimeout(bannerTimer); $('banner').hidden = true; };   // nishonlashda yozuv yo'q — faqat emotsiya
stadium.sfx = sfx;

/* ---------- futbolchi: ism (15 belgigacha) va raqam (1–99) ---------- */
let player = { name: '', num: 10 };
try { const sv = JSON.parse(localStorage.getItem('kp3d-player') || 'null'); if (sv) player = { name: String(sv.name || '').slice(0, 15), num: +sv.num || 10 }; } catch (e) { /* */ }
const cleanName = v => v.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').replace(/^\s/, '').slice(0, 15);
function readKit() {
  const ni = $('pName'), nu = $('pNum');
  const nm = cleanName(ni.value);
  if (nm !== ni.value) ni.value = nm;
  const digits = nu.value.replace(/\D/g, '').slice(0, 2);
  if (digits !== nu.value) nu.value = digits;
  let num = parseInt(digits, 10);
  if (!(num >= 1)) num = 0;
  player = { name: nm.trim(), num };
  $('nameCount').textContent = nm.length + '/15';
  stadium.setKit({ name: player.name, num: player.num });
  try { localStorage.setItem('kp3d-player', JSON.stringify(player)); } catch (e) { /* */ }
  renderDots();
}
$('pName').value = player.name; $('pNum').value = player.num ? String(player.num) : '';
$('pName').addEventListener('input', readKit);
$('pNum').addEventListener('input', readKit);
$('pNum').addEventListener('blur', () => { if (!player.num) { $('pNum').value = '10'; readKit(); } });
const whoText = () => (player.name ? player.name.toUpperCase() + ' · ' : '') + (player.num ? '№' + player.num : '');

/* ---------- chizish ---------- */
function renderDots() {
  let h = '';
  const n = phase === 'idle' ? chosenCount() : total;
  for (let i = 0; i < n; i++) {
    const c = results[i] === 'g' ? 'g' : results[i] === 's' ? 's' : (i === round && phase !== 'idle' && phase !== 'done' ? 'cur' : '');
    h += `<i class="${c}"></i>`;
  }
  $('dots').innerHTML = h;
  $('sbWho').textContent = whoText();
  $('sbLabel').textContent = 'Zarba ' + Math.min(round + 1, n) + '/' + n;
}
function renderBoxes() {
  const asking = phase === 'asking', fmt = curFmt(), list = fieldsOf(fmt), single = list.length === 1;
  $('boxW').hidden = fmt !== 'mixed';
  $('boxS').hidden = !single;
  $('ansFrac').hidden = single;
  $('swapKey').hidden = single;
  const per = fmt === 'per';
  $('lpKey').hidden = !per; $('rpKey').hidden = !per;
  $('clearKey').style.gridColumn = single && !per ? '1 / -1' : '';
  $('commaKey').disabled = !(asking && (fmt === 'dec' || per));
  const ids = { w: 'boxW', n: 'boxN', d: 'boxD', s: 'boxS' };
  list.forEach(f => {
    const el = $(ids[f]), v = inp[f], cur = asking && field === f;
    const res = (phase === 'feedback' || phase === 'shooting') ? (results[round] === 'g' ? ' ok' : results[round] === 's' ? ' bad' : '') : '';
    el.className = 'box' + (f === 'w' ? ' whole' : '') + (f === 's' ? ' single' : '') + (cur ? ' on' : '') + res;
    el.innerHTML = '<span>' + (v || (cur ? '' : ' ')) + '</span>' + (cur ? '<i class="caret"></i>' : '');
  });
  const nxt = list[(list.indexOf(field) + 1) % list.length];
  $('swapKey').textContent = { w: "Butun qismga o'tish", n: "Suratga o'tish", d: "Maxrajga o'tish" }[nxt] || '';
}
function renderAll() {
  $('intro').hidden = phase !== 'idle';
  $('question').hidden = phase === 'idle';
  $('feedback').hidden = phase !== 'feedback' && phase !== 'done';
  const asking = phase === 'asking';
  $('keys').querySelectorAll('.key').forEach(k => { k.disabled = !asking; });
  $('submit').disabled = !asking;
  $('nextBtn').hidden = phase !== 'feedback';
  const inGame = phase === 'asking' || phase === 'shooting' || phase === 'feedback';
  $('restartBtn').hidden = !inGame; $('exitBtn').hidden = !inGame;
  $('goalStat').textContent = goals;
  $('levelStat').textContent = LEVELS[phase === 'idle' ? chosenLevel() : curLevel].label;
  renderDots(); renderBoxes();
}
function flash(msg) {
  const h = $('hint'); h.textContent = msg; h.classList.add('warn');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { h.textContent = hintText(); h.classList.remove('warn'); }, 2600);
}

/* ---------- o'yin jarayoni ---------- */
function showQuestion() {
  const q = qs[round];
  $('qChip').textContent = (TYPES[q.sec] ? TYPES[q.sec] + ': ' + q.ops.join(' ') : 'Kasrlar ustida amallar') + ' · ' + LEVELS[curLevel].ops + ' ta amal';
  $('qName').textContent = QNAMES[q.fmt];
  $('qCount').textContent = (round + 1) + ' / ' + total;
  $('exprMain').innerHTML = q.html;
  inp = { w: '', n: '', d: '', s: '' }; field = fieldsOf(q.fmt)[0];
  clearTimeout(hintTimer);
  const hh = $('hint'); hh.textContent = hintText(); hh.classList.remove('warn');
  $('banner').hidden = true;
  stadium.reset();
  phase = 'asking';
  renderAll();
}
function startGame() {
  sfx.init();
  gameId++;
  closeAsk();
  curLevel = chosenLevel(); total = chosenCount();
  curSec = opSel.slice();
  qs = buildSecQuestions(curSec, curLevel, total); results = []; round = 0; goals = 0; saves = 0;
  $('modal').hidden = true;
  sfx.whistle();
  showQuestion();
}
function toSettings() {
  gameId++;
  closeAsk();
  phase = 'idle'; round = 0; results = []; goals = 0; saves = 0;
  $('modal').hidden = true; $('banner').hidden = true;
  $('hint').textContent = '';
  stadium.reset(); renderAll();
}
function press(k) {
  if (phase !== 'asking') return;
  if (k === 'swap') { const l = fieldsOf(curFmt()); field = l[(l.indexOf(field) + 1) % l.length]; }
  else if (k === 'clear') inp[field] = '';
  else if (k === 'back') inp[field] = inp[field].slice(0, -1);
  else if (k === ',') {
    if ((curFmt() !== 'dec' && curFmt() !== 'per') || field !== 's' || inp.s.indexOf(',') >= 0) { sfx.warn(); return; }
    inp.s = (inp.s || '0') + ',';
  } else if (k === '(') {
    if (curFmt() !== 'per' || inp.s.indexOf('(') >= 0) { sfx.warn(); return; }
    if (inp.s.indexOf(',') < 0) inp.s = (inp.s || '0') + ',';
    inp.s += '(';
  } else if (k === ')') {
    if (curFmt() !== 'per' || inp.s.indexOf('(') < 0 || inp.s.indexOf(')') >= 0 || /\($/.test(inp.s)) { sfx.warn(); return; }
    inp.s += ')';
  } else {
    if (curFmt() === 'per' && inp.s.indexOf(')') >= 0) { sfx.warn(); return; }
    const max = field === 'n' ? 4 : field === 's' ? (curFmt() === 'dec' ? 8 : curFmt() === 'per' ? 11 : 4) : 3;
    if (inp[field].length < max) inp[field] = (inp[field] === '0' ? '' : inp[field]) + k;
  }
  sfx.click();
  renderBoxes();
}
function submit() {
  if (phase !== 'asking') return;
  const q = qs[round], fmt = q.fmt;
  let ok = false;
  wrongWhy = '';
  if (fmt === 'mixed') {
    if (!inp.w) { sfx.warn(); flash('Avval butun qismni kiriting.'); field = 'w'; renderBoxes(); return; }
    if (!inp.n || !inp.d) { sfx.warn(); flash('Kasr qismining surat va maxrajini kiriting.'); field = inp.n ? 'd' : 'n'; renderBoxes(); return; }
    const w = parseInt(inp.w, 10), mn = parseInt(inp.n, 10), md = parseInt(inp.d, 10);
    if (md === 0) wrongWhy = "Maxraj 0 bo'lishi mumkin emas.";
    else if (mn >= md) wrongWhy = "Kasr qismi to'g'ri kasr bo'lishi kerak: surat maxrajdan kichik bo'ladi.";
    else if (gcd(mn, md) !== 1) {
      const mv = F(w * md + mn, md);
      wrongWhy = (mv.n === q.ans.n && mv.d === q.ans.d) ? "Qiymati to'g'ri, lekin kasr qismi qisqarmagan." : 'Kasr qismi qisqarmagan.';
    } else ok = (w * q.ans.d + mn === q.ans.n && md === q.ans.d);
  } else if (fmt === 'int') {
    if (!inp.s) { sfx.warn(); flash('Avval javobni kiriting.'); return; }
    ok = (q.ans.d === 1 && parseInt(inp.s, 10) === q.ans.n);
  } else if (fmt === 'dec') {
    if (!inp.s || /,$/.test(inp.s)) { sfx.warn(); flash("O'nli kasrni to'liq yozing, masalan 0,25. Verguldan keyin raqam bo'lsin."); return; }
    const parts = inp.s.split(','), fl = parts[1] ? parts[1].length : 0;
    const dv = F(parseInt(parts[0] + (parts[1] || ''), 10), Math.pow(10, fl));
    ok = (dv.n === q.ans.n && dv.d === q.ans.d);
  } else if (fmt === 'per') {
    if (!inp.s || !/^\d+,\d*\(\d+\)$/.test(inp.s)) { sfx.warn(); flash("Davriy kasrni to'liq yozing: vergul, davr qavs ichida, masalan 0,(3) yoki 1,2(45)."); return; }
    const pv = parseNum(inp.s);
    if (pv && pv.n === q.ans.n && pv.d === q.ans.d) {
      if (inp.s === perText(q.ans)) ok = true;
      else wrongWhy = "Qiymati to'g'ri, lekin davriy kasr eng qisqa ko'rinishda yozilmagan.";
    }
  } else {
    if (!inp.n) { sfx.warn(); flash('Avval suratni kiriting.'); return; }
    if (!inp.d) { sfx.warn(); flash('Maxrajni kiriting.'); field = 'd'; renderBoxes(); return; }
    const n = parseInt(inp.n, 10), d = parseInt(inp.d, 10);
    if (d === 0) wrongWhy = "Maxraj 0 bo'lishi mumkin emas.";
    else if (gcd(n, d) !== 1) {
      const fv = F(n, d);
      wrongWhy = (fv.n === q.ans.n && fv.d === q.ans.d) ? "Qiymati to'g'ri, lekin kasr qisqarmagan." : 'Kasr qisqarmagan.';
    } else ok = (n === q.ans.n && d === q.ans.d);
  }
  shoot(ok);
}
async function shoot(ok) {
  sfx.init();
  const id = gameId;
  phase = 'shooting';
  results[round] = ok ? 'g' : 's';
  renderAll();
  // 3D natija: gol; qiymati to'g'ri, lekin qisqarmagan — shtanga; boshqa xato — qaytarish yoki yon tomonga
  const outcome = ok ? 'goal' : /^Qiymati to'g'ri/.test(wrongWhy) ? 'post' : (Math.random() < 0.68 ? 'save' : 'miss');
  await stadium.playShot(outcome);
  if (id !== gameId) return;   // o'yin to'xtatildi yoki qayta boshlandi
  if (ok) goals++; else saves++;
  finishShot(ok, outcome);
}
function finishShot(ok, outcome) {
  const q = qs[round];
  phase = 'feedback';
  $('feedback').className = 'feedback ' + (ok ? 'ok' : outcome === 'post' ? 'post' : 'no');
  const right = q.fmt === 'mixed' ? mixedHTML(q.ans) : q.fmt === 'dec' ? decText(q.ans) : q.fmt === 'per' ? perText(q.ans) : valHTML(q.ans);
  const lead = { save: 'Darvozabon qaytardi.', miss: "To'p darvozadan o'tib ketdi.", post: 'Shtanga!' }[outcome];
  $('fbTitle').innerHTML = ok ? "Gol! Javobingiz to'g'ri." : lead + " To'g'ri javob: " + right + (wrongWhy ? '. ' + wrongWhy : '');
  const given = q.fmt === 'mixed' ? (inp.w + ' ' + inp.n + '/' + inp.d) : (q.fmt === 'int' || q.fmt === 'dec' || q.fmt === 'per') ? inp.s : (inp.n + '/' + inp.d);
  $('fbAnswers').textContent = 'Sizning javobingiz: ' + given;
  $('sol').innerHTML = solutionSteps(q).map((s, i) =>
    `<li><span class="st">${i + 1})</span><span><span class="sl">${s.t}</span><span class="sx">${s.h}</span></span></li>`).join('');
  const nb = $('nextBtn');
  nb.textContent = round >= total - 1 ? "Natijani ko'rish" : 'Keyingi zarba';
  nb.disabled = true; clearTimeout(nextTimer);
  nextTimer = setTimeout(() => { nb.disabled = false; }, 600);
  renderAll();
}
function next() {
  if (phase !== 'feedback' || $('nextBtn').disabled) return;
  if (round >= total - 1) { endGame(); return; }
  round++; showQuestion();
}
function endGame() {
  phase = 'done';
  let t, s;
  if (goals === total) { t = 'Ajoyib! Barcha zarbalar gol'; s = 'Kasrlar ustida amallarni xatosiz bajardingiz.'; }
  else if (goals >= 3) { t = 'Yaxshi natija'; s = "Ko'pchilik zarbalar to'g'ri bo'ldi. Xato qilingan misollarning yechimini ko'rib chiqing."; }
  else { t = "Yana urinib ko'ring"; s = "Yechimlarni ko'rib chiqib, qayta mashq qiling. Osonroq darajadan boshlash mumkin."; }
  $('mTitle').textContent = t; $('mText').textContent = (player.name ? player.name + (player.num ? ' (' + player.num + ')' : '') + ': ' : '') + s;
  $('mGoals').textContent = goals + ' / ' + total; $('mSaves').textContent = saves;
  if (goals >= 3) { sfx.whistle(); sfx.cheer(); } else sfx.groan();
  $('modal').hidden = false;
  renderAll();
  $('again').focus();
}

/* ---------- hodisalar ---------- */
$('pad').addEventListener('mousedown', e => { if (e.target.closest('.key')) e.preventDefault(); });
$('keys').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b && !b.disabled) press(b.getAttribute('data-k')); });
$('qcard').addEventListener('click', e => {
  const b = e.target.closest('.box');
  if (b && phase === 'asking') { field = b.getAttribute('data-f'); renderBoxes(); }
});
$('submit').addEventListener('click', submit);
$('nextBtn').addEventListener('click', next);
$('startBtn').addEventListener('click', startGame);
$('again').addEventListener('click', startGame);
$('toSettings').addEventListener('click', toSettings);
document.querySelectorAll('input[name="level"], input[name="count"]').forEach(r => r.addEventListener('change', renderAll));
$('soundBtn').addEventListener('click', function () {
  const on = !sfx.on; sfx.init(); sfx.setOn(on);
  this.setAttribute('aria-pressed', String(on));
  this.textContent = on ? 'Ovoz: yoqilgan' : "Ovoz: o'chiq";
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$('ask').hidden) { if (e.key === 'Escape') closeAsk(); return; }
  if (!$('modal').hidden) return;
  const c = e.code;
  if (c === 'Enter' || c === 'NumpadEnter') {
    if (phase === 'asking') { e.preventDefault(); if (!e.repeat) submit(); }
    else if (phase === 'feedback') { e.preventDefault(); if (!e.repeat) next(); }
    return;
  }
  if (phase !== 'asking') return;
  if (e.key === ',' || e.key === '.' || c === 'NumpadDecimal') { e.preventDefault(); press(','); return; }
  if (e.key === '(' || e.key === ')') { e.preventDefault(); press(e.key); return; }
  const m = /^(?:Digit|Numpad)([0-9])$/.exec(c);
  if (m) { e.preventDefault(); press(m[1]); return; }
  if (c === 'Backspace') { e.preventDefault(); press('back'); }
  else if (c === 'Tab' || c === 'Slash' || c === 'NumpadDivide' || c === 'ArrowUp' || c === 'ArrowDown') { e.preventDefault(); press('swap'); }
  else if (c === 'Delete' || c === 'Escape') press('clear');
});
/* ---------- grafika sifati: Avto → Yuqori → O'rta → Past ---------- */
const QMODES = ['auto', 'high', 'mid', 'low'];
function qualityLabel() {
  const m = stadium.mode || 'auto';
  $('qualityBtn').textContent = 'Sifat: ' + (m === 'auto' ? 'Avto' : QUALITY[m].label);
}
$('qualityBtn').addEventListener('click', () => {
  if (!stadium.ok) return;
  const m = QMODES[(QMODES.indexOf(stadium.mode || 'auto') + 1) % QMODES.length];
  stadium.setQuality(m); stadium.startLevel = stadium.level;
  try { localStorage.setItem('kp3d-quality', m); } catch (e) { /* */ }
  qualityLabel();
});

/* ---------- tasdiqlash oynasi (brauzer confirm() o'rniga) ---------- */
let askOk = null;
function ask(title, text, okLabel, onOk) {
  $('askTitle').textContent = title; $('askText').textContent = text; $('askOk').textContent = okLabel;
  askOk = onOk; $('ask').hidden = false; $('askNo').focus();
}
function closeAsk() { $('ask').hidden = true; askOk = null; }
$('askOk').addEventListener('click', () => { const f = askOk; closeAsk(); if (f) f(); });
$('askNo').addEventListener('click', closeAsk);
$('ask').addEventListener('click', e => { if (e.target === $('ask')) closeAsk(); });
$('restartBtn').addEventListener('click', () => {
  if (phase === 'idle' || phase === 'done') return;
  ask('Qayta boshlaysizmi?', `Seriya shu sozlamalar bilan boshidan boshlanadi (${selSummary()}, ${LEVELS[curLevel].label}, ${total} ta zarba). Joriy natija saqlanmaydi.`, 'Qayta boshlash', startGame);
});
$('exitBtn').addEventListener('click', () => {
  if (phase === 'idle' || phase === 'done') return;
  ask("O'yindan chiqasizmi?", "Daraja va zarbalar sonini tanlash oynasiga qaytasiz. Joriy natija saqlanmaydi.", 'Chiqish', toSettings);
});

/* ---------- to'liq ekran: brauzer imkon bersa haqiqiy, bo'lmasa sahifa ichida kengaytirilgan rejim ---------- */
const fsBtn = $('fsBtn'), root = document.documentElement;
const realFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function fsLabel() {
  const on = realFs() || root.classList.contains('pseudo-fs');
  root.classList.toggle('is-fs', on);
  fsBtn.textContent = on ? "To'liq ekrandan chiqish" : "To'liq ekran";
  fsBtn.setAttribute('aria-pressed', String(on));
  setTimeout(() => stadium.resize(), 60);
}
async function toggleFs() {
  if (realFs()) { try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* */ } return; }
  if (root.classList.contains('pseudo-fs')) { root.classList.remove('pseudo-fs'); fsLabel(); return; }
  const req = root.requestFullscreen || root.webkitRequestFullscreen;
  try {
    if (!req) throw new Error('fullscreen yo\'q');
    await req.call(root);
  } catch (e) {
    root.classList.add('pseudo-fs');   // iPhone yoki cheklangan oynada
    window.scrollTo(0, 0);
  }
  fsLabel();
}
fsBtn.addEventListener('click', toggleFs);
document.addEventListener('fullscreenchange', fsLabel);
document.addEventListener('webkitfullscreenchange', fsLabel);

/* ---------- sahifa kattalashib ketishining oldini olish (telefonlar) ---------- */
['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
let lastTouch = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouch < 350) {
    e.preventDefault();   // ikki marta tez bosish — kattalashtirmaymiz, lekin tugma bosilishini o'zimiz bajaramiz
    const b = e.target.closest && e.target.closest('button, label, input');
    if (b && !b.disabled) b.click();
  }
  lastTouch = now;
}, { passive: false });
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });

/* ---------- 3D sahnani ishga tushirish ---------- */
renderAll();
readKit();
if (stadium.init()) {
  qualityLabel();
  stadium.loadPlayers(p => { $('loaderText').textContent = `3D stadion yuklanmoqda… ${Math.round(p * 100)}%`; })
    .then(ok => {
      if (!ok) console.warn("Odam modeli yuklanmadi — soddalashtirilgan manekin ishlatilmoqda.");
      $('loader').classList.add('done');
    });
} else {
  $('loaderText').textContent = "Brauzeringiz 3D grafikani (WebGL) qo'llab-quvvatlamaydi. O'yin sahnasiz davom etadi.";
  $('loader').querySelector('.ring').hidden = true;
}

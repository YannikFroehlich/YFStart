'use strict';

// Rechner für das Suchfeld: + - * / ^, Klammern, Prozent (20% von 350, 200 + 19%, 200 - 15%, 50%),
// Fakultät (5!), Komma oder Punkt als Dezimalzeichen, × ÷ : ·, Funktionen (√/sqrt/wurzel, abs, log,
// ln, sin, cos, tan) sowie pi. Dazu calc.convert() für Einheiten (z. B. "100 km in mi", "25 c in f").
// Ohne eval (das verbietet Chrome auf Extension-Seiten ohnehin).
// Gibt das Ergebnis zurück oder null, wenn der Text keine Rechnung ist ("42" allein ist keine).
const FUNCS = {
  abs: Math.abs,
  log: Math.log10,
  ln: Math.log,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
};

function factorial(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error();
  let r = 1;
  for (let k = 2; k <= n; k++) r *= k;
  return r;
}

function calc(text) {
  const raw = String(text ?? '').trim().toLowerCase();
  if (!raw) return null;

  // "20% von 350" / "20 % of 350"
  const pctOf = /^(.+?)%\s+(?:von|of)\s+(.+)$/.exec(raw);
  if (pctOf) {
    const p = evalExpr(pctOf[1], true);
    const base = evalExpr(pctOf[2], true);
    return p != null && base != null && Number.isFinite(p * base / 100) ? (p * base) / 100 : null;
  }

  return evalExpr(raw, false);
}

function evalExpr(text, allowSingle) {
  let src = text.replace(/\s+/g, '')
    .replace(/[×·]/g, '*').replace(/[÷:]/g, '/').replace(/\*\*/g, '^').replace(/,/g, '.')
    .replace(/wurzel|sqrt/g, '√').replace(/\bpi\b/g, 'π');

  // Funktionsnamen auf Ein-Zeichen-Tokens abbilden, damit die Zeichenprüfung einfach bleibt
  const fnTokens = { abs: 'A', log: 'L', ln: 'N', sin: 'S', cos: 'C', tan: 'T' };
  const fnLookup = { A: FUNCS.abs, L: FUNCS.log, N: FUNCS.ln, S: FUNCS.sin, C: FUNCS.cos, T: FUNCS.tan };
  src = src.replace(/\b(abs|log|ln|sin|cos|tan)(?=\()/g, (_, fn) => fnTokens[fn]);

  if (!/^[\d.+\-*/^()%!√πALNSCT]+$/.test(src)) return null;
  if (!allowSingle && !/[\d)π%!][+\-*/^]|[%!√ALNSCT]/.test(src)) return null;
  if (/^\d{4}-\d\d?-\d\d?$/.test(src)) return null; // Datum, keine Rechnung

  let i = 0;
  const eat = ch => (src[i] === ch ? (i++, true) : false);

  function expr() {
    let v = term().val;
    for (;;) {
      if (eat('+')) {
        const rhs = term();
        v += rhs.pct ? v * rhs.val : rhs.val;
      } else if (eat('-')) {
        const rhs = term();
        v -= rhs.pct ? v * rhs.val : rhs.val;
      } else {
        return v;
      }
    }
  }
  function term() {
    let cur = unary();
    let v = cur.val;
    let pct = cur.pct;
    for (;;) {
      if (eat('*')) { v *= unary().val; pct = false; }
      else if (eat('/')) { v /= unary().val; pct = false; }
      else return { val: v, pct };
    }
  }
  function unary() { // -2^2 = -4 wie in der Mathematik
    if (eat('-')) { const u = unary(); return { val: -u.val, pct: u.pct }; }
    if (eat('+')) return unary();
    if (eat('√')) return { val: Math.sqrt(unary().val), pct: false };
    return power();
  }
  function power() {
    const base = postfix();
    if (eat('^')) return { val: base.val ** unary().val, pct: false }; // 2^3^2 = 2^9
    return base;
  }
  function postfix() {
    let val = primary();
    let pct = false;
    for (;;) {
      if (eat('%')) { val /= 100; pct = true; }
      else if (eat('!')) { val = factorial(val); pct = false; }
      else return { val, pct };
    }
  }
  function primary() {
    if (fnLookup[src[i]]) {
      const fn = fnLookup[src[i++]];
      if (!eat('(')) throw new Error();
      const v = expr();
      if (!eat(')')) throw new Error();
      return fn(v);
    }
    if (eat('(')) {
      const v = expr();
      if (!eat(')')) throw new Error();
      return v;
    }
    if (eat('π')) return Math.PI;
    const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
    if (!m) throw new Error();
    i += m[0].length;
    return Number(m[0]);
  }

  try {
    const v = expr();
    return i === src.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

// ---------- Einheiten-Umrechner ----------
// Jede lineare Einheit: [Kategorie, Faktor zur Basiseinheit, Anzeigename]
const UNITS = {
  // Länge (Basis: Meter)
  mm: ['len', 0.001, 'mm'], cm: ['len', 0.01, 'cm'], m: ['len', 1, 'm'], km: ['len', 1000, 'km'],
  in: ['len', 0.0254, 'in'], zoll: ['len', 0.0254, 'Zoll'],
  ft: ['len', 0.3048, 'ft'], fuss: ['len', 0.3048, 'ft'], 'fuß': ['len', 0.3048, 'ft'],
  yd: ['len', 0.9144, 'yd'], mi: ['len', 1609.344, 'mi'], meilen: ['len', 1609.344, 'mi'], meile: ['len', 1609.344, 'mi'],
  // Gewicht (Basis: Gramm)
  mg: ['mass', 0.001, 'mg'], g: ['mass', 1, 'g'], kg: ['mass', 1000, 'kg'], t: ['mass', 1_000_000, 't'],
  oz: ['mass', 28.349523125, 'oz'], lb: ['mass', 453.59237, 'lb'], lbs: ['mass', 453.59237, 'lb'], pfund: ['mass', 500, 'Pfund'],
  // Daten (Basis: Byte)
  b: ['data', 1, 'B'], byte: ['data', 1, 'B'],
  kb: ['data', 1e3, 'KB'], mb: ['data', 1e6, 'MB'], gb: ['data', 1e9, 'GB'], tb: ['data', 1e12, 'TB'],
  kib: ['data', 1024, 'KiB'], mib: ['data', 1024 ** 2, 'MiB'], gib: ['data', 1024 ** 3, 'GiB'], tib: ['data', 1024 ** 4, 'TiB'],
  // Zeit (Basis: Sekunde)
  ms: ['time', 0.001, 'ms'], s: ['time', 1, 's'], sek: ['time', 1, 's'],
  min: ['time', 60, 'Min.'], h: ['time', 3600, 'Std.'], std: ['time', 3600, 'Std.'],
  d: ['time', 86400, 'Tage'], tag: ['time', 86400, 'Tage'], tage: ['time', 86400, 'Tage'],
  // Geschwindigkeit (Basis: m/s)
  'm/s': ['speed', 1, 'm/s'], 'km/h': ['speed', 1 / 3.6, 'km/h'], kmh: ['speed', 1 / 3.6, 'km/h'],
  mph: ['speed', 0.44704, 'mph'], kn: ['speed', 1852 / 3600, 'kn'], knoten: ['speed', 1852 / 3600, 'kn'],
  // Temperatur (Spezialfall)
  c: ['temp', 'c', '°C'], '°c': ['temp', 'c', '°C'], celsius: ['temp', 'c', '°C'],
  f: ['temp', 'f', '°F'], '°f': ['temp', 'f', '°F'], fahrenheit: ['temp', 'f', '°F'],
  k: ['temp', 'k', 'K'], kelvin: ['temp', 'k', 'K'],
};

function convertTemp(val, from, to) {
  const c = from === 'c' ? val : from === 'f' ? (val - 32) * 5 / 9 : val - 273.15;
  return to === 'c' ? c : to === 'f' ? c * 9 / 5 + 32 : c + 273.15;
}

calc.convert = function convert(text) {
  const m = /^\s*([+-]?(?:\d+[.,]?\d*|[.,]\d+))\s*([a-zäöüß°/]+)\s+(?:in|zu|to|->)\s+([a-zäöüß°/]+)\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const val = Number(m[1].replace(',', '.'));
  const from = UNITS[m[2].toLowerCase()];
  const to = UNITS[m[3].toLowerCase()];
  if (!Number.isFinite(val) || !from || !to || from[0] !== to[0]) return null;
  const result = from[0] === 'temp' ? convertTemp(val, from[1], to[1]) : val * from[1] / to[1];
  return Number.isFinite(result) ? { value: result, unit: to[2] } : null;
};

if (typeof module !== 'undefined') module.exports = calc; // für calc.test.js (node)

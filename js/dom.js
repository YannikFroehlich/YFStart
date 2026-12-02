import { favicon } from './constants.js';

export const $ = sel => document.querySelector(sel);
export const uid = () => crypto.randomUUID();

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}

export const fa = cls => h('i', { class: cls, 'aria-hidden': 'true' });

let toastTimer;
export function toast(msg, isError = false, ms = isError ? 5000 : 2500) {
  const t = $('#toast');
  t.replaceChildren(fa(isError ? 'fa-solid fa-triangle-exclamation' : 'fa-solid fa-circle-check'), msg);
  t.classList.toggle('error', isError);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export function readableOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#1f2328';
  const n = parseInt(m[1], 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(c => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1f2328' : '#ffffff';
}

export function normalizeLink(raw) {
  const s = raw.trim();
  if (!s) return null;
  try { return new URL(/^[a-z][\w+.-]*:/i.test(s) ? s : 'https://' + s).href; } catch { return null; }
}

// "192.168.1.20" -> "http://192.168.1.20:5050" (ohne http:// bzw. https:// gilt YFRemotes HTTP-Port).
// Mit Schema gilt die Adresse wie eingegeben, sonst würde load() z. B. aus https://pc (= Port 443) beim
// nächsten Öffnen einen anderen Port machen. Nur http://…:5443 geht nie (dort spricht YFRemote nur HTTPS)
// und wird zu http://…:5050, wo HTTP laut YFRemote immer zusätzlich läuft. https braucht ein Zertifikat,
// dem Chrome vertraut.
export function normalizePcUrl(raw) {
  const s = raw.trim();
  if (!s) return null;
  try {
    const hasScheme = /^https?:\/\//i.test(s);
    const u = new URL(hasScheme ? s : 'http://' + s);
    if (!hasScheme && !/^[^/]+:\d+/.test(s)) u.port = '5050';
    if (u.protocol === 'http:' && u.port === '5443') u.port = '5050';
    return u.origin;
  } catch { return null; }
}

// Website-Icon: Googles Favicon-Dienst kennt nur Seiten, die Google gecrawlt hat. Für andere (eigene
// Server, Seiten hinter einem Login) liefert er einen grauen 16-px-Globus mit Status 404, den Chrome
// trotzdem als geladen meldet. Dann direkt bei der Seite nachsehen.
export function siteIconCandidates(url) {
  let origin;
  try { origin = new URL(url).origin; } catch { return []; }
  return [favicon(url), origin + '/favicon.ico', origin + '/apple-touch-icon.png'];
}

// Lädt die erste Adresse, die ein brauchbares Bild liefert. 16 px und kleiner zählt als Platzhalter.
export function loadFirstIcon(img, candidates, onFail) {
  let i = 0;
  const next = () => (i < candidates.length ? (img.src = candidates[i++]) : onFail());
  img.addEventListener('load', () => { if (img.naturalWidth <= 16) next(); });
  img.addEventListener('error', next);
  next();
}

// Eindeutiger Name je Element, damit der View-Transition-Übergang es über das Umbauen hinweg wiedererkennt.
export const vtName = (el, id) => {
  el.style.viewTransitionName = 'vt-' + String(id).replace(/[^a-zA-Z0-9_-]/g, '_');
  return el;
};

// Hochgeladene Bilder verkleinern, damit der Speicher klein bleibt.
export async function shrinkImage(file, maxSize, type, quality) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height));
    const c = h('canvas', { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL(type, quality);
  } catch {
    if (file.size > 300_000) throw new Error('too big');
    return await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }
}

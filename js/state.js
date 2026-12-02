import { DEFAULT_DESIGN, DEFAULT_SHORTCUTS, ENGINES } from './constants.js';
import { $, normalizePcUrl, readableOn, toast } from './dom.js';

// ---------- Speicher ----------
// In der Extension chrome.storage.local; als normale Datei geöffnet (zum Testen) localStorage.
export const hasExt = typeof chrome !== 'undefined' && !!chrome.storage;
export const storage = hasExt ? chrome.storage.local : {
  async get(keys) {
    const out = {};
    for (const k of keys) {
      const v = localStorage.getItem('yfstart.' + k);
      if (v) out[k] = JSON.parse(v);
    }
    return out;
  },
  async set(obj) {
    for (const [k, v] of Object.entries(obj)) localStorage.setItem('yfstart.' + k, JSON.stringify(v));
  },
};

// ---------- Zustand ----------
export const state = {
  shortcuts: [], groups: [], pcs: [], allButtons: [],
  weather: { enabled: false, name: '', lat: null, lon: null },
  design: { ...DEFAULT_DESIGN },
};

export const ui = { editing: false, firstRun: false, syncOn: false };

export const engine = () => ENGINES[state.design.engine] || ENGINES.google;
export const linkTarget = t => ((t.openIn || state.design.openIn) === 'new' ? '_blank' : null);

// Weicher Übergang beim Umbauen der Seite (View Transitions): Kacheln gleiten an ihren neuen Platz,
// Designwechsel blenden über. Ohne Animationen oder bei "Bewegung reduzieren" sofort.
export function smooth(update) {
  const reduce = !state.design.animations || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || document.hidden || !document.startViewTransition) return void update();
  // Abgebrochene Übergänge (z. B. Tab im Hintergrund) sind egal - die Änderung ist trotzdem drin.
  document.startViewTransition(update).ready.catch(() => {});
}

// ---------- Design ----------
export function applyDesign(d) {
  const root = document.documentElement;
  Object.assign(root.dataset, {
    theme: d.theme, size: d.size, shape: d.shape, tiles: d.tiles, anim: d.animations ? 'on' : 'off',
    font: d.font, labels: d.labels, clock: d.clock, valign: d.valign, order: d.order, toplinks: d.topLinks,
  });
  if (d.cols === 'auto') root.style.removeProperty('--cols');
  else root.style.setProperty('--cols', d.cols);
  root.style.setProperty('--bg-blur', (d.bgImage ? d.bgBlur : 0) + 'px');
  $('#pcs')[d.order === 'pcs' ? 'after' : 'before']($('#shortcuts'));
  $('#q').placeholder = `Mit ${ENGINES[d.engine]?.[0] || 'Google'} suchen oder URL eingeben`;
  if (d.accent) {
    root.style.setProperty('--accent', d.accent);
    root.style.setProperty('--on-accent', readableOn(d.accent));
  } else {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--on-accent');
  }
  root.classList.toggle('has-bg-image', !!d.bgImage);
  if (d.bgImage) root.style.setProperty('--user-bg', `url("${d.bgImage}")`);
  else root.style.removeProperty('--user-bg');
  root.style.setProperty('--bg-dim', d.bgImage ? d.bgDim / 100 : 0);
  document.querySelectorAll('a[data-follow]').forEach(a => (a.target = d.openIn === 'new' ? '_blank' : ''));
}

// Kopie im localStorage, damit das Design beim Öffnen sofort steht und nichts aufblitzt.
try { applyDesign(state.design = { ...DEFAULT_DESIGN, ...JSON.parse(localStorage.getItem('yfstart.design') || '{}') }); } catch { /* egal */ }

// ---------- Sync über das Google-Konto ----------
// chrome.storage.sync erlaubt höchstens 8 KB pro Eintrag und 100 KB insgesamt. Deshalb liegt alles als
// JSON in Stücken (c0, c1, …) plus meta { at, n, len }. Der neuere Stand gewinnt (at = Zeit der Änderung).
// Nur auf diesem PC bleiben: Kopplungs-Tokens (gelten pro Gerät), Hintergrundbild und hochgeladene Icons (zu groß).
// Gleiche Extension-ID auf allen PCs dank "key" in manifest.json, sonst sieht jeder PC nur seine eigenen Daten.
const SYNC_CHUNK = 2500; // Zeichen; ein Zeichen braucht im Speicher bis zu 3 Byte
let syncAt = 0, syncTimer = null, syncedJson = '';
let onRemoteUpdate = () => {};
const isDataUrl = v => typeof v === 'string' && v.startsWith('data:');

function syncPayload() {
  const tiles = list => (list || []).map(t => (isDataUrl(t.image) ? { ...t, image: null, localImage: true } : t));
  return {
    shortcuts: tiles(state.shortcuts),
    groups: state.groups.map(g => ({ ...g, shortcuts: tiles(g.shortcuts) })),
    pcs: state.pcs.map(({ token, ...pc }) => ({ ...pc, buttons: tiles(pc.buttons) })),
    allButtons: tiles(state.allButtons),
    weather: state.weather,
    design: { ...state.design, bgImage: null },
  };
}

// Übernimmt einen Stand vom Google-Konto, behält aber, was nur auf diesem PC liegt.
function applySynced(data) {
  const allTiles = s => [...s.shortcuts, ...s.groups.flatMap(g => g.shortcuts), ...s.pcs.flatMap(pc => pc.buttons || []),
    ...(s.allButtons || [])];
  const images = new Map(allTiles(state).filter(t => isDataUrl(t.image)).map(t => [t.id, t.image]));
  for (const t of allTiles(data)) if (t.localImage && images.has(t.id)) t.image = images.get(t.id);
  const before = new Map(state.pcs.map(pc => [pc.id, pc]));
  state.shortcuts = data.shortcuts;
  state.groups = data.groups;
  state.allButtons = Array.isArray(data.allButtons) ? data.allButtons : [];
  state.pcs = data.pcs.map(pc => {
    const old = before.get(pc.id);
    return { ...pc, token: old && old.url === pc.url ? old.token : null };
  });
  if (data.weather) state.weather = data.weather;
  state.design = { ...DEFAULT_DESIGN, ...data.design, bgImage: state.design.bgImage };
}

async function readSync() {
  const all = await chrome.storage.sync.get(null);
  const { meta } = all;
  if (!meta?.n) return null;
  let json = '';
  for (let i = 0; i < meta.n; i++) json += all['c' + i] ?? '';
  if (json.length !== meta.len) return null; // noch nicht alle Stücke angekommen
  try {
    const data = JSON.parse(json);
    if (![data.shortcuts, data.groups, data.pcs].every(Array.isArray)) return null;
    syncedJson = json;
    return { at: meta.at, data };
  } catch {
    return null;
  }
}

async function takeRemote(remote) {
  applySynced(remote.data);
  syncAt = remote.at;
  await writeLocal();
}

function pushSync() {
  if (!ui.syncOn) return;
  clearTimeout(syncTimer);
  // Kurz warten: mehrere Änderungen hintereinander (Ziehen, Klicken) werden ein Schreibvorgang.
  // Chrome erlaubt nur 120 pro Minute. Geht der Tab vorher zu, holt load() das beim nächsten Öffnen nach.
  syncTimer = setTimeout(async () => {
    if (!ui.syncOn) return;
    const json = JSON.stringify(syncPayload());
    if (json === syncedJson) return;
    const chunks = {};
    let n = 0;
    for (let i = 0; i < json.length; n++) {
      let end = i + SYNC_CHUNK;
      const c = json.charCodeAt(end - 1);
      if (c >= 0xd800 && c <= 0xdbff) end--; // Emoji nicht zwischen zwei Stücken teilen
      chunks['c' + n] = json.slice(i, end);
      i = end;
    }
    try {
      const { meta: old } = await chrome.storage.sync.get('meta');
      await chrome.storage.sync.set({ ...chunks, meta: { at: syncAt, n, len: json.length } });
      const extra = [];
      for (let i = n; i < (old?.n ?? 0); i++) extra.push('c' + i);
      if (extra.length) await chrome.storage.sync.remove(extra);
      syncedJson = json;
    } catch (err) {
      toast(/quota/i.test(err.message)
        ? 'Sync: zu viele Daten für das Google-Konto. Die Änderung gilt nur auf diesem PC.'
        : 'Sync fehlgeschlagen: ' + err.message, true);
    }
  }, 800);
}

export async function load() {
  const d = await storage.get(['shortcuts', 'groups', 'pcs', 'allButtons', 'weather', 'design', 'syncOn', 'syncAt']);
  state.groups = Array.isArray(d.groups) ? d.groups : [];
  if (d.weather) state.weather = d.weather;
  state.design = { ...DEFAULT_DESIGN, ...d.design };
  state.shortcuts = Array.isArray(d.shortcuts) ? d.shortcuts : structuredClone(DEFAULT_SHORTCUTS);
  state.pcs = Array.isArray(d.pcs) ? d.pcs : [];
  state.allButtons = Array.isArray(d.allButtons) ? d.allButtons : [];
  ui.firstRun = !d.shortcuts;
  ui.syncOn = hasExt && !!d.syncOn;
  syncAt = d.syncAt || 0;
  if (ui.syncOn) {
    const remote = await readSync();
    if (remote && remote.at > syncAt) await takeRemote(remote); // auf einem anderen PC geändert
    else if (!remote || remote.at < syncAt) pushSync(); // hier geändert, aber noch nicht hochgeladen
  }
  applyDesign(state.design);
  // Ältere Einträge mit http://…:5443 reparieren (siehe normalizePcUrl).
  for (const pc of state.pcs) pc.url = normalizePcUrl(pc.url) || pc.url;
}

export async function writeLocal() {
  await storage.set({
    shortcuts: state.shortcuts, groups: state.groups, pcs: state.pcs, allButtons: state.allButtons,
    weather: state.weather, design: state.design, syncAt,
  });
  try { localStorage.setItem('yfstart.design', JSON.stringify(state.design)); } catch { /* Bild zu groß: dann ohne Sofort-Kopie */ }
}

export async function save() {
  syncAt = Math.max(Date.now(), syncAt + 1); // nie hinter einen Stand zurück, auch wenn die Uhr eines PCs vorgeht
  await writeLocal();
  pushSync();
}

export async function setSync(on) {
  if (!hasExt) return toast('Sync geht nur in der Extension.', true);
  ui.syncOn = on;
  await storage.set({ syncOn: ui.syncOn });
  if (!on) return toast('Sync aus. Änderungen gelten ab jetzt nur auf diesem PC.');
  let remote = await readSync();
  if (remote && !confirm('Im Google-Konto gibt es schon einen Stand von einem anderen PC.\n\n'
    + 'OK: diesen Stand übernehmen (ersetzt Verknüpfungen, Gruppen, PCs und Einstellungen hier).\n'
    + 'Abbrechen: den Stand von diesem PC hochladen.')) remote = null;
  if (remote) {
    await takeRemote(remote);
    onRemoteUpdate();
    return toast('Stand vom Google-Konto übernommen.');
  }
  syncedJson = '';
  await save();
  toast('Sync an. Die anderen PCs bekommen diesen Stand, sobald dort Sync an ist.');
}

export function initSync(cb) {
  onRemoteUpdate = cb;
  // Änderung von einem anderen PC (oder einem anderen Tab hier). Nicht mitten im Bearbeiten ersetzen:
  // dann gewinnt die nächste Änderung hier, wie bei gleichzeitigen Änderungen auf zwei PCs.
  if (hasExt) chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'sync' || !ui.syncOn || ui.editing || document.querySelector('dialog[open]')) return;
    const remote = await readSync();
    if (!remote || remote.at <= syncAt) return;
    await takeRemote(remote);
    onRemoteUpdate();
  });
}

import { ACTIONS, stepAction } from './constants.js';
import { $, fa, h, toast, uid } from './dom.js';
import { hasExt, state, ui } from './state.js';

// ---------- YFRemote ----------
// YFRemote verlangt bei POST /pair und /ws einen Origin-Header mit der Adresse des PCs. Deshalb
// laufen diese Anfragen über yfremote-bridge.js in einem unsichtbaren iframe auf <PC>/health.
const bridges = new Map(); // PC-Adresse -> Promise<iframe>

export const pcStats = new Map(); // PC-ID -> letzte systemStats-Nachricht von YFRemote
export const pcOnline = new Map(); // PC-ID -> beim letzten checkHealth erreichbar
export const pcMedia = new Map(); // PC-ID -> letzte media-Nachricht (was gerade läuft)
export const pcCovers = new Map(); // PC-ID -> { id, url } Albumcover als Blob-URL
export const pcTimers = new Map(); // PC-ID -> { remaining, action, at } geplanter Ausschalt-Timer

// Zugriff auf einen PC verlangt die Extension erst beim ersten Koppeln/Steuern
// (optional_host_permissions) statt bei der Installation für alle Webseiten. Mit dem Zugriff werden
// die beiden Scripts für diesen PC angemeldet. Braucht einen Klick des Nutzers, wenn Chrome fragen muss.
const hostPattern = url => { const u = new URL(url); return `${u.protocol}//${u.hostname}/*`; };

export async function ensureHostAccess(url) {
  if (!hasExt) return;
  const pattern = hostPattern(url);
  const granted = await chrome.permissions.contains({ origins: [pattern] })
    || await chrome.permissions.request({ origins: [pattern] }).catch(() => {
      // Chrome fragt nur direkt nach einem Klick, nicht mitten in einem Ablauf.
      throw new Error('Zugriff auf den PC noch nicht erlaubt – auf seiner Karte „Verbindung erlauben“ klicken.');
    });
  if (!granted) throw new Error('Ohne Zugriff auf den PC geht es nicht – bitte in Chrome erlauben.');
  await registerForHost('yfstart-bridge', pattern.replace(/\*$/, 'health'),
    { js: ['yfremote-bridge.js'], allFrames: true, runAt: 'document_start' });
  // fullscreen-flag.js wirkt nur, wenn background.js den Client mit #yfstart-fullscreen öffnet.
  await registerForHost('yfstart-fullscreen', pattern, { js: ['fullscreen-flag.js'], runAt: 'document_start', world: 'MAIN' });
}

// Nacheinander: Zwei PCs gleichzeitig lesen sonst beide die alte Liste, und der zweite überschreibt den ersten.
let registering = Promise.resolve();
function registerForHost(id, match, options) {
  const run = registering.then(async () => {
    const [existing] = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
    if (existing?.matches.includes(match)) return;
    const script = { id, matches: [...(existing?.matches ?? []), match], ...options };
    await (existing ? chrome.scripting.updateContentScripts([script]) : chrome.scripting.registerContentScripts([script]));
  });
  registering = run.catch(() => {});
  return run;
}

function bridgeFrame(origin) {
  if (!bridges.has(origin)) {
    bridges.set(origin, new Promise(resolve => {
      const frame = h('iframe', { src: origin + '/health', hidden: true });
      frame.addEventListener('load', () => resolve(frame), { once: true });
      document.body.append(frame);
    }));
  }
  return bridges.get(origin);
}

export async function callBridge(origin, payload, timeoutMs = 8000) {
  await ensureHostAccess(origin);
  const frame = await bridgeFrame(origin);
  const id = uid();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      // Kein Content-Script geantwortet: PC war beim Laden nicht erreichbar. Frame neu laden lassen.
      removeEventListener('message', onMessage);
      frame.remove();
      bridges.delete(origin);
      if (!origin.startsWith('https:')) return reject(new Error('PC nicht erreichbar. Läuft YFRemote, und stimmt die Adresse (Port 5050)?'));
      // Meist das Zertifikat: YFRemote stellt es selbst aus. Seine CA liefert der PC auch über HTTP (/ca.crt).
      const err = new Error('PC nicht erreichbar. Läuft YFRemote, und vertraut Chrome dem Zertifikat? Sonst http://…:5050 nehmen.');
      err.caUrl = `http://${new URL(origin).hostname}:5050/ca.crt`;
      reject(err);
    }, timeoutMs);
    function onMessage(e) {
      if (e.origin !== origin || !e.data?.yfstart || e.data.id !== id) return;
      clearTimeout(timer);
      removeEventListener('message', onMessage);
      e.data.error ? reject(new Error(e.data.error)) : resolve(e.data.result);
    }
    addEventListener('message', onMessage);
    frame.contentWindow.postMessage({ yfstart: true, id, ...payload }, origin);
  });
}

// „Offline-PCs ausblenden“: bis zur ersten Antwort ausgeblendet, damit nichts kurz aufblitzt.
// Beim Bearbeiten sind alle Karten da.
export function hideCard(pc) {
  return state.design.pcHideOffline && !ui.editing && !pcOnline.get(pc.id);
}

// Eine offene Verbindung je PC, solange der Tab sichtbar ist (siehe yfremote-bridge.js).
// Bleibt auch ohne Auslastung und Musik offen: darüber kommt der Ausschalt-Timer.
async function watchPc(pc) {
  if (!pc.token || document.hidden) return;
  try { await callBridge(pc.url, { op: 'watch', token: pc.token, stats: state.design.pcStats }); } catch { /* offline */ }
}

export async function checkHealth() {
  await Promise.all(state.pcs.map(async pc => {
    const dot = document.querySelector(`.dot[data-pc="${pc.id}"]`);
    const card = dot?.closest('.pc');
    if (hasExt && !await chrome.permissions.contains({ origins: [hostPattern(pc.url)] })) {
      if (card) card.hidden = false; // braucht den Knopf „Verbindung erlauben“
      if (dot) Object.assign(dot, { className: 'dot', title: 'Zugriff auf den PC noch nicht erlaubt' });
      // Chrome fragt nur nach einem Klick. Eigener Knopf, damit dafür keine Aktion am PC nötig ist.
      const slot = document.querySelector(`.pc-stats[data-pc="${pc.id}"]`);
      if (slot && pc.token) {
        slot.replaceChildren(h('button', {
          class: 'pc-act main', type: 'button', title: 'Chrome fragt einmal, ob YFStart diesen PC erreichen darf (für Status, Auslastung und Musik)',
          onclick: async () => {
            try { await ensureHostAccess(pc.url); checkHealth(); } catch (err) { toast(err.message, true); }
          },
        }, fa('fa-solid fa-plug'), 'Verbindung erlauben'));
      }
      return;
    }
    let online = false;
    try {
      const res = await fetch(new URL('/health', pc.url), { cache: 'no-store', signal: AbortSignal.timeout(2500) });
      online = res.ok;
    } catch { /* offline */ }
    if (online) watchPc(pc);
    pcOnline.set(pc.id, online);
    if (card) card.hidden = hideCard(pc);
    if (!dot) return;
    dot.className = 'dot ' + (online ? 'on' : 'off');
    // Ein nicht vertrautes Zertifikat sieht für fetch genauso aus wie ein ausgeschalteter PC.
    dot.title = online ? 'Online' : pc.url.startsWith('https:')
      ? 'Nicht erreichbar – oder Chrome vertraut dem Zertifikat von YFRemote nicht (CA unter „Vertrauenswürdige Stammzertifizierungsstellen“ installieren)'
      : 'Nicht erreichbar';
  }));
}

export function sendAction(pc, message) {
  return callBridge(pc.url, { op: 'action', token: pc.token, message });
}

// Erledigt background.js: YFRemote-Client öffnen und auf den Bildschirm-Tab schalten.
export async function openScreen(pc, forceNewTab = false) {
  if (!hasExt) return void (location.href = pc.url + '/');
  try {
    await ensureHostAccess(pc.url);
  } catch (err) {
    return toast(err.message, true);
  }
  const target = forceNewTab ? 'new' : state.design.screenIn;
  chrome.runtime.sendMessage({ type: 'openScreen', url: pc.url + '/', token: pc.token, target, fullscreen: state.design.screenFull });
}

export async function runButton(pc, b, el) {
  const action = ACTIONS[b.action];
  if (!action) return toast('Unbekannte Aktion.', true);
  if (!pc.token) return toast(`${pc.name} ist nicht gekoppelt.`, true);
  if (b.confirm && !confirm(`${b.label || action.name} auf „${pc.name}“ ausführen?`)) return;
  el.classList.add('busy');
  try {
    await runOn(pc, b);
    toast(`${b.label || action.name} → ${pc.name} ✓`);
  } catch (err) {
    toast(`${pc.name}: ${err.message}`, true);
  } finally {
    el.classList.remove('busy');
  }
}

export async function runAll(b, el) {
  const paired = state.pcs.filter(pc => pc.token);
  const name = b.label || ACTIONS[b.action]?.name;
  if (b.confirm && !confirm(`${name} auf allen ${paired.length} PCs ausführen?`)) return;
  el.classList.add('busy');
  const results = await Promise.allSettled(paired.map(pc => runOn(pc, b, false)));
  el.classList.remove('busy');
  const failed = paired.map((pc, i) => results[i].status === 'rejected' && `${pc.name} (${results[i].reason.message})`).filter(Boolean);
  if (failed.length) toast(`${name} fehlgeschlagen: ${failed.join(', ')}`, true);
  else toast(`${name} → ${paired.length} PCs ✓`);
}

// Ein Button auf einem PC; ein Ablauf Schritt für Schritt. withScreen = false (alle PCs auf einmal):
// „Bildschirm öffnen“ auslassen, sonst gingen mehrere Bildschirme gleichzeitig auf.
async function runOn(pc, b, withScreen = true) {
  if (b.action !== 'sequence') return sendAction(pc, ACTIONS[b.action].build(b.param ?? ''));
  for (const [i, step] of (b.steps ?? []).entries()) {
    try {
      const msg = stepAction(step.action)?.build(step.param ?? '');
      if (!msg) throw new Error('Unbekannte Aktion.');
      if (msg.wait) await new Promise(r => setTimeout(r, msg.wait * 1000));
      else if (msg.screen) { if (withScreen) await openScreen(pc); }
      else await sendAction(pc, msg);
    } catch (err) {
      throw new Error(`Schritt ${i + 1}: ${err.message}`);
    }
  }
}

// ---------- Menü „…“: Zwischenablage und Ausschalt-Timer ----------
export function moreMenu(pc) {
  const { pcClipboard: clip, pcTimer: timer } = state.design;
  if (!clip && !timer) return null;
  const item = (icon, text, run) => h('button', {
    type: 'button', class: 'menu-item', onclick: () => { menu.classList.remove('open'); run(); },
  }, fa('fa-solid ' + icon), text);
  const menu = h('div', { class: 'pc-menu', role: 'menu' },
    clip && item('fa-paste', 'Meine Zwischenablage an den PC', () => sendClipboard(pc)),
    clip && item('fa-copy', 'Zwischenablage vom PC holen', () => fetchClipboard(pc)),
    clip && timer && h('hr'),
    timer && h('span', { class: 'menu-label' }, 'Herunterfahren in'),
    timer && h('div', { class: 'menu-row' }, [[15, '15 Min.'], [30, '30 Min.'], [60, '1 Std.'], [120, '2 Std.']].map(([min, text]) =>
      h('button', { type: 'button', class: 'btn small', onclick: () => { menu.classList.remove('open'); setTimer(pc, min); } }, text))),
    timer && pcTimers.has(pc.id) && item('fa-ban', 'Timer abbrechen', () => setTimer(pc, 0)),
  );
  const btn = h('button', {
    class: 'pc-act', type: 'button', title: 'Zwischenablage und Ausschalt-Timer', 'aria-haspopup': 'true',
    onclick: e => { e.stopPropagation(); closeMenus(menu); menu.classList.toggle('open'); },
  }, fa('fa-solid fa-ellipsis'));
  return h('span', { class: 'menu-wrap' }, btn, menu);
}

function closeMenus(except) {
  document.querySelectorAll('.pc-menu.open').forEach(m => m !== except && m.classList.remove('open'));
}

async function setTimer(pc, minutes) {
  try {
    await sendAction(pc, ACTIONS.timer.build(String(minutes)));
    toast(minutes ? `${pc.name} fährt in ${minutes} Min. herunter.` : `Timer auf ${pc.name} abgebrochen.`);
  } catch (err) {
    toast(`${pc.name}: ${err.message}`, true);
  }
}

// Deine Zwischenablage an den PC: ein Bild als Bild, sonst Text. Chrome fragt beim ersten Mal nach.
async function sendClipboard(pc) {
  try {
    const [item] = await navigator.clipboard.read();
    const imageType = item?.types.find(t => t.startsWith('image/'));
    if (imageType) {
      const blob = await item.getType(imageType);
      await callBridge(pc.url, { op: 'clipImage', token: pc.token, blob: new Blob([await blob.arrayBuffer()], { type: blob.type }) }, 30_000);
      return toast(`Bild → Zwischenablage von ${pc.name}`);
    }
    if (item?.types.includes('text/plain')) {
      const text = await (await item.getType('text/plain')).text();
      if (text) {
        await callBridge(pc.url, { op: 'clipText', token: pc.token, text });
        return toast(`Text → Zwischenablage von ${pc.name}`);
      }
    }
    toast('Deine Zwischenablage ist leer.', true);
  } catch (err) {
    toast(err.name === 'NotAllowedError' ? 'Chrome hat den Zugriff auf deine Zwischenablage nicht erlaubt.' : `${pc.name}: ${err.message}`, true);
  }
}

async function fetchClipboard(pc) {
  try {
    const clip = await callBridge(pc.url, { op: 'getClip', token: pc.token });
    if (clip.text) {
      await navigator.clipboard.writeText(clip.text);
      toast(`Text aus der Zwischenablage von ${pc.name} kopiert.`);
    } else if (clip.image) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([clip.image], { type: 'image/png' }) })]);
      toast(`Bild aus der Zwischenablage von ${pc.name} kopiert.`);
    } else {
      toast(`Die Zwischenablage von ${pc.name} ist leer.`);
    }
  } catch (err) {
    toast(`${pc.name}: ${err.message}`, true);
  }
}

// ---------- Live-Anzeige: Auslastung, Musik, Vorschau ----------
const TIMER_TEXT = { shutdown: 'Aus in', sleep: 'Ruhezustand in', displayOff: 'Bildschirm aus in' };
const mmss = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// Geplanter Ausschalt-Timer mit Countdown; tick() zählt jede Sekunde weiter.
export function paintTimer(pc) {
  const el = document.querySelector(`.pc-timer[data-pc="${pc.id}"]`);
  if (!el) return;
  const t = pcTimers.get(pc.id);
  if (!t) return void el.replaceChildren();
  const left = Math.max(0, Math.round(t.remaining - (Date.now() - t.at) / 1000));
  const text = `${TIMER_TEXT[t.action] ?? TIMER_TEXT.shutdown} ${left >= 3600 ? Math.floor(left / 3600) + ':' + mmss(left % 3600).padStart(5, '0') : mmss(left)}`;
  const label = el.querySelector('.txt');
  if (label) return void (label.textContent = text);
  el.title = 'Ausschalt-Timer';
  el.replaceChildren(fa('fa-solid fa-power-off'), h('span', { class: 'txt' }, text),
    h('button', { type: 'button', title: 'Timer abbrechen', onclick: () => setTimer(pc, 0) }, fa('fa-solid fa-xmark')));
}

// Ein Wert mit Balken im Hintergrund; alert (Standard: über 85 %) färbt ihn rot.
function meter(icon, label, percent, title, alert = percent > 85) {
  const el = h('span', { class: 'meter' + (alert ? ' high' : ''), title }, fa('fa-solid ' + icon), label);
  el.style.setProperty('--v', Math.max(0, Math.min(100, percent)) + '%');
  return el;
}

export function paintStats(el, st) {
  if (!el) return;
  if (!st || !state.design.pcStats) return void el.replaceChildren();
  const temp = t => (t != null ? `, ${t} °C` : '');
  const gb = mb => (mb / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 });
  el.replaceChildren(...[
    st.cpuLoad != null && meter('fa-microchip', `CPU ${st.cpuLoad} %`, st.cpuLoad, `Prozessor${temp(st.cpuTemperature)}`),
    st.memoryTotalMb > 0 && meter('fa-memory', `RAM ${Math.round(st.memoryUsedMb / st.memoryTotalMb * 100)} %`,
      st.memoryUsedMb / st.memoryTotalMb * 100, `Arbeitsspeicher: ${gb(st.memoryUsedMb)} von ${gb(st.memoryTotalMb)} GB`),
    st.gpuLoad != null && meter('fa-gauge-high', `GPU ${st.gpuLoad} %`, st.gpuLoad, `Grafikkarte${temp(st.gpuTemperature)}`),
    // Akku: rot erst, wenn er fast leer ist und nicht lädt
    st.batteryLevel != null && meter(
      st.batteryCharging ? 'fa-plug-circle-bolt'
        : ['fa-battery-empty', 'fa-battery-quarter', 'fa-battery-half', 'fa-battery-three-quarters', 'fa-battery-full'][Math.round(st.batteryLevel / 25)],
      `Akku ${st.batteryLevel} %`, st.batteryLevel, st.batteryCharging ? 'Akku, lädt' : 'Akku',
      st.batteryLevel <= 20 && !st.batteryCharging),
  ].filter(Boolean));
}

// Was gerade auf dem PC läuft, mit Cover und Zurück/Pause/Weiter. Baut nur neu, wenn sich Titel,
// Status oder Cover ändern; die Zeitleiste (jede Sekunde) wird nur verschoben.
export function paintMedia(pc) {
  const el = document.querySelector(`.pc-media[data-pc="${pc.id}"]`);
  if (!el) return;
  const m = pcMedia.get(pc.id);
  if (!m?.title || !state.design.pcMedia) {
    delete el.dataset.key;
    return void el.replaceChildren();
  }
  const cover = pcCovers.get(pc.id);
  const key = [m.title, m.artist, m.playing, m.muted, m.volume != null, m.canSeek, cover?.url].join('|');
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    const control = (icon, action, title) => h('button', {
      class: 'iconbtn small', type: 'button', title,
      onclick: async e => {
        const b = e.currentTarget;
        b.classList.add('busy');
        try { await sendAction(pc, ACTIONS[action].build()); } catch (err) { toast(`${pc.name}: ${err.message}`, true); }
        b.classList.remove('busy');
      },
    }, fa('fa-solid ' + icon));
    el.replaceChildren(
      cover ? h('img', { class: 'cover', src: cover.url, alt: '' }) : h('span', { class: 'cover' }, fa('fa-solid fa-music')),
      h('span', { class: 'track', title: [m.title, m.artist].filter(Boolean).join(' – ') },
        h('b', {}, m.title), m.artist && h('small', {}, m.artist)),
      h('span', { class: 'ctl' },
        control('fa-backward-step', 'prev', 'Vorheriger Titel'),
        control(m.playing ? 'fa-pause' : 'fa-play', 'playPause', m.playing ? 'Pause' : 'Abspielen'),
        control('fa-forward-step', 'next', 'Nächster Titel')),
      m.volume != null && h('span', { class: 'volume' },
        control(m.muted ? 'fa-volume-xmark' : 'fa-volume-high', 'mute', m.muted ? 'Ton an' : 'Stumm'),
        h('input', {
          type: 'range', min: 0, max: 100, 'aria-label': 'Lautstärke', title: 'Lautstärke',
          oninput: e => setVolume(pc, Number(e.target.value)),
        })),
      h('span', { class: 'bar' + (m.canSeek ? ' seek' : ''), onclick: e => seek(pc, e) }),
    );
  }
  // Regler nicht unter der Maus wegziehen, solange er bedient wird
  const vol = el.querySelector('.volume input');
  if (vol && document.activeElement !== vol) vol.value = m.volume;
  if (vol) vol.title = `Lautstärke ${m.volume} %`;
  const bar = el.querySelector('.bar');
  bar.hidden = !(m.duration > 0);
  bar.style.setProperty('--p', m.duration > 0 ? Math.min(100, (m.position ?? 0) / m.duration * 100) + '%' : '0%');
  bar.title = m.duration > 0 ? `${mmss(m.position ?? 0)} / ${mmss(m.duration)}` : '';
}

// Lautstärke beim Ziehen: höchstens alle 120 ms ein Befehl, der letzte Wert kommt immer an.
const volumeTimers = new Map();
function setVolume(pc, volume) {
  clearTimeout(volumeTimers.get(pc.id));
  volumeTimers.set(pc.id, setTimeout(() => {
    sendAction(pc, ACTIONS.volume.build(String(volume))).catch(err => toast(`${pc.name}: ${err.message}`, true));
  }, 120));
}

// Klick auf die Zeitleiste spult dorthin, wenn die App das kann (canSeek).
function seek(pc, e) {
  const m = pcMedia.get(pc.id);
  if (!m?.canSeek || !(m.duration > 0)) return;
  const r = e.currentTarget.getBoundingClientRect();
  const position = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * m.duration);
  sendAction(pc, { type: 'mediaSeek', position }).catch(err => toast(`${pc.name}: ${err.message}`, true));
}

async function loadCover(pc, coverId) {
  const old = pcCovers.get(pc.id);
  if (old?.id === coverId) return;
  pcCovers.set(pc.id, { id: coverId, url: null }); // gegen doppeltes Laden
  let url = null;
  try {
    const cover = coverId && await callBridge(pc.url, { op: 'cover', token: pc.token });
    if (cover) url = URL.createObjectURL(new Blob([cover.data], { type: cover.type }));
  } catch { /* ohne Cover */ }
  if (old?.url) URL.revokeObjectURL(old.url);
  pcCovers.set(pc.id, { id: coverId, url });
  paintMedia(pc);
}

// ---------- Dateien an einen PC ----------
// Landet auf dem PC im YFRemote-Empfangsordner (Standard: Dokumente\YFRemote).
const MAX_UPLOAD = 2 * 1024 ** 3; // Grenze von YFRemote (FileTransfer:MaxFileSizeBytes)

export function pickFiles(pc) {
  const input = h('input', { type: 'file', multiple: true });
  input.addEventListener('change', () => sendFiles(pc, [...input.files]));
  input.click();
}

export function dropFiles(card, pc) {
  if (!pc.token || ui.editing || !state.design.pcFiles) return;
  card.dataset.drop = `Loslassen: an ${pc.name} schicken`;
  const hasFiles = e => e.dataTransfer?.types.includes('Files');
  card.addEventListener('dragover', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    card.classList.add('drop');
  });
  card.addEventListener('dragleave', e => { if (!card.contains(e.relatedTarget)) card.classList.remove('drop'); });
  card.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    card.classList.remove('drop');
    sendFiles(pc, [...e.dataTransfer.files]);
  });
}

async function sendFiles(pc, files) {
  for (const file of files) {
    if (file.size > MAX_UPLOAD) { toast(`${file.name} ist größer als 2 GB.`, true); continue; }
    const key = uid();
    const row = h('div', { class: 'upload' }, fa('fa-solid fa-file-arrow-up'), h('span', { class: 'name' }, file.name),
      h('span', { class: 'pct' }, '0 %'));
    const slot = () => document.querySelector(`.pc-uploads[data-pc="${pc.id}"]`);
    slot()?.append(row);
    const onProgress = e => {
      if (e.data?.upload !== key) return;
      const pct = e.data.total ? Math.round(e.data.loaded / e.data.total * 100) : 0;
      row.style.setProperty('--p', pct + '%');
      row.querySelector('.pct').textContent = pct + ' %';
    };
    addEventListener('message', onProgress);
    try {
      // Eine Datei von der Festplatte darf der PC-Frame (eigener Prozess) nicht lesen, der Upload bricht
      // sonst mit einem Netzwerkfehler ab. Eine Kopie im Speicher darf er.
      // ponytail: ganze Datei im RAM (bis 2 GB); bei Bedarf in Stücken lesen und streamen.
      const copy = new File([await file.arrayBuffer()], file.name, { type: file.type });
      const saved = await callBridge(pc.url, { op: 'upload', token: pc.token, file: copy, key }, 3600_000);
      toast(`${saved} → ${pc.name}`);
    } catch (err) {
      toast(`${file.name}: ${err.message}`, true);
    } finally {
      removeEventListener('message', onProgress);
      row.remove();
    }
  }
}

// Vorschaubild beim Überfahren von „Bildschirm“: kurz warten (nicht bei jedem Vorbeifahren), dann
// etwa jede Sekunde ein neues Standbild, solange die Maus darauf bleibt. Bewusst nicht dauerhaft:
// YFRemote zeigt am PC an, dass jemand den Bildschirm ansieht.
export function previewOnHover(btn, card, pc) {
  let timer = null, pop = null;
  const stop = () => {
    clearTimeout(timer);
    pop?.remove();
    pop = null;
  };
  btn.addEventListener('mouseleave', stop);
  btn.addEventListener('click', stop);
  btn.addEventListener('mouseenter', () => {
    if (!pc.token || ui.editing || !state.design.pcPreview) return;
    timer = setTimeout(async function frame() {
      if (!pop) card.append(pop = h('div', { class: 'pc-preview' }, h('span', { class: 'msg' }, 'Bild wird geladen…')));
      const mine = pop;
      try {
        const buf = await callBridge(pc.url, { op: 'screen', token: pc.token, width: 640 }, 6000);
        if (pop !== mine) return;
        const img = mine.querySelector('img') ?? h('img', { alt: 'Bildschirm von ' + pc.name });
        const url = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
        img.onload = () => URL.revokeObjectURL(url);
        img.src = url;
        if (!img.isConnected) mine.replaceChildren(img);
      } catch (err) {
        if (pop !== mine) return;
        mine.replaceChildren(h('span', { class: 'msg' }, err.message));
      }
      if (pop === mine) timer = setTimeout(frame, 1000);
    }, 350);
  });
}

export function initYfremote() {
  document.addEventListener('click', e => { if (!e.target.closest('.pc-menu')) closeMenus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });

  addEventListener('message', e => {
    if (!e.data?.yfstart || !('push' in e.data)) return;
    const pc = state.pcs.find(p => new URL(p.url).origin === e.origin);
    if (!pc) return;
    const m = e.data.push;
    if (!m) { // Verbindung zu
      pcStats.delete(pc.id);
      pcMedia.delete(pc.id);
      pcTimers.delete(pc.id);
    } else if (m.type === 'shutdownTimer') {
      if (m.remainingSeconds == null) pcTimers.delete(pc.id);
      else pcTimers.set(pc.id, { remaining: m.remainingSeconds, action: m.action, at: Date.now() });
    } else if (m.type === 'systemStats') {
      pcStats.set(pc.id, m);
    } else if (m.type === 'media') {
      pcMedia.set(pc.id, m);
      if (m.title) loadCover(pc, m.coverId ?? null);
    }
    paintStats(document.querySelector(`.pc-stats[data-pc="${pc.id}"]`), pcStats.get(pc.id));
    paintMedia(pc);
    paintTimer(pc);
  });

  // Unsichtbarer Tab: Verbindung schließen, damit die PCs nicht umsonst messen. Wieder sichtbar: checkHealth verbindet neu.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return void checkHealth();
    for (const pc of state.pcs) if (bridges.has(pc.url)) callBridge(pc.url, { op: 'unwatch' }).catch(() => {});
  });
}

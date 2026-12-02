import { initBackup } from './js/backup.js';
import { $, h, toast } from './js/dom.js';
import { initEditors, openGroupEditor, openPcEditor, openTileEditor } from './js/editors.js';
import { initSearch } from './js/search.js';
import { initSettings } from './js/settings.js';
import { applyDesign, hasExt, initSync, load, smooth, state, storage, ui } from './js/state.js';
import { initTiles, render } from './js/tiles.js';
import { initWeather, renderWeather } from './js/weather.js';
import { checkHealth, initYfremote, paintTimer, pcTimers } from './js/yfremote.js';

// ---------- Uhr ----------
function greeting(hour) {
  return hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 17 ? 'Guten Tag' : hour < 23 ? 'Guten Abend' : 'Gute Nacht';
}

function tick() {
  const now = new Date();
  const { greeting: show, name } = state.design;
  const g = $('#greeting');
  g.hidden = !show;
  g.textContent = show ? greeting(now.getHours()) + (name.trim() ? ', ' + name.trim() : '') : '';
  for (const pc of state.pcs) if (pcTimers.has(pc.id)) paintTimer(pc);
  $('#clock').replaceChildren(
    now.toLocaleTimeString('de-DE', {
      hour: state.design.clock12 ? 'numeric' : '2-digit', minute: '2-digit', second: state.design.seconds ? '2-digit' : undefined,
      hour12: state.design.clock12,
    }),
    state.design.date && h('small', {}, now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
  );
}

// ---------- Update-Hinweis ----------
// YFStart wird per git verteilt. Liegt auf GitHub eine höhere Version im Manifest, zeigt die Seite
// einen Hinweis. Höchstens alle 6 Stunden nachsehen, nicht bei jedem neuen Tab.
const MANIFEST_URL = 'https://raw.githubusercontent.com/YannikFroehlich/YFStart/main/manifest.json';

const isNewer = (a, b) => {
  const [x, y] = [a, b].map(v => String(v).split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
};

async function checkForUpdate() {
  if (!hasExt) return;
  const current = chrome.runtime.getManifest().version;
  let { updateCheck } = await storage.get(['updateCheck']);
  if (!updateCheck || Date.now() - updateCheck.at > 6 * 3600_000) {
    try {
      const res = await fetch(MANIFEST_URL, { cache: 'no-store' });
      updateCheck = { at: Date.now(), latest: (await res.json()).version };
      await storage.set({ updateCheck });
    } catch { return; /* offline */ }
  }
  if (!isNewer(updateCheck.latest, current)) return;
  const box = $('#update');
  box.replaceChildren(
    h('span', {}, `Update ${updateCheck.latest} verfügbar: im YFStart-Ordner `, h('code', {}, 'git pull'), ' ausführen, dann'),
    h('button', { class: 'btn small', type: 'button', onclick: () => chrome.runtime.reload() }, 'Neu laden'),
  );
  box.hidden = false;
}

// ---------- Initialisierung ----------
function setEditing(on) { smooth(() => { ui.editing = on; render(); }); }

$('#editBtn').addEventListener('click', () => setEditing(!ui.editing));
$('#doneBtn').addEventListener('click', () => setEditing(false));
$('#addShortcut').addEventListener('click', () => openTileEditor('link', state.shortcuts, -1));
$('#addPc').addEventListener('click', () => openPcEditor(-1));

// Abbrechen-Buttons sind type="button", damit Enter im Formular speichert statt abbricht.
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

initTiles({ openTileEditor, openPcEditor, openGroupEditor });
initEditors();
initSettings(tick);
initSearch();
initWeather();
initBackup();
initYfremote();
initSync(() => {
  smooth(() => { applyDesign(state.design); render(); });
  renderWeather();
});

// ---------- Start ----------
document.querySelectorAll('#editbar .btn').forEach((b, n) => b.style.setProperty('--n', n));
tick();
setInterval(tick, 1000);
load().then(() => {
  render();
  tick();
  setTimeout(() => document.body.classList.remove('intro'), 1500); // Einblenden nur beim Öffnen
  setInterval(checkHealth, 30_000);
  renderWeather();
  setInterval(renderWeather, 15 * 60_000);
  checkForUpdate();
  // Neue Installation (oder neue Extension-ID nach dem Update auf feste ID): zeigen, wie die Daten zurückkommen.
  if (ui.firstRun) toast('Neu hier? Eigene Daten über ⚙ → Importieren holen oder in ⚙ → Einstellungen Sync einschalten.', false, 9000);
});

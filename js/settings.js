import { DEFAULT_DESIGN, SEGS, SWITCHES, THEMES, TOGGLES } from './constants.js';
import { $, h, shrinkImage, toast } from './dom.js';
import { applyDesign, save, setSync, smooth, state, ui } from './state.js';
import { render } from './tiles.js';

// ---------- Design-Dialog ----------
// Jede Änderung wirkt sofort als Vorschau. Abbrechen (auch Esc) stellt den Stand von vorher wieder her.
export function initSettings(tick) {
  const designDlg = $('#designDlg');
  const df = $('#designForm');
  let designBefore = null;

  function syncDesignForm() {
    const d = state.design;
    $('#themes').querySelectorAll('.theme-card').forEach(c => c.setAttribute('aria-pressed', c.dataset.theme === d.theme));
    df.ownAccent.checked = !!d.accent;
    df.accent.disabled = !d.accent;
    df.accent.value = d.accent || getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#1a73e8';
    df.bgDim.value = d.bgDim;
    df.bgBlur.value = d.bgBlur;
    df.bgDim.disabled = df.bgBlur.disabled = !d.bgImage;
    $('#bgClear').disabled = !d.bgImage;
    for (const [seg, key] of SEGS) {
      $(seg).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.value === d[key]));
    }
    for (const key of SWITCHES) df[key].checked = d[key];
    df.name.value = d.name;
    df.name.disabled = !d.greeting;
    df.seconds.disabled = df.date.disabled = df.clock12.disabled = d.clock === 'off';
    df.sync.checked = ui.syncOn;
  }

  function changeDesign(patch) {
    Object.assign(state.design, patch);
    // Design, Größe und Form blenden weich über; Regler (Abdunkeln, Farbe) sofort, sonst ruckelt das Ziehen.
    const instant = 'bgDim' in patch || 'bgBlur' in patch || 'accent' in patch;
    (instant ? f => f() : smooth)(() => {
      applyDesign(state.design);
      // Shortcuts übernehmen die neue Öffnen-Einstellung, PC-Karten die ein- und ausgeblendeten Teile
      if ('openIn' in patch || TOGGLES.some(k => k in patch)) render();
    });
    syncDesignForm();
    tick();
  }

  $('#themes').append(...THEMES.map(([id, name, preview, colors]) => h('button', {
    type: 'button', class: 'theme-card', 'data-theme': id, onclick: () => changeDesign({ theme: id }),
  }, h('span', { class: 'sw', style: `background:${preview}` }, colors.map(c => h('span', { style: `background:${c}` }))),
    h('span', { class: 'nm' }, name))));

  for (const [seg, key] of SEGS) {
    $(seg).addEventListener('click', e => {
      const b = e.target.closest('button[data-value]');
      if (b) changeDesign({ [key]: b.dataset.value });
    });
  }
  df.ownAccent.addEventListener('change', () => changeDesign({ accent: df.ownAccent.checked ? df.accent.value : null }));
  df.accent.addEventListener('input', () => changeDesign({ accent: df.accent.value }));
  df.bgDim.addEventListener('input', () => changeDesign({ bgDim: Number(df.bgDim.value) }));
  df.bgBlur.addEventListener('input', () => changeDesign({ bgBlur: Number(df.bgBlur.value) }));
  for (const key of SWITCHES) df[key].addEventListener('change', () => changeDesign({ [key]: df[key].checked }));
  df.name.addEventListener('input', () => { Object.assign(state.design, { name: df.name.value }); tick(); });
  $('#bgUpload').addEventListener('click', () => $('#bgFile').click());
  $('#bgFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      changeDesign({ bgImage: await shrinkImage(file, 2560, 'image/jpeg', 0.85) });
    } catch {
      toast('Bild konnte nicht gelesen werden.', true);
    }
  });
  $('#bgClear').addEventListener('click', () => changeDesign({ bgImage: null }));
  $('#designReset').addEventListener('click', () => changeDesign({ ...DEFAULT_DESIGN }));

  // Bereiche im Einstellungs-Dialog; der zuletzt offene kommt beim nächsten Mal wieder.
  const setNav = designDlg.querySelector('.set-nav');
  function showSettingsTab(tab) {
    if (!designDlg.querySelector(`.set-pane[data-pane="${tab}"]`)) tab = 'look';
    setNav.querySelectorAll('[role=tab]').forEach(b => {
      b.setAttribute('aria-selected', b.dataset.tab === tab);
      b.tabIndex = b.dataset.tab === tab ? 0 : -1; // Tab-Taste springt nur zum gewählten Bereich, Pfeile wechseln
    });
    setNav.querySelector('[aria-selected="true"]').scrollIntoView({ block: 'nearest', inline: 'center' }); // schmale Ansicht
    designDlg.querySelectorAll('.set-pane').forEach(p => (p.hidden = p.dataset.pane !== tab));
    try { localStorage.setItem('yfstart.settingsTab', tab); } catch { /* egal */ }
  }
  setNav.addEventListener('click', e => {
    const b = e.target.closest('[role=tab]');
    if (b) showSettingsTab(b.dataset.tab);
  });
  setNav.addEventListener('keydown', e => { // Pfeiltasten wechseln den Bereich
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const tabs = [...setNav.querySelectorAll('[role=tab]')];
    const i = tabs.indexOf(document.activeElement);
    const next = tabs[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    next.focus();
    showSettingsTab(next.dataset.tab);
  });

  $('#designBtn').addEventListener('click', () => {
    designBefore = structuredClone(state.design);
    syncDesignForm();
    let tab = 'look';
    try { tab = localStorage.getItem('yfstart.settingsTab') || tab; } catch { /* egal */ }
    showSettingsTab(tab);
    designDlg.showModal();
    const selected = setNav.querySelector('[aria-selected="true"]');
    selected.focus();
    selected.scrollIntoView({ block: 'nearest', inline: 'center' }); // erst jetzt sichtbar, also erst jetzt scrollbar
  });
  $('#designCancel').addEventListener('click', () => designDlg.close());
  designDlg.addEventListener('close', () => {
    if (designDlg.returnValue === 'ok') {
      save();
      if (df.sync.checked !== ui.syncOn) setSync(df.sync.checked);
    } else {
      state.design = designBefore;
      applyDesign(state.design);
      render();
      tick();
    }
    designDlg.returnValue = '';
  });
}

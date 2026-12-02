import { ACTIONS, STEP_OPTIONS, stepAction } from './constants.js';
import { $, fa, h, normalizeLink, normalizePcUrl, shrinkImage, toast, uid } from './dom.js';
import { BRAND_COLORS, loadFaIcons, renderFaGrid, renderFaSuggestions } from './fa-picker.js';
import { save, smooth, state } from './state.js';
import { render, tileEl } from './tiles.js';
import { callBridge } from './yfremote.js';

// ---------- Kachel-Editor ----------
const tileDlg = $('#tileDlg');
const tf = $('#tileForm');
// { kind, list, index, mode: 'auto'|'fa'|'text'|'image', faIcon, image, steps }
let tileCtx = null;

// Schritte eines Ablaufs: je Zeile Aktion, ggf. Wert, Entfernen.
const EXAMPLE_STEPS = [{ action: 'volume', param: '30' }, { action: 'wait', param: '1' }, { action: 'screen', param: '' }];

function tileFromForm() {
  const { mode, faIcon, image } = tileCtx;
  return {
    label: tf.label.value.trim(),
    url: normalizeLink(tf.url.value) || tf.url.value.trim(),
    action: tf.action.value,
    param: tf.param.value,
    confirm: tf.confirm.checked,
    icon: mode === 'fa' && faIcon ? 'fa:' + faIcon
      : mode === 'text' ? tf.iconText.value.trim()
      : mode === 'image' && !image ? tf.iconUrl.value.trim()
      : '',
    image: mode === 'image' ? image : null,
    imageFill: tf.imageFill.checked,
    color: tf.color.value,
    fg: tf.fg.value,
    autoFg: tf.autoFg.checked,
    openIn: tf.openIn.value,
    steps: tf.action.value === 'sequence' ? structuredClone(tileCtx.steps) : undefined,
  };
}

function renderSteps() {
  $('#stepList').replaceChildren(...tileCtx.steps.map((step, i) => {
    const def = stepAction(step.action);
    const select = h('select', { 'aria-label': `Schritt ${i + 1}` }, STEP_OPTIONS.map(([k, a]) => h('option', { value: k }, a.name)));
    select.value = step.action;
    select.addEventListener('change', () => { step.action = select.value; step.param = ''; renderSteps(); });
    const param = def?.param && h('input', { value: step.param ?? '', placeholder: def.param, 'aria-label': def.param, title: def.param });
    param?.addEventListener('input', () => (step.param = param.value));
    return h('div', { class: 'step' }, h('span', { class: 'n' }, `${i + 1}.`), select, param || h('span', { class: 'spacer' }),
      h('button', {
        type: 'button', class: 'iconbtn small', title: 'Schritt entfernen',
        onclick: () => { tileCtx.steps.splice(i, 1); renderSteps(); },
      }, fa('fa-solid fa-xmark')));
  }));
}

function faContext() {
  const { kind, faIcon } = tileCtx;
  const url = kind === 'link' ? tf.url.value : tf.action.value === 'openUrl' ? tf.param.value : '';
  return { kind, url, label: tf.label.value, action: tf.action.value, faIcon };
}

function pickFa(cls) {
  tileCtx.faIcon = cls;
  const brand = cls.startsWith('fa-brands') && BRAND_COLORS[cls.slice('fa-brands fa-'.length)];
  if (brand) { tf.color.value = brand; tf.autoFg.checked = true; }
  updateTileForm();
  renderFaGrid(tileCtx.faIcon, pickFa);
}

function updateTileForm() {
  const { kind, mode } = tileCtx;
  tf.querySelectorAll('[data-kind]').forEach(el => (el.hidden = el.dataset.kind !== kind));
  const action = ACTIONS[tf.action.value];
  $('#paramRow').hidden = kind !== 'remote' || !action.param;
  $('#stepsRow').hidden = kind !== 'remote' || tf.action.value !== 'sequence';
  $('#paramLabel').textContent = action.param || '';
  tf.fg.disabled = tf.autoFg.checked;
  $('#iconModes').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  tf.querySelectorAll('[data-pane]').forEach(p => (p.hidden = p.dataset.pane !== mode));
  $('#autoModeLabel').textContent = kind === 'link' ? 'Website' : 'Automatisch';
  $('#autoHint').textContent = kind === 'link'
    ? 'Nimmt das Icon der Website (Favicon) – passt sich an, wenn die Website ihr Logo ändert.'
    : 'Nimmt das passende Symbol zur gewählten Aktion.';
  $('#preview').replaceChildren(tileEl(tileFromForm(), kind));
  if (mode === 'fa') renderFaSuggestions(faContext(), pickFa);
}

export function openTileEditor(kind, list, index, pc) {
  const isNew = index < 0;
  const t = isNew
    ? (kind === 'link'
      ? { label: '', url: '', color: '#ffffff', autoFg: true }
      : { label: '', action: 'lock', param: '', color: '#2b5cd6', autoFg: true })
    : list[index];
  const icon = (t.icon || '').trim();
  const mode = icon.startsWith('fa:') ? 'fa'
    : t.image || /^(https?:|data:image\/)/i.test(icon) ? 'image'
    : icon ? 'text' : 'auto';
  tileCtx = {
    kind, list, index, mode, faIcon: mode === 'fa' ? icon.slice(3) : null, image: t.image || null,
    steps: structuredClone(t.steps ?? []),
  };
  $('#tileTitle').textContent = (isNew ? 'Neuer ' : '') + (kind === 'link' ? 'Shortcut' : `Button für ${pc.name}`);
  tf.label.value = t.label || '';
  tf.url.value = t.url || '';
  tf.action.value = t.action || 'lock';
  tf.param.value = t.param || '';
  tf.confirm.checked = !!(t.confirm ?? ACTIONS[tf.action.value].confirm);
  tf.iconText.value = mode === 'text' ? icon : '';
  tf.iconUrl.value = mode === 'image' && !t.image ? icon : '';
  tf.imageFill.checked = !!t.imageFill;
  tf.color.value = t.color || '#ffffff';
  tf.fg.value = t.fg || '#ffffff';
  tf.autoFg.checked = t.autoFg !== false;
  tf.openIn.value = t.openIn || '';
  // Bereich: Hauptbereich oder eine der Gruppen; beim Speichern wird die Verknüpfung dorthin verschoben.
  tf.group.replaceChildren(h('option', { value: '' }, 'Hauptbereich'),
    ...state.groups.map(g => h('option', { value: g.id }, `${g.name} (${g.side === 'left' ? 'links' : 'rechts'})`)));
  tf.group.value = state.groups.find(g => g.shortcuts === list)?.id ?? '';
  $('#faSearch').value = '';
  $('#tileDelete').hidden = isNew;
  renderSteps();
  updateTileForm();
  tileDlg.showModal();
  tf.label.focus();
  loadFaIcons().then(() => { if (tileCtx.mode === 'fa') { renderFaSuggestions(faContext(), pickFa); renderFaGrid(tileCtx.faIcon, pickFa); } });
}

// ---------- PC-Editor ----------
const pcDlg = $('#pcDlg');
const pf = $('#pcForm');
let pcCtx = null; // { index, draft }

function setPairStatus(text) { $('#pairStatus').textContent = text; }

export function openPcEditor(index) {
  const draft = index >= 0 ? { ...state.pcs[index] } : { id: uid(), name: '', url: '', token: null, buttons: [] };
  pcCtx = { index, draft };
  pf.name.value = draft.name;
  pf.url.value = draft.url;
  pf.pin.value = '';
  $('#pcDelete').hidden = index < 0;
  setPairStatus(draft.token ? 'Gekoppelt ✓ – eine PIN ist nur zum erneuten Koppeln nötig.' : 'Noch nicht gekoppelt.');
  pcDlg.showModal();
  pf.name.focus();
}

// ---------- Gruppen-Dialog ----------
const groupDlg = $('#groupDlg');
const gf = $('#groupForm');
let groupCtx = null; // { group (null = neu), side }

function syncSideSeg() {
  $('#sideSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.value === groupCtx.side));
}

export function openGroupEditor(group) {
  groupCtx = { group, side: group?.side ?? 'right' };
  $('#groupTitle').textContent = group ? 'Gruppe bearbeiten' : 'Neue Gruppe';
  gf.name.value = group?.name ?? '';
  $('#groupDelete').hidden = !group;
  syncSideSeg();
  groupDlg.showModal();
  gf.name.focus();
}

export function initEditors() {
  // Kachel-Editor
  tf.action.append(...Object.entries(ACTIONS).map(([k, a]) => h('option', { value: k }, a.name)));

  $('#addStep').addEventListener('click', () => {
    tileCtx.steps.push({ action: 'wait', param: '1' });
    renderSteps();
  });

  tf.addEventListener('input', e => { if (e.target.id !== 'faSearch') updateTileForm(); });
  tf.action.addEventListener('change', () => {
    tf.confirm.checked = !!ACTIONS[tf.action.value].confirm;
    tf.param.value = '';
    if (tf.action.value === 'sequence' && !tileCtx.steps.length) tileCtx.steps = structuredClone(EXAMPLE_STEPS);
    renderSteps();
    updateTileForm();
  });
  $('#iconModes').addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    tileCtx.mode = b.dataset.mode;
    updateTileForm();
    if (tileCtx.mode === 'fa') loadFaIcons().then(() => { renderFaSuggestions(faContext(), pickFa); renderFaGrid(tileCtx.faIcon, pickFa); });
  });
  tf.iconUrl.addEventListener('input', () => { tileCtx.image = null; });
  $('#iconUpload').addEventListener('click', () => $('#iconFile').click());
  $('#iconFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      tileCtx.image = await shrinkImage(file, 128, 'image/png');
      tf.iconUrl.value = '';
      updateTileForm();
    } catch {
      toast('Bild konnte nicht gelesen werden.', true);
    }
  });
  $('#faSearch').addEventListener('input', () => renderFaGrid(tileCtx.faIcon, pickFa));

  tf.addEventListener('submit', e => {
    if (e.submitter?.value !== 'ok') return;
    const t = tileFromForm();
    const { kind, list, index } = tileCtx;
    if (kind === 'link') {
      t.url = normalizeLink(tf.url.value);
      if (!t.url) { e.preventDefault(); return toast('Bitte eine gültige URL angeben.', true); }
      if (!t.label) t.label = new URL(t.url).hostname.replace(/^www\./, '');
      delete t.action; delete t.param; delete t.confirm;
    } else {
      try {
        if (t.action !== 'sequence') ACTIONS[t.action].build(t.param);
        else if (!t.steps.length) throw new Error('Ein Ablauf braucht mindestens einen Schritt.');
        else t.steps.forEach((step, i) => {
          try { stepAction(step.action).build(step.param ?? ''); } catch (err) { throw new Error(`Schritt ${i + 1}: ${err.message}`); }
        });
      } catch (err) { e.preventDefault(); return toast(err.message, true); }
      if (!t.label) t.label = ACTIONS[t.action].name;
      delete t.url; delete t.openIn;
    }
    const target = kind === 'link' ? (state.groups.find(g => g.id === tf.group.value)?.shortcuts ?? state.shortcuts) : list;
    const item = index < 0 ? { id: uid(), ...t } : { ...list[index], ...t };
    if (target === list && index >= 0) list[index] = item;
    else {
      if (index >= 0) list.splice(index, 1);
      target.push(item);
    }
    save();
    smooth(render);
  });

  $('#tileDelete').addEventListener('click', () => {
    const { list, index } = tileCtx;
    if (!confirm(`„${list[index].label}“ löschen?`)) return;
    list.splice(index, 1);
    tileDlg.close();
    save();
    smooth(render);
  });

  // PC-Editor
  $('#pairBtn').addEventListener('click', async () => {
    const url = normalizePcUrl(pf.url.value);
    const pin = pf.pin.value.trim();
    if (!url) return setPairStatus('Bitte zuerst eine gültige Adresse eingeben.');
    if (!/^\d{6}$/.test(pin)) return setPairStatus('Die PIN hat 6 Ziffern (YFRemote-Tray → PIN).');
    pf.url.value = url;
    setPairStatus('Kopple…');
    try {
      const { status, text } = await callBridge(url, { op: 'pair', pin, deviceName: 'YFStart (Chrome)' });
      let body = null;
      try { body = JSON.parse(text); } catch { /* kein JSON, z. B. "Origin not allowed." */ }
      if (body?.success && body.token) {
        pcCtx.draft.token = body.token;
        pcCtx.draft.url = url;
        pf.pin.value = '';
        setPairStatus('Gekoppelt ✓ – jetzt speichern.');
      } else {
        setPairStatus('Koppeln fehlgeschlagen: ' + (body?.error || text || `HTTP ${status}`));
      }
    } catch (err) {
      if (!err.caUrl) return setPairStatus(err.message);
      // HTTPS klappt meist nur am Zertifikat. HTTP auf Port 5050 läuft bei YFRemote immer mit und braucht keins.
      setPairStatus('Über HTTPS nicht erreichbar – meist vertraut Chrome dem Zertifikat von YFRemote noch nicht. ');
      $('#pairStatus').append(
        h('button', {
          type: 'button', class: 'btn',
          onclick: () => { pf.url.value = `http://${new URL(url).hostname}:5050`; $('#pairBtn').click(); },
        }, 'Ohne HTTPS koppeln'),
        ' Oder HTTPS einrichten: ', h('a', { href: err.caUrl, target: '_blank' }, 'Zertifikat von YFRemote laden'),
        ', öffnen, „Zertifikat installieren“ → Aktueller Benutzer → „Alle Zertifikate in folgendem Speicher speichern“ → „Vertrauenswürdige Stammzertifizierungsstellen“, dann Chrome neu starten.');
    }
  });

  pf.addEventListener('submit', e => {
    if (e.submitter?.value !== 'ok') return;
    const url = normalizePcUrl(pf.url.value);
    if (!url) { e.preventDefault(); return setPairStatus('Bitte eine gültige Adresse eingeben, z. B. 192.168.178.20:5050'); }
    const { index, draft } = pcCtx;
    if (draft.token && draft.url && draft.url !== url) draft.token = null; // anderer PC -> neu koppeln
    Object.assign(draft, { name: pf.name.value.trim(), url });
    if (index < 0) state.pcs.push(draft);
    else state.pcs[index] = draft;
    save();
    render();
  });

  $('#pcDelete').addEventListener('click', async () => {
    const { index } = pcCtx;
    const pc = state.pcs[index];
    if (!confirm(`PC „${pc.name}“ mit allen Buttons entfernen?`)) return;
    if (pc.token) {
      // Kopplung auch auf dem PC aufheben; klappt das nicht (PC aus), bleibt sie dort bis zum Ablauf bestehen.
      callBridge(pc.url, { op: 'unpair', token: pc.token }).catch(() => {});
    }
    state.pcs.splice(index, 1);
    pcDlg.close();
    await save();
    render();
  });

  // Gruppen-Dialog
  $('#addGroup').addEventListener('click', () => openGroupEditor(null));
  $('#sideSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-value]');
    if (!b) return;
    groupCtx.side = b.dataset.value;
    syncSideSeg();
  });
  gf.addEventListener('submit', e => {
    if (e.submitter?.value !== 'ok') return;
    const name = gf.name.value.trim();
    if (!name) { e.preventDefault(); return; }
    if (groupCtx.group) Object.assign(groupCtx.group, { name, side: groupCtx.side });
    else state.groups.push({ id: uid(), name, side: groupCtx.side, collapsed: false, shortcuts: [] });
    save();
    smooth(render);
  });
  $('#groupDelete').addEventListener('click', () => {
    const { group } = groupCtx;
    const n = group.shortcuts.length;
    if (!confirm(`Gruppe „${group.name}“${n ? ` mit ${n} Verknüpfung${n === 1 ? '' : 'en'}` : ''} löschen?`)) return;
    state.groups.splice(state.groups.indexOf(group), 1);
    groupDlg.close();
    save();
    smooth(render);
  });
}

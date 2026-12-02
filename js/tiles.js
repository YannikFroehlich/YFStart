import { ACTIONS } from './constants.js';
import { $, fa, h, loadFirstIcon, readableOn, siteIconCandidates, vtName } from './dom.js';
import { linkTarget, save, smooth, state, ui } from './state.js';
import {
  checkHealth, dropFiles, hideCard, moreMenu, openScreen, paintMedia, paintStats, paintTimer,
  pcStats, pickFiles, previewOnHover, runAll, runButton,
} from './yfremote.js';

let editors = { openTileEditor: () => {}, openPcEditor: () => {}, openGroupEditor: () => {} };
export function initTiles(handlers) { editors = handlers; }

// ---------- Kacheln ----------
// Icon einer Kachel (t.icon):
//   ""            automatisch: Favicon der Website bzw. Symbol der YFRemote-Aktion
//   "fa:<klassen>" Font-Awesome-Icon, z. B. "fa:fa-brands fa-youtube"
//   "https://…"   Bild-URL; ein hochgeladenes Bild steht in t.image
//   sonst         Emoji oder kurzer Text
export function paintIcon(ic, t, kind) {
  const color = t.color || '#ffffff';
  ic.style.background = color;
  ic.style.color = t.autoFg !== false ? readableOn(color) : (t.fg || '#ffffff');
  const icon = (t.icon || '').trim();
  const letter = (t.label || '?').slice(0, 1).toUpperCase();
  if (icon.startsWith('fa:')) return void ic.replaceChildren(fa(icon.slice(3)));
  const own = t.image || (/^(https?:|data:image\/)/i.test(icon) ? icon : null);
  if (own) {
    const img = h('img', { src: own, alt: '', class: t.imageFill ? 'fill' : null });
    img.addEventListener('error', () => ic.replaceChildren(letter));
    ic.replaceChildren(img);
  } else if (!icon && kind === 'link' && t.url) {
    const img = h('img', { alt: '' });
    ic.replaceChildren(img);
    loadFirstIcon(img, siteIconCandidates(t.url), () => ic.replaceChildren(letter));
  } else if (icon) {
    ic.replaceChildren(icon);
  } else {
    ic.replaceChildren(kind === 'remote' && ACTIONS[t.action] ? fa(ACTIONS[t.action].icon) : letter);
  }
}

export function tileEl(t, kind) {
  const ic = h('span', { class: 'ic' });
  paintIcon(ic, t, kind);
  const el = kind === 'link'
    ? h('a', { class: 'tile', href: t.url, title: t.url, target: linkTarget(t) })
    : h('button', { class: 'tile', type: 'button', title: ACTIONS[t.action]?.name });
  el.append(ic, h('span', { class: 'lbl' }, t.label || ''));
  return el;
}

function addTile(onclick) {
  return h('button', { class: 'tile add', type: 'button', onclick },
    h('span', { class: 'ic' }, fa('fa-solid fa-plus')), h('span', { class: 'lbl' }, 'Hinzufügen'));
}

// Drag & Drop zum Sortieren, nur im Bearbeiten-Modus.
let drag = null;
function sortable(el, list, i) {
  el.draggable = true;
  el.addEventListener('dragstart', e => { drag = { list, i }; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  el.addEventListener('dragend', () => { el.classList.remove('dragging'); drag = null; });
  el.addEventListener('dragover', e => { if (drag?.list === list) e.preventDefault(); });
  el.addEventListener('drop', e => {
    e.preventDefault();
    if (drag?.list !== list || drag.i === i) return;
    const [moved] = list.splice(drag.i, 1);
    list.splice(i, 0, moved);
    drag = null;
    save();
    smooth(render);
  });
}

function renderShortcuts() {
  const tiles = state.shortcuts.map((s, i) => {
    const el = vtName(tileEl(s, 'link'), s.id);
    el.style.setProperty('--i', i); // Reihenfolge beim Einblenden
    if (i < 9) el.title = `${s.url}  (Taste ${i + 1})`;
    if (ui.editing) {
      el.addEventListener('click', e => { e.preventDefault(); editors.openTileEditor('link', state.shortcuts, i); });
      sortable(el, state.shortcuts, i);
    }
    return el;
  });
  if (ui.editing) tiles.push(addTile(() => editors.openTileEditor('link', state.shortcuts, -1)));
  $('#shortcuts').replaceChildren(...tiles);
}

// Eigene Karte „Alle PCs“ (ab zwei gekoppelten PCs): ihre Buttons laufen auf jedem gekoppelten PC.
function allPcsCard() {
  const paired = state.pcs.filter(pc => pc.token);
  if (paired.length < 2 || (!state.allButtons.length && !ui.editing)) return null;
  const pseudo = { name: 'alle PCs' };
  const buttons = state.allButtons.map((b, i) => {
    const el = vtName(tileEl(b, 'remote'), b.id);
    if (ui.editing) {
      el.addEventListener('click', () => editors.openTileEditor('remote', state.allButtons, i, pseudo));
      sortable(el, state.allButtons, i);
    } else {
      el.addEventListener('click', () => runAll(b, el));
    }
    return el;
  });
  if (ui.editing) buttons.push(addTile(() => editors.openTileEditor('remote', state.allButtons, -1, pseudo)));
  return vtName(h('div', { class: 'pc all' },
    h('div', { class: 'pc-head' }, fa('fa-solid fa-layer-group'), h('h3', {}, 'Alle PCs'),
      h('span', { class: 'host' }, paired.map(pc => pc.name).join(', '))),
    buttons.length ? h('div', { class: 'grid' }, buttons) : h('p', { class: 'empty' }, '„Hinzufügen“: ein Button für alle PCs auf einmal.'),
  ), 'pc-all');
}

function renderPcs() {
  const cards = state.pcs.map((pc, pcIndex) => {
    const buttons = pc.buttons.map((b, i) => {
      const el = vtName(tileEl(b, 'remote'), b.id);
      el.style.setProperty('--i', state.shortcuts.length + pcIndex * 3 + i);
      if (ui.editing) {
        el.addEventListener('click', () => editors.openTileEditor('remote', pc.buttons, i, pc));
        sortable(el, pc.buttons, i);
      } else {
        el.addEventListener('click', () => runButton(pc, b, el));
      }
      return el;
    });
    if (ui.editing) buttons.push(addTile(() => editors.openTileEditor('remote', pc.buttons, -1, pc)));
    const screenBtn = h('button', {
      class: 'pc-act main', type: 'button', title: 'Bildschirm dieses PCs in YFRemote öffnen (Strg+Klick: neuer Tab)',
      onclick: e => openScreen(pc, e.ctrlKey || e.metaKey),
    }, fa('fa-solid fa-display'), 'Bildschirm');
    const card = h('div', { class: 'pc' },
      h('div', { class: 'pc-head' },
        h('span', { class: 'dot', 'data-pc': pc.id, title: 'Status wird geprüft…' }),
        h('h3', { title: pc.name }, pc.name),
        pc.url.startsWith('https:') && h('i', {
          class: 'fa-solid fa-lock secure', role: 'img', title: 'Verschlüsselt (HTTPS)', 'aria-label': 'Verschlüsselt (HTTPS)',
        }),
        h('span', { class: 'host', title: pc.url }, new URL(pc.url).host),
        h('div', { class: 'pc-actions' },
          pc.token && !ui.editing && state.design.pcFiles && h('button', {
            class: 'pc-act', type: 'button', title: 'Datei an den PC schicken (oder Dateien auf diese Karte ziehen)',
            onclick: () => pickFiles(pc),
          }, fa('fa-solid fa-file-arrow-up')),
          pc.token && !ui.editing && moreMenu(pc),
          screenBtn,
          ui.editing && h('button', { class: 'pc-act main', type: 'button', onclick: () => editors.openPcEditor(pcIndex) },
            fa('fa-solid fa-pen'), 'Bearbeiten')),
      ),
      // Zweite Zeile: Auslastung, Akku, Timer (verschwindet, wenn alles leer ist)
      h('div', { class: 'pc-meta' },
        h('div', { class: 'pc-stats', 'data-pc': pc.id }),
        h('div', { class: 'pc-timer', 'data-pc': pc.id })),
      h('div', { class: 'pc-media', 'data-pc': pc.id }),
      h('div', { class: 'pc-uploads', 'data-pc': pc.id }),
      !pc.token && h('p', { class: 'warn' }, 'Nicht gekoppelt – ⚙ → „Bearbeiten“, dann mit der PIN aus dem YFRemote-Tray koppeln.'),
      buttons.length > 0 && h('div', { class: 'grid' }, buttons), // ohne Buttons kein Hinweis; im Bearbeiten-Modus steht dort „Hinzufügen“
    );
    card.style.setProperty('--i', state.shortcuts.length + pcIndex * 3);
    card.hidden = hideCard(pc);
    vtName(card, 'pc-' + pc.id);
    previewOnHover(screenBtn, card, pc);
    dropFiles(card, pc);
    return card;
  });
  $('#pcs').replaceChildren(...[allPcsCard(), ...cards].filter(Boolean));
  for (const pc of state.pcs) { // erst jetzt im Dokument: letzte bekannte Werte wieder zeigen
    paintStats(document.querySelector(`.pc-stats[data-pc="${pc.id}"]`), pcStats.get(pc.id));
    paintMedia(pc);
    paintTimer(pc);
  }
  checkHealth();
}

// ---------- Gruppen ----------
// Eigene Verknüpfungsbereiche links und rechts neben der Mitte, als kompakte Liste.
function linkRow(s) {
  const ic = h('span', { class: 'ic' });
  paintIcon(ic, s, 'link');
  return h('a', { class: 'link-row', href: s.url, title: s.url, target: linkTarget(s) }, ic, h('span', { class: 'lbl' }, s.label || ''));
}

function groupEl(g, index) {
  const rows = g.shortcuts.map((s, i) => {
    const el = vtName(linkRow(s), s.id);
    if (ui.editing) {
      el.addEventListener('click', e => { e.preventDefault(); editors.openTileEditor('link', g.shortcuts, i); });
      sortable(el, g.shortcuts, i);
    }
    return el;
  });
  if (ui.editing) {
    rows.push(h('button', { class: 'link-row add', type: 'button', onclick: () => editors.openTileEditor('link', g.shortcuts, -1) },
      h('span', { class: 'ic' }, fa('fa-solid fa-plus')), h('span', { class: 'lbl' }, 'Hinzufügen')));
  }
  const open = ui.editing || !g.collapsed;
  const el = h('section', { class: open ? 'group' : 'group collapsed' },
    h('div', { class: 'group-head' },
      h('button', {
        class: 'group-toggle', type: 'button', 'aria-expanded': open, title: 'Ein-/Ausklappen',
        onclick: e => {
          g.collapsed = !g.collapsed;
          el.classList.toggle('collapsed', g.collapsed && !ui.editing);
          e.currentTarget.setAttribute('aria-expanded', !el.classList.contains('collapsed'));
          save();
        },
      }, fa('fa-solid fa-chevron-down'), h('span', {}, g.name)),
      ui.editing && h('button', { class: 'iconbtn small', type: 'button', title: 'Gruppe bearbeiten', onclick: () => editors.openGroupEditor(g) },
        fa('fa-solid fa-pen')),
    ),
    h('div', { class: 'group-body' }, h('div', { class: 'group-list' },
      rows.length ? rows : h('p', { class: 'empty' }, 'Noch leer – ⚙ drücken und „Hinzufügen“ wählen.'))),
  );
  el.style.setProperty('--i', index);
  return vtName(el, 'group-' + g.id);
}

function renderGroups() {
  for (const side of ['left', 'right']) {
    $(`#${side}Groups`).replaceChildren(...state.groups.filter(g => g.side === side).map(groupEl));
  }
}

export function render() {
  document.body.classList.toggle('editing', ui.editing);
  $('#editbar').hidden = !ui.editing;
  renderShortcuts();
  renderGroups();
  renderPcs();
}

import { GOOGLE_APPS, favicon } from './constants.js';
import { $, fa, h, toast } from './dom.js';
import { engine, linkTarget, state, ui } from './state.js';

// ---------- Suche mit Google-Vorschlägen, Google-Apps & Tastenkürzel ----------
function looksLikeUrl(s) {
  return !/\s/.test(s) && /^(https?:\/\/\S+|localhost(:\d+)?(\/\S*)?|[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?(\/\S*)?|\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/\S*)?)$/i.test(s);
}

export function initSearch() {
  const q = $('#q');
  const suggestBox = $('#suggest');
  let suggestions = [];
  let selected = -1;
  let typed = '';
  let suggestCtl;
  let suggestTimer;
  let calcValue = null; // Ergebnis, wenn der Suchtext eine Rechnung ist (calc.js)

  function go(text) {
    const s = text.trim();
    if (!s) return;
    const url = looksLikeUrl(s)
      ? (/^https?:\/\//i.test(s) ? s : (/^(localhost|\d)/.test(s) ? 'http://' : 'https://') + s)
      : engine()[1] + encodeURIComponent(s);
    if (!state.design.searchNew) return void (location.href = url);
    window.open(url, '_blank');
    q.value = '';
    q.dispatchEvent(new Event('input')); // Vorschläge und Rechner-Zeile schließen
  }

  function showSuggest(list) {
    suggestions = list;
    selected = -1;
    const rows = list.map((s, i) => h('li', {
      role: 'option', id: 'sug' + i,
      onmousedown: e => { e.preventDefault(); go(s); },
    }, fa('fa-solid fa-magnifying-glass'), s));
    if (calcValue != null) {
      const isObj = typeof calcValue === 'object';
      const num = isObj ? calcValue.value : calcValue;
      const suffix = isObj ? ' ' + calcValue.unit : '';
      const digits = isObj ? 4 : 10;
      const shown = num.toLocaleString('de-DE', { maximumFractionDigits: digits }) + suffix;
      const plain = num.toLocaleString('de-DE', { maximumFractionDigits: digits, useGrouping: false }) + suffix;
      rows.unshift(h('li', {
        class: 'calc', title: 'Klicken kopiert das Ergebnis',
        onmousedown: async e => {
          e.preventDefault();
          await navigator.clipboard.writeText(plain);
          toast(`${plain} kopiert.`);
        },
      }, fa('fa-solid fa-calculator'), h('span', {}, '= ', h('b', {}, shown))));
    }
    suggestBox.replaceChildren(...rows);
    const open = rows.length > 0;
    suggestBox.hidden = !open;
    $('#searchForm').classList.toggle('open', open);
    q.setAttribute('aria-expanded', open);
  }

  function markSelected() {
    suggestBox.querySelectorAll('[role=option]').forEach((li, i) => li.setAttribute('aria-selected', i === selected));
    q.value = selected >= 0 ? suggestions[selected] : typed;
    if (selected >= 0) q.setAttribute('aria-activedescendant', 'sug' + selected);
    else q.removeAttribute('aria-activedescendant');
  }

  async function loadSuggest() {
    const text = typed;
    suggestCtl?.abort();
    if (!text.trim() || !state.design.suggest) return showSuggest([]); // ohne Vorschläge bleibt die Rechner-Zeile
    suggestCtl = new AbortController();
    try {
      const lang = (navigator.language || 'de').split('-')[0];
      const res = await fetch('https://suggestqueries.google.com/complete/search?client=chrome&ie=utf-8&oe=utf-8&hl='
        + lang + '&q=' + encodeURIComponent(text), { signal: suggestCtl.signal });
      const [, list] = await res.json();
      // Bei Rechnungen schlägt Google selbst „= Ergebnis“ vor; das zeigt schon die Rechner-Zeile.
      const own = calcValue != null ? list.filter(s => !s.startsWith('=')) : list;
      if (typed === text && document.activeElement === q) showSuggest(own.slice(0, 8));
    } catch { /* offline oder abgebrochen: keine Vorschläge */ }
  }

  q.addEventListener('input', () => {
    typed = q.value;
    calcValue = state.design.calc ? (globalThis.calc?.(typed) ?? globalThis.calc?.convert?.(typed) ?? null) : null;
    showSuggest(typed.trim() ? suggestions : []); // Ergebnis sofort, Vorschläge kommen gleich
    clearTimeout(suggestTimer);
    suggestTimer = setTimeout(loadSuggest, 90);
  });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!suggestions.length) return;
      e.preventDefault();
      const n = suggestions.length + 1; // +1 = eigener Text
      selected = ((selected + 1 + (e.key === 'ArrowDown' ? 1 : -1) + n) % n) - 1;
      markSelected();
    } else if (e.key === 'Escape') {
      showSuggest([]);
    }
  });
  q.addEventListener('blur', () => setTimeout(() => showSuggest([]), 100));
  q.addEventListener('focus', () => { if (q.value) { typed = q.value; loadSuggest(); } });
  $('#searchForm').addEventListener('submit', e => { e.preventDefault(); go(q.value); });

  // ---------- Google-Apps ----------
  const appsBtn = $('#appsBtn');
  const appsPanel = $('#appsPanel');
  appsPanel.append(...GOOGLE_APPS.map(([name, url, icon], i) =>
    h('a', { class: 'app', href: url, 'data-follow': true, style: `--i:${i}` }, h('img', { src: icon || favicon(url), alt: '' }), name)));
  function setApps(open) {
    appsPanel.classList.toggle('open', open);
    appsBtn.setAttribute('aria-expanded', open);
  }
  appsBtn.addEventListener('click', e => { e.stopPropagation(); setApps(!appsPanel.classList.contains('open')); });
  document.addEventListener('click', e => { if (!appsPanel.contains(e.target)) setApps(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setApps(false); });

  // ---------- Tastenkürzel ----------
  // /  springt in die Suche, Esc verlässt sie.
  // 1–9 öffnet Verknüpfung 1–9 im Hauptbereich, mit Umschalt im neuen Tab. (Strg+1–9 wechselt in Chrome die Tabs.)
  document.addEventListener('keydown', e => {
    if (!state.design.keys || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.target === q) {
      if (e.key === 'Escape' && suggestBox.hidden) q.blur();
      return;
    }
    if (e.target.closest?.('input, textarea, select, [contenteditable]') || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === '/') {
      e.preventDefault();
      q.focus();
      return;
    }
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
    const s = n && !ui.editing && state.shortcuts[n - 1];
    if (!s) return;
    e.preventDefault();
    if (e.shiftKey || linkTarget(s)) window.open(s.url, '_blank');
    else location.href = s.url;
  });
}

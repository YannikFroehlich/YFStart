import { DEFAULT_DESIGN } from './constants.js';
import { $, fa, h, loadFirstIcon, siteIconCandidates, toast, uid } from './dom.js';
import { applyDesign, hasExt, save, smooth, state } from './state.js';
import { render } from './tiles.js';
import { renderWeather } from './weather.js';

// ---------- Export, Import & Lesezeichen ----------
// Gruppen aus einer Datei anhängen. Nur http(s)-Links, neue IDs, damit nichts mit Vorhandenem kollidiert.
async function addGroups(groups) {
  const clean = groups.filter(g => g && typeof g.name === 'string' && Array.isArray(g.shortcuts)).map(g => ({
    id: uid(), name: g.name.slice(0, 40), side: g.side === 'left' ? 'left' : 'right', collapsed: !!g.collapsed,
    shortcuts: g.shortcuts.filter(s => /^https?:\/\//i.test(s?.url ?? '')).map(s => ({ ...s, id: uid() })),
  }));
  if (!clean.length) throw new Error();
  const names = clean.map(g => `„${g.name}“ (${g.shortcuts.length} Links)`).join(', ');
  if (!confirm(`Gruppe ${names} hinzufügen? Deine übrigen Verknüpfungen und PCs bleiben.`)) return;
  state.groups.push(...clean);
  await save();
  smooth(render);
  toast(`Gruppe ${clean.map(g => g.name).join(', ')} hinzugefügt.`);
}

export function initBackup() {
  $('#exportBtn').addEventListener('click', () => {
    // Normal ohne Kopplungs-Tokens: wer die Datei hat, soll die PCs nicht steuern können.
    // Mit Tokens nur auf Nachfrage, z. B. zum Umziehen auf eine neue Installation der Extension.
    const withTokens = state.pcs.some(pc => pc.token) && confirm('Kopplungen mit exportieren?\n\n'
      + 'Nur für einen Umzug, damit du die PCs nicht neu koppeln musst. Wer die Datei hat, kann deine PCs steuern: '
      + 'danach löschen.\n\nOK: mit Kopplungen. Abbrechen: ohne.');
    const data = {
      shortcuts: state.shortcuts, groups: state.groups, allButtons: state.allButtons, weather: state.weather, design: state.design,
      pcs: withTokens ? state.pcs : state.pcs.map(({ token, ...pc }) => pc),
    };
    const a = h('a', {
      href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })),
      download: 'yfstart-backup.json',
    });
    a.click();
    URL.revokeObjectURL(a.href);
    toast(withTokens ? 'Exportiert, mit Kopplungen. Datei nach dem Import löschen.'
      : 'Exportiert (ohne Kopplungen – PCs nach dem Import neu koppeln).');
  });

  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      // Datei nur mit Gruppen (z. B. { "groups": [...] }): hinzufügen statt alles zu ersetzen.
      if (Array.isArray(data.groups) && !data.shortcuts && !data.pcs) return void await addGroups(data.groups);
      if (!Array.isArray(data.shortcuts) || !Array.isArray(data.pcs)) throw new Error();
      if (!confirm('Aktuelle Shortcuts und PCs durch die Datei ersetzen?')) return;
      state.shortcuts = data.shortcuts;
      state.groups = Array.isArray(data.groups) ? data.groups : [];
      state.allButtons = Array.isArray(data.allButtons) ? data.allButtons : [];
      state.pcs = data.pcs.map(pc => ({
        ...pc, token: typeof pc.token === 'string' ? pc.token : null, buttons: Array.isArray(pc.buttons) ? pc.buttons : [],
      }));
      if (data.weather) state.weather = data.weather;
      if (data.design) applyDesign(state.design = { ...DEFAULT_DESIGN, ...data.design });
      await save();
      render();
      renderWeather();
      toast('Importiert.');
    } catch {
      toast('Datei ist kein gültiges YFStart-Backup.', true);
    }
  });

  // ---------- Lesezeichen-Import ----------
  // Zugriff auf die Lesezeichen fragt Chrome erst beim ersten Klick ab (optional_permissions).
  const bmDlg = $('#bookmarkDlg');
  const bf = $('#bookmarkForm');
  let bmFolders = []; // [{ title, depth, links: [{ title, url }] }]

  function showBookmarkFolder() {
    const links = bmFolders[bf.folder.value]?.links ?? [];
    $('#bmList').replaceChildren(...(links.length
      ? links.map((l, i) => {
        const img = h('img', { alt: '' });
        loadFirstIcon(img, siteIconCandidates(l.url), () => img.replaceWith(fa('fa-solid fa-globe')));
        return h('label', { class: 'check bm' },
          h('input', { type: 'checkbox', checked: true, value: i }), img, h('span', { title: l.url }, l.title || l.url));
      })
      : [h('p', { class: 'muted' }, 'In diesem Ordner liegen keine Links.')]));
  }

  $('#bookmarkBtn').addEventListener('click', async () => {
    if (!hasExt) return toast('Lesezeichen gehen nur in der Extension.', true);
    if (!await chrome.permissions.request({ permissions: ['bookmarks'] })) {
      return toast('Ohne Zugriff auf die Lesezeichen geht es nicht.', true);
    }
    const [root] = await chrome.bookmarks.getTree();
    bmFolders = [];
    (function walk(node, depth) {
      for (const n of node.children ?? []) {
        if (n.url) continue;
        const links = (n.children ?? []).filter(c => /^https?:/i.test(c.url ?? '')).map(c => ({ title: c.title, url: c.url }));
        bmFolders.push({ title: n.title || 'Ohne Namen', depth, links });
        walk(n, depth + 1);
      }
    })(root, 0);
    bf.folder.replaceChildren(...bmFolders.map((f, i) =>
      h('option', { value: i }, ' '.repeat(f.depth) + `${f.title} (${f.links.length})`)));
    bf.folder.value = Math.max(0, bmFolders.findIndex(f => f.links.length));
    bf.target.replaceChildren(
      h('option', { value: '' }, 'Hauptbereich'),
      ...state.groups.map(g => h('option', { value: g.id }, `Gruppe „${g.name}“`)),
      h('option', { value: 'new-left' }, 'Neue Gruppe links (Name des Ordners)'),
      h('option', { value: 'new-right' }, 'Neue Gruppe rechts (Name des Ordners)'),
    );
    showBookmarkFolder();
    bmDlg.showModal();
  });

  bf.folder.addEventListener('change', showBookmarkFolder);
  $('#bmAll').addEventListener('click', () => $('#bmList').querySelectorAll('input').forEach(c => (c.checked = true)));
  $('#bmNone').addEventListener('click', () => $('#bmList').querySelectorAll('input').forEach(c => (c.checked = false)));

  bf.addEventListener('submit', e => {
    if (e.submitter?.value !== 'ok') return;
    const folder = bmFolders[bf.folder.value];
    const picked = [...$('#bmList').querySelectorAll('input:checked')].map(c => folder.links[c.value]);
    if (!picked.length) { e.preventDefault(); return toast('Keine Lesezeichen ausgewählt.', true); }
    let list;
    if (bf.target.value.startsWith('new-')) {
      const group = { id: uid(), name: folder.title.slice(0, 40), side: bf.target.value.slice(4), collapsed: false, shortcuts: [] };
      state.groups.push(group);
      list = group.shortcuts;
    } else {
      list = state.groups.find(g => g.id === bf.target.value)?.shortcuts ?? state.shortcuts;
    }
    const have = new Set(list.map(s => s.url));
    const added = picked.filter(l => !have.has(l.url)).map(l => ({
      id: uid(), label: (l.title || new URL(l.url).hostname.replace(/^www\./, '')).slice(0, 40),
      url: l.url, color: '#ffffff', autoFg: true,
    }));
    list.push(...added);
    save();
    smooth(render);
    const skipped = picked.length - added.length;
    toast(`${added.length} Verknüpfung${added.length === 1 ? '' : 'en'} übernommen`
      + (skipped ? `, ${skipped} gab es schon.` : '.'));
  });
}

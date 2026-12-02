// ---------- Konstanten ----------
export const gIcon = name => `https://ssl.gstatic.com/images/branding/product/2x/${name}_48dp.png`;
export const favicon = url => `https://www.google.com/s2/favicons?sz=128&domain_url=${encodeURIComponent(url)}`;

export const GOOGLE_APPS = [
  ['Konto', 'https://myaccount.google.com/'],
  ['Suche', 'https://www.google.com/', gIcon('googleg')],
  ['Gmail', 'https://mail.google.com/mail/', gIcon('gmail_2020q4')],
  ['Drive', 'https://drive.google.com/', gIcon('drive_2020q4')],
  ['Kalender', 'https://calendar.google.com/', gIcon('calendar_2020q4')],
  ['Docs', 'https://docs.google.com/document/', gIcon('docs_2020q4')],
  ['Tabellen', 'https://docs.google.com/spreadsheets/', gIcon('sheets_2020q4')],
  ['Präsentationen', 'https://docs.google.com/presentation/', gIcon('slides_2020q4')],
  ['Formulare', 'https://docs.google.com/forms/', gIcon('forms_2020q4')],
  ['Meet', 'https://meet.google.com/', gIcon('meet_2020q4')],
  ['Chat', 'https://chat.google.com/', gIcon('chat_2020q4')],
  ['Kontakte', 'https://contacts.google.com/', gIcon('contacts_2022')],
  ['Keep', 'https://keep.google.com/', gIcon('keep_2020q4')],
  ['Maps', 'https://maps.google.com/'],
  ['YouTube', 'https://www.youtube.com/'],
  ['Fotos', 'https://photos.google.com/'],
  ['Übersetzer', 'https://translate.google.com/'],
  ['News', 'https://news.google.com/'],
  ['Gemini', 'https://gemini.google.com/'],
  ['Play', 'https://play.google.com/', gIcon('play_prism')],
];

export const DEFAULT_SHORTCUTS = [
  { id: 'd1', label: 'YouTube', url: 'https://www.youtube.com/', color: '#ffffff', autoFg: true },
  { id: 'd2', label: 'GitHub', url: 'https://github.com/', color: '#ffffff', autoFg: true },
  { id: 'd3', label: 'Claude', url: 'https://claude.ai/', color: '#ffffff', autoFg: true },
  { id: 'd4', label: 'Drive', url: 'https://drive.google.com/', color: '#ffffff', autoFg: true },
];

// YFRemote-Aktionen: build(param) liefert die WebSocket-Nachricht (siehe RemoteActionHandler im Server).
const mediaKey = key => () => ({ type: 'key', keys: [key] });
export const ACTIONS = {
  lock: { name: 'Sperren', icon: 'fa-solid fa-lock', build: () => ({ type: 'lock' }) },
  sleep: { name: 'Energie sparen', icon: 'fa-solid fa-moon', build: () => ({ type: 'sleep' }) },
  displayOff: { name: 'Bildschirm aus', icon: 'fa-solid fa-display', build: () => ({ type: 'displayOff' }) },
  shutdown: { name: 'Herunterfahren', icon: 'fa-solid fa-power-off', confirm: true, build: () => ({ type: 'shutdown' }) },
  restart: { name: 'Neustart', icon: 'fa-solid fa-rotate-right', confirm: true, build: () => ({ type: 'restart' }) },
  playPause: { name: 'Play / Pause', icon: 'fa-solid fa-play', build: mediaKey('MEDIA_PLAY_PAUSE') },
  next: { name: 'Nächster Titel', icon: 'fa-solid fa-forward-step', build: mediaKey('MEDIA_NEXT') },
  prev: { name: 'Vorheriger Titel', icon: 'fa-solid fa-backward-step', build: mediaKey('MEDIA_PREVIOUS') },
  mute: { name: 'Stumm an/aus', icon: 'fa-solid fa-volume-xmark', build: mediaKey('VOLUME_MUTE') },
  volUp: { name: 'Lauter', icon: 'fa-solid fa-volume-high', build: mediaKey('VOLUME_UP') },
  volDown: { name: 'Leiser', icon: 'fa-solid fa-volume-low', build: mediaKey('VOLUME_DOWN') },
  volume: {
    name: 'Lautstärke setzen', icon: 'fa-solid fa-sliders', param: 'Lautstärke (0–100)',
    build: p => {
      const v = Number(p);
      if (p === '' || !Number.isInteger(v) || v < 0 || v > 100) throw new Error('Lautstärke muss eine Zahl von 0 bis 100 sein.');
      return { type: 'volume', volume: v };
    },
  },
  hotkey: {
    name: 'Taste / Tastenkombination', icon: 'fa-solid fa-keyboard', param: 'z. B. CTRL+SHIFT+ESC, WIN+D, F5',
    build: p => {
      const keys = p.split('+').map(k => k.trim().toUpperCase()).filter(Boolean);
      if (!keys.length) throw new Error('Bitte eine Taste angeben.');
      return { type: keys.length === 1 ? 'key' : 'hotkey', keys };
    },
  },
  text: {
    name: 'Text tippen', icon: 'fa-solid fa-i-cursor', param: 'Text',
    build: p => { if (!p) throw new Error('Bitte einen Text angeben.'); return { type: 'text', text: p }; },
  },
  openUrl: {
    name: 'Website öffnen', icon: 'fa-solid fa-globe', param: 'https://…',
    build: p => {
      if (!/^https?:\/\/\S+$/i.test(p)) throw new Error('URL muss mit http:// oder https:// beginnen.');
      return { type: 'launch', url: p };
    },
  },
  openApp: {
    name: 'App starten', icon: 'fa-solid fa-rocket', param: 'App-Name (wie im Startmenü)',
    build: p => { if (!p) throw new Error('Bitte einen App-Namen angeben.'); return { type: 'launch', name: p }; },
  },
  timer: {
    name: 'Ausschalt-Timer', icon: 'fa-solid fa-hourglass-half', param: 'Minuten bis zum Herunterfahren (0 bricht ab)',
    build: p => {
      const m = Number(p);
      if (p === '' || !Number.isInteger(m) || m < 0 || m > 1440) throw new Error('Minuten müssen eine Zahl von 0 bis 1440 sein.');
      return { type: 'shutdownTimer', minutes: m, power: 'shutdown' };
    },
  },
  // Mehrere Schritte nacheinander (b.steps), siehe runOn.
  sequence: { name: 'Ablauf (mehrere Schritte)', icon: 'fa-solid fa-list-check', build: () => null },
};

// Schritte, die es nur in Abläufen gibt.
export const STEP_ONLY = {
  wait: {
    name: 'Warten', param: 'Sekunden (bis 600)',
    build: p => {
      const sec = Number(String(p).replace(',', '.'));
      if (!(sec > 0 && sec <= 600)) throw new Error('Warten geht 0,1 bis 600 Sekunden.');
      return { wait: sec };
    },
  },
  screen: { name: 'Bildschirm öffnen', build: () => ({ screen: true }) },
};
export const stepAction = key => (key === 'sequence' ? null : ACTIONS[key] ?? STEP_ONLY[key]);
export const STEP_OPTIONS = [...Object.entries(ACTIONS).filter(([k]) => k !== 'sequence'), ...Object.entries(STEP_ONLY)];

export const DEFAULT_DESIGN = {
  theme: 'auto', accent: null, bgImage: null, bgDim: 30, bgBlur: 0, font: 'system',
  size: 'm', shape: 'rounded', tiles: 'plain', labels: true, cols: 'auto', animations: true,
  openIn: 'same', // Links im gleichen oder neuen Tab
  screenIn: 'same', screenFull: true, // YFRemote-Bildschirm: same, new (Tab) oder window; im Vollbild
  greeting: true, name: '', // „Guten Morgen, <name>“ über der Uhr
  clock: 'm', seconds: false, date: true, clock12: false, // Uhr: off, s, m, l
  valign: 'top', order: 'links', topLinks: true, // Anordnung: Inhalt oben/mittig, Verknüpfungen oder PCs zuerst
  engine: 'google', suggest: true, searchNew: false,
  // Ein- und ausblendbar: PC-Karten und Suche
  pcStats: true, pcMedia: true, pcPreview: true, pcFiles: true, pcClipboard: true, pcTimer: true, calc: true, keys: true,
  pcHideOffline: false,
};

export const TOGGLES = ['pcStats', 'pcMedia', 'pcPreview', 'pcFiles', 'pcClipboard', 'pcTimer', 'calc', 'keys', 'pcHideOffline']; // brauchen render()
export const SWITCHES = [...TOGGLES, 'animations', 'greeting', 'labels', 'seconds', 'date', 'clock12', 'topLinks', 'suggest', 'searchNew', 'screenFull'];
export const SEGS = [['#sizeSeg', 'size'], ['#shapeSeg', 'shape'], ['#tilesSeg', 'tiles'], ['#openSeg', 'openIn'], ['#screenSeg', 'screenIn'],
  ['#fontSeg', 'font'], ['#colsSeg', 'cols'], ['#clockSeg', 'clock'], ['#valignSeg', 'valign'], ['#orderSeg', 'order'], ['#engineSeg', 'engine']];

export const ENGINES = {
  google: ['Google', 'https://www.google.com/search?q='],
  duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q='],
  bing: ['Bing', 'https://www.bing.com/search?q='],
  ecosia: ['Ecosia', 'https://www.ecosia.org/search?q='],
};

// [id, Name, Vorschau-Hintergrund, Vorschau-Farben]
export const THEMES = [
  ['auto', 'System', 'linear-gradient(135deg, #f4f6fb 50%, #17181c 50%)', ['#1a73e8', '#8ab4f8']],
  ['light', 'Hell', '#f4f6fb', ['#1a73e8', '#dde1e8']],
  ['dark', 'Dunkel', '#17181c', ['#8ab4f8', '#2c2f36']],
  ['midnight', 'Mitternacht', '#000', ['#a78bfa', '#1a1a1f']],
  ['paper', 'Papier', '#f4ede2', ['#c2410c', '#e2d5c2']],
  ['aurora', 'Aurora', 'radial-gradient(circle at 30% 30%, #7c3aed, transparent 55%), radial-gradient(circle at 75% 60%, #0d9488, transparent 50%), #0a0f1f', ['#a5b4fc', '#2563eb']],
  ['ocean', 'Ozean', 'linear-gradient(160deg, #0f2027, #2c5364)', ['#67e8f9', '#203a43']],
  ['sunset', 'Abendrot', 'linear-gradient(165deg, #1f1c2c, #4a2a73 40%, #b8466a 78%, #f08a5d)', ['#fdba74', '#b8466a']],
  ['forest', 'Wald', 'linear-gradient(170deg, #0b1a12, #24513a)', ['#86efac', '#163626']],
];

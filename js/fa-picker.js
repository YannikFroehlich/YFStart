import { $, fa, h, normalizeLink } from './dom.js';

// ---------- Font-Awesome-Auswahl ----------
// vendor/fontawesome/icons.json: [name, Stile (s=solid, r=regular, b=brands), Suchbegriffe]
let faIcons = null;
let faList = []; // geladene Liste, sobald loadFaIcons fertig ist
export const loadFaIcons = () => (faIcons ??= fetch('vendor/fontawesome/icons.json').then(r => r.json()).then(list => (faList = list)).catch(() => []));
const faClass = ([name, styles]) => `${styles.includes('s') ? 'fa-solid' : styles.includes('b') ? 'fa-brands' : 'fa-regular'} fa-${name}`;

// Markenfarben, damit z. B. das YouTube-Icon gleich auf Rot sitzt.
export const BRAND_COLORS = {
  youtube: '#ff0000', github: '#181717', spotify: '#1db954', twitch: '#9146ff', discord: '#5865f2', reddit: '#ff4500',
  'x-twitter': '#000000', instagram: '#e4405f', facebook: '#1877f2', linkedin: '#0a66c2', whatsapp: '#25d366',
  amazon: '#ff9900', steam: '#171a21', paypal: '#003087', google: '#4285f4', 'google-drive': '#1fa463',
  'wikipedia-w': '#000000', apple: '#000000', microsoft: '#00a4ef', telegram: '#26a5e4', pinterest: '#e60023',
  tiktok: '#000000', dropbox: '#0061ff', slack: '#4a154b', trello: '#0052cc', figma: '#f24e1e',
  'stack-overflow': '#f58025', gitlab: '#fc6d26', docker: '#2496ed', npm: '#cb3837', python: '#3776ab',
  chrome: '#4285f4', firefox: '#ff7139', soundcloud: '#ff5500', vimeo: '#1ab7ea', ebay: '#e53238',
  claude: '#d97757', openai: '#000000', playstation: '#003791', xbox: '#107c10', mastodon: '#6364ff',
  bluesky: '#1185fe', threads: '#000000', snapchat: '#fffc00', 'google-play': '#01875f', airbnb: '#ff5a5f',
  dribbble: '#ea4c89', behance: '#1769ff', medium: '#000000', patreon: '#ff424d', notion: '#000000',
};

// Begriffe in Adresse oder Name -> passende allgemeine Icons
const KEYWORD_ICONS = [
  [/mail|gmx|web\.de|outlook|posteo|proton/, ['envelope', 'inbox']],
  [/news|zeitung|spiegel|tagesschau|heise|golem|zeit\.de|faz|sz\.de/, ['newspaper', 'rss']],
  [/shop|amazon|ebay|otto|zalando|kaufland|idealo|aliexpress/, ['cart-shopping', 'bag-shopping', 'store']],
  [/bank|sparkasse|volksbank|paypal|finanz|depot|trade|n26|dkb|ing\./, ['building-columns', 'wallet', 'euro-sign']],
  [/map|karte|route|bahn|db\.de|navi/, ['map-location-dot', 'train', 'route']],
  [/music|musik|spotify|soundcloud|radio|deezer/, ['music', 'headphones']],
  [/video|film|netflix|prime|disney|kino|joyn|ard|zdf|serie|youtube/, ['film', 'tv', 'clapperboard']],
  [/drive|cloud|dropbox|onedrive|nextcloud/, ['cloud', 'folder-open']],
  [/calendar|kalender|termin/, ['calendar-days']],
  [/chat|whatsapp|telegram|discord|teams|signal|slack/, ['comments', 'message']],
  [/docs|notion|wiki|confluence|obsidian/, ['file-lines', 'book']],
  [/game|spiel|steam|epic|xbox|playstation|nintendo/, ['gamepad', 'dice']],
  [/weather|wetter/, ['cloud-sun', 'umbrella']],
  [/learn|uni|schule|moodle|ilias|kurs/, ['graduation-cap', 'book-open']],
  [/code|dev|stack|git|localhost|api/, ['code', 'terminal', 'bug']],
  [/\bai\b|claude|gpt|gemini|copilot|perplexity|chat/, ['robot', 'wand-magic-sparkles', 'brain']],
  [/photo|foto|bilder|instagram|flickr/, ['camera', 'image']],
  [/home|haus|smart|router|fritz|nas|server/, ['house', 'server', 'network-wired']],
  [/sport|fitness|strava|kicker/, ['dumbbell', 'futbol']],
  [/rezept|chefkoch|food|essen|lieferando/, ['utensils', 'pizza-slice']],
  [/job|arbeit|work|linkedin|xing/, ['briefcase']],
];

const ACTION_ICONS = {
  lock: ['lock', 'user-lock', 'shield-halved'], sleep: ['moon', 'bed'], displayOff: ['display', 'tv', 'eye-slash'],
  shutdown: ['power-off', 'plug'], restart: ['rotate-right', 'arrows-rotate'], playPause: ['play', 'pause', 'circle-play'],
  next: ['forward-step', 'forward'], prev: ['backward-step', 'backward'], mute: ['volume-xmark', 'volume-off'],
  volUp: ['volume-high', 'plus'], volDown: ['volume-low', 'minus'], volume: ['sliders', 'volume-high'],
  hotkey: ['keyboard', 'desktop', 'window-maximize'], text: ['i-cursor', 'pen', 'keyboard'],
  openUrl: ['globe', 'link'], openApp: ['rocket', 'window-restore', 'gamepad', 'code'],
};

const GENERAL_ICONS = ['globe', 'star', 'bookmark', 'heart', 'house', 'link', 'bolt', 'briefcase'];

// Ohne Suchbegriff zeigt die Auswahl diese Icons statt der alphabetischen Liste (die mit 0-9, A-Z beginnt).
const POPULAR_ICONS = [
  'house', 'star', 'heart', 'bookmark', 'globe', 'link', 'envelope', 'inbox', 'calendar-days', 'clock', 'bell',
  'magnifying-glass', 'gear', 'user', 'users', 'comments', 'message', 'phone', 'video', 'camera', 'image', 'music',
  'headphones', 'film', 'tv', 'gamepad', 'dice', 'book', 'book-open', 'newspaper', 'file-lines', 'folder-open',
  'cloud', 'cloud-sun', 'umbrella', 'map-location-dot', 'location-dot', 'car', 'train', 'plane', 'bicycle',
  'cart-shopping', 'bag-shopping', 'store', 'credit-card', 'wallet', 'building-columns', 'euro-sign', 'chart-line',
  'briefcase', 'graduation-cap', 'code', 'terminal', 'bug', 'server', 'database', 'network-wired', 'wifi',
  'desktop', 'laptop', 'mobile-screen', 'display', 'keyboard', 'robot', 'brain', 'wand-magic-sparkles', 'bolt',
  'fire', 'leaf', 'sun', 'moon', 'mug-hot', 'utensils', 'pizza-slice', 'dumbbell', 'futbol', 'paw', 'gift',
  'lightbulb', 'lock', 'shield-halved', 'key', 'power-off', 'rocket', 'flag', 'trophy', 'crown', 'pen', 'palette',
];

function faSuggestions({ kind, url, label, action }) {
  const solid = name => 'fa-solid fa-' + name;
  const list = [];
  // Marken aus Adresse und Name, z. B. open.spotify.com -> spotify
  let host = '';
  try { host = new URL(normalizeLink(url) || 'x:').hostname; } catch { /* keine Adresse */ }
  const words = [...host.split('.').slice(0, -1), ...label.toLowerCase().split(/[^a-z0-9]+/)]
    .filter(w => w.length > 1 && w !== 'www');
  const flat = s => s.replace(/-/g, '');
  for (const [name, styles] of faList) {
    if (!styles.includes('b')) continue;
    if (words.some(w => flat(name) === flat(w) || name.startsWith(w + '-'))) list.push('fa-brands fa-' + name);
  }
  const text = (host + ' ' + label).toLowerCase();
  if (kind === 'remote') list.push(...(ACTION_ICONS[action] || []).map(solid));
  for (const [re, names] of KEYWORD_ICONS) if (re.test(text)) list.push(...names.map(solid));
  list.push(...GENERAL_ICONS.map(solid));
  return [...new Set(list)].slice(0, 18);
}

function faButton(cls, selected, onPick) {
  return h('button', {
    type: 'button', title: cls.replace(/fa-(solid|regular|brands) fa-/, ''), 'aria-pressed': selected === cls,
    onclick: () => onPick(cls),
  }, fa(cls));
}

export function renderFaSuggestions(ctx, onPick) {
  $('#faSuggest').replaceChildren(...faSuggestions(ctx).map(cls => faButton(cls, ctx.faIcon, onPick)));
}

export function renderFaGrid(selected, onPick) {
  const query = $('#faSearch').value.trim().toLowerCase();
  const matches = query
    ? faList.filter(([name, , terms]) => name.includes(query) || terms.includes(query))
      .sort((a, b) => b[0].startsWith(query) - a[0].startsWith(query))
    : POPULAR_ICONS.map(name => [name, 's']);
  $('#faGrid').replaceChildren(...matches.slice(0, 240).map(entry => faButton(faClass(entry), selected, onPick)));
}

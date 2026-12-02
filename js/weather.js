import { $, fa, h } from './dom.js';
import { save, state, storage } from './state.js';

// ---------- Wetter ----------
// Open-Meteo: kostenlos, ohne API-Schlüssel, erlaubt Abrufe von jeder Seite (CORS).
// Wetterdaten höchstens alle 30 Minuten neu holen, nicht bei jedem neuen Tab.
const WEATHER_CODES = [ // WMO-Code -> Font-Awesome-Icon, Farbklasse, Text
  [[0], 'sun', 'w-sun', 'Klar'], [[1], 'cloud-sun', 'w-cloud', 'Überwiegend klar'],
  [[2], 'cloud-sun', 'w-cloud', 'Teilweise bewölkt'], [[3], 'cloud', 'w-cloud', 'Bewölkt'],
  [[45, 48], 'smog', 'w-fog', 'Nebel'], [[51, 53, 55, 56, 57], 'cloud-rain', 'w-rain', 'Nieselregen'],
  [[61, 63, 65, 66, 67], 'cloud-showers-heavy', 'w-rain', 'Regen'], [[71, 73, 75, 77], 'snowflake', 'w-snow', 'Schnee'],
  [[80, 81, 82], 'cloud-sun-rain', 'w-rain', 'Regenschauer'], [[85, 86], 'snowflake', 'w-snow', 'Schneeschauer'],
  [[95, 96, 99], 'cloud-bolt', 'w-storm', 'Gewitter'],
];

export async function renderWeather() {
  const el = $('#weather');
  const w = state.weather;
  if (!w.enabled || w.lat == null) return void (el.hidden = true);
  let { weatherCache: cache } = await storage.get(['weatherCache']);
  // Ohne daily.weather_code: Cache von vor der Vorhersage, neu holen.
  const fresh = cache && cache.lat === w.lat && cache.lon === w.lon && !!cache.data.daily.weather_code;
  if (!fresh || Date.now() - cache.at > 30 * 60_000) {
    try {
      const res = await fetch('https://api.open-meteo.com/v1/forecast?timezone=auto&forecast_days=6'
        + `&latitude=${w.lat}&longitude=${w.lon}&current=temperature_2m,weather_code,is_day`
        + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max');
      if (!res.ok) throw new Error();
      cache = { at: Date.now(), lat: w.lat, lon: w.lon, data: await res.json() };
      await storage.set({ weatherCache: cache });
    } catch {
      if (!fresh) return void (el.hidden = true); // offline: sonst den letzten Stand zeigen
    }
  }
  const { current, daily } = cache.data;
  const weatherOf = code => WEATHER_CODES.find(([codes]) => codes.includes(code)) ?? [, 'temperature-half', 'w-cloud', ''];
  let [, icon, tone, text] = weatherOf(current.weather_code);
  if (!current.is_day && current.weather_code <= 2) [icon, tone] = [current.weather_code ? 'cloud-moon' : 'moon', 'w-moon'];
  const max = Math.round(daily.temperature_2m_max[0]), min = Math.round(daily.temperature_2m_min[0]);
  el.href = 'https://www.google.com/search?q=' + encodeURIComponent('Wetter ' + w.name);
  el.title = `Aktualisiert ${new Date(cache.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
  el.replaceChildren(
    h('span', { class: 'w-icon' }, fa(`fa-solid fa-${icon} ${tone}`)),
    h('span', { class: 'w-temp' }, `${Math.round(current.temperature_2m)}°`),
    h('span', {}, [w.name, text, `↑ ${max}°  ↓ ${min}°`].filter(Boolean).join(' · ')),
    // Vorhersage: erscheint beim Überfahren (CSS)
    h('span', { class: 'w-forecast' }, h('span', { class: 'w-days' }, daily.time.map((day, i) => {
      const [, dIcon, dTone, dText] = weatherOf(daily.weather_code[i]);
      const rain = daily.precipitation_probability_max?.[i];
      return h('span', { class: 'w-day', title: dText },
        h('span', { class: 'w-name' }, i === 0 ? 'Heute' : i === 1 ? 'Morgen'
          : new Date(day + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')),
        fa(`fa-solid fa-${dIcon} ${dTone}`),
        h('span', { class: 'w-max' }, `${Math.round(daily.temperature_2m_max[i])}°`),
        h('span', { class: 'w-min' }, `${Math.round(daily.temperature_2m_min[i])}°`),
        h('span', { class: 'w-rainp' }, rain ? [fa('fa-solid fa-droplet'), ` ${rain} %`] : ''));
    }))),
  );
  el.hidden = false;
}

export function initWeather() {
  const weatherDlg = $('#weatherDlg');
  const wf = $('#weatherForm');
  let placeDraft = null; // { name, lat, lon } aus der Ortssuche

  async function findPlace(query) {
    const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=de&name='
      + encodeURIComponent(query));
    const place = (await res.json()).results?.[0];
    if (!place) throw new Error(`Kein Ort „${query}“ gefunden.`);
    $('#placeStatus').textContent = 'Gefunden: ' + [place.name, place.admin1, place.country].filter(Boolean).join(', ');
    return { name: place.name, lat: place.latitude, lon: place.longitude };
  }

  $('#weatherBtn').addEventListener('click', () => {
    placeDraft = null;
    wf.enabled.checked = state.weather.enabled;
    wf.place.value = state.weather.name;
    $('#placeStatus').textContent = state.weather.name ? '' : 'Ort eingeben und „Suchen“ klicken.';
    weatherDlg.showModal();
  });

  $('#placeSearch').addEventListener('click', async () => {
    try {
      placeDraft = await findPlace(wf.place.value.trim());
      wf.place.value = placeDraft.name;
    } catch (err) {
      $('#placeStatus').textContent = err.message.startsWith('Kein Ort') ? err.message : 'Ortssuche nicht erreichbar.';
    }
  });

  wf.addEventListener('submit', async e => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault(); // erst schließen, wenn der Ort feststeht
    const query = wf.place.value.trim();
    let place = [placeDraft, state.weather].find(p => p?.lat != null && p.name === query) ?? null;
    if (!place && query) {
      try { place = await findPlace(query); } catch (err) { return void ($('#placeStatus').textContent = err.message); }
    }
    if (wf.enabled.checked && !place) return void ($('#placeStatus').textContent = 'Bitte einen Ort eingeben.');
    state.weather = { enabled: wf.enabled.checked, name: place?.name ?? '', lat: place?.lat ?? null, lon: place?.lon ?? null };
    weatherDlg.close();
    await save();
    renderWeather();
  });
}

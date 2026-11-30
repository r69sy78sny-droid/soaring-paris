#!/usr/bin/env node
// Télécharge la prévision horaire Open-Meteo (7 jours) pour chaque site de data/sites.json,
// l'écrit dans data/forecast.json, puis affiche les meilleurs créneaux de la semaine.
//
//   node scripts/refresh.mjs               # seuils par défaut (EN-A, ~80 kg)
//   node scripts/refresh.mjs --min 12 --max 30 --level 80
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Soaring from '../src/soaring.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sites = JSON.parse(readFileSync(join(root, 'data/sites.json'), 'utf8'));

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const opts = {
  minSpeed: +arg('min', Soaring.DEFAULTS.minSpeed),
  maxSpeed: +arg('max', Soaring.DEFAULTS.maxSpeed),
  level: String(arg('level', Soaring.DEFAULTS.level)),
};

const HOURLY = 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,wind_speed_80m,wind_direction_80m,precipitation,cape,shortwave_radiation,cloud_cover,is_day';
const url = 'https://api.open-meteo.com/v1/forecast'
  + '?latitude=' + sites.map(s => s.la.toFixed(4)).join(',')
  + '&longitude=' + sites.map(s => s.lo.toFixed(4)).join(',')
  + '&hourly=' + HOURLY + '&forecast_days=7&timezone=Europe%2FParis&wind_speed_unit=kmh';

async function get(u) {
  for (let t = 0; t < 5; t++) {
    const r = await fetch(u);
    if (r.ok) return r.json();
    if (r.status !== 429) throw new Error('Open-Meteo ' + r.status + ' ' + (await r.text()).slice(0, 200));
    await new Promise(ok => setTimeout(ok, 4000 * (t + 1)));
  }
  throw new Error('Open-Meteo : trop de requêtes (429), réessayer plus tard');
}

const raw = await get(url);
const list = Array.isArray(raw) ? raw : [raw];
const round = a => a.map(x => (x === null ? null : Math.round(x * 10) / 10));
const forecast = { generated: new Date().toISOString(), source: 'Open-Meteo (best match)', sites: {} };
sites.forEach((s, i) => {
  const h = list[i].hourly;
  forecast.sites[s.id] = {
    time: h.time, v10: round(h.wind_speed_10m), d10: h.wind_direction_10m, g10: round(h.wind_gusts_10m),
    v80: round(h.wind_speed_80m), d80: h.wind_direction_80m, precip: h.precipitation, cape: h.cape,
    sw: h.shortwave_radiation, cloud: h.cloud_cover, day: h.is_day,
  };
});
writeFileSync(join(root, 'data/forecast.json'), JSON.stringify(forecast));

// ---- rapport en console ----
const analyses = sites.map(s => ({ id: s.id, name: s.n, days: Soaring.analyzeSite(Soaring.parseOrientation(s.w), forecast.sites[s.id], opts) }));
console.log('Prévision du ' + forecast.generated.slice(0, 16).replace('T', ' ') + ' UTC · vent à ' + opts.level + ' m · ' + opts.minSpeed + '–' + opts.maxSpeed + ' km/h\n');
const dates = analyses[0].days.map(d => d.date);
console.log('Heures « go » (soaring) par jour, h de suite maxi entre parenthèses\n');
console.log('site'.padEnd(34) + dates.map(d => Soaring.dayLabel(d).padEnd(12)).join(''));
analyses
  .sort((a, b) => b.days.reduce((n, d) => n + d.go, 0) - a.days.reduce((n, d) => n + d.go, 0))
  .forEach(a => console.log(a.name.slice(0, 32).padEnd(34) + a.days.map(d => (d.go ? d.go + ' h (' + d.bestRun + ')' : '·').padEnd(12)).join('')));
console.log('\nMeilleurs créneaux (≥ ' + Soaring.DEFAULTS.minRun + ' h de suite) :');
const slots = Soaring.bestSlots(analyses, 8);
if (!slots.length) console.log('  aucun créneau avec ces seuils');
slots.forEach(s => console.log('  ' + s.name + ' — ' + Soaring.dayLabel(s.date) + ' ' + s.from + '–' + s.to + ' (' + s.hours + ' h) · prévision ' + Soaring.reliability(s.dayIndex).label));

/*
 * soaring.js — « peut-on rester en l'air ? » à partir d'une prévision horaire.
 *
 * Module sans dépendance, utilisable dans le navigateur (global `Soaring`) et dans Node (require / import).
 * Il ne télécharge rien : il reçoit les prévisions déjà récupérées (voir scripts/refresh.mjs).
 *
 * Principe (vol de pente, dit « dynamique ») : une heure est « go » quand
 *   1. il fait jour, sans pluie ni risque d'orage ;
 *   2. le vent vient de l'orientation de la pente (à `dirTol` degrés près) ;
 *   3. sa force est entre `minSpeed` et `maxSpeed` (km/h) ;
 *   4. les rafales restent sous `maxGust` et l'écart rafales / vent moyen sous `maxSpread` (turbulence).
 * « maybe » = un seul critère manque de peu. « no » = sinon.
 *
 * Les seuils par défaut sont ceux d'une aile EN-A pour un pilote de ~80 kg. À ajuster à la main.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Soaring = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Orientation d'une pente = direction d'où doit venir le vent (français : O = ouest).
  const COMPASS = {
    N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5,
    S: 180, SSO: 202.5, SO: 225, OSO: 247.5, O: 270, ONO: 292.5, NO: 315, NNO: 337.5,
  };
  const DIR_NAMES = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

  const DEFAULTS = {
    minSpeed: 14,    // km/h, en dessous la portance ne compense pas le taux de chute
    maxSpeed: 28,    // km/h, au-dessus c'est trop fort pour une EN-A de 80 kg
    maxGust: 36,     // km/h
    maxSpread: 12,   // km/h, rafales moins vent moyen
    dirTol: 40,      // degrés d'écart toléré avec l'orientation de la pente
    level: '10',     // '10' = vent à 10 m, '80' = vent à 80 m
    minRun: 2,       // heures de suite pour parler d'un créneau
    hourFrom: 8,     // on ne regarde pas avant (heure locale)
    hourTo: 19,      // ni après
    stormCape: 1000, // J/kg, au-dessus on exclut (orage)
    rainMax: 0.3,    // mm/h
  };

  const angDiff = (a, b) => { const d = Math.abs(((a - b) % 360 + 540) % 360 - 180); return d; };
  const dirName = deg => DIR_NAMES[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

  /** "SE · ESE (…)" -> [135, 112.5]. Cherche des points cardinaux en MAJUSCULES, isolés. */
  function parseOrientation(text) {
    const out = [];
    const re = /(?:^|[^A-Za-z\u00C0-\u00FF])(NNE|ENE|ESE|SSE|SSO|OSO|ONO|NNO|NE|NO|SE|SO|N|E|S|O)(?![A-Za-z\u00C0-\u00FF])/g;
    let m;
    while ((m = re.exec(text || ''))) if (!out.includes(COMPASS[m[1]])) out.push(COMPASS[m[1]]);
    return out;
  }

  /** Écart angulaire minimal entre une direction de vent et les orientations d'un site (null si aucune). */
  function dirDistance(deg, orientations) {
    if (!orientations || !orientations.length) return null;
    return Math.min(...orientations.map(o => angDiff(deg, o)));
  }

  /**
   * Classe une heure.
   * h = {time, v10, d10, g10, v80, d80, precip, cape, sw, cloud, day}
   * Retourne {cls:'go'|'maybe'|'no', speed, dir, gust, dist, reasons:[…], sun:bool}
   */
  function classifyHour(h, orientations, o) {
    o = Object.assign({}, DEFAULTS, o);
    const speed = o.level === '80' ? h.v80 : h.v10;
    const dir = o.level === '80' ? h.d80 : h.d10;
    const gust = h.g10;
    const dist = dirDistance(dir, orientations);
    const out = { time: h.time, speed, dir, gust, dist, reasons: [], cls: 'no', sun: (h.sw || 0) > 250 };
    const hour = +String(h.time).slice(11, 13);

    if (!h.day || hour < o.hourFrom || hour > o.hourTo) { out.reasons.push('nuit'); out.night = true; return out; }
    if (h.precip >= o.rainMax) { out.reasons.push('pluie'); return out; }
    if (h.cape >= o.stormCape) { out.reasons.push('orage possible'); return out; }

    const hard = [], soft = [];
    const spread = gust - speed;
    if (speed < o.minSpeed - 3) hard.push('vent trop faible');
    else if (speed < o.minSpeed) soft.push('vent un peu faible');
    if (speed > o.maxSpeed + 4) hard.push('vent trop fort');
    else if (speed > o.maxSpeed) soft.push('vent un peu fort');
    if (dist !== null) {
      if (dist > o.dirTol + 20) hard.push('direction défavorable');
      else if (dist > o.dirTol) soft.push('direction limite');
    }
    if (gust > o.maxGust + 5) hard.push('rafales fortes');
    else if (gust > o.maxGust) soft.push('rafales');
    if (spread > o.maxSpread + 5) hard.push('très rafaleux');
    else if (spread > o.maxSpread) soft.push('rafaleux');

    out.reasons = hard.concat(soft);
    out.cls = hard.length ? 'no' : soft.length ? 'maybe' : 'go';
    return out;
  }

  /** Découpe la prévision brute d'un site (tableaux parallèles) en heures puis en jours. */
  function hoursOf(fc) {
    const n = fc.time.length, r = [];
    for (let i = 0; i < n; i++) {
      r.push({
        time: fc.time[i], v10: fc.v10[i], d10: fc.d10[i], g10: fc.g10[i], v80: fc.v80[i], d80: fc.d80[i],
        precip: fc.precip[i], cape: fc.cape[i], sw: fc.sw[i], cloud: fc.cloud[i], day: fc.day[i] === 1,
      });
    }
    return r;
  }

  /** Analyse un site sur toute la prévision. Retourne un tableau de jours. */
  function analyzeSite(orientations, fc, opts) {
    const o = Object.assign({}, DEFAULTS, opts);
    const days = new Map();
    hoursOf(fc).forEach(h => {
      const c = classifyHour(h, orientations, o);
      const date = String(h.time).slice(0, 10);
      if (!days.has(date)) days.set(date, []);
      days.get(date).push(c);
    });
    return [...days].map(([date, hrs]) => {
      const day = hrs.filter(x => !x.night);
      let run = 0, best = null, start = null;
      day.forEach((x, i) => {
        if (x.cls === 'go') { if (run === 0) start = i; run++; if (!best || run > best.hours) best = { from: day[start].time.slice(11, 16), to: x.time.slice(11, 16), hours: run, i0: start }; }
        else run = 0;
      });
      const go = day.filter(x => x.cls === 'go').length;
      const maybe = day.filter(x => x.cls === 'maybe').length;
      const bestRun = best ? best.hours : 0;
      return { date, hours: hrs, go, maybe, bestRun, best, enough: bestRun >= o.minRun };
    });
  }

  /** Fiabilité de la prévision selon l'éloignement (en jours depuis aujourd'hui). */
  function reliability(dayIndex) {
    if (dayIndex <= 2) return { key: 'fiable', label: 'fiable' };
    if (dayIndex <= 4) return { key: 'moyen', label: 'moyenne' };
    return { key: 'indicatif', label: 'indicative' };
  }

  /** Meilleurs créneaux (site, jour) triés par durée continue, puis par proximité. */
  function bestSlots(analyses, limit) {
    const slots = [];
    analyses.forEach(a => a.days.forEach((d, i) => { if (d.enough) slots.push({ id: a.id, name: a.name, dayIndex: i, date: d.date, hours: d.bestRun, from: d.best.from, to: d.best.to }); }));
    slots.sort((x, y) => y.hours - x.hours || x.dayIndex - y.dayIndex);
    return slots.slice(0, limit || 10);
  }

  /** Jours de la semaine en français : "mer. 3 déc." */
  function dayLabel(date) {
    const d = new Date(date + 'T12:00:00');
    return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  return { DEFAULTS, COMPASS, parseOrientation, dirDistance, dirName, classifyHour, analyzeSite, reliability, bestSlots, dayLabel, angDiff };
});

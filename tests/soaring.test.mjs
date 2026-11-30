import test from 'node:test';
import assert from 'node:assert/strict';
import Soaring from '../src/soaring.js';

const hour = (o = {}) => Object.assign({ time: '2026-12-02T13:00', v10: 18, d10: 135, g10: 24, v80: 20, d80: 135, precip: 0, cape: 0, sw: 300, cloud: 40, day: true }, o);

test('parseOrientation lit les points cardinaux français', () => {
  assert.deepEqual(Soaring.parseOrientation('E · ENE · SE · ESE').sort((a, b) => a - b), [67.5, 90, 112.5, 135]);
  assert.deepEqual(Soaring.parseOrientation('NE · N (deux décollages)').sort((a, b) => a - b), [0, 45]);
  assert.deepEqual(Soaring.parseOrientation('SE (« très bon site en sud-est »)'), [135]);
  assert.deepEqual(Soaring.parseOrientation('OSO · O · SO · NO').sort((a, b) => a - b), [225, 247.5, 270, 315]);
});

test('une heure dans le bon secteur et la bonne force est « go »', () => {
  assert.equal(Soaring.classifyHour(hour(), [135]).cls, 'go');
});

test('mauvaise direction, vent faible ou fort, pluie, orage, nuit : pas « go »', () => {
  assert.equal(Soaring.classifyHour(hour({ d10: 270 }), [135]).cls, 'no');
  assert.equal(Soaring.classifyHour(hour({ v10: 6 }), [135]).cls, 'no');
  assert.equal(Soaring.classifyHour(hour({ v10: 40, g10: 50 }), [135]).cls, 'no');
  assert.equal(Soaring.classifyHour(hour({ precip: 1 }), [135]).cls, 'no');
  assert.equal(Soaring.classifyHour(hour({ cape: 1500 }), [135]).cls, 'no');
  assert.equal(Soaring.classifyHour(hour({ day: false }), [135]).night, true);
});

test('un seul critère raté de peu donne « maybe »', () => {
  assert.equal(Soaring.classifyHour(hour({ v10: 12, g10: 16 }), [135]).cls, 'maybe');
  assert.equal(Soaring.classifyHour(hour({ d10: 135 + 50 }), [135]).cls, 'maybe');
});

test('les seuils sont réglables', () => {
  assert.equal(Soaring.classifyHour(hour({ v10: 12, g10: 16 }), [135], { minSpeed: 10 }).cls, 'go');
});

test('analyzeSite compte les heures de suite', () => {
  const t = [], f = { time: t, v10: [], d10: [], g10: [], v80: [], d80: [], precip: [], cape: [], sw: [], cloud: [], day: [] };
  for (let h = 0; h < 24; h++) {
    t.push('2026-12-02T' + String(h).padStart(2, '0') + ':00');
    const on = h >= 11 && h <= 14;
    f.v10.push(on ? 18 : 3); f.d10.push(135); f.g10.push(on ? 24 : 5); f.v80.push(20); f.d80.push(135);
    f.precip.push(0); f.cape.push(0); f.sw.push(200); f.cloud.push(10); f.day.push(h >= 8 && h <= 17 ? 1 : 0);
  }
  const [d] = Soaring.analyzeSite([135], f);
  assert.equal(d.go, 4);
  assert.equal(d.bestRun, 4);
  assert.equal(d.best.from, '11:00');
  assert.equal(d.enough, true);
});

test('la fiabilité baisse avec l\'éloignement', () => {
  assert.equal(Soaring.reliability(0).key, 'fiable');
  assert.equal(Soaring.reliability(3).key, 'moyen');
  assert.equal(Soaring.reliability(6).key, 'indicatif');
});

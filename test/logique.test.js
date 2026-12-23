import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decalerJour, heureParis, joursEntre, lireHeureSource } from '../src/lib/dates.js';
import { filtrerReleves, filtrerTous } from '../src/lib/filtre.js';
import { distanceKm, situerStations } from '../site/js/geo.js';
import { calculerVerdict, quantile } from '../src/lib/verdict.js';
import { validerConfig } from '../src/lib/config.js';

const MAINTENANT = '2026-12-23T07:00:00';
const releve = (prix, maj = '2026-12-22T08:00:00') => ({ prix, maj });
const prixGardes = (releves, carburant = 'E10') => filtrerReleves(releves, carburant, MAINTENANT).map((r) => r.prix);

test('distance : Paris-Lyon, et zéro sur place', () => {
  const paris = { latitude: 48.8566, longitude: 2.3522 };
  assert.ok(Math.abs(distanceKm(paris, { latitude: 45.764, longitude: 4.8357 }) - 391.5) < 1);
  assert.equal(distanceKm(paris, paris), 0);
});

test('position : distances recalculées, tri par prix puis distance, sans modifier l’original', () => {
  const stations = [
    { id: 'loin', prix: 1.9, latitude: 48.9, longitude: 2.3, distanceKm: 0 },
    { id: 'pres', prix: 1.9, latitude: 48.81, longitude: 2.3, distanceKm: 9 },
    { id: 'cher', prix: 2, latitude: 48.8, longitude: 2.3, distanceKm: 9 },
  ];
  const situees = situerStations(stations, { latitude: 48.8, longitude: 2.3 });
  assert.deepEqual(situees.map((s) => s.id), ['pres', 'loin', 'cher']);
  assert.equal(situees[2].distanceKm, 0);
  assert.equal(stations[0].distanceKm, 0);
});

test('dates : le faux décalage +00:00 de la source est ignoré', () => {
  assert.equal(lireHeureSource('2026-12-23T20:47:25+00:00'), '2026-12-23T20:47:25');
  assert.equal(lireHeureSource('2026-12-23 20:47:25'), '2026-12-23T20:47:25');
  assert.equal(lireHeureSource(''), null);
  assert.equal(lireHeureSource(null), null);
});

test('dates : heure de Paris en hiver, en été et au changement de jour', () => {
  assert.equal(heureParis(new Date('2026-12-23T05:00:00Z')), '2026-12-23T06:00:00');
  assert.equal(heureParis(new Date('2026-07-01T22:30:00Z')), '2026-07-02T00:30:00');
  assert.equal(decalerJour('2026-03-01', -1), '2026-02-28');
  assert.equal(joursEntre('2026-12-16T07:00:00', MAINTENANT), 7);
});

test('filtrage : un prix de 7 jours pile est gardé, au-delà il est écarté', () => {
  assert.deepEqual(prixGardes([releve(1.9, '2026-12-16T07:00:00'), releve(1.8, '2026-12-16T06:59:59')]), [1.9]);
});

test('filtrage : prix hors bornes, illisibles ou sans date', () => {
  assert.deepEqual(prixGardes([releve(1.9), releve(0.019), releve(19), releve(NaN), releve(1.9, null)]), [1.9]);
  assert.deepEqual(prixGardes([releve(0.75)], 'E85'), [0.75]);
});

test('filtrage : écart à la médiane, seulement à partir de 5 stations', () => {
  const normaux = [1.88, 1.9, 1.92, 1.95];
  assert.deepEqual(prixGardes([...normaux, 2.9].map((p) => releve(p))), normaux);
  assert.deepEqual(prixGardes([releve(1.9), releve(2.9)]), [1.9, 2.9]);
});

test('filtrage : chaque carburant est comparé à sa propre médiane', () => {
  const releves = [
    ...Array(6).fill({ ...releve(1.9), carburant: 'E10' }), ...Array(6).fill({ ...releve(0.8), carburant: 'E85' }),
  ];
  assert.equal(filtrerTous(releves, MAINTENANT).length, 12);
});

/** n jours consécutifs avant le 23 décembre, puis le prix du jour. */
const serie = (passe, jour) => [
  ...passe.map((moyenne, i) => ({ date: decalerJour('2026-12-23', i - passe.length), moyenne })),
  { date: '2026-12-23', moyenne: jour },
];
const montee = Array.from({ length: 30 }, (_, i) => 1.8 + i / 100); // 1,80 à 2,09

test('verdict : bas, haut, normal et seuils inclus', () => {
  assert.equal(calculerVerdict(serie(montee, 1.81)).libelle, 'Fais le plein');
  assert.equal(calculerVerdict(serie(montee, 2.08)).libelle, 'Attends');
  assert.equal(calculerVerdict(serie(montee, 1.95)).libelle, 'Prix normal');
  assert.equal(calculerVerdict(serie(montee, quantile(montee, 0.25))).code, 'plein');
  assert.equal(calculerVerdict(serie(montee, quantile(montee, 0.75))).code, 'attends');
});

test('verdict : il faut 14 jours dans les 30 derniers', () => {
  assert.equal(calculerVerdict(serie(montee.slice(0, 13), 1.8)).libelle, 'Historique insuffisant');
  assert.notEqual(calculerVerdict(serie(montee.slice(0, 14), 1.8)).code, 'insuffisant');
  const ancien = montee.map((moyenne, i) => ({ date: decalerJour('2026-10-01', i), moyenne }));
  assert.equal(calculerVerdict([...ancien, { date: '2026-12-23', moyenne: 1.8 }]).joursCompares, 0);
  assert.equal(calculerVerdict([]).code, 'insuffisant');
});

test('verdict : les jours plus vieux que 30 jours ne comptent pas', () => {
  const vieux = Array(30).fill(1);
  assert.equal(calculerVerdict(serie([...vieux, ...montee], 1.81)).code, 'plein');
});

test('verdict : prix parfaitement stables', () => {
  assert.equal(calculerVerdict(serie(Array(30).fill(1.9), 1.9)).code, 'normal');
  assert.equal(calculerVerdict(serie(Array(30).fill(1.9), 1.85)).code, 'plein');
});

test('configuration : valeurs invalides signalées', () => {
  const bonne = { codePostal: '75001', rayonKm: 10, carburant: 'E10', volumePleinL: 45, consommationL100: 6.5 };
  assert.equal(validerConfig(bonne), bonne);
  assert.throws(() => validerConfig({ ...bonne, carburant: 'Diesel', rayonKm: '10' }), /rayonKm|carburant/);
  assert.throws(() => validerConfig({ ...bonne, codePostal: 1000 }), /codePostal/);
});

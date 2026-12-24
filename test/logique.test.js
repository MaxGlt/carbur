import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decalerJour, heureParis, joursEntre, lireHeureSource } from '../src/lib/dates.js';
import { filtrerReleves, filtrerTous } from '../src/lib/filtre.js';
import { distanceKm } from '../site/js/geo.js';
import { calculerVerdict, quantile, serieComparable, serieMoyenne } from '../site/js/verdict.js';
import { analyserZone } from '../site/js/zone.js';
import { validerConfig } from '../src/lib/config.js';

const MAINTENANT = '2026-12-23T07:00:00';
const releve = (prix, maj = '2026-12-22T08:00:00', latitude = 48.8) => ({ prix, maj, station: { latitude, longitude: 2.3 } });
const prixGardes = (releves, carburant = 'E10') => filtrerReleves(releves, carburant, MAINTENANT).map((r) => r.prix);

test('distance : Paris-Lyon, et zéro sur place', () => {
  const paris = { latitude: 48.8566, longitude: 2.3522 };
  assert.ok(Math.abs(distanceKm(paris, { latitude: 45.764, longitude: 4.8357 }) - 391.5) < 1);
  assert.equal(distanceKm(paris, paris), 0);
});

const historique = {
  dates: ['2026-12-22', '2026-12-23'],
  maj: { pres: '2026-12-23T06:00:00', loin: '2026-12-22T06:00:00' },
  prix: { pres: [1900, 1950], loin: [1800, 1800], parti: [1850, 0] },
};
const fiches = {
  pres: { latitude: 48.81, longitude: 2.3 }, loin: { latitude: 48.9, longitude: 2.3 }, parti: { latitude: 48.8, longitude: 2.3 },
};
const zone = (rayonKm, depart = { latitude: 48.8, longitude: 2.3 }) =>
  analyserZone({ fiches, historique, jour: '2026-12-23', depart, rayonKm });

test('zone : seules les stations du rayon comptent', () => {
  const vue = zone(5);
  assert.deepEqual(vue.stations.map((s) => s.id), ['pres']);
  assert.deepEqual(vue.serie, [
    { date: '2026-12-22', moyenne: 1.875, stations: 2 }, { date: '2026-12-23', moyenne: 1.95, stations: 1 },
  ]);
  assert.equal(vue.verdict.code, 'insuffisant');
  assert.equal(vue.stations[0].maj, '2026-12-23T06:00:00');
});

test('zone : tout suivre, ou ne rien trouver', () => {
  assert.deepEqual(zone(Infinity).stations.map((s) => s.id), ['loin', 'pres']); // de la moins chère à la plus chère
  assert.equal(zone(5, { latitude: 45.7, longitude: 4.8 }), null);
  assert.equal(zone(0.5), null); // la seule station proche n'a plus de prix récent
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

test('filtrage : la médiane est locale, pas régionale', () => {
  const paris = Array(5).fill(releve(1.16));
  const loin = Array(20).fill(releve(0.85, undefined, 48.3));
  assert.equal(prixGardes([...paris, ...loin], 'E85').length, 25);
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

test('série : moyenne par jour, triée', () => {
  assert.deepEqual(serieMoyenne({ '2026-01-02': { a: 2 }, '2026-01-01': { a: 1, b: 2 } }), [
    { date: '2026-01-01', moyenne: 1.5, stations: 2 }, { date: '2026-01-02', moyenne: 2, stations: 1 },
  ]);
});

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

test('verdict : à moins d’un centime de la médiane, le prix est normal', () => {
  const plat = Array.from({ length: 30 }, (_, i) => 1.9 + (i % 5) / 1000); // médiane 1,902
  const verdict = calculerVerdict(serie(plat, 1.911));
  assert.equal(verdict.code, 'normal');
  assert.equal(verdict.negligeable, true);
  assert.equal(calculerVerdict(serie(plat, 1.912)).code, 'attends');
  assert.equal(calculerVerdict(serie(plat, 1.892)).code, 'plein');
});

/** Jours de relevés jusqu'au 23 décembre : prix(i) rend { station: prix } pour le i-ème jour. */
const relevesSur = (n, prix) => Object.fromEntries(Array.from({ length: n }, (_, i) => [
  decalerJour('2026-12-23', i - n + 1),
  prix(i),
]));

test('stations comparables : le retour d’une station chère ne crée pas de hausse', () => {
  const s = serieComparable(relevesSur(20, (i) => ({ a: 1.8, b: 1.85, ...(i % 4 === 3 && { chere: 2.3 }) })));
  assert.equal(new Set(s.map((p) => p.moyenne)).size, 1);
  assert.equal(s.at(-1).moyenne, 1.98333); // calée sur la moyenne réelle du dernier jour
  assert.equal(calculerVerdict(s).code, 'normal');
});

test('stations comparables : une hausse vue au retour d’une station absente est bien comptée', () => {
  const s = serieComparable(relevesSur(20, (i) => (i < 5 || i > 14 ? { a: 1.8 + (i > 14) / 10, b: 1.9 + (i > 14) / 10 } : { c: 2 })));
  assert.ok(Math.abs(s.at(-1).moyenne - s[0].moyenne - 0.1) < 1e-4);
});

test('stations comparables : fenêtre de 30 jours avant le dernier relevé', () => {
  assert.equal(serieComparable(relevesSur(60, () => ({ a: 1.8 }))).length, 31);
  assert.deepEqual(serieComparable({}), []);
});

test('configuration : valeurs invalides signalées', () => {
  const bonne = { codePostal: '75001', rayonKm: 10, carburant: 'E10', volumePleinL: 45, consommationL100: 6.5, departements: ['75', '92'], region: 'Paris' };
  assert.equal(validerConfig(bonne), bonne);
  assert.throws(() => validerConfig({ ...bonne, carburant: 'Diesel', rayonKm: '10' }), /rayonKm|carburant/);
  assert.throws(() => validerConfig({ ...bonne, codePostal: 1000 }), /codePostal/);
  assert.throws(() => validerConfig({ ...bonne, codePostal: '69001' }), /départements suivis/);
  assert.throws(() => validerConfig({ ...bonne, departements: [75] }), /departements/);
});

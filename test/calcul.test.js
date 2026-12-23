import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculerEconomie, meilleureStation } from '../site/js/calcul.js';

const proche = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('économie nette : coût du détour déduit', () => {
  const r = calculerEconomie({ prixReference: 2, prixStation: 1.9, volumeL: 45, consommationL100: 6.5, detourKm: 10 });
  proche(r.brute, 4.5);
  proche(r.coutDetour, 1.235);
  proche(r.nette, 3.265);
});

test('économie nette : un long détour fait perdre de l’argent', () => {
  const r = calculerEconomie({ prixReference: 2, prixStation: 1.99, volumeL: 45, consommationL100: 6.5, detourKm: 20 });
  assert.ok(r.nette < 0);
});

test('meilleure station : aller-retour compté, référence gardée si rien ne vaut le détour', () => {
  const reference = { id: 'a', prix: 2, distanceKm: 1 };
  const reglages = { volumeL: 45, consommationL100: 6.5 };
  const loin = { id: 'b', prix: 1.9, distanceKm: 30 };
  const pres = { id: 'c', prix: 1.92, distanceKm: 2 };
  assert.equal(meilleureStation([reference, loin, pres], reference, reglages).station.id, 'c');
  assert.equal(meilleureStation([reference, loin], reference, reglages).station.id, 'a');
});

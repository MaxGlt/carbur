import { readFile } from 'node:fs/promises';
import { CARBURANTS } from './filtre.js';
import { ecrireJson } from './stockage.js';
import { geocoder } from './source.js';

export const RACINE = new URL('../../', import.meta.url);
const FICHIER = new URL('config.json', RACINE);

export function validerConfig(c) {
  const erreurs = [];
  if (!/^\d{5}$/.test(c.codePostal)) erreurs.push('codePostal : 5 chiffres entre guillemets');
  if (!CARBURANTS.includes(c.carburant)) erreurs.push(`carburant : ${CARBURANTS.join(', ')}`);
  for (const [cle, max] of [['rayonKm', 100], ['volumePleinL', 200], ['consommationL100', 50]]) {
    if (typeof c[cle] !== 'number' || !(c[cle] > 0 && c[cle] <= max)) {
      erreurs.push(`${cle} : nombre entre 0 et ${max}`);
    }
  }
  if (erreurs.length) throw new Error(`config.json invalide\n- ${erreurs.join('\n- ')}`);
  return c;
}

export const lireConfig = async () => validerConfig(JSON.parse(await readFile(FICHIER, 'utf8')));

/** Géocode le code postal s'il est nouveau et enregistre le résultat dans config.json. */
export async function assurerCoordonnees(config) {
  if (config.coordonnees?.codePostal === config.codePostal) return config;
  const complete = {
    ...config,
    coordonnees: { codePostal: config.codePostal, ...(await geocoder(config.codePostal)) },
  };
  await ecrireJson(FICHIER, complete);
  console.log(`Coordonnées enregistrées : ${complete.coordonnees.commune}`);
  return complete;
}

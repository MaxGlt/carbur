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
  if (!Array.isArray(c.departements) || !c.departements.length || !c.departements.every((d) => typeof d === 'string' && /^\d{2,3}$/.test(d))) {
    erreurs.push('departements : liste de numéros entre guillemets, par exemple ["75", "92"]');
  } else if (!c.departements.some((d) => String(c.codePostal).startsWith(d))) {
    erreurs.push('codePostal : doit être dans un des départements suivis');
  }
  if (!c.region) erreurs.push('region : nom de la zone suivie, affiché sur le site');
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

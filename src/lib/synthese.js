import { decalerJour } from './dates.js';
import { CARBURANTS } from './filtre.js';

/**
 * Prépare les fichiers du site : un résumé commun, et un historique d'un an par carburant.
 * Le site y choisit les stations proches du visiteur, puis calcule moyenne et verdict.
 */
export function synthetiser(config, { stations, jours, actuel }) {
  const jour = Object.keys(jours).sort().at(-1);
  if (!jour) throw new Error('Aucune donnée : lance « npm run import » ou « npm run collecte ».');
  const debut = decalerJour(jour, -365);
  const dates = Object.keys(jours).filter((d) => d > debut).sort();

  const historiques = {};
  for (const carburant of CARBURANTS.filter((c) => jours[jour][c])) {
    const ids = new Set(dates.flatMap((d) => Object.keys(jours[d][carburant] ?? {})));
    historiques[carburant] = {
      dates,
      maj: actuel.majs[carburant],
      // Prix en millièmes d'euro, dans l'ordre des dates ; 0 : aucun prix ce jour-là.
      prix: Object.fromEntries([...ids].map((id) => [
        id, dates.map((d) => Math.round((jours[d][carburant]?.[id] ?? 0) * 1000)),
      ])),
    };
  }
  const utiles = new Set(Object.values(historiques).flatMap((h) => Object.keys(h.prix)));
  return {
    resume: {
      config, jour, carburants: Object.keys(historiques),
      stations: Object.fromEntries(Object.entries(stations).filter(([id]) => utiles.has(id))),
    },
    historiques,
  };
}

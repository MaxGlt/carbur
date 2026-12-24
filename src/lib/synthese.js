import { decalerJour } from './dates.js';
import { CARBURANTS } from './filtre.js';
import { serieMoyenne } from './stockage.js';
import { calculerVerdict, serieComparable } from './verdict.js';

const arrondir = (n) => Number(n.toFixed(4));

const relevesDe = (jours, carburant) =>
  Object.fromEntries(Object.entries(jours).filter(([, j]) => j[carburant]).map(([date, j]) => [date, j[carburant]]));

/** Prépare tout ce que le site affiche, pour chaque carburant vendu le dernier jour. */
export function synthetiser(config, { stations, jours }) {
  const jour = Object.keys(jours).sort().at(-1);
  if (!jour) throw new Error('Aucune donnée : lance « npm run import » ou « npm run collecte ».');
  const debut = decalerJour(jour, -365);

  const carburants = {};
  for (const carburant of CARBURANTS.filter((c) => jours[jour][c])) {
    const serie = serieMoyenne(jours, carburant);
    carburants[carburant] = {
      moyenne: arrondir(serie.at(-1).moyenne),
      verdict: calculerVerdict(serieComparable(relevesDe(jours, carburant))),
      releves: Object.entries(jours[jour][carburant]).map(([id, releve]) => ({ id, ...releve })),
      serie: serie.filter((p) => p.date > debut).map((p) => ({ ...p, moyenne: arrondir(p.moyenne) })),
    };
  }
  const utiles = new Set(Object.values(carburants).flatMap((c) => c.releves.map((r) => r.id)));
  return {
    config, jour, carburants,
    stations: Object.fromEntries(Object.entries(stations).filter(([id]) => utiles.has(id))),
  };
}

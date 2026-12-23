import { decalerJour } from './dates.js';
import { distanceKm } from '../../site/js/geo.js';
import { serieMoyenne } from './stockage.js';
import { calculerVerdict } from './verdict.js';

const arrondir = (n, d) => Number(n.toFixed(d));

/** Prépare tout ce que le site affiche. */
export function synthetiser(config, { stations, jours }) {
  const serie = serieMoyenne(jours);
  const dernier = serie.at(-1);
  if (!dernier) throw new Error('Aucune donnée : lance « npm run import » ou « npm run collecte ».');
  const debut = decalerJour(dernier.date, -365);

  return {
    config,
    jour: dernier.date,
    moyenne: arrondir(dernier.moyenne, 4),
    verdict: calculerVerdict(serie),
    stations: Object.entries(jours[dernier.date])
      .map(([id, releve]) => ({
        id, ...stations[id], ...releve,
        distanceKm: arrondir(distanceKm(config.coordonnees, stations[id]), 2),
      }))
      .sort((a, b) => a.prix - b.prix || a.distanceKm - b.distanceKm),
    serie: serie
      .filter((p) => p.date > debut)
      .map((p) => ({ ...p, moyenne: arrondir(p.moyenne, 4) })),
  };
}

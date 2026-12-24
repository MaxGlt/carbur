import { distanceKm } from './geo.js';
import { calculerVerdict, serieComparable, serieMoyenne } from './verdict.js';

/**
 * Tout ce qu'il faut afficher autour d'un point.
 * @param rayonKm rayon de recherche ; Infinity pour toutes les stations suivies
 * @returns null si aucune station n'a de prix récent dans ce rayon
 */
export function analyserZone({ fiches, historique, jour, depart, rayonKm }) {
  const { dates, prix, maj } = historique;
  const proches = Object.keys(prix)
    .map((id) => ({ id, ...fiches[id], distanceKm: distanceKm(depart, fiches[id]) }))
    .filter((s) => s.distanceKm <= rayonKm);

  const jours = {};
  for (const { id } of proches) {
    prix[id].forEach((p, i) => {
      if (p) (jours[dates[i]] ??= {})[id] = p / 1000;
    });
  }
  if (!jours[jour]) return null;

  const serie = serieMoyenne(jours);
  return {
    moyenne: serie.at(-1).moyenne,
    serie,
    verdict: calculerVerdict(serieComparable(jours)),
    stations: proches
      .filter((s) => jours[jour][s.id])
      .map((s) => ({ ...s, prix: jours[jour][s.id], maj: maj[s.id] }))
      .sort((a, b) => a.prix - b.prix || a.distanceKm - b.distanceKm),
  };
}

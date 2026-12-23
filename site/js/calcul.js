/**
 * Économie réelle d'un plein fait dans une autre station que la station de référence.
 * Le carburant brûlé pendant le détour est compté au prix de la station choisie.
 */
export function calculerEconomie({ prixReference, prixStation, volumeL, consommationL100, detourKm }) {
  const brute = (prixReference - prixStation) * volumeL;
  const coutDetour = (detourKm * consommationL100 * prixStation) / 100;
  return { brute, coutDetour, nette: brute - coutDetour };
}

/** Station la plus avantageuse, détour aller-retour compris (la référence n'impose aucun détour). */
export function meilleureStation(stations, reference, { volumeL, consommationL100 }) {
  let meilleure = { station: reference, nette: 0 };
  for (const station of stations) {
    if (station.id === reference.id) continue;
    const { nette } = calculerEconomie({
      prixReference: reference.prix, prixStation: station.prix, volumeL, consommationL100,
      detourKm: 2 * station.distanceKm,
    });
    if (nette > meilleure.nette) meilleure = { station, nette };
  }
  return meilleure;
}

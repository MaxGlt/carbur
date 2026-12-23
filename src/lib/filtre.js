import { joursEntre } from './dates.js';

export const AGE_MAX_JOURS = 7;
/** Écart maximal à la médiane locale, appliqué à partir de 5 stations. */
export const ECART_MAX_MEDIANE = 0.3;
const MINIMUM_POUR_MEDIANE = 5;

/** Bornes de vraisemblance, en €/L : elles visent les erreurs de saisie. */
export const BORNES = {
  Gazole: [0.8, 4],
  SP95: [0.8, 4],
  SP98: [0.8, 4],
  E10: [0.8, 4],
  E85: [0.3, 2.5],
  GPLc: [0.3, 2.5],
};

export const CARBURANTS = Object.keys(BORNES);

export function mediane(valeurs) {
  const v = [...valeurs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Garde les relevés récents et plausibles.
 * @param releves [{ prix, maj, ... }], maj en heure locale
 * @param maintenant heure locale de référence
 */
export function filtrerReleves(releves, carburant, maintenant) {
  const [min, max] = BORNES[carburant];
  const plausibles = releves.filter(
    (r) =>
      Number.isFinite(r.prix) && r.prix >= min && r.prix <= max &&
      r.maj && joursEntre(r.maj, maintenant) <= AGE_MAX_JOURS,
  );
  if (plausibles.length < MINIMUM_POUR_MEDIANE) return plausibles;
  const med = mediane(plausibles.map((r) => r.prix));
  return plausibles.filter((r) => Math.abs(r.prix - med) / med <= ECART_MAX_MEDIANE);
}

/** Filtre chaque carburant séparément : les niveaux de prix ne sont pas comparables entre eux. */
export const filtrerTous = (releves, maintenant) =>
  CARBURANTS.flatMap((c) => filtrerReleves(releves.filter((r) => r.carburant === c), c, maintenant));

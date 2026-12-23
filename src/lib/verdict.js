import { decalerJour } from './dates.js';

export const FENETRE_JOURS = 30;
export const MINIMUM_JOURS = 14;

/** Quantile avec interpolation linéaire. */
export function quantile(valeurs, q) {
  const v = [...valeurs].sort((a, b) => a - b);
  const pos = (v.length - 1) * q;
  const bas = Math.floor(pos);
  const haut = Math.ceil(pos);
  return v[bas] + (v[haut] - v[bas]) * (pos - bas);
}

/**
 * Situe le dernier prix moyen parmi ceux des 30 jours précédents.
 * @param serie [{ date, moyenne }] triée par date ; le dernier élément est le jour comparé
 */
export function calculerVerdict(serie) {
  const jour = serie.at(-1);
  const debut = jour && decalerJour(jour.date, -FENETRE_JOURS);
  const passe = jour
    ? serie.filter((p) => p.date >= debut && p.date < jour.date).map((p) => p.moyenne)
    : [];
  if (passe.length < MINIMUM_JOURS) {
    return { code: 'insuffisant', libelle: 'Historique insuffisant', joursCompares: passe.length };
  }
  const seuilBas = quantile(passe, 0.25);
  const seuilHaut = quantile(passe, 0.75);
  const base = { joursCompares: passe.length, seuilBas, seuilHaut };
  // Prix parfaitement stables : les deux seuils se confondent avec le prix du jour.
  const stable = jour.moyenne === seuilBas && jour.moyenne === seuilHaut;
  if (!stable && jour.moyenne <= seuilBas) return { code: 'plein', libelle: 'Fais le plein', ...base };
  if (!stable && jour.moyenne >= seuilHaut) return { code: 'attends', libelle: 'Attends', ...base };
  return { code: 'normal', libelle: 'Prix normal', ...base };
}

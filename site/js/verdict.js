// Calculs partagés par le site et les tests : tout part de { date: { idStation: prix } }.

export const FENETRE_JOURS = 30;
export const MINIMUM_JOURS = 14;
/** Écart à la médiane, en €/L, sous lequel la différence est jugée négligeable. */
export const ECART_NEGLIGEABLE = 0.01;

/** Décale un jour « AAAA-MM-JJ » de n jours. */
export function decalerJour(jour, n) {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const moyenne = (valeurs) => valeurs.reduce((s, v) => s + v, 0) / valeurs.length;

/** Prix moyen par jour, trié par date. */
export const serieMoyenne = (jours) =>
  Object.keys(jours).sort().map((date) => {
    const prix = Object.values(jours[date]);
    return { date, moyenne: moyenne(prix), stations: prix.length };
  });

/** Quantile avec interpolation linéaire. */
export function quantile(valeurs, q) {
  const v = [...valeurs].sort((a, b) => a - b);
  const pos = (v.length - 1) * q;
  const bas = Math.floor(pos);
  const haut = Math.ceil(pos);
  return v[bas] + (v[haut] - v[bas]) * (pos - bas);
}

/**
 * Évolution du prix à stations comparables sur la fenêtre du verdict.
 *
 * La liste des stations change chaque jour : une station chère qui revient ferait monter la
 * moyenne sans vraie hausse. On sépare donc le niveau propre à chaque station de l'effet du
 * jour (prix = niveau de la station + effet du jour), puis on cale la série sur le prix moyen
 * réel du dernier jour.
 */
export function serieComparable(jours) {
  const dernier = Object.keys(jours).sort().at(-1);
  if (!dernier) return [];
  const debut = decalerJour(dernier, -FENETRE_JOURS);
  const dates = Object.keys(jours).filter((d) => d >= debut).sort();
  const releves = dates.flatMap((date, d) => Object.entries(jours[date]).map(([id, prix]) => ({ d, id, prix })));

  const effets = dates.map(() => 0);
  const niveaux = new Map();
  for (let tour = 0; tour < 500; tour++) {
    moyenner(releves, (r) => r.id, (r) => r.prix - effets[r.d]).forEach((m, id) => niveaux.set(id, m));
    let ecart = 0;
    moyenner(releves, (r) => r.d, (r) => r.prix - niveaux.get(r.id)).forEach((m, d) => {
      ecart = Math.max(ecart, Math.abs(m - effets[d]));
      effets[d] = m;
    });
    if (ecart < 1e-7) break;
  }
  const calage = moyenne(Object.values(jours[dernier])) - effets.at(-1);
  // Arrondi : le calcul est itératif, et des prix stables doivent donner une série plate.
  return dates.map((date, d) => ({ date, moyenne: Number((effets[d] + calage).toFixed(5)) }));
}

function moyenner(elements, cle, valeur) {
  const cumuls = new Map();
  for (const e of elements) {
    const c = cumuls.get(cle(e)) ?? { somme: 0, n: 0 };
    c.somme += valeur(e);
    c.n++;
    cumuls.set(cle(e), c);
  }
  return new Map([...cumuls].map(([k, { somme, n }]) => [k, somme / n]));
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
  // Quand les prix bougent peu, les seuils se touchent : un centime ne doit pas changer le verdict.
  const ecart = jour.moyenne - quantile(passe, 0.5);
  const negligeable = Math.abs(ecart) < ECART_NEGLIGEABLE - 1e-9;
  if (negligeable && (jour.moyenne <= seuilBas || jour.moyenne >= seuilHaut)) {
    return { code: 'normal', libelle: 'Prix normal', negligeable: true, ...base };
  }
  if (jour.moyenne <= seuilBas) return { code: 'plein', libelle: 'Fais le plein', ...base };
  if (jour.moyenne >= seuilHaut) return { code: 'attends', libelle: 'Attends', ...base };
  return { code: 'normal', libelle: 'Prix normal', ...base };
}

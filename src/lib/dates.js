// Les dates de mise à jour de la source sont à l'heure de Paris. Le flux
// instantané leur ajoute « +00:00 », mais ce décalage est faux : on l'ignore.
// Partout ici, une « heure locale » est une chaîne « AAAA-MM-JJTHH:MM:SS ».

const FORMAT_PARIS = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** Heure de Paris correspondant à un instant. */
export const heureParis = (date) => FORMAT_PARIS.format(date).replace(' ', 'T');

/** Normalise une date de la source en heure locale, ou null si elle est illisible. */
export function lireHeureSource(texte) {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/.exec(texte ?? '');
  if (!m) return null;
  const locale = `${m[1]}T${m[2]}`;
  return Number.isNaN(Date.parse(`${locale}Z`)) ? null : locale;
}

/** Nombre de jours (décimal) entre deux heures locales. */
export const joursEntre = (debut, fin) =>
  (Date.parse(`${fin}Z`) - Date.parse(`${debut}Z`)) / 86_400_000;

/** Décale un jour « AAAA-MM-JJ » de n jours. */
export function decalerJour(jour, n) {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

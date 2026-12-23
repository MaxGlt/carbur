import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';

const MOIS = /^\d{4}-\d{2}\.json$/;
const trier = (objet) => Object.fromEntries(Object.entries(objet).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Écrit via un fichier temporaire : une interruption ne laisse jamais un fichier à moitié écrit. */
export async function ecrireJson(url, contenu, texte = JSON.stringify(contenu, null, 1)) {
  const temporaire = new URL(`${url.href}.tmp`);
  await writeFile(temporaire, `${texte}\n`);
  await rename(temporaire, url);
}

/** Une ligne par jour et par carburant : fichiers compacts, et différences git lisibles. */
function formaterMois(zone, jours) {
  const lignes = Object.entries(jours).map(([jour, carburants]) => {
    const detail = Object.entries(carburants).map(([c, releves]) => `  "${c}": ${JSON.stringify(trier(releves))}`);
    return ` "${jour}": {\n${detail.join(',\n')}\n }`;
  });
  return `{"zone": ${JSON.stringify(zone)},\n"jours": {\n${lignes.join(',\n')}\n}}`;
}

async function lireJson(url, defaut) {
  try {
    return JSON.parse(await readFile(url, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return defaut;
    throw e;
  }
}

/** Les relevés ne sont comparables que pour une même zone. */
export const zoneDe = ({ codePostal, rayonKm }) => ({ codePostal, rayonKm });

export class ZoneDifferente extends Error {
  constructor(zone) {
    super(
      `Les données enregistrées concernent une autre configuration (${Object.values(zone).join(', ')}).\n` +
        "Relance l'import des archives : « npm run import », ou onglet Actions > Run workflow en cochant l'import.",
    );
  }
}

/** Lit tout l'historique : { stations, jours: { date: { carburant: { idStation: { prix, maj } } } } }. */
export async function lireDonnees(dossier, config) {
  const attendue = JSON.stringify(zoneDe(config));
  const jours = {};
  const fichiers = await readdir(dossier).catch(() => []);
  for (const nom of fichiers.filter((f) => MOIS.test(f)).sort()) {
    const mois = await lireJson(new URL(nom, dossier));
    if (JSON.stringify(mois.zone) !== attendue) throw new ZoneDifferente(mois.zone);
    Object.assign(jours, mois.jours);
  }
  return { stations: await lireJson(new URL('stations.json', dossier), {}), jours };
}

/** Écrit les mois demandés (tous par défaut) et les fiches des stations. */
export async function ecrireDonnees(dossier, config, { stations, jours }, moisModifies) {
  await mkdir(dossier, { recursive: true });
  const parMois = {};
  for (const [jour, releves] of Object.entries(jours)) {
    (parMois[jour.slice(0, 7)] ??= {})[jour] = releves;
  }
  await ecrireJson(new URL('stations.json', dossier), trier(stations));
  for (const mois of moisModifies ?? Object.keys(parMois)) {
    await ecrireJson(new URL(`${mois}.json`, dossier), null, formaterMois(zoneDe(config), trier(parMois[mois])));
  }
}

/** Supprime les fichiers mensuels hors de la liste (après un changement de zone). */
export async function supprimerAutresMois(dossier, moisGardes) {
  for (const nom of await readdir(dossier)) {
    if (MOIS.test(nom) && !moisGardes.includes(nom.slice(0, 7))) await rm(new URL(nom, dossier));
  }
}

/** Range les relevés d'un jour. Une nouvelle collecte remplace celle du même jour. */
export function enregistrerJour(donnees, jour, releves) {
  const parCarburant = {};
  for (const { carburant, station, prix, maj } of releves) {
    (parCarburant[carburant] ??= {})[station.id] = { prix, maj };
  }
  donnees.jours[jour] = parCarburant;
  for (const { station: { id, ...fiche } } of releves) donnees.stations[id] = fiche;
}

/** Prix moyen d'un carburant par jour, trié par date. */
export function serieMoyenne(jours, carburant) {
  return Object.keys(jours)
    .sort()
    .filter((date) => jours[date][carburant])
    .map((date) => {
      const prix = Object.values(jours[date][carburant]).map((r) => r.prix);
      return { date, moyenne: prix.reduce((s, p) => s + p, 0) / prix.length, stations: prix.length };
    });
}

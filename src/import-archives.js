// Import des 12 derniers mois d'archives. À lancer une fois, puis après chaque
// changement des départements suivis.
import { HEURE_RELEVE, joursEntreDates, lireArchive, prixALInstant, regrouper } from './lib/archives.js';
import { assurerCoordonnees, lireConfig, RACINE } from './lib/config.js';
import { decalerJour, heureParis } from './lib/dates.js';
import { AGE_MAX_JOURS, filtrerTous } from './lib/filtre.js';
import { telecharger, URL_ARCHIVES } from './lib/source.js';
import {
  ecrireDonnees, enregistrerJour, lireDonnees, supprimerAutresMois, ZoneDifferente,
} from './lib/stockage.js';
import { lireXmlDuZip } from './lib/zip.js';

const DOSSIER = new URL('data/', RACINE);

try {
  const config = await assurerCoordonnees(await lireConfig());

  let existantes = { stations: {}, jours: {}, actuel: null };
  let nouvelleZone = false;
  try {
    existantes = await lireDonnees(DOSSIER, config);
  } catch (e) {
    if (!(e instanceof ZoneDifferente)) throw e;
    nouvelleZone = true;
    console.log('La zone (ou le format des données) a changé : l’historique est reconstruit.');
  }

  const hier = decalerJour(heureParis(new Date()).slice(0, 10), -1);
  const premier = decalerJour(hier, -364);
  const anneeDebut = Number(decalerJour(premier, -AGE_MAX_JOURS).slice(0, 4));

  const stations = new Map();
  for (let annee = anneeDebut; annee <= Number(hier.slice(0, 4)); annee++) {
    console.log(`Archive ${annee} : téléchargement…`);
    const zip = await telecharger(`${URL_ARCHIVES}${annee}`, async (r) => Buffer.from(await r.arrayBuffer()), {
      limiteMs: 300_000,
    });
    for await (const s of lireArchive(lireXmlDuZip(zip), config)) {
      const connue = stations.get(s.station.id);
      stations.set(s.station.id, {
        station: s.station,
        carburants: s.carburants.concat(connue?.carburants ?? []),
      });
    }
  }

  const historiques = [...stations.values()].map(({ station, carburants }) => ({
    station, carburants: Object.entries(regrouper(carburants)),
  }));
  const importees = { stations: {}, jours: {}, actuel: null };
  for (const jour of joursEntreDates(premier, hier)) {
    if (existantes.jours[jour]) continue; // les vrais relevés priment sur la reconstitution
    const instant = `${jour}T${HEURE_RELEVE}`;
    const bruts = [];
    for (const { station, carburants } of historiques) {
      for (const [carburant, historique] of carburants) {
        const p = prixALInstant(historique, instant);
        if (p) bruts.push({ carburant, station, prix: p.prix, maj: p.maj });
      }
    }
    const valides = filtrerTous(bruts, instant);
    if (valides.length) enregistrerJour(importees, jour, valides);
  }
  const nombre = Object.keys(importees.jours).length;
  if (!nombre && !Object.keys(existantes.jours).length) {
    throw new Error('Aucun prix exploitable dans les archives : données inchangées.');
  }

  const donnees = {
    stations: { ...importees.stations, ...existantes.stations },
    jours: { ...importees.jours, ...existantes.jours },
    actuel: [importees.actuel, existantes.actuel].filter(Boolean).sort((a, b) => (a.jour < b.jour ? 1 : -1))[0],
  };
  await ecrireDonnees(DOSSIER, config, donnees);
  if (nouvelleZone) {
    await supprimerAutresMois(DOSSIER, Object.keys(donnees.jours).map((j) => j.slice(0, 7)));
  }
  console.log(`${nombre} jours importés, ${Object.keys(donnees.stations).length} stations connues.`);
} catch (e) {
  console.error(`Échec de l'import : ${e.message}`);
  process.exitCode = 1;
}

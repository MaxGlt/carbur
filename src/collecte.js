// Collecte quotidienne : un relevé par station pour la journée en cours.
import { assurerCoordonnees, lireConfig, RACINE } from './lib/config.js';
import { heureParis } from './lib/dates.js';
import { filtrerReleves } from './lib/filtre.js';
import { lireFlux, telecharger, urlFlux } from './lib/source.js';
import { ecrireDonnees, enregistrerJour, lireDonnees } from './lib/stockage.js';

const DOSSIER = new URL('data/', RACINE);

try {
  let config = await lireConfig();
  const donnees = await lireDonnees(DOSSIER, config);
  config = await assurerCoordonnees(config);

  const bruts = lireFlux(await telecharger(urlFlux(config), (r) => r.json()), config.carburant);
  const maintenant = heureParis(new Date());
  const valides = filtrerReleves(bruts, config.carburant, maintenant);
  if (!valides.length) {
    throw new Error(`Aucun prix ${config.carburant} exploitable (${bruts.length} reçus) : données inchangées.`);
  }

  const jour = maintenant.slice(0, 10);
  enregistrerJour(donnees, jour, valides);
  await ecrireDonnees(DOSSIER, config, donnees, [jour.slice(0, 7)]);
  console.log(`${jour} : ${valides.length} stations enregistrées, ${bruts.length - valides.length} prix écartés.`);
} catch (e) {
  console.error(`Échec de la collecte : ${e.message}`);
  process.exitCode = 1;
}

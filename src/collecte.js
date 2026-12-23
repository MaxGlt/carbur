// Collecte quotidienne : un relevé par station pour la journée en cours.
import { assurerCoordonnees, lireConfig, RACINE } from './lib/config.js';
import { heureParis } from './lib/dates.js';
import { filtrerTous } from './lib/filtre.js';
import { lireFlux, telecharger, urlFlux } from './lib/source.js';
import { ecrireDonnees, enregistrerJour, lireDonnees } from './lib/stockage.js';

const DOSSIER = new URL('data/', RACINE);

try {
  let config = await lireConfig();
  const donnees = await lireDonnees(DOSSIER, config);
  config = await assurerCoordonnees(config);

  const bruts = lireFlux(await telecharger(urlFlux(config), (r) => r.json()));
  const maintenant = heureParis(new Date());
  const valides = filtrerTous(bruts, maintenant);
  if (!valides.length) {
    throw new Error(`Aucun prix exploitable (${bruts.length} reçus) : données inchangées.`);
  }

  const jour = maintenant.slice(0, 10);
  enregistrerJour(donnees, jour, valides);
  await ecrireDonnees(DOSSIER, config, donnees, [jour.slice(0, 7)]);
  console.log(`${jour} : ${valides.length} prix enregistrés, ${bruts.length - valides.length} écartés.`);
} catch (e) {
  console.error(`Échec de la collecte : ${e.message}`);
  process.exitCode = 1;
}

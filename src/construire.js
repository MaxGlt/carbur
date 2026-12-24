// Construit le site statique dans dist/.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { lireConfig, RACINE } from './lib/config.js';
import { lireDonnees } from './lib/stockage.js';
import { synthetiser } from './lib/synthese.js';

const chemin = (relatif) => new URL(relatif, RACINE);

try {
  const config = await lireConfig();
  const { resume, historiques } = synthetiser(config, await lireDonnees(chemin('data/'), config));

  await rm(chemin('dist/'), { recursive: true, force: true });
  await cp(chemin('site/'), chemin('dist/'), { recursive: true });
  await mkdir(chemin('dist/vendor/'), { recursive: true });
  for (const [source, cible] of [
    ['leaflet/dist/leaflet.js', 'leaflet.js'],
    ['leaflet/dist/leaflet.css', 'leaflet.css'],
    ['leaflet/LICENSE', 'leaflet.LICENSE.txt'],
    ['chart.js/dist/chart.umd.js', 'chart.js'],
    ['chart.js/LICENSE.md', 'chart.LICENSE.txt'],
  ]) {
    await cp(chemin(`node_modules/${source}`), chemin(`dist/vendor/${cible}`));
  }
  await writeFile(chemin('dist/data.json'), JSON.stringify(resume));
  await mkdir(chemin('dist/prix/'));
  for (const [carburant, historique] of Object.entries(historiques)) {
    await writeFile(chemin(`dist/prix/${carburant}.json`), JSON.stringify(historique));
  }
  console.log(`Site construit dans dist/ : ${resume.jour}, ${Object.keys(resume.stations).length} stations, ${resume.carburants.join(', ')}.`);
} catch (e) {
  console.error(`Échec de la construction : ${e.message}`);
  process.exitCode = 1;
}

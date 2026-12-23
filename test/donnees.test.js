import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { lireArchive, lireStation, prixALInstant } from '../src/lib/archives.js';
import { choisirCommune, lireFlux, telecharger, urlFlux } from '../src/lib/source.js';
import {
  ecrireDonnees, enregistrerJour, lireDonnees, serieMoyenne, supprimerAutresMois, ZoneDifferente,
} from '../src/lib/stockage.js';
import { synthetiser } from '../src/lib/synthese.js';
import { lireXmlDuZip } from '../src/lib/zip.js';

const fixture = (nom) => readFile(new URL(`fixtures/${nom}`, import.meta.url));
const config = {
  codePostal: '75001', rayonKm: 10, carburant: 'E10', volumePleinL: 45, consommationL100: 6.5,
  coordonnees: { codePostal: '75001', latitude: 48.862351, longitude: 2.335987, commune: 'Paris 1er Arrondissement' },
};
let dossier;
before(async () => { dossier = pathToFileURL(`${await mkdtemp(join(tmpdir(), 'carbur-'))}/`); });
after(() => rm(dossier, { recursive: true }));

test('flux : conversion des enregistrements réels', async () => {
  const [r, ...autres] = lireFlux(JSON.parse(await fixture('flux.json')));
  assert.deepEqual(autres.map((a) => [a.carburant, a.prix]), [['Gazole', 2.51], ['E10', 2.32]]);
  assert.deepEqual(r, {
    carburant: 'E10',
    station: {
      id: '92230008', adresse: '192 Avenue Louis Roche', ville: 'Gennevilliers', cp: '92230',
      latitude: 48.9327, longitude: 2.3044, autoroute: false,
    },
    prix: 1.949, maj: '2026-12-22T10:34:08',
  });
  assert.throws(() => lireFlux({ error_code: 'x' }), /Format inattendu/);
  assert.match(new URL(urlFlux(config)).searchParams.get('where'), /POINT\(2\.335987 48\.862351\)', 10km/);
});

test('géocodage : arrondissement préféré à la ville entière', () => {
  const f = (name, lon, postcode = '75001') => ({ geometry: { coordinates: [lon, 48.8] }, properties: { name, postcode } });
  assert.equal(choisirCommune([f('Paris', 2.347), f('Paris 1er Arrondissement', 2.336)], '75001').longitude, 2.336);
  assert.throws(() => choisirCommune([f('Ailleurs', 1, '01000')], '75001'), /introuvable/);
});

test('téléchargement : réessaie, puis échoue clairement', async () => {
  let appels = 0;
  const requete = async () => (++appels < 3 ? { ok: false, status: 503 } : { ok: true });
  assert.equal(await telecharger('https://exemple.fr/', () => 'reçu', { requete, delaiMs: 1 }), 'reçu');
  await assert.rejects(
    telecharger('https://exemple.fr/', () => 0, { requete: async () => { throw new Error('coupure'); }, essais: 2, delaiMs: 1 }),
    /indisponible après 2 essais/,
  );
});

test('stockage : relancer le même jour ne crée pas de doublon', async () => {
  const bruts = lireFlux(JSON.parse(await fixture('flux.json')));
  for (const prix of [1.95, 1.9]) {
    const donnees = await lireDonnees(dossier, config);
    enregistrerJour(donnees, '2026-12-22', bruts);
    enregistrerJour(donnees, '2026-12-23', bruts.map((r) => ({ ...r, prix })));
    await ecrireDonnees(dossier, config, donnees, ['2026-12']);
  }
  const { jours, stations } = await lireDonnees(dossier, config);
  assert.deepEqual(Object.keys(jours), ['2026-12-22', '2026-12-23']);
  assert.equal(jours['2026-12-23'].E10['75001003'].prix, 1.9);
  assert.equal(Object.keys(stations).length, 2);
  assert.deepEqual((await readdir(dossier)).sort(), ['2026-12.json', 'stations.json']);

  const s = synthetiser(config, { jours, stations });
  assert.deepEqual(Object.keys(s.carburants), ['Gazole', 'E10']);
  assert.equal(s.carburants.E10.verdict.code, 'insuffisant');
  assert.equal(s.carburants.E10.releves.length, 2);
  assert.equal(s.carburants.Gazole.releves.length, 1);
  assert.equal(s.carburants.E10.serie.length, 2);
  assert.equal(Object.keys(s.stations).length, 2);
});

test('stockage : une autre zone est refusée, puis remplacée par l’import', async () => {
  await assert.rejects(lireDonnees(dossier, { ...config, rayonKm: 5 }), ZoneDifferente);
  await lireDonnees(dossier, { ...config, carburant: 'SP98' }); // simple choix d'affichage
  await supprimerAutresMois(dossier, ['2025-01']);
  assert.deepEqual(await readdir(dossier), ['stations.json']);
});

test('série : moyenne par jour, triée', () => {
  const s = serieMoyenne({
    '2026-01-02': { E10: { a: { prix: 2 } } },
    '2026-01-01': { E10: { a: { prix: 1 }, b: { prix: 2 } }, Gazole: { a: { prix: 9 } } },
    '2026-01-03': { Gazole: { a: { prix: 9 } } },
  }, 'E10');
  assert.deepEqual(s, [
    { date: '2026-01-01', moyenne: 1.5, stations: 2 }, { date: '2026-01-02', moyenne: 2, stations: 1 },
  ]);
});

const lire = async (morceaux) => {
  const stations = [];
  for await (const s of lireArchive(Readable.from(morceaux), config)) stations.push(s);
  return stations;
};

test('archives : zone, carburant et accents, même coupées n’importe où', async () => {
  const xml = await fixture('archive.xml');
  const octets = Array.from({ length: Math.ceil(xml.length / 7) }, (_, i) => xml.subarray(i * 7, i * 7 + 7));
  const [s, ...autres] = await lire(octets);
  assert.equal(autres.length, 0);
  assert.equal(s.station.adresse, 'Rue de lété & Cie');
  assert.equal(s.station.latitude, 48.861);
  assert.deepEqual(s.carburants.map((c) => [c.carburant, c.prix.map((p) => p.prix)]), [['Gazole', [1.5]], ['E10', [1.7, 1.75]]]);
  await assert.rejects(lire([xml.subarray(0, 900)]), /incomplète/);
});

test('archives : prix à un instant donné et ruptures', async () => {
  const [s] = await lire([await fixture('archive.xml')]);
  const prixLe = (jour) => prixALInstant(s.carburants[1], `2026-01-${jour}T07:00:00`)?.prix ?? null;
  assert.equal(prixLe('01'), null);
  assert.equal(prixLe('04'), 1.7); // le nouveau prix n'arrive qu'à 9 h
  assert.equal(prixLe('05'), 1.75);
  assert.equal(prixLe('06'), null); // rupture en cours
  assert.equal(prixLe('08'), 1.75);
});

test('archives : une rupture sans aucun prix dans l’année est conservée', () => {
  const bloc = '<pdv id="1" latitude="4886100" longitude="234100" cp="75001" pop="R">'
    + '<rupture id="5" nom="E10" debut="2026-01-03T08:00:00" fin="" type="definitive"/>';
  assert.deepEqual(lireStation(bloc, config).carburants, [
    { carburant: 'E10', prix: [], ruptures: [{ carburant: 'E10', debut: '2026-01-03T08:00:00', fin: null }] },
  ]);
});

function zipper(nom, contenu) {
  const compresse = deflateRawSync(contenu);
  const commun = Buffer.alloc(26);
  commun.writeUInt16LE(20, 0);
  commun.writeUInt16LE(8, 4);
  commun.writeUInt32LE(crc32(contenu), 10);
  commun.writeUInt32LE(compresse.length, 14);
  commun.writeUInt32LE(contenu.length, 18);
  commun.writeUInt16LE(nom.length, 22);
  const local = Buffer.concat([Buffer.from('PK\x03\x04'), commun, Buffer.from(nom), compresse]);
  const central = Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), commun, Buffer.alloc(14), Buffer.from(nom)]);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(1, 8);
  fin.writeUInt16LE(1, 10);
  fin.writeUInt32LE(central.length, 12);
  fin.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, fin]);
}

test('zip : extraction du XML', async () => {
  const xml = await fixture('archive.xml');
  const morceaux = [];
  for await (const m of lireXmlDuZip(zipper('prix.xml', xml))) morceaux.push(m);
  assert.deepEqual(Buffer.concat(morceaux), xml);
  assert.throws(() => lireXmlDuZip(Buffer.from('<html>pas un zip, mais une page d’erreur</html>')), /illisible/);
  assert.throws(() => lireXmlDuZip(zipper('lisez.txt', xml)), /Aucun fichier XML/);
});

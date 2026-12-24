import { StringDecoder } from 'node:string_decoder';
import { decalerJour, lireHeureSource } from './dates.js';
import { CARBURANTS } from './filtre.js';
import { nettoyer } from './source.js';

/** Heure de Paris à laquelle on reconstitue chaque jour : proche de celle de la collecte. */
export const HEURE_RELEVE = '07:00:00';

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const decoderEntites = (texte) =>
  texte.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (tout, hex, dec, nom) => {
    if (nom) return ENTITES[nom] ?? tout;
    return String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec));
  });

const attributs = (balise) =>
  Object.fromEntries([...balise.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, cle, v]) => [cle, v]));
const contenu = (bloc, balise) =>
  nettoyer(decoderEntites(new RegExp(`<${balise}>([^<]*)</${balise}>`).exec(bloc)?.[1] ?? ''));

/** Lit un bloc <pdv> : null si la station est hors des départements suivis ou sans coordonnées. */
export function lireStation(bloc, { departements }) {
  const a = attributs(/<pdv [^>]*>/.exec(bloc)?.[0] ?? '');
  // Coordonnées en degrés × 100 000.
  const latitude = Number(a.latitude) / 1e5;
  const longitude = Number(a.longitude) / 1e5;
  if (!a.id || !latitude || !a.longitude) return null;
  if (!departements.some((d) => a.cp?.startsWith(d))) return null;

  const balises = (nom) =>
    [...bloc.matchAll(new RegExp(`<${nom} [^>]*>`, 'g'))].map(([b]) => attributs(b));
  const prix = balises('prix')
    .map((p) => ({ carburant: p.nom, prix: Number(p.valeur), maj: lireHeureSource(p.maj) }))
    .filter((p) => p.maj);
  const ruptures = balises('rupture')
    .map((r) => ({ carburant: r.nom, debut: lireHeureSource(r.debut), fin: lireHeureSource(r.fin) }))
    .filter((r) => r.debut);
  return {
    station: {
      id: a.id, adresse: contenu(bloc, 'adresse'), ville: contenu(bloc, 'ville'), cp: a.cp,
      latitude, longitude, autoroute: a.pop === 'A',
    },
    carburants: CARBURANTS
      .map((carburant) => ({
        carburant,
        prix: prix.filter((p) => p.carburant === carburant),
        ruptures: ruptures.filter((r) => r.carburant === carburant),
      }))
      .filter((c) => c.prix.length || c.ruptures.length),
  };
}

/** Parcourt le XML en flux (400 Mo décompressés) et rend les stations de la zone. */
export async function* lireArchive(flux, config) {
  const decodeur = new StringDecoder('latin1');
  let reste = '';
  for await (const morceau of flux) {
    const blocs = (reste + decodeur.write(morceau)).split('</pdv>');
    reste = blocs.pop();
    for (const bloc of blocs) {
      const station = lireStation(bloc, config);
      if (station) yield station;
    }
  }
  if (!reste.includes('</pdv_liste>')) throw new Error('Archive XML incomplète');
}

/** Réunit les relevés d'une station répartis sur plusieurs années : { carburant: { prix, ruptures } }. */
export function regrouper(carburants) {
  const groupes = {};
  for (const { carburant, prix, ruptures } of carburants) {
    const g = (groupes[carburant] ??= { prix: [], ruptures: [] });
    g.prix.push(...prix);
    g.ruptures.push(...ruptures);
  }
  for (const g of Object.values(groupes)) g.prix.sort((a, b) => (a.maj < b.maj ? -1 : a.maj > b.maj ? 1 : 0));
  return groupes;
}

/** Prix affiché à un instant donné, ou null (aucun prix, rupture en cours). `prix` est trié par date. */
export function prixALInstant({ prix, ruptures }, instant) {
  let bas = 0;
  let haut = prix.length;
  while (bas < haut) {
    const milieu = (bas + haut) >> 1;
    if (prix[milieu].maj <= instant) bas = milieu + 1;
    else haut = milieu;
  }
  const dernier = prix[bas - 1];
  if (!dernier) return null;
  const enRupture = ruptures.some(
    (r) => r.debut <= instant && (!r.fin || r.fin > instant) && r.debut >= dernier.maj,
  );
  return enRupture ? null : dernier;
}

export function joursEntreDates(premier, dernier) {
  const jours = [];
  for (let j = premier; j <= dernier; j = decalerJour(j, 1)) jours.push(j);
  return jours;
}

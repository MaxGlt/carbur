import { setTimeout as attendre } from 'node:timers/promises';
import { lireHeureSource } from './dates.js';

export const URL_FLUX =
  'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/exports/json';
export const URL_ARCHIVES = 'https://donnees.roulez-eco.fr/opendata/annee/';
const URL_GEOCODAGE = 'https://data.geopf.fr/geocodage/search';

/** Télécharge une URL et transmet la réponse à `lire`. Réessaie, puis lève une erreur claire. */
export async function telecharger(url, lire, options = {}) {
  const { essais = 4, delaiMs = 5000, limiteMs = 60_000, requete = fetch } = options;
  let cause;
  for (let essai = 1; essai <= essais; essai++) {
    try {
      const reponse = await requete(url, { signal: AbortSignal.timeout(limiteMs) });
      if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
      return await lire(reponse);
    } catch (e) {
      cause = e;
      console.warn(`Essai ${essai}/${essais} échoué (${new URL(url).host}) : ${e.cause?.message ?? e.message}`);
      if (essai < essais) await attendre(delaiMs * 2 ** (essai - 1));
    }
  }
  throw new Error(`Source indisponible après ${essais} essais : ${url}`, { cause });
}

export async function geocoder(codePostal) {
  const params = new URLSearchParams({
    q: codePostal, postcode: codePostal, type: 'municipality', limit: '20',
  });
  const { features = [] } = await telecharger(`${URL_GEOCODAGE}?${params}`, (r) => r.json());
  return choisirCommune(features, codePostal);
}

/** Pour Paris, Lyon et Marseille, préfère l'arrondissement à la ville entière. */
export function choisirCommune(features, codePostal) {
  const candidats = features.filter((f) => f.properties.postcode === codePostal);
  const choix = candidats.find((f) => /Arrondissement/i.test(f.properties.name)) ?? candidats[0];
  if (!choix) throw new Error(`Code postal introuvable : ${codePostal}`);
  const [longitude, latitude] = choix.geometry.coordinates;
  return { latitude, longitude, commune: choix.properties.name };
}

export function urlFlux({ coordonnees: { latitude, longitude }, rayonKm, carburant }) {
  const c = carburant.toLowerCase();
  const params = new URLSearchParams({
    select: `id,cp,ville,adresse,pop,geom,${c}_prix,${c}_maj`,
    where: `within_distance(geom, geom'POINT(${longitude} ${latitude})', ${rayonKm}km) and ${c}_prix is not null`,
  });
  return `${URL_FLUX}?${params}`;
}

/** Convertit les enregistrements du flux instantané en { station, prix, maj }. */
export function lireFlux(enregistrements, carburant) {
  if (!Array.isArray(enregistrements)) throw new Error('Format inattendu du flux instantané');
  const c = carburant.toLowerCase();
  return enregistrements
    .filter((e) => e.geom)
    .map((e) => ({
      station: {
        id: String(e.id),
        adresse: nettoyer(e.adresse),
        ville: nettoyer(e.ville),
        cp: e.cp,
        latitude: e.geom.lat,
        longitude: e.geom.lon,
        autoroute: e.pop === 'A',
      },
      prix: Number(e[`${c}_prix`]),
      maj: lireHeureSource(e[`${c}_maj`]),
    }));
}

export const nettoyer = (texte) => String(texte ?? '').replace(/\s+/g, ' ').trim();

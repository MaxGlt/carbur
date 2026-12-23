const RAYON_TERRE_KM = 6371;
const rad = (deg) => (deg * Math.PI) / 180;

/** Recalcule la distance de chaque station depuis un point, puis trie par prix et distance. */
export const situerStations = (stations, point) =>
  stations
    .map((s) => ({ ...s, distanceKm: distanceKm(point, s) }))
    .sort((a, b) => a.prix - b.prix || a.distanceKm - b.distanceKm);

/** Distance à vol d'oiseau en km (formule de haversine). */
export function distanceKm(a, b) {
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAYON_TERRE_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

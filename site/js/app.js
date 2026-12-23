import { calculerEconomie, meilleureStation } from './calcul.js';
/* global L, Chart */

const $ = (id) => document.getElementById(id);
const nombre = (n, decimales) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
const prix = (n) => `${nombre(n, 3)}\u00a0€/L`;
const euros = (n) => `${nombre(n, 2)}\u00a0€`;
const jourLong = (j) =>
  new Date(`${j}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const jourCourt = (j) =>
  new Date(`${j}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const couleur = (nom) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim();

/** Crée un élément ; le texte n'est jamais interprété comme du HTML. */
function el(balise, attributs = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [cle, valeur] of Object.entries(attributs)) e.setAttribute(cle, valeur);
  e.append(...enfants);
  return e;
}

function afficherVerdict({ verdict, moyenne, jour, config }) {
  const icones = { plein: '✓', attends: '✕', normal: '=', insuffisant: '?' };
  $('verdict').dataset.code = verdict.code;
  $('verdict-icone').textContent = icones[verdict.code];
  $('verdict-titre').textContent = verdict.libelle;
  $('moyenne').textContent = prix(moyenne);
  $('date').textContent = jourLong(jour);
  $('zone').textContent =
    `${config.carburant} à moins de ${nombre(config.rayonKm, 0)} km de ${config.coordonnees.commune} (${config.codePostal})`;

  const { seuilBas, seuilHaut, joursCompares } = verdict;
  const phrases = {
    plein: () => `Le prix moyen est parmi les 25 % les plus bas des 30 derniers jours (jusqu’à ${prix(seuilBas)}).`,
    attends: () => `Le prix moyen est parmi les 25 % les plus hauts des 30 derniers jours (à partir de ${prix(seuilHaut)}).`,
    normal: () => `Le prix moyen est dans la fourchette habituelle des 30 derniers jours : ${nombre(seuilBas, 3)} à ${prix(seuilHaut)}.`,
    insuffisant: () => `Il faut au moins 14 jours de prix pour comparer ; il y en a ${joursCompares}.`,
  };
  $('verdict-detail').textContent = phrases[verdict.code]();

  const age = Math.floor((Date.now() - Date.parse(`${jour}T00:00:00Z`)) / 86_400_000);
  if (age >= 2) {
    $('ancien').textContent = `Ces prix datent d’il y a ${age} jours : la mise à jour automatique est peut-être arrêtée.`;
    $('ancien').hidden = false;
  }
}

function creerCarte({ stations, config }) {
  const { latitude, longitude, commune } = config.coordonnees;
  const carte = L.map('carte', { scrollWheelZoom: false });
  carte.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(carte);

  const marqueurs = new Map();
  // Les moins chères sont dessinées en dernier, donc au-dessus.
  stations.map((s, i) => [s, i]).reverse().forEach(([s, i]) => {
    const tiers = Math.min(2, Math.floor((3 * i) / stations.length));
    const marqueur = L.circleMarker([s.latitude, s.longitude], {
      radius: tiers === 0 ? 8 : 6, fillOpacity: 1, className: `station rang-${tiers}`,
    });
    marqueur.bindPopup(
      el('div', {}, el('strong', {}, prix(s.prix)), el('br'), s.adresse, el('br'), `${s.cp} ${s.ville}`,
        el('br'), `Prix du ${jourLong(s.maj.slice(0, 10))}`),
    );
    marqueurs.set(s.id, marqueur.addTo(carte));
  });
  L.marker([latitude, longitude], {
    icon: L.divIcon({ className: 'domicile', iconSize: [16, 16] }), alt: `Centre : ${commune}`, title: `Centre : ${commune}`,
  }).addTo(carte);
  carte.fitBounds(L.latLngBounds([[latitude, longitude], ...stations.map((s) => [s.latitude, s.longitude])]).pad(0.05));

  const doux = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (id) => {
    const marqueur = marqueurs.get(id);
    carte.setView(marqueur.getLatLng(), Math.max(carte.getZoom(), 14), { animate: doux });
    marqueur.openPopup();
    $('carte').scrollIntoView({ block: 'nearest', behavior: doux ? 'smooth' : 'auto' });
  };
}

function afficherClassement({ stations }, montrer) {
  const COURT = 10;
  const lignes = stations.map((s, i) => {
    const bouton = el('button', { type: 'button', class: 'lien' }, s.adresse || 'Adresse inconnue');
    bouton.addEventListener('click', () => montrer(s.id));
    return el('tr', {},
      el('td', { class: 'nombre' }, String(i + 1)),
      el('td', { class: 'nombre' }, nombre(s.prix, 3)),
      el('td', {}, bouton,
        el('small', {}, `${s.cp} ${s.ville}${s.autoroute ? ' · autoroute' : ''} · prix du ${jourCourt(s.maj.slice(0, 10))}`)),
      el('td', { class: 'nombre' }, `${nombre(s.distanceKm, 1)} km`));
  });
  const afficher = (tout) => {
    $('classement').replaceChildren(...(tout ? lignes : lignes.slice(0, COURT)));
    $('tout').textContent = tout ? 'Réduire la liste' : `Afficher les ${stations.length} stations`;
    $('tout').setAttribute('aria-expanded', String(tout));
  };
  $('tout').hidden = stations.length <= COURT;
  $('tout').addEventListener('click', () => afficher($('tout').getAttribute('aria-expanded') !== 'true'));
  afficher(false);
}

/** Trait vertical sous le curseur, et seuils du verdict nommés sur la courbe. */
const reperes = {
  id: 'reperes',
  beforeDatasetsDraw(graphique, _, { seuils }) {
    const { ctx, chartArea: zone, scales: { y } } = graphique;
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = couleur('--encre-2');
    ctx.font = '12px system-ui, sans-serif';
    for (const { valeur, texte, dessous } of seuils ?? []) {
      const py = y.getPixelForValue(valeur);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(zone.left, py); ctx.lineTo(zone.right, py); ctx.stroke();
      ctx.textBaseline = dessous ? 'top' : 'bottom';
      ctx.fillText(texte, zone.left + 4, py + (dessous ? 4 : -4));
    }
    const [actif] = graphique.tooltip?.getActiveElements() ?? [];
    if (actif) {
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(actif.element.x, zone.top); ctx.lineTo(actif.element.x, zone.bottom); ctx.stroke();
    }
    ctx.restore();
  },
};

function creerCourbe({ serie, verdict, jour }) {
  let graphique;
  let periode = 30;
  const dessiner = () => {
    const depuis = Date.parse(jour) - periode * 86_400_000;
    const points = serie.filter((p) => Date.parse(p.date) > depuis);
    const valeurs = points.map((p) => p.moyenne);
    const [min, max] = [Math.min(...valeurs), Math.max(...valeurs)];
    $('courbe-resume').textContent =
      `Du ${jourLong(points[0].date)} au ${jourLong(jour)} : minimum ${prix(min)}, maximum ${prix(max)}. L’axe ne part pas de zéro.`;
    $('valeurs').replaceChildren(...points.toReversed().map((p) =>
      el('tr', {}, el('td', {}, jourLong(p.date)), el('td', { class: 'nombre' }, nombre(p.moyenne, 3)),
        el('td', { class: 'nombre' }, String(p.stations)))));

    const seuils = periode === 30 && verdict.seuilBas ? [
      { valeur: verdict.seuilHaut, texte: `Seuil haut ${nombre(verdict.seuilHaut, 3)}` },
      { valeur: verdict.seuilBas, texte: `Seuil bas ${nombre(verdict.seuilBas, 3)}`, dessous: true },
    ] : [];
    const encre = couleur('--encre-2');
    graphique?.destroy();
    graphique = new Chart($('courbe'), {
      type: 'line',
      plugins: [reperes],
      data: {
        labels: points.map((p) => p.date),
        datasets: [{
          label: 'Prix moyen', data: valeurs, borderColor: couleur('--serie'), backgroundColor: couleur('--serie'),
          borderWidth: 2, borderJoinStyle: 'round', borderCapStyle: 'round',
          pointRadius: points.map((_, i) => (i === points.length - 1 ? 5 : 0)), pointHoverRadius: 5,
          pointBorderColor: couleur('--surface'), pointBorderWidth: 2, pointHoverBorderColor: couleur('--surface'),
        }],
      },
      options: {
        animation: false, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: {
          reperes: { seuils },
          legend: { display: false },
          tooltip: {
            displayColors: false,
            callbacks: {
              title: ([t]) => jourLong(t.label),
              label: (t) => `${prix(t.parsed.y)} (${points[t.dataIndex].stations} stations)`,
              afterBody: () => seuils.map((s) => s.texte),
            },
          },
        },
        scales: {
          x: {
            grid: { display: false }, border: { color: couleur('--bord') },
            ticks: { color: encre, maxRotation: 0, autoSkipPadding: 24, callback(v) { return jourCourt(this.getLabelForValue(v)); } },
          },
          y: {
            grace: '10%', border: { display: false }, grid: { color: couleur('--grille') },
            suggestedMin: seuils[1]?.valeur, suggestedMax: seuils[0]?.valeur,
            title: { display: true, text: '€/L', color: encre },
            ticks: { color: encre, maxTicksLimit: 6, callback: (v) => nombre(v, 2 + (max - min < 0.1)) },
          },
        },
      },
    });
  };
  for (const bouton of document.querySelectorAll('[data-periode]')) {
    bouton.addEventListener('click', () => {
      periode = Number(bouton.dataset.periode);
      document.querySelectorAll('[data-periode]').forEach((b) => b.setAttribute('aria-pressed', String(b === bouton)));
      dessiner();
    });
  }
  dessiner();
  return dessiner;
}

function creerCalculateur({ stations, config }) {
  const parId = new Map(stations.map((s) => [s.id, s]));
  const options = () => stations.map((s) => el('option', { value: s.id }, `${nombre(s.prix, 3)} € · ${s.ville}, ${s.adresse}`));
  $('reference').append(...options());
  $('cible').append(...options());
  $('volume').value = config.volumePleinL;
  $('conso').value = config.consommationL100;
  $('detour-aide').textContent =
    `Le détour est estimé à vol d’oiseau depuis le centre de ${config.coordonnees.commune} : le trajet réel est plus long. Corrige-le si tu le connais.`;

  const proche = stations.reduce((a, b) => (b.distanceKm < a.distanceKm ? b : a));
  let memorisee;
  try { memorisee = localStorage.getItem('reference'); } catch { /* stockage indisponible */ }
  $('reference').value = parId.has(memorisee) ? memorisee : proche.id;

  const reglerDetour = () => {
    const km = $('cible').value === $('reference').value ? 0 : 2 * parId.get($('cible').value).distanceKm;
    $('detour').value = km.toFixed(1);
  };
  const proposer = () => {
    const { station } = meilleureStation(stations, parId.get($('reference').value), {
      volumeL: $('volume').valueAsNumber || config.volumePleinL,
      consommationL100: $('conso').valueAsNumber || config.consommationL100,
    });
    $('cible').value = station.id;
    reglerDetour();
  };
  const calculer = () => {
    if (!$('calcul').checkValidity()) {
      $('resultat').replaceChildren('Vérifie le volume, la consommation et le détour.');
      return;
    }
    if ($('cible').value === $('reference').value) {
      $('resultat').replaceChildren(el('strong', {}, 'Aucun détour à faire'), 'Les deux stations sont identiques.');
      return;
    }
    const { brute, coutDetour, nette } = calculerEconomie({
      prixReference: parId.get($('reference').value).prix, prixStation: parId.get($('cible').value).prix,
      volumeL: $('volume').valueAsNumber, consommationL100: $('conso').valueAsNumber, detourKm: $('detour').valueAsNumber,
    });
    $('resultat').replaceChildren(
      el('strong', {}, nette >= 0.005 ? `Tu économises ${euros(nette)}`
        : nette <= -0.005 ? `Tu perds ${euros(-nette)}` : 'Aucune différence'),
      `Écart sur le plein : ${euros(brute)}. Carburant du détour : ${euros(coutDetour)}.`);
  };

  $('reference').addEventListener('change', () => {
    try { localStorage.setItem('reference', $('reference').value); } catch { /* stockage indisponible */ }
    proposer();
  });
  $('cible').addEventListener('change', reglerDetour);
  $('calcul').addEventListener('input', calculer);
  $('calcul').addEventListener('change', calculer);
  $('calcul').addEventListener('submit', (e) => e.preventDefault());
  proposer();
  calculer();
}

function gererTheme(redessiner) {
  const systeme = matchMedia('(prefers-color-scheme: dark)');
  const sombre = () => (document.documentElement.dataset.theme ?? (systeme.matches ? 'dark' : 'light')) === 'dark';
  const actualiser = () => {
    $('theme').textContent = sombre() ? 'Mode clair' : 'Mode sombre';
    redessiner();
  };
  $('theme').addEventListener('click', () => {
    const theme = sombre() ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('theme', theme); } catch { /* stockage indisponible */ }
    actualiser();
  });
  systeme.addEventListener('change', actualiser);
  actualiser();
}

try {
  const reponse = await fetch('data.json', { cache: 'no-cache' });
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  const donnees = await reponse.json();
  $('page').hidden = false;
  afficherVerdict(donnees);
  afficherClassement(donnees, creerCarte(donnees));
  creerCalculateur(donnees);
  gererTheme(creerCourbe(donnees));
} catch (e) {
  console.error(e);
  $('erreur').textContent = 'Impossible de charger les prix. Recharge la page dans un instant.';
  $('erreur').hidden = false;
}

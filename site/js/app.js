import { calculerEconomie, meilleureStation } from './calcul.js';
import { distanceKm, situerStations } from './geo.js';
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

function afficherVerdict({ verdict, moyenne, releves }) {
  const icones = { plein: '✓', attends: '✕', normal: '=', insuffisant: '?' };
  $('verdict').dataset.code = verdict.code;
  $('verdict-icone').textContent = icones[verdict.code];
  $('verdict-titre').textContent = verdict.libelle;
  $('moyenne').textContent = prix(moyenne);
  $('effectif').textContent = `Prix moyen du jour (${releves.length} station${releves.length > 1 ? 's' : ''})`;

  const { seuilBas, seuilHaut, joursCompares } = verdict;
  const phrases = {
    plein: () => `Le prix moyen est parmi les 25 % les plus bas des 30 derniers jours (jusqu’à ${prix(seuilBas)}).`,
    attends: () => `Le prix moyen est parmi les 25 % les plus hauts des 30 derniers jours (à partir de ${prix(seuilHaut)}).`,
    normal: () => verdict.negligeable
      ? 'Le prix moyen est à moins d’un centime du niveau médian des 30 derniers jours : la différence est négligeable.'
      : `Le prix moyen est dans la fourchette habituelle des 30 derniers jours : ${nombre(seuilBas, 3)} à ${prix(seuilHaut)}.`,
    insuffisant: () => `Il faut au moins 14 jours de prix pour comparer ; il y en a ${joursCompares}.`,
  };
  $('verdict-detail').textContent = phrases[verdict.code]();
}

function afficherContexte({ jour, config }) {
  $('date').textContent = jourLong(jour);
  $('zone').textContent =
    `À moins de ${nombre(config.rayonKm, 0)} km de ${config.coordonnees.commune} (${config.codePostal})`;
  const age = Math.floor((Date.now() - Date.parse(`${jour}T00:00:00Z`)) / 86_400_000);
  if (age >= 2) {
    $('ancien').textContent = `Ces prix datent d’il y a ${age} jours : la mise à jour automatique est peut-être arrêtée.`;
    $('ancien').hidden = false;
  }
}

function creerCarte() {
  const carte = L.map('carte', { scrollWheelZoom: false });
  carte.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(carte);

  const calque = L.layerGroup().addTo(carte);
  const marqueurs = new Map();
  /** Dessine les stations, triées de la moins chère à la plus chère. */
  const afficher = (stations) => {
    calque.clearLayers();
    marqueurs.clear();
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
      marqueurs.set(s.id, marqueur.addTo(calque));
    });
  };

  let repere;
  const cadrer = (stations, depart) => {
    const point = [depart.latitude, depart.longitude];
    carte.fitBounds(L.latLngBounds([point, ...stations.map((s) => [s.latitude, s.longitude])]).pad(0.05));
    repere?.remove();
    repere = L.marker(point, {
      icon: L.divIcon({ className: 'domicile', iconSize: [16, 16] }), keyboard: false, title: `Départ : ${depart.nom}`,
    }).addTo(carte);
  };
  const doux = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const montrer = (id) => {
    const marqueur = marqueurs.get(id);
    carte.setView(marqueur.getLatLng(), Math.max(carte.getZoom(), 14), { animate: doux });
    marqueur.openPopup();
    $('carte').scrollIntoView({ block: 'nearest', behavior: doux ? 'smooth' : 'auto' });
  };
  return { afficher, cadrer, montrer };
}

function creerClassement(montrer) {
  const COURT = 10;
  let lignes = [];
  const creerLignes = (stations) => stations.map((s, i) => {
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
    $('tout').textContent = tout ? 'Réduire la liste' : `Afficher les ${lignes.length} stations`;
    $('tout').setAttribute('aria-expanded', String(tout));
  };
  const deplie = () => $('tout').getAttribute('aria-expanded') === 'true';
  $('tout').addEventListener('click', () => afficher(!deplie()));
  return (stations) => {
    lignes = creerLignes(stations);
    $('tout').hidden = lignes.length <= COURT;
    afficher(deplie());
  };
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

function creerCourbe({ jour }) {
  let vue;
  let graphique;
  let periode = 30;
  const dessiner = () => {
    const { serie, verdict } = vue;
    const depuis = Date.parse(jour) - periode * 86_400_000;
    const points = serie.filter((p) => Date.parse(p.date) > depuis);
    const valeurs = points.map((p) => p.moyenne);
    const [min, max] = [Math.min(...valeurs), Math.max(...valeurs)];
    $('courbe-resume').textContent =
      `Du ${jourLong(points[0].date)} au ${jourLong(jour)} : minimum ${prix(min)}, maximum ${prix(max)}. L’axe ne part pas de zéro.${
        periode === 30 && verdict.seuilBas ? ' Les seuils du verdict sont calculés à stations comparables.' : ''}`;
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
  return (nouvelleVue = vue) => {
    vue = nouvelleVue;
    dessiner();
  };
}

function creerCalculateur({ config }) {
  let parId = new Map();
  const options = () => [...parId.values()].map((s) =>
    el('option', { value: s.id }, `${nombre(s.prix, 3)} € · ${s.ville}, ${s.adresse}`));
  $('volume').value = config.volumePleinL;
  $('conso').value = config.consommationL100;

  const reglerDetour = () => {
    const km = $('cible').value === $('reference').value ? 0 : 2 * parId.get($('cible').value).distanceKm;
    $('detour').value = km.toFixed(1);
  };
  const proposer = () => {
    const { station } = meilleureStation(parId.values(), parId.get($('reference').value), {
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

  return (situees, depart) => {
    parId = new Map(situees.map((s) => [s.id, s]));
    $('reference').replaceChildren(...options());
    $('cible').replaceChildren(...options());
    $('detour-aide').textContent =
      `Le détour est estimé à vol d’oiseau depuis ${depart.nom} : le trajet réel est plus long. Corrige-le si tu le connais.`;
    let memorisee;
    try { memorisee = localStorage.getItem('reference'); } catch { /* stockage indisponible */ }
    const proche = situees.reduce((a, b) => (b.distanceKm < a.distanceKm ? b : a));
    $('reference').value = parId.has(memorisee) ? memorisee : proche.id;
    proposer();
    calculer();
  };
}

/** La position n'est demandée qu'au clic. Elle reste dans la page : ni envoyée, ni enregistrée. */
function gererPosition({ config }, situer) {
  const { coordonnees, rayonKm } = config;
  const centre = { ...coordonnees, nom: `le centre de ${coordonnees.commune}` };
  const bouton = $('position');
  const etat = $('position-etat');
  let localise = false;

  const revenir = () => {
    localise = false;
    bouton.textContent = 'Utiliser ma position';
    etat.textContent = `Distances depuis ${centre.nom}. Ta position reste dans ton navigateur.`;
    situer(centre);
  };
  const reussite = ({ coords: { latitude, longitude } }) => {
    localise = true;
    bouton.disabled = false;
    bouton.textContent = 'Ne plus utiliser ma position';
    const ecart = distanceKm(centre, { latitude, longitude });
    etat.textContent = ecart > rayonKm
      ? `Tu es à ${nombre(ecart, 0)} km du centre de la zone suivie : les stations proches de toi n’y figurent pas forcément.`
      : 'Distances depuis ta position. Le prix moyen et le verdict restent ceux de toute la zone.';
    situer({ latitude, longitude, nom: 'ta position' });
  };
  const echec = ({ code }) => {
    bouton.disabled = false;
    etat.textContent = code === 1
      ? `Position non autorisée. Distances depuis ${centre.nom}.`
      : `Position introuvable pour le moment. Distances depuis ${centre.nom}.`;
  };

  bouton.hidden = !navigator.geolocation;
  bouton.addEventListener('click', () => {
    if (localise) return revenir();
    bouton.disabled = true;
    etat.textContent = 'Recherche de ta position…';
    navigator.geolocation.getCurrentPosition(reussite, echec, { timeout: 15_000, maximumAge: 300_000 });
  });
  revenir();
}

/** Carburants suivis ; le choix du visiteur est retenu d'une visite à l'autre. */
function gererCarburant({ carburants, config }, changer) {
  const liste = $('carburant');
  liste.append(...Object.keys(carburants).map((c) => el('option', { value: c }, c)));
  let choix;
  try { choix = localStorage.getItem('carburant'); } catch { /* stockage indisponible */ }
  liste.value = [choix, config.carburant].find((c) => Object.hasOwn(carburants, c ?? '')) ?? Object.keys(carburants)[0];
  liste.disabled = false;
  liste.addEventListener('change', () => {
    try { localStorage.setItem('carburant', liste.value); } catch { /* stockage indisponible */ }
    changer();
  });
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
  afficherContexte(donnees);
  const carte = creerCarte();
  const classer = creerClassement(carte.montrer);
  const recalculer = creerCalculateur(donnees);
  const tracer = creerCourbe(donnees);

  let depart;
  const actualiser = () => {
    const vue = donnees.carburants[$('carburant').value];
    const stations = situerStations(vue.releves.map((r) => ({ ...donnees.stations[r.id], ...r })), depart);
    afficherVerdict(vue);
    carte.cadrer(stations, depart);
    carte.afficher(stations);
    classer(stations);
    recalculer(stations, depart);
    tracer(vue);
  };
  gererCarburant(donnees, actualiser);
  gererPosition(donnees, (point) => {
    depart = point;
    actualiser();
  });
  gererTheme(() => tracer());
} catch (e) {
  console.error(e);
  $('erreur').textContent = 'Impossible de charger les prix. Recharge la page dans un instant.';
  $('erreur').hidden = false;
}

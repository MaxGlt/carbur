# Prix du plein

Site statique qui suit le prix des carburants en Île-de-France et situe le prix du jour, autour du visiteur, par rapport aux 30 derniers jours. GitHub Actions le met à jour chaque matin et le publie sur GitHub Pages.

## Installation et lancement local

Il faut Node.js 22 ou plus récent.

```bash
npm ci
```

```bash
npm test
```

```bash
npm run build
```

```bash
npm start
```

Le site est alors sur <http://localhost:8080/carbur/>.

| Commande | Effet |
|---|---|
| `npm run collecte` | Enregistre les prix du jour. La relancer remplace le relevé du jour. |
| `npm run import` | Importe 12 mois d'archives (environ 70 Mo à télécharger). Les jours déjà enregistrés sont conservés. |

## Mise en ligne

1. Dans **Settings > Pages**, sous *Build and deployment*, choisis la source **GitHub Actions**.
2. Pousse le code sur `main`, ou lance le workflow : **Actions > Prix du plein > Run workflow**.
3. Le site est publié sur `https://<compte>.github.io/<depot>/`.

Avec un compte GitHub gratuit, Pages exige un dépôt public.

Si la branche `main` est protégée, autorise GitHub Actions à y pousser : c'est là que les données sont enregistrées.

## Changer la configuration

Modifie `config.json` :

| Clé | Signification |
|---|---|
| `departements` | Départements suivis, entre guillemets |
| `region` | Nom de cette zone, affiché sur le site |
| `codePostal` | Point de départ par défaut : 5 chiffres, entre guillemets, dans un département suivi |
| `rayonKm` | Rayon affiché par défaut (le visiteur peut en changer) |
| `carburant` | Carburant affiché par défaut (le visiteur peut en changer) : `Gazole`, `SP95`, `SP98`, `E10`, `E85` ou `GPLc` |
| `volumePleinL` | Volume d'un plein |
| `consommationL100` | Consommation aux 100 km |

`coordonnees` est rempli automatiquement et recalculé si le code postal change.

**Après un changement de `departements`**, l'historique est incomplet. Les autres réglages n'ont pas besoin d'import. Lance le workflow à la main en cochant **Importer 12 mois d'archives**, ou `npm run import` en local. D'ici là, la construction échoue volontairement et le site en ligne ne bouge pas.

## Fonctionnement

- `data/AAAA-MM.json` contient un relevé par station, par carburant et par jour ; `data/stations.json` contient les adresses, et `data/actuel.json` la date de mise à jour des derniers prix.
- Un prix est écarté s'il a plus de 7 jours, s'il est hors bornes (0,80 à 4 €/L ; 0,30 à 2,50 €/L pour E85 et GPLc), ou s'il s'éloigne de plus de 30 % de la médiane des stations situées à moins de 10 km (à partir de 5 stations).
- Moyenne, courbe et verdict sont calculés dans le navigateur, avec les stations situées dans le rayon choisi.
- Les six carburants sont suivis séparément.
- Le verdict compare le prix du jour aux quartiles des 30 jours précédents, à stations comparables : le niveau propre à chaque station est neutralisé, pour qu'une station qui apparaît ou disparaît ne crée pas de fausse variation. À moins d'un centime de la médiane, le verdict est toujours « Prix normal ». Il faut au moins 14 jours de données.
- Les archives sont relues comme si la collecte avait eu lieu chaque jour à 7 h, heure de Paris.
- Si la source ne répond pas, la collecte réessaie 4 fois puis échoue, sans toucher aux données ni au site.

### Limites

- Le verdict est une comparaison avec le passé, pas une prévision.
- Le prix moyen affiché et la courbe portent sur les stations ayant mis à jour leur prix depuis moins de 7 jours. Cette liste change un peu chaque jour, ce qui peut les déplacer d'environ un centime sans vraie variation. Le verdict, lui, en tient compte.
- La source ne donne pas le nom des enseignes.
- Les distances sont à vol d'oiseau, depuis le centre du code postal ou, si le visiteur l'accepte, depuis sa position. Celle-ci reste dans son navigateur : elle n'est ni envoyée ni enregistrée. Elle sert aussi à choisir les stations comparées.
- Les dates du flux instantané portent un décalage `+00:00` erroné : elles sont à l'heure de Paris, et lues ainsi.

### Planification

La collecte est prévue chaque jour vers 5 h UTC, avec deux créneaux de secours (7 h 37 et 11 h 07 UTC) qui ne servent que si la journée manque. GitHub peut retarder ces lancements.

### Si les mises à jour s'arrêtent

GitHub peut suspendre les lancements planifiés d'un dépôt public après 60 jours sans activité. Réactive alors le workflow dans l'onglet **Actions**. Le site affiche un avertissement quand ses prix ont deux jours ou plus.

## Sources

- Prix : [prix-carburants.gouv.fr](https://www.prix-carburants.gouv.fr/), via [data.economie.gouv.fr](https://data.economie.gouv.fr/explore/dataset/prix-des-carburants-en-france-flux-instantane-v2/) et [donnees.roulez-eco.fr](https://donnees.roulez-eco.fr/opendata), Licence Ouverte 2.0.
- Géocodage : [Géoplateforme de l'IGN](https://data.geopf.fr/geocodage/).
- Fond de carte : © les contributeurs d'[OpenStreetMap](https://www.openstreetmap.org/copyright).

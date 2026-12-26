# CaisseBoutique

PWA de caisse pour une boutique de quartier (Projet 1 – LPGL3). Le vendeur cherche un article, remplit le panier, encaisse en espèces ou en Mobile Money, et le stock se met à jour. Tout fonctionne **hors connexion** : les données sont stockées sur l'appareil (IndexedDB).

Aucune dépendance, aucune étape de build : HTML, CSS et JavaScript (modules ES).

## Lancer en local

Le service worker exige `http://localhost` ou HTTPS (pas `file://`).

```bash
npm start            # serveur sur http://localhost:8080  (ou : python3 -m http.server 8080)
```

## Tests

```bash
npm test             # règles de gestion (node:test), aucune dépendance
npm install          # une seule fois, pour les tests de la base de données
npm run test:db      # IndexedDB simulée (fake-indexeddb) : migration, vente atomique, avoir, import/export
npm run test:tout    # les deux
```

Le cas de test imposé par le sujet est vérifié automatiquement :
10 pains + 2 sucres + 4 sardines + 6 eaux = HT 9 000, TVA 1 733, **TTC 10 733 FCFA** ; stocks A01 30, A02 10, A03 26, A04 18, aucune alerte ; 10 laits concentrés refusés (stock 9).

## Déployer sur GitHub Pages (HTTPS)

1. Créez un dépôt, envoyez tous les fichiers sur la branche `main`.
2. Dans **Settings > Pages > Source**, choisissez **GitHub Actions**. Le fichier `.github/workflows/pages.yml` lance les tests, régénère le pré-cache et publie le site.
3. Le lien (`https://<utilisateur>.github.io/<depot>/`) est à mettre dans le rapport.

Variante sans Actions : **Settings > Pages > Deploy from a branch > main / (root)**. Dans ce cas, lancez `npm run precache` avant chaque `git push`.

> **Important : `npm run precache` avant chaque déploiement manuel.** Il met à jour la liste des fichiers pré-cachés et la version du service worker dans `sw.js`. Sans cela, les utilisateurs déjà installés ne reçoivent pas la mise à jour.

## Exigences du sujet

| Exigence | Où |
|---|---|
| **Manifest** : nom, icônes 192 et 512 px (dont une maskable), `display: standalone`, couleurs | `manifest.webmanifest`, `icons/` |
| **Service worker** : pré-cache, stratégie adaptée, page hors ligne, gestion des mises à jour | `sw.js`, `hors-ligne.html`, `js/pwa.js` |
| **Base de données** IndexedDB | `js/db.js` |
| **Migration** v1 vers v2 démontrée | `MIGRATIONS` dans `js/db.js`, page `demo-migration.html`, test dans `tests/db.test.js` |
| **Sauvegarde** : export et import de toutes les données (JSON) + export CSV des ventes | Réglages ; `exporterTout` / `importerTout` |
| **Sécurité** : aucune donnée via `innerHTML` ; échappement CSV | tout le DOM est construit avec `createElement` / `textContent` (`js/ui.js`) ; `valeurCSV` neutralise aussi l'injection de formules. Pas de SQL : IndexedDB n'en utilise pas |
| **Tests** des fonctions de calcul | `tests/calc.test.js` (node:test) |
| **Hébergement** GitHub Pages | `.github/workflows/pages.yml` |

### Migration de schéma

- **v1** : `produits`, `ventes`, `lignes_vente` (index `par_vente`), `approvisionnements` (index `par_produit`).
- **v2** : ajoute `parametres`, les index `par_categorie` et `par_date`, et migre les données existantes (catégorie « Divers » et prix d'achat 0 par défaut pour les produits ; numéro et type pour les ventes).

Pour la montrer au professeur : ouvrir `demo-migration.html`, cliquer sur « 1 » (crée une base v1 avec des données), puis sur « 2 » (l'application l'ouvre en v2 ; le journal affiche les données conservées et complétées).

## Fonctionnalités obligatoires

1. **Catalogue** avec recherche par nom ou par code (et par code-barres si renseigné), filtre par catégorie.
2. **Panier** : ajout, quantités, suppression, total en temps réel (conservé si on recharge la page).
3. **Encaissement** : vente + lignes + baisse des stocks dans **une seule transaction** (`enregistrerVente`). Si un stock est insuffisant, rien n'est écrit.
4. **Ticket de caisse** affichable et imprimable (feuille de style d'impression 58 mm), partage.
5. **Approvisionnement** et alertes de stock bas (bandeau, jauges, notification facultative).
6. **Statistiques** : chiffre d'affaires du jour et de la semaine, graphique 7 jours, produits les plus vendus, marge brute.

### Règles de gestion

- Vente refusée si la quantité dépasse le stock (contrôlée dans la transaction elle-même).
- TVA 19,25 % sur des prix HT. Le taux est stocké en dix-millièmes (1925) pour des arrondis exacts, et se règle dans Réglages.
- Total TTC arrondi au franc ; la TVA est la différence TTC − HT.
- Une vente validée ne se modifie jamais : on l'annule par une **vente d'avoir** (quantités négatives, stock rétabli, totaux déduits des statistiques).

## Structure

```
index.html            coque de l'application
manifest.webmanifest  installation
sw.js                 service worker (liste de pré-cache générée)
hors-ligne.html       page de repli
donnees.json          données d'exemple (produits A01 à A06)
css/styles.css        thème clair / sombre, impression
js/
  config.js           constantes (version, taux de TVA)
  calc.js             règles de gestion, fonctions pures (testées)
  db.js               IndexedDB : schéma, migrations, transactions
  store.js            panier
  ui.js composants.js éléments d'interface réutilisables
  pwa.js scanner.js   installation, mises à jour, notifications, scan de code-barres
  app.js              routeur (#/caisse, #/panier, ...)
  vues/               un fichier par écran
tests/                calc.test.js, db.test.js
tools/maj-precache.mjs
```

## Utiliser de vraies photos de produits

Les visuels fournis (`img/produits/*.svg`) sont des illustrations. Pour un rendu photo :

1. Déposez vos photos dans `img/produits/` (format carré ou 4:3, 800 px de large suffisent, JPG ou WebP).
2. Dans `js/config.js`, changez le nom du fichier du produit, par exemple `['A01', 'A01.jpg']`.
3. Lancez `npm run precache`, puis déployez.

Autre solution sans toucher au code : Stock, bouton crayon, « Choisir une photo » (stockée dans la base, par appareil).

## Choix de conception

- **Photos des produits** : des illustrations (`img/produits/A01.svg` ...) sont fournies. Dans Stock, le bouton « modifier » permet de choisir une vraie photo : elle est réduite à 480 px et stockée dans la base.
- **Polices et icônes hébergées** dans le projet (Barlow Condensed, Inter, icônes Lucide sous licence ISC) : aucune requête externe, donc tout marche hors connexion.
- **Données de démonstration** chargées une seule fois au premier lancement ; les prix d'achat de `donnees.json` sont des valeurs d'exemple (le sujet ne les donne pas) pour calculer la marge.
- **Mobile Money** : l'application enregistre le numéro et la référence ; elle ne déclenche aucun paiement réel.

## Limites connues

- Pas de synchronisation avec un serveur (le sujet n'en demande pas) : les données restent sur l'appareil. Faites une **sauvegarde JSON** régulièrement ; un rappel s'affiche après 7 jours.
- Le scan de code-barres utilise l'API `BarcodeDetector` (Chrome sur Android) ; ailleurs, saisissez le code dans la recherche.
- Suppression d'une ligne du panier par le bouton corbeille (pas de geste de glissement).

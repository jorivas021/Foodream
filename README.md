# CaisseBoutique — PWA (Projet 1)

Application Progressive Web App (PWA) de caisse pour boutique de quartier à Pointe-Noire (Congo), réalisée selon la maquette **v2** (direction artistique restauration rapide : rouge `#D62828`, noir charbon `#1A1A1A`, crème `#FFF6E9`, jaune `#F6B73C`, photos produits 4:3, ticket thermique dentelé 58 mm).

## Exigences techniques couvertes

- **Manifest** (`manifest.webmanifest`) : nom, `display: standalone`, couleurs, icônes PNG `192×192`, `512×512` et `512×512` `maskable`.
- **Service Worker** (`sw.js`) : pré-cache complet de l'application (y compris les photos produits), fallback hors ligne `offline.html`, gestion des mises à jour avec toast « Nouvelle version disponible – Actualiser ».
- **Base de données locale IndexedDB** (`commun/db.js`) : magasins `produits`, `ventes` (index `par_date`), `lignes_vente` (index `par_vente`), `approvisionnements`, `meta`.
- **Migration de schéma v1 → v2** : création du magasin `approvisionnements`, ajout de l'index `par_date` sur `ventes`, enrichissement des produits (`categorie`, `prixAchat`, `photo`) et trace dans `meta.schema_migration`.
- **Transactions atomiques** :
  - Encaissement : création de la vente, de ses lignes et baisse des stocks dans **une seule transaction**.
  - Annulation : une vente validée ne se modifie jamais ; elle est annulée par une **vente d'avoir** (quantités négatives) dans une seule transaction.
- **Sécurité** : échappement HTML systématique via `escapeHtml()` avant toute insertion `innerHTML`.
- **Sauvegarde** : export et import complet JSON, export CSV.
- **Tests automatisés** (`node:test`) : `tests/rules.test.mjs` couvre le cas de test imposé (**9 000 HT → 1 733 TVA → 10 733 TTC**, stock après vente, refus de `10× A06` car stock = 9, avoir, monnaie à rendre, échappement HTML).

## Structure du projet

```text
Foodream/
├── index.html
├── offline.html
├── manifest.webmanifest
├── sw.js
├── donnees.json
├── README.md
├── css/styles.css
├── commun/db.js
├── js/rules.js
├── js/app.js
├── icons/ (icon-192.png, icon-512.png, icon-512-maskable.png)
├── images/ (A01.jpg ... A06.jpg)
└── tests/rules.test.mjs
```

## Lancer les tests unitaires

```bash
node --test tests/rules.test.mjs
```

## Déploiement local

Utilisez un serveur HTTP local (le service worker et IndexedDB nécessitent HTTP/HTTPS) :

```bash
npx serve .
# ou
python3 -m http.server 8080
```

Puis ouvrez `http://localhost:8080`.

## Déploiement sur GitHub Pages (HTTPS)

1. Créez un dépôt GitHub (ex. `Foodream`).
2. Poussez le contenu de ce dossier sur la branche `main`.
3. Allez dans **Settings → Pages → Build and deployment**.
4. Sélectionnez **Deploy from a branch**, branche `main`, dossier `/ (root)`.
5. Votre PWA sera accessible en HTTPS sur `https://<votre-utilisateur>.github.io/Foodream/`.

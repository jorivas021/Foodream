// Écran Stock : jauges, alertes, fiche produit (création / modification avec photo).
import { h, icone, etatVide, toast, ouvrirFeuille, normaliser, pluriel } from '../ui.js';
import { toutLire, sauvegarderProduit, ErreurMetier } from '../db.js';
import { champ, enteteEcran, imageProduit } from '../composants.js';
import { niveauStock, lireEntier } from '../calc.js';
import { redimensionnerImage } from '../fichiers.js';

const ORDRE = { rupture: 0, bas: 1, ok: 2 };

function jauge(produit, niveau) {
  const pct = niveau === 'rupture' ? 0 : Math.max(6, Math.min(100, Math.round((produit.stock / Math.max(1, produit.seuil * 3)) * 100)));
  return h('div', { class: `jauge jauge-${niveau}`, 'aria-hidden': 'true' }, h('span', { style: `width:${pct}%` }));
}

/** Formulaire de création / modification d'un produit, dans une feuille modale. */
export function ouvrirFormulaireProduit({ produit = null, categories = [], surSauvegarde }) {
  const creation = !produit;
  let photo = produit?.photo;

  const ch = {
    id: champ({ libelle: 'Code du produit', attributs: { maxlength: '20', autocomplete: 'off', readonly: !creation, autocapitalize: 'characters' }, valeur: produit?.id ?? '' }),
    nom: champ({ libelle: 'Nom', attributs: { maxlength: '80', autocomplete: 'off' }, valeur: produit?.nom ?? '' }),
    categorie: champ({ libelle: 'Catégorie', attributs: { maxlength: '40', list: 'liste-categories', autocomplete: 'off' }, valeur: produit?.categorie ?? '' }),
    prixVente: champ({ libelle: 'Prix de vente HT (FCFA)', attributs: { inputmode: 'numeric', autocomplete: 'off' }, valeur: produit?.prixVente ?? '' }),
    prixAchat: champ({ libelle: 'Prix d\u2019achat (FCFA)', attributs: { inputmode: 'numeric', autocomplete: 'off' }, valeur: produit?.prixAchat ?? '' }),
    stock: creation ? champ({ libelle: 'Stock de départ', attributs: { inputmode: 'numeric', autocomplete: 'off' }, valeur: 0 }) : null,
    seuil: champ({ libelle: 'Seuil d\u2019alerte de stock', attributs: { inputmode: 'numeric', autocomplete: 'off' }, valeur: produit?.seuil ?? '', aide: 'Une alerte apparaît quand le stock atteint ce nombre.' }),
    codeBarres: champ({ libelle: 'Code-barres (facultatif)', attributs: { inputmode: 'numeric', maxlength: '20', autocomplete: 'off' }, valeur: produit?.codeBarres ?? '' }),
  };

  const apercu = h('div', { class: 'apercu-photo' });
  function dessinerApercu() {
    const modele = { id: ch.id.entree.value.trim() || 'defaut', photo };
    apercu.replaceChildren(imageProduit(modele));
  }
  const fichier = h('input', {
    type: 'file', accept: 'image/*', class: 'sr-only', id: 'fichier-photo',
    onchange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        photo = await redimensionnerImage(f);
        dessinerApercu();
      } catch (err) {
        toast(err.message, { type: 'erreur' });
      }
    },
  });

  const formulaire = h(
    'form',
    { class: 'formulaire', novalidate: true },
    h('datalist', { id: 'liste-categories' }, categories.map((c) => h('option', { value: c }))),
    h(
      'div',
      { class: 'champ champ-photo' },
      h('span', { class: 'champ-libelle' }, 'Photo du produit'),
      apercu,
      h('div', { class: 'champ-photo-actions' },
        h('label', { class: 'btn btn-secondaire btn-petit', for: 'fichier-photo' }, icone('camera', { taille: 18 }), 'Choisir une photo'),
        h('button', { class: 'btn btn-lien btn-petit', type: 'button', onclick: () => { photo = undefined; fichier.value = ''; dessinerApercu(); } }, 'Retirer la photo'),
      ),
      fichier,
    ),
    ch.id.noeud, ch.nom.noeud, ch.categorie.noeud, ch.prixVente.noeud, ch.prixAchat.noeud,
    ch.stock?.noeud, ch.seuil.noeud, ch.codeBarres.noeud,
    h('button', { class: 'btn btn-primaire btn-grand', type: 'submit' }, creation ? 'Ajouter le produit' : 'Enregistrer'),
  );
  ch.id.entree.addEventListener('input', dessinerApercu);
  dessinerApercu();

  const feuille = ouvrirFeuille({ titre: creation ? 'Nouveau produit' : 'Modifier le produit', contenu: formulaire, classe: 'feuille-haute' });

  formulaire.addEventListener('submit', async (e) => {
    e.preventDefault();
    Object.values(ch).forEach((c) => c?.erreur(null));
    const donnees = {
      id: ch.id.entree.value.trim(),
      nom: ch.nom.entree.value,
      categorie: ch.categorie.entree.value,
      prixVente: lireEntier(ch.prixVente.entree.value),
      prixAchat: lireEntier(ch.prixAchat.entree.value),
      seuil: lireEntier(ch.seuil.entree.value),
      codeBarres: ch.codeBarres.entree.value.trim() || undefined,
      photo,
    };
    if (creation) donnees.stock = lireEntier(ch.stock.entree.value);
    try {
      const enregistre = await sauvegarderProduit(donnees, { creation });
      feuille.fermer();
      toast(creation ? `${enregistre.nom} ajouté au catalogue.` : 'Produit modifié.', { type: 'succes' });
      surSauvegarde();
    } catch (err) {
      if (err instanceof ErreurMetier) {
        for (const [cle, message] of Object.entries(err.champs)) ch[cle]?.erreur(message);
        const premier = formulaire.querySelector('[aria-invalid="true"]');
        premier?.focus();
        if (!Object.keys(err.champs).length) toast(err.message, { type: 'erreur' });
      } else {
        console.error(err);
        toast('Enregistrement impossible. Réessayez.', { type: 'erreur' });
      }
    }
  });
}

export async function vueStock(ctx) {
  const liste = await toutLire('produits');
  const categories = [...new Set(liste.map((p) => p.categorie).filter(Boolean))];
  const nbAlertes = liste.filter((p) => niveauStock(p) !== 'ok').length;
  let recherche = '';

  const conteneur = h('ul', { class: 'liste-stock' });

  function dessiner() {
    const q = normaliser(recherche);
    const visibles = liste
      .filter((p) => !q || normaliser(p.nom).includes(q) || normaliser(p.id).includes(q))
      .sort((a, b) => ORDRE[niveauStock(a)] - ORDRE[niveauStock(b)] || a.nom.localeCompare(b.nom, 'fr'));
    if (!visibles.length) {
      conteneur.replaceChildren(h('li', {}, etatVide({ icone: 'search', titre: 'Aucun produit trouvé', texte: 'Essayez un autre nom ou un autre code.' })));
      return;
    }
    conteneur.replaceChildren(...visibles.map((p) => {
      const niveau = niveauStock(p);
      return h(
        'li',
        { class: `ligne-stock ligne-stock-${niveau}` },
        h('div', { class: 'ligne-photo' }, imageProduit(p)),
        h(
          'div',
          { class: 'ligne-stock-info' },
          h('p', { class: 'ligne-nom' }, p.nom),
          h('p', { class: 'ligne-pu' }, `${p.id}, ${p.categorie || 'Divers'}`),
          jauge(p, niveau),
          h('p', { class: `stock-texte stock-${niveau}` },
            niveau === 'rupture' ? 'Épuisé' : `${p.stock} en stock`,
            niveau === 'bas' && h('span', { class: 'etiquette etiquette-orange' }, 'Stock bas'),
            h('span', { class: 'seuil' }, `Seuil : ${p.seuil}`)),
        ),
        h(
          'div',
          { class: 'ligne-stock-actions' },
          h('a', { class: 'btn btn-secondaire btn-petit', href: `#/approvisionner/${encodeURIComponent(p.id)}` }, 'Approvisionner'),
          h('button', {
            class: 'btn-icone', type: 'button', 'aria-label': `Modifier : ${p.nom}`,
            onclick: () => ouvrirFormulaireProduit({ produit: p, categories, surSauvegarde: ctx.rafraichir }),
          }, icone('pencil', { taille: 20 })),
        ),
      );
    }));
  }

  const racine = h(
    'div',
    { class: 'vue vue-stock' },
    enteteEcran({
      titre: 'Stock',
      sousTitre: nbAlertes ? `${pluriel(nbAlertes, 'produit')} à surveiller` : 'Tous les stocks sont suffisants',
      actions: [h('button', { class: 'btn btn-primaire btn-petit', type: 'button', onclick: () => ouvrirFormulaireProduit({ categories, surSauvegarde: ctx.rafraichir }) }, icone('plus', { taille: 18 }), 'Produit')],
    }),
    h(
      'form',
      { class: 'recherche', role: 'search', onsubmit: (e) => e.preventDefault() },
      h('label', { class: 'sr-only', for: 'recherche-stock' }, 'Rechercher un produit en stock'),
      h('span', { class: 'recherche-icone' }, icone('search', { taille: 20 })),
      h('input', { id: 'recherche-stock', class: 'recherche-entree', type: 'search', placeholder: 'Rechercher un produit', autocomplete: 'off', oninput: (e) => { recherche = e.target.value; dessiner(); } }),
    ),
    liste.length ? conteneur : etatVide({ icone: 'package', titre: 'Aucun produit', texte: 'Ajoutez votre premier produit au catalogue.', action: { libelle: 'Ajouter un produit', fn: () => ouvrirFormulaireProduit({ categories, surSauvegarde: ctx.rafraichir }) } }),
  );
  dessiner();
  return racine;
}

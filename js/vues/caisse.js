// Écran Caisse : catalogue de produits en vignettes, recherche, catégories, panier flottant.
import { h, icone, normaliser, etatVide, toast, majuscule, formaterDateLongue, pluriel } from '../ui.js';
import { toutLire } from '../db.js';
import * as panier from '../store.js';
import { carteProduit, composantPanier, conserverFocus, enteteEcran, afficherRefusStock } from '../composants.js';
import { calculerTotaux, enrichirPanier, estStockBas, formaterFCFA, joursDepuis, verifierStock } from '../calc.js';
import { scanDisponible, scannerCode } from '../scanner.js';
import { SEUIL_SAUVEGARDE_JOURS } from '../config.js';

const ICONES_CATEGORIES = {
  Alimentation: 'wheat',
  Boissons: 'cup-soda',
  'Hygiène': 'bubbles',
  'Épicerie': 'shopping-basket',
  Divers: 'package',
};

// L'état de la recherche est conservé quand on change d'écran puis qu'on revient.
let recherche = '';
let categorie = 'Tout';

export async function vueCaisse(ctx) {
  const liste = await toutLire('produits');
  const produits = new Map(liste.map((p) => [p.id, p]));
  panier.purger(new Set(produits.keys()));
  const ventes = await toutLire('ventes');
  const categories = ['Tout', ...new Set(liste.map((p) => p.categorie || 'Divers'))];
  if (!categories.includes(categorie)) categorie = 'Tout';

  const racine = h('div', { class: 'vue vue-caisse' });
  const grille = h('div', { class: 'grille-produits' });
  const compteur = h('p', { class: 'compteur-resultats', 'aria-live': 'polite' });
  const noeuds = new Map();

  /* ---- filtre ---- */
  function filtres() {
    const q = normaliser(recherche);
    return liste.filter((p) => {
      if (categorie !== 'Tout' && (p.categorie || 'Divers') !== categorie) return false;
      if (!q) return true;
      return normaliser(p.nom).includes(q) || normaliser(p.id).includes(q) || normaliser(p.codeBarres).includes(q);
    });
  }

  function dessinerGrille() {
    const trouves = filtres();
    noeuds.clear();
    compteur.textContent = pluriel(trouves.length, 'produit');
    if (!trouves.length) {
      grille.replaceChildren(etatVide({
        icone: 'search',
        titre: 'Aucun produit trouvé',
        texte: recherche ? `Aucun résultat pour « ${recherche} ».` : 'Cette catégorie est vide.',
        action: { libelle: 'Afficher tous les produits', fn: () => { recherche = ''; categorie = 'Tout'; champRecherche.value = ''; dessinerChips(); dessinerGrille(); } },
      }));
      return;
    }
    grille.replaceChildren(...trouves.map((p, i) => {
      const noeud = carteProduit(p);
      noeud.classList.add('carte-entree');
      noeud.style.setProperty('--i', String(Math.min(i, 12)));
      noeuds.set(p.id, { noeud, q: panier.quantite(p.id) });
      return noeud;
    }));
  }

  function actualiserCartes() {
    conserverFocus(racine, () => {
      for (const [id, entree] of noeuds) {
        const q = panier.quantite(id);
        if (q === entree.q) continue;
        const nouveau = carteProduit(produits.get(id));
        entree.noeud.replaceWith(nouveau);
        entree.noeud = nouveau;
        entree.q = q;
      }
    });
    dessinerBarre();
  }

  /* ---- recherche et catégories ---- */
  const champRecherche = h('input', {
    id: 'recherche', class: 'recherche-entree', type: 'search', autocomplete: 'off', enterkeyhint: 'search',
    placeholder: 'Nom ou code (ex. A01)', value: recherche,
    oninput: (e) => { recherche = e.target.value; dessinerGrille(); },
  });

  async function lancerScan() {
    if (!scanDisponible()) {
      toast('Le scan n\u2019est pas disponible sur cet appareil : saisissez le code dans la recherche.');
      champRecherche.focus();
      return;
    }
    try {
      const code = await scannerCode();
      if (!code) return;
      recherche = code;
      champRecherche.value = code;
      dessinerGrille();
      const trouves = filtres();
      if (trouves.length === 1 && trouves[0].stock > 0) {
        panier.ajouter(trouves[0].id);
        toast(`${trouves[0].nom} ajouté au panier`, { type: 'succes' });
      } else if (!trouves.length) {
        toast(`Code inconnu : ${code}`, { type: 'erreur' });
      }
    } catch {
      toast('Caméra inaccessible : saisissez le code dans la recherche.', { type: 'erreur' });
      champRecherche.focus();
    }
  }

  const barreRecherche = h(
    'form',
    { class: 'recherche', role: 'search', onsubmit: (e) => e.preventDefault() },
    h('label', { class: 'sr-only', for: 'recherche' }, 'Rechercher un produit par nom ou par code'),
    h('span', { class: 'recherche-icone' }, icone('search', { taille: 20 })),
    champRecherche,
    h('button', { class: 'btn-icone', type: 'button', 'aria-label': 'Scanner un code-barres', onclick: lancerScan }, icone('scan-barcode', { taille: 22 })),
  );

  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Catégories' });
  function dessinerChips() {
    chips.replaceChildren(...categories.map((c) =>
      h('button', {
        class: `chip ${c === categorie ? 'chip-actif' : ''}`.trim(), type: 'button', 'aria-pressed': String(c === categorie),
        onclick: () => { categorie = c; dessinerChips(); dessinerGrille(); },
      }, icone(c === 'Tout' ? 'layout-grid' : ICONES_CATEGORIES[c] || 'package', { taille: 18 }), c,
        h('span', { class: 'chip-compte' }, String(c === 'Tout' ? liste.length : liste.filter((p) => (p.categorie || 'Divers') === c).length))),
    ));
  }

  /* ---- bandeaux d'information ---- */
  const nbBas = liste.filter(estStockBas).length;
  const joursSansSauvegarde = joursDepuis(ctx.parametres.derniereSauvegarde);
  const bandeaux = h(
    'div',
    { class: 'bandeaux' },
    nbBas > 0 && h('a', { class: 'bandeau bandeau-alerte', href: '#/stock' }, icone('triangle-alert', { taille: 20 }), h('span', {}, `${pluriel(nbBas, 'produit')} à réapprovisionner`), icone('chevron-right', { taille: 18 })),
    ventes.length > 0 && joursSansSauvegarde > SEUIL_SAUVEGARDE_JOURS && h('a', { class: 'bandeau bandeau-info', href: '#/reglages' }, icone('hard-drive', { taille: 20 }), h('span', {}, ctx.parametres.derniereSauvegarde ? `Dernière sauvegarde il y a ${joursSansSauvegarde} jours` : 'Aucune sauvegarde de vos données'), icone('chevron-right', { taille: 18 })),
  );

  /* ---- panier flottant (mobile) ---- */
  const barre = h('div', { class: 'barre-panier', hidden: true });
  let dernierNombre = 0;
  function dessinerBarre() {
    const n = panier.nbArticles();
    const augmente = n > dernierNombre;
    dernierNombre = n;
    barre.hidden = n === 0;
    if (n === 0) { barre.replaceChildren(); return; }
    const totaux = calculerTotaux(enrichirPanier(panier.lignes(), produits), ctx.parametres.tva);
    barre.replaceChildren(h(
      'a',
      { class: 'barre-panier-lien', href: '#/panier', 'aria-label': `Voir le panier : ${pluriel(n, 'article')}, total ${formaterFCFA(totaux.ttc)}` },
      h('span', { class: `barre-compteur ${augmente ? 'bump' : ''}`.trim(), 'aria-hidden': 'true' }, String(n)),
      h('span', { class: 'barre-texte' }, 'Voir le panier'),
      h('span', { class: 'barre-total' }, formaterFCFA(totaux.ttc)),
    ));
  }

  /* ---- panneau panier (tablette et ordinateur) ---- */
  async function encaisser() {
    const fraiches = new Map((await toutLire('produits')).map((p) => [p.id, p]));
    const controle = verifierStock(panier.lignes(), fraiches);
    if (!controle.ok) { afficherRefusStock(controle.erreurs, { naviguer: ctx.naviguer }); return; }
    ctx.naviguer('#/encaissement');
  }
  const panneau = composantPanier({ produits, taux: ctx.parametres.tva, surEncaisser: encaisser, naviguer: ctx.naviguer });
  ctx.auDemontage(panneau.detruire);

  racine.append(
    enteteEcran({ titre: 'Caisse', sousTitre: majuscule(formaterDateLongue(new Date())) }),
    h(
      'div',
      { class: 'caisse-disposition' },
      h('div', { class: 'caisse-principal' }, bandeaux, barreRecherche, chips, compteur, grille),
      h('aside', { class: 'panneau-panier', 'aria-label': 'Panier en cours' }, h('h2', { class: 'panneau-titre' }, 'Panier'), panneau.noeud),
    ),
    barre,
  );

  dessinerChips();
  dessinerGrille();
  dessinerBarre();
  ctx.auDemontage(panier.abonner(actualiserCartes));
  return racine;
}

// Composants réutilisés par plusieurs écrans.
import { h, icone, etatVide, ouvrirFeuille, confirmer, annoncer, pluriel } from './ui.js';
import * as panier from './store.js';
import { QUANTITE_MAX, ILLUSTRATIONS } from './config.js';
import { calculerTotaux, enrichirPanier, formaterFCFA, formaterNombre, lireEntier, niveauStock } from './calc.js';

/* ---------------- Photo produit ---------------- */

/** Photo du produit : photo importée, sinon illustration du dossier img/produits, sinon image par défaut. */
export function imageProduit(produit, classe = '') {
  const importee = typeof produit.photo === 'string' && produit.photo.startsWith('data:image/');
  const fichier = ILLUSTRATIONS.get(produit.id);
  const src = importee ? produit.photo : fichier ? `img/produits/${fichier}` : 'img/produits/defaut.svg';
  const img = h('img', { class: `photo ${classe}`.trim(), src, alt: '', loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => {
    if (img.dataset.repli) return;
    img.dataset.repli = '1';
    img.src = 'img/produits/defaut.svg';
  });
  return img;
}

/* ---------------- Sélecteur de quantité ---------------- */

export function stepper({ valeur, nom, cle, surChangement, compact = false }) {
  return h(
    'div',
    { class: `stepper ${compact ? 'stepper-compact' : ''}`.trim(), role: 'group', 'aria-label': `Quantité : ${nom}` },
    h('button', {
      class: 'step-btn', type: 'button', 'aria-label': `Retirer un : ${nom}`, 'data-cle': `moins-${cle}`,
      onclick: () => surChangement(valeur - 1),
    }, icone('minus', { taille: 18 })),
    h('input', {
      class: 'step-valeur', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: String(valeur),
      'aria-label': `Quantité de ${nom}`, 'data-cle': `qte-${cle}`,
      onfocus: (e) => e.target.select(),
      onchange: (e) => {
        const n = lireEntier(e.target.value);
        surChangement(Number.isNaN(n) ? valeur : Math.min(n, QUANTITE_MAX));
      },
    }),
    h('button', {
      class: 'step-btn', type: 'button', 'aria-label': `Ajouter un : ${nom}`, 'data-cle': `plus-${cle}`,
      onclick: () => surChangement(valeur + 1),
    }, icone('plus', { taille: 18 })),
  );
}

/** Remet le focus sur le contrôle qui l'avait avant un redessin (navigation au clavier). */
export function conserverFocus(racine, action) {
  const cle = document.activeElement?.dataset?.cle;
  const dansRacine = cle && racine.contains(document.activeElement);
  action();
  if (dansRacine) racine.querySelector(`[data-cle="${CSS.escape(cle)}"]`)?.focus({ preventScroll: true });
}

/* ---------------- Carte produit (écran Caisse) ---------------- */

export function carteProduit(produit) {
  const q = panier.quantite(produit.id);
  const niveau = niveauStock(produit);
  const rupture = niveau === 'rupture';
  const depasse = q > produit.stock;

  const controle =
    q > 0
      ? stepper({
          valeur: q, nom: produit.nom, cle: produit.id, compact: true,
          surChangement: (n) => panier.definir(produit.id, n),
        })
      : h('button', {
          class: 'btn-rond', type: 'button', disabled: rupture,
          'aria-label': rupture ? `${produit.nom} : épuisé` : `Ajouter : ${produit.nom}`,
          'data-cle': `plus-${produit.id}`,
          onclick: () => {
            panier.ajouter(produit.id);
            annoncer(`${produit.nom} ajouté au panier`);
          },
        }, icone('plus', { taille: 26 }));

  return h(
    'article',
    { class: `carte-produit ${q > 0 ? 'dans-panier' : ''} ${rupture ? 'epuise' : ''} ${depasse ? 'depasse' : ''}`.trim(), 'data-id': produit.id },
    h(
      'div',
      { class: 'carte-photo' },
      imageProduit(produit),
      niveau === 'bas' && h('span', { class: 'ruban ruban-bas' }, 'Stock bas'),
      rupture && h('span', { class: 'ruban ruban-rupture' }, 'Épuisé'),
      h('div', { class: 'carte-controle' }, controle),
    ),
    h(
      'div',
      { class: 'carte-corps' },
      h('h3', { class: 'carte-nom' }, produit.nom),
      h('p', { class: 'carte-meta' }, h('span', { class: 'code' }, produit.id), h('span', { class: `stock-texte stock-${niveau}` }, `${produit.stock} en stock`)),
      h('p', { class: 'carte-prix', 'aria-label': `${formaterFCFA(produit.prixVente)} hors taxes` },
        h('span', { class: 'montant' }, formaterNombre(produit.prixVente)),
        h('span', { class: 'devise' }, 'FCFA'),
        h('span', { class: 'ht' }, 'HT')),
      depasse && h('p', { class: 'carte-alerte' }, `Seulement ${produit.stock} en stock`),
    ),
  );
}

/* ---------------- Panier (écran dédié et panneau tablette) ---------------- */

/**
 * Panier complet : lignes, totaux et bouton d'encaissement. Se redessine seul quand le panier change.
 * @returns {{noeud: HTMLElement, detruire: () => void}}
 */
export function composantPanier({ produits, taux, surEncaisser, naviguer }) {
  const racine = h('div', { class: 'panier' });

  function dessiner() {
    conserverFocus(racine, () => {
      const lignes = enrichirPanier(panier.lignes(), produits);
      if (!lignes.length) {
        racine.replaceChildren(etatVide({
          icone: 'shopping-cart', titre: 'Votre panier est vide',
          texte: 'Ajoutez des produits depuis la caisse pour commencer une vente.',
          action: naviguer ? { libelle: 'Voir les produits', fn: () => naviguer('#/caisse') } : null,
        }));
        return;
      }
      const totaux = calculerTotaux(lignes, taux);
      const pourcentage = (taux / 100).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

      const liste = h('ul', { class: 'lignes-panier' }, lignes.map((l) => {
        const produit = produits.get(l.produitId);
        return h(
          'li',
          { class: `ligne-panier ${l.quantite > l.stock ? 'ligne-alerte' : ''}`.trim() },
          h('div', { class: 'ligne-photo' }, imageProduit(produit)),
          h(
            'div',
            { class: 'ligne-info' },
            h('p', { class: 'ligne-nom' }, l.nom),
            h('p', { class: 'ligne-pu' }, `${formaterFCFA(l.prixUnitaire)} l'unité, HT`),
            l.quantite > l.stock && h('p', { class: 'ligne-erreur' }, `Stock insuffisant : ${pluriel(l.stock, 'disponible')}`),
          ),
          h(
            'div',
            { class: 'ligne-droite' },
            h('p', { class: 'ligne-total' }, formaterFCFA(l.quantite * l.prixUnitaire)),
            stepper({ valeur: l.quantite, nom: l.nom, cle: l.produitId, compact: true, surChangement: (n) => panier.definir(l.produitId, n) }),
          ),
          h('button', {
            class: 'btn-icone btn-icone-danger', type: 'button', 'aria-label': `Retirer du panier : ${l.nom}`,
            'data-cle': `retirer-${l.produitId}`, onclick: () => panier.retirer(l.produitId),
          }, icone('trash-2', { taille: 20 })),
        );
      }));

      const resume = h(
        'dl',
        { class: 'resume' },
        h('div', {}, h('dt', {}, 'Total HT'), h('dd', {}, formaterFCFA(totaux.ht))),
        h('div', {}, h('dt', {}, `TVA (${pourcentage} %)`), h('dd', {}, formaterFCFA(totaux.tva))),
        h('div', { class: 'resume-ttc' }, h('dt', {}, 'Total TTC'), h('dd', {}, formaterFCFA(totaux.ttc))),
      );

      racine.replaceChildren(
        liste,
        h(
          'div',
          { class: 'panier-pied' },
          resume,
          h('button', { class: 'btn btn-primaire btn-grand', type: 'button', onclick: surEncaisser, 'data-cle': 'encaisser' }, `Encaisser · ${formaterFCFA(totaux.ttc)}`),
          h('button', {
            class: 'btn btn-lien', type: 'button', 'data-cle': 'vider',
            onclick: async () => {
              const ok = await confirmer({ titre: 'Vider le panier ?', message: 'Tous les articles seront retirés du panier.', ok: 'Vider le panier', danger: true });
              if (ok) panier.vider();
            },
          }, 'Vider le panier'),
        ),
      );
    });
  }

  dessiner();
  const arreter = panier.abonner(dessiner);
  return { noeud: racine, detruire: arreter };
}

/* ---------------- Vente refusée ---------------- */

/** Explique pourquoi la vente est refusée et propose de corriger le panier. */
export function afficherRefusStock(erreurs, { naviguer, surCorrection = null } = {}) {
  const lignes = erreurs.map((e) => {
    if (e.motif === 'inconnu') return `${e.nom} : produit introuvable`;
    if (e.motif === 'quantite') return `${e.nom} : quantité invalide`;
    return `${e.nom} : ${pluriel(e.disponible, 'disponible')}, ${e.demande} demandé${e.demande > 1 ? 's' : ''}`;
  });
  const feuille = ouvrirFeuille({
    titre: 'Vente refusée',
    classe: 'feuille-erreur',
    contenu: h(
      'div',
      {},
      h('p', { class: 'refus-intro' }, h('span', { class: 'refus-icone' }, icone('circle-alert', { taille: 22 })), 'Stock insuffisant. Aucune vente n\u2019a été enregistrée.'),
      h('ul', { class: 'refus-liste' }, lignes.map((t) => h('li', {}, t))),
      h(
        'div',
        { class: 'feuille-actions' },
        h('button', {
          class: 'btn btn-secondaire', type: 'button',
          onclick: () => {
            for (const e of erreurs) panier.definir(e.produitId, Math.max(0, e.disponible));
            feuille.fermer();
            if (surCorrection) surCorrection();
          },
        }, 'Ajuster au stock disponible'),
        h('button', {
          class: 'btn btn-primaire', type: 'button',
          onclick: () => { feuille.fermer(); naviguer?.('#/panier'); },
        }, 'Corriger le panier'),
      ),
    ),
  });
  return feuille;
}

/* ---------------- En-tête d'écran ---------------- */

export function enteteEcran({ titre, sousTitre = null, retour = null, actions = [] }) {
  return h(
    'header',
    { class: 'ecran-entete' },
    retour && h('a', { class: 'btn-icone btn-retour', href: retour, 'aria-label': 'Retour' }, icone('arrow-left', { taille: 22 })),
    h(
      'div',
      { class: 'ecran-titres' },
      h('h1', { class: 'ecran-titre', tabindex: '-1' }, titre),
      sousTitre && h('p', { class: 'ecran-sous-titre' }, sousTitre),
    ),
    actions.length > 0 && h('div', { class: 'ecran-actions' }, actions),
  );
}

/* ---------------- Champ de formulaire ---------------- */

let compteurChamps = 0;

/**
 * Champ avec libellé toujours visible, aide et message d'erreur.
 * Retourne { noeud, entree, erreur(message) }.
 */
export function champ({ libelle, type = 'text', valeur = '', aide = null, attributs = {}, element = 'input', options = null }) {
  const id = `champ-${++compteurChamps}`;
  const idMessage = `${id}-msg`;
  const entree =
    element === 'select'
      ? h('select', { id, class: 'entree', ...attributs }, options)
      : h('input', { id, class: 'entree', type, value: valeur === null ? '' : String(valeur), ...attributs });
  const message = h('p', { class: 'champ-erreur', id: idMessage, role: 'alert', hidden: true });
  const noeud = h(
    'div',
    { class: 'champ' },
    h('label', { class: 'champ-libelle', for: id }, libelle),
    entree,
    aide && h('p', { class: 'champ-aide' }, aide),
    message,
  );
  return {
    noeud,
    entree,
    erreur(texte) {
      if (texte) {
        message.textContent = texte;
        message.hidden = false;
        entree.setAttribute('aria-invalid', 'true');
        entree.setAttribute('aria-describedby', idMessage);
      } else {
        message.textContent = '';
        message.hidden = true;
        entree.removeAttribute('aria-invalid');
        entree.removeAttribute('aria-describedby');
      }
    },
  };
}

/* ---------------- Libellés ---------------- */

export function libelleMode(mode) {
  return mode === 'mobile_money' ? 'Mobile Money' : 'Espèces';
}

export function iconeMode(mode) {
  return mode === 'mobile_money' ? 'smartphone' : 'banknote';
}

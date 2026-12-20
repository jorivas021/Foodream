// Écran Panier (mobile) : lignes, totaux, bouton Encaisser.
import { h } from '../ui.js';
import { toutLire } from '../db.js';
import * as panier from '../store.js';
import { composantPanier, enteteEcran, afficherRefusStock } from '../composants.js';
import { verifierStock } from '../calc.js';

export async function vuePanier(ctx) {
  const produits = new Map((await toutLire('produits')).map((p) => [p.id, p]));
  panier.purger(new Set(produits.keys()));

  async function encaisser() {
    // On relit le stock au moment d'encaisser : il a pu changer depuis l'ouverture de l'écran.
    const fraiches = new Map((await toutLire('produits')).map((p) => [p.id, p]));
    const controle = verifierStock(panier.lignes(), fraiches);
    if (!controle.ok) {
      afficherRefusStock(controle.erreurs, { naviguer: ctx.naviguer });
      return;
    }
    ctx.naviguer('#/encaissement');
  }

  const composant = composantPanier({ produits, taux: ctx.parametres.tva, surEncaisser: encaisser, naviguer: ctx.naviguer });
  ctx.auDemontage(composant.detruire);
  return h('div', { class: 'vue vue-panier' }, enteteEcran({ titre: 'Panier', retour: '#/caisse' }), composant.noeud);
}

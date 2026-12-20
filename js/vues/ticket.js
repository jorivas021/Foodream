// Ticket de caisse : affichage façon papier thermique, impression, partage.
import { h, icone, toast, codeBarres, formaterDateNumerique, formaterHeure } from '../ui.js';
import { lire, lignesDeVente } from '../db.js';
import { enteteEcran, libelleMode } from '../composants.js';
import { formaterFCFA, formaterNombre, formaterNumero } from '../calc.js';
import { partagerTexte } from '../pwa.js';

const pourcentage = (taux) => (taux / 100).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Version texte du ticket (partage, presse-papiers). */
export function texteTicket(vente, lignes, boutique) {
  const sortie = [
    boutique,
    `${formaterDateNumerique(vente.dateHeure)} ${formaterHeure(vente.dateHeure)}`,
    `${vente.type === 'avoir' ? 'Avoir' : 'Ticket'} ${formaterNumero(vente)}`,
    `Vendeur : ${vente.vendeur}`,
    '--------------------------------',
    ...lignes.map((l) => `${l.quantite} x ${l.nom} : ${formaterNombre(l.quantite * l.prixUnitaire)}`),
    '--------------------------------',
    `Total HT : ${formaterFCFA(vente.totalHT)}`,
    `TVA ${pourcentage(vente.taux ?? 1925)} % : ${formaterFCFA(vente.tva)}`,
    `TOTAL TTC : ${formaterFCFA(vente.totalTTC)}`,
    `Paiement : ${libelleMode(vente.modePaiement)}`,
    'Merci de votre visite',
  ];
  return sortie.join('\n');
}

const ligneDouble = (gauche, droite, classe = '') =>
  h('div', { class: `ticket-ligne-double ${classe}`.trim() }, h('span', {}, gauche), h('span', {}, droite));

export function noeudTicket(vente, lignes, boutique) {
  const avoir = vente.type === 'avoir';
  return h(
    'article',
    { class: 'ticket', 'aria-label': `Ticket de caisse ${formaterNumero(vente)}` },
    h('p', { class: 'ticket-boutique' }, boutique),
    h('p', { class: 'ticket-centre' }, `${formaterDateNumerique(vente.dateHeure)} à ${formaterHeure(vente.dateHeure)}`),
    h('p', { class: 'ticket-centre ticket-numero' }, `${avoir ? 'Avoir' : 'Ticket'} ${formaterNumero(vente)}`),
    avoir && h('p', { class: 'ticket-centre' }, `Annule la vente ${String(vente.venteOrigine).padStart(4, '0')}`),
    h('p', { class: 'ticket-centre' }, `Vendeur : ${vente.vendeur}`),
    h('hr', { class: 'pointilles' }),
    h('ul', { class: 'ticket-lignes' }, lignes.map((l) =>
      h('li', {}, h('span', { class: 'ticket-nom' }, l.nom), ligneDouble(`${l.quantite} × ${formaterNombre(l.prixUnitaire)}`, formaterNombre(l.quantite * l.prixUnitaire))),
    )),
    h('hr', { class: 'pointilles' }),
    ligneDouble('Total HT', formaterFCFA(vente.totalHT)),
    ligneDouble(`TVA ${pourcentage(vente.taux ?? 1925)} %`, formaterFCFA(vente.tva)),
    ligneDouble('TOTAL TTC', formaterFCFA(vente.totalTTC), 'ticket-ttc'),
    h('hr', { class: 'pointilles' }),
    ligneDouble('Paiement', libelleMode(vente.modePaiement)),
    vente.modePaiement === 'especes' && vente.montantRecu != null && ligneDouble('Reçu', formaterFCFA(vente.montantRecu)),
    vente.modePaiement === 'especes' && vente.monnaie != null && ligneDouble('Rendu', formaterFCFA(vente.monnaie)),
    vente.modePaiement === 'mobile_money' && vente.telephone && ligneDouble('Téléphone', vente.telephone),
    vente.modePaiement === 'mobile_money' && vente.reference && ligneDouble('Référence', vente.reference),
    codeBarres(formaterNumero(vente)),
    h('p', { class: 'ticket-centre ticket-merci' }, 'Merci de votre visite'),
  );
}

export async function vueTicket(ctx) {
  const vente = await lire('ventes', Number(ctx.params.id));
  if (!vente) {
    ctx.naviguer('#/ventes');
    return h('div');
  }
  const lignes = await lignesDeVente(vente.id);
  const boutique = ctx.parametres.boutique;

  async function partager() {
    const resultat = await partagerTexte(`Ticket ${formaterNumero(vente)}`, texteTicket(vente, lignes, boutique));
    if (resultat === 'copie') toast('Ticket copié : collez-le dans un message.', { type: 'succes' });
    else if (resultat === 'echec') toast('Partage impossible sur cet appareil.', { type: 'erreur' });
  }

  return h(
    'div',
    { class: 'vue vue-ticket' },
    enteteEcran({ titre: 'Ticket', retour: vente.type === 'avoir' ? `#/vente/${vente.id}` : '#/ventes' }),
    h('div', { class: 'ticket-scene' }, noeudTicket(vente, lignes, boutique)),
    h(
      'div',
      { class: 'actions-colonne pas-impression' },
      h('button', { class: 'btn btn-primaire btn-grand', type: 'button', onclick: () => window.print() }, icone('printer', { taille: 22 }), 'Imprimer'),
      h('button', { class: 'btn btn-secondaire btn-grand', type: 'button', onclick: partager }, icone('share-2', { taille: 22 }), 'Partager'),
      h('a', { class: 'btn btn-lien', href: '#/caisse' }, 'Nouvelle vente'),
    ),
  );
}

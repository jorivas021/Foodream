// Historique des ventes, détail d'une vente et annulation par avoir.
import { h, icone, etatVide, confirmer, toast, libelleJour, formaterHeure, formaterDateComplete, majuscule, pluriel } from '../ui.js';
import { toutLire, lire, lignesDeVente, annulerVente, ErreurMetier } from '../db.js';
import { enteteEcran, iconeMode, libelleMode } from '../composants.js';
import { estAnnulee, formaterFCFA, formaterNumero, versCSV } from '../calc.js';
import { telecharger, horodatage } from '../fichiers.js';

/** Export CSV de toutes les ventes (une ligne par article vendu). */
export async function exporterVentesCSV() {
  const [ventes, lignes] = await Promise.all([toutLire('ventes'), toutLire('lignes_vente')]);
  const parVente = new Map(ventes.map((v) => [v.id, v]));
  const lignesCSV = lignes
    .filter((l) => parVente.has(l.venteId))
    .map((l) => {
      const v = parVente.get(l.venteId);
      return {
        numero: formaterNumero(v), type: v.type === 'avoir' ? 'Avoir' : 'Vente', date: v.dateHeure, mode: libelleMode(v.modePaiement),
        vendeur: v.vendeur, code: l.produitId, produit: l.nom, quantite: l.quantite, prixUnitaireHT: l.prixUnitaire,
        totalLigneHT: l.quantite * l.prixUnitaire, totalVenteTTC: v.totalTTC,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const colonnes = [
    ['numero', 'Numéro'], ['type', 'Type'], ['date', 'Date'], ['mode', 'Paiement'], ['vendeur', 'Vendeur'], ['code', 'Code'],
    ['produit', 'Produit'], ['quantite', 'Quantité'], ['prixUnitaireHT', 'Prix unitaire HT'], ['totalLigneHT', 'Total ligne HT'], ['totalVenteTTC', 'Total vente TTC'],
  ].map(([cle, titre]) => ({ cle, titre }));
  // BOM UTF-8 : Excel reconnaît ainsi les accents.
  telecharger(`ventes-${horodatage()}.csv`, `\ufeff${versCSV(lignesCSV, colonnes)}`, 'text/csv;charset=utf-8');
  return lignesCSV.length;
}

export async function vueVentes(ctx) {
  const ventes = (await toutLire('ventes')).sort((a, b) => b.dateHeure.localeCompare(a.dateHeure) || b.id - a.id);

  const entete = enteteEcran({
    titre: 'Ventes',
    actions: ventes.length
      ? [h('button', {
          class: 'btn btn-secondaire btn-petit', type: 'button',
          onclick: async () => { const n = await exporterVentesCSV(); toast(`Export CSV créé : ${pluriel(n, 'ligne')}.`, { type: 'succes' }); },
        }, icone('download', { taille: 18 }), 'CSV')]
      : [],
  });

  if (!ventes.length) {
    return h('div', { class: 'vue vue-ventes' }, entete, etatVide({
      icone: 'receipt-text', titre: 'Aucune vente pour le moment',
      texte: 'Les ventes encaissées apparaîtront ici, avec leur ticket.',
      action: { libelle: 'Faire une vente', fn: () => ctx.naviguer('#/caisse') },
    }));
  }

  const jours = new Map();
  for (const v of ventes) {
    const cle = new Date(v.dateHeure).toDateString();
    if (!jours.has(cle)) jours.set(cle, []);
    jours.get(cle).push(v);
  }

  const groupes = [...jours.values()].map((liste) => {
    const total = liste.reduce((s, v) => s + v.totalTTC, 0);
    return h(
      'section',
      { class: 'groupe-jour' },
      h('div', { class: 'groupe-jour-entete' }, h('h2', {}, libelleJour(liste[0].dateHeure)), h('p', {}, formaterFCFA(total))),
      h('ul', { class: 'liste-ventes' }, liste.map((v) => {
        const annulee = v.type !== 'avoir' && estAnnulee(v.id, ventes);
        return h(
          'li',
          {},
          h(
            'a',
            { class: `ligne-vente ${v.type === 'avoir' ? 'ligne-avoir' : ''} ${annulee ? 'ligne-annulee' : ''}`.trim(), href: `#/vente/${v.id}` },
            h('span', { class: 'ligne-vente-icone' }, icone(v.type === 'avoir' ? 'undo-2' : iconeMode(v.modePaiement), { taille: 22 })),
            h(
              'span',
              { class: 'ligne-vente-texte' },
              h('strong', {}, `${v.type === 'avoir' ? 'Avoir' : 'Vente'} ${formaterNumero(v)}`),
              h('span', { class: 'ligne-vente-sous' }, `${formaterHeure(v.dateHeure)}, ${libelleMode(v.modePaiement)}`),
            ),
            annulee && h('span', { class: 'etiquette etiquette-gris' }, 'Annulée'),
            v.type === 'avoir' && h('span', { class: 'etiquette etiquette-rouge' }, 'Avoir'),
            h('span', { class: 'ligne-vente-montant' }, formaterFCFA(v.totalTTC)),
            icone('chevron-right', { taille: 18, classe: 'chevron' }),
          ),
        );
      })),
    );
  });
  return h('div', { class: 'vue vue-ventes' }, entete, ...groupes);
}

export async function vueVente(ctx) {
  const id = Number(ctx.params.id);
  const vente = await lire('ventes', id);
  if (!vente) {
    ctx.naviguer('#/ventes');
    return h('div');
  }
  const [lignes, ventes] = await Promise.all([lignesDeVente(id), toutLire('ventes')]);
  const avoir = vente.type === 'avoir';
  const annulee = !avoir && estAnnulee(id, ventes);
  const avoirLie = annulee ? ventes.find((v) => v.type === 'avoir' && v.venteOrigine === id) : null;
  const pourcentage = ((vente.taux ?? ctx.parametres.tva) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

  async function annuler() {
    const ok = await confirmer({
      titre: 'Annuler cette vente ?',
      message: `Un avoir de ${formaterFCFA(vente.totalTTC)} sera créé et les articles retourneront en stock. La vente d\u2019origine reste conservée telle quelle.`,
      ok: 'Annuler la vente', annuler: 'Garder la vente', danger: true,
    });
    if (!ok) return;
    try {
      const { avoir: nouvelAvoir } = await annulerVente(id, ctx.parametres.vendeur);
      toast(`Vente annulée : avoir ${formaterNumero(nouvelAvoir)} créé.`, { type: 'succes' });
      ctx.rafraichir();
    } catch (e) {
      toast(e instanceof ErreurMetier ? e.message : 'L\u2019annulation a échoué. Réessayez.', { type: 'erreur' });
    }
  }

  return h(
    'div',
    { class: 'vue vue-vente' },
    enteteEcran({ titre: `${avoir ? 'Avoir' : 'Vente'} ${formaterNumero(vente)}`, sousTitre: majuscule(formaterDateComplete(vente.dateHeure)), retour: '#/ventes' }),
    annulee && h('p', { class: 'bandeau bandeau-alerte' }, icone('undo-2', { taille: 20 }), h('span', {}, 'Cette vente a été annulée.'), avoirLie && h('a', { class: 'lien', href: `#/vente/${avoirLie.id}` }, `Voir l\u2019avoir ${formaterNumero(avoirLie)}`)),
    avoir && h('p', { class: 'bandeau bandeau-info' }, icone('undo-2', { taille: 20 }), h('span', {}, 'Cet avoir annule la vente'), h('a', { class: 'lien', href: `#/vente/${vente.venteOrigine}` }, String(vente.venteOrigine).padStart(4, '0'))),
    h(
      'section',
      { class: 'carte-detail' },
      h('dl', { class: 'infos' },
        h('div', {}, h('dt', {}, 'Heure'), h('dd', {}, formaterHeure(vente.dateHeure))),
        h('div', {}, h('dt', {}, 'Vendeur'), h('dd', {}, vente.vendeur)),
        h('div', {}, h('dt', {}, 'Paiement'), h('dd', {}, libelleMode(vente.modePaiement))),
        vente.telephone && h('div', {}, h('dt', {}, 'Téléphone'), h('dd', {}, vente.telephone)),
        vente.reference && h('div', {}, h('dt', {}, 'Référence'), h('dd', {}, vente.reference)),
      ),
      h('ul', { class: 'detail-lignes' }, lignes.map((l) =>
        h('li', {}, h('span', {}, `${l.quantite} × ${l.nom}`), h('span', {}, formaterFCFA(l.quantite * l.prixUnitaire))),
      )),
      h('dl', { class: 'resume' },
        h('div', {}, h('dt', {}, 'Total HT'), h('dd', {}, formaterFCFA(vente.totalHT))),
        h('div', {}, h('dt', {}, `TVA (${pourcentage} %)`), h('dd', {}, formaterFCFA(vente.tva))),
        h('div', { class: 'resume-ttc' }, h('dt', {}, 'Total TTC'), h('dd', {}, formaterFCFA(vente.totalTTC))),
      ),
    ),
    h(
      'div',
      { class: 'actions-colonne' },
      h('a', { class: 'btn btn-primaire btn-grand', href: `#/ticket/${vente.id}` }, icone('receipt-text', { taille: 22 }), 'Voir le ticket'),
      !avoir && !annulee && h('button', { class: 'btn btn-danger-contour btn-grand', type: 'button', onclick: annuler }, icone('undo-2', { taille: 22 }), 'Annuler par une vente d\u2019avoir'),
    ),
  );
}

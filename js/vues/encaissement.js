// Écran Encaissement : choix du mode de paiement, monnaie à rendre, validation de la vente.
import { h, icone, toast, annoncer, progression } from '../ui.js';
import { toutLire, enregistrerVente, ErreurStock } from '../db.js';
import * as panier from '../store.js';
import { champ, enteteEcran, afficherRefusStock } from '../composants.js';
import { calculerTotaux, enrichirPanier, formaterFCFA, lireEntier, monnaieARendre, montantsRapides, telephoneValide } from '../calc.js';
import { notifierStockBas, vibrer } from '../pwa.js';

export async function vueEncaissement(ctx) {
  const produits = new Map((await toutLire('produits')).map((p) => [p.id, p]));
  const lignes = enrichirPanier(panier.lignes(), produits);
  if (!lignes.length) {
    ctx.naviguer('#/caisse');
    return h('div');
  }
  const taux = ctx.parametres.tva;
  const total = calculerTotaux(lignes, taux).ttc;
  let mode = 'especes';

  /* ---- champs ---- */
  const champRecu = champ({
    libelle: 'Montant reçu en FCFA',
    attributs: { inputmode: 'numeric', autocomplete: 'off', placeholder: String(total), oninput: majEtat },
  });
  const champTel = champ({
    libelle: 'Numéro Mobile Money du client', type: 'tel',
    attributs: { inputmode: 'tel', autocomplete: 'tel', placeholder: '06 123 45 67', maxlength: '20', oninput: majEtat },
  });
  const champRef = champ({
    libelle: 'Référence de la transaction (facultatif)',
    attributs: { autocomplete: 'off', maxlength: '40' },
  });

  const recu = () => lireEntier(champRecu.entree.value);
  const estValide = () => (mode === 'especes' ? Number.isFinite(recu()) && recu() >= total : telephoneValide(champTel.entree.value));

  /* ---- modes de paiement ---- */
  const tuiles = {};
  const choix = h('div', { class: 'tuiles-paiement', role: 'radiogroup', 'aria-label': 'Mode de paiement' });
  for (const [cle, libelle, nomIcone] of [['especes', 'Espèces', 'banknote'], ['mobile_money', 'Mobile Money', 'smartphone']]) {
    tuiles[cle] = h('button', {
      class: 'tuile-paiement', type: 'button', role: 'radio', 'aria-checked': String(cle === mode),
      onclick: () => choisirMode(cle),
    }, icone(nomIcone, { taille: 34 }), h('span', {}, libelle));
    choix.append(tuiles[cle]);
  }

  /* ---- panneau espèces ---- */
  const rapides = h('div', { class: 'montants-rapides', role: 'group', 'aria-label': 'Montants rapides' });
  const retour = h('div', { class: 'monnaie', 'aria-live': 'polite' });
  const panneauEspeces = h('div', { class: 'panneau-paiement' }, champRecu.noeud, rapides, retour);

  function dessinerRapides() {
    rapides.replaceChildren(...montantsRapides(total).map((m) =>
      h('button', {
        class: `chip ${recu() === m ? 'chip-actif' : ''}`.trim(), type: 'button',
        onclick: () => { champRecu.entree.value = String(m); majEtat(); },
      }, formaterFCFA(m)),
    ));
  }

  /* ---- panneau Mobile Money ---- */
  const panneauMomo = h(
    'div',
    { class: 'panneau-paiement', hidden: true },
    champTel.noeud,
    champRef.noeud,
    h('p', { class: 'note' }, icone('info', { taille: 18 }), 'Validez la vente une fois le paiement reçu sur votre téléphone.'),
  );

  /* ---- bouton de validation ---- */
  const bouton = h('button', { class: 'btn btn-primaire btn-grand', type: 'button', disabled: true, onclick: valider }, 'Valider la vente');

  function majEtat() {
    const r = recu();
    retour.replaceChildren();
    if (mode === 'especes' && Number.isFinite(r)) {
      const diff = monnaieARendre(r, total);
      retour.append(
        diff >= 0
          ? h('div', { class: 'monnaie-ok' }, h('span', {}, 'Monnaie à rendre'), h('strong', {}, formaterFCFA(diff)))
          : h('div', { class: 'monnaie-manque' }, h('span', {}, 'Il manque'), h('strong', {}, formaterFCFA(-diff))),
      );
    }
    dessinerRapides();
    bouton.disabled = !estValide();
  }

  function choisirMode(cle) {
    mode = cle;
    for (const [k, el] of Object.entries(tuiles)) el.setAttribute('aria-checked', String(k === cle));
    panneauEspeces.hidden = cle !== 'especes';
    panneauMomo.hidden = cle !== 'mobile_money';
    majEtat();
  }

  async function valider() {
    if (!estValide()) return;
    bouton.disabled = true;
    bouton.classList.add('btn-chargement');
    bouton.textContent = 'Enregistrement en cours…';
    progression.demarrer();
    try {
      const resultat = await enregistrerVente({
        lignes: panier.lignes(),
        modePaiement: mode,
        vendeur: ctx.parametres.vendeur,
        taux,
        montantRecu: mode === 'especes' ? recu() : undefined,
        telephone: champTel.entree.value.trim(),
        reference: champRef.entree.value.trim(),
      });
      panier.vider();
      vibrer();
      notifierStockBas(resultat.stocksBas, ctx.parametres.notifications);
      annoncer('Vente enregistrée');
      ctx.naviguer(`#/confirmation/${resultat.vente.id}`);
    } catch (erreur) {
      bouton.classList.remove('btn-chargement');
      bouton.textContent = 'Valider la vente';
      bouton.disabled = !estValide();
      if (erreur instanceof ErreurStock) {
        afficherRefusStock(erreur.details, { naviguer: ctx.naviguer });
      } else {
        console.error(erreur);
        toast('La vente n\u2019a pas pu être enregistrée. Réessayez.', { type: 'erreur' });
      }
    } finally {
      progression.terminer();
    }
  }

  const racine = h(
    'div',
    { class: 'vue vue-encaissement' },
    enteteEcran({ titre: 'Encaissement', retour: '#/panier' }),
    h(
      'section',
      { class: 'a-payer', 'aria-label': 'Montant à payer' },
      h('p', { class: 'a-payer-libelle' }, 'À payer'),
      h('p', { class: 'a-payer-montant' }, formaterFCFA(total)),
    ),
    choix,
    panneauEspeces,
    panneauMomo,
    h('div', { class: 'action-fixe' }, bouton),
  );
  majEtat();
  return racine;
}

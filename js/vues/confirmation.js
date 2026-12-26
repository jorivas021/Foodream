// Écran de confirmation après une vente : grand numéro de commande, monnaie rendue.
import { h, icone, ouvrirFeuille, animerNombre, confettis } from '../ui.js';
import { lire, setParametre } from '../db.js';
import { enteteEcran, libelleMode } from '../composants.js';
import { formaterFCFA, formaterNumero } from '../calc.js';
import { estInstallee, installationDisponible, installer } from '../pwa.js';

function proposerInstallation() {
  const feuille = ouvrirFeuille({
    titre: 'Installer CaisseBoutique',
    contenu: h(
      'div',
      {},
      h('p', { class: 'feuille-texte' }, 'Ajoutez l\u2019application à votre écran d\u2019accueil : elle s\u2019ouvre plus vite et fonctionne sans connexion.'),
      h(
        'div',
        { class: 'feuille-actions' },
        h('button', { class: 'btn btn-secondaire', type: 'button', onclick: () => feuille.fermer() }, 'Plus tard'),
        h('button', { class: 'btn btn-primaire', type: 'button', onclick: async () => { feuille.fermer(); await installer(); } }, 'Installer'),
      ),
    ),
  });
}

export async function vueConfirmation(ctx) {
  const vente = await lire('ventes', Number(ctx.params.id));
  if (!vente) {
    ctx.naviguer('#/caisse');
    return h('div');
  }

  // L'invitation d'installation n'apparaît qu'après une première vente réussie, une seule fois.
  if (installationDisponible() && !estInstallee() && !ctx.parametres.installProposee) {
    setParametre('installProposee', true);
    const minuteur = setTimeout(proposerInstallation, 900);
    ctx.auDemontage(() => clearTimeout(minuteur));
  }

  const total = h('p', { class: 'confirmation-total' }, formaterFCFA(vente.totalTTC));
  const coche = h('div', { class: 'confirmation-coche' }, icone('check', { taille: 56 }));
  requestAnimationFrame(() => {
    animerNombre(total, vente.totalTTC, formaterFCFA, 600);
    confettis(coche.parentElement);
  });

  return h(
    'div',
    { class: 'vue vue-confirmation' },
    enteteEcran({ titre: 'Vente enregistrée' }),
    h(
      'section',
      { class: 'confirmation' },
      coche,
      h('p', { class: 'confirmation-label' }, 'Commande'),
      h('p', { class: 'confirmation-numero' }, `N° ${formaterNumero(vente)}`),
      total,
      h('p', { class: 'confirmation-mode' }, `Payé en ${libelleMode(vente.modePaiement).toLowerCase()}`),
      vente.modePaiement === 'especes' && vente.monnaie > 0 && h('div', { class: 'monnaie-ok monnaie-confirmation' }, h('span', {}, 'Monnaie rendue'), h('strong', {}, formaterFCFA(vente.monnaie))),
    ),
    h(
      'div',
      { class: 'actions-colonne' },
      h('a', { class: 'btn btn-primaire btn-grand', href: `#/ticket/${vente.id}` }, 'Voir le ticket'),
      h('a', { class: 'btn btn-secondaire btn-grand', href: '#/caisse' }, 'Nouvelle vente'),
    ),
  );
}

// Entrée de stock (approvisionnement) avec historique du produit choisi.
import { h, etatVide, toast, aujourdhuiISO, formaterDateNumerique } from '../ui.js';
import { toutLire, approvisionnementsDuProduit, approvisionner, ErreurMetier } from '../db.js';
import { champ, enteteEcran } from '../composants.js';
import { formaterFCFA, lireEntier } from '../calc.js';

export async function vueApprovisionnement(ctx) {
  const liste = (await toutLire('produits')).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  if (!liste.length) {
    return h('div', { class: 'vue' }, enteteEcran({ titre: 'Approvisionnement', retour: '#/stock' }),
      etatVide({ icone: 'package', titre: 'Aucun produit', texte: 'Créez d\u2019abord un produit dans le stock.', action: { libelle: 'Aller au stock', fn: () => ctx.naviguer('#/stock') } }));
  }
  const produits = new Map(liste.map((p) => [p.id, p]));
  const demande = ctx.params.id ? decodeURIComponent(ctx.params.id) : null;
  const initial = demande && produits.has(demande) ? demande : liste[0].id;

  const fournisseursConnus = [...new Set((await toutLire('approvisionnements')).map((a) => a.fournisseur).filter(Boolean))];

  const selection = champ({
    libelle: 'Produit', element: 'select',
    options: liste.map((p) => h('option', { value: p.id, selected: p.id === initial }, `${p.nom} (${p.id})`)),
  });
  const quantite = champ({ libelle: 'Quantité reçue', attributs: { inputmode: 'numeric', autocomplete: 'off', placeholder: '24' } });
  const prixAchat = champ({ libelle: 'Prix d\u2019achat unitaire (FCFA)', attributs: { inputmode: 'numeric', autocomplete: 'off' }, valeur: produits.get(initial).prixAchat ?? 0 });
  const fournisseur = champ({ libelle: 'Fournisseur (facultatif)', attributs: { maxlength: '80', list: 'liste-fournisseurs', autocomplete: 'off' } });
  const date = champ({ libelle: 'Date de réception', type: 'date', valeur: aujourdhuiISO(), attributs: { max: aujourdhuiISO() } });

  const resume = h('p', { class: 'note' });
  const historique = h('ul', { class: 'detail-lignes' });

  async function selectionChangee() {
    const p = produits.get(selection.entree.value);
    prixAchat.entree.value = String(p.prixAchat ?? 0);
    resume.textContent = `Stock actuel : ${p.stock}. Seuil d\u2019alerte : ${p.seuil}.`;
    const entrees = (await approvisionnementsDuProduit(p.id)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    historique.replaceChildren(...(entrees.length
      ? entrees.map((e) => h('li', {}, h('span', {}, `${formaterDateNumerique(e.date)}, ${e.fournisseur || 'fournisseur non précisé'}`), h('span', {}, `+${e.quantite} à ${formaterFCFA(e.prixAchat)}`)))
      : [h('li', {}, h('span', { class: 'note' }, 'Aucune entrée enregistrée pour ce produit.'))]));
  }
  selection.entree.addEventListener('change', selectionChangee);

  const formulaire = h(
    'form',
    { class: 'formulaire', novalidate: true },
    h('datalist', { id: 'liste-fournisseurs' }, fournisseursConnus.map((f) => h('option', { value: f }))),
    selection.noeud, resume, quantite.noeud, prixAchat.noeud, fournisseur.noeud, date.noeud,
    h('button', { class: 'btn btn-primaire btn-grand', type: 'submit' }, 'Enregistrer l\u2019entrée'),
  );

  formulaire.addEventListener('submit', async (e) => {
    e.preventDefault();
    const champs = { produitId: selection, quantite, prixAchat, fournisseur, date };
    Object.values(champs).forEach((c) => c.erreur(null));
    try {
      const { produit } = await approvisionner({
        produitId: selection.entree.value,
        quantite: lireEntier(quantite.entree.value),
        prixAchat: lireEntier(prixAchat.entree.value),
        fournisseur: fournisseur.entree.value,
        date: date.entree.value ? `${date.entree.value}T12:00:00` : '',
      });
      toast(`Stock de ${produit.nom} : ${produit.stock}`, { type: 'succes' });
      ctx.naviguer('#/stock');
    } catch (err) {
      if (err instanceof ErreurMetier) {
        for (const [cle, message] of Object.entries(err.champs)) champs[cle]?.erreur(message);
        formulaire.querySelector('[aria-invalid="true"]')?.focus();
      } else {
        console.error(err);
        toast('Enregistrement impossible. Réessayez.', { type: 'erreur' });
      }
    }
  });

  const racine = h(
    'div',
    { class: 'vue vue-approvisionnement' },
    enteteEcran({ titre: 'Approvisionnement', sousTitre: 'Enregistrer une entrée de stock', retour: '#/stock' }),
    formulaire,
    h('section', { class: 'carte-detail' }, h('h2', { class: 'section-titre' }, 'Dernières entrées de ce produit'), historique),
  );
  selectionChangee();
  return racine;
}

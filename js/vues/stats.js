// Statistiques : chiffre d'affaires, graphique sur 7 jours, marge brute, produits les plus vendus.
import { h, etatVide, formaterJourCourt, pluriel, animerNombre } from '../ui.js';
import { toutLire } from '../db.js';
import { enteteEcran, imageProduit } from '../composants.js';
import {
  agregerVentes, debutJour, debutMois, debutSemaine, formaterFCFA, formaterNombre, lignesDeLaPeriode,
  margeBrute, produitsLesPlusVendus, serieJournaliere,
} from '../calc.js';

const NS = 'http://www.w3.org/2000/svg';
const PERIODES = [
  { cle: 'jour', libelle: 'Aujourd\u2019hui', debut: debutJour },
  { cle: 'semaine', libelle: 'Cette semaine', debut: debutSemaine },
  { cle: 'mois', libelle: 'Ce mois', debut: debutMois },
];
let periode = 'semaine';

function svg(nom, attrs = {}, texte = null) {
  const el = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (texte !== null) el.textContent = texte;
  return el;
}

function graphique(serie) {
  const L = 340, H = 170, bas = 28, haut = 24, marge = 8;
  const max = Math.max(1, ...serie.map((s) => s.ht));
  const pas = (L - marge * 2) / serie.length;
  const largeur = pas * 0.58;
  const dessin = svg('svg', { viewBox: `0 0 ${L} ${H}`, class: 'graphique', role: 'img',
    'aria-label': `Chiffre d\u2019affaires HT des 7 derniers jours : ${serie.map((s) => `${formaterJourCourt(s.debut)} ${formaterNombre(s.ht)}`).join(', ')}` });
  dessin.append(svg('line', { x1: marge, x2: L - marge, y1: H - bas, y2: H - bas, class: 'graphique-axe' }));
  serie.forEach((s, i) => {
    const hauteur = Math.max(s.ht > 0 ? 3 : 0, (s.ht / max) * (H - bas - haut));
    const x = marge + i * pas + (pas - largeur) / 2;
    const aujourdhui = i === serie.length - 1;
    const barre = svg('rect', { x, y: H - bas - hauteur, width: largeur, height: hauteur, rx: 6, class: `graphique-barre ${aujourdhui ? 'graphique-aujourdhui' : ''}`.trim() });
    barre.append(svg('title', {}, `${formaterJourCourt(s.debut)} : ${formaterFCFA(s.ht)}`));
    dessin.append(barre);
    dessin.append(svg('text', { x: x + largeur / 2, y: H - 9, 'text-anchor': 'middle', class: `graphique-jour ${aujourdhui ? 'graphique-jour-fort' : ''}`.trim() }, formaterJourCourt(s.debut)));
    if (aujourdhui && s.ht > 0) {
      dessin.append(svg('text', { x: Math.min(x + largeur / 2, L - 30), y: H - bas - hauteur - 6, 'text-anchor': 'middle', class: 'graphique-valeur' }, formaterNombre(s.ht)));
    }
  });
  return dessin;
}

export async function vueStats(ctx) {
  const [ventes, lignes, liste] = await Promise.all([toutLire('ventes'), toutLire('lignes_vente'), toutLire('produits')]);
  const produits = new Map(liste.map((p) => [p.id, p]));
  const entete = enteteEcran({ titre: 'Statistiques' });

  if (!ventes.length) {
    return h('div', { class: 'vue vue-stats' }, entete, etatVide({
      icone: 'chart-column', titre: 'Pas encore de statistiques',
      texte: 'Dès la première vente, vous verrez ici le chiffre d\u2019affaires, la marge et les produits les plus vendus.',
      action: { libelle: 'Faire une vente', fn: () => ctx.naviguer('#/caisse') },
    }));
  }

  const maintenant = new Date();
  const jour = agregerVentes(ventes, debutJour(maintenant));
  const semaine = agregerVentes(ventes, debutSemaine(maintenant));
  const serie = serieJournaliere(ventes, 7, maintenant);

  const zonePeriode = h('div', { class: 'stats-periode' });
  function dessinerPeriode() {
    const def = PERIODES.find((p) => p.cle === periode);
    const debut = def.debut(maintenant);
    const agr = agregerVentes(ventes, debut);
    const lignesP = lignesDeLaPeriode(ventes, lignes, debut);
    const marge = margeBrute(lignesP);
    const top = produitsLesPlusVendus(lignesP, 5);
    zonePeriode.replaceChildren(
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Période' }, PERIODES.map((p) =>
        h('button', { class: `chip ${p.cle === periode ? 'chip-actif' : ''}`.trim(), type: 'button', 'aria-pressed': String(p.cle === periode),
          onclick: () => {
            periode = p.cle;
            dessinerPeriode();
            zonePeriode.querySelectorAll('[data-compte]').forEach((el) => animerNombre(el, Number(el.dataset.compte), formaterFCFA, 450));
          } }, p.libelle))),
      h('div', { class: 'cartes-stats' },
        h('div', { class: 'carte-stat' }, h('p', { class: 'carte-stat-libelle' }, 'Marge brute'), h('p', { class: 'carte-stat-valeur', 'data-compte': marge }, formaterFCFA(marge)),
          h('p', { class: 'carte-stat-sous' }, agr.ht > 0 ? `${Math.round((marge / agr.ht) * 100)} % du chiffre d\u2019affaires` : 'Aucune vente sur la période')),
        h('div', { class: 'carte-stat' }, h('p', { class: 'carte-stat-libelle' }, 'Ventes'), h('p', { class: 'carte-stat-valeur', 'data-compte-brut': agr.nb }, String(agr.nb)),
          h('p', { class: 'carte-stat-sous' }, `${formaterFCFA(agr.ht)} HT`))),
      h('section', { class: 'carte-detail' },
        h('h2', { class: 'section-titre' }, 'Produits les plus vendus'),
        top.length
          ? h('ol', { class: 'classement' }, top.map((t, i) => h('li', { class: 'classement-ligne' },
              h('span', { class: `rang ${i < 3 ? `rang-medaille rang-${i + 1}` : ''}`.trim() }, String(i + 1)),
              h('div', { class: 'ligne-photo ligne-photo-petite' }, imageProduit(produits.get(t.produitId) || { id: t.produitId })),
              h('div', { class: 'classement-info' }, h('p', { class: 'ligne-nom' }, t.nom), h('p', { class: 'ligne-pu' }, `${formaterFCFA(t.ca)} HT`),
                h('div', { class: 'barre-rel', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.max(6, Math.round((t.quantite / top[0].quantite) * 100))}%` }))),
              h('p', { class: 'classement-quantite' }, pluriel(t.quantite, 'vendu')))))
          : h('p', { class: 'note' }, 'Aucune vente sur cette période.')),
    );
  }

  const racine = h(
    'div',
    { class: 'vue vue-stats' },
    entete,
    h('section', { class: 'hero-stat', 'aria-label': 'Chiffre d\u2019affaires du jour' },
      h('p', { class: 'hero-libelle' }, 'Chiffre d\u2019affaires du jour'),
      h('p', { class: 'hero-valeur', 'data-compte': jour.ht }, formaterFCFA(jour.ht)),
      h('p', { class: 'hero-sous' }, `${pluriel(jour.nb, 'vente')}, ${formaterFCFA(jour.ttc)} TTC encaissés`)),
    h('section', { class: 'carte-detail' },
      h('div', { class: 'graphique-entete' }, h('h2', { class: 'section-titre' }, '7 derniers jours'), h('p', { class: 'graphique-total' }, `Semaine : ${formaterFCFA(semaine.ht)} HT`)),
      graphique(serie)),
    zonePeriode,
  );
  dessinerPeriode();
  // Les chiffres clés « comptent » jusqu'à leur valeur à l'ouverture de l'écran.
  requestAnimationFrame(() => {
    racine.querySelectorAll('[data-compte]').forEach((el) => animerNombre(el, Number(el.dataset.compte), formaterFCFA));
  });
  return racine;
}

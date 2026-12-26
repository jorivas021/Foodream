// Utilitaires d'interface. Aucune donnée n'est jamais insérée avec innerHTML :
// tout passe par createElement / textContent / setAttribute (protection contre les injections XSS).
import { ICONES } from './icons-data.js';

const NS_SVG = 'http://www.w3.org/2000/svg';
const PROPRIETES = new Set(['value', 'checked', 'selected']);

/** Crée un élément : h('button', { class: 'btn', onclick: fn }, 'Texte', autreNoeud). */
export function h(balise, attributs = {}, ...enfants) {
  const el = document.createElement(balise);
  for (const [cle, valeur] of Object.entries(attributs || {})) {
    if (valeur === null || valeur === undefined || valeur === false) continue;
    if (cle === 'class') el.className = valeur;
    else if (cle === 'dataset') Object.assign(el.dataset, valeur);
    else if (cle.startsWith('on') && typeof valeur === 'function') el.addEventListener(cle.slice(2).toLowerCase(), valeur);
    else if (PROPRIETES.has(cle)) el[cle] = valeur;
    else if (valeur === true) el.setAttribute(cle, '');
    else el.setAttribute(cle, String(valeur));
  }
  ajouter(el, enfants);
  return el;
}

function ajouter(parent, enfants) {
  for (const enfant of enfants.flat(Infinity)) {
    if (enfant === null || enfant === undefined || enfant === false) continue;
    parent.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
  }
}

/** Icône Lucide en SVG inline (hérite de la couleur du texte). */
export function icone(nom, { taille = 24, classe = '' } = {}) {
  const svg = document.createElementNS(NS_SVG, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', width: taille, height: taille, fill: 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
  })) svg.setAttribute(k, v);
  svg.setAttribute('class', `icone ${classe}`.trim());
  for (const [balise, attrs] of ICONES[nom] || []) {
    const el = document.createElementNS(NS_SVG, balise);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}

/* ---------------- Texte et dates ---------------- */

export function normaliser(texte) {
  return String(texte ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function majuscule(texte) {
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

const fmtDateLongue = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtDateComplete = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtHeure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fmtJourCourt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });
const fmtNumerique = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const formaterDateLongue = (d) => fmtDateLongue.format(new Date(d));
export const formaterDateComplete = (d) => fmtDateComplete.format(new Date(d));
export const formaterHeure = (d) => fmtHeure.format(new Date(d));
export const formaterJourCourt = (d) => fmtJourCourt.format(new Date(d)).replace('.', '');
export const formaterDateNumerique = (d) => fmtNumerique.format(new Date(d));

export function aujourdhuiISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function libelleJour(date, maintenant = new Date()) {
  const jour = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ecart = Math.round((jour(maintenant) - jour(new Date(date))) / 86400000);
  if (ecart === 0) return "Aujourd'hui";
  if (ecart === 1) return 'Hier';
  return majuscule(formaterDateLongue(date));
}

export function pluriel(n, singulier, plurielTexte = `${singulier}s`) {
  return `${n} ${Math.abs(n) > 1 ? plurielTexte : singulier}`;
}

/* ---------------- Retours à l'utilisateur ---------------- */

export function annoncer(message) {
  const zone = document.getElementById('annonces');
  if (!zone) return;
  zone.textContent = '';
  // Le léger délai force les lecteurs d'écran à relire un message identique.
  setTimeout(() => { zone.textContent = message; }, 60);
}

/** Message bref en bas d'écran. duree = 0 : reste affiché jusqu'à action ou fermeture. */
export function toast(message, { action = null, duree = 4000, type = 'info' } = {}) {
  const zone = document.getElementById('toasts');
  if (!zone) return () => {};
  let minuteur;
  const retirer = () => {
    clearTimeout(minuteur);
    el.remove();
  };
  const el = h(
    'div',
    { class: `toast toast-${type}` },
    h('span', { class: 'toast-texte' }, message),
    action && h('button', { class: 'toast-action', type: 'button', onclick: () => { retirer(); action.fn(); } }, action.libelle),
    !action && duree === 0 && h('button', { class: 'toast-action', type: 'button', 'aria-label': 'Fermer', onclick: retirer }, icone('x', { taille: 18 })),
  );
  zone.append(el);
  if (duree > 0) minuteur = setTimeout(retirer, duree);
  return retirer;
}

let compteurFeuilles = 0;

/** Feuille modale (monte du bas sur mobile). Retourne { dialog, fermer }. */
export function ouvrirFeuille({ titre, contenu, classe = '', surFermeture = null }) {
  const idTitre = `feuille-titre-${++compteurFeuilles}`;
  const dialog = h(
    'dialog',
    { class: `feuille ${classe}`.trim(), 'aria-labelledby': idTitre },
    h(
      'div',
      { class: 'feuille-interieur' },
      h('div', { class: 'feuille-poignee', 'aria-hidden': 'true' }),
      h(
        'div',
        { class: 'feuille-entete' },
        h('h2', { id: idTitre, class: 'feuille-titre' }, titre),
        h('button', { class: 'btn-icone', type: 'button', 'aria-label': 'Fermer', onclick: () => dialog.close() }, icone('x', { taille: 22 })),
      ),
      h('div', { class: 'feuille-corps' }, contenu),
    ),
  );
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (surFermeture) surFermeture();
  });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.showModal();
  return { dialog, fermer: () => dialog.close() };
}

/** Boîte de confirmation : résout true si l'utilisateur confirme. */
export function confirmer({ titre, message, ok = 'Confirmer', annuler = 'Annuler', danger = false }) {
  return new Promise((resolve) => {
    let reponse = false;
    const feuille = ouvrirFeuille({
      titre,
      classe: 'feuille-confirmation',
      surFermeture: () => resolve(reponse),
      contenu: h(
        'div',
        {},
        h('p', { class: 'feuille-texte' }, message),
        h(
          'div',
          { class: 'feuille-actions' },
          h('button', { class: 'btn btn-secondaire', type: 'button', onclick: () => feuille.fermer() }, annuler),
          h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primaire'}`, type: 'button', onclick: () => { reponse = true; feuille.fermer(); } }, ok),
        ),
      ),
    });
  });
}

/* ---------------- Décor ---------------- */

/** Code-barres décoratif dérivé du texte (aspect ticket de caisse, non scannable). */
export function codeBarres(texte, { largeur = 220, hauteur = 46 } = {}) {
  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${largeur} ${hauteur}`);
  svg.setAttribute('class', 'code-barres');
  svg.setAttribute('aria-hidden', 'true');
  // Suite de bits pseudo-aléatoire dérivée du texte : barres fines et épaisses variées.
  let graine = 0;
  for (const c of `${texte}`) graine = (graine * 31 + c.charCodeAt(0)) >>> 0;
  let bits = '1011';
  for (let i = 0; i < 52; i++) {
    graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0;
    bits += (graine >>> 16) & 1 ? '1' : '0';
    if ((graine >>> 20) % 3 === 0) bits += bits[bits.length - 1];
  }
  bits += '1101';
  const pas = largeur / bits.length;
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] !== '1') continue;
    const barre = document.createElementNS(NS_SVG, 'rect');
    barre.setAttribute('x', (i * pas).toFixed(2));
    barre.setAttribute('y', '0');
    barre.setAttribute('width', (pas * 0.9).toFixed(2));
    barre.setAttribute('height', String(hauteur));
    barre.setAttribute('fill', 'currentColor');
    svg.append(barre);
  }
  return svg;
}

/** Illustration d'un état vide : icône dans une pastille, titre, texte, action facultative. */
export function etatVide({ icone: nomIcone, titre, texte, action = null }) {
  return h(
    'div',
    { class: 'etat-vide' },
    h('div', { class: 'etat-vide-pastille' }, icone(nomIcone, { taille: 40 })),
    h('h2', { class: 'etat-vide-titre' }, titre),
    texte && h('p', { class: 'etat-vide-texte' }, texte),
    action && h('button', { class: 'btn btn-primaire', type: 'button', onclick: action.fn }, action.libelle),
  );
}

/* ---------------- Chargement et animations ---------------- */

const reduireMouvement = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Fine barre de progression en haut de l'écran (navigation, enregistrement d'une vente). */
export const progression = (() => {
  let valeur = 0;
  let actifs = 0;
  let minuteur = null;
  const barre = () => document.getElementById('progres');
  const afficher = (v) => {
    valeur = v;
    const b = barre();
    if (b) b.firstElementChild.style.transform = `scaleX(${v})`;
  };
  return {
    demarrer() {
      actifs += 1;
      if (actifs > 1) return;
      clearInterval(minuteur);
      barre()?.classList.add('visible');
      afficher(0.1);
      minuteur = setInterval(() => afficher(valeur + (0.9 - valeur) * 0.14), 160);
    },
    terminer() {
      actifs = Math.max(0, actifs - 1);
      if (actifs > 0) return;
      clearInterval(minuteur);
      afficher(1);
      setTimeout(() => {
        barre()?.classList.remove('visible');
        setTimeout(() => afficher(0), 260);
      }, 220);
    },
  };
})();

/** Écran « squelette » affiché quand un écran met un peu de temps à charger. */
export function squelette({ cartes = 6 } = {}) {
  return h(
    'div',
    { class: 'vue squelette', 'aria-busy': 'true', 'aria-label': 'Chargement en cours' },
    h('div', { class: 'sq sq-titre' }),
    h('div', { class: 'sq sq-recherche' }),
    h('div', { class: 'grille-produits' }, Array.from({ length: cartes }, () =>
      h('div', { class: 'sq-carte' }, h('div', { class: 'sq sq-photo' }), h('div', { class: 'sq sq-texte' }), h('div', { class: 'sq sq-prix' })))),
  );
}

/** Fait défiler un nombre de 0 jusqu'à sa valeur (désactivé si l'utilisateur réduit les animations). */
export function animerNombre(element, valeur, formater = String, duree = 700) {
  if (reduireMouvement() || !Number.isFinite(valeur) || valeur === 0) {
    element.textContent = formater(valeur);
    return;
  }
  const debut = performance.now();
  const pas = (maintenant) => {
    const t = Math.min(1, (maintenant - debut) / duree);
    const adouci = 1 - (1 - t) ** 3;
    element.textContent = formater(Math.round(valeur * adouci));
    if (t < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}

/** Petite explosion de confettis autour d'un élément (fin de vente). */
export function confettis(conteneur, nombre = 18) {
  if (reduireMouvement()) return;
  const couleurs = ['c-rouge', 'c-jaune', 'c-vert', 'c-blanc'];
  for (let i = 0; i < nombre; i++) {
    const angle = (Math.PI * 2 * i) / nombre + Math.random() * 0.4;
    const distance = 90 + Math.random() * 70;
    const piece = h('span', { class: `confetti ${couleurs[i % couleurs.length]}`, 'aria-hidden': 'true' });
    piece.style.setProperty('--dx', `${Math.round(Math.cos(angle) * distance)}px`);
    piece.style.setProperty('--dy', `${Math.round(Math.sin(angle) * distance)}px`);
    piece.style.setProperty('--rot', `${Math.round(Math.random() * 540 - 270)}deg`);
    conteneur.append(piece);
    setTimeout(() => piece.remove(), 1400);
  }
}

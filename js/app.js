// Point d'entrée : base de données, coque de l'application (en-tête, onglets), routeur à base de #/chemins.
import { h, icone, etatVide, annoncer, progression, squelette } from './ui.js';
import { getDB, getParametres, initialiser, lire } from './db.js';
import { chargerDonneesDemo } from './demo.js';
import { appliquerTheme } from './theme.js';
import { enregistrerServiceWorker, initialiserInstallation } from './pwa.js';
import { vueCaisse } from './vues/caisse.js';
import { vuePanier } from './vues/panier.js';
import { vueEncaissement } from './vues/encaissement.js';
import { vueConfirmation } from './vues/confirmation.js';
import { vueTicket } from './vues/ticket.js';
import { vueStock } from './vues/stock.js';
import { vueApprovisionnement } from './vues/approvisionnement.js';
import { vueVentes, vueVente } from './vues/ventes.js';
import { vueStats } from './vues/stats.js';
import { vueReglages } from './vues/reglages.js';

const ONGLETS = [
  { cle: 'caisse', libelle: 'Caisse', icone: 'store', href: '#/caisse' },
  { cle: 'stock', libelle: 'Stock', icone: 'package', href: '#/stock' },
  { cle: 'ventes', libelle: 'Ventes', icone: 'receipt-text', href: '#/ventes' },
  { cle: 'stats', libelle: 'Stats', icone: 'chart-column', href: '#/stats' },
  { cle: 'reglages', libelle: 'Réglages', icone: 'sliders-horizontal', href: '#/reglages' },
];

const ROUTES = [
  ['/caisse', 'caisse', 'Caisse', vueCaisse],
  ['/panier', 'caisse', 'Panier', vuePanier],
  ['/encaissement', 'caisse', 'Encaissement', vueEncaissement],
  ['/confirmation/:id', 'caisse', 'Vente enregistrée', vueConfirmation],
  ['/ticket/:id', 'ventes', 'Ticket', vueTicket],
  ['/stock', 'stock', 'Stock', vueStock],
  ['/approvisionner/:id?', 'stock', 'Approvisionnement', vueApprovisionnement],
  ['/ventes', 'ventes', 'Ventes', vueVentes],
  ['/vente/:id', 'ventes', 'Vente', vueVente],
  ['/stats', 'stats', 'Statistiques', vueStats],
  ['/reglages', 'reglages', 'Réglages', vueReglages],
].map(([motif, onglet, titre, vue]) => {
  const noms = [];
  const source = motif.replace(/\/:([a-z]+)(\?)?/g, (_, nom, optionnel) => {
    noms.push(nom);
    return optionnel ? '(?:/([^/]+))?' : '/([^/]+)';
  });
  return { re: new RegExp(`^${source}$`), noms, onglet, titre, vue };
});

const contenu = document.getElementById('contenu');
let nettoyages = [];
let jeton = 0;

export function naviguer(hash) {
  if (location.hash === hash) afficher({ conserverDefilement: true });
  else location.hash = hash;
}

function trouverRoute(chemin) {
  for (const route of ROUTES) {
    const m = route.re.exec(chemin);
    if (m) return { route, params: Object.fromEntries(route.noms.map((n, i) => [n, m[i + 1]])) };
  }
  return null;
}

async function afficher({ conserverDefilement = false } = {}) {
  const moi = ++jeton;
  nettoyages.forEach((f) => { try { f(); } catch { /* ignoré */ } });
  const locaux = [];
  nettoyages = locaux;

  const trouve = trouverRoute(location.hash.slice(1) || '/caisse');
  if (!trouve) {
    location.replace('#/caisse');
    return;
  }
  const { route, params } = trouve;
  const defilement = window.scrollY;

  // Un rafraîchissement sur place ne doit pas faire clignoter l'écran.
  const avecRetour = !conserverDefilement;
  let minuteurSquelette = null;
  if (avecRetour) {
    progression.demarrer();
    // Le squelette n'apparaît que si l'écran met plus de 250 ms à se charger.
    minuteurSquelette = setTimeout(() => {
      if (moi === jeton) contenu.replaceChildren(squelette());
    }, 250);
  }

  try {
    const ctx = {
      params,
      parametres: await getParametres(),
      naviguer,
      rafraichir: () => afficher({ conserverDefilement: true }),
      auDemontage: (f) => locaux.push(f),
    };
    const noeud = await route.vue(ctx);
    if (moi !== jeton) { locaux.forEach((f) => f()); return; }
    contenu.replaceChildren(noeud);
    if (avecRetour) noeud.classList?.add('vue-apparait');
    window.scrollTo(0, conserverDefilement ? defilement : 0);
    document.title = `${route.titre} - ${ctx.parametres.boutique}`;
    majOnglets(route.onglet);
    if (!conserverDefilement) {
      noeud.querySelector?.('h1')?.focus({ preventScroll: true });
      annoncer(route.titre);
    }
  } catch (erreur) {
    console.error(erreur);
    if (moi !== jeton) return;
    contenu.replaceChildren(etatVide({
      icone: 'circle-alert', titre: 'Cet écran n\u2019a pas pu s\u2019afficher',
      texte: 'Vos données sont intactes. Rechargez l\u2019écran pour réessayer.',
      action: { libelle: 'Réessayer', fn: () => afficher() },
    }));
  } finally {
    clearTimeout(minuteurSquelette);
    if (avecRetour) progression.terminer();
  }
}

/* ---------------- Coque : en-tête, réseau, onglets ---------------- */

function majOnglets(actif) {
  document.querySelectorAll('#onglets a').forEach((a) => {
    if (a.dataset.cle === actif) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function construireOnglets() {
  document.getElementById('onglets').replaceChildren(...ONGLETS.map((o) =>
    h('a', { class: 'onglet', href: o.href, 'data-cle': o.cle }, h('span', { class: 'onglet-pastille' }, icone(o.icone, { taille: 22 })), h('span', { class: 'onglet-libelle' }, o.libelle)),
  ));
}

async function majEntete() {
  const { boutique } = await getParametres();
  document.getElementById('nom-boutique').textContent = boutique;
}

function majReseau() {
  const enLigne = navigator.onLine;
  const pastille = document.getElementById('pastille-reseau');
  pastille.className = `pastille ${enLigne ? 'pastille-ok' : 'pastille-hors'}`;
  pastille.replaceChildren(icone(enLigne ? 'wifi' : 'wifi-off', { taille: 16 }), enLigne ? 'En ligne' : 'Hors ligne');
  document.getElementById('bandeau-hors-ligne').hidden = enLigne;
}

function erreurFatale(titre, texte) {
  contenu.replaceChildren(etatVide({ icone: 'circle-alert', titre, texte }));
}

/* ---------------- Écran de démarrage (barre de chargement) ---------------- */

const splash = (() => {
  const el = document.getElementById('splash');
  const remplissage = document.getElementById('splash-remplissage');
  const etapeTexte = document.getElementById('splash-etape');
  const barre = el?.querySelector('[role="progressbar"]');
  const debut = performance.now();
  const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const visible = el && !document.documentElement.classList.contains('sans-splash');
  return {
    etape(pourcentage, texte) {
      if (!visible) return;
      remplissage.style.transform = `scaleX(${pourcentage / 100})`;
      barre.setAttribute('aria-valuenow', String(pourcentage));
      etapeTexte.textContent = texte;
    },
    async fermer() {
      try { sessionStorage.setItem('caisseboutique.splash', '1'); } catch { /* stockage indisponible */ }
      if (!el) return;
      if (visible && !reduit) {
        // Laisse la barre finir son animation pour que le démarrage reste fluide visuellement.
        const attente = Math.max(0, 750 - (performance.now() - debut));
        await new Promise((r) => setTimeout(r, attente));
      }
      el.classList.add('sortie');
      setTimeout(() => el.remove(), 450);
    },
  };
})();

/* ---------------- Démarrage ---------------- */

async function demarrer() {
  splash.etape(12, 'Démarrage de l\u2019application');
  initialiserInstallation();
  enregistrerServiceWorker();
  construireOnglets();
  majReseau();
  window.addEventListener('online', majReseau);
  window.addEventListener('offline', majReseau);
  document.querySelector('.lien-evitement')?.addEventListener('click', (e) => { e.preventDefault(); contenu.focus(); });

  try {
    splash.etape(30, 'Ouverture de la base de données');
    await getDB();
    if (!(await lire('parametres', 'initialise'))) {
      splash.etape(55, 'Chargement du catalogue');
      try {
        await initialiser(await chargerDonneesDemo());
      } catch (e) {
        console.warn('Données de démonstration indisponibles :', e);
      }
    }
  } catch (e) {
    console.error(e);
    erreurFatale('Stockage indisponible', 'Le navigateur refuse d\u2019enregistrer des données (navigation privée ?). Ouvrez l\u2019application dans une fenêtre normale.');
    splash.fermer();
    return;
  }

  splash.etape(78, 'Préparation de l\u2019interface');
  appliquerTheme((await getParametres()).theme);
  await majEntete();
  document.addEventListener('parametres-modifies', majEntete);
  window.addEventListener('hashchange', () => afficher());
  await afficher();
  splash.etape(100, 'C\u2019est prêt');
  await splash.fermer();
}

demarrer();

// Réglages : boutique, apparence, alertes, sauvegarde, stockage protégé, installation, mises à jour.
import { h, icone, toast, confirmer, ouvrirFeuille, pluriel, formaterDateNumerique, formaterHeure } from '../ui.js';
import { getParametres, setParametre, exporterTout, importerTout, reinitialiser, toutLire, ErreurMetier } from '../db.js';
import { champ, enteteEcran } from '../composants.js';
import { validerSauvegarde, joursDepuis } from '../calc.js';
import { telecharger, lireTexte, horodatage } from '../fichiers.js';
import { exporterVentesCSV } from './ventes.js';
import { appliquerTheme } from '../theme.js';
import { chargerDonneesDemo } from '../demo.js';
import * as panier from '../store.js';
import {
  demanderNotifications, estIOS, estInstallee, estimationStockage, installationDisponible, installer,
  notificationsPossibles, protegerStockage, stockageProtege, surChangementInstallation, verifierMiseAJour,
} from '../pwa.js';
import { APP_VERSION, DB_VERSION } from '../config.js';

const octets = (n) => (n >= 1048576 ? `${(n / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

function carte(titre, nomIcone, ...contenu) {
  return h('section', { class: 'carte-reglage' }, h('h2', { class: 'carte-reglage-titre' }, icone(nomIcone, { taille: 22 }), titre), ...contenu);
}

export async function vueReglages(ctx) {
  const p = await getParametres();
  const [produits, ventes] = await Promise.all([toutLire('produits'), toutLire('ventes')]);

  /* ---- Boutique ---- */
  const nom = champ({ libelle: 'Nom de la boutique', valeur: p.boutique, attributs: { maxlength: '60', autocomplete: 'off' } });
  const vendeur = champ({ libelle: 'Nom du vendeur', valeur: p.vendeur, attributs: { maxlength: '40', autocomplete: 'off' } });
  const tva = champ({
    libelle: 'Taux de TVA (%)', valeur: (p.tva / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 }),
    attributs: { inputmode: 'decimal', autocomplete: 'off' }, aide: 'Le nouveau taux s\u2019applique aux prochaines ventes.',
  });
  const formBoutique = h('form', { class: 'formulaire', novalidate: true },
    nom.noeud, vendeur.noeud, tva.noeud,
    h('button', { class: 'btn btn-primaire', type: 'submit' }, 'Enregistrer'));
  formBoutique.addEventListener('submit', async (e) => {
    e.preventDefault();
    [nom, vendeur, tva].forEach((c) => c.erreur(null));
    const taux = parseFloat(tva.entree.value.replace(/\s/g, '').replace(',', '.'));
    let ok = true;
    if (!nom.entree.value.trim()) { nom.erreur('Le nom de la boutique est obligatoire.'); ok = false; }
    if (!vendeur.entree.value.trim()) { vendeur.erreur('Le nom du vendeur est obligatoire.'); ok = false; }
    if (!Number.isFinite(taux) || taux < 0 || taux > 100) { tva.erreur('Entrez un taux entre 0 et 100, par exemple 19,25.'); ok = false; }
    if (!ok) { formBoutique.querySelector('[aria-invalid="true"]')?.focus(); return; }
    await setParametre('boutique', nom.entree.value.trim());
    await setParametre('vendeur', vendeur.entree.value.trim());
    await setParametre('tva', Math.round(taux * 100));
    document.dispatchEvent(new CustomEvent('parametres-modifies'));
    toast('Réglages enregistrés.', { type: 'succes' });
  });

  /* ---- Apparence ---- */
  const themes = [['auto', 'Automatique'], ['clair', 'Clair'], ['sombre', 'Sombre']];
  const segment = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': 'Apparence' });
  function dessinerThemes(actuel) {
    segment.replaceChildren(...themes.map(([cle, libelle]) =>
      h('button', {
        class: `segment-bouton ${cle === actuel ? 'segment-actif' : ''}`.trim(), type: 'button', role: 'radio', 'aria-checked': String(cle === actuel),
        onclick: async () => { appliquerTheme(cle); await setParametre('theme', cle); dessinerThemes(cle); },
      }, libelle)));
  }
  dessinerThemes(p.theme);

  /* ---- Alertes ---- */
  const interrupteur = h('input', { type: 'checkbox', role: 'switch', class: 'interrupteur', id: 'notif', checked: p.notifications && typeof Notification !== 'undefined' && Notification.permission === 'granted' });
  interrupteur.addEventListener('change', async () => {
    if (!interrupteur.checked) { await setParametre('notifications', false); return; }
    if (!notificationsPossibles()) { interrupteur.checked = false; toast('Les notifications ne sont pas disponibles sur cet appareil.', { type: 'erreur' }); return; }
    if (Notification.permission === 'granted') { await setParametre('notifications', true); return; }
    if (Notification.permission === 'denied') { interrupteur.checked = false; toast('Notifications bloquées : autorisez-les dans les réglages du navigateur.', { type: 'erreur' }); return; }
    interrupteur.checked = false;
    const feuille = ouvrirFeuille({
      titre: 'Recevoir les alertes de stock',
      contenu: h('div', {},
        h('p', { class: 'feuille-texte' }, 'L\u2019application vous prévient quand un produit passe sous son seuil de stock. Le navigateur va vous demander l\u2019autorisation.'),
        h('div', { class: 'feuille-actions' },
          h('button', { class: 'btn btn-secondaire', type: 'button', onclick: () => feuille.fermer() }, 'Pas maintenant'),
          h('button', { class: 'btn btn-primaire', type: 'button', onclick: async () => {
            feuille.fermer();
            const reponse = await demanderNotifications();
            if (reponse === 'granted') { interrupteur.checked = true; await setParametre('notifications', true); toast('Alertes de stock activées.', { type: 'succes' }); }
            else toast('Autorisation refusée : les alertes restent désactivées.');
          } }, 'Autoriser'))),
    });
  });

  /* ---- Sauvegarde ---- */
  const jours = joursDepuis(p.derniereSauvegarde);
  const texteSauvegarde = p.derniereSauvegarde
    ? `Dernière sauvegarde : ${jours === 0 ? 'aujourd\u2019hui' : jours === 1 ? 'hier' : `il y a ${jours} jours`} (${formaterDateNumerique(p.derniereSauvegarde)} à ${formaterHeure(p.derniereSauvegarde)})`
    : 'Aucune sauvegarde pour le moment.';
  const fichierImport = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'import-fichier', 'aria-label': 'Choisir un fichier de sauvegarde' });
  fichierImport.addEventListener('change', async () => {
    const f = fichierImport.files?.[0];
    fichierImport.value = '';
    if (!f) return;
    try {
      const donnees = JSON.parse(await lireTexte(f));
      const verification = validerSauvegarde(donnees);
      if (!verification.ok) { toast(verification.erreur, { type: 'erreur' }); return; }
      const ok = await confirmer({
        titre: 'Remplacer toutes les données ?',
        message: `Le fichier contient ${pluriel(donnees.donnees.produits.length, 'produit')} et ${pluriel(donnees.donnees.ventes.length, 'vente')}. Les données actuelles seront effacées et remplacées.`,
        ok: 'Remplacer les données', danger: true,
      });
      if (!ok) return;
      await importerTout(donnees);
      panier.vider();
      document.dispatchEvent(new CustomEvent('parametres-modifies'));
      toast('Données restaurées.', { type: 'succes' });
      ctx.rafraichir();
    } catch (err) {
      toast(err instanceof SyntaxError ? 'Ce fichier n\u2019est pas un JSON valide.' : (err.message || 'Import impossible.'), { type: 'erreur' });
    }
  });

  /* ---- Stockage protégé ---- */
  const etatStockage = h('p', { class: 'note' }, 'Vérification en cours…');
  const boutonStockage = h('button', { class: 'btn btn-secondaire', type: 'button', hidden: true, onclick: async () => {
    const ok = await protegerStockage();
    toast(ok ? 'Stockage protégé : le navigateur ne supprimera pas vos données.' : 'Le navigateur n\u2019a pas accordé la protection. Faites régulièrement une sauvegarde.', { type: ok ? 'succes' : 'info' });
    majStockage();
  } }, 'Protéger le stockage');
  async function majStockage() {
    const [protege, estimation] = await Promise.all([stockageProtege(), estimationStockage()]);
    const volume = estimation ? ` Espace utilisé : ${octets(estimation.usage)}.` : '';
    if (protege === null) etatStockage.textContent = `La protection du stockage n\u2019est pas disponible sur ce navigateur.${volume}`;
    else etatStockage.textContent = protege ? `Stockage protégé : actif.${volume}` : `Stockage protégé : inactif. Le navigateur peut effacer les données s\u2019il manque de place.${volume}`;
    boutonStockage.hidden = protege !== false;
  }
  majStockage();

  /* ---- Application ---- */
  const zoneInstall = h('div', { class: 'reglage-ligne' });
  function dessinerInstall() {
    zoneInstall.replaceChildren(
      estInstallee()
        ? h('p', { class: 'note' }, icone('circle-check', { taille: 18 }), 'L\u2019application est installée sur cet appareil.')
        : installationDisponible()
          ? h('button', { class: 'btn btn-primaire', type: 'button', onclick: async () => { await installer(); dessinerInstall(); } }, icone('download', { taille: 20 }), 'Installer l\u2019application')
          : h('p', { class: 'note' }, icone('info', { taille: 18 }), estIOS()
              ? 'Sur iPhone : touchez Partager puis « Sur l\u2019écran d\u2019accueil ».'
              : 'Pour installer l\u2019application, utilisez le menu du navigateur : « Installer l\u2019application » ou « Ajouter à l\u2019écran d\u2019accueil ».'),
    );
  }
  dessinerInstall();
  ctx.auDemontage(surChangementInstallation(dessinerInstall));

  return h(
    'div',
    { class: 'vue vue-reglages' },
    enteteEcran({ titre: 'Réglages' }),
    carte('Boutique', 'store', formBoutique),
    carte('Apparence', 'sun', segment),
    carte('Alertes de stock', 'bell',
      h('label', { class: 'reglage-interrupteur', for: 'notif' }, h('span', {}, 'Me prévenir quand un produit passe sous son seuil'), interrupteur)),
    carte('Sauvegarde des données', 'database',
      h('p', { class: 'note' }, texteSauvegarde),
      h('div', { class: 'actions-colonne' },
        h('button', { class: 'btn btn-primaire', type: 'button', onclick: async () => {
          const contenu = await exporterTout();
          telecharger(`caisseboutique-sauvegarde-${horodatage()}.json`, JSON.stringify(contenu, null, 2));
          toast('Sauvegarde téléchargée.', { type: 'succes' });
          ctx.rafraichir();
        } }, icone('download', { taille: 20 }), 'Exporter toutes les données (JSON)'),
        h('label', { class: 'btn btn-secondaire', for: 'import-fichier' }, icone('upload', { taille: 20 }), 'Importer une sauvegarde'),
        fichierImport,
        h('button', { class: 'btn btn-secondaire', type: 'button', disabled: ventes.length === 0, onclick: async () => {
          const n = await exporterVentesCSV();
          toast(`Export CSV créé : ${pluriel(n, 'ligne')}.`, { type: 'succes' });
        } }, icone('download', { taille: 20 }), 'Exporter les ventes (CSV)'))),
    carte('Stockage', 'hard-drive', etatStockage, boutonStockage),
    carte('Application', 'refresh-cw',
      zoneInstall,
      h('p', { class: 'note' }, `Version ${APP_VERSION}, base de données v${DB_VERSION}, ${pluriel(produits.length, 'produit')} au catalogue.`),
      h('div', { class: 'actions-colonne' },
        h('button', { class: 'btn btn-secondaire', type: 'button', onclick: async () => {
          const etat = await verifierMiseAJour();
          toast(etat === 'a-jour' ? 'Vous utilisez la dernière version.' : etat === 'disponible' ? 'Une nouvelle version est prête : touchez Actualiser.' : 'Mises à jour indisponibles hors installation.');
        } }, 'Rechercher une mise à jour'),
        h('button', { class: 'btn btn-danger-contour', type: 'button', onclick: async () => {
          const ok = await confirmer({
            titre: 'Réinitialiser les données ?',
            message: 'Toutes les ventes, tous les produits et tous les réglages seront effacés, puis les produits de démonstration seront rechargés.',
            ok: 'Tout effacer', danger: true,
          });
          if (!ok) return;
          try {
            await reinitialiser(await chargerDonneesDemo());
            panier.vider();
            document.dispatchEvent(new CustomEvent('parametres-modifies'));
            toast('Données de démonstration rechargées.', { type: 'succes' });
            ctx.rafraichir();
          } catch (e) {
            toast(e instanceof ErreurMetier ? e.message : 'Réinitialisation impossible.', { type: 'erreur' });
          }
        } }, icone('rotate-ccw', { taille: 20 }), 'Réinitialiser les données de démonstration'))),
  );
}

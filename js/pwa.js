// Fonctions PWA : service worker, mises à jour, installation, stockage protégé, notifications.
import { toast } from './ui.js';

let registration = null;
let evenementInstallation = null;
const ecouteursInstallation = new Set();

/* ---------------- Service worker et mises à jour ---------------- */

export async function enregistrerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    registration = await navigator.serviceWorker.register('./sw.js');
  } catch (e) {
    console.warn('Service worker non enregistré :', e);
    return null;
  }

  const proposer = () =>
    toast('Nouvelle version disponible', {
      duree: 0,
      action: { libelle: 'Actualiser', fn: () => registration.waiting?.postMessage({ type: 'SKIP_WAITING' }) },
    });

  if (registration.waiting && navigator.serviceWorker.controller) proposer();
  registration.addEventListener('updatefound', () => {
    const nouveau = registration.installing;
    nouveau?.addEventListener('statechange', () => {
      if (nouveau.state === 'installed' && navigator.serviceWorker.controller) proposer();
    });
  });

  // Quand le nouveau service worker prend la main, on recharge une seule fois.
  // Pas de rechargement à la toute première installation (il n'y avait pas de version précédente).
  const avaitUnControleur = !!navigator.serviceWorker.controller;
  let recharge = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (recharge || !avaitUnControleur) return;
    recharge = true;
    location.reload();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
  return registration;
}

export async function verifierMiseAJour() {
  if (!registration) return 'indisponible';
  await registration.update();
  if (registration.waiting) return 'disponible';
  return 'a-jour';
}

/* ---------------- Installation sur l'écran d'accueil ---------------- */

export function initialiserInstallation() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    evenementInstallation = e;
    ecouteursInstallation.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    evenementInstallation = null;
    toast('Application installée sur votre écran d\u2019accueil.', { type: 'succes' });
    ecouteursInstallation.forEach((f) => f());
  });
}

export const installationDisponible = () => evenementInstallation !== null;
export const estInstallee = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const surChangementInstallation = (f) => {
  ecouteursInstallation.add(f);
  return () => ecouteursInstallation.delete(f);
};
export const estIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export async function installer() {
  if (!evenementInstallation) return 'indisponible';
  evenementInstallation.prompt();
  const { outcome } = await evenementInstallation.userChoice;
  evenementInstallation = null;
  return outcome;
}

/* ---------------- Stockage protégé ---------------- */

export async function stockageProtege() {
  try {
    return (await navigator.storage?.persisted?.()) ?? null;
  } catch {
    return null;
  }
}

export async function protegerStockage() {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function estimationStockage() {
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return { usage, quota };
  } catch {
    return null;
  }
}

/* ---------------- Notifications ---------------- */

export const notificationsPossibles = () => 'Notification' in window && 'serviceWorker' in navigator;

export async function demanderNotifications() {
  if (!notificationsPossibles()) return 'indisponible';
  return Notification.requestPermission();
}

export async function notifierStockBas(produits, actives) {
  if (!actives || !produits.length || !notificationsPossibles() || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const corps = produits.map((p) => `${p.nom} (${p.stock})`).join(', ');
    await reg.showNotification('Stock bas', {
      body: corps,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: 'stock-bas',
      data: { url: '#/stock' },
    });
  } catch (e) {
    console.warn('Notification impossible :', e);
  }
}

/* ---------------- Vibration et partage ---------------- */

export function vibrer(duree = 40) {
  try {
    navigator.vibrate?.(duree);
  } catch {
    /* non supporté */
  }
}

export async function partagerTexte(titre, texte) {
  if (navigator.share) {
    try {
      await navigator.share({ title: titre, text: texte });
      return 'partage';
    } catch (e) {
      if (e.name === 'AbortError') return 'annule';
    }
  }
  try {
    await navigator.clipboard.writeText(texte);
    return 'copie';
  } catch {
    return 'echec';
  }
}

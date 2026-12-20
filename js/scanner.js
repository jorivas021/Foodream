// Scan de code-barres avec l'API BarcodeDetector (Chrome / Android). Repli : saisie manuelle.
import { h, ouvrirFeuille } from './ui.js';

export const scanDisponible = () => 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

/** Ouvre la caméra et résout avec le premier code lu, ou null si l'utilisateur ferme. */
export async function scannerCode() {
  const flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  const detecteur = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'upc_a', 'qr_code'] });
  const video = h('video', { class: 'scanner-video', playsinline: true, muted: true, autoplay: true });
  video.srcObject = flux;

  return new Promise((resolve) => {
    let actif = true;
    let resultat = null;
    const arreter = () => {
      actif = false;
      flux.getTracks().forEach((t) => t.stop());
    };
    const feuille = ouvrirFeuille({
      titre: 'Scanner un code-barres',
      classe: 'feuille-scanner',
      surFermeture: () => { arreter(); resolve(resultat); },
      contenu: h('div', {}, video, h('p', { class: 'feuille-texte' }, 'Placez le code-barres devant la caméra.')),
    });
    const boucle = async () => {
      if (!actif) return;
      try {
        const codes = await detecteur.detect(video);
        if (codes.length) {
          resultat = codes[0].rawValue;
          feuille.fermer();
          return;
        }
      } catch {
        /* image pas encore prête */
      }
      requestAnimationFrame(boucle);
    };
    video.addEventListener('playing', boucle, { once: true });
  });
}

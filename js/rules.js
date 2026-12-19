/**
 * Règles de gestion pures de CaisseBoutique (Projet 1).
 * Module ES sans dépendance DOM, testable directement avec `node --test`.
 */

export const DEFAULT_TVA_RATE = 19.25;

/**
 * Échappe une chaîne avant toute insertion via innerHTML (exigence sécurité PDF).
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Formate un montant entier en FCFA : ex. 12 500 FCFA.
 */
export function formatFCFA(amount) {
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? "−" : "";
  const formatted = Math.abs(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${formatted} FCFA`;
}

/**
 * Calcule les totaux d'un panier à partir des lignes et du taux de TVA.
 * Règle : prix du catalogue HT, TVA 19,25 %, arrondi du total TTC au franc près.
 */
export function calculateCartTotals(lines, tvaRate = DEFAULT_TVA_RATE) {
  if (!Array.isArray(lines) || lines.length === 0) {
    return { totalHT: 0, tva: 0, totalTTC: 0, lineCount: 0, unitCount: 0 };
  }
  const totalHT = lines.reduce((sum, line) => {
    const qty = Number(line.quantite) || 0;
    const pu = Number(line.prixUnitaire ?? line.prixVente) || 0;
    return sum + qty * pu;
  }, 0);
  const tva = Math.round((totalHT * Number(tvaRate)) / 100);
  const totalTTC = totalHT + tva;
  const lineCount = lines.length;
  const unitCount = lines.reduce((sum, line) => sum + (Number(line.quantite) || 0), 0);

  return { totalHT, tva, totalTTC, lineCount, unitCount };
}

/**
 * Vérifie si un panier peut être encaissé au regard du stock disponible.
 * Règle : une vente est refusée si la quantité demandée dépasse le stock.
 */
export function validateStockForSale(cartLines, products) {
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const line of cartLines) {
    const qty = Number(line.quantite) || 0;
    if (qty <= 0) {
      return { ok: false, productId: line.produitId, reason: "Quantité invalide." };
    }
    const prod = byId.get(line.produitId);
    if (!prod) {
      return { ok: false, productId: line.produitId, reason: `Produit introuvable : ${line.produitId}` };
    }
    if (qty > prod.stock) {
      return {
        ok: false,
        productId: prod.id,
        available: prod.stock,
        requested: qty,
        reason: `Stock insuffisant : ${prod.stock} disponibles, ${qty} demandés (${prod.nom} ${prod.id})`
      };
    }
  }
  return { ok: true };
}

/**
 * Détermine si un produit est en alerte de stock bas.
 * Strictement basé sur la règle : stock <= seuilAlerte (et > 0 pour différencier de rupture).
 */
export function isLowStock(product) {
  if (!product) return false;
  return Number(product.stock) <= Number(product.seuilAlerte);
}

/**
 * Construit les nouveaux stocks après validation d'une vente.
 */
export function applySaleToStock(cartLines, products) {
  const check = validateStockForSale(cartLines, products);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  const qtyById = new Map(cartLines.map((l) => [l.produitId, Number(l.quantite)]));
  return products.map((p) => {
    const sold = qtyById.get(p.id) || 0;
    return { ...p, stock: p.stock - sold };
  });
}

/**
 * Calcule la monnaie à rendre en espèces.
 */
export function calculateChangeDue(totalTTC, cashReceived) {
  const received = Number(cashReceived) || 0;
  const total = Number(totalTTC) || 0;
  return received - total;
}

/**
 * Construit une vente d'avoir (quantités et montants négatifs) pour annuler une vente validée.
 * Règle : une vente validée ne se modifie jamais ; on l'annule par une vente d'avoir.
 */
export function buildCreditNote(originalSale, nextId, dateStr, timeStr) {
  if (!originalSale) throw new Error("Vente d'origine manquante.");
  if (originalSale.estAvoir) throw new Error("Impossible d'annuler un avoir.");
  if (originalSale.annuleePar) throw new Error("Cette vente est déjà annulée.");

  const numero = String(nextId).padStart(4, "0");
  const lignes = (originalSale.lignes || []).map((l) => ({
    produitId: l.produitId,
    nom: l.nom,
    quantite: -Math.abs(Number(l.quantite)),
    prixUnitaire: Number(l.prixUnitaire),
    prixAchat: Number(l.prixAchat || 0)
  }));

  return {
    id: nextId,
    numero,
    date: dateStr,
    heure: timeStr,
    modePaiement: originalSale.modePaiement,
    vendeur: originalSale.vendeur || "Vendeur",
    totalHT: -Math.abs(Number(originalSale.totalHT)),
    tva: -Math.abs(Number(originalSale.tva)),
    totalTTC: -Math.abs(Number(originalSale.totalTTC)),
    estAvoir: true,
    origineVenteId: originalSale.id,
    annuleePar: null,
    lignes
  };
}

/**
 * Calcule les statistiques globales (CA du jour, CA semaine, marge brute, top produits).
 */
export function computeStatistics(sales, todayDate) {
  let caJour = 0;
  let caSemaine = 0;
  let margeBrute = 0;
  const qtyByProduct = new Map();

  for (const s of sales) {
    const ttc = Number(s.totalTTC) || 0;
    caSemaine += ttc;
    if (s.date === todayDate) {
      caJour += ttc;
    }
    for (const l of s.lignes || []) {
      const q = Number(l.quantite) || 0;
      const pv = Number(l.prixUnitaire) || 0;
      const pa = Number(l.prixAchat) || 0;
      margeBrute += q * (pv - pa);
      qtyByProduct.set(l.produitId, (qtyByProduct.get(l.produitId) || 0) + q);
    }
  }

  const topProduits = Array.from(qtyByProduct.entries())
    .map(([produitId, quantite]) => ({ produitId, quantite }))
    .filter((x) => x.quantite > 0)
    .sort((a, b) => b.quantite - a.quantite)
    .slice(0, 5);

  return { caJour, caSemaine, margeBrute, topProduits };
}

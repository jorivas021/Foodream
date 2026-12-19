import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCartTotals,
  validateStockForSale,
  applySaleToStock,
  isLowStock,
  calculateChangeDue,
  buildCreditNote,
  computeStatistics,
  escapeHtml,
  formatFCFA
} from "../js/rules.js";

const SAMPLE_PRODUCTS = [
  { id: "A01", nom: "Pain 250 g", prixVente: 200, prixAchat: 140, stock: 40, seuilAlerte: 10 },
  { id: "A02", nom: "Sucre en morceaux 1 kg", prixVente: 1000, prixAchat: 760, stock: 12, seuilAlerte: 5 },
  { id: "A03", nom: "Sardines (boîte)", prixVente: 500, prixAchat: 350, stock: 30, seuilAlerte: 10 },
  { id: "A04", nom: "Eau minérale 1,5 L", prixVente: 500, prixAchat: 320, stock: 24, seuilAlerte: 12 },
  { id: "A05", nom: "Savon de toilette", prixVente: 400, prixAchat: 260, stock: 18, seuilAlerte: 6 },
  { id: "A06", nom: "Lait concentré sucré", prixVente: 750, prixAchat: 550, stock: 9, seuilAlerte: 6 }
];

test("Cas de test imposé : panier 10 pains + 2 sucres + 4 sardines + 6 eaux", () => {
  const cart = [
    { produitId: "A01", quantite: 10, prixUnitaire: 200 },
    { produitId: "A02", quantite: 2, prixUnitaire: 1000 },
    { produitId: "A03", quantite: 4, prixUnitaire: 500 },
    { produitId: "A04", quantite: 6, prixUnitaire: 500 }
  ];

  const totals = calculateCartTotals(cart, 19.25);
  assert.equal(totals.totalHT, 9000);
  assert.equal(totals.tva, 1733);
  assert.equal(totals.totalTTC, 10733);
  assert.equal(totals.lineCount, 4);
  assert.equal(totals.unitCount, 22);
});

test("Cas de test imposé : stock après vente et absence d'alerte sur A04 (18 > 12)", () => {
  const cart = [
    { produitId: "A01", quantite: 10, prixUnitaire: 200 },
    { produitId: "A02", quantite: 2, prixUnitaire: 1000 },
    { produitId: "A03", quantite: 4, prixUnitaire: 500 },
    { produitId: "A04", quantite: 6, prixUnitaire: 500 }
  ];

  const updated = applySaleToStock(cart, SAMPLE_PRODUCTS);
  const byId = Object.fromEntries(updated.map((p) => [p.id, p]));

  assert.equal(byId.A01.stock, 30);
  assert.equal(byId.A02.stock, 10);
  assert.equal(byId.A03.stock, 26);
  assert.equal(byId.A04.stock, 18);
  assert.equal(isLowStock(byId.A01), false);
  assert.equal(isLowStock(byId.A02), false);
  assert.equal(isLowStock(byId.A03), false);
  assert.equal(isLowStock(byId.A04), false);
});

test("Cas de test imposé : vente de 10 laits concentrés (A06) refusée car stock 9", () => {
  const cart = [{ produitId: "A06", quantite: 10, prixUnitaire: 750 }];
  const res = validateStockForSale(cart, SAMPLE_PRODUCTS);
  assert.equal(res.ok, false);
  assert.equal(res.available, 9);
  assert.equal(res.requested, 10);
  assert.throws(() => applySaleToStock(cart, SAMPLE_PRODUCTS));
});

test("Règle avoir : annulation d'une vente par quantités négatives", () => {
  const orig = {
    id: 41,
    numero: "0041",
    date: "2026-12-18",
    heure: "14:15",
    modePaiement: "Mobile Money",
    totalHT: 3000,
    tva: 578,
    totalTTC: 3578,
    vendeur: "M. Koumba",
    estAvoir: false,
    annuleePar: null,
    lignes: [{ produitId: "A01", nom: "Pain 250 g", quantite: 5, prixUnitaire: 200, prixAchat: 140 }]
  };
  const avoir = buildCreditNote(orig, 42, "2026-12-18", "16:45");
  assert.equal(avoir.estAvoir, true);
  assert.equal(avoir.numero, "0042");
  assert.equal(avoir.totalHT, -3000);
  assert.equal(avoir.totalTTC, -3578);
  assert.equal(avoir.lignes[0].quantite, -5);
});

test("Monnaie à rendre, formatage FCFA et échappement HTML (sécurité)", () => {
  assert.equal(calculateChangeDue(10733, 15000), 4267);
  assert.equal(calculateChangeDue(10733, 10000), -733);
  assert.equal(formatFCFA(12500), "12 500 FCFA");
  assert.equal(escapeHtml(`<script>alert("x")</script>`), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
});

test("Calcul des statistiques (CA jour, semaine, marge brute, top produits)", () => {
  const sales = [
    {
      date: "2026-12-18",
      totalTTC: 3578,
      lignes: [
        { produitId: "A01", quantite: 5, prixUnitaire: 200, prixAchat: 140 },
        { produitId: "A04", quantite: 4, prixUnitaire: 500, prixAchat: 320 }
      ]
    }
  ];
  const stats = computeStatistics(sales, "2026-12-18");
  assert.equal(stats.caJour, 3578);
  assert.equal(stats.caSemaine, 3578);
  assert.equal(stats.margeBrute, 5 * 60 + 4 * 180);
  assert.equal(stats.topProduits[0].produitId, "A01");
});

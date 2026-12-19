import {
  escapeHtml,
  formatFCFA,
  calculateCartTotals,
  isLowStock,
  calculateChangeDue,
  computeStatistics
} from "./rules.js";

import {
  DB_VERSION,
  seedIfEmpty,
  getAll,
  getMeta,
  setMeta,
  getSalesWithLines,
  recordSaleAtomic,
  cancelSaleWithCreditNote,
  recordSupplyAtomic,
  exportDatabaseJSON,
  importDatabaseJSON
} from "../commun/db.js";

const CATEGORIES = [
  { id: "Tout", label: "Tout", icon: "grid" },
  { id: "Alimentation", label: "Alimentation", icon: "bread" },
  { id: "Boissons", label: "Boissons", icon: "bottle" },
  { id: "Hygiène", label: "Hygiène", icon: "spark" },
  { id: "Épicerie", label: "Épicerie", icon: "cube" }
];

const state = {
  loading: true,
  online: navigator.onLine,
  darkMode: false,
  activeTab: "caisse", // caisse | stock | ventes | stats | reglages
  subView: null, // null | encaissement | confirmation | ticket | approvisionnement
  cartSheetOpen: false,
  category: "Tout",
  search: "",
  products: [],
  cart: {}, // { A01: qty }
  sales: [],
  boutique: { nom: "Boutique Loango", ville: "Pointe-Noire, Congo", telephone: "+242 06 500 12 34", vendeur: "M. Koumba" },
  tvaRate: 19.25,
  migrationInfo: null,
  storagePersisted: false,
  lastBackup: "Jamais",
  paymentMode: "Espèces",
  cashInput: "",
  momoPhone: "",
  momoRef: "",
  lastSale: null,
  ticketBW58: false,
  approProductId: "A06",
  approQty: 10,
  approCost: 550,
  approSupplier: "Grossiste Centre-Ville",
  approDate: new Date().toISOString().slice(0, 10),
  selectedSaleId: null,
  confirmCancelSaleId: null,
  errorBanner: null,
  shakeId: null,
  toast: null,
  toastTimer: null,
  waitingWorker: null,
  deferredInstallPrompt: null,
  installSheetOpen: false,
  hasCompletedFirstSale: false,
  scanModalOpen: false,
  scanManualCode: "",
  scanCameraError: null
};

function svgIcon(name, size = 18) {
  const a = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
  switch (name) {
    case "pos": return `<svg ${a}><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M6 20h12"/><path d="M9 14h6"/><path d="M7 9h2m4 0h4"/></svg>`;
    case "box": return `<svg ${a}><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`;
    case "receipt": return `<svg ${a}><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>`;
    case "chart": return `<svg ${a}><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6" rx="1"/><rect x="12" y="8" width="3" height="10" rx="1"/><rect x="17" y="5" width="3" height="13" rx="1"/></svg>`;
    case "settings": return `<svg ${a}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`;
    case "search": return `<svg ${a}><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`;
    case "scan": return `<svg ${a}><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/></svg>`;
    case "trash": return `<svg ${a}><path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`;
    case "cash": return `<svg ${a}><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></svg>`;
    case "phone": return `<svg ${a}><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 18h.01"/></svg>`;
    case "check": return `<svg ${a}><path d="M20 6 9 17l-5-5"/></svg>`;
    case "alert": return `<svg ${a}><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/></svg>`;
    case "wifiOff": return `<svg ${a}><path d="m2 2 20 20M8.5 16.5a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M12 20h.01"/></svg>`;
    case "back": return `<svg ${a}><path d="m15 18-6-6 6-6"/></svg>`;
    case "printer": return `<svg ${a}><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg>`;
    case "share": return `<svg ${a}><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>`;
    case "close": return `<svg ${a}><path d="M18 6 6 18M6 6l12 12"/></svg>`;
    case "grid": return `<svg ${a}><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`;
    case "bread": return `<svg ${a}><path d="M4 11a8 8 0 0 1 16 0v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/></svg>`;
    case "bottle": return `<svg ${a}><path d="M10 2h4v4l3 4v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10l3-4Z"/></svg>`;
    case "spark": return `<svg ${a}><path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6Z"/></svg>`;
    case "cube": return `<svg ${a}><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z"/></svg>`;
    default: return "";
  }
}

function announce(msg) {
  const el = document.getElementById("ariaLive");
  if (el) el.textContent = msg;
}

function showToast(msg, ms = 2600) {
  state.toast = msg;
  announce(msg);
  clearTimeout(state.toastTimer);
  render();
  state.toastTimer = setTimeout(() => {
    state.toast = null;
    render();
  }, ms);
}

function getCartLines() {
  return Object.entries(state.cart)
    .filter(([, q]) => q > 0)
    .map(([id, quantite]) => {
      const p = state.products.find((x) => x.id === id);
      if (!p) return null;
      return {
        produitId: p.id,
        nom: p.nom,
        photo: p.photo,
        quantite,
        prixUnitaire: p.prixVente,
        prixAchat: p.prixAchat || 0
      };
    })
    .filter(Boolean);
}

async function refreshData() {
  const [products, sales, tvaRate, boutique, migrationInfo, lastBackup] = await Promise.all([
    getAll("produits"),
    getSalesWithLines(),
    getMeta("tauxTVA", 19.25),
    getMeta("boutique", state.boutique),
    getMeta("schema_migration", null),
    getMeta("lastBackup", "Jamais")
  ]);
  state.products = products.sort((a, b) => a.id.localeCompare(b.id));
  state.sales = sales;
  state.tvaRate = tvaRate;
  state.boutique = boutique;
  state.migrationInfo = migrationInfo;
  state.lastBackup = lastBackup;
  state.loading = false;
  render();
}

function renderBarcodeSvg() {
  const bars = [2,1,3,1,2,2,1,4,1,2,1,3,2,1,1,2,3,1,2,1,3,2,1,2,1,3,1,2,2,1,4,1,2,1,2];
  let x = 6;
  const rects = bars.map((w, i) => {
    const out = i % 2 === 0 ? `<rect x="${x}" y="4" width="${w * 2}" height="36" fill="#1A1A1A" />` : "";
    x += w * 2;
    return out;
  }).join("");
  return `<svg viewBox="0 0 ${x + 6} 44" style="width:190px;height:42px;margin:0 auto;display:block" role="img" aria-label="Code-barres">${rects}</svg>`;
}

function renderHeader(title, showBack = false, backAction = "goHome", extra = "") {
  return `
    <header class="app-header">
      <div class="brand-group">
        ${showBack
          ? `<button type="button" class="icon-btn-dark" data-action="${escapeHtml(backAction)}" aria-label="Retour">${svgIcon("back", 20)}</button>`
          : `<div class="brand-badge">CB</div>`
        }
        <div style="min-width:0">
          <div class="header-title">${escapeHtml(title)}</div>
          <div class="header-sub">${escapeHtml(state.boutique.ville)}</div>
        </div>
      </div>
      <div class="header-actions">
        <span class="status-pill ${state.online ? "online" : "offline"}">
          <span class="status-dot"></span>
          ${state.online ? "En ligne" : "Hors ligne"}
        </span>
        ${extra}
      </div>
    </header>
  `;
}

function renderOfflineBanner() {
  if (state.online) return "";
  return `
    <div class="banner-offline">
      ${svgIcon("wifiOff", 16)}
      <span>Hors connexion – vos ventes sont enregistrées sur l'appareil</span>
    </div>
  `;
}

function renderBottomNav() {
  const tabs = [
    { id: "caisse", label: "Caisse", icon: "pos" },
    { id: "stock", label: "Stock", icon: "box" },
    { id: "ventes", label: "Ventes", icon: "receipt" },
    { id: "stats", label: "Stats", icon: "chart" },
    { id: "reglages", label: "Réglages", icon: "settings" }
  ];
  return `
    <nav class="bottom-nav" aria-label="Navigation principale">
      ${tabs.map((t) => {
        const active = state.activeTab === t.id && !state.subView;
        return `
          <button type="button" class="nav-tab ${active ? "active" : ""}" data-nav="${escapeHtml(t.id)}" aria-current="${active ? "page" : "false"}">
            <span class="nav-pill">${svgIcon(t.icon, 20)}</span>
            <span>${escapeHtml(t.label)}</span>
          </button>
        `;
      }).join("")}
    </nav>
  `;
}

function renderCartPanel() {
  const lines = getCartLines();
  const totals = calculateCartTotals(lines, state.tvaRate);
  if (lines.length === 0) {
    return `
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;">
        <h3 class="display-title" style="font-size:26px;margin:0;text-transform:uppercase;">Votre panier est vide</h3>
        <p style="font-size:14px;color:var(--gray);margin:6px 0 18px;">Ajoutez des produits depuis le catalogue.</p>
        <button type="button" class="btn-primary" style="max-width:220px;" data-action="closeCart">Voir les produits</button>
      </div>
    `;
  }
  return `
    <div style="flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
      ${lines.map((l) => `
        <div class="cart-row">
          <div class="cart-thumb"><img src="${escapeHtml(l.photo)}" alt="${escapeHtml(l.nom)}" /></div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(l.nom)}</div>
            <div style="font-size:12px;color:var(--gray);">${escapeHtml(formatFCFA(l.prixUnitaire))} HT</div>
            <div class="display-font" style="font-size:18px;font-weight:800;color:var(--red);">${escapeHtml(formatFCFA(l.quantite * l.prixUnitaire))}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
            <div style="display:inline-flex;align-items:center;gap:4px;background:var(--surface-soft);padding:2px;border-radius:999px;">
              <button type="button" data-cart-dec="${escapeHtml(l.produitId)}" style="width:28px;height:28px;border-radius:999px;border:1px solid var(--border);background:var(--card);color:var(--text);font-weight:800;cursor:pointer;">−</button>
              <span style="min-width:22px;text-align:center;font-weight:800;font-size:13px;">${l.quantite}</span>
              <button type="button" data-cart-inc="${escapeHtml(l.produitId)}" style="width:28px;height:28px;border-radius:999px;border:none;background:var(--red);color:#FFF;font-weight:800;cursor:pointer;">+</button>
            </div>
            <button type="button" data-cart-del="${escapeHtml(l.produitId)}" style="border:none;background:transparent;color:var(--gray);font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:3px;">
              ${svgIcon("trash", 12)} Retirer
            </button>
          </div>
        </div>
      `).join("")}
    </div>
    <div style="padding:14px;background:var(--card);border-top:1px solid var(--border);">
      <div class="mono-ticket" style="font-size:13px;margin-bottom:12px;">
        <div class="r-row"><span>Total HT</span><strong>${escapeHtml(formatFCFA(totals.totalHT))}</strong></div>
        <div class="r-row"><span>TVA (${escapeHtml(String(state.tvaRate).replace(".", ","))} %)</span><strong>${escapeHtml(formatFCFA(totals.tva))}</strong></div>
        <div class="dashed-sep-bold"></div>
        <div class="r-row" style="align-items:baseline;">
          <span class="display-font" style="font-size:20px;font-weight:800;text-transform:uppercase;">Total TTC</span>
          <span class="display-font" style="font-size:28px;font-weight:800;color:var(--red);">${escapeHtml(formatFCFA(totals.totalTTC))}</span>
        </div>
      </div>
      <button type="button" class="btn-primary" data-action="goCheckout">Encaisser · ${escapeHtml(formatFCFA(totals.totalTTC))}</button>
      <button type="button" class="btn-link" data-action="clearCart">Vider le panier</button>
    </div>
  `;
}

function renderCaisseView() {
  const lines = getCartLines();
  const totals = calculateCartTotals(lines, state.tvaRate);
  const lowItems = state.products.filter(isLowStock);

  const filtered = state.products.filter((p) => {
    const matchCat = state.category === "Tout" || p.categorie === state.category;
    const q = state.search.trim().toLowerCase();
    const matchQ = !q || p.nom.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  return `
    ${renderHeader(state.boutique.nom, false, "", `<button type="button" class="icon-btn-dark" data-action="openScan" aria-label="Scanner">${svgIcon("scan", 18)}</button>`)}
    ${renderOfflineBanner()}
    <div class="workspace">
      <div class="main-pane">
        <div class="scroll-area">
          ${lowItems.length > 0 ? `
            <button type="button" class="banner-alert" data-nav="stock">
              <span>Stock bas : ${lowItems.length} article${lowItems.length > 1 ? "s" : ""} à réapprovisionner</span>
              <span>→</span>
            </button>
          ` : ""}

          ${state.errorBanner ? `
            <div class="banner-error shake" role="alert">
              <span>${escapeHtml(state.errorBanner)}</span>
              <button type="button" data-action="dismissError" style="border:none;background:transparent;color:inherit;cursor:pointer;">${svgIcon("close", 16)}</button>
            </div>
          ` : ""}

          <div class="search-wrap">
            <div class="search-box">
              ${svgIcon("search", 18)}
              <input id="searchInput" type="text" value="${escapeHtml(state.search)}" placeholder="Rechercher un article ou code (A01)..." />
              <button type="button" class="scan-inline-btn" data-action="openScan" aria-label="Scanner un code-barres">${svgIcon("scan", 20)}</button>
            </div>
          </div>

          <div class="cat-bar" role="tablist" aria-label="Catégories">
            ${CATEGORIES.map((c) => `
              <button type="button" class="cat-chip ${state.category === c.id ? "active" : ""}" data-cat="${escapeHtml(c.id)}" role="tab" aria-selected="${state.category === c.id}">
                ${svgIcon(c.icon, 16)} <span>${escapeHtml(c.label)}</span>
              </button>
            `).join("")}
          </div>

          ${filtered.length === 0 ? `
            <div class="section-pad">
              <div class="panel-card" style="text-align:center;padding:28px 18px;">
                <h3 class="display-title" style="font-size:24px;margin:0;text-transform:uppercase;">Aucun résultat</h3>
                <p style="font-size:13px;color:var(--gray);">Aucun produit ne correspond à « ${escapeHtml(state.search)} ».</p>
                <button type="button" class="btn-secondary" data-action="clearSearch">Afficher tout</button>
              </div>
            </div>
          ` : `
            <div class="product-grid">
              ${filtered.map((p) => {
                const qty = state.cart[p.id] || 0;
                const low = isLowStock(p) && p.stock > 0;
                const out = p.stock === 0;
                return `
                  <article class="product-card ${qty > 0 ? "in-cart" : ""} ${out ? "out-of-stock" : ""} ${state.shakeId === p.id ? "shake" : ""}">
                    <div class="photo-wrap">
                      <img src="${escapeHtml(p.photo)}" alt="${escapeHtml(p.nom)}" />
                      <span class="code-badge">${escapeHtml(p.id)}</span>
                      ${low ? `<span class="low-ribbon">Stock bas</span>` : ""}
                      ${out ? `<span class="low-ribbon" style="background:#1A1A1A;">Épuisé</span>` : ""}
                      ${!out ? (qty > 0 ? `
                        <div class="qty-selector-overlay">
                          <button type="button" class="minus" data-cart-dec="${escapeHtml(p.id)}" aria-label="Retirer ${escapeHtml(p.nom)}">−</button>
                          <span class="display-font" style="font-size:21px;font-weight:800;">${qty}</span>
                          <button type="button" data-cart-inc="${escapeHtml(p.id)}" aria-label="Ajouter ${escapeHtml(p.nom)}">+</button>
                        </div>
                      ` : `
                        <button type="button" class="add-btn" data-cart-inc="${escapeHtml(p.id)}" aria-label="Ajouter ${escapeHtml(p.nom)}">+</button>
                      `) : ""}
                    </div>
                    <div class="card-body">
                      <h3 class="card-title">${escapeHtml(p.nom)}</h3>
                      <div class="card-foot">
                        <div>
                          <div class="price-big">${escapeHtml(formatFCFA(p.prixVente).replace(" FCFA", ""))} <span style="font-size:11px;color:var(--gray);font-family:Inter,sans-serif;">F</span></div>
                          <div class="price-sub">Prix HT</div>
                        </div>
                        <span class="stock-pill ${out ? "stock-out" : low ? "stock-low" : "stock-ok"}">${p.stock} en stock</span>
                      </div>
                    </div>
                  </article>
                `;
              }).join("")}
            </div>
          `}
        </div>

        ${totals.lineCount > 0 ? `
          <button type="button" class="floating-cart-bar" data-action="openCart">
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="cart-count-badge">${totals.lineCount}</span>
              <div style="text-align:left;">
                <div style="font-weight:700;font-size:14px;">Voir le panier</div>
                <div style="font-size:11px;color:#BDBDBD;">${totals.unitCount} unités · TTC</div>
              </div>
            </div>
            <span class="cart-bar-total">${escapeHtml(formatFCFA(totals.totalTTC))}</span>
          </button>
        ` : ""}
      </div>

      <aside class="cart-sidebar show-on-tablet" aria-label="Panier fixe">
        <div style="background:#1A1A1A;color:#FFF;padding:14px 16px;display:flex;justify-content:space-between;align-items:center;">
          <span class="display-font" style="font-size:23px;font-weight:800;text-transform:uppercase;">Panier (${totals.lineCount})</span>
          <span style="background:#D62828;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;">${totals.unitCount} u</span>
        </div>
        ${renderCartPanel()}
      </aside>
    </div>
    ${renderBottomNav()}
  `;
}

function renderCheckoutView() {
  const totals = calculateCartTotals(getCartLines(), state.tvaRate);
  const cashVal = Number(String(state.cashInput).replace(/\D/g, "")) || 0;
  const change = calculateChangeDue(totals.totalTTC, cashVal);
  const quick = Array.from(new Set([
    totals.totalTTC,
    Math.ceil(totals.totalTTC / 1000) * 1000,
    Math.ceil(totals.totalTTC / 5000) * 5000,
    Math.max(20000, Math.ceil(totals.totalTTC / 10000) * 10000)
  ])).slice(0, 4);

  return `
    ${renderHeader("Encaissement", true, "goHome")}
    ${renderOfflineBanner()}
    <div class="scroll-area">
      <div class="section-pad" style="max-width:520px;margin:0 auto;">
        <div style="background:#1A1A1A;color:#FFF;border-radius:20px;padding:18px;text-align:center;">
          <div style="font-size:12px;text-transform:uppercase;color:#BDBDBD;font-weight:700;">Total TTC à encaisser</div>
          <div class="display-font" style="font-size:48px;font-weight:800;color:#F6B73C;line-height:1;">${escapeHtml(formatFCFA(totals.totalTTC))}</div>
          <div class="mono-ticket" style="font-size:12px;color:#CFCFCF;margin-top:6px;">HT ${escapeHtml(formatFCFA(totals.totalHT))} · TVA ${escapeHtml(formatFCFA(totals.tva))}</div>
        </div>

        <div class="pay-tiles">
          <button type="button" class="pay-tile ${state.paymentMode === "Espèces" ? "active" : ""}" data-paymode="Espèces">${svgIcon("cash", 28)}<span>Espèces</span></button>
          <button type="button" class="pay-tile ${state.paymentMode === "Mobile Money" ? "active" : ""}" data-paymode="Mobile Money">${svgIcon("phone", 28)}<span>Mobile Money</span></button>
        </div>

        ${state.paymentMode === "Espèces" ? `
          <div class="quick-grid">
            ${quick.map((a) => `<button type="button" class="quick-btn ${cashVal === a ? "active" : ""}" data-quick="${a}">${escapeHtml(formatFCFA(a).replace(" FCFA", ""))}</button>`).join("")}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div class="panel-card">
              <div class="field-label">Reçu</div>
              <div class="display-font" style="font-size:30px;font-weight:800;">${escapeHtml(formatFCFA(cashVal).replace(" FCFA", ""))} F</div>
            </div>
            <div class="panel-card" style="background:${change >= 0 ? "#DCFCE7" : "#FEE2E2"};border-color:${change >= 0 ? "#1E9E5A" : "#D62828"};color:${change >= 0 ? "#14532D" : "#7F1D1D"};">
              <div style="font-size:11px;font-weight:800;text-transform:uppercase;">${change >= 0 ? "Monnaie à rendre" : "Reste à payer"}</div>
              <div class="display-font" style="font-size:30px;font-weight:800;">${escapeHtml(formatFCFA(Math.abs(change)).replace(" FCFA", ""))} F</div>
            </div>
          </div>
          <div class="keypad">
            ${["1","2","3","4","5","6","7","8","9","000","0","DEL"].map((k) => `<button type="button" class="key-btn" data-key="${k}">${k === "DEL" ? "⌫" : k}</button>`).join("")}
          </div>
        ` : `
          <div class="panel-card" style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <label class="field-label" for="momoPhone">Numéro de téléphone</label>
              <input id="momoPhone" class="field-input" type="tel" value="${escapeHtml(state.momoPhone)}" placeholder="06 XXX XX XX" />
            </div>
            <div>
              <label class="field-label" for="momoRef">Référence de transaction</label>
              <input id="momoRef" class="field-input mono-ticket" type="text" value="${escapeHtml(state.momoRef)}" placeholder="MTN-XXXXXX" />
            </div>
            <div style="background:#FFF1D6;color:#9A3412;padding:10px 12px;border-radius:12px;font-size:13px;font-weight:700;">
              En attente de confirmation opérateur
            </div>
          </div>
        `}

        <button type="button" class="btn-primary" data-action="validateSale">${svgIcon("check", 22)} Valider la vente</button>
      </div>
    </div>
  `;
}

function renderConfirmationView() {
  const s = state.lastSale;
  return `
    <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;">
      <div style="width:92px;height:92px;border-radius:999px;background:#1E9E5A;color:#FFF;display:flex;align-items:center;justify-content:center;margin-bottom:16px;box-shadow:0 12px 30px rgba(30,158,90,0.35);">
        ${svgIcon("check", 46)}
      </div>
      <div style="font-size:13px;font-weight:800;color:#1E9E5A;text-transform:uppercase;letter-spacing:0.08em;">Vente enregistrée</div>
      <div class="display-font" style="font-size:78px;font-weight:800;line-height:1;margin:6px 0;">N° ${escapeHtml(s.numero)}</div>
      <div class="panel-card" style="width:100%;max-width:300px;margin:14px 0 22px;">
        <div class="display-font" style="font-size:36px;font-weight:800;color:var(--red);">${escapeHtml(formatFCFA(s.totalTTC))}</div>
        <div style="font-size:13px;color:var(--gray);font-weight:600;margin-top:4px;">${escapeHtml(s.modePaiement)} · ${escapeHtml(s.heure)}</div>
      </div>
      <div style="width:100%;max-width:300px;display:flex;flex-direction:column;gap:10px;">
        <button type="button" class="btn-primary" data-action="goTicket">${svgIcon("receipt", 20)} Voir le ticket</button>
        <button type="button" class="btn-secondary" data-action="newSale">Nouvelle vente</button>
      </div>
    </div>
  `;
}

function renderTicketView() {
  const s = state.lastSale || state.sales[0];
  if (!s) return renderCaisseView();
  return `
    ${renderHeader("Ticket de caisse", true, "goHome")}
    <div class="scroll-area">
      <div class="section-pad">
        <div style="display:flex;justify-content:center;gap:8px;margin-bottom:6px;">
          <button type="button" class="cat-chip ${!state.ticketBW58 ? "active" : ""}" data-action="ticketStd">Standard</button>
          <button type="button" class="cat-chip ${state.ticketBW58 ? "active" : ""}" data-action="ticket58">58 mm (N&amp;B)</button>
        </div>

        <div class="receipt-paper mono-ticket ${state.ticketBW58 ? "bw-58" : ""}">
          <div style="text-align:center;">
            <div class="display-font" style="font-size:30px;font-weight:800;text-transform:uppercase;">${escapeHtml(state.boutique.nom)}</div>
            <div style="font-size:12px;">${escapeHtml(state.boutique.ville)}</div>
            <div style="font-size:11px;">Tél : ${escapeHtml(state.boutique.telephone)}</div>
          </div>
          <div class="dashed-sep"></div>
          <div class="r-row"><span>TICKET</span><strong>N° ${escapeHtml(s.numero)}${s.estAvoir ? " (AVOIR)" : ""}</strong></div>
          <div class="r-row"><span>DATE</span><span>${escapeHtml(s.date)} ${escapeHtml(s.heure)}</span></div>
          <div class="r-row"><span>VENDEUR</span><span>${escapeHtml(s.vendeur)}</span></div>
          <div class="dashed-sep"></div>
          ${(s.lignes || []).map((l) => `
            <div style="margin-bottom:6px;">
              <div style="font-weight:700;font-size:12px;">${escapeHtml(l.nom)}</div>
              <div class="r-row"><span>${l.quantite} × ${escapeHtml(formatFCFA(l.prixUnitaire).replace(" FCFA", ""))} F</span><strong>${escapeHtml(formatFCFA(l.quantite * l.prixUnitaire).replace(" FCFA", ""))} F</strong></div>
            </div>
          `).join("")}
          <div class="dashed-sep"></div>
          <div class="r-row"><span>TOTAL HT</span><span>${escapeHtml(formatFCFA(s.totalHT))}</span></div>
          <div class="r-row"><span>TVA (${escapeHtml(String(state.tvaRate).replace(".", ","))} %)</span><span>${escapeHtml(formatFCFA(s.tva))}</span></div>
          <div class="dashed-sep-bold"></div>
          <div class="r-row" style="font-size:16px;font-weight:700;"><span>TOTAL TTC</span><span>${escapeHtml(formatFCFA(s.totalTTC))}</span></div>
          <div class="dashed-sep"></div>
          <div class="r-row"><span>PAIEMENT</span><strong>${escapeHtml(s.modePaiement)}</strong></div>
          ${s.modePaiement === "Espèces" && s.montantRecu ? `
            <div class="r-row"><span>REÇU</span><span>${escapeHtml(formatFCFA(s.montantRecu))}</span></div>
            <div class="r-row"><span>RENDU</span><span>${escapeHtml(formatFCFA(s.monnaieRendue || 0))}</span></div>
          ` : ""}
          <div style="margin-top:16px;text-align:center;">
            ${renderBarcodeSvg()}
            <div style="font-size:10px;letter-spacing:0.12em;margin-top:4px;">CB-${escapeHtml(s.numero)}-PNR</div>
            <div style="font-size:12px;font-weight:700;margin-top:10px;">MERCI DE VOTRE VISITE !</div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;max-width:380px;margin:16px auto 0;width:100%;">
          <button type="button" class="btn-primary" data-action="printTicket">${svgIcon("printer", 19)} Imprimer</button>
          <button type="button" class="btn-secondary" data-action="shareTicket">${svgIcon("share", 19)} Partager</button>
        </div>
      </div>
    </div>
  `;
}

function renderStockView() {
  const lowItems = state.products.filter(isLowStock);
  return `
    ${renderHeader("Gestion du stock")}
    ${renderOfflineBanner()}
    <div class="scroll-area">
      <div class="section-pad">
        ${lowItems.length > 0 ? `
          <div class="panel-card" style="background:#FFF1D6;border-color:#F28C28;color:#7C2D12;">
            <strong class="display-font" style="font-size:21px;text-transform:uppercase;">Alerte stock bas (${lowItems.length})</strong>
            <div style="font-size:13px;margin-top:4px;">${lowItems.map((p) => `${escapeHtml(p.nom)} (${p.stock})`).join(" · ")}</div>
          </div>
        ` : `
          <div class="panel-card" style="background:#DCFCE7;border-color:#1E9E5A;color:#14532D;font-weight:700;font-size:13px;">
            Tous les produits sont au-dessus de leur seuil d'alerte.
          </div>
        `}

        ${state.products.map((p) => {
          const maxRef = Math.max(p.stock, p.seuilAlerte * 3, 20);
          const pct = Math.min(100, Math.round((p.stock / maxRef) * 100));
          const low = isLowStock(p);
          const color = p.stock === 0 ? "#D62828" : low ? "#F28C28" : "#1E9E5A";
          return `
            <div class="panel-card" style="display:flex;align-items:center;gap:12px;">
              <div class="cart-thumb" style="width:64px;height:48px;"><img src="${escapeHtml(p.photo)}" alt="${escapeHtml(p.nom)}" /></div>
              <div style="flex:1;min-width:0;">
                <div style="font-weight:700;font-size:14px;">${escapeHtml(p.id)} · ${escapeHtml(p.nom)}</div>
                <div style="display:flex;justify-content:space-between;font-size:12px;margin:4px 0;">
                  <strong style="color:${color}">${p.stock} en stock</strong>
                  <span style="color:var(--gray)">Seuil : ${p.seuilAlerte}</span>
                </div>
                <div style="height:8px;border-radius:999px;background:var(--surface-soft);overflow:hidden;">
                  <div style="height:100%;width:${pct}%;background:${color};border-radius:999px;"></div>
                </div>
              </div>
              <button type="button" data-open-appro="${escapeHtml(p.id)}" style="height:40px;padding:0 12px;border-radius:999px;background:#1A1A1A;color:#FFF;border:none;font-size:12px;font-weight:700;cursor:pointer;">Appro.</button>
            </div>
          `;
        }).join("")}
      </div>
    </div>
    ${renderBottomNav()}
  `;
}

function renderApproView() {
  const p = state.products.find((x) => x.id === state.approProductId) || state.products[0];
  return `
    ${renderHeader("Approvisionnement", true, "backToStock")}
    <div class="scroll-area">
      <div class="section-pad" style="max-width:520px;margin:0 auto;">
        <div class="panel-card" style="display:flex;flex-direction:column;gap:12px;">
          <div>
            <label class="field-label" for="approProduct">Produit</label>
            <select id="approProduct" class="field-input">
              ${state.products.map((it) => `<option value="${escapeHtml(it.id)}" ${it.id === p.id ? "selected" : ""}>${escapeHtml(it.id)} — ${escapeHtml(it.nom)} (stock : ${it.stock})</option>`).join("")}
            </select>
          </div>
          <div>
            <label class="field-label" for="approQty">Quantité reçue</label>
            <input id="approQty" class="field-input" type="number" min="1" value="${state.approQty}" />
          </div>
          <div>
            <label class="field-label" for="approCost">Prix d'achat unitaire (FCFA)</label>
            <input id="approCost" class="field-input" type="number" min="0" value="${state.approCost}" />
          </div>
          <div>
            <label class="field-label" for="approSupplier">Fournisseur</label>
            <input id="approSupplier" class="field-input" type="text" value="${escapeHtml(state.approSupplier)}" />
          </div>
          <div>
            <label class="field-label" for="approDate">Date</label>
            <input id="approDate" class="field-input" type="date" value="${escapeHtml(state.approDate)}" />
          </div>
        </div>
        <button type="button" class="btn-primary" data-action="saveAppro">Enregistrer l'entrée</button>
      </div>
    </div>
  `;
}

function renderSalesView() {
  const byDate = {};
  for (const s of state.sales) {
    if (!byDate[s.date]) byDate[s.date] = [];
    byDate[s.date].push(s);
  }
  const dates = Object.keys(byDate).sort().reverse();
  return `
    ${renderHeader("Historique des ventes")}
    ${renderOfflineBanner()}
    <div class="scroll-area">
      <div class="section-pad">
        ${dates.map((d) => `
          <div>
            <div style="font-size:12px;font-weight:800;text-transform:uppercase;color:var(--gray);margin:4px 0 8px;">${escapeHtml(d)}</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${byDate[d].map((s) => `
                <button type="button" class="panel-card" data-open-sale="${s.id}" style="width:100%;display:flex;align-items:center;justify-content:space-between;text-align:left;cursor:pointer;">
                  <div>
                    <div class="display-font" style="font-size:21px;font-weight:800;">
                      N° ${escapeHtml(s.numero)}
                      ${s.estAvoir ? `<span style="background:#D62828;color:#FFF;font-family:Inter,sans-serif;font-size:10px;padding:2px 6px;border-radius:999px;margin-left:4px;">AVOIR</span>` : ""}
                      ${s.annuleePar ? `<span style="background:#6B6B6B;color:#FFF;font-family:Inter,sans-serif;font-size:10px;padding:2px 6px;border-radius:999px;margin-left:4px;">ANNULÉE</span>` : ""}
                    </div>
                    <div style="font-size:12px;color:var(--gray);">${escapeHtml(s.heure)} · ${escapeHtml(s.modePaiement)}</div>
                  </div>
                  <div class="display-font" style="font-size:24px;font-weight:800;color:${s.totalTTC < 0 ? "var(--red)" : "var(--text)"};">${escapeHtml(formatFCFA(s.totalTTC))}</div>
                </button>
              `).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    </div>
    ${renderBottomNav()}
  `;
}

function renderStatsView() {
  const today = new Date().toISOString().slice(0, 10);
  const stats = computeStatistics(state.sales, today);
  return `
    ${renderHeader("Statistiques")}
    ${renderOfflineBanner()}
    <div class="scroll-area">
      <div class="section-pad">
        <div style="background:#1A1A1A;color:#FFF;border-radius:22px;padding:20px;">
          <div style="font-size:12px;text-transform:uppercase;color:#BDBDBD;font-weight:700;">Chiffre d'affaires du jour</div>
          <div class="display-font" style="font-size:48px;font-weight:800;color:#F6B73C;line-height:1;margin-top:6px;">${escapeHtml(formatFCFA(stats.caJour))}</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div class="panel-card">
            <div class="field-label">CA Cumulé</div>
            <div class="display-font" style="font-size:28px;font-weight:800;">${escapeHtml(formatFCFA(stats.caSemaine))}</div>
          </div>
          <div class="panel-card">
            <div class="field-label">Marge brute</div>
            <div class="display-font" style="font-size:28px;font-weight:800;color:#1E9E5A;">${escapeHtml(formatFCFA(stats.margeBrute))}</div>
          </div>
        </div>
        <div class="panel-card">
          <div class="display-font" style="font-size:21px;font-weight:800;text-transform:uppercase;margin-bottom:10px;">Produits les plus vendus</div>
          ${stats.topProduits.length === 0 ? `<p style="font-size:13px;color:var(--gray);">Aucune vente enregistrée.</p>` : stats.topProduits.map((tp, idx) => {
            const p = state.products.find((x) => x.id === tp.produitId);
            return `
              <div style="display:flex;align-items:center;gap:10px;padding:8px;border-radius:12px;background:var(--surface-soft);margin-bottom:8px;">
                <span style="width:28px;height:28px;border-radius:999px;background:${idx === 0 ? "#F6B73C" : idx === 1 ? "#9CA3AF" : "#CD7F32"};color:#1A1A1A;font-weight:800;display:flex;align-items:center;justify-content:center;">${idx + 1}</span>
                ${p ? `<div class="cart-thumb" style="width:46px;height:35px;"><img src="${escapeHtml(p.photo)}" alt="${escapeHtml(p.nom)}" /></div>` : ""}
                <div style="flex:1;font-weight:700;font-size:14px;">${escapeHtml(p ? p.nom : tp.produitId)}</div>
                <strong class="display-font" style="font-size:20px;">${tp.quantite} u</strong>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    </div>
    ${renderBottomNav()}
  `;
}

function renderSettingsView() {
  return `
    ${renderHeader("Réglages")}
    ${renderOfflineBanner()}
    <div class="scroll-area">
      <div class="section-pad" style="max-width:540px;margin:0 auto;">
        <div class="panel-card" style="display:flex;flex-direction:column;gap:10px;">
          <div class="display-font" style="font-size:20px;font-weight:800;text-transform:uppercase;">Boutique</div>
          <div>
            <label class="field-label" for="setShopName">Nom</label>
            <input id="setShopName" class="field-input" value="${escapeHtml(state.boutique.nom)}" />
          </div>
          <div>
            <label class="field-label" for="setTva">Taux de TVA (%)</label>
            <input id="setTva" class="field-input" type="number" step="0.05" value="${state.tvaRate}" />
          </div>
        </div>

        <div class="panel-card" style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-weight:700;">Mode sombre</div>
            <div style="font-size:12px;color:var(--gray);">Thème nuit (#121212 / #FF4D4D)</div>
          </div>
          <button type="button" class="cat-chip ${state.darkMode ? "active" : ""}" data-action="toggleDark">${state.darkMode ? "Activé" : "Désactivé"}</button>
        </div>

        <div class="panel-card" style="display:flex;flex-direction:column;gap:10px;">
          <div class="display-font" style="font-size:20px;font-weight:800;text-transform:uppercase;">Sauvegarde (JSON / CSV)</div>
          <div style="font-size:12px;color:var(--gray);">Dernière sauvegarde : ${escapeHtml(state.lastBackup)}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" class="btn-secondary" data-action="exportJSON">Exporter JSON</button>
            <button type="button" class="btn-secondary" data-action="exportCSV">Exporter CSV</button>
          </div>
          <label class="btn-secondary" style="cursor:pointer;">
            Importer JSON
            <input id="importJsonInput" type="file" accept=".json,application/json" style="display:none;" />
          </label>
        </div>

        <div class="panel-card" style="font-size:13px;display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;justify-content:space-between;"><span>Stockage protégé</span><strong>${state.storagePersisted ? "Actif" : "Standard"}</strong></div>
          <div style="display:flex;justify-content:space-between;"><span>Base IndexedDB</span><strong>Schéma v${DB_VERSION} (1 → 2)</strong></div>
          ${state.migrationInfo ? `<div style="font-size:11px;color:var(--gray);">${escapeHtml(state.migrationInfo.note)}</div>` : ""}
        </div>

        <button type="button" class="btn-secondary" data-action="requestNotif">Activer les alertes de stock bas</button>
        <button type="button" class="btn-primary" data-action="installApp">Installer l'application</button>
      </div>
    </div>
    ${renderBottomNav()}
  `;
}

function renderOverlays() {
  let out = "";
  if (state.cartSheetOpen) {
    out += `
      <div class="backdrop" data-action="closeCartBg">
        <div class="sheet" role="dialog" aria-label="Panier">
          <div style="padding:14px 16px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);">
            <strong class="display-font" style="font-size:24px;text-transform:uppercase;">Votre panier</strong>
            <button type="button" data-action="closeCart" style="border:none;background:var(--surface-soft);color:var(--text);width:36px;height:36px;border-radius:999px;cursor:pointer;">${svgIcon("close", 18)}</button>
          </div>
          ${renderCartPanel()}
        </div>
      </div>
    `;
  }

  if (state.selectedSaleId !== null) {
    const s = state.sales.find((x) => x.id === state.selectedSaleId);
    if (s) {
      out += `
        <div class="backdrop center">
          <div class="modal-box" role="dialog" aria-label="Détail vente">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong class="display-font" style="font-size:24px;">Vente N° ${escapeHtml(s.numero)}</strong>
              <button type="button" data-action="closeSale" style="border:none;background:transparent;color:var(--text);cursor:pointer;">${svgIcon("close", 18)}</button>
            </div>
            <div class="mono-ticket" style="background:var(--cream);padding:12px;border-radius:12px;font-size:12px;margin-bottom:12px;">
              ${(s.lignes || []).map((l) => `<div class="r-row"><span>${l.quantite}× ${escapeHtml(l.nom)}</span><span>${escapeHtml(formatFCFA(l.quantite * l.prixUnitaire))}</span></div>`).join("")}
              <div class="dashed-sep"></div>
              <div class="r-row" style="font-weight:700;font-size:14px;"><span>TOTAL TTC</span><span>${escapeHtml(formatFCFA(s.totalTTC))}</span></div>
            </div>
            <button type="button" class="btn-secondary" data-view-ticket="${s.id}" style="margin-bottom:8px;">Voir le ticket</button>
            ${!s.estAvoir && !s.annuleePar
              ? `<button type="button" class="btn-primary" data-ask-cancel="${s.id}" style="height:46px;font-size:18px;">Annuler par vente d'avoir</button>`
              : `<div style="text-align:center;font-size:12px;color:var(--gray);">Vente immuable</div>`
            }
          </div>
        </div>
      `;
    }
  }

  if (state.confirmCancelSaleId !== null) {
    out += `
      <div class="backdrop center">
        <div class="modal-box" role="alertdialog" aria-label="Confirmation avoir" style="text-align:center;">
          <h3 class="display-title" style="font-size:24px;margin:0 0 8px;text-transform:uppercase;">Créer une vente d'avoir ?</h3>
          <p style="font-size:13px;color:var(--gray);margin:0 0 16px;">La vente d'origine reste intacte. Un avoir négatif sera créé et le stock sera restauré.</p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" class="btn-secondary" data-action="abortCancel">Annuler</button>
            <button type="button" class="btn-primary" data-action="confirmCancel" style="height:48px;font-size:18px;">Confirmer</button>
          </div>
        </div>
      </div>
    `;
  }

  if (state.installSheetOpen) {
    out += `
      <div class="backdrop">
        <div class="sheet" style="padding:20px;gap:14px;" role="dialog" aria-label="Installer CaisseBoutique">
          <div style="display:flex;align-items:center;gap:12px;">
            <div class="brand-badge" style="width:52px;height:52px;font-size:26px;">CB</div>
            <div>
              <div class="display-font" style="font-size:24px;font-weight:800;text-transform:uppercase;">Installer CaisseBoutique</div>
              <div style="font-size:13px;color:var(--gray);">Ajoutez la caisse sur votre écran d'accueil.</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <button type="button" class="btn-secondary" data-action="closeInstall">Plus tard</button>
            <button type="button" class="btn-primary" data-action="confirmInstall" style="height:48px;font-size:18px;">Installer</button>
          </div>
        </div>
      </div>
    `;
  }

  if (state.scanModalOpen) {
    out += `
      <div class="backdrop center">
        <div class="modal-box" role="dialog" aria-label="Scanner un code-barres">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <strong class="display-font" style="font-size:24px;text-transform:uppercase;">Scan code-barres</strong>
            <button type="button" data-action="closeScan" style="border:none;background:transparent;color:var(--text);cursor:pointer;">${svgIcon("close", 18)}</button>
          </div>
          ${state.scanCameraError ? `<div style="background:#FEE2E2;color:#7F1D1D;padding:10px;border-radius:10px;font-size:12px;margin-bottom:10px;">${escapeHtml(state.scanCameraError)}</div>` : ""}
          <label class="field-label" for="scanInput">Saisie manuelle du code (ex. A01, A06)</label>
          <div style="display:flex;gap:8px;">
            <input id="scanInput" class="field-input" value="${escapeHtml(state.scanManualCode)}" placeholder="A01" style="text-transform:uppercase;" />
            <button type="button" class="btn-primary" data-action="submitScan" style="width:76px;height:46px;font-size:18px;">OK</button>
          </div>
        </div>
      </div>
    `;
  }

  if (state.waitingWorker) {
    out += `
      <div class="update-toast">
        <span style="font-size:13px;font-weight:700;">Nouvelle version disponible</span>
        <button type="button" data-action="applyUpdate" style="background:#F6B73C;color:#1A1A1A;border:none;border-radius:999px;padding:6px 12px;font-weight:800;font-size:12px;cursor:pointer;">Actualiser</button>
      </div>
    `;
  }

  if (state.toast) {
    out += `<div class="toast">${escapeHtml(state.toast)}</div>`;
  }

  return out;
}

function render() {
  document.body.classList.toggle("dark-theme", state.darkMode);
  const root = document.getElementById("app");
  if (!root) return;

  if (state.loading) {
    root.innerHTML = `<div style="flex:1;display:flex;align-items:center;justify-content:center;font-weight:700;">Chargement de la base locale…</div>`;
    return;
  }

  let view = "";
  if (state.subView === "encaissement") view = renderCheckoutView();
  else if (state.subView === "confirmation") view = renderConfirmationView();
  else if (state.subView === "ticket") view = renderTicketView();
  else if (state.subView === "approvisionnement") view = renderApproView();
  else {
    switch (state.activeTab) {
      case "stock": view = renderStockView(); break;
      case "ventes": view = renderSalesView(); break;
      case "stats": view = renderStatsView(); break;
      case "reglages": view = renderSettingsView(); break;
      default: view = renderCaisseView();
    }
  }

  root.innerHTML = view + renderOverlays();
  bindEvents();
}

function modifyCart(productId, delta) {
  const p = state.products.find((x) => x.id === productId);
  if (!p) return;
  const next = (state.cart[productId] || 0) + delta;
  if (next <= 0) {
    delete state.cart[productId];
    state.errorBanner = null;
  } else if (next > p.stock) {
    state.errorBanner = `Stock insuffisant : ${p.stock} disponibles, ${next} demandés (${p.nom} ${p.id})`;
    state.shakeId = p.id;
    announce(state.errorBanner);
    setTimeout(() => { state.shakeId = null; render(); }, 420);
  } else {
    state.cart[productId] = next;
    state.errorBanner = null;
  }
  render();
}

function bindEvents() {
  const root = document.getElementById("app");

  root.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => {
      state.activeTab = el.dataset.nav;
      state.subView = null;
      state.cartSheetOpen = false;
      render();
    });
  });

  root.querySelectorAll("[data-cat]").forEach((el) => {
    el.addEventListener("click", () => { state.category = el.dataset.cat; render(); });
  });

  root.querySelectorAll("[data-cart-inc]").forEach((el) => el.addEventListener("click", () => modifyCart(el.dataset.cartInc, 1)));
  root.querySelectorAll("[data-cart-dec]").forEach((el) => el.addEventListener("click", () => modifyCart(el.dataset.cartDec, -1)));
  root.querySelectorAll("[data-cart-del]").forEach((el) => el.addEventListener("click", () => { delete state.cart[el.dataset.cartDel]; render(); }));

  const searchInput = document.getElementById("searchInput");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const ni = document.getElementById("searchInput");
      if (ni) { ni.focus(); ni.setSelectionRange(pos, pos); }
    });
  }

  root.querySelectorAll("[data-paymode]").forEach((el) => el.addEventListener("click", () => { state.paymentMode = el.dataset.paymode; render(); }));
  root.querySelectorAll("[data-quick]").forEach((el) => el.addEventListener("click", () => { state.cashInput = el.dataset.quick; render(); }));
  root.querySelectorAll("[data-key]").forEach((el) => el.addEventListener("click", () => {
    const k = el.dataset.key;
    let cur = String(state.cashInput || "");
    cur = k === "DEL" ? cur.slice(0, -1) : (cur.length < 7 ? cur + k : cur);
    state.cashInput = cur || "0";
    render();
  }));

  const momoPhone = document.getElementById("momoPhone");
  if (momoPhone) momoPhone.addEventListener("input", (e) => { state.momoPhone = e.target.value; });
  const momoRef = document.getElementById("momoRef");
  if (momoRef) momoRef.addEventListener("input", (e) => { state.momoRef = e.target.value; });

  root.querySelectorAll("[data-open-appro]").forEach((el) => el.addEventListener("click", () => {
    state.approProductId = el.dataset.openAppro;
    const p = state.products.find((x) => x.id === state.approProductId);
    state.approCost = p ? p.prixAchat : 500;
    state.subView = "approvisionnement";
    render();
  }));

  const approProduct = document.getElementById("approProduct");
  if (approProduct) approProduct.addEventListener("change", (e) => { state.approProductId = e.target.value; render(); });
  const approQty = document.getElementById("approQty");
  if (approQty) approQty.addEventListener("input", (e) => { state.approQty = Math.max(1, Number(e.target.value) || 1); });
  const approCost = document.getElementById("approCost");
  if (approCost) approCost.addEventListener("input", (e) => { state.approCost = Math.max(0, Number(e.target.value) || 0); });
  const approSupplier = document.getElementById("approSupplier");
  if (approSupplier) approSupplier.addEventListener("input", (e) => { state.approSupplier = e.target.value; });
  const approDate = document.getElementById("approDate");
  if (approDate) approDate.addEventListener("input", (e) => { state.approDate = e.target.value; });

  root.querySelectorAll("[data-open-sale]").forEach((el) => el.addEventListener("click", () => { state.selectedSaleId = Number(el.dataset.openSale); render(); }));
  root.querySelectorAll("[data-view-ticket]").forEach((el) => el.addEventListener("click", () => {
    const s = state.sales.find((x) => x.id === Number(el.dataset.viewTicket));
    if (s) { state.lastSale = s; state.selectedSaleId = null; state.subView = "ticket"; render(); }
  }));
  root.querySelectorAll("[data-ask-cancel]").forEach((el) => el.addEventListener("click", () => { state.confirmCancelSaleId = Number(el.dataset.askCancel); render(); }));

  const setShopName = document.getElementById("setShopName");
  if (setShopName) setShopName.addEventListener("change", async (e) => {
    state.boutique.nom = e.target.value.trim() || "Boutique Loango";
    await setMeta("boutique", state.boutique);
    showToast("Nom de la boutique mis à jour");
  });
  const setTva = document.getElementById("setTva");
  if (setTva) setTva.addEventListener("change", async (e) => {
    const val = parseFloat(e.target.value);
    if (!Number.isNaN(val) && val >= 0 && val <= 50) {
      state.tvaRate = val;
      await setMeta("tauxTVA", val);
      showToast(`TVA mise à jour : ${val} %`);
    }
  });

  const importJsonInput = document.getElementById("importJsonInput");
  if (importJsonInput) {
    importJsonInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        await importDatabaseJSON(JSON.parse(text));
        await refreshData();
        showToast("Sauvegarde JSON importée !");
      } catch (err) {
        showToast(`Erreur d'import : ${err.message}`);
      }
    });
  }

  const scanInput = document.getElementById("scanInput");
  if (scanInput) scanInput.addEventListener("input", (e) => { state.scanManualCode = e.target.value; });

  root.querySelectorAll("[data-action]").forEach((el) => {
    el.addEventListener("click", async (e) => {
      const act = el.dataset.action;
      if (act === "closeCartBg" && e.target !== el) return;
      switch (act) {
        case "goHome": state.subView = null; state.activeTab = "caisse"; render(); break;
        case "backToStock": state.subView = null; state.activeTab = "stock"; render(); break;
        case "openCart": state.cartSheetOpen = true; render(); break;
        case "closeCart":
        case "closeCartBg": state.cartSheetOpen = false; render(); break;
        case "clearCart": state.cart = {}; state.cartSheetOpen = false; render(); break;
        case "clearSearch": state.search = ""; render(); break;
        case "dismissError": state.errorBanner = null; render(); break;
        case "goCheckout": {
          state.cartSheetOpen = false;
          const t = calculateCartTotals(getCartLines(), state.tvaRate);
          state.cashInput = String(Math.ceil(t.totalTTC / 1000) * 1000);
          state.subView = "encaissement";
          render();
          break;
        }
        case "validateSale": {
          const cartLines = getCartLines();
          const totals = calculateCartTotals(cartLines, state.tvaRate);
          const now = new Date();
          const date = now.toISOString().slice(0, 10);
          const heure = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
          try {
            const sale = await recordSaleAtomic({
              saleData: {
                date,
                heure,
                modePaiement: state.paymentMode,
                montantRecu: state.paymentMode === "Espèces" ? Number(state.cashInput) || totals.totalTTC : null,
                monnaieRendue: state.paymentMode === "Espèces" ? Math.max(0, (Number(state.cashInput) || totals.totalTTC) - totals.totalTTC) : null,
                telephone: state.paymentMode === "Mobile Money" ? state.momoPhone : null,
                reference: state.paymentMode === "Mobile Money" ? state.momoRef : null,
                totalHT: totals.totalHT,
                tva: totals.tva,
                totalTTC: totals.totalTTC,
                vendeur: state.boutique.vendeur
              },
              cartLines
            });
            state.cart = {};
            state.lastSale = sale;
            state.subView = "confirmation";
            if ("vibrate" in navigator) navigator.vibrate(60);
            await refreshData();
            if (!state.hasCompletedFirstSale) {
              state.hasCompletedFirstSale = true;
              setTimeout(() => {
                if (state.subView === "confirmation") {
                  state.installSheetOpen = true;
                  render();
                }
              }, 1000);
            }
          } catch (err) {
            state.errorBanner = err.message;
            state.subView = null;
            state.activeTab = "caisse";
            render();
          }
          break;
        }
        case "goTicket": state.subView = "ticket"; state.installSheetOpen = false; render(); break;
        case "newSale": state.subView = null; state.activeTab = "caisse"; render(); break;
        case "ticketStd": state.ticketBW58 = false; render(); break;
        case "ticket58": state.ticketBW58 = true; render(); break;
        case "printTicket": window.print(); break;
        case "shareTicket": {
          const s = state.lastSale || state.sales[0];
          const text = `Ticket N° ${s.numero} - ${state.boutique.nom} - Total TTC: ${formatFCFA(s.totalTTC)}`;
          if (navigator.share) {
            try { await navigator.share({ title: `Ticket N° ${s.numero}`, text }); } catch (_) {}
          } else if (navigator.clipboard) {
            await navigator.clipboard.writeText(text);
            showToast("Résumé du ticket copié");
          } else {
            showToast(text);
          }
          break;
        }
        case "saveAppro": {
          await recordSupplyAtomic({
            produitId: state.approProductId,
            quantite: state.approQty,
            prixAchat: state.approCost,
            fournisseur: state.approSupplier,
            date: state.approDate
          });
          await refreshData();
          state.subView = null;
          state.activeTab = "stock";
          showToast(`Stock mis à jour (+${state.approQty})`);
          break;
        }
        case "closeSale": state.selectedSaleId = null; render(); break;
        case "abortCancel": state.confirmCancelSaleId = null; render(); break;
        case "confirmCancel": {
          const now = new Date();
          const date = now.toISOString().slice(0, 10);
          const heure = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
          try {
            const avoir = await cancelSaleWithCreditNote(state.confirmCancelSaleId, date, heure);
            state.confirmCancelSaleId = null;
            state.selectedSaleId = null;
            await refreshData();
            showToast(`Avoir N° ${avoir.numero} créé et stocks restaurés`);
          } catch (err) {
            showToast(err.message);
          }
          break;
        }
        case "toggleDark": state.darkMode = !state.darkMode; render(); break;
        case "exportJSON": {
          const data = await exportDatabaseJSON();
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url; a.download = "caisseboutique-sauvegarde.json"; a.click();
          URL.revokeObjectURL(url);
          const stamp = new Date().toLocaleString("fr-FR");
          await setMeta("lastBackup", stamp);
          state.lastBackup = stamp;
          showToast("Sauvegarde JSON téléchargée");
          break;
        }
        case "exportCSV": {
          const rows = ["Code,Produit,Categorie,PrixVenteHT,PrixAchatHT,Stock,SeuilAlerte", ...state.products.map((p) => `${p.id},"${p.nom.replace(/"/g, '""')}",${p.categorie},${p.prixVente},${p.prixAchat},${p.stock},${p.seuilAlerte}`)];
          const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url; a.download = "caisseboutique-produits.csv"; a.click();
          URL.revokeObjectURL(url);
          showToast("Export CSV téléchargé");
          break;
        }
        case "requestNotif": {
          if ("Notification" in window) {
            const perm = await Notification.requestPermission();
            showToast(perm === "granted" ? "Notifications activées" : "Notifications refusées");
          } else {
            showToast("Notifications non supportées sur ce navigateur");
          }
          break;
        }
        case "installApp": state.installSheetOpen = true; render(); break;
        case "closeInstall": state.installSheetOpen = false; render(); break;
        case "confirmInstall": {
          state.installSheetOpen = false;
          if (state.deferredInstallPrompt) {
            state.deferredInstallPrompt.prompt();
            await state.deferredInstallPrompt.userChoice;
            state.deferredInstallPrompt = null;
          } else {
            showToast("Utilisez le menu du navigateur → Installer l'application");
          }
          render();
          break;
        }
        case "openScan":
          state.scanModalOpen = true;
          state.scanCameraError = ("BarcodeDetector" in window)
            ? null
            : "Caméra indisponible ou API BarcodeDetector absente — utilisez la saisie manuelle.";
          render();
          break;
        case "closeScan": state.scanModalOpen = false; render(); break;
        case "submitScan": {
          const code = state.scanManualCode.trim().toUpperCase();
          state.scanModalOpen = false;
          state.scanManualCode = "";
          if (state.products.some((p) => p.id === code)) {
            modifyCart(code, 1);
            showToast(`${code} ajouté au panier`);
          } else {
            showToast(`Code « ${code || "?"} » introuvable`);
          }
          break;
        }
        case "applyUpdate":
          if (state.waitingWorker) state.waitingWorker.postMessage({ type: "SKIP_WAITING" });
          break;
      }
    });
  });
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register("./sw.js");
    if (reg.waiting) {
      state.waitingWorker = reg.waiting;
      render();
    }
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener("statechange", () => {
        if (nw.state === "installed" && navigator.serviceWorker.controller) {
          state.waitingWorker = nw;
          render();
        }
      });
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      window.location.reload();
    });
  } catch (err) {
    console.warn("Service worker non enregistré:", err);
  }
}

async function init() {
  window.addEventListener("online", () => { state.online = true; render(); });
  window.addEventListener("offline", () => { state.online = false; render(); });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
  });

  if (navigator.storage && navigator.storage.persisted) {
    state.storagePersisted = await navigator.storage.persisted();
  }

  await seedIfEmpty();
  await refreshData();
  await registerServiceWorker();
}

init();

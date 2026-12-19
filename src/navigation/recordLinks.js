import { navigate } from './router';

/**
 * Links between documents, like Odoo's smart buttons and source-document links:
 *
 *   openTransfers({ purchase_order_id: 7, label: 'P00007' }, receiptId?, 'incoming')
 *       Inventory > Receipts (incoming) / Deliveries (outgoing) / Internal Transfers / All Transfers (no
 *       operation) filtered to the order's transfers; with a transfer id, that transfer opens.
 *       The filter remembers the order, so the breadcrumb reads "Purchase Orders / P00007 / Receipts / ...".
 *   openPurchaseOrder(id), openSaleOrder(id)
 *   openInvoices('sale' | 'purchase', orderFilter, invoiceId?)   Accounting > Invoices / Bills, the same way
 *
 * The transfers filter is kept for the browser tab (sessionStorage), so Back to the list and a refresh keep it;
 * the Transfers screen shows it as a removable chip.
 */
const TRANSFER_FILTER = 'exobook_transfer_filter';

/** A filter kept for the browser tab under a key. */
const sessionFilter = (key) => ({
  get: () => {
    try {
      return JSON.parse(sessionStorage.getItem(key)) || null;
    } catch {
      return null;
    }
  },
  set: (filter) => sessionStorage.setItem(key, JSON.stringify(filter)),
  clear: () => sessionStorage.removeItem(key),
});

export const transferFilter = sessionFilter(TRANSFER_FILTER);

/** The Inventory screen of each Operation Type (stock_picking_type.code); config/menuConfig.js. */
export const OPERATION_PATHS = {
  incoming: ['inventory', 'receipts'],
  outgoing: ['inventory', 'deliveries'],
  internal: ['inventory', 'internal'],
};
export const ALL_TRANSFERS_PATH = ['inventory', 'transfers'];
export const transfersPath = (operation) => OPERATION_PATHS[operation] || ALL_TRANSFERS_PATH;

export const openTransfers = (filter, recordId = null, operation = null) => {
  transferFilter.set(filter);
  navigate([...transfersPath(operation), recordId ? String(recordId) : null]);
};

/** Accounting > Invoices ('sale') and Bills ('purchase'), filtered to an order like the transfers. */
const INVOICE_FILTER = 'exobook_invoice_filter';
export const INVOICE_PATHS = { sale: ['accounting', 'invoices'], purchase: ['accounting', 'bills'] };
export const invoiceFilter = sessionFilter(INVOICE_FILTER);
export const openInvoices = (use, filter = null, recordId = null) => {
  if (filter) invoiceFilter.set(filter);
  else invoiceFilter.clear();
  navigate([...INVOICE_PATHS[use], recordId ? String(recordId) : null]);
};
export const invoiceUse = (moveType) => (String(moveType).startsWith('out_') ? 'sale' : 'purchase');

/** Inventory > Operations > Landed Costs, filtered to the landed costs of a receipt or a bill: { ids, label }. */
const LANDED_COST_FILTER = 'exobook_landed_cost_filter';
export const LANDED_COSTS_PATH = ['inventory', 'landed-costs'];
export const landedCostFilter = sessionFilter(LANDED_COST_FILTER);
export const openLandedCosts = (filter = null, recordId = null) => {
  if (filter) landedCostFilter.set(filter);
  else landedCostFilter.clear();
  navigate([...LANDED_COSTS_PATH, recordId ? String(recordId) : null]);
};
export const openJournalEntry = (id) => navigate(['accounting', 'entries', String(id)]);

/** Quality > Quality Checks, filtered to a document's checks: { picking_id | production_id, label }. */
export const QUALITY_CHECKS_PATH = ['quality', 'checks'];
export const qualityCheckFilter = sessionFilter('exobook_quality_check_filter');
export const openQualityChecks = (filter = null, recordId = null) => {
  if (filter) qualityCheckFilter.set(filter);
  else qualityCheckFilter.clear();
  navigate([...QUALITY_CHECKS_PATH, recordId ? String(recordId) : null]);
};
export const openTransfer = (id, operation = 'incoming') => navigate([...transfersPath(operation), String(id)]);

export const SALE_ORDERS_PATH = ['sales', 'orders'];
export const PURCHASE_ORDERS_PATH = ['purchase', 'orders'];
export const openPurchaseOrder = (id) => navigate([...PURCHASE_ORDERS_PATH, String(id)]);
export const openSaleOrder = (id) => navigate([...SALE_ORDERS_PATH, String(id)]);

/** Breadcrumb crumbs back to the order a transfer list was opened from (its list, then the order). */
export const orderCrumbs = (filter) => {
  if (filter?.sales_order_id) {
    return [{ label: 'Sale Orders', onClick: () => navigate(SALE_ORDERS_PATH) },
      { label: filter.label || 'Sales Order', onClick: () => openSaleOrder(filter.sales_order_id) }];
  }
  if (filter?.purchase_order_id) {
    return [{ label: 'Purchase Orders', onClick: () => navigate(PURCHASE_ORDERS_PATH) },
      { label: filter.label || 'Purchase Order', onClick: () => openPurchaseOrder(filter.purchase_order_id) }];
  }
  return [];
};

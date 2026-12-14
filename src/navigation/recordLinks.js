import { navigate } from './router';

/**
 * Links between documents, like Odoo's smart buttons and source-document links:
 *
 *   openTransfers({ purchase_order_id: 7, label: 'P00007' }, receiptId?, 'incoming')
 *       Inventory > Receipts (incoming) / Deliveries (outgoing) / Internal Transfers / All Transfers (no
 *       operation) filtered to the order's transfers; with a transfer id, that transfer opens.
 *       The filter remembers the order, so the breadcrumb reads "Purchase Orders / P00007 / Receipts / ...".
 *   openPurchaseOrder(id), openSaleOrder(id)
 *
 * The transfers filter is kept for the browser tab (sessionStorage), so Back to the list and a refresh keep it;
 * the Transfers screen shows it as a removable chip.
 */
const TRANSFER_FILTER = 'exobook_transfer_filter';

export const transferFilter = {
  get: () => {
    try {
      return JSON.parse(sessionStorage.getItem(TRANSFER_FILTER)) || null;
    } catch {
      return null;
    }
  },
  set: (filter) => sessionStorage.setItem(TRANSFER_FILTER, JSON.stringify(filter)),
  clear: () => sessionStorage.removeItem(TRANSFER_FILTER),
};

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

import { useEffect, useMemo, useState } from 'react';
import apiClient from '../../services/apiClient';
import { useCompany } from '../../context/CompanyContext';
import { accountService, journalService } from '../../services/resources/accountService';

/**
 * Shared by the Accounting screens (ACCOUNTING.md): labels of the backend selections (models/account.py)
 * and the lookups every screen shows (accounts, journals, partners, products, product categories).
 */
export const ACCOUNT_TYPES = [
  ['asset_receivable', 'Receivable'], ['asset_current', 'Current Assets'], ['asset_stock', 'Stock / Inventory'],
  ['asset_fixed', 'Fixed Assets'], ['liability_payable', 'Payable'], ['liability_current', 'Current Liabilities'],
  ['equity', 'Equity'], ['income', 'Income'], ['income_other', 'Other Income'], ['expense', 'Expenses'],
  ['expense_cogs', 'Cost of Goods Sold'], ['off_balance', 'Off-Balance Sheet'],
];
export const JOURNAL_TYPES = [['general', 'Miscellaneous'], ['stock', 'Stock'], ['purchase', 'Purchase'],
  ['sale', 'Sales'], ['bank', 'Bank'], ['cash', 'Cash']];
export const ENTRY_STATES = { draft: 'Draft', posted: 'Posted', cancel: 'Cancelled' };
export const ENTRY_STATE_COLORS = { Draft: 'default', Posted: 'success', Cancelled: 'error' };
export const LINE_TYPES = { stock: 'Stock', counterpart: 'Counterpart', cogs: 'Cost of Goods Sold',
  price_diff: 'Price Difference', manual: 'Manual' };
export const MAPPING_FIELDS = [
  ['stock_valuation_account_id', 'Stock Valuation'],
  ['stock_input_account_id', 'Stock Interim (Received)'],
  ['stock_output_account_id', 'Stock Interim (Delivered)'],
  ['cogs_account_id', 'Cost of Goods Sold'],
  ['adjustment_account_id', 'Inventory Adjustments'],
  ['scrap_account_id', 'Scrap and Losses'],
  ['landed_cost_account_id', 'Landed Costs to Invoice'],
  ['price_diff_account_id', 'Price Differences'],
  ['revaluation_account_id', 'Stock Revaluation'],
  ['opening_account_id', 'Opening Balance'],
];
export const labelOf = (pairs, key) => (pairs.find(([k]) => k === key) || [key, key])[1];
export const options = (pairs) => pairs.map(([value, label]) => ({ value, label }));
export const today = () => new Date().toISOString().slice(0, 10);

/** Decimal string of a debit / credit field ('' and invalid -> '0'); signs are refused by the backend. */
export const amountOf = (value) => {
  const text = String(value ?? '').replace(/,/g, '').trim();
  return /^\d+(\.\d+)?$/.test(text) ? text : '0';
};

/**
 * useAccountLookups(): { ready, accounts, journals, partners, products, categories, name: {account(id),
 * journal(id), partner(id), product(id), category(id)}, options: {accounts, activeAccounts, journals,
 * partners, products, categories} }
 */
export function useAccountLookups({ reload = 0 } = {}) {
  const { activeCompanyId } = useCompany();
  const [state, setState] = useState({ ready: false });

  useEffect(() => {
    let alive = true;
    const safe = (promise) => promise.then((rows) => (Array.isArray(rows) ? rows : [])).catch(() => []);
    Promise.all([
      safe(accountService.getAll()), safe(journalService.getAll()), safe(apiClient.get('/partner/view/all')),
      safe(apiClient.get('/product/view/all')), safe(apiClient.get('/product-category/view/all')),
    ]).then(([accounts, journals, partners, products, categories]) => {
      if (alive) setState({ ready: true, accounts, journals, partners, products, categories });
    });
    return () => {
      alive = false;
    };
  }, [activeCompanyId, reload]);

  return useMemo(() => {
    const list = (key) => state[key] || [];
    const map = (key) => new Map(list(key).map((row) => [row.id, row]));
    const byId = { accounts: map('accounts'), journals: map('journals'), partners: map('partners'),
      products: map('products'), categories: map('categories') };
    const accountLabel = (a) => `${a.code} ${a.name}`;
    const productLabel = (p) => (p.default_code ? `[${p.default_code}] ${p.name}` : p.name);
    const categoryLabel = (c) => c.complete_name || c.name;
    const nameOf = (key, fmt) => (id) => {
      if (!id) return '';
      const row = byId[key].get(id);
      return row ? fmt(row) : `#${id}`;
    };
    return {
      ...state,
      byId,
      name: {
        account: nameOf('accounts', accountLabel), journal: nameOf('journals', (j) => j.name),
        partner: nameOf('partners', (p) => p.name), product: nameOf('products', productLabel),
        category: nameOf('categories', categoryLabel),
      },
      options: {
        accounts: list('accounts').map((a) => ({ value: a.id, label: accountLabel(a) })),
        activeAccounts: list('accounts').filter((a) => !a.deprecated).map((a) => ({ value: a.id, label: accountLabel(a) })),
        journals: list('journals').filter((j) => j.active !== false).map((j) => ({ value: j.id, label: `${j.name} (${j.code})` })),
        partners: list('partners').map((p) => ({ value: p.id, label: p.name })),
        products: list('products').map((p) => ({ value: p.id, label: productLabel(p) })),
        categories: list('categories').map((c) => ({ value: c.id, label: categoryLabel(c) })),
      },
    };
  }, [state]);
}

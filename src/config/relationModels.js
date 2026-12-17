/**
 * The backend table behind a list endpoint, for the server search (POST /records/{model}/search and
 * /name_search). Most endpoints follow the rule "/a/b-c/view/all" → "a_b_c"; the rest are listed here.
 *
 *   modelForEndpoint('/partner/view/all')        → 'partner'
 *   modelForEndpoint('/helpdesk/team/view/all')  → 'helpdesk_team'
 *   modelForEndpoint('/view/users')              → 'users'
 *   modelForEndpoint('/something/else')          → null (not a list endpoint: load it as before)
 */
const OVERRIDES = {
  '/view/users': 'users',
  '/crm/view/all': 'crm_lead',
  '/sales/view/all': 'sales_order',
  '/purchase/view/all': 'purchase_order',
  '/mail_log/view/all': 'mail_message',
  '/accounting/journal/view/all': 'account_journal',
  '/accounting/stock-mapping/view/all': 'stock_account_mapping',
  '/accounting/move/view/all': 'account_move',
  '/accounting/tax/view/all': 'account_tax',
  '/accounting/tax-group/view/all': 'account_tax_group',
  '/accounting/fiscal-position/view/all': 'account_fiscal_position',
  '/accounting/payment-term/view/all': 'account_payment_term',
  '/stock/adjustment/view/all': 'stock_inventory_adjustment',
  '/stock/reason/view/all': 'stock_adjustment_reason',
  '/valuation/period/view/all': 'inventory_period',
  '/valuation/layer/view/all': 'stock_valuation_layer',
  '/valuation/landed-cost/view/all': 'stock_landed_cost',
};

export function modelForEndpoint(endpoint) {
  if (!endpoint) return null;
  const path = endpoint.split('?')[0];
  if (OVERRIDES[path]) return OVERRIDES[path];
  const match = path.match(/^\/(.+)\/view\/all$/);
  return match ? match[1].replace(/[/-]/g, '_') : null;
}

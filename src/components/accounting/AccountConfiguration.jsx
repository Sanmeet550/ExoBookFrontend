import { useCallback } from 'react';
import { SimpleScreen } from '../inventory/StockConfiguration';
import { accountService, journalService, stockMappingService } from '../../services/resources/accountService';
import { formatDateTime } from '../../utils/dateTime';
import { ACCOUNT_TYPES, JOURNAL_TYPES, MAPPING_FIELDS, labelOf, options, today, useAccountLookups } from './accountShared';


/**test */
/**
 * Accounting > Configuration: Chart of Accounts, Journals and Stock Accounts (the versioned mapping of the
 * stock valuation to accounts). Backend: api/account.py. ACCOUNTING.md.
 */
const noop = () => {};

// ---------------------------------------------------------------- chart of accounts
export function ChartOfAccounts() {
  const load = useCallback(() => accountService.getAll(), []);
  return (
    <SimpleScreen
      title="Chart of Accounts"
      breadcrumb="Chart of Accounts"
      section="Accounting"
      afterChange={noop}
      load={load}
      listConfig={{
        title: 'Chart of Accounts', registryModel: 'account_account', primaryKey: 'id', createButtonText: 'New Account',
        subtitle: 'Accounts of the company',
        searchFilters: [
          { key: 'active', label: 'Active', group: 'dep', domain: { match: 'all', conditions: [{ field: 'deprecated', operator: '=', value: false }] } },
          { key: 'deprecated', label: 'Deprecated', group: 'dep', domain: { match: 'all', conditions: [{ field: 'deprecated', operator: '=', value: true }] } },
        ],
        columns: [
          { field: 'code', headerName: 'Code', width: 110, sortable: true },
          { field: 'name', headerName: 'Account Name', flex: 1.4, sortable: true },
          { field: 'type_label', headerName: 'Type', flex: 1, sortable: true },
          { field: 'reconcile', headerName: 'Reconcile', width: 100, type: 'boolean' },
          { field: 'deprecated', headerName: 'Deprecated', width: 105, type: 'boolean' },
        ],
      }}
      formConfig={(existing) => ({
        title: 'Chart of Accounts', registryModel: 'account_account', primaryKey: 'id',
        formFields: [
          { name: 'code', label: 'Code', type: 'text', required: true, cols: 4 },
          { name: 'name', label: 'Account Name', type: 'text', required: true, cols: 2 },
          {
            name: 'account_type', label: 'Type', type: 'selection', options: options(ACCOUNT_TYPES), required: true, cols: 4,
            helperText: existing ? 'Fixed once the account has journal items' : undefined,
          },
          { name: 'reconcile', label: 'Allow reconciliation', type: 'boolean', cols: 4 },
          ...(existing ? [{ name: 'deprecated', label: 'Deprecated (no new journal items)', type: 'boolean', cols: 4 }] : []),
          { name: 'note', label: 'Note', type: 'textarea', rows: 2, cols: 1 },
        ],
      })}
      decorate={(a) => ({ ...a, type_label: labelOf(ACCOUNT_TYPES, a.account_type) })}
      toPayload={(form, existing) => ({
        code: form.code?.trim(), name: form.name?.trim(), account_type: form.account_type,
        reconcile: Boolean(form.reconcile), note: form.note?.trim() || null,
        ...(existing ? { deprecated: Boolean(form.deprecated) } : {}),
      })}
      create={accountService.create}
      update={accountService.update}
      remove={accountService.delete}
    />
  );
}

// ---------------------------------------------------------------- journals
export function Journals() {
  const lookups = useAccountLookups();
  const load = useCallback(() => journalService.getAll(), []);
  return (
    <SimpleScreen
      title="Journals"
      breadcrumb="Journals"
      section="Accounting"
      afterChange={noop}
      load={load}
      listConfig={{
        title: 'Journals', registryModel: 'account_journal', primaryKey: 'id', createButtonText: 'New Journal',
        subtitle: 'Each journal numbers its entries (CODE/year/number)',
        columns: [
          { field: 'code', headerName: 'Code', width: 100, sortable: true },
          { field: 'name', headerName: 'Journal Name', flex: 1, sortable: true },
          { field: 'type_label', headerName: 'Type', width: 140, sortable: true },
          { field: 'default_account_label', headerName: 'Default Account', flex: 1 },
          { field: 'active', headerName: 'Active', width: 80, type: 'boolean' },
        ],
      }}
      formConfig={(existing) => ({
        title: 'Journals', registryModel: 'account_journal', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Journal Name', type: 'text', required: true, cols: 2 },
          { name: 'code', label: 'Short Code', type: 'text', required: true, readOnly: existing, cols: 4 },
          { name: 'journal_type', label: 'Type', type: 'selection', options: options(JOURNAL_TYPES), required: true, readOnly: existing, cols: 4 },
          { name: 'default_account_id', label: 'Default Account', type: 'selection', options: lookups.options.activeAccounts, searchable: true, cols: 2 },
          ...(existing ? [{ name: 'active', label: 'Active', type: 'boolean', cols: 4 }] : []),
        ],
      })}
      decorate={(j) => ({
        ...j, type_label: labelOf(JOURNAL_TYPES, j.journal_type), default_account_label: lookups.name.account(j.default_account_id),
      })}
      toPayload={(form, existing) => {
        const common = { name: form.name?.trim(), default_account_id: form.default_account_id ? Number(form.default_account_id) : null };
        return existing
          ? { ...common, active: Boolean(form.active) }
          : { ...common, code: form.code?.trim().toUpperCase(), journal_type: form.journal_type };
      }}
      create={journalService.create}
      update={journalService.update}
    />
  );
}

// ---------------------------------------------------------------- stock accounts
export function StockAccounts() {
  const lookups = useAccountLookups({ categories: true });
  const load = useCallback(() => stockMappingService.getAll(), []);
  const accountFields = (existing) => MAPPING_FIELDS.map(([name, label]) => ({
    name, label, type: 'selection', options: lookups.options.activeAccounts, searchable: true, readOnly: existing, cols: 2,
  }));
  return (
    <SimpleScreen
      title="Stock Accounts"
      breadcrumb="Stock Accounts"
      section="Accounting"
      afterChange={noop}
      load={load}
      listConfig={{
        title: 'Stock Accounts', registryModel: 'stock_account_mapping', primaryKey: 'id', createButtonText: 'New Version',
        subtitle: 'Accounts of the stock journal entries, by company or product category, valid from a date',
        columns: [
          { field: 'scope_label', headerName: 'Applies To', flex: 1, sortable: true },
          { field: 'valid_from', headerName: 'Valid From', width: 120, sortable: true },
          { field: 'version', headerName: 'Version', width: 85 },
          { field: 'in_use', headerName: 'Started', width: 90, type: 'boolean' },
          { field: 'valuation_label', headerName: 'Stock Valuation', flex: 1 },
          { field: 'input_label', headerName: 'Stock Interim (Received)', flex: 1 },
          { field: 'cogs_label', headerName: 'Cost of Goods Sold', flex: 1 },
          { field: 'created_label', headerName: 'Created On', width: 140 },
        ],
      }}
      formConfig={(existing) => ({
        title: 'Stock Accounts', registryModel: 'stock_account_mapping', primaryKey: 'id',
        formFields: [
          {
            name: 'scope', label: 'Applies To', type: 'selection', default: 'company', readOnly: existing, cols: 4, required: true,
            options: [{ value: 'company', label: 'The company (default)' }, { value: 'product_category', label: 'A product category' }],
          },
          {
            name: 'categ_id', label: 'Product Category', type: 'selection', options: lookups.options.categories, searchable: true,
            readOnly: existing, cols: 4, helperText: existing ? undefined : 'Only for a product category',
          },
          {
            name: 'valid_from', label: 'Valid From', type: 'date', default: today(), readOnly: existing, required: true, cols: 4,
            helperText: existing ? undefined : 'Today or later: posted entries keep their accounts',
          },
          { name: 'stock_journal_id', label: 'Stock Journal', type: 'selection', options: lookups.options.journals, readOnly: existing, cols: 4 },
          ...accountFields(existing),
          {
            name: 'note', label: existing ? 'Note' : 'Note (empty accounts are copied from the version in effect)',
            type: 'textarea', rows: 2, readOnly: existing, cols: 1,
          },
        ],
      })}
      decorate={(m) => ({
        ...m,
        scope_label: m.scope === 'company' ? 'Company' : `Category: ${lookups.name.category(m.categ_id)}`,
        valuation_label: lookups.name.account(m.stock_valuation_account_id),
        input_label: lookups.name.account(m.stock_input_account_id),
        cogs_label: lookups.name.account(m.cogs_account_id),
        created_label: formatDateTime(m.created_at),
      })}
      toPayload={(form) => {
        const payload = {
          scope: form.scope || 'company', valid_from: form.valid_from || today(),
          categ_id: form.scope === 'product_category' && form.categ_id ? Number(form.categ_id) : null,
          stock_journal_id: form.stock_journal_id ? Number(form.stock_journal_id) : null,
          note: form.note?.trim() || null,
        };
        MAPPING_FIELDS.forEach(([name]) => { payload[name] = form[name] ? Number(form[name]) : null; });
        return payload;
      }}
      create={stockMappingService.create}
    />
  );
}

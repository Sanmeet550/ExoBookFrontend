import { useCallback } from 'react';
import {
  Box, Button, IconButton, Table, TableBody, TableCell, TableHead, TableRow, Typography,
} from '@mui/material';
import { AddOutlined, DeleteOutline } from '@mui/icons-material';
import Many2oneField from '../common/Many2oneField';
import { SimpleScreen } from '../inventory/StockConfiguration';
import { actionSx, cellSx, fmtQty, headCellSx } from '../inventory/stockShared';
import {
  fiscalPositionService, paymentTermService, taxGroupService, taxService,
} from '../../services/resources/accountService';
import { labelOf, options, useAccountLookups } from './accountShared';

/**
 * Accounting > Configuration: Taxes, Tax Groups, Fiscal Positions and Payment Terms of the active company.
 * Backend: api/account_tax.py. ACCOUNTING.md "Taxes". Country tax packages are activated in Accounting > Settings.
 */
const noop = () => {};
const TAX_USES = [['sale', 'Sales'], ['purchase', 'Purchase'], ['none', 'None']];
const COMPUTATIONS = [
  ['percent', 'Percentage'], ['fixed', 'Fixed Amount'], ['group', 'Group of Taxes'], ['division', 'Percentage, Tax Included'],
];
const SCOPES = [['country', 'Partners of the country'], ['other_state', 'Partners of another state of the country'],
  ['foreign', 'Partners of other countries']];
const ACTIVE_FILTERS = [
  { key: 'active', label: 'Active', group: 'active', domain: { match: 'all', conditions: [{ field: 'active', operator: '=', value: true }] } },
  { key: 'archived', label: 'Archived', group: 'active', domain: { match: 'all', conditions: [{ field: 'active', operator: '=', value: false }] } },
];
const idOf = (value) => (value ? Number(value) : null);
const filterOf = (field, value, label) => ({
  key: value, label, group: field, domain: { match: 'all', conditions: [{ field, operator: '=', value }] },
});

// ---------------------------------------------------------------- taxes
const rateLabel = (tax) => {
  if (tax.amount_type === 'group') return 'Group';
  return tax.amount_type === 'fixed' ? `${fmtQty(tax.amount)} / unit` : `${fmtQty(tax.amount)} %`;
};
const isGroup = (form) => form.amount_type === 'group';

export function Taxes() {
  const lookups = useAccountLookups();
  const load = useCallback(() => taxService.getAll(), []);
  return (
    <SimpleScreen
      title="Taxes"
      breadcrumb="Taxes"
      section="Accounting"
      afterChange={noop}
      load={load}
      listConfig={{
        title: 'Taxes', registryModel: 'account_tax', primaryKey: 'id', createButtonText: 'New Tax',
        defaultOrderBy: 'use_label', defaultOrder: 'desc', // sales, purchase, then the parts of the groups
        subtitle: 'Taxes of the company; the taxes of a country are added from Accounting › Settings',
        searchFilters: [filterOf('type_tax_use', 'sale', 'Sales'), filterOf('type_tax_use', 'purchase', 'Purchase'), ...ACTIVE_FILTERS],
        columns: [
          { field: 'sequence', headerName: 'Sequence', width: 90, sortable: true },
          { field: 'name', headerName: 'Tax Name', flex: 1, sortable: true },
          { field: 'use_label', headerName: 'Tax Type', width: 110, sortable: true },
          { field: 'computation_label', headerName: 'Computation', width: 180, sortable: true },
          { field: 'rate_label', headerName: 'Rate', width: 110, align: 'right' },
          { field: 'price_include', headerName: 'In Price', width: 85, type: 'boolean' },
          { field: 'account_label', headerName: 'Tax Account', flex: 1 },
          { field: 'active', headerName: 'Active', width: 80, type: 'boolean' },
        ],
      }}
      formConfig={() => ({
        title: 'Taxes', recordTitle: 'Tax', registryModel: 'account_tax', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Tax Name', type: 'text', required: true, cols: 2 },
          { name: 'description', label: 'Label on Invoices', type: 'text', cols: 2 },
          {
            name: 'type_tax_use', label: 'Tax Type', type: 'selection', options: options(TAX_USES), default: 'sale', required: true, cols: 3,
            helperText: 'None: only used inside a group of taxes',
          },
          { name: 'amount_type', label: 'Computation', type: 'selection', options: options(COMPUTATIONS), default: 'percent', required: true, cols: 3 },
          { name: 'amount', label: 'Rate (%) or Amount', type: 'number', cols: 3, invisible: isGroup },
          {
            name: 'children_tax_ids', label: 'Taxes of the Group', type: 'many2many', cols: 1, invisible: (form) => !isGroup(form),
            relation: { model: 'account_tax', domain: [['type_tax_use', '=', 'none'], ['amount_type', '!=', 'group']] },
          },
          {
            name: 'tax_group_id', label: 'Tax Group', type: 'many2one', relation: { model: 'account_tax_group' }, cols: 3,
            helperText: 'Totals show one amount per group',
          },
          { name: 'country_id', label: 'Country', type: 'many2one', relation: { model: 'country' }, cols: 3 },
          { name: 'sequence', label: 'Sequence', type: 'number', default: 10, cols: 3 },
          {
            name: 'account_id', label: 'Tax Account', type: 'selection', options: lookups.options.activeAccounts, searchable: true, cols: 2,
            invisible: isGroup, helperText: 'Empty: the tax goes to the account of the line',
          },
          {
            name: 'refund_account_id', label: 'Tax Account on Credit Notes', type: 'selection', options: lookups.options.activeAccounts,
            searchable: true, cols: 2, invisible: isGroup, helperText: 'Empty: the tax account',
          },
          { name: 'price_include', label: 'Included in Price', type: 'boolean', cols: 3, invisible: isGroup },
          { name: 'include_base_amount', label: 'Affect Base of Subsequent Taxes', type: 'boolean', cols: 3, invisible: isGroup },
          { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 3 },
        ],
      })}
      decorate={(tax) => ({
        ...tax, amount: fmtQty(tax.amount).replace(/,/g, ''), rate_label: rateLabel(tax),
        use_label: labelOf(TAX_USES, tax.type_tax_use), computation_label: labelOf(COMPUTATIONS, tax.amount_type),
        account_label: lookups.name.account(tax.account_id),
      })}
      toPayload={(form) => ({
        name: form.name?.trim(), description: form.description?.trim() || null, type_tax_use: form.type_tax_use,
        amount_type: form.amount_type, amount: isGroup(form) ? '0' : String(form.amount || 0),
        children_tax_ids: isGroup(form) ? form.children_tax_ids || [] : [],
        tax_group_id: idOf(form.tax_group_id), country_id: idOf(form.country_id), sequence: Number(form.sequence) || 0,
        account_id: idOf(form.account_id), refund_account_id: idOf(form.refund_account_id),
        price_include: Boolean(form.price_include) && !isGroup(form),
        include_base_amount: Boolean(form.include_base_amount) && !isGroup(form), active: Boolean(form.active),
      })}
      create={taxService.create}
      update={taxService.update}
      remove={taxService.delete}
    />
  );
}

// ---------------------------------------------------------------- tax groups
export function TaxGroups() {
  const load = useCallback(() => taxGroupService.getAll(), []);
  return (
    <SimpleScreen
      title="Tax Groups"
      breadcrumb="Tax Groups"
      section="Accounting"
      afterChange={noop}
      load={load}
      listConfig={{
        title: 'Tax Groups', registryModel: 'account_tax_group', primaryKey: 'id', createButtonText: 'New Tax Group',
        subtitle: 'How taxes are added up in the totals of orders and invoices',
        columns: [
          { field: 'sequence', headerName: 'Sequence', width: 100, sortable: true },
          { field: 'name', headerName: 'Name', flex: 1, sortable: true },
          { field: 'active', headerName: 'Active', width: 90, type: 'boolean' },
        ],
      }}
      formConfig={() => ({
        title: 'Tax Groups', registryModel: 'account_tax_group', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Name', type: 'text', required: true, cols: 2 },
          { name: 'country_id', label: 'Country', type: 'many2one', relation: { model: 'country' }, cols: 2 },
          { name: 'sequence', label: 'Sequence', type: 'number', default: 10, cols: 3 },
          { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 3 },
        ],
      })}
      decorate={(group) => group}
      toPayload={(form) => ({
        name: form.name?.trim(), country_id: idOf(form.country_id), sequence: Number(form.sequence) || 0, active: Boolean(form.active),
      })}
      create={taxGroupService.create}
      update={taxGroupService.update}
      remove={taxGroupService.delete}
    />
  );
}

// ---------------------------------------------------------------- fiscal positions
/** The tax mapping of a fiscal position: tax on the product -> tax applied (empty: no tax). */
function TaxMapping({ value, onChange, error, helperText, disabled }) {
  const rows = Array.isArray(value) ? value : [];
  const set = (index, key, id) => onChange('tax_map_ids', rows.map((row, i) => (i === index ? { ...row, [key]: idOf(id) } : row)));
  return (
    <Box>
      <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700, color: 'var(--color-primary)', mb: 0.5 }}>Tax Mapping</Typography>
      <Typography sx={{ fontSize: 'var(--font-sm)', color: error ? 'var(--danger-text)' : 'var(--text-secondary)', mb: 1 }}>
        {helperText || 'Several rows with the same product tax apply several taxes. Taxes that are not listed stay as they are.'}
      </Typography>
      <Table size="small" sx={{ border: '1px solid var(--border-color)' }}>
        <TableHead sx={{ bgcolor: 'var(--bg-app)' }}>
          <TableRow>
            <TableCell sx={headCellSx}>Tax on Product</TableCell>
            <TableCell sx={headCellSx}>Tax to Apply</TableCell>
            <TableCell sx={{ width: 40 }} />
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={row.id || `new-${index}`}>
              <TableCell sx={cellSx}>
                <Many2oneField inline model="account_tax" placeholder="Tax" value={row.tax_src_id || ''} disabled={disabled}
                  domain={[['type_tax_use', '!=', 'none']]} onChange={(id) => set(index, 'tax_src_id', id)} />
              </TableCell>
              <TableCell sx={cellSx}>
                <Many2oneField inline model="account_tax" placeholder="No tax" value={row.tax_dest_id || ''} disabled={disabled}
                  domain={[['type_tax_use', '!=', 'none']]} onChange={(id) => set(index, 'tax_dest_id', id)} />
              </TableCell>
              <TableCell sx={cellSx}>
                <IconButton size="small" disabled={disabled} onClick={() => onChange('tax_map_ids', rows.filter((_, i) => i !== index))}>
                  <DeleteOutline sx={{ fontSize: 18 }} />
                </IconButton>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Button size="small" sx={{ ...actionSx, mt: 0.5 }} disabled={disabled} startIcon={<AddOutlined sx={{ fontSize: 18 }} />}
        onClick={() => onChange('tax_map_ids', [...rows, { tax_src_id: null, tax_dest_id: null }])}>
        Add a mapping
      </Button>
    </Box>
  );
}

export function FiscalPositions() {
  const load = useCallback(() => fiscalPositionService.getAll(), []);
  return (
    <SimpleScreen
      title="Fiscal Positions"
      breadcrumb="Fiscal Positions"
      section="Accounting"
      afterChange={noop}
      load={load}
      listConfig={{
        title: 'Fiscal Positions', registryModel: 'account_fiscal_position', primaryKey: 'id', createButtonText: 'New Fiscal Position',
        subtitle: 'Which taxes replace the taxes of the products, by customer or vendor',
        searchFilters: ACTIVE_FILTERS,
        columns: [
          { field: 'sequence', headerName: 'Sequence', width: 100, sortable: true },
          { field: 'name', headerName: 'Fiscal Position', flex: 1, sortable: true },
          { field: 'auto_apply', headerName: 'Automatic', width: 110, type: 'boolean' },
          { field: 'scope_label', headerName: 'Applies To', flex: 1 },
          { field: 'mapping_count', headerName: 'Mappings', width: 100, align: 'right' },
          { field: 'active', headerName: 'Active', width: 80, type: 'boolean' },
        ],
      }}
      formConfig={() => ({
        title: 'Fiscal Positions', registryModel: 'account_fiscal_position', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Fiscal Position', type: 'text', required: true, cols: 2 },
          { name: 'sequence', label: 'Sequence', type: 'number', default: 10, cols: 2, helperText: 'The first automatic one that matches is used' },
          { name: 'auto_apply', label: 'Detect Automatically', type: 'boolean', cols: 3 },
          {
            name: 'applies_to', label: 'Applies To', type: 'selection', options: options(SCOPES), default: 'country', cols: 3,
            invisible: (form) => !form.auto_apply,
          },
          {
            name: 'country_id', label: 'Country', type: 'many2one', relation: { model: 'country' }, cols: 3,
            invisible: (form) => !form.auto_apply, helperText: "Empty: the company's country",
          },
          { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 3 },
          { name: 'tax_map_ids', label: 'Tax Mapping', type: 'custom', default: [], cols: 1, render: (props) => <TaxMapping {...props} /> },
          { name: 'note', label: 'Note', type: 'textarea', rows: 2, cols: 1 },
        ],
      })}
      decorate={(position) => ({
        ...position, mapping_count: position.tax_map_ids?.length || 0,
        scope_label: position.auto_apply ? labelOf(SCOPES, position.applies_to) : 'Chosen by hand',
      })}
      toPayload={(form) => ({
        name: form.name?.trim(), sequence: Number(form.sequence) || 0, auto_apply: Boolean(form.auto_apply),
        applies_to: form.applies_to || 'country', country_id: idOf(form.country_id), active: Boolean(form.active), note: form.note?.trim() || null,
        tax_map_ids: (form.tax_map_ids || []).filter((row) => row.tax_src_id)
          .map(({ id, tax_src_id, tax_dest_id }) => ({ ...(id ? { id } : {}), tax_src_id, tax_dest_id: tax_dest_id || null })),
      })}
      create={fiscalPositionService.create}
      update={fiscalPositionService.update}
      remove={fiscalPositionService.delete}
    />
  );
}

// ---------------------------------------------------------------- payment terms
export function PaymentTerms() {
  const load = useCallback(() => paymentTermService.getAll(), []);
  return (
    <SimpleScreen
      title="Payment Terms"
      breadcrumb="Payment Terms"
      section="Accounting"
      afterChange={noop}
      load={load}
      listConfig={{
        title: 'Payment Terms', registryModel: 'account_payment_term', primaryKey: 'id', createButtonText: 'New Payment Term',
        subtitle: 'When invoices and bills are due',
        columns: [
          { field: 'name', headerName: 'Payment Term', flex: 1, sortable: true },
          { field: 'days', headerName: 'Days', width: 100, sortable: true, align: 'right' },
          { field: 'end_of_month', headerName: 'End of Month', width: 130, type: 'boolean' },
          { field: 'active', headerName: 'Active', width: 90, type: 'boolean' },
        ],
      }}
      formConfig={() => ({
        title: 'Payment Terms', registryModel: 'account_payment_term', primaryKey: 'id',
        formFields: [
          { name: 'name', label: 'Payment Term', type: 'text', required: true, cols: 2 },
          { name: 'days', label: 'Days after the Invoice Date', type: 'number', default: 0, cols: 2 },
          { name: 'end_of_month', label: 'Due at the End of that Month', type: 'boolean', cols: 2 },
          { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 2 },
        ],
      })}
      decorate={(term) => term}
      toPayload={(form) => ({
        name: form.name?.trim(), days: Number(form.days) || 0, end_of_month: Boolean(form.end_of_month), active: Boolean(form.active),
      })}
      create={paymentTermService.create}
      update={paymentTermService.update}
      remove={paymentTermService.delete}
    />
  );
}

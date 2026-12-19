import { SimpleScreen } from './StockConfiguration';
import { orderpointService } from '../../services/resources/stockService';
import { useCompany } from '../../context/CompanyContext';
import { fmtQty } from './stockShared';

/**
 * Inventory > Configuration > Reordering Rules (backend api/stock.py, services/stock/orderpoint.py): keep a
 * product between a minimum and a maximum in a warehouse. The manufacturing planning reads them (Manufacturing >
 * Replenishment Planning) and suggests what to make or buy; nothing is ordered automatically.
 */
const noop = () => {};
const qty = (value) => (value === '' || value === null || value === undefined ? undefined : String(value));

export default function ReorderingRules() {
  const { activeCompanyId } = useCompany();
  const companyDomain = activeCompanyId ? [['company_id', '=', activeCompanyId]] : [];
  return (
    <SimpleScreen
      title="Reordering Rules" breadcrumb="Reordering Rules" afterChange={noop}
      server={{ model: 'stock_warehouse_orderpoint', domain: [['active', '=', true], ...companyDomain],
        sortFields: { product_name: 'product_id', warehouse_name: 'warehouse_id' } }}
      listConfig={{
        title: 'Reordering Rules', registryModel: 'stock_warehouse_orderpoint', primaryKey: 'id', createButtonText: 'New',
        subtitle: 'Stock to keep per product and warehouse, read by the replenishment planning',
        columns: [
          { field: 'product_name', headerName: 'Product', flex: 1.4, sortable: true },
          { field: 'warehouse_name', headerName: 'Warehouse', flex: 1, sortable: true },
          { field: 'min_label', headerName: 'Minimum', width: 100 },
          { field: 'max_label', headerName: 'Maximum', width: 100 },
          { field: 'multiple_label', headerName: 'Multiple', width: 100 },
          { field: 'lead_days', headerName: 'Lead Days', width: 100 },
          { field: 'vendor_name', headerName: 'Vendor', flex: 1 },
        ],
      }}
      formConfig={(existing) => ({
        title: 'Reordering Rules', registryModel: 'stock_warehouse_orderpoint', primaryKey: 'id',
        formFields: [
          { name: 'product_id', label: 'Product', type: 'many2one', required: true, readOnly: existing, cols: 2,
            relation: { model: 'product', domain: [['product_type', '=', 'stockable']] } },
          { name: 'warehouse_id', label: 'Warehouse (empty: the first of the company)', type: 'many2one', readOnly: existing,
            cols: 2, relation: { model: 'warehouse', domain: companyDomain } },
          { name: 'location_id', label: 'Location (empty: the warehouse stock)', type: 'many2one', cols: 2,
            relation: { model: 'location', domain: [['usage', '=', 'internal'], ...companyDomain] } },
          { name: 'vendor_id', label: 'Vendor (empty: the last one)', type: 'many2one', cols: 2, relation: { model: 'partner' } },
          { name: 'product_min_qty', label: 'Minimum', type: 'number', default: 0, cols: 4 },
          { name: 'product_max_qty', label: 'Maximum (order up to)', type: 'number', default: 0, cols: 4 },
          { name: 'qty_multiple', label: 'Multiple', type: 'number', default: 1, cols: 4 },
          { name: 'lead_days', label: 'Lead time (days)', type: 'number', default: 0, cols: 4 },
          { name: 'snoozed_until', label: 'Snoozed until', type: 'date', cols: 4 },
        ],
      })}
      decorate={(r) => ({
        ...r,
        product_name: r.product_id__display || '',
        warehouse_name: r.warehouse_id__display || '',
        vendor_name: r.vendor_id__display || '',
        min_label: fmtQty(r.product_min_qty), max_label: fmtQty(r.product_max_qty), multiple_label: fmtQty(r.qty_multiple),
      })}
      fetchRecord={orderpointService.getById}
      toPayload={(form, existing) => {
        const payload = {
          location_id: form.location_id ? Number(form.location_id) : undefined,
          vendor_id: form.vendor_id ? Number(form.vendor_id) : null,
          product_min_qty: qty(form.product_min_qty), product_max_qty: qty(form.product_max_qty),
          qty_multiple: qty(form.qty_multiple), lead_days: form.lead_days === '' || form.lead_days == null ? undefined : Number(form.lead_days),
          snoozed_until: form.snoozed_until || null,
        };
        if (!existing) {
          payload.product_id = Number(form.product_id);
          if (form.warehouse_id) payload.warehouse_id = Number(form.warehouse_id);
        }
        return payload;
      }}
      create={orderpointService.create}
      update={orderpointService.update}
      remove={orderpointService.delete}
    />
  );
}

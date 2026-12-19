import { useMemo, useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { UniversalDataView, DynamicFormView } from '../../common';
import { productService } from '../../../services/resources/productService';
import { MODEL_METADATA } from '../../../config/modelMetadata';
import { useAuth } from '../../../context/AuthContext';

/**
 * Product Master Component
 * 
 * Configured with dynamic model metadata:
 * - Foreign Keys (many2one): categ_id (Product Category), uom_id (UOM)
 * - Enum / Selection: product_type ('stockable', 'consumable', 'service')
 * - Booleans: is_sellable, is_purchasable
 * - Invoicing: invoice_policy / bill_policy, and with the Accounting application the default taxes of the active company
 */
export const productConfig = {
  title: 'Products',
  subtitle: 'Master catalog of inventory items, sale products, retail pricing and specifications',
  formDescription: 'Configure product master identifiers, category classification, pricing schedules and stock units.',
  primaryKey: 'id',
  createButtonText: 'New Product',
  model: 'product',
  columns: [
    { field: 'id', headerName: 'ID', width: 80, sortable: true },
    { field: 'name', headerName: 'Product Name', flex: 1, sortable: true },
    { field: 'code', headerName: 'Product Code / SKU', width: 160, sortable: true },
    { field: 'product_type', headerName: 'Product Type', width: 140 },
    {
      field: 'sales_price',
      headerName: 'Sales Price',
      width: 140,
      sortable: true,
      type: 'currency',
    },
  ],
  formFields: MODEL_METADATA.product.fields,
};

// One page at a time from the server (POST /records/product/search).
const SERVER = { model: 'product', service: productService };

export default function Product() {
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVER);
  const [listError, setListError] = useState(null);

  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();
  // Fields of an application that is not installed (field.application) are not shown.
  const { isInstalled } = useAuth();
  const accounting = isInstalled('accounting');
  const manufacturing = isInstalled('manufacturing');
  const config = useMemo(() => ({
    ...productConfig, model: undefined, registryModel: 'product', chatterModel: 'product',
    formFields: productConfig.formFields.filter((field) => (field.application !== 'accounting' || accounting)
      && (field.application !== 'manufacturing' || manufacturing)),
  }), [accounting, manufacturing]);

  // The list rows hold the listed columns only: the form loads the whole record.
  const handleOpenForm = async (record = null) => {
    setFormError(null);
    setFieldErrors({});
    let full = record;
    if (record?.id) {
      setFormLoading(true);
      full = await fetchRecord(record);
      setFormLoading(false);
      if (!full) return;
    }
    setSelectedRecord(full);
    setViewMode('form');
  };

  const handleBackToList = () => {
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('list');
  };

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});

    const pKey = productConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    const payload = {
      name: formData.name,
      code: formData.code,
      product_type: formData.product_type || 'stockable',
      categ_id: Number(formData.categ_id) || 1,
      uom_id: Number(formData.uom_id) || 1,
      sales_price: formData.sales_price ? Number(formData.sales_price) : 0,
      is_sellable: Boolean(formData.is_sellable),
      is_purchasable: Boolean(formData.is_purchasable),
      sales_description: formData.sales_description || '',
      purchase_description: formData.purchase_description || '',
      uom_po_id: formData.uom_po_id ? Number(formData.uom_po_id) : undefined,
      tracking: formData.tracking || undefined,
      barcode: formData.barcode?.trim() || undefined,
      weight: formData.weight !== undefined && formData.weight !== '' ? Number(formData.weight) : undefined,
      volume: formData.volume !== undefined && formData.volume !== '' ? Number(formData.volume) : undefined,
    };

    // Landed cost fields only mean something on a purchasable service (the server refuses them elsewhere).
    const landed = payload.product_type === 'service' && payload.is_purchasable && Boolean(formData.is_landed_cost);
    payload.is_landed_cost = landed;
    payload.landed_cost_split_method = landed ? formData.landed_cost_split_method || null : null;
    payload.landed_cost_type = landed ? formData.landed_cost_type || null : null;
    if (formData.invoice_policy) payload.invoice_policy = formData.invoice_policy;
    if (formData.bill_policy) payload.bill_policy = formData.bill_policy;
    if (manufacturing) {
      payload.mrp_product_role = formData.mrp_product_role || 'none';
      payload.can_manufacture = Boolean(formData.can_manufacture);
      payload.can_subcontract = Boolean(formData.can_subcontract);
      payload.produce_delay_days = formData.produce_delay_days === '' || formData.produce_delay_days == null ? 0 : Math.trunc(Number(formData.produce_delay_days));
      payload.production_uom_id = formData.production_uom_id ? Number(formData.production_uom_id) : null;
    }
    if (accounting) {
      // a new product with none chosen takes the default taxes of the company
      ['sales_tax_ids', 'purchase_tax_ids'].forEach((field) => {
        if (isExisting || formData[field]?.length) payload[field] = formData[field] || [];
      });
    }

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await productService.update(selectedRecord[pKey], payload);
      } else {
        savedRecord = await productService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save product record.');
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this product?')) return;
    try {
      await productService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete product.');
    }
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'Master' },
    { label: 'Product', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `Product #${selectedRecord[productConfig.primaryKey]}`) : 'New Product',
    });
  }

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={config}
        initialData={selectedRecord}
        records={data}
        onNavigateRecord={(rec) => handleOpenForm(rec)}
        onNew={() => handleOpenForm(null)}
        loading={formLoading}
        error={formError}
        fieldErrors={fieldErrors}
        onSave={handleSave}
        onBack={handleBackToList}
      />
    );
  }

  return (
    <UniversalDataView
      config={productConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      loading={formLoading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onDeleteClick={handleDelete}
      breadcrumbs={breadcrumbs}
    />
  );
}

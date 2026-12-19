import { useMemo, useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { productCategoryService } from '../../../services/resources/productService';
import { MODEL_METADATA } from '../../../config/modelMetadata';

/**
 * ProductCategory Master Component
 * 
 * Configured with dynamic model metadata:
 * - Foreign Keys (many2one): parent_id (Self-referencing Category)
 * - Endpoints: GET /product-category/view/all, POST /product-category/create, PATCH /product-category/update/{id}, DELETE /product-category/delete/{id}
 * - Inventory Valuation and Costing Method: fields of the category for the active company; products take them.
 *   Only a changed value is sent (an inherited one stays inherited); a costing change revalues the stock on hand.
 */
export const productCategoryConfig = {
  title: 'Product Categories',
  primaryKey: 'id',
  createButtonText: 'New Category',
  model: 'productCategory',
  columns: [
    { field: 'id', headerName: 'ID', width: 80, sortable: true },
    { field: 'name', headerName: 'Category Name', flex: 1, sortable: true },
    { field: 'parent_id__display', headerName: 'Parent Category', width: 200, sortable: false },
  ],
  formFields: MODEL_METADATA.productCategory.fields,
};

/** The reason is asked once a valuation field differs from the loaded record. */
const changedValuation = (data, record) => Boolean(record?.id) && (
  (data.property_cost_method || '') !== (record.property_cost_method || '')
  || (data.property_valuation || '') !== (record.property_valuation || ''));
// The form's own fields (not reloaded from the metadata service, so the reason field can depend on the record);
// chatter and record registry stay on product_category.
const formConfigFor = (record) => ({
  ...productCategoryConfig,
  model: null,
  chatterModel: 'product_category',
  formFields: productCategoryConfig.formFields.map((field) => (field.name !== 'valuation_reason' ? field
    : { ...field, invisible: (data) => !changedValuation(data, record) })),
});

// One page at a time from the server (POST /records/product_category/search).
const SERVER = { model: 'product_category', service: productCategoryService };

export default function ProductCategory() {
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVER);
  const [listError, setListError] = useState(null);

  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();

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

    const pKey = productCategoryConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    const payload = {
      name: formData.name?.trim(),
      parent_id: formData.parent_id ? Number(formData.parent_id) : undefined,
    };
    // Only what the user changed: an inherited value stays inherited.
    if (formData.property_valuation && formData.property_valuation !== selectedRecord?.property_valuation) {
      payload.property_valuation = formData.property_valuation;
    }
    if (formData.property_cost_method && formData.property_cost_method !== selectedRecord?.property_cost_method) {
      payload.property_cost_method = formData.property_cost_method;
    }
    if (payload.property_valuation || payload.property_cost_method) {
      payload.valuation_reason = formData.valuation_reason?.trim() || undefined;
    }

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await productCategoryService.update(selectedRecord[pKey], payload);
      } else {
        savedRecord = await productCategoryService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord({ ...nextRecord, valuation_reason: '' });
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save product category.');
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this category?')) return;
    try {
      await productCategoryService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete category.');
    }
  };

  const formConfig = useMemo(() => formConfigFor(selectedRecord), [selectedRecord]);

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'Master' },
    { label: 'Product Category', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `Category #${selectedRecord[productCategoryConfig.primaryKey]}`) : 'New Category',
    });
  }

  if (viewMode === 'form') {
    return (
      <DynamicFormView
        config={formConfig}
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
    <DynamicListView
      config={productCategoryConfig}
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


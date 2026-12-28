import { useState, useEffect, useRef } from 'react';
import { registryModelOf } from './common/useFacetSearch';
import { Grid } from '@mui/material';
import FormField from './common/FormField';
import { LoadingState } from './common/ui';
import FormView from './common/FormView';
import { toChatterModel } from '../services/chatterService';
import useUnsavedWarning from '../navigation/useUnsavedWarning';
import { metadataService } from '../services/metadataService';
import { useCompany } from '../context/CompanyContext';

/** A value as text, to see whether it changed (lists of records by their content). */
const comparable = (value) => (typeof value === 'object' ? JSON.stringify(value) : String(value).trim());

// "Countries" -> "Country": the record title of a form whose config gives only the list title.
const singularTitle = (title = '') => {
  if (/ies$/i.test(title)) return title.replace(/ies$/i, 'y');
  if (/(ss|us|x|ch|sh)es$/i.test(title)) return title.slice(0, -2);
  return /[^su]s$/i.test(title) ? title.slice(0, -1) : title;
};

/**
 * DynamicFormView
 *
 * The form of any table described by metadata (config.formFields, or the model's fields from the
 * backend), on the standard FormView: header with New, breadcrumb, Save/Discard (when changed) and
 * record navigation, then the fields and the chatter. New records default company_id to the
 * active company. A form with both a Company and a Currency field takes the company's currency (on a new
 * record, and whenever the company changes).
 *
 * Field options beyond FormField's: invisible(formData) hides a field; type 'custom' renders
 * field.render({ value, formData, onChange(name, value), setValues({...}), error, helperText, disabled }).
 * children: shown below the fields.
 */
export default function DynamicFormView({
  config,
  initialData = null,
  records = [],
  onNavigateRecord,
  onNew,
  loading = false,
  error = null,
  fieldErrors = {},
  onSave,
  onBack,
  statusBarSlot = null,
  children = null, // shown below the fields (e.g. a history table)
}) {
  const {
    title,
    recordTitle, // one record, when it is not the title without its last letter (Taxes)
    formFields: initialFormFields = [],
    primaryKey = 'id',
    model = null,
  } = config;

  const isEditMode = Boolean(initialData && initialData[primaryKey]);
  const { activeCompanyId, companies = [] } = useCompany() || {};

  // Dynamic fields array
  const [formFields, setFormFields] = useState(initialFormFields);
  const [loadingMetadata, setLoadingMetadata] = useState(false);

  // Form data state and dirty tracking
  const [formData, setFormData] = useState({});
  const [isDirty, setIsDirty] = useState(false);
  const initialValuesRef = useRef({});
  useUnsavedWarning(isDirty);

  // Chatter: reload the timeline each time a save finishes (field changes are logged on save).
  const [savedCount, setSavedCount] = useState(0);
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !loading) setSavedCount((count) => count + 1);
    wasSaving.current = loading;
  }, [loading]);

  // Record Navigation Indices
  const currentIndex = isEditMode && records.length > 0
    ? records.findIndex((r) => r[primaryKey] === initialData[primaryKey])
    : -1;

  useEffect(() => {
    let isMounted = true;
    if (model) {
      setLoadingMetadata(true);
      metadataService
        .getModelMetadata(model)
        .then((meta) => {
          if (isMounted && meta?.fields?.length > 0) {
            setFormFields(meta.fields);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (isMounted) setLoadingMetadata(false);
        });
    } else {
      setFormFields(initialFormFields);
    }
    return () => {
      isMounted = false;
    };
  }, [model, initialFormFields]);

  const hasCompanyCurrency = formFields.some((f) => f.name === 'company_id')
    && formFields.some((f) => f.name === 'currency_id');
  const companyCurrency = (companyId) => companies.find((c) => Number(c.id) === Number(companyId))?.currency_id || '';

  useEffect(() => {
    const vals = {};
    formFields.forEach((field) => {
      if (initialData && initialData[field.name] !== undefined && initialData[field.name] !== null) {
        vals[field.name] = initialData[field.name];
      } else if (field.name === 'company_id' && !isEditMode && activeCompanyId) {
        vals[field.name] = activeCompanyId;
      } else if (field.default !== undefined) {
        vals[field.name] = field.default;
      } else if (field.defaultValue !== undefined) {
        vals[field.name] = field.defaultValue;
      } else if (field.type === 'boolean') {
        vals[field.name] = false;
      } else {
        vals[field.name] = '';
      }
    });

    if (isEditMode) {
      vals[primaryKey] = initialData[primaryKey];
    } else if (hasCompanyCurrency && !vals.currency_id && vals.company_id) {
      vals.currency_id = companyCurrency(vals.company_id) || '';
    }
    setFormData(vals);
    initialValuesRef.current = { ...vals };
    setIsDirty(false);
  }, [initialData, formFields, isEditMode, activeCompanyId, primaryKey, companies]); // eslint-disable-line react-hooks/exhaustive-deps

  // Several fields at once (a custom field may set more than its own, e.g. a schedule picker).
  const handleChanges = (changes) => {
    setFormData((current) => {
      const newFormData = { ...current, ...changes };
      // Check if form has unsaved modifications compared to initial values
      const dirty = Object.keys(newFormData).some((key) => {
        const initialVal = initialValuesRef.current[key] ?? '';
        const currentVal = newFormData[key] ?? '';
        return comparable(initialVal) !== comparable(currentVal);
      });
      setIsDirty(dirty);
      return newFormData;
    });
  };

  // The currency follows the company: a new company brings its own currency.
  const handleChange = (name, value) => {
    if (name === 'company_id' && hasCompanyCurrency && Number(value) !== Number(formData.company_id)) {
      const currencyId = companyCurrency(value);
      if (currencyId) return handleChanges({ company_id: value, currency_id: currencyId });
    }
    return handleChanges({ [name]: value });
  };

  const getGridSpan = (cols) => {
    if (cols === 1) return { xs: 12 };
    if (cols === 2) return { xs: 12, sm: 6 };
    if (cols === 3) return { xs: 12, sm: 6, md: 4 };
    return { xs: 12, md: 6 };
  };

  const handleSubmit = () => {
    // The form only becomes "clean" when the save succeeds: the parent then passes the saved
    // record as initialData, which resets the form below. A failed save stays dirty, so the
    // user can correct it and save again.
    onSave?.(formData);
  };

  const handleDiscard = () => {
    setFormData({ ...initialValuesRef.current });
    setIsDirty(false);
  };

  // Compute record display name without any 'Edit' prefix
  const recordName = isEditMode
    ? formData.name || formData.display_name || formData.title || formData.code || `${recordTitle || singularTitle(title) || 'Record'} #${formData[primaryKey]}`
    : `New ${recordTitle || singularTitle(title) || 'Record'}`;

  return (
    <FormView
      parentLabel={title || 'Records'}
      onBack={onBack}
      recordName={recordName}
      onNew={onNew}
      records={records}
      currentIndex={currentIndex}
      onNavigateRecord={onNavigateRecord}
      isDirty={isDirty}
      saving={loading}
      onSave={handleSubmit}
      onDiscard={handleDiscard}
      error={error}
      extraRightSlot={statusBarSlot}
      record={isEditMode ? initialData : null}
      model={registryModelOf(config)}
      chatter={isEditMode ? {
        model: config.chatterModel || toChatterModel(model),
        recordId: initialData[primaryKey],
        refreshKey: savedCount,
      } : null}
    >
      {loadingMetadata ? (
        <LoadingState label="Loading model form metadata..." />
      ) : (
        <Grid container spacing={2.5}>
          {formFields.map((field) => {
            if (field.invisible?.(formData)) return null;
            const span = getGridSpan(field.cols || field.colSpan || 2);
            const hasError = Boolean(fieldErrors[field.name]);
            const helperText = fieldErrors[field.name] || field.helperText;

            if (field.type === 'custom') {
              return (
                <Grid item {...span} key={field.name}>
                  {field.render({
                    value: formData[field.name], formData, onChange: handleChange, setValues: handleChanges,
                    error: hasError, helperText, fieldErrors, disabled: loading || field.readOnly,
                  })}
                </Grid>
              );
            }
            return (
              <Grid item {...span} key={field.name}>
                <FormField
                  field={field}
                  value={formData[field.name]}
                  formData={formData}
                  onChange={handleChange}
                  error={hasError}
                  helperText={helperText}
                  disabled={loading}
                />
              </Grid>
            );
          })}
        </Grid>
      )}
      {children}
    </FormView>
  );
}

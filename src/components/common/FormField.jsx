import { useState, useEffect, useMemo } from 'react';
import {
  TextField,
  MenuItem,
  FormControlLabel,
  Switch,
  Box,
} from '@mui/material';
import { relationCacheService } from '../../services/relationCacheService';
import Many2oneField from './Many2oneField';
import Many2manyField from './Many2manyField';
import { FormSection } from './ui';
import AccessGroupsField from './AccessGroupsField';
import ReadOnlyRelation from './ReadOnlyRelation';
import { formatDateTime } from '../../utils/dateTime';
import { modelForEndpoint } from '../../config/relationModels';

/**
 * FormField Component
 * Input field supporting many2one, selection, boolean, number, textarea, and date.
 * Also:
 *   type 'section'   a heading that starts a group of fields (use cols: 1 for a full row)
 *   type 'password'  masked input, never pre-filled; field.placeholder explains "blank = keep"
 *   readOnly: true   shown, not editable (e.g. status written by the server); with type 'datetime'
 *                    the timestamp is shown in the user's time zone
 */
const parentValueOf = (formData, dependsOn) => (dependsOn?.field ? formData[dependsOn.field] : null);

export default function FormField({
  field,
  value,
  formData = {},
  onChange,
  error = false,
  helperText = '',
  disabled = false,
}) {
  const {
    name,
    label,
    type = 'text',
    required = false,
    rows = 2,
    relation,
    depends_on,
    options: rawOptions = [],
  } = field;

  const [relationRecords, setRelationRecords] = useState([]);
  const [loadingRelation, setLoadingRelation] = useState(false);

  // Relations are searched on the server as you type (POST /records/{model}/name_search): nothing is
  // loaded up front. The table comes from relation.model, or from the list endpoint (relationModels.js).
  const serverModel = (type === 'many2one' || type === 'many2many')
    ? (relation?.model || modelForEndpoint(relation?.endpoint))
    : null;
  const serverSearch = Boolean(serverModel);
  // relation.domain: a fixed filter (e.g. [['type', '=', 'storable']]); depends_on adds the parent's value
  const parentFilter = serverSearch && depends_on && parentValueOf(formData, depends_on)
    ? [[depends_on.filter_field || depends_on.field, '=', parentValueOf(formData, depends_on)]]
    : [];
  const fixedFilter = serverSearch && Array.isArray(relation?.domain) ? relation.domain : [];
  const serverDomain = parentFilter.length || fixedFilter.length ? [...fixedFilter, ...parentFilter] : undefined;

  useEffect(() => {
    let isMounted = true;
    if ((type === 'many2one' || type === 'many2many') && relation?.endpoint && !serverSearch) {
      setLoadingRelation(true);
      relationCacheService
        .getRelationRecords(relation.endpoint)
        .then((records) => {
          if (isMounted) {
            setRelationRecords(records);
            setLoadingRelation(false);
          }
        })
        .catch(() => {
          if (isMounted) setLoadingRelation(false);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [type, relation?.endpoint, serverSearch]);

  const parentValue = depends_on?.field ? formData[depends_on.field] : null;
  const isParentSelected = !depends_on || (parentValue !== undefined && parentValue !== '' && parentValue !== null);

  const filteredRelationRecords = useMemo(() => {
    if (!depends_on) {
      return relationRecords;
    }
    if (!parentValue) {
      return [];
    }
    const filterKey = depends_on.filter_field || depends_on.field;
    return relationRecords.filter((rec) => {
      const recVal = rec[filterKey];
      return String(recVal) === String(parentValue);
    });
  }, [relationRecords, depends_on, parentValue]);

  const dropdownOptions = useMemo(() => {
    if (type === 'many2one' || type === 'many2many') {
      const valField = relation?.value_field || 'id';
      const lblField = relation?.label_field || 'name';
      return filteredRelationRecords.map((rec) => ({
        value: rec[valField],
        label: rec[lblField] || `ID ${rec[valField]}`,
      }));
    }

    if (type === 'selection') {
      return rawOptions.map((opt) =>
        typeof opt === 'object' ? opt : { value: opt, label: String(opt).replace(/_/g, ' ') }
      );
    }

    return [];
  }, [type, relation, filteredRelationRecords, rawOptions]);

  // 0a. Section heading (not an input)
  if (type === 'section') {
    return <FormSection title={label} />;
  }

  // 0b. Read-only value (written by the server, e.g. last fetch status)
  if (field.readOnly) {
    // a relation searched on the server: its name, not its id
    if (type === 'many2one' && serverModel) {
      return <ReadOnlyRelation model={serverModel} value={value} label={label} helperText={helperText} />;
    }
    let shown = value;
    if (type === 'datetime') shown = formatDateTime(value, '—');
    else if (type === 'selection') shown = dropdownOptions.find((o) => String(o.value) === String(value))?.label ?? value;
    return (
      <TextField
        fullWidth
        size="small"
        label={label}
        value={shown === undefined || shown === null || shown === '' ? '—' : String(shown)}
        multiline={type === 'textarea'}
        minRows={type === 'textarea' ? rows : undefined}
        helperText={helperText}
        InputProps={{ readOnly: true, sx: { bgcolor: 'var(--bg-app)' } }}
      />
    );
  }

  // 0c. Password: masked, never shows a saved value (the API never returns it)
  if (type === 'password') {
    return (
      <TextField
        fullWidth
        size="small"
        type="password"
        label={label}
        value={value || ''}
        placeholder={field.placeholder}
        autoComplete="new-password"
        onChange={(e) => onChange(name, e.target.value)}
        required={required}
        disabled={disabled}
        error={error}
        helperText={helperText}
      />
    );
  }

  // 1. Relational Many2One: searchable (type to filter), like every many2one in the app
  if (type === 'many2one') {
    const waitingForParent = Boolean(depends_on) && !isParentSelected;
    const parentHint = waitingForParent
      ? `Select ${depends_on.field.replace('_id', '').replace('_', ' ')} first`
      : '';

    return (
      <Many2oneField
        label={label}
        value={value}
        options={dropdownOptions}
        model={serverModel || undefined}
        domain={serverDomain}
        onChange={(id) => onChange(name, id === '' ? '' : Number(id))}
        required={required}
        disabled={disabled || waitingForParent}
        error={error}
        helperText={parentHint || helperText}
        loading={loadingRelation}
      />
    );
  }

  // 1b. Relational Many2Many: search and pick, selected records shown as badges (value: array of ids)
  if (type === 'many2many') {
    return (
      <Many2manyField
        label={label}
        value={value}
        options={dropdownOptions}
        model={serverModel || undefined}
        domain={serverDomain}
        onChange={(ids) => onChange(name, ids.map(Number))}
        required={required}
        disabled={disabled}
        error={error}
        helperText={helperText}
        loading={loadingRelation}
      />
    );
  }

  // 1c. A user's groups, like Odoo's Access Rights tab (value: array of group ids)
  if (type === 'access_groups') {
    return <AccessGroupsField value={value || []} onChange={(groupIds) => onChange(name, groupIds)} disabled={disabled} />;
  }

  // 2a. Long selection lists (e.g. time zones): search and pick, like a many2one
  if (type === 'selection' && field.searchable) {
    return (
      <Many2oneField
        label={label}
        value={value}
        options={dropdownOptions}
        onChange={(picked) => onChange(name, picked)}
        required={required}
        disabled={disabled}
        error={error}
        helperText={helperText}
      />
    );
  }

  // 2. Selection / Enum Dropdown
  if (type === 'selection') {
    return (
      <TextField
        select
        fullWidth
        size="small"
        label={label}
        value={value !== undefined && value !== null ? value : ''}
        onChange={(e) => onChange(name, e.target.value)}
        required={required}
        disabled={disabled}
        error={error}
        helperText={helperText}
      >
        <MenuItem value="">
          <em>-- Select {label} --</em>
        </MenuItem>
        {dropdownOptions.map((opt) => (
          <MenuItem key={opt.value} value={opt.value}>
            {opt.label}
          </MenuItem>
        ))}
      </TextField>
    );
  }

  // 3. Boolean Switch
  if (type === 'boolean') {
    return (
      <Box sx={{ display: 'flex', alignItems: 'flex-end', height: '100%' }}>
        <FormControlLabel
          sx={{ minHeight: 40, ml: -0.75 }}
          control={
            <Switch
              size="small"
              checked={Boolean(value)}
              onChange={(e) => onChange(name, e.target.checked)}
              disabled={disabled}
            />
          }
          label={label}
        />
      </Box>
    );
  }

  // 4. Textarea
  if (type === 'textarea') {
    return (
      <TextField
        fullWidth
        multiline
        rows={rows}
        size="small"
        label={label}
        value={value !== undefined && value !== null ? value : ''}
        onChange={(e) => onChange(name, e.target.value)}
        required={required}
        disabled={disabled}
        error={error}
        helperText={helperText}
      />
    );
  }

  // 5. Date Field
  if (type === 'date') {
    return (
      <TextField
        fullWidth
        size="small"
        type="date"
        label={label}
        value={value !== undefined && value !== null ? value : ''}
        onChange={(e) => onChange(name, e.target.value)}
        required={required}
        disabled={disabled}
        error={error}
        helperText={helperText}
      />
    );
  }

  // 6. Number Field
  if (type === 'number') {
    return (
      <TextField
        fullWidth
        size="small"
        type="number"
        label={label}
        value={value !== undefined && value !== null ? value : ''}
        onChange={(e) => {
          const val = e.target.value;
          onChange(name, val === '' ? '' : Number(val));
        }}
        required={required}
        disabled={disabled}
        error={error}
        helperText={helperText}
      />
    );
  }

  // 7. Standard Text Field
  return (
    <TextField
      fullWidth
      size="small"
      label={label}
      value={value !== undefined && value !== null ? value : ''}
      onChange={(e) => onChange(name, e.target.value)}
      required={required}
      disabled={disabled}
      error={error}
      helperText={helperText}
    />
  );
}

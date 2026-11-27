import { useMemo } from 'react';
import { Autocomplete, Chip, CircularProgress, TextField } from '@mui/material';
import { rankedFilter } from './Many2oneField';

// Odoo-like tag colours: each record keeps the same colour (picked from its id).
const BADGE_COLORS = [
  { bg: '#E0E7FF', fg: '#3730A3' }, { bg: '#DCFCE7', fg: '#166534' }, { bg: '#FEF3C7', fg: '#92400E' },
  { bg: '#FCE7F3', fg: '#9D174D' }, { bg: '#E0F2FE', fg: '#075985' }, { bg: '#EDE9FE', fg: '#5B21B6' },
  { bg: '#FFEDD5', fg: '#9A3412' }, { bg: '#CCFBF1', fg: '#115E59' },
];
const badgeColor = (value) => BADGE_COLORS[Math.abs(Number(value) || String(value).length) % BADGE_COLORS.length];

/**
 * Many2manyField
 *
 * Odoo-style input for a field that holds several records of another table: type to search,
 * pick matches, and each selection shows as a coloured badge with ✕ to remove it. Already
 * selected records are left out of the suggestions. Backspace in the empty input removes the last.
 *
 * Props
 *   options   [{ value, label }]  value = the record id
 *   value     array of selected ids
 *   onChange  (ids) => void
 */
export default function Many2manyField({
  label,
  value,
  onChange,
  options = [],
  required = false,
  disabled = false,
  error = false,
  helperText,
  placeholder = 'Search…',
  loading = false,
  noOptionsText = 'No matches',
  limit = 100,
  fontSize = '0.75rem',
}) {
  const filterOptions = useMemo(() => rankedFilter(limit), [limit]);
  const selected = useMemo(() => {
    const ids = Array.isArray(value) ? value : [];
    // Keep ids that are not loaded (yet) visible instead of silently dropping them.
    return ids.map((id) => options.find((o) => String(o.value) === String(id)) || { value: id, label: `#${id}` });
  }, [options, value]);

  return (
    <Autocomplete
      multiple
      fullWidth
      size="small"
      options={options}
      value={selected}
      onChange={(_, items) => onChange(items.map((item) => item.value))}
      getOptionLabel={(option) => option?.label ?? ''}
      isOptionEqualToValue={(option, current) => String(option.value) === String(current.value)}
      filterOptions={filterOptions}
      filterSelectedOptions
      disableCloseOnSelect
      disabled={disabled}
      loading={loading}
      loadingText="Loading…"
      noOptionsText={noOptionsText}
      ListboxProps={{ style: { fontSize } }}
      renderOption={(props, option) => {
        const { key, ...rest } = props;
        return (
          <li key={`${key}-${option.value}`} {...rest}>
            {option.label}
          </li>
        );
      }}
      renderTags={(items, getTagProps) =>
        items.map((item, index) => {
          const { key, ...tagProps } = getTagProps({ index });
          const color = badgeColor(item.value);
          return (
            <Chip
              key={`${key}-${item.value}`}
              {...tagProps}
              label={item.label}
              size="small"
              sx={{
                height: 20,
                fontSize: '0.6875rem',
                fontWeight: 600,
                bgcolor: color.bg,
                color: color.fg,
                borderRadius: '10px',
                '& .MuiChip-deleteIcon': { fontSize: 14, color: color.fg, opacity: 0.6, '&:hover': { opacity: 1, color: color.fg } },
              }}
            />
          );
        })
      }
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={selected.length ? '' : placeholder}
          required={required && selected.length === 0}
          error={error}
          helperText={helperText}
          InputLabelProps={{ ...params.InputLabelProps, sx: { fontSize } }}
          InputProps={{
            ...params.InputProps,
            sx: { fontSize, ...(params.InputProps.sx || {}) },
            endAdornment: (
              <>
                {loading ? <CircularProgress size={14} sx={{ color: 'text.secondary' }} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
}

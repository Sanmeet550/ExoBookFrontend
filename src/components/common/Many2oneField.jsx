import { useMemo } from 'react';
import { Autocomplete, CircularProgress, TextField } from '@mui/material';

const normalize = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Best matches first: labels that start with the typed text ("Indi" → India), then labels with a
 * word that starts with it, then labels that contain it anywhere. Accents are ignored.
 */
export const rankedFilter = (limit) => (options, { inputValue }) => {
  const query = normalize(inputValue).trim();
  if (!query) return options.slice(0, limit);
  const starts = [];
  const wordStarts = [];
  const contains = [];
  for (const option of options) {
    const text = normalize(option.label);
    if (text.startsWith(query)) starts.push(option);
    else if (text.includes(` ${query}`) || text.includes(`(${query}`)) wordStarts.push(option);
    else if (text.includes(query)) contains.push(option);
  }
  return [...starts, ...wordStarts, ...contains].slice(0, limit);
};

/**
 * Many2oneField
 *
 * The standard input for a field that points to one record of another table (a foreign key):
 * type to search, pick a match, ✕ to clear. Used by FormField (type 'many2one') and the custom forms.
 *
 * Props
 *   options   [{ value, label }]  value = the record id, label = what is shown and searched
 *   value     the selected id ('' or null when empty)
 *   onChange  (id) => void         receives '' when cleared
 *   limit     matches listed while typing (default 100), so long lists such as states stay fast
 *   inline    true inside a line table (one2many lines): no box and no label, underlined like the
 *             line's other cells (the standard look of a many2one in a line)
 *   variant / InputProps           passed to the text field
 */
export default function Many2oneField({
  label,
  value,
  onChange,
  options = [],
  required = false,
  disabled = false,
  error = false,
  helperText,
  placeholder,
  loading = false,
  noOptionsText = 'No matches',
  limit = 100,
  fontSize = '0.75rem',
  variant = 'outlined',
  inline = false,
  InputProps: extraInputProps = {},
  sx,
}) {
  const filterOptions = useMemo(() => rankedFilter(limit), [limit]);
  const selected = useMemo(
    () => (value === '' || value === null || value === undefined
      ? null
      : options.find((option) => String(option.value) === String(value)) || null),
    [options, value]
  );

  return (
    <Autocomplete
      fullWidth
      size="small"
      options={options}
      value={selected}
      onChange={(_, option) => onChange(option ? option.value : '')}
      getOptionLabel={(option) => option?.label ?? ''}
      isOptionEqualToValue={(option, current) => String(option.value) === String(current.value)}
      filterOptions={filterOptions}
      disabled={disabled}
      loading={loading}
      loadingText="Loading…"
      noOptionsText={noOptionsText}
      sx={sx}
      ListboxProps={{ style: { fontSize } }}
      renderOption={(props, option) => {
        const { key, ...rest } = props;  // records can share a label: key by id
        return (
          <li key={`${key}-${option.value}`} {...rest}>
            {option.label}
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          variant={inline ? 'standard' : variant}
          label={inline ? undefined : label}
          placeholder={placeholder}
          required={required}
          error={error}
          helperText={helperText}
          InputLabelProps={{ ...params.InputLabelProps, sx: { fontSize } }}
          InputProps={{
            ...params.InputProps,
            ...extraInputProps,
            sx: { fontSize, ...(extraInputProps.sx || {}) },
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

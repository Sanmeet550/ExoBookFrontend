import { useEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete, Chip, CircularProgress, TextField } from '@mui/material';
import { rankedFilter } from './Many2oneField';
import { searchService } from '../../services/searchService';

const SUGGESTIONS = 8;
const TYPING_PAUSE_MS = 250;

// Odoo-like tag colours: each record keeps the same colour (picked from its id).
const BADGE_COLORS = [
  { bg: 'var(--color-primary-soft)', fg: '#3730A3' }, { bg: 'var(--success-soft)', fg: 'var(--success-text)' }, { bg: 'var(--warning-soft)', fg: 'var(--warning-text)' },
  { bg: '#FCE7F3', fg: '#9D174D' }, { bg: 'var(--info-soft)', fg: 'var(--info-text)' }, { bg: '#EDE9FE', fg: '#5B21B6' },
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
 *
 * Server mode (any table): give `model` instead of `options`: suggestions come from the server as you
 * type (POST /records/{model}/name_search, 8 at a time), names of the selected ids are fetched.
 *   domain    extra filter for the suggestions
 *   inline    true inside a line table: no box and no label, like the line's other cells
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
  fontSize = 'var(--font-base)',
  model,
  domain,
  inline = false,
}) {
  const remote = Boolean(model);
  const [remoteOptions, setRemoteOptions] = useState([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  const [names, setNames] = useState({}); // id -> name of selected records (server mode)
  const latest = useRef(0);
  const domainKey = JSON.stringify(domain || []);

  const ids = useMemo(() => (Array.isArray(value) ? value : []), [value]);
  const idsKey = ids.join(',');

  useEffect(() => {
    if (!remote || !ids.length) return undefined;
    let alive = true;
    searchService.names(model, ids).then((cache) => {
      if (alive) setNames(Object.fromEntries(ids.map((id) => [id, cache.get(id)])));
    }).catch(() => {});
    return () => { alive = false; };
  }, [remote, model, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!remote || !open) return undefined;
    const ticket = ++latest.current;
    setRemoteLoading(true);
    const timer = setTimeout(() => {
      searchService.nameSearch(model, input, SUGGESTIONS + ids.length, domain || [])
        .then((rows) => {
          if (ticket === latest.current) setRemoteOptions(rows.map((row) => ({ value: row.id, label: row.display_name })));
        })
        .catch(() => { if (ticket === latest.current) setRemoteOptions([]); })
        .finally(() => { if (ticket === latest.current) setRemoteLoading(false); });
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [remote, model, input, open, domainKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const shownOptions = remote ? remoteOptions : options;
  const filterOptions = useMemo(
    () => (remote ? (items) => items.slice(0, SUGGESTIONS) : rankedFilter(limit)),
    [remote, limit],
  );
  const selected = useMemo(() => ids.map((id) => {
    const known = shownOptions.find((o) => String(o.value) === String(id));
    if (known) return known;
    if (remote && names[id]) return { value: id, label: names[id] };
    // Keep ids that are not loaded (yet) visible instead of silently dropping them.
    return { value: id, label: `#${id}` };
  }), [shownOptions, ids, names, remote]);
  const busy = loading || (remote && remoteLoading);

  return (
    <Autocomplete
      multiple
      fullWidth
      size="small"
      options={shownOptions}
      value={selected}
      onChange={(_, items) => {
        if (remote) setNames((current) => ({ ...current, ...Object.fromEntries(items.map((i) => [i.value, i.label])) }));
        onChange(items.map((item) => item.value));
      }}
      open={remote ? open : undefined}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      inputValue={remote ? input : undefined}
      onInputChange={remote ? (_, text, reason) => { if (reason !== 'reset') setInput(text); } : undefined}
      getOptionLabel={(option) => option?.label ?? ''}
      isOptionEqualToValue={(option, current) => String(option.value) === String(current.value)}
      filterOptions={filterOptions}
      filterSelectedOptions
      disableCloseOnSelect
      disabled={disabled}
      loading={busy}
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
                height: 24,
                fontSize: 'var(--font-sm)',
                fontWeight: 600,
                bgcolor: color.bg,
                color: color.fg,
                borderRadius: 'var(--radius-lg)',
                '& .MuiChip-deleteIcon': { fontSize: 16, color: color.fg, opacity: 0.6, '&:hover': { opacity: 1, color: color.fg } },
              }}
            />
          );
        })
      }
      renderInput={(params) => (
        <TextField
          {...params}
          variant={inline ? 'standard' : 'outlined'}
          label={inline ? undefined : label}
          placeholder={selected.length ? '' : placeholder}
          required={required && selected.length === 0}
          error={error}
          helperText={helperText}
          InputLabelProps={{ ...params.InputLabelProps, sx: { fontSize: 'var(--font-sm)' } }}
          InputProps={{
            ...params.InputProps,
            ...(inline ? { disableUnderline: true } : {}),
            sx: { fontSize, ...(params.InputProps.sx || {}) },
            endAdornment: (
              <>
                {busy ? <CircularProgress size={14} sx={{ color: 'text.secondary' }} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
}

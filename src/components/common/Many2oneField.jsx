import { useEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete, CircularProgress, TextField } from '@mui/material';
import { searchService } from '../../services/searchService';
import SearchMoreDialog from './SearchMoreDialog';

const SUGGESTIONS = 8;           // records suggested while typing (Odoo shows 8)
const TYPING_PAUSE_MS = 250;     // wait this long after the last key before asking the server
const SEARCH_MORE = '__search_more__';
const QUICK_CREATE = '__quick_create__';
const CREATE_EDIT = '__create_edit__';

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
 *   onChange  (id, option) => void receives '' (and null) when cleared
 *   limit     matches listed while typing (default 100), so long lists such as states stay fast
 *   inline    true inside a line table (one2many lines): no box and no label, underlined like the
 *             line's other cells (the standard look of a many2one in a line)
 *   variant / InputProps           passed to the text field
 *
 * Server mode (big tables such as contacts): give `model` instead of `options`
 *   model         the related table, e.g. 'res_partner': suggestions come from the server as you type
 *                 (POST /records/{model}/name_search), 8 at a time, best matches first, then "Search More…"
 *   domain        extra filter for the suggestions, e.g. [['is_customer', '=', true]]
 *   selectedLabel name of the selected record when the caller already has it (else it is fetched)
 *
 * Quick create (Odoo's 'Create "..."' in a many2one), server mode only:
 *   onQuickCreate  async (typedName) => ({ value, label })   creates the record from the typed name
 *   onCreateEdit   (typedName) => void                       opens the caller's fuller form ("Create and edit…");
 *                                                            the caller then calls onChange with the new record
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
  fontSize = 'var(--font-base)',
  variant = 'outlined',
  inline = false,
  InputProps: extraInputProps = {},
  sx,
  model,
  domain,
  selectedLabel,
  onQuickCreate,
  onCreateEdit,
}) {
  const remote = Boolean(model);
  const filterOptions = useMemo(() => (remote ? (list) => list : rankedFilter(limit)), [remote, limit]);
  const domainKey = JSON.stringify(domain || []);

  // --- server mode: suggestions for the typed text, and the selected record's name -----------------
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const [fetchedLabel, setFetchedLabel] = useState(null);
  const [searchMoreOpen, setSearchMoreOpen] = useState(false);
  const [searchMoreText, setSearchMoreText] = useState('');
  const request = useRef(0);

  useEffect(() => {
    if (!remote || !open) return undefined;
    const id = ++request.current;            // answers to older searches are ignored
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const rows = await searchService.nameSearch(model, typed.trim(), SUGGESTIONS + 1, domain || []);
        if (id !== request.current) return;
        setHasMore(rows.length > SUGGESTIONS);
        setSuggestions(rows.slice(0, SUGGESTIONS).map((row) => ({ value: row.id, label: row.display_name })));
      } catch {
        if (id === request.current) { setSuggestions([]); setHasMore(false); }
      } finally {
        if (id === request.current) setSearching(false);
      }
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [remote, open, model, typed, domainKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const empty = value === '' || value === null || value === undefined;
  useEffect(() => {
    // the selected record is usually not among the suggestions: show its name all the same
    if (!remote || empty || selectedLabel) return undefined;
    let cancelled = false;
    setFetchedLabel(null);
    searchService.names(model, [Number(value)])
      .then((names) => { if (!cancelled) setFetchedLabel(names.get(Number(value)) ?? `#${value}`); })
      .catch(() => { if (!cancelled) setFetchedLabel(`#${value}`); });
    return () => { cancelled = true; };
  }, [remote, model, value, empty, selectedLabel]);

  const selected = useMemo(() => {
    if (empty) return null;
    if (remote) return { value, label: selectedLabel || fetchedLabel || '' };
    return options.find((option) => String(option.value) === String(value)) || null;
  }, [empty, remote, value, selectedLabel, fetchedLabel, options]);

  const typedName = typed.trim();
  const exact = suggestions.some((option) => normalize(option.label) === normalize(typedName));
  const creating = [];
  if (remote && typedName && !exact && onQuickCreate) creating.push({ value: QUICK_CREATE, label: `Create "${typedName}"` });
  if (remote && (onCreateEdit && (typedName || !suggestions.length))) creating.push({ value: CREATE_EDIT, label: 'Create and edit…' });
  const shownOptions = remote
    ? [...suggestions, ...(hasMore ? [{ value: SEARCH_MORE, label: 'Search More…' }] : []), ...creating]
    : options;
  const [creatingNow, setCreatingNow] = useState(false);

  const pick = async (option) => {
    if (option?.value === QUICK_CREATE) {
      setCreatingNow(true);
      try {
        const created = await onQuickCreate(typedName);
        if (created) { setFetchedLabel(created.label); onChange(created.value, created); }
      } finally {
        setCreatingNow(false);
      }
      return;
    }
    if (option?.value === CREATE_EDIT) {
      onCreateEdit(typedName);
      return;
    }
    if (option?.value === SEARCH_MORE) {
      setSearchMoreText(typed); // the dialog starts with what was typed
      setSearchMoreOpen(true);
      return;
    }
    if (remote && option) setFetchedLabel(option.label);
    onChange(option ? option.value : '', option || null); // the option too, for its label
  };

  const field = (
    <Autocomplete
      fullWidth
      size="small"
      options={shownOptions}
      value={selected}
      onChange={(_, option) => pick(option)}
      open={remote ? open : undefined}
      onOpen={remote ? () => setOpen(true) : undefined}
      onClose={remote ? () => { setOpen(false); setTyped(''); } : undefined}
      onInputChange={remote ? (_, text, reason) => { if (reason === 'input') setTyped(text); } : undefined}
      getOptionLabel={(option) => option?.label ?? ''}
      isOptionEqualToValue={(option, current) => String(option.value) === String(current.value)}
      filterOptions={filterOptions}
      disabled={disabled || creatingNow}
      loading={loading || (remote && searching && suggestions.length === 0)}
      loadingText="Loading…"
      noOptionsText={noOptionsText}
      sx={sx}
      ListboxProps={{ style: { fontSize } }}
      renderOption={(props, option) => {
        const { key, ...rest } = props;  // records can share a label: key by id
        const more = [SEARCH_MORE, QUICK_CREATE, CREATE_EDIT].includes(option.value);
        return (
          <li
            key={`${key}-${option.value}`}
            {...rest}
            style={more ? { color: 'var(--color-primary)', fontWeight: 600, borderTop: option.value === CREATE_EDIT ? undefined : '1px solid var(--border-color)' } : undefined}
          >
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
          InputLabelProps={{ ...params.InputLabelProps, sx: { fontSize: 'var(--font-sm)' } }}
          InputProps={{
            ...params.InputProps,
            ...extraInputProps,
            sx: { fontSize, ...(extraInputProps.sx || {}) },
            endAdornment: (
              <>
                {loading || creatingNow || (remote && searching) ? <CircularProgress size={14} sx={{ color: 'text.secondary' }} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );

  if (!remote) return field;
  return (
    <>
      {field}
      <SearchMoreDialog
        open={searchMoreOpen}
        model={model}
        domain={domain || []}
        title={label || 'Records'}
        initialText={searchMoreText}
        onClose={() => setSearchMoreOpen(false)}
        onSelect={(option) => { setSearchMoreOpen(false); pick(option); }}
      />
    </>
  );
}

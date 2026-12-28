import { useRef, useState } from 'react';
import {
  Box, Chip, ClickAwayListener, Divider, IconButton, InputBase, MenuItem, Paper, Popper, Tooltip, Typography,
} from '@mui/material';
import {
  ArrowDropDown as ArrowDropDownIcon, Check as CheckIcon, FilterAlt as FilterIcon, Layers as GroupIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import CustomFilterDialog from './CustomFilterDialog';

const TYPE_HINTS = { many2one: 'link', many2many: 'tags', selection: 'choice', number: 'number', text: 'text' };

const sectionTitle = { px: 2, pt: 1, pb: 0.5, fontSize: 'var(--font-sm)', fontWeight: 700, color: 'var(--text-secondary)' };
const chipSx = { height: 24, fontSize: 'var(--font-xs)', '& .MuiChip-deleteIcon': { fontSize: 16 } };

/** Text of a facet chip. */
const facetLabel = (facet) => {
  if (facet.kind === 'filters') return facet.items.map((item) => item.label).join(' or ');
  if (facet.kind === 'custom' || facet.kind === 'groupby') return facet.label;
  return (
    <span>
      <strong>{facet.label}</strong>: {facet.values.join(' or ')}
    </span>
  );
};

/**
 * SearchFacets
 *
 * Odoo-style search bar:
 * 1. Click the empty bar: the model's fields are listed. Pick one, type the value, press Enter.
 * 2. Type a value first, then pick "Search <Field> for: <value>" (Enter takes the highlighted line).
 * 3. The filter toggle at the end opens Filters (ready-made filters and "Add Custom Filter":
 *    field / operator / value) and Group By (lists only).
 * Each filter becomes a chip. Backspace in the empty box removes the chosen field, then the last
 * chip; Escape closes the list. Props come from useFacetSearch().searchProps.
 */
export default function SearchFacets({
  fields = [],
  facets = [],
  onAdd,
  onRemove,
  placeholder = 'Search...',
  filterFields = [],
  presetFilters = [],
  onTogglePreset,
  onAddCustomFilter,
  groupFields = [],
  customGroupFields = [],
  groupBy = [],
  onGroupBy,
  valueOptions,
  needNames,
  allowGroupBy = true,
}) {
  const anchorRef = useRef(null);
  const inputRef = useRef(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const activePresets = new Set((facets.find((facet) => facet.kind === 'filters')?.items || []).map((item) => item.key));
  const showGroupBy = allowGroupBy && groupFields.length > 0 && Boolean(onGroupBy);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [pendingField, setPendingField] = useState(null); // field picked from the list, waiting for a value
  const [highlight, setHighlight] = useState(0);
  const term = text.trim();

  // What the dropdown shows: the field picker (empty box), "Search X for: value" lines, or nothing.
  const mode = !focused || fields.length === 0 ? null : pendingField ? null : term ? 'search' : 'pick';
  const options = mode ? fields : [];

  const reset = () => {
    setText('');
    setPendingField(null);
    setHighlight(0);
  };

  const addFilter = (field) => {
    if (!term) return;
    onAdd(field, term);
    reset();
  };

  const pickField = (field) => {
    setPendingField(field);
    setHighlight(0);
    inputRef.current?.focus();
  };

  const choose = (field) => (mode === 'pick' ? pickField(field) : addFilter(field));

  const handleKeyDown = (event) => {
    if (event.key === 'Backspace' && !text) {
      if (pendingField) setPendingField(null);
      else if (facets.length > 0) onRemove(facets.length - 1);
      return;
    }
    if (event.key === 'Escape') {
      reset();
      inputRef.current?.blur();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (pendingField) addFilter(pendingField);
      else if (options.length > 0) choose(options[Math.min(highlight, options.length - 1)]);
      return;
    }
    if (options.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((h) => (h + 1) % options.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((h) => (h - 1 + options.length) % options.length);
    }
  };

  return (
    <Box sx={{ width: '100%' }}>
      <Box
        ref={anchorRef}
        onMouseDown={(e) => {
          if (e.target !== inputRef.current) e.preventDefault(); // keep focus in the input
          inputRef.current?.focus();
        }}
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 0.5,
          minHeight: 40,
          px: 1.25,
          py: 0.25,
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          boxShadow: focused ? 'var(--shadow-focus)' : 'none',
          bgcolor: 'var(--bg-card)',
          border: '1px solid',
          borderColor: focused ? 'var(--color-primary)' : 'var(--border-strong)',
          borderRadius: 'var(--radius-md)',
          cursor: 'text',
        }}
      >
        <SearchIcon sx={{ color: 'var(--text-muted)', fontSize: 18 }} />
        {facets.map((facet, index) => {
          if (facet.kind === 'groupby' && !allowGroupBy) return null; // views without Group By (kanban) ignore it
          const tone = facet.kind === 'groupby'
            ? { bg: 'var(--info-soft)', fg: 'var(--info-text)' }
            : facet.kind ? { bg: 'var(--warning-soft)', fg: 'var(--warning-text)' } : { bg: 'var(--color-primary-soft)', fg: 'var(--color-primary)' };
          return (
            <Chip
              // eslint-disable-next-line react/no-array-index-key
              key={`${facet.kind || 'search'}-${facet.field || ''}-${index}`}
              size="small"
              onDelete={() => onRemove(index)}
              icon={facet.kind === 'groupby' ? <GroupIcon /> : facet.kind ? <FilterIcon /> : undefined}
              label={facetLabel(facet)}
              sx={{
                ...chipSx,
                maxWidth: 420,
                bgcolor: tone.bg,
                color: tone.fg,
                '& .MuiChip-icon': { fontSize: 16, ml: 0.5, color: tone.fg },
              }}
            />
          );
        })}
        {pendingField && (
          <Chip
            size="small"
            label={<strong>{pendingField.label}:</strong>}
            onDelete={() => setPendingField(null)}
            sx={{ height: 24, fontSize: 'var(--font-xs)', bgcolor: 'var(--color-primary)', color: 'var(--text-inverse)', '& .MuiChip-deleteIcon': { fontSize: 16, color: 'rgba(255,255,255,0.7)' } }}
          />
        )}
        <InputBase
          inputRef={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setHighlight(0);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setHighlight(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={pendingField ? `Type a ${pendingField.label} and press Enter` : facets.length ? '' : placeholder}
          inputProps={{ 'aria-label': 'search' }}
          sx={{ flex: 1, minWidth: facets.length || pendingField ? 60 : 120 }}
        />
        <Tooltip title={showGroupBy ? 'Filters and Group By' : 'Filters'}>
          <IconButton
            size="small"
            aria-label="Filters"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setPanelOpen((value) => !value);
            }}
            sx={{ p: 0.5, ml: 'auto', color: panelOpen ? 'var(--color-primary)' : 'var(--text-secondary)' }}
          >
            <FilterIcon sx={{ fontSize: 18 }} />
            <ArrowDropDownIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      </Box>
      <Popper open={options.length > 0} anchorEl={anchorRef.current} placement="bottom-start" style={{ zIndex: 1300 }}>
        <Paper sx={{ mt: 0.5, minWidth: anchorRef.current?.offsetWidth, maxHeight: 320, overflowY: 'auto', borderRadius: 'var(--radius-md)', pb: 0.75, '& .MuiMenuItem-root': { mx: 0.75 }, border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-lg)' }}>
          {mode === 'pick' && (
            <Typography sx={{ px: 2, pt: 1, pb: 0.5, fontSize: 'var(--font-xs)', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'none', letterSpacing: 'normal' }}>
              Filter by field
            </Typography>
          )}
          {options.map((field, index) => (
            <MenuItem
              key={field.name}
              selected={index === highlight}
              onMouseEnter={() => setHighlight(index)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(field)}
              sx={{ py: 1, display: 'flex', justifyContent: 'space-between', gap: 2 }}
            >
              {mode === 'pick' ? (
                <>
                  <span>{field.label}</span>
                  <Typography component="span" sx={{ fontSize: 'var(--font-2xs)', color: 'var(--text-muted)' }}>
                    {TYPE_HINTS[field.type] || field.type}
                  </Typography>
                </>
              ) : (
                <Typography component="span" sx={{ fontSize: 'inherit' }}>
                  Search <strong>{field.label}</strong> for: <em>{term}</em>
                </Typography>
              )}
            </MenuItem>
          ))}
        </Paper>
      </Popper>

      <Popper open={panelOpen} anchorEl={anchorRef.current} placement="bottom-end" style={{ zIndex: 1300 }}>
        <ClickAwayListener onClickAway={() => setPanelOpen(false)}>
          <Paper sx={{ mt: 0.5, display: 'flex', flexWrap: { xs: 'wrap', sm: 'nowrap' }, maxWidth: 'calc(100vw - 32px)', borderRadius: 'var(--radius-md)', '& .MuiMenuItem-root': { mx: 0.75 }, border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-lg)', maxHeight: 420, overflow: 'auto' }}>
            <Box sx={{ minWidth: 220, py: 0.5, overflowY: 'auto' }}>
              <Typography sx={sectionTitle}>
                <FilterIcon sx={{ fontSize: 14, verticalAlign: 'middle', mr: 0.5, color: 'var(--color-primary)' }} />
                Filters
              </Typography>
              {presetFilters.map((preset, index) => (
                <Box key={preset.key}>
                  {index > 0 && preset.group !== presetFilters[index - 1].group && <Divider sx={{ my: 0.5 }} />}
                  <MenuItem onClick={() => onTogglePreset?.(preset.key)} sx={{ py: 1, gap: 1 }}>
                    <CheckIcon sx={{ fontSize: 16, color: 'var(--color-primary)', visibility: activePresets.has(preset.key) ? 'visible' : 'hidden' }} />
                    {preset.label}
                  </MenuItem>
                </Box>
              ))}
              {presetFilters.length > 0 && <Divider sx={{ my: 0.5 }} />}
              <MenuItem
                onClick={() => {
                  setPanelOpen(false);
                  setCustomOpen(true);
                }}
                disabled={filterFields.length === 0}
                sx={{ py: 1, pl: 4.25, color: 'var(--color-primary)', fontWeight: 600 }}
              >
                Add Custom Filter
              </MenuItem>
            </Box>
            {showGroupBy && (
              <Box sx={{ minWidth: 200, py: 0.5, borderLeft: '1px solid var(--border-color)', overflowY: 'auto' }}>
                <Typography sx={sectionTitle}>
                  <GroupIcon sx={{ fontSize: 14, verticalAlign: 'middle', mr: 0.5, color: 'var(--color-primary)' }} />
                  Group By
                </Typography>
                {groupFields.map((field) => (
                  <MenuItem key={field.name} onClick={() => onGroupBy(field.name)} sx={{ py: 1, gap: 1 }}>
                    <CheckIcon sx={{ fontSize: 16, color: 'var(--color-primary)', visibility: groupBy.includes(field.name) ? 'visible' : 'hidden' }} />
                    {field.label}
                    {(field.type === 'date' || field.type === 'datetime') && (
                      <Typography component="span" sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)', ml: 'auto' }}>month</Typography>
                    )}
                  </MenuItem>
                ))}
                {customGroupFields.length > 0 && (
                  <>
                    <Divider sx={{ my: 0.5 }} />
                    {/* Odoo's "Add Custom Group": group by any field of the model */}
                    <Box sx={{ px: 1.5, py: 0.5 }}>
                      <select
                        aria-label="Add Custom Group"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) onGroupBy(e.target.value);
                        }}
                        style={{
                          width: '100%', fontSize: 'var(--font-sm)', padding: '7px 8px', color: 'var(--color-primary)', fontWeight: 600,
                          border: '1px solid var(--border-strong)', borderRadius: 6, background: 'var(--bg-card)', cursor: 'pointer',
                        }}
                      >
                        <option value="">Add Custom Group</option>
                        {customGroupFields.map((field) => (
                          <option key={field.name} value={field.name}>{field.label}</option>
                        ))}
                      </select>
                    </Box>
                  </>
                )}
              </Box>
            )}
          </Paper>
        </ClickAwayListener>
      </Popper>

      <CustomFilterDialog
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        fields={filterFields}
        valueOptions={valueOptions}
        needNames={needNames}
        onApply={(domain, label) => {
          onAddCustomFilter?.(domain, label);
          setCustomOpen(false);
        }}
      />
    </Box>
  );
}

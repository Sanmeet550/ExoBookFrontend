import { Box, Button, Checkbox, IconButton, MenuItem, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import Many2oneField from './Many2oneField';

const headSx = { fontSize: 'var(--font-sm)', fontWeight: 600, color: 'text.secondary', py: 1.25, px: 1, whiteSpace: 'nowrap' };
const cellSx = { fontSize: 'var(--font-base)', py: 0.5, px: 1, verticalAlign: 'middle' };
const inputSx = {
  '& .MuiInputBase-input': { fontSize: 'var(--font-base)', py: 0.5 },
  // no spin buttons: they hide the digits of a narrow quantity column
  '& input[type=number]': { MozAppearance: 'textfield' },
  '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': { WebkitAppearance: 'none', margin: 0 },
};
/** Narrowest useful width of a column without an explicit width (the table scrolls sideways below that). */
const MIN_WIDTH = { many2one: 160, text: 140, selection: 120, number: 80, checkbox: 50, custom: 100 };

/**
 * LineEditor: the generic editable one2many table (document lines), driven by column definitions.
 *
 * Props
 *   lines      [{ id?, ...values }]   existing lines keep their id (the server updates them); new lines have none
 *   onChange   (lines) => void        the whole new list (removing a line = leaving it out: the server deletes it)
 *   columns    [{ name, label, type, width, model, domain(line), options, readOnly(line), min, step, align,
 *                 render(line, setLine) }]
 *              type: 'many2one' (server search on `model`; the label comes from `${name}__label` or `labelOf`),
 *                    'number', 'text', 'selection' (options [{ value, label }]), 'checkbox', 'custom' (render)
 *   newLine    () => ({ ...defaults })  values of an added line
 *   addLabel   text of the add button ("Add a line")
 *   disabled   read-only table
 *   onPick     (line, column, option) => partial line   extra values when a many2one is picked (e.g. its unit)
 *   empty      text shown when there are no lines
 */
export default function LineEditor({
  lines = [], onChange, columns, newLine = () => ({}), addLabel = 'Add a line', disabled = false, onPick, empty,
}) {
  const update = (index, values) => onChange(lines.map((line, i) => (i === index ? { ...line, ...values } : line)));
  const remove = (index) => onChange(lines.filter((_, i) => i !== index));
  const add = () => onChange([...lines, { key: `new-${Date.now()}-${lines.length}`, ...newLine() }]);

  const cell = (line, index, column) => {
    const readOnly = disabled || (column.readOnly && column.readOnly(line));
    const value = line[column.name];
    const set = (v) => update(index, { [column.name]: v });
    switch (column.type) {
      case 'custom':
        return column.render(line, (values) => update(index, values), readOnly);
      case 'many2one':
        return (
          <Many2oneField
            inline
            value={value ?? ''}
            model={column.model}
            domain={typeof column.domain === 'function' ? column.domain(line) : column.domain}
            selectedLabel={line[`${column.name}__label`] || (column.labelOf ? column.labelOf(line) : undefined)}
            options={column.options || []}
            disabled={readOnly}
            onChange={(id, option) => update(index, {
              [column.name]: id === '' || id == null ? null : Number(id),
              [`${column.name}__label`]: option?.label || '',
              ...(onPick && id ? onPick(line, column, option) || {} : {}),
            })}
          />
        );
      case 'selection':
        return (
          <TextField select variant="standard" fullWidth value={value ?? ''} disabled={readOnly} sx={inputSx}
            onChange={(e) => set(e.target.value || null)}>
            {(column.options || []).map((o) => <MenuItem key={o.value} value={o.value} sx={{ fontSize: 'var(--font-base)' }}>{o.label}</MenuItem>)}
          </TextField>
        );
      case 'checkbox':
        return <Checkbox size="small" checked={Boolean(value)} disabled={readOnly} onChange={(e) => set(e.target.checked)} />;
      case 'number':
        return (
          <TextField variant="standard" type="number" fullWidth value={value ?? ''} disabled={readOnly} sx={inputSx}
            inputProps={{ min: column.min, step: column.step || 'any', style: { textAlign: 'right' } }}
            onChange={(e) => set(e.target.value)} />
        );
      default:
        return (
          <TextField variant="standard" fullWidth value={value ?? ''} disabled={readOnly} sx={inputSx}
            onChange={(e) => set(e.target.value)} />
        );
    }
  };

  return (
    <Box>
      <Box sx={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)' }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {columns.map((c) => (
              <TableCell key={c.name} sx={{
                ...headSx, width: c.width, minWidth: c.width || MIN_WIDTH[c.type] || 100,
                textAlign: c.type === 'number' ? 'right' : 'left',
              }}>{c.label}</TableCell>
            ))}
            {!disabled && <TableCell sx={{ ...headSx, width: 36 }} />}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line, index) => (
            <TableRow key={line.id || line.key || index} hover>
              {columns.map((c) => <TableCell key={c.name} sx={cellSx}>{cell(line, index, c)}</TableCell>)}
              {!disabled && (
                <TableCell sx={cellSx}>
                  <IconButton size="small" aria-label="Remove line" onClick={() => remove(index)}>
                    <DeleteOutlineIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                </TableCell>
              )}
            </TableRow>
          ))}
          {!lines.length && (
            <TableRow>
              <TableCell colSpan={columns.length + 1} sx={{ ...cellSx, color: 'text.secondary', py: 1.5 }}>
                <Typography sx={{ fontSize: 'var(--font-base)' }}>{empty || 'No lines yet.'}</Typography>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      </Box>
      {!disabled && (
        <Button size="small" startIcon={<AddIcon />} onClick={add} sx={{ mt: 1 }}>
          {addLabel}
        </Button>
      )}
    </Box>
  );
}

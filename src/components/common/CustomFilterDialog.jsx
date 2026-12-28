import { useEffect, useMemo, useState } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon, DeleteOutline as DeleteIcon } from '@mui/icons-material';
import Many2oneField from './Many2oneField';
import Many2manyField from './Many2manyField';
import { describeCondition, isConditionReady, NO_VALUE, operatorsFor } from './filterEngine';

const small = { fontSize: 'var(--font-base)' };
const blank = () => ({ field: '', operator: '', value: '', value2: '' });

/**
 * CustomFilterDialog: Odoo's "Add Custom Filter".
 *
 *   [Field ▾] [operator ▾] [value]   🗑
 *   + New condition        Match ( all / any ) of the conditions
 *
 * onApply(domain, label) receives { match, conditions } and a readable label for the facet chip.
 */
export default function CustomFilterDialog({ open, onClose, fields = [], valueOptions, needNames, onApply }) {
  const [conditions, setConditions] = useState([blank()]);
  const [match, setMatch] = useState('all');

  useEffect(() => {
    if (open) {
      setConditions([blank()]);
      setMatch('all');
    }
  }, [open]);

  const byName = useMemo(() => Object.fromEntries(fields.map((f) => [f.name, f])), [fields]);
  const fieldOptions = useMemo(() => fields.map((f) => ({ value: f.name, label: f.label })), [fields]);

  const update = (index, changes) => setConditions((list) => list.map((c, i) => (i === index ? { ...c, ...changes } : c)));

  const pickField = (index, name) => {
    const field = byName[name];
    needNames?.(field);
    const [firstOperator] = operatorsFor(field?.type)[0] || [];
    update(index, { field: name, operator: firstOperator || '', value: '', value2: '' });
  };

  const ready = conditions.length > 0 && conditions.every(isConditionReady);

  const apply = () => {
    const prepared = conditions.map((c) => {
      const field = byName[c.field];
      const numeric = field?.type === 'number';
      return {
        field: c.field,
        operator: c.operator,
        value: numeric && c.value !== '' ? Number(c.value) : c.value,
        value2: numeric && c.value2 !== '' ? Number(c.value2) : c.value2,
      };
    });
    const label = prepared
      .map((c) => {
        const field = byName[c.field];
        const options = valueOptions?.(field) || [];
        const nameOf = (v) => options.find((o) => String(o.value) === String(v))?.label ?? v;
        return describeCondition(c, field, nameOf);
      })
      .join(match === 'all' ? ' and ' : ' or ');
    onApply({ match, conditions: prepared }, label);
  };

  const valueInput = (condition, index) => {
    const field = byName[condition.field];
    if (!field || NO_VALUE.has(condition.operator)) return <Box sx={{ flex: 1 }} />;
    const type = field.type === 'datetime' ? 'date' : field.type;
    if (type === 'many2one' || type === 'many2many' || type === 'selection') {
      return (
        <Box sx={{ flex: 1, minWidth: 180 }}>
          <Many2manyField
            label="Values"
            value={Array.isArray(condition.value) ? condition.value : []}
            options={valueOptions?.(field) || []}
            onChange={(ids) => update(index, { value: ids })}
          />
        </Box>
      );
    }
    const inputType = type === 'number' ? 'number' : type === 'date' ? 'date' : 'text';
    const box = (key, label) => (
      <TextField
        size="small"
        type={inputType}
        label={label}
        value={condition[key] ?? ''}
        onChange={(e) => update(index, { [key]: e.target.value })}
        InputLabelProps={{ shrink: inputType === 'date' ? true : undefined, sx: small }}
        InputProps={{ sx: small }}
        sx={{ flex: 1, minWidth: 120 }}
      />
    );
    return condition.operator === 'between' ? (
      <Box sx={{ flex: 1, display: 'flex', gap: 1, alignItems: 'center' }}>
        {box('value', 'From')}
        <Typography sx={{ ...small, color: 'var(--text-secondary)' }}>and</Typography>
        {box('value2', 'To')}
      </Box>
    ) : box('value', 'Value');
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 700, color: 'var(--color-primary)' }}>Add Custom Filter</DialogTitle>
      <DialogContent dividers>
        {conditions.length > 1 && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
            <Typography sx={small}>Match</Typography>
            <TextField select size="small" value={match} onChange={(e) => setMatch(e.target.value)} InputProps={{ sx: small }}>
              <MenuItem value="all" sx={small}>all</MenuItem>
              <MenuItem value="any" sx={small}>any</MenuItem>
            </TextField>
            <Typography sx={small}>of the following conditions:</Typography>
          </Box>
        )}

        {conditions.map((condition, index) => {
          const field = byName[condition.field];
          return (
            // eslint-disable-next-line react/no-array-index-key
            <Box key={index} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 1.25 }}>
              <Box sx={{ width: 220, flexShrink: 0 }}>
                <Many2oneField
                  label="Field"
                  value={condition.field}
                  options={fieldOptions}
                  onChange={(name) => pickField(index, name)}
                />
              </Box>
              <TextField
                select
                size="small"
                label="Operator"
                value={condition.operator}
                onChange={(e) => update(index, { operator: e.target.value, value: Array.isArray(condition.value) ? condition.value : '', value2: '' })}
                disabled={!field}
                InputProps={{ sx: small }}
                InputLabelProps={{ sx: small }}
                sx={{ width: 170, flexShrink: 0 }}
              >
                {operatorsFor(field?.type).map(([op, label]) => (
                  <MenuItem key={op} value={op} sx={small}>{label}</MenuItem>
                ))}
              </TextField>
              {valueInput(condition, index)}
              <IconButton
                size="small"
                onClick={() => setConditions((list) => (list.length > 1 ? list.filter((_, i) => i !== index) : [blank()]))}
                sx={{ mt: 0.5, color: 'var(--text-muted)', '&:hover': { color: 'var(--danger-text)' } }}
              >
                <DeleteIcon sx={{ fontSize: 20 }} />
              </IconButton>
            </Box>
          );
        })}

        {/* A new condition only once every row has its field, operator and value. */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() => setConditions((list) => [...list, blank()])}
            disabled={!ready}
            sx={{ ...small, textTransform: 'none', color: 'var(--color-primary)' }}
          >
            New condition
          </Button>
          {!ready && (
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)' }}>
              Complete the condition above first.
            </Typography>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button onClick={onClose} sx={{ ...small, textTransform: 'none', color: 'var(--text-secondary)' }}>Discard</Button>
        <Button
          variant="contained"
          onClick={apply}
          disabled={!ready}
          sx={{ ...small, textTransform: 'none', bgcolor: 'var(--color-primary)', '&:hover': { bgcolor: 'var(--color-primary-dark)' } }}
        >
          Add
        </Button>
      </DialogActions>
    </Dialog>
  );
}

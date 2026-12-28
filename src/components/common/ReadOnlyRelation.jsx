import { useEffect, useState } from 'react';
import { TextField } from '@mui/material';
import { searchService } from '../../services/searchService';

/**
 * A read-only many2one field: the name of the linked record (GET /ir_model/names/{model}, cached), not its id.
 * Used by FormField when a relation field is read-only (e.g. the product of a confirmed manufacturing order).
 */
export default function ReadOnlyRelation({ model, value, label, helperText }) {
  const [name, setName] = useState('');
  const empty = value === '' || value === null || value === undefined;
  useEffect(() => {
    if (empty) { setName(''); return undefined; }
    let cancelled = false;
    searchService.names(model, [Number(value)])
      .then((names) => { if (!cancelled) setName(names.get(Number(value)) ?? `#${value}`); })
      .catch(() => { if (!cancelled) setName(`#${value}`); });
    return () => { cancelled = true; };
  }, [model, value, empty]);
  return (
    <TextField fullWidth size="small" label={label} value={empty ? '—' : name} helperText={helperText}
      InputProps={{ readOnly: true, sx: { fontSize: 'var(--font-sm)', bgcolor: 'var(--bg-app)' } }}
      InputLabelProps={{ shrink: true, sx: { fontSize: 'var(--font-sm)' } }} />
  );
}

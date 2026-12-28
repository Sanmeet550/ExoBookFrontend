import { useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link,
  Table, TableBody, TableCell, TableHead, TableRow, Typography,
} from '@mui/material';
import apiClient from '../../services/apiClient';

const small = { fontSize: 'var(--font-base)' };

/**
 * CRM > Leads > Import (CRM_ROADMAP.md point 9): a CSV file of leads. "Test" checks every row without saving;
 * "Import" saves the good rows and lists the others with their line number.
 */
export default function CrmImportDialog({ open, leadType = 'lead', onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const reset = () => { setFile(null); setResult(null); setError(null); };
  const close = () => { reset(); onClose(); };

  const downloadTemplate = () => apiClient.download('/crm/import/template', 'leads_import_template.csv')
    .catch((err) => setError(err.message));

  const run = async (dryRun) => {
    setBusy(true); setError(null); setResult(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('lead_type', leadType);
      form.append('skip_duplicates', String(skipDuplicates));
      form.append('dry_run', String(dryRun));
      const answer = await apiClient.upload('/crm/import', form);
      setResult(answer);
      if (!dryRun && answer.created) onImported?.();
    } catch (err) {
      setError(err.message || 'The import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : close} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 700 }}>Import {leadType === 'opportunity' ? 'Opportunities' : 'Leads'}</DialogTitle>
      <DialogContent>
        <Typography sx={{ ...small, color: 'var(--text-body)' }}>
          A CSV file whose first row names the columns: <b>name</b> (required), contact_name, partner_name (company),
          email, phone, expected_revenue, expected_closing_date (YYYY-MM-DD), street, city, zip, country, state, notes,
          source, medium, campaign, salesperson (login or name), sales_team, tags (separated by ;), priority (0-3), type.{' '}
          <Link component="button" onClick={downloadTemplate} sx={small}>Download a template</Link>
        </Typography>
        <Box sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button variant="outlined" component="label" size="small" sx={{ textTransform: 'none' }}>
            Choose file
            <input hidden type="file" accept=".csv,text/csv" onChange={(e) => { setFile(e.target.files?.[0] || null); setResult(null); }} />
          </Button>
          <Typography sx={small}>{file ? file.name : 'No file chosen'}</Typography>
        </Box>
        <FormControlLabel sx={{ mt: 1 }} control={<Checkbox size="small" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />}
          label={<Typography sx={small}>Skip rows whose email or phone is already on a lead</Typography>} />
        {error && <Alert severity="error" sx={{ mt: 1, ...small }}>{error}</Alert>}
        {result && (
          <Box sx={{ mt: 1 }}>
            <Alert severity={result.errors.length ? 'warning' : 'success'} sx={small}>
              {result.dry_run ? 'Test only (nothing saved): ' : ''}
              {result.created} {result.dry_run ? 'would be created' : 'created'}, {result.skipped} duplicates skipped,
              {' '}{result.errors.length} rows with errors.
              {result.ignored_columns?.length ? ` Columns ignored: ${result.ignored_columns.join(', ')}.` : ''}
            </Alert>
            {result.errors.length > 0 && (
              <Table size="small" sx={{ mt: 1 }}>
                <TableHead><TableRow>
                  {['Line', 'Column', 'Problem'].map((h) => <TableCell key={h} sx={{ ...small, fontWeight: 700 }}>{h}</TableCell>)}
                </TableRow></TableHead>
                <TableBody>
                  {result.errors.slice(0, 100).map((e) => (
                    <TableRow key={`${e.row}-${e.field}`}>
                      <TableCell sx={small}>{e.row}</TableCell>
                      <TableCell sx={small}>{e.field || '—'}</TableCell>
                      <TableCell sx={small}>{e.message}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={busy} sx={{ textTransform: 'none' }}>Close</Button>
        <Button onClick={() => run(true)} disabled={!file || busy} sx={{ textTransform: 'none' }}>Test</Button>
        <Button variant="contained" onClick={() => run(false)} disabled={!file || busy} sx={{ textTransform: 'none' }}>
          {busy ? 'Working…' : 'Import'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

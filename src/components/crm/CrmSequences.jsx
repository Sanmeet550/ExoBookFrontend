import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, Checkbox, FormControlLabel, IconButton, MenuItem, Table, TableBody, TableCell, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { Delete as DeleteIcon, ArrowUpward, ArrowDownward } from '@mui/icons-material';
import apiClient from '../../services/apiClient';
import { useNotify } from '../../context/NotificationContext';

/**
 * CRM > Settings > Sequences (CRM_ROADMAP.md point 18): steps that run one after another for each lead added
 * to the sequence (from the lead's Sequences button): send an email template, or schedule an activity, each a
 * number of days after the previous step. The scheduled action "CRM: Run Sequences" runs the due steps hourly.
 */
const small = { fontSize: 'var(--font-base)' };
const head = { fontSize: 'var(--font-sm)', fontWeight: 700, color: 'var(--text-body)' };
const emptyStep = { action: 'email', delay_days: 0, template_id: '', activity_type_id: '', summary: '' };

export default function CrmSequences() {
  const notify = useNotify();
  const [sequences, setSequences] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [types, setTypes] = useState([]);
  const [editing, setEditing] = useState(null); // {id?, name, active, steps}
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    apiClient.get('/crm_sequence/view/all?include_archived=true').then(setSequences).catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    load();
    apiClient.get('/mail_template/view/all').then(setTemplates).catch(() => {});
    apiClient.get('/activity_type/view/all').then(setTypes).catch(() => {});
  }, [load]);

  const open = (sequence) => {
    setError(null);
    setEditing(sequence
      ? { ...sequence, steps: sequence.steps.map((s) => ({ ...emptyStep, ...s, template_id: s.template_id || '', activity_type_id: s.activity_type_id || '', summary: s.summary || '' })) }
      : { name: '', active: true, steps: [{ ...emptyStep }] });
  };
  const setStep = (index, changes) => setEditing((e) => ({ ...e, steps: e.steps.map((s, i) => (i === index ? { ...s, ...changes } : s)) }));
  const move = (index, delta) => setEditing((e) => {
    const steps = [...e.steps];
    const [step] = steps.splice(index, 1);
    steps.splice(index + delta, 0, step);
    return { ...e, steps };
  });

  const save = async () => {
    setSaving(true); setError(null);
    const body = {
      name: editing.name.trim(), active: editing.active !== false,
      steps: editing.steps.map((s, i) => ({
        sequence: i, delay_days: Number(s.delay_days) || 0, action: s.action,
        template_id: s.action === 'email' && s.template_id ? Number(s.template_id) : null,
        activity_type_id: s.action === 'activity' && s.activity_type_id ? Number(s.activity_type_id) : null,
        summary: s.action === 'activity' ? (s.summary || null) : null,
      })),
    };
    try {
      if (editing.id) await apiClient.patch(`/crm_sequence/update/${editing.id}`, body);
      else await apiClient.post('/crm_sequence/create', body);
      notify.success('Sequence saved.');
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };
  const remove = async (sequence) => {
    if (!window.confirm(`Delete the sequence "${sequence.name}"? Leads in it stop.`)) return;
    try { await apiClient.delete(`/crm_sequence/delete/${sequence.id}`); load(); } catch (err) { setError(err.message); }
  };
  const runNow = async () => {
    try {
      const r = await apiClient.post('/crm_sequence/run', {});
      notify.success(`${r.done_steps} steps done, ${r.completed} completed, ${r.stopped} stopped.`);
    } catch (err) { setError(err.message); }
  };

  return (
    <Box sx={{ p: 2 }}>
      <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>CRM / Settings</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
        <Typography sx={{ fontSize: 'var(--font-2xl)', fontWeight: 700, flex: 1 }}>{editing ? (editing.name || 'New Sequence') : 'Sequences'}</Typography>
        {!editing && <Button size="small" onClick={runNow} sx={{ textTransform: 'none' }}>Run due steps now</Button>}
        {!editing && <Button size="small" variant="contained" onClick={() => open(null)} sx={{ textTransform: 'none' }}>New</Button>}
      </Box>
      {error && <Alert severity="error" sx={{ mb: 1, ...small }}>{error}</Alert>}

      {!editing && (
        <Card variant="outlined">
          <Table size="small">
            <TableHead><TableRow>
              {['Sequence', 'Steps', 'Active', ''].map((h) => <TableCell key={h} sx={head}>{h}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
              {sequences.length === 0 && <TableRow><TableCell colSpan={4} sx={small}>No sequence yet. A sequence sends emails / plans activities to a lead day after day.</TableCell></TableRow>}
              {sequences.map((s) => (
                <TableRow key={s.id} hover sx={{ cursor: 'pointer' }} onClick={() => open(s)}>
                  <TableCell sx={{ ...small, fontWeight: 600 }}>{s.name}</TableCell>
                  <TableCell sx={small}>
                    {s.steps.map((step) => `Day +${step.delay_days}: ${step.action === 'email' ? 'email' : 'activity'}`).join(' → ') || '—'}
                  </TableCell>
                  <TableCell sx={small}>{s.active ? 'Yes' : 'No'}</TableCell>
                  <TableCell sx={small} align="right">
                    <IconButton size="small" onClick={(e) => { e.stopPropagation(); remove(s); }}><DeleteIcon fontSize="small" /></IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {editing && (
        <Card variant="outlined" sx={{ p: 2 }}>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <TextField size="small" label="Sequence Name" value={editing.name} sx={{ width: 360 }}
              onChange={(e) => setEditing((x) => ({ ...x, name: e.target.value }))} inputProps={{ style: small }} InputLabelProps={{ style: small }} />
            <FormControlLabel control={<Checkbox size="small" checked={editing.active !== false} onChange={(e) => setEditing((x) => ({ ...x, active: e.target.checked }))} />}
              label={<Typography sx={small}>Active</Typography>} />
          </Box>
          <Table size="small" sx={{ mt: 2 }}>
            <TableHead><TableRow>
              {['#', 'Days after previous step', 'Action', 'Email template / Activity', 'Activity summary', ''].map((h) => <TableCell key={h} sx={head}>{h}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
              {editing.steps.map((step, i) => (
                <TableRow key={i}>
                  <TableCell sx={small}>{i + 1}</TableCell>
                  <TableCell sx={{ width: 150 }}>
                    <TextField size="small" type="number" value={step.delay_days} onChange={(e) => setStep(i, { delay_days: e.target.value })}
                      inputProps={{ min: 0, style: small }} />
                  </TableCell>
                  <TableCell sx={{ width: 170 }}>
                    <TextField select size="small" fullWidth value={step.action} onChange={(e) => setStep(i, { action: e.target.value })} SelectProps={{ style: small }}>
                      <MenuItem value="email" sx={small}>Send email</MenuItem>
                      <MenuItem value="activity" sx={small}>Schedule activity</MenuItem>
                    </TextField>
                  </TableCell>
                  <TableCell>
                    {step.action === 'email' ? (
                      <TextField select size="small" fullWidth value={step.template_id} onChange={(e) => setStep(i, { template_id: e.target.value })}
                        SelectProps={{ style: small }} helperText={templates.length ? undefined : 'Create templates in Settings > Email Templates'}>
                        {templates.map((t) => <MenuItem key={t.id} value={t.id} sx={small}>{t.name}</MenuItem>)}
                      </TextField>
                    ) : (
                      <TextField select size="small" fullWidth value={step.activity_type_id} onChange={(e) => setStep(i, { activity_type_id: e.target.value })} SelectProps={{ style: small }}>
                        {types.map((t) => <MenuItem key={t.id} value={t.id} sx={small}>{t.name}</MenuItem>)}
                      </TextField>
                    )}
                  </TableCell>
                  <TableCell>
                    {step.action === 'activity' && (
                      <TextField size="small" fullWidth value={step.summary} placeholder="e.g. Call to follow up" onChange={(e) => setStep(i, { summary: e.target.value })} inputProps={{ style: small }} />
                    )}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <IconButton size="small" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUpward fontSize="small" /></IconButton>
                    <IconButton size="small" disabled={i === editing.steps.length - 1} onClick={() => move(i, 1)}><ArrowDownward fontSize="small" /></IconButton>
                    <IconButton size="small" onClick={() => setEditing((x) => ({ ...x, steps: x.steps.filter((_, j) => j !== i) }))}><DeleteIcon fontSize="small" /></IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Button size="small" sx={{ mt: 1, textTransform: 'none' }} onClick={() => setEditing((x) => ({ ...x, steps: [...x.steps, { ...emptyStep, delay_days: 2 }] }))}>
            + Add a step
          </Button>
          <Box sx={{ mt: 2, display: 'flex', gap: 1 }}>
            <Button variant="contained" size="small" onClick={save} disabled={saving || !editing.name.trim()} sx={{ textTransform: 'none' }}>Save</Button>
            <Button size="small" onClick={() => setEditing(null)} disabled={saving} sx={{ textTransform: 'none' }}>Discard</Button>
          </Box>
        </Card>
      )}
    </Box>
  );
}

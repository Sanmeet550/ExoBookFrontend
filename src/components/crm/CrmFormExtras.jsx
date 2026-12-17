import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid, IconButton,
  MenuItem, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import { Star as StarIcon, StarBorder as StarBorderIcon } from '@mui/icons-material';
import apiClient from '../../services/apiClient';
import { crmService, lostReasonService } from '../../services/resources/crmService';
import { navigate } from '../../navigation/router';
import { SALE_ORDERS_PATH } from '../../navigation/recordLinks';
import { formatDateTime } from '../../utils/dateTime';

/**
 * Pieces of the CRM lead / opportunity form (CRM_ROADMAP.md): priority stars, the Won / Lost ribbon,
 * Mark Lost, similar leads, quotations, Customer 360, a quick "new customer" form, and sequences.
 */

const money = (value) => (value === null || value === undefined || value === '' ? '—'
  : Number(value).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 }));
const day = (value) => (value ? String(value).slice(0, 10) : '—');
const small = { fontSize: '0.75rem' };
const headCell = { fontSize: '0.7rem', fontWeight: 700, color: '#475569', py: 0.75 };
const cell = { fontSize: '0.75rem', py: 0.75 };

function openRecord(row) {
  navigate(['crm', row.type === 'opportunity' ? 'opportunities' : 'leads', String(row.id)]);
}

// ------------------------------------------------------------------ priority
export const PRIORITY_LABELS = ['Normal', 'Good', 'Very Good', 'Excellent'];
const HISTORY_LABELS = {
  log_note: 'Note', message: 'Message', email_incoming: 'Email received', email_outgoing: 'Email sent',
  activity_done: 'Activity done',
};

/** 3 stars: 0 = none ... 3 = all. Clicking the current level clears it (Odoo). Read-only without onChange. */
export function PriorityStars({ value = '0', onChange, size = 18, disabled = false }) {
  const level = Number(value) || 0;
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center' }} onClick={(e) => onChange && e.stopPropagation()}>
      {[1, 2, 3].map((n) => {
        const on = n <= level;
        const Icon = on ? StarIcon : StarBorderIcon;
        const star = <Icon sx={{ fontSize: size, color: on ? '#F59E0B' : '#CBD5E1' }} />;
        if (!onChange) return <Box key={n} component="span" sx={{ display: 'inline-flex' }}>{star}</Box>;
        return (
          <Tooltip key={n} title={PRIORITY_LABELS[n]}>
            <span>
              <IconButton size="small" sx={{ p: 0.1 }} disabled={disabled} aria-label={`Priority: ${PRIORITY_LABELS[n]}`}
                onClick={() => onChange(String(level === n ? 0 : n))}>
                {star}
              </IconButton>
            </span>
          </Tooltip>
        );
      })}
    </Box>
  );
}

// ------------------------------------------------------------------ won / lost ribbon
export function WonLostRibbon({ status, reason }) {
  if (status !== 'won' && status !== 'lost') return null;
  const won = status === 'won';
  return (
    <Box sx={{ position: 'absolute', top: 0, right: 0, width: 120, height: 120, overflow: 'hidden', pointerEvents: 'none', zIndex: 2 }}>
      <Tooltip title={won ? 'Won' : `Lost${reason ? `: ${reason}` : ''}`}>
        <Box sx={{
          position: 'absolute', top: 26, right: -34, width: 160, transform: 'rotate(45deg)', textAlign: 'center',
          bgcolor: won ? '#16A34A' : '#DC2626', color: '#FFF', fontSize: '0.72rem', fontWeight: 800,
          letterSpacing: '0.12em', py: 0.4, boxShadow: '0 1px 3px rgba(0,0,0,0.2)', pointerEvents: 'auto',
        }}>
          {won ? 'WON' : 'LOST'}
        </Box>
      </Tooltip>
    </Box>
  );
}

// ------------------------------------------------------------------ mark lost
export function LostDialog({ open, lead, onClose, onDone }) {
  const [reasons, setReasons] = useState([]);
  const [reasonId, setReasonId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!open) return;
    setReasonId(''); setFeedback(''); setError(null);
    lostReasonService.getAll().then((rows) => setReasons((rows || []).filter((r) => r.active))).catch(() => setReasons([]));
  }, [open]);
  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await crmService.markLost(lead.id, { lost_reason_id: reasonId ? Number(reasonId) : null, feedback: feedback || null });
      onDone(saved);
    } catch (err) {
      setError(err.message || 'Could not mark it lost.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Mark Lost</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 1.5, ...small }}>{error}</Alert>}
        <TextField select fullWidth size="small" label="Lost Reason" value={reasonId}
          onChange={(e) => setReasonId(e.target.value)} sx={{ mt: 1 }}
          InputLabelProps={{ style: small }} SelectProps={{ style: small }}
          helperText={reasons.length ? undefined : 'Add reasons in CRM > Settings > Lost Reasons'}>
          <MenuItem value="" sx={small}><em>No reason</em></MenuItem>
          {reasons.map((r) => <MenuItem key={r.id} value={r.id} sx={small}>{r.name}</MenuItem>)}
        </TextField>
        <TextField fullWidth multiline rows={3} size="small" label="Closing Note" value={feedback}
          placeholder="What happened? (added to the history)" onChange={(e) => setFeedback(e.target.value)}
          sx={{ mt: 2 }} inputProps={{ style: small }} InputLabelProps={{ style: small }} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving} sx={{ textTransform: 'none' }}>Cancel</Button>
        <Button variant="contained" color="error" onClick={submit} disabled={saving} sx={{ textTransform: 'none' }}>
          {saving ? 'Saving…' : 'Mark as Lost'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ------------------------------------------------------------------ similar leads
const MATCH_LABELS = { email: 'Email', phone: 'Phone', customer: 'Customer', company: 'Company' };
const STATUS_CHIP = {
  won: { label: 'Won', color: '#16A34A', bg: '#DCFCE7' },
  lost: { label: 'Lost', color: '#DC2626', bg: '#FEE2E2' },
  pending: { label: 'Open', color: '#2563EB', bg: '#DBEAFE' },
  open: { label: 'Open', color: '#2563EB', bg: '#DBEAFE' },
};
const StatusChip = ({ status }) => {
  const s = STATUS_CHIP[status] || STATUS_CHIP.open;
  return <Chip size="small" label={s.label} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, color: s.color, bgcolor: s.bg }} />;
};

export function SimilarLeadsDialog({ open, rows, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Similar Leads</DialogTitle>
      <DialogContent>
        <Typography sx={{ ...small, color: '#64748B', mb: 1 }}>
          Other leads and opportunities with the same email, phone, customer or company name (lost ones too).
          Open one to compare, or merge a lead with Convert to Opportunity &gt; Merge.
        </Typography>
        {rows.length === 0 ? <Typography sx={small}>No similar records.</Typography> : (
          <Table size="small">
            <TableHead><TableRow>
              {['Name', 'Type', 'Stage', 'Customer', 'Salesperson', 'Revenue', 'Matched on', 'Status'].map((h) => <TableCell key={h} sx={headCell}>{h}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} hover sx={{ cursor: 'pointer' }} onClick={() => { onClose(); openRecord(row); }}>
                  <TableCell sx={{ ...cell, fontWeight: 600 }}>{row.name}</TableCell>
                  <TableCell sx={cell}>{row.type === 'opportunity' ? 'Opportunity' : 'Lead'}</TableCell>
                  <TableCell sx={cell}>{row.stage || '—'}</TableCell>
                  <TableCell sx={cell}>{row.customer || '—'}</TableCell>
                  <TableCell sx={cell}>{row.salesperson || '—'}</TableCell>
                  <TableCell sx={cell}>{money(row.expected_revenue)}</TableCell>
                  <TableCell sx={cell}>{row.matched.map((m) => MATCH_LABELS[m] || m).join(', ')}</TableCell>
                  <TableCell sx={cell}><StatusChip status={row.won_status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose} sx={{ textTransform: 'none' }}>Close</Button></DialogActions>
    </Dialog>
  );
}

// ------------------------------------------------------------------ quotations
export function QuotationsDialog({ open, leadId, onClose, onNew }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!open || !leadId) return;
    setRows(null);
    apiClient.get(`/crm/quotations/${leadId}`).then(setRows).catch(() => setRows([]));
  }, [open, leadId]);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Quotations</DialogTitle>
      <DialogContent>
        {rows === null ? <CircularProgress size={20} /> : rows.length === 0 ? (
          <Typography sx={small}>No quotation yet. New Quotation makes one for this customer.</Typography>
        ) : (
          <Table size="small">
            <TableHead><TableRow>
              {['Number', 'Date', 'Status', 'Untaxed'].map((h) => <TableCell key={h} sx={headCell}>{h}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} hover sx={{ cursor: 'pointer' }}
                  onClick={() => { onClose(); navigate([...SALE_ORDERS_PATH, String(row.id)]); }}>
                  <TableCell sx={{ ...cell, fontWeight: 600 }}>{row.name}</TableCell>
                  <TableCell sx={cell}>{formatDateTime(row.date_order)}</TableCell>
                  <TableCell sx={cell}>{row.state_label}</TableCell>
                  <TableCell sx={cell}>{money(row.amount_untaxed)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ textTransform: 'none' }}>Close</Button>
        <Button variant="contained" onClick={onNew} sx={{ textTransform: 'none', bgcolor: '#714B67' }}>New Quotation</Button>
      </DialogActions>
    </Dialog>
  );
}

// ------------------------------------------------------------------ customer 360
const Kpi = ({ label, value, color = '#0F172A' }) => (
  <Box sx={{ border: '1px solid #E2E8F0', borderRadius: 1, px: 1.5, py: 1, minWidth: 110, flex: 1 }}>
    <Typography sx={{ fontSize: '0.66rem', color: '#64748B', fontWeight: 700, textTransform: 'uppercase' }}>{label}</Typography>
    <Typography sx={{ fontSize: '1rem', fontWeight: 800, color }}>{value}</Typography>
  </Box>
);

export function Customer360Dialog({ open, partnerId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!open || !partnerId) return;
    setData(null); setError(null);
    apiClient.get(`/crm/customer360/${partnerId}`).then(setData).catch((err) => setError(err.message || 'Could not load the customer.'));
  }, [open, partnerId]);
  const section = (title, count) => (
    <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, color: '#334155', mt: 2, mb: 0.5, textTransform: 'uppercase' }}>
      {title} {count !== undefined ? `(${count})` : ''}
    </Typography>
  );
  const k = data?.kpi;
  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ fontSize: '1.05rem', fontWeight: 800 }}>
        Customer 360{data ? `: ${data.partner.name}` : ''}
        {data && (
          <Typography sx={{ ...small, color: '#64748B' }}>
            {[data.partner.email, data.partner.mobile, data.partner.city].filter(Boolean).join(' · ') || 'No contact details'}
          </Typography>
        )}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}
        {!data && !error && <CircularProgress size={22} />}
        {data && (
          <>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Kpi label="Open pipeline" value={`${k.open_opportunities} · ${money(k.pipeline_revenue)}`} color="#2563EB" />
              <Kpi label="Won" value={`${k.won_count} · ${money(k.won_revenue)}`} color="#16A34A" />
              <Kpi label="Lost" value={k.lost_count} color="#DC2626" />
              <Kpi label="Quotations" value={k.quotation_count} />
              <Kpi label="Orders" value={`${k.order_count} · ${money(k.sales_total)}`} />
              <Kpi label="To invoice" value={k.to_invoice} />
              <Kpi label="Tickets (open)" value={`${k.ticket_count} (${k.open_tickets})`} />
              <Kpi label="Planned activities" value={k.planned_activities} />
            </Box>
            <Grid container spacing={2}>
              <Grid item xs={12} md={7}>
                {section('Leads & opportunities', data.leads.length)}
                <Table size="small"><TableBody>
                  {data.leads.map((l) => (
                    <TableRow key={l.id} hover sx={{ cursor: 'pointer' }} onClick={() => { onClose(); openRecord(l); }}>
                      <TableCell sx={{ ...cell, fontWeight: 600 }}>{l.name}</TableCell>
                      <TableCell sx={cell}>{l.stage || '—'}</TableCell>
                      <TableCell sx={cell}>{money(l.expected_revenue)}</TableCell>
                      <TableCell sx={cell}>{l.salesperson || '—'}</TableCell>
                      <TableCell sx={cell}><StatusChip status={l.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody></Table>
                {section('Quotations & orders', data.orders.length)}
                <Table size="small"><TableBody>
                  {data.orders.map((o) => (
                    <TableRow key={o.id} hover sx={{ cursor: 'pointer' }} onClick={() => { onClose(); navigate([...SALE_ORDERS_PATH, String(o.id)]); }}>
                      <TableCell sx={{ ...cell, fontWeight: 600 }}>{o.name}</TableCell>
                      <TableCell sx={cell}>{day(o.date_order)}</TableCell>
                      <TableCell sx={cell}>{o.state_label}</TableCell>
                      <TableCell sx={cell}>{money(o.amount_untaxed)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody></Table>
                {section('Helpdesk tickets', data.tickets.length)}
                <Table size="small"><TableBody>
                  {data.tickets.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell sx={{ ...cell, fontWeight: 600 }}>{t.name}</TableCell>
                      <TableCell sx={cell}>{t.subject}</TableCell>
                      <TableCell sx={cell}>{day(t.created_at)}</TableCell>
                      <TableCell sx={cell}>{t.resolved ? 'Resolved' : 'Open'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody></Table>
              </Grid>
              <Grid item xs={12} md={5}>
                {section('Planned activities', data.activities.length)}
                {data.activities.map((a) => (
                  <Typography key={a.id} sx={{ ...small, mb: 0.5 }}>
                    <b>{day(a.date_deadline)}</b> · {a.label} · {a.user_name} <span style={{ color: '#64748B' }}>({a.res_name})</span>
                  </Typography>
                ))}
                {section('Latest history')}
                {data.messages.map((m) => (
                  <Box key={m.id} sx={{ borderLeft: '2px solid #E2E8F0', pl: 1, mb: 1 }}>
                    <Typography sx={{ fontSize: '0.68rem', color: '#64748B' }}>{formatDateTime(m.created_at)} · {HISTORY_LABELS[m.activity_type] || m.activity_type}</Typography>
                    <Typography sx={{ ...small, whiteSpace: 'pre-wrap' }}>{m.body.replace(/<[^>]+>/g, ' ')}</Typography>
                  </Box>
                ))}
              </Grid>
            </Grid>
          </>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose} sx={{ textTransform: 'none' }}>Close</Button></DialogActions>
    </Dialog>
  );
}

// ------------------------------------------------------------------ quick customer form ("Create and edit…")
export function QuickPartnerDialog({ open, initialName = '', defaults = {}, onClose, onCreated }) {
  const [vals, setVals] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) { setVals({ name: initialName, email: defaults.email || '', mobile: defaults.mobile || '', city: defaults.city || '' }); setError(null); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (key) => (e) => setVals((v) => ({ ...v, [key]: e.target.value }));
  const submit = async () => {
    setSaving(true); setError(null);
    try {
      const body = { name: vals.name.trim(), is_customer: true };
      for (const key of ['email', 'mobile', 'city']) if (vals[key]?.trim()) body[key] = vals[key].trim();
      const created = await apiClient.post('/partner/create', body);
      onCreated({ value: created.id, label: created.name });
    } catch (err) {
      setError(err.message || 'Could not create the customer.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>New Customer</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 1, ...small }}>{error}</Alert>}
        {[['name', 'Name *'], ['email', 'Email'], ['mobile', 'Mobile'], ['city', 'City']].map(([key, label]) => (
          <TextField key={key} fullWidth size="small" label={label} value={vals[key] || ''} onChange={set(key)} sx={{ mt: 1.5 }}
            inputProps={{ style: small }} InputLabelProps={{ style: small }} />
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving} sx={{ textTransform: 'none' }}>Discard</Button>
        <Button variant="contained" onClick={submit} disabled={saving || !vals.name?.trim()} sx={{ textTransform: 'none' }}>Save</Button>
      </DialogActions>
    </Dialog>
  );
}

// ------------------------------------------------------------------ sequences
const ENROLLMENT_LABELS = { running: 'Running', done: 'Completed', stopped: 'Stopped' };

export function SequenceDialog({ open, leadId, onClose, onChanged }) {
  const [sequences, setSequences] = useState([]);
  const [rows, setRows] = useState([]);
  const [chosen, setChosen] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => {
    apiClient.get(`/crm_sequence/lead/${leadId}`).then(setRows).catch(() => setRows([]));
  };
  useEffect(() => {
    if (!open || !leadId) return;
    setMessage(null); setChosen('');
    apiClient.get('/crm_sequence/view/all').then(setSequences).catch(() => setSequences([]));
    load();
  }, [open, leadId]); // eslint-disable-line react-hooks/exhaustive-deps
  const enroll = async () => {
    setBusy(true); setMessage(null);
    try {
      const result = await apiClient.post(`/crm_sequence/enroll/${chosen}`, { lead_ids: [leadId] });
      setMessage(result.enrolled ? { severity: 'success', text: 'Added: the first step runs when it is due (hourly).' }
        : { severity: 'warning', text: `Not added: ${result.skipped?.[0]?.reason || 'skipped'}.` });
      load(); onChanged?.();
    } catch (err) {
      setMessage({ severity: 'error', text: err.message || 'Could not add it.' });
    } finally { setBusy(false); }
  };
  const stop = async (id) => {
    await apiClient.post(`/crm_sequence/stop/${id}`, {});
    load(); onChanged?.();
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700 }}>Sequences</DialogTitle>
      <DialogContent>
        {message && <Alert severity={message.severity} sx={{ mb: 1, ...small }}>{message.text}</Alert>}
        <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
          <TextField select size="small" fullWidth label="Add to sequence" value={chosen} onChange={(e) => setChosen(e.target.value)}
            InputLabelProps={{ style: small }} SelectProps={{ style: small }}
            helperText={sequences.length ? undefined : 'Create sequences in CRM > Settings > Sequences'}>
            {sequences.map((s) => <MenuItem key={s.id} value={s.id} sx={small}>{s.name} ({s.steps.length} steps)</MenuItem>)}
          </TextField>
          <Button variant="contained" disabled={!chosen || busy} onClick={enroll} sx={{ textTransform: 'none', whiteSpace: 'nowrap' }}>Add</Button>
        </Box>
        <Table size="small" sx={{ mt: 2 }}>
          <TableHead><TableRow>
            {['Sequence', 'Progress', 'Next step', 'Status', ''].map((h) => <TableCell key={h} sx={headCell}>{h}</TableCell>)}
          </TableRow></TableHead>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={5} sx={cell}>Not in any sequence.</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell sx={{ ...cell, fontWeight: 600 }}>{r.sequence_name}</TableCell>
                <TableCell sx={cell}>{Math.min(r.step_index, r.step_count)} / {r.step_count}</TableCell>
                <TableCell sx={cell}>{r.state === 'running' ? day(r.next_date) : '—'}</TableCell>
                <TableCell sx={cell}>
                  <Tooltip title={r.last_error || ''}><span>{ENROLLMENT_LABELS[r.state] || r.state}{r.last_error ? ' ⚠' : ''}</span></Tooltip>
                </TableCell>
                <TableCell sx={cell}>
                  {r.state === 'running' && <Button size="small" color="error" onClick={() => stop(r.id)} sx={{ textTransform: 'none', ...small }}>Stop</Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DialogContent>
      <DialogActions><Button onClick={onClose} sx={{ textTransform: 'none' }}>Close</Button></DialogActions>
    </Dialog>
  );
}

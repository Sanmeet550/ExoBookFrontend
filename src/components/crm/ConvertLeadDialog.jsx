import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, Radio, RadioGroup, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { crmService } from '../../services/resources/crmService';
import { formatDate } from '../../utils/dateTime';
import apiClient from '../../services/apiClient';
import Many2oneField from '../common/Many2oneField';

const cellSx = { fontSize: 'var(--font-sm)', py: 1 };

/**
 * ConvertLeadDialog: Odoo's "Convert to Opportunity" wizard.
 *
 *   ( ) Convert to a new opportunity
 *   ( ) Merge with an existing opportunity  → pick one: the customer's opportunities when the lead has
 *                                              a customer, otherwise all opportunities (searchable)
 *
 * Customer (CRM_ROADMAP.md point 5): create a new customer from the lead's details, link an existing one
 * (proposed when one has the lead's email, phone or name), or none.
 *
 * onDone(opportunity, action) receives the resulting opportunity (the converted lead or the merge target).
 */
export default function ConvertLeadDialog({ open, lead, customerName, onClose, onDone }) {
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [action, setAction] = useState('convert');
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState(null);
  const [working, setWorking] = useState(false);
  const [customer, setCustomer] = useState('nothing');
  const [customerMatch, setCustomerMatch] = useState(null);
  const [partnerId, setPartnerId] = useState('');

  useEffect(() => {
    if (!open || !lead?.id) return undefined;
    let mounted = true;
    setAction('convert');
    setSelectedId(null);
    setSearch('');
    setError(null);
    setLoading(true);
    setCustomerMatch(null);
    apiClient.get(`/crm/customer_match/${lead.id}`).then((match) => {
      if (!mounted) return;
      setCustomerMatch(match);
      setCustomer(match.action);
      setPartnerId(match.partner_id || '');
    }).catch(() => {});
    crmService
      .mergeCandidates(lead.id)
      .then((list) => mounted && setCandidates(Array.isArray(list) ? list : []))
      .catch((err) => mounted && setError(err.message || 'Could not load the opportunities.'))
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, [open, lead?.id]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return candidates;
    return candidates.filter((c) => [c.name, c.customer, c.stage, c.salesperson]
      .some((value) => String(value || '').toLowerCase().includes(query)));
  }, [candidates, search]);

  const scope = lead?.partner_id
    ? `Opportunities of ${customerName || 'this customer'}`
    : 'All opportunities (the lead has no customer)';
  const canConfirm = (action === 'convert' || Boolean(selectedId)) && (customer !== 'exist' || Boolean(partnerId));

  const handleConfirm = async () => {
    setWorking(true);
    setError(null);
    try {
      const customerVals = { customer, partner_id: customer === 'exist' ? Number(partnerId) : null };
      const result = await crmService.convert(lead.id, action === 'merge'
        ? { action: 'merge', opportunity_id: selectedId, ...customerVals }
        : { action: 'convert', ...customerVals });
      onDone?.(result, action);
    } catch (err) {
      setError(err.message || 'The conversion failed.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <Dialog open={open} onClose={working ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 700, color: 'var(--color-primary)' }}>Convert to Opportunity</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2, py: 0.75, fontSize: 'var(--font-sm)' }}>{error}</Alert>}

        <RadioGroup value={action} onChange={(e) => setAction(e.target.value)}>
          <FormControlLabel
            value="convert"
            control={<Radio size="small" />}
            label={<Typography sx={{ fontSize: 'var(--font-base)' }}>Convert to a new opportunity</Typography>}
          />
          <FormControlLabel
            value="merge"
            disabled={!loading && candidates.length === 0}
            control={<Radio size="small" />}
            label={(
              <Typography sx={{ fontSize: 'var(--font-base)' }}>
                Merge with an existing opportunity
                {!loading && candidates.length === 0 && (
                  <Box component="span" sx={{ color: 'var(--text-muted)' }}> (none found)</Box>
                )}
              </Typography>
            )}
          />
        </RadioGroup>

        <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'none', letterSpacing: 'normal', mt: 1.5 }}>
          Customer
        </Typography>
        <RadioGroup value={customer} onChange={(e) => setCustomer(e.target.value)}>
          <FormControlLabel value="create" disabled={!customerMatch?.new_name && customer !== 'create'} control={<Radio size="small" />}
            label={<Typography sx={{ fontSize: 'var(--font-base)' }}>Create a new customer{customerMatch?.new_name ? `: ${customerMatch.new_name}` : ' (fill in Company Name or Contact Person first)'}</Typography>} />
          <FormControlLabel value="exist" control={<Radio size="small" />}
            label={<Typography sx={{ fontSize: 'var(--font-base)' }}>Link to an existing customer{customerMatch?.matched_on && customerMatch.matched_on !== 'lead' ? ` (same ${customerMatch.matched_on} found)` : ''}</Typography>} />
          <FormControlLabel value="nothing" control={<Radio size="small" />}
            label={<Typography sx={{ fontSize: 'var(--font-base)' }}>Do not link to a customer</Typography>} />
        </RadioGroup>
        {customer === 'exist' && (
          <Box sx={{ maxWidth: 360, ml: 4, mb: 1 }}>
            <Many2oneField label="Customer" model="partner" value={partnerId} selectedLabel={partnerId && Number(partnerId) === customerMatch?.partner_id ? customerMatch.partner_name : undefined}
              onChange={(id) => setPartnerId(id)} />
          </Box>
        )}

        {action === 'merge' && (
          <Box sx={{ mt: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 1 }}>
              <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'none', letterSpacing: 'normal' }}>
                {scope}
              </Typography>
              <TextField
                size="small"
                placeholder="Search…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{ sx: { fontSize: 'var(--font-base)', height: 36 } }}
                sx={{ width: 220 }}
              />
            </Box>
            <Box sx={{ maxHeight: 300, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    {['', 'Opportunity', 'Customer', 'Stage', 'Salesperson', 'Sales Team', 'Expected Revenue', 'Created'].map((title) => (
                      <TableCell key={title} sx={{ ...cellSx, fontWeight: 700, color: 'var(--text-body)', bgcolor: 'var(--bg-app)' }}>{title}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {shown.map((opp) => (
                    <TableRow
                      key={opp.id}
                      hover
                      selected={selectedId === opp.id}
                      onClick={() => setSelectedId(opp.id)}
                      sx={{ cursor: 'pointer' }}
                    >
                      <TableCell sx={cellSx} padding="checkbox">
                        <Radio size="small" checked={selectedId === opp.id} onChange={() => setSelectedId(opp.id)} />
                      </TableCell>
                      <TableCell sx={{ ...cellSx, fontWeight: 600 }}>{opp.name}</TableCell>
                      <TableCell sx={cellSx}>{opp.customer || '—'}</TableCell>
                      <TableCell sx={cellSx}>{opp.stage || '—'}</TableCell>
                      <TableCell sx={cellSx}>{opp.salesperson || '—'}</TableCell>
                      <TableCell sx={cellSx}>{opp.sales_team || '—'}</TableCell>
                      <TableCell sx={cellSx}>{opp.expected_revenue != null ? Number(opp.expected_revenue).toLocaleString() : '—'}</TableCell>
                      <TableCell sx={cellSx}>{formatDate(opp.created_at, '—')}</TableCell>
                    </TableRow>
                  ))}
                  {shown.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} sx={{ ...cellSx, textAlign: 'center', color: 'var(--text-muted)', py: 2 }}>
                        {loading ? 'Loading…' : 'No opportunities match.'}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Box>
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mt: 1 }}>
              The opportunity keeps its values; empty fields are filled from this lead, the lead's notes and history
              are added to it, and the lead is removed.
            </Typography>
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button onClick={onClose} disabled={working} sx={{ fontSize: 'var(--font-base)', textTransform: 'none', color: 'var(--text-secondary)' }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={!canConfirm || working}
          startIcon={working ? <CircularProgress size={14} color="inherit" /> : null}
          sx={{ fontSize: 'var(--font-base)', textTransform: 'none', bgcolor: 'var(--color-primary)', '&:hover': { bgcolor: 'var(--color-primary-dark)' } }}
        >
          {action === 'merge' ? 'Merge' : 'Convert'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

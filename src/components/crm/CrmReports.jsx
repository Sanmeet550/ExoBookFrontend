import { Fragment, useEffect, useState } from 'react';
import {
  Alert, Box, Card, CircularProgress, LinearProgress, MenuItem, Table, TableBody, TableCell, TableHead, TableRow,
  TextField, Typography,
} from '@mui/material';
import apiClient from '../../services/apiClient';
import { useCompany } from '../../context/CompanyContext';
import { navigate } from '../../navigation/router';
import { todayInUserZone } from '../../utils/dateTime';

/**
 * CRM > Reporting (CRM_ROADMAP.md points 14-16):
 *   pipeline   KPIs (open, weighted, won, lost, win rate, conversion, days to win), the open pipeline grouped
 *              by stage / salesperson / team / source / campaign, and the lost reasons
 *   forecast   open opportunities by month of expected closing (expected and weighted), with what was won
 *   targets    each salesperson's / team's target of the month against the revenue won
 * Amounts are the active company's records, summed as stored (no currency conversion).
 */
const small = { fontSize: '0.75rem' };
const head = { fontSize: '0.7rem', fontWeight: 700, color: '#475569' };
const money = (v) => Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);

const Kpi = ({ label, value, sub, color = '#0F172A' }) => (
  <Card variant="outlined" sx={{ px: 1.75, py: 1.25, flex: '1 1 150px' }}>
    <Typography sx={{ fontSize: '0.66rem', color: '#64748B', fontWeight: 700, textTransform: 'uppercase' }}>{label}</Typography>
    <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, color }}>{value}</Typography>
    {sub && <Typography sx={{ fontSize: '0.68rem', color: '#64748B' }}>{sub}</Typography>}
  </Card>
);

const Bar = ({ value, max, color = '#6366F1', light = '#C7D2FE', inner }) => (
  <Box sx={{ position: 'relative', height: 14, bgcolor: '#F1F5F9', borderRadius: 0.5, minWidth: 120 }}>
    <Box sx={{ position: 'absolute', inset: 0, width: `${max ? Math.min(100, (100 * value) / max) : 0}%`, bgcolor: light, borderRadius: 0.5 }} />
    {inner !== undefined && <Box sx={{ position: 'absolute', inset: 0, width: `${max ? Math.min(100, (100 * inner) / max) : 0}%`, bgcolor: color, borderRadius: 0.5 }} />}
  </Box>
);

function useReport(url, deps) {
  const { activeCompanyId } = useCompany();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let cancelled = false;
    setData(null); setError(null);
    apiClient.get(url).then((d) => !cancelled && setData(d)).catch((err) => !cancelled && setError(err.message || 'Could not load the report.'));
    return () => { cancelled = true; };
  }, [url, activeCompanyId, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error };
}

const GROUPS = [['stage', 'Stage'], ['user', 'Salesperson'], ['team', 'Sales Team'], ['source', 'Source'], ['campaign', 'Campaign'], ['type', 'Type']];

function Pipeline() {
  const [groupBy, setGroupBy] = useState('stage');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const query = new URLSearchParams({ group_by: groupBy, ...(from ? { date_from: from } : {}), ...(to ? { date_to: to } : {}) });
  const { data, error } = useReport(`/crm/report/pipeline?${query}`, []);
  const k = data?.kpi;
  const max = Math.max(1, ...(data?.rows || []).map((r) => r.expected_revenue));
  const lostMax = Math.max(1, ...(data?.lost_reasons || []).map((r) => r.count));
  return (
    <>
      <Box sx={{ display: 'flex', gap: 1, mb: 2, flexWrap: 'wrap' }}>
        <TextField select size="small" label="Group by" value={groupBy} onChange={(e) => setGroupBy(e.target.value)} sx={{ width: 170 }} SelectProps={{ style: small }} InputLabelProps={{ style: small }}>
          {GROUPS.map(([v, l]) => <MenuItem key={v} value={v} sx={small}>{l}</MenuItem>)}
        </TextField>
        <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value)} InputLabelProps={{ shrink: true, style: small }} inputProps={{ style: small }} />
        <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value)} InputLabelProps={{ shrink: true, style: small }} inputProps={{ style: small }} />
        <Typography sx={{ ...small, color: '#64748B', alignSelf: 'center' }}>Dates: created in the period (pipeline, conversion); won / lost in the period (win rate).</Typography>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {!data && !error && <CircularProgress size={22} />}
      {data && (
        <>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
            <Kpi label="Open pipeline" value={money(k.open_revenue)} sub={`${k.open_count} open`} color="#2563EB" />
            <Kpi label="Weighted pipeline" value={money(k.weighted_revenue)} sub="revenue × probability" color="#7C3AED" />
            <Kpi label="Won" value={money(k.won_revenue)} sub={`${k.won_count} deals`} color="#16A34A" />
            <Kpi label="Lost" value={money(k.lost_revenue)} sub={`${k.lost_count} deals`} color="#DC2626" />
            <Kpi label="Win rate" value={pct(k.win_rate)} sub="won / (won + lost)" />
            <Kpi label="Lead → opportunity" value={pct(k.conversion_rate)} sub={`${k.converted} of ${k.created_leads}`} />
            <Kpi label="Days to win" value={k.avg_days_to_win ?? '—'} sub="average, created → won" />
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '2fr 1fr' }, gap: 2 }}>
            <Card variant="outlined">
              <Typography sx={{ fontWeight: 800, fontSize: '0.85rem', p: 1.5, pb: 0 }}>Open pipeline by {GROUPS.find((g) => g[0] === groupBy)[1].toLowerCase()}</Typography>
              <Table size="small">
                <TableHead><TableRow>
                  {['', 'Count', 'Expected', 'Weighted', ''].map((h, i) => <TableCell key={i} sx={head}>{h}</TableCell>)}
                </TableRow></TableHead>
                <TableBody>
                  {data.rows.length === 0 && <TableRow><TableCell colSpan={5} sx={small}>No open leads or opportunities.</TableCell></TableRow>}
                  {data.rows.map((r) => (
                    <TableRow key={`${r.key}-${r.label}`}>
                      <TableCell sx={{ ...small, fontWeight: 600 }}>{r.label}</TableCell>
                      <TableCell sx={small}>{r.count}</TableCell>
                      <TableCell sx={small}>{money(r.expected_revenue)}</TableCell>
                      <TableCell sx={small}>{money(r.weighted_revenue)}</TableCell>
                      <TableCell sx={{ width: '35%' }}><Bar value={r.expected_revenue} inner={r.weighted_revenue} max={max} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Typography sx={{ fontSize: '0.66rem', color: '#64748B', p: 1 }}>Light bar: expected revenue · dark bar: weighted revenue.</Typography>
            </Card>
            <Card variant="outlined">
              <Typography sx={{ fontWeight: 800, fontSize: '0.85rem', p: 1.5, pb: 0 }}>Why deals were lost</Typography>
              <Table size="small"><TableBody>
                {data.lost_reasons.length === 0 && <TableRow><TableCell sx={small}>Nothing lost.</TableCell></TableRow>}
                {data.lost_reasons.map((r) => (
                  <TableRow key={r.reason}>
                    <TableCell sx={{ ...small, fontWeight: 600 }}>{r.reason}</TableCell>
                    <TableCell sx={small}>{r.count}</TableCell>
                    <TableCell sx={small}>{money(r.revenue)}</TableCell>
                    <TableCell sx={{ width: '35%' }}><Bar value={r.count} max={lostMax} light="#FCA5A5" /></TableCell>
                  </TableRow>
                ))}
              </TableBody></Table>
            </Card>
          </Box>
        </>
      )}
    </>
  );
}

function Forecast() {
  const [months, setMonths] = useState(6);
  const { data, error } = useReport(`/crm/report/forecast?months=${months}&today=${todayInUserZone()}`, []);
  const [openMonth, setOpenMonth] = useState(null);
  const max = Math.max(1, ...(data?.months || []).map((m) => Math.max(m.expected_revenue, m.won_revenue)));
  return (
    <>
      <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
        <TextField select size="small" label="Months" value={months} onChange={(e) => setMonths(e.target.value)} sx={{ width: 120 }} SelectProps={{ style: small }} InputLabelProps={{ style: small }}>
          {[3, 6, 12].map((m) => <MenuItem key={m} value={m} sx={small}>{m}</MenuItem>)}
        </TextField>
        <Typography sx={{ ...small, color: '#64748B', alignSelf: 'center' }}>
          Open opportunities by their expected closing month. Set Expected Closing Date and Probability on each opportunity.
        </Typography>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {!data && !error && <CircularProgress size={22} />}
      {data && (
        <>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
            <Kpi label="Overdue (closing date passed)" value={money(data.overdue.expected_revenue)} sub={`${data.overdue.count} opportunities · weighted ${money(data.overdue.weighted_revenue)}`} color="#DC2626" />
            <Kpi label="No closing date" value={money(data.undated.expected_revenue)} sub={`${data.undated.count} opportunities`} color="#64748B" />
          </Box>
          <Card variant="outlined">
            <Table size="small">
              <TableHead><TableRow>
                {['Month', 'Opportunities', 'Expected', 'Weighted (forecast)', 'Won', ''].map((h, i) => <TableCell key={i} sx={head}>{h}</TableCell>)}
              </TableRow></TableHead>
              <TableBody>
                {data.months.map((m) => (
                  <Fragment key={m.month}>
                    <TableRow hover sx={{ cursor: m.count ? 'pointer' : 'default' }} onClick={() => m.count && setOpenMonth(openMonth === m.month ? null : m.month)}>
                      <TableCell sx={{ ...small, fontWeight: 700 }}>{m.label} {m.count ? (openMonth === m.month ? '▾' : '▸') : ''}</TableCell>
                      <TableCell sx={small}>{m.count}</TableCell>
                      <TableCell sx={small}>{money(m.expected_revenue)}</TableCell>
                      <TableCell sx={{ ...small, fontWeight: 700, color: '#7C3AED' }}>{money(m.weighted_revenue)}</TableCell>
                      <TableCell sx={{ ...small, color: '#16A34A' }}>{money(m.won_revenue)}</TableCell>
                      <TableCell sx={{ width: '30%' }}><Bar value={m.expected_revenue} inner={m.weighted_revenue} max={max} /></TableCell>
                    </TableRow>
                    {openMonth === m.month && m.opportunities.map((o) => (
                      <TableRow key={`o-${o.id}`} hover sx={{ cursor: 'pointer', bgcolor: '#F8FAFC' }} onClick={() => navigate(['crm', 'opportunities', String(o.id)])}>
                        <TableCell sx={{ ...small, pl: 4 }}>{o.name}</TableCell>
                        <TableCell sx={small}>{o.customer || '—'}</TableCell>
                        <TableCell sx={small}>{money(o.expected_revenue)}</TableCell>
                        <TableCell sx={small}>{money(o.weighted_revenue)} ({Math.round(o.probability)}%)</TableCell>
                        <TableCell sx={small}>{String(o.expected_closing_date)}</TableCell>
                        <TableCell sx={small}>{o.salesperson || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}

function Targets() {
  const [month, setMonth] = useState(todayInUserZone().slice(0, 7));
  const { data, error } = useReport(`/crm/report/targets?month=${month}-01`, []);
  return (
    <>
      <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
        <TextField size="small" type="month" label="Month" value={month} onChange={(e) => setMonth(e.target.value)} InputLabelProps={{ shrink: true, style: small }} inputProps={{ style: small }} />
        <Typography sx={{ ...small, color: '#64748B', alignSelf: 'center' }}>Targets are set in CRM &gt; Settings &gt; Targets. Won = opportunities won in the month (expected revenue).</Typography>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {!data && !error && <CircularProgress size={22} />}
      {data && (
        <Card variant="outlined">
          <Table size="small">
            <TableHead><TableRow>
              {['Salesperson / Team', 'Target', 'Won', 'Achievement', '', 'Still to win', 'Weighted pipeline closing this month'].map((h, i) => <TableCell key={i} sx={head}>{h}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
              {data.length === 0 && <TableRow><TableCell colSpan={7} sx={small}>No target for this month.</TableCell></TableRow>}
              {data.map((r) => (
                <TableRow key={r.id}>
                  <TableCell sx={{ ...small, fontWeight: 700 }}>{r.label} <Typography component="span" sx={{ fontSize: '0.66rem', color: '#64748B' }}>({r.kind})</Typography></TableCell>
                  <TableCell sx={small}>{money(r.amount)}</TableCell>
                  <TableCell sx={{ ...small, color: '#16A34A', fontWeight: 700 }}>{money(r.won_revenue)}</TableCell>
                  <TableCell sx={{ ...small, fontWeight: 700 }}>{pct(r.achievement)}</TableCell>
                  <TableCell sx={{ width: '20%' }}>
                    <LinearProgress variant="determinate" value={Math.min(100, r.achievement || 0)} color={(r.achievement || 0) >= 100 ? 'success' : 'primary'} sx={{ height: 8, borderRadius: 1 }} />
                  </TableCell>
                  <TableCell sx={small}>{money(r.gap)}</TableCell>
                  <TableCell sx={small}>{money(r.weighted_pipeline)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}

const VIEWS = { pipeline: ['Pipeline Analysis', Pipeline], forecast: ['Forecast', Forecast], targets: ['Targets Dashboard', Targets] };

export default function CrmReports({ view = 'pipeline' }) {
  const [title, View] = VIEWS[view] || VIEWS.pipeline;
  return (
    <Box sx={{ p: 2 }}>
      <Typography sx={{ fontSize: '0.75rem', color: '#64748B' }}>CRM / Reporting</Typography>
      <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, mb: 1.5 }}>{title}</Typography>
      <View />
    </Box>
  );
}

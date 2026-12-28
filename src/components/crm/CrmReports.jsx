import { Fragment, useEffect, useState } from 'react';
import {
  Alert, Box, Card, LinearProgress, MenuItem, Table, TableBody, TableCell, TableHead, TableRow,
  TextField, Typography,
} from '@mui/material';
import { FilterBar, LoadingState, PageHeader } from '../common/ui';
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
const small = { fontSize: 'var(--font-base)' };
const head = { fontSize: 'var(--font-sm)', fontWeight: 600, color: 'var(--text-body)' };
const NUMERIC = new Set(['Count', 'Opportunities', 'Expected', 'Weighted', 'Weighted (forecast)', 'Won', 'Target', 'Achievement', 'Still to win', 'Weighted pipeline closing this month']);
const money = (v) => Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);

const Kpi = ({ label, value, sub, color = 'var(--text-primary)' }) => (
  <Card sx={{ p: 2, flex: '1 1 150px' }}>
    <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 500, color: 'var(--text-secondary)' }}>{label}</Typography>
    <Typography sx={{ my: 0.25, fontSize: 'var(--font-3xl)', fontWeight: 700, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', color }}>{value}</Typography>
    {sub && <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)' }}>{sub}</Typography>}
  </Card>
);

const Bar = ({ value, max, color = 'var(--color-primary)', light = '#C9CAE3', inner }) => (
  <Box sx={{ position: 'relative', height: 10, bgcolor: 'var(--bg-subtle)', borderRadius: 0.5, minWidth: 120 }}>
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
      <FilterBar>
        <TextField select size="small" label="Group by" value={groupBy} onChange={(e) => setGroupBy(e.target.value)} sx={{ width: 170 }}>
          {GROUPS.map(([v, l]) => <MenuItem key={v} value={v} sx={small}>{l}</MenuItem>)}
        </TextField>
        <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value)} />
        <Typography sx={{ ...small, color: 'var(--text-secondary)' }}>Dates: created in the period (pipeline, conversion); won / lost in the period (win rate).</Typography>
      </FilterBar>
      {error && <Alert severity="error">{error}</Alert>}
      {!data && !error && <LoadingState />}
      {data && (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(136px, 1fr))', gap: 2, mb: 2 }}>
            <Kpi label="Open pipeline" value={money(k.open_revenue)} sub={`${k.open_count} open`} color="var(--info-text)" />
            <Kpi label="Weighted pipeline" value={money(k.weighted_revenue)} sub="revenue × probability" color="var(--color-primary)" />
            <Kpi label="Won" value={money(k.won_revenue)} sub={`${k.won_count} deals`} color="var(--success-text)" />
            <Kpi label="Lost" value={money(k.lost_revenue)} sub={`${k.lost_count} deals`} color="var(--danger-text)" />
            <Kpi label="Win rate" value={pct(k.win_rate)} sub="won / (won + lost)" />
            <Kpi label="Lead → opportunity" value={pct(k.conversion_rate)} sub={`${k.converted} of ${k.created_leads}`} />
            <Kpi label="Days to win" value={k.avg_days_to_win ?? '—'} sub="average, created → won" />
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '2fr 1fr' }, gap: 2 }}>
            <Card variant="outlined">
              <Typography sx={{ fontWeight: 600, fontSize: 'var(--font-lg)', p: 2 }}>Open pipeline by {GROUPS.find((g) => g[0] === groupBy)[1].toLowerCase()}</Typography>
              <Table size="small">
                <TableHead><TableRow>
                  {['', 'Count', 'Expected', 'Weighted', ''].map((h, i) => <TableCell key={i} align={NUMERIC.has(h) ? 'right' : 'left'} sx={head}>{h}</TableCell>)}
                </TableRow></TableHead>
                <TableBody>
                  {data.rows.length === 0 && <TableRow><TableCell colSpan={5} sx={small}>No open leads or opportunities.</TableCell></TableRow>}
                  {data.rows.map((r) => (
                    <TableRow key={`${r.key}-${r.label}`}>
                      <TableCell sx={{ ...small, fontWeight: 600 }}>{r.label}</TableCell>
                      <TableCell align="right" sx={small}>{r.count}</TableCell>
                      <TableCell align="right" sx={small}>{money(r.expected_revenue)}</TableCell>
                      <TableCell align="right" sx={small}>{money(r.weighted_revenue)}</TableCell>
                      <TableCell sx={{ width: '35%' }}><Bar value={r.expected_revenue} inner={r.weighted_revenue} max={max} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', px: 2, py: 1.5 }}>Light bar: expected revenue · dark bar: weighted revenue.</Typography>
            </Card>
            <Card variant="outlined">
              <Typography sx={{ fontWeight: 600, fontSize: 'var(--font-lg)', p: 2 }}>Why deals were lost</Typography>
              <Table size="small"><TableBody>
                {data.lost_reasons.length === 0 && <TableRow><TableCell sx={small}>Nothing lost.</TableCell></TableRow>}
                {data.lost_reasons.map((r) => (
                  <TableRow key={r.reason}>
                    <TableCell sx={{ ...small, fontWeight: 600 }}>{r.reason}</TableCell>
                    <TableCell align="right" sx={small}>{r.count}</TableCell>
                    <TableCell align="right" sx={small}>{money(r.revenue)}</TableCell>
                    <TableCell sx={{ width: '35%' }}><Bar value={r.count} max={lostMax} light="var(--danger-border)" /></TableCell>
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
      <FilterBar>
        <TextField select size="small" label="Months" value={months} onChange={(e) => setMonths(e.target.value)} sx={{ width: 120 }}>
          {[3, 6, 12].map((m) => <MenuItem key={m} value={m} sx={small}>{m}</MenuItem>)}
        </TextField>
        <Typography sx={{ ...small, color: 'var(--text-secondary)' }}>
          Open opportunities by their expected closing month. Set Expected Closing Date and Probability on each opportunity.
        </Typography>
      </FilterBar>
      {error && <Alert severity="error">{error}</Alert>}
      {!data && !error && <LoadingState />}
      {data && (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(136px, 1fr))', gap: 2, mb: 2 }}>
            <Kpi label="Overdue (closing date passed)" value={money(data.overdue.expected_revenue)} sub={`${data.overdue.count} opportunities · weighted ${money(data.overdue.weighted_revenue)}`} color="var(--danger-text)" />
            <Kpi label="No closing date" value={money(data.undated.expected_revenue)} sub={`${data.undated.count} opportunities`} color="var(--text-primary)" />
          </Box>
          <Card variant="outlined">
            <Table size="small">
              <TableHead><TableRow>
                {['Month', 'Opportunities', 'Expected', 'Weighted (forecast)', 'Won', ''].map((h, i) => <TableCell key={i} align={NUMERIC.has(h) ? 'right' : 'left'} sx={head}>{h}</TableCell>)}
              </TableRow></TableHead>
              <TableBody>
                {data.months.map((m) => (
                  <Fragment key={m.month}>
                    <TableRow hover sx={{ cursor: m.count ? 'pointer' : 'default' }} onClick={() => m.count && setOpenMonth(openMonth === m.month ? null : m.month)}>
                      <TableCell sx={{ ...small, fontWeight: 700 }}>{m.label} {m.count ? (openMonth === m.month ? '▾' : '▸') : ''}</TableCell>
                      <TableCell align="right" sx={small}>{m.count}</TableCell>
                      <TableCell align="right" sx={small}>{money(m.expected_revenue)}</TableCell>
                      <TableCell align="right" sx={{ ...small, fontWeight: 700, color: 'var(--color-primary)' }}>{money(m.weighted_revenue)}</TableCell>
                      <TableCell align="right" sx={{ ...small, color: 'var(--success-text)' }}>{money(m.won_revenue)}</TableCell>
                      <TableCell sx={{ width: '30%' }}><Bar value={m.expected_revenue} inner={m.weighted_revenue} max={max} /></TableCell>
                    </TableRow>
                    {openMonth === m.month && m.opportunities.map((o) => (
                      <TableRow key={`o-${o.id}`} hover sx={{ cursor: 'pointer', bgcolor: 'var(--bg-app)' }} onClick={() => navigate(['crm', 'opportunities', String(o.id)])}>
                        <TableCell sx={{ ...small, pl: 4 }}>{o.name}</TableCell>
                        <TableCell sx={small}>{o.customer || '—'}</TableCell>
                        <TableCell align="right" sx={small}>{money(o.expected_revenue)}</TableCell>
                        <TableCell align="right" sx={small}>{money(o.weighted_revenue)} ({Math.round(o.probability)}%)</TableCell>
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
      <FilterBar>
        <TextField size="small" type="month" label="Month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <Typography sx={{ ...small, color: 'var(--text-secondary)' }}>Targets are set in CRM &gt; Settings &gt; Targets. Won = opportunities won in the month (expected revenue).</Typography>
      </FilterBar>
      {error && <Alert severity="error">{error}</Alert>}
      {!data && !error && <LoadingState />}
      {data && (
        <Card variant="outlined">
          <Table size="small">
            <TableHead><TableRow>
              {['Salesperson / Team', 'Target', 'Won', 'Achievement', '', 'Still to win', 'Weighted pipeline closing this month'].map((h, i) => <TableCell key={i} align={NUMERIC.has(h) ? 'right' : 'left'} sx={head}>{h}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
              {data.length === 0 && <TableRow><TableCell colSpan={7} sx={small}>No target for this month.</TableCell></TableRow>}
              {data.map((r) => (
                <TableRow key={r.id}>
                  <TableCell sx={{ ...small, fontWeight: 700 }}>{r.label} <Typography component="span" sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>({r.kind})</Typography></TableCell>
                  <TableCell align="right" sx={small}>{money(r.amount)}</TableCell>
                  <TableCell align="right" sx={{ ...small, color: 'var(--success-text)', fontWeight: 700 }}>{money(r.won_revenue)}</TableCell>
                  <TableCell align="right" sx={{ ...small, fontWeight: 700 }}>{pct(r.achievement)}</TableCell>
                  <TableCell sx={{ width: '20%' }}>
                    <LinearProgress variant="determinate" value={Math.min(100, r.achievement || 0)} color={(r.achievement || 0) >= 100 ? 'success' : 'primary'} sx={{ height: 8, borderRadius: 1 }} />
                  </TableCell>
                  <TableCell align="right" sx={small}>{money(r.gap)}</TableCell>
                  <TableCell align="right" sx={small}>{money(r.weighted_pipeline)}</TableCell>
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
    <Box>
      <PageHeader title={title} />
      <View />
    </Box>
  );
}

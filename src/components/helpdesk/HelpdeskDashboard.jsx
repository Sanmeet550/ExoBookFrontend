import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Card, Grid, MenuItem, TextField, Typography } from '@mui/material';
import { Refresh as RefreshIcon } from '@mui/icons-material';
import { LoadingState, PageHeader } from '../common/ui';
import { helpdeskService, helpdeskTeamService } from '../../services/resources/helpdeskService';
import { ChartCard, ColumnChart, HorizontalBarChart } from './HelpdeskCharts';

const KPI_DEFINITIONS = [
  { key: 'total', label: 'Total Tickets', color: 'var(--color-primary)' },
  { key: 'open', label: 'Open Tickets', color: 'var(--info)' },
  { key: 'mine', label: 'My Tickets', color: '#6D5BD0' },
  { key: 'unassigned', label: 'Unassigned Tickets', color: 'var(--warning)' },
  { key: 'overdue', label: 'Overdue Tickets', color: 'var(--danger)' },
  { key: 'resolved', label: 'Resolved Tickets', color: 'var(--success)' },
  { key: 'sla_breached', label: 'SLA Breached', color: 'var(--danger)' },
  { key: 'sla_achievement_rate', label: 'SLA Achievement Rate', color: 'var(--success)', suffix: '%' },
];

const displayKpi = (value, suffix = '') => (value === null || value === undefined ? '—' : `${value}${suffix}`);

function KpiCard({ label, value, color }) {
  return (
    <Card sx={{ p: 2.5, height: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
        <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 500, color: 'var(--text-secondary)' }}>{label}</Typography>
      </Box>
      <Typography sx={{ mt: 1, fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
    </Card>
  );
}

/**
 * HelpdeskDashboard
 *
 * variant="dashboard": KPIs and the current distribution of tickets.
 * variant="reporting": trends over time, resolution time and SLA performance.
 * All figures come from GET /helpdesk/dashboard for the active company and date range.
 */
export default function HelpdeskDashboard({ variant = 'dashboard' }) {
  const isReporting = variant === 'reporting';
  const [filters, setFilters] = useState({ date_from: '', date_to: '', team_id: '' });
  const [teams, setTeams] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await helpdeskService.dashboard(filters));
    } catch (err) {
      setError(err.message || 'Failed to load Helpdesk figures.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    helpdeskTeamService.getAll({ active_only: true }).then(setTeams).catch(() => setTeams([]));
  }, []);

  const setFilter = (name) => (event) => setFilters((current) => ({ ...current, [name]: event.target.value }));
  const kpis = data?.kpis;

  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <PageHeader
        title={isReporting ? 'Reporting' : 'Dashboard'}
        subtitle={isReporting ? 'Ticket trends, resolution time and SLA performance' : 'Where the tickets stand now'}
        actions={(
          <Box sx={{ display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: 1.5 }}>
            <TextField type="date" label="From" value={filters.date_from} onChange={setFilter('date_from')} />
            <TextField type="date" label="To" value={filters.date_to} onChange={setFilter('date_to')} />
            <TextField select label="Team" value={filters.team_id} onChange={setFilter('team_id')} sx={{ minWidth: 180 }}>
              <MenuItem value="" sx={{ fontSize: 'var(--font-base)' }}><em>All teams</em></MenuItem>
              {teams.map((team) => (
                <MenuItem key={team.id} value={team.id} sx={{ fontSize: 'var(--font-base)' }}>{team.name}</MenuItem>
              ))}
            </TextField>
            <Button variant="outlined" onClick={loadData} disabled={loading} startIcon={<RefreshIcon />} sx={{ height: 40 }}>
              Refresh
            </Button>
          </Box>
        )}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && !data && <LoadingState />}

      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            {KPI_DEFINITIONS.map((kpi) => (
              <Grid item xs={6} sm={4} md={3} key={kpi.key}>
                <KpiCard label={kpi.label} value={displayKpi(kpis[kpi.key], kpi.suffix)} color={kpi.color} />
              </Grid>
            ))}
          </Grid>

          {isReporting ? (
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}><ChartCard title="Tickets Created Over Time"><ColumnChart points={data.created_over_time} /></ChartCard></Grid>
              <Grid item xs={12} md={6}><ChartCard title="Tickets Resolved Over Time"><ColumnChart points={data.resolved_over_time} color="var(--success)" /></ChartCard></Grid>
              <Grid item xs={12} md={6}>
                <ChartCard title={`Average Resolution Time by Team (overall: ${displayKpi(kpis.avg_resolution_hours, ' h')})`}>
                  <HorizontalBarChart points={data.avg_resolution_by_team} suffix=" h" />
                </ChartCard>
              </Grid>
              <Grid item xs={12} md={6}><ChartCard title="SLA Performance"><HorizontalBarChart points={data.sla_performance} /></ChartCard></Grid>
              <Grid item xs={12} md={6}><ChartCard title="Tickets by Agent"><HorizontalBarChart points={data.by_agent} /></ChartCard></Grid>
              <Grid item xs={12} md={6}>
                <ChartCard title={`Tickets by Team (average rating: ${displayKpi(kpis.avg_rating, ' / 5')})`}>
                  <HorizontalBarChart points={data.by_team} />
                </ChartCard>
              </Grid>
            </Grid>
          ) : (
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}><ChartCard title="Tickets by Stage"><HorizontalBarChart points={data.by_stage} /></ChartCard></Grid>
              <Grid item xs={12} md={6}><ChartCard title="Tickets by Priority"><HorizontalBarChart points={data.by_priority} /></ChartCard></Grid>
              <Grid item xs={12} md={6}><ChartCard title="Tickets by Team"><HorizontalBarChart points={data.by_team} /></ChartCard></Grid>
              <Grid item xs={12} md={6}><ChartCard title="Tickets by Agent"><HorizontalBarChart points={data.by_agent} /></ChartCard></Grid>
            </Grid>
          )}
        </>
      )}
    </Box>
  );
}

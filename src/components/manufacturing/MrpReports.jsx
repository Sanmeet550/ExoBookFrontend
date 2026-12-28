import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Chip, CircularProgress, FormControl, InputLabel, ListItemText,
  MenuItem, Select, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { FileDownloadOutlined } from '@mui/icons-material';
import { EmptyState, FilterBar, LoadingState, Many2oneField, PageHeader } from '../common';
import { cellSx, errorText, headCellSx } from '../inventory/stockShared';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { reportService } from '../../services/resources/mrpService';
import { formatDateTime } from '../../utils/dateTime';
import { REPORT_FILTERS, filtersFor, reportCell, reportParams, reportQuery } from './mrpShared';

/**
 * Manufacturing > Manufacturing Reports (backend services/mrp/reports.py, MANUFACTURING.md "Reports"): ten reports
 * over the same filters (period, product, category, warehouse, work center, order status), KPI cards, the rows and
 * their totals, the reconciliation checks, and the CSV export (the existing download of the API client).
 */
const smallSx = { fontSize: 'var(--font-base)' };
const ORDER_STATES = [['draft', 'Draft'], ['confirmed', 'Confirmed'], ['progress', 'In Progress'], ['to_close', 'To Close'],
  ['done', 'Done'], ['cancel', 'Cancelled']];

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function ManufacturingReports() {
  const notify = useNotify();
  const { activeCompanyId } = useCompany();
  const companyDomain = activeCompanyId ? [['company_id', '=', Number(activeCompanyId)]] : [];
  const today = new Date();
  const [reports, setReports] = useState([]);
  const [name, setName] = useState('orders');
  const [filters, setFilters] = useState({
    date_from: iso(new Date(today.getFullYear(), today.getMonth(), 1)), date_to: iso(today),
    product_id: '', categ_id: '', warehouse_id: '', workcenter_id: '', states: [],
  });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const set = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  const used = REPORT_FILTERS[name] || [];
  const sent = filtersFor(name, filters);
  const sentKey = JSON.stringify(sent);

  useEffect(() => {
    reportService.list().then(setReports).catch((err) => setError(errorText(err, 'The reports could not be loaded.')));
  }, []);
  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    reportService.run(name, reportParams(JSON.parse(sentKey))).then((r) => alive && setData(r))
      .catch((err) => alive && setError(errorText(err, 'The report could not be loaded.')));
    return () => { alive = false; };
  }, [name, sentKey, activeCompanyId]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      await reportService.exportCsv(name, reportQuery(sent));
    } catch (err) {
      notify.error(errorText(err, 'The report could not be exported.'));
    } finally {
      setExporting(false);
    }
  };
  const current = reports.find((r) => r.name === name);
  const many2one = (key, label, model, domain = []) => (
    <Box sx={{ width: 200 }} key={key}>
      <Many2oneField label={label} model={model} domain={domain} value={filters[key]} onChange={(id) => set(key, id || '')} />
    </Box>
  );
  return (
    <Box>
      <PageHeader
        title="Manufacturing Reports"
        subtitle={current?.description}
        actions={(
          <Button variant="outlined" startIcon={exporting ? <CircularProgress size={14} /> : <FileDownloadOutlined />}
            disabled={exporting || !data} onClick={exportCsv}>Export CSV</Button>
        )}
      />
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        {reports.map((r) => (
          <Chip key={r.name} label={r.title} clickable sx={{ height: 32, px: 0.5, fontSize: 'var(--font-sm)', borderRadius: 'var(--radius-pill)' }} color={r.name === name ? 'primary' : 'default'}
            variant={r.name === name ? 'filled' : 'outlined'} onClick={() => setName(r.name)} />
        ))}
      </Stack>
      <FilterBar>
        {used.includes('date') && (
          <TextField size="small" type="date" label="From" value={filters.date_from} InputLabelProps={{ shrink: true }}
            onChange={(e) => set('date_from', e.target.value)} />
        )}
        {(used.includes('date') || used.includes('date_to')) && (
          <TextField size="small" type="date" label={used.includes('date') ? 'To' : 'At'} value={filters.date_to}
            InputLabelProps={{ shrink: true }} onChange={(e) => set('date_to', e.target.value)} />
        )}
        {used.includes('product') && many2one('product_id', 'Product', 'product')}
        {used.includes('categ') && many2one('categ_id', 'Product Category', 'product_category')}
        {used.includes('warehouse') && many2one('warehouse_id', 'Warehouse', 'warehouse', companyDomain)}
        {used.includes('workcenter') && many2one('workcenter_id', 'Work Center', 'mrp_workcenter', companyDomain)}
        {used.includes('states') && (
          <FormControl size="small" sx={{ width: 200 }}>
            <InputLabel>Status</InputLabel>
            <Select multiple label="Status" value={filters.states} onChange={(e) => set('states', e.target.value)}
              renderValue={(v) => v.map((s) => ORDER_STATES.find(([k]) => k === s)?.[1]).join(', ')}>
              {ORDER_STATES.map(([value, label]) => (
                <MenuItem key={value} value={value} dense>
                  <Checkbox size="small" checked={filters.states.includes(value)} /><ListItemText primary={label} />
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
      </FilterBar>
      {error && <Alert severity="error" sx={{ ...smallSx, mb: 1 }}>{error}</Alert>}
      {!data ? (!error && <LoadingState />) : <ReportBody data={data} />}
    </Box>
  );
}

function ReportBody({ data }) {
  const fmt = (value, type) => reportCell(value, type, (v) => formatDateTime(v, ''));
  return (
    <>
      <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        {data.kpis.map((k) => (
          <Card key={k.label} variant="outlined" sx={{ minWidth: 150 }}>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 1.25 } }}>
              <Typography sx={{ fontSize: 'var(--font-sm)', color: 'text.secondary' }}>{k.label}</Typography>
              <Typography sx={{ fontSize: 'var(--font-2xl)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{k.value == null ? '—' : fmt(k.value, 'qty')}</Typography>
            </CardContent>
          </Card>
        ))}
        {data.checks.map((c) => (
          <Chip key={c.label} size="small" variant="outlined" color={c.ok ? 'success' : 'error'} sx={{ alignSelf: 'center' }}
            label={`${c.ok ? '✓' : '✗'} ${c.label}`} />
        ))}
      </Stack>
      {!data.rows.length ? (
        <Card><EmptyState title="Nothing matches these filters." /></Card>
      ) : (
        <Card sx={{ overflowX: 'auto' }}>
          <Table size="small" sx={{ '& td, & th': { whiteSpace: 'nowrap' } }}>
            <TableHead>
              <TableRow>
                {data.columns.map((c) => (
                  <TableCell key={c.key} sx={headCellSx} align={c.type === 'text' || c.type === 'datetime' ? 'left' : 'right'}>{c.label}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {data.rows.map((row, i) => (
                <TableRow key={i} hover>
                  {data.columns.map((c) => (
                    <TableCell key={c.key} sx={cellSx} align={c.type === 'text' || c.type === 'datetime' ? 'left' : 'right'}>
                      {fmt(row[c.key], c.type)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              {Object.keys(data.totals || {}).some((k) => data.columns.some((c) => c.key === k)) && (
                <TableRow>
                  {data.columns.map((c, i) => (
                    <TableCell key={c.key} sx={{ ...cellSx, fontWeight: 700 }} align={i === 0 || c.type === 'text' || c.type === 'datetime' ? 'left' : 'right'}>
                      {i === 0 ? 'Total' : (c.key in data.totals ? fmt(data.totals[c.key], c.type) : '')}
                    </TableCell>
                  ))}
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}

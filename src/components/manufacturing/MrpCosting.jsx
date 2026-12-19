import { useEffect, useState } from 'react';
import {
  Alert, Box, Chip, CircularProgress, Link, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { cellSx, errorText, fmtQty, headCellSx } from '../inventory/stockShared';
import { moneyOf } from '../accounting/documentLines';
import { costingService, productionService } from '../../services/resources/mrpService';
import { navigate } from '../../navigation/router';
import { formatDate, formatDateTime } from '../../utils/dateTime';
import { costRows } from './mrpShared';

/**
 * Manufacturing costing (backend services/mrp/costing.py, MANUFACTURING.md "Costing"): the Cost Analysis tab of a
 * manufacturing order and Manufacturing > Reporting > Production Costs.
 */
const money = moneyOf('', 2);
const smallSx = { fontSize: '0.75rem' };
const KIND_LABELS = { labour: 'Labour', workcenter: 'Work Center', overhead: 'Overhead', subcontract: 'Subcontracting',
  variance: 'Variance' };
const signed = (value) => (value === null || value === undefined ? '' : `${Number(value) > 0 ? '+' : ''}${money(value)}`);

function EntryLink({ entry }) {
  return (
    <Link component="button" underline="hover" sx={smallSx} onClick={() => navigate(['accounting', 'entries', String(entry.id)])}>
      {entry.name || `Draft entry #${entry.id}`}
    </Link>
  );
}

/** The Cost Analysis tab: expected (BOM and routing, order quantity) against actual cost, cost lines, entries. */
export function CostAnalysis({ production }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    setError(null);
    productionService.cost(production.id).then((d) => alive && setData(d))
      .catch((err) => alive && setError(errorText(err, 'The cost could not be loaded.')));
    return () => { alive = false; };
  }, [production]);
  if (error) return <Alert severity="error" sx={smallSx}>{error}</Alert>;
  if (!data) return <CircularProgress size={18} />;
  const done = data.state === 'done';
  const actual = data.actual;
  const rows = costRows(data.estimate, done ? actual : null);
  return (
    <Box>
      <Typography sx={{ ...smallSx, color: 'text.secondary', mb: 1 }}>
        {done
          ? `Expected cost for the order against what it cost (${fmtQty(data.qty_produced)} produced).`
          : 'Expected cost of the order: components at their current cost, operations at their work center rates, '
            + 'overhead from the settings. The actual cost is recorded when the order is produced.'}
      </Typography>
      <Table size="small" sx={{ maxWidth: 640, mb: 2 }}>
        <TableHead>
          <TableRow>
            {['', 'Expected', ...(done ? ['Actual', 'Difference'] : [])].map((h) => (
              <TableCell key={h} align={h ? 'right' : 'left'} sx={headCellSx}>{h}</TableCell>))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell sx={{ ...cellSx, fontWeight: r.key === 'total' ? 700 : 400 }}>{r.label}</TableCell>
              <TableCell align="right" sx={cellSx}>{r.expected === null ? '—' : money(r.expected)}</TableCell>
              {done && <TableCell align="right" sx={{ ...cellSx, fontWeight: r.key === 'total' ? 700 : 400 }}>{money(r.actual)}</TableCell>}
              {done && (
                <TableCell align="right" sx={{ ...cellSx, color: r.difference > 0 ? 'error.main' : r.difference < 0 ? 'success.main' : undefined }}>
                  {r.difference === null ? '—' : signed(r.difference)}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {done && (
        <Stack direction="row" spacing={3} sx={{ mb: 2, flexWrap: 'wrap' }}>
          {[['Product value', money(actual.produced_value)], ['By-products', money(actual.byproduct_value)],
            ['Unit cost', actual.unit_cost === null ? '—' : money(actual.unit_cost)],
            ['Variance', signed(actual.variance)], ['Work in Progress left', money(actual.wip_balance)]].map(([label, value]) => (
            <Box key={label}>
              <Typography sx={{ fontSize: '0.6875rem', color: 'text.secondary' }}>{label}</Typography>
              <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{value}</Typography>
            </Box>
          ))}
        </Stack>
      )}
      {data.lines.length > 0 && (
        <>
          <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, mb: 0.5 }}>Cost lines</Typography>
          <Table size="small" sx={{ mb: 2 }}>
            <TableHead>
              <TableRow>
                {['Kind', 'Description', 'Minutes', 'Amount'].map((h) => (
                  <TableCell key={h} align={h === 'Minutes' || h === 'Amount' ? 'right' : 'left'} sx={headCellSx}>{h}</TableCell>))}
              </TableRow>
            </TableHead>
            <TableBody>
              {data.lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell sx={cellSx}>{KIND_LABELS[l.kind] || l.kind}</TableCell>
                  <TableCell sx={cellSx}>{l.description}</TableCell>
                  <TableCell align="right" sx={cellSx}>{l.minutes === null ? '' : fmtQty(l.minutes)}</TableCell>
                  <TableCell align="right" sx={cellSx}>{l.kind === 'variance' ? signed(l.amount) : money(l.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
      {data.entries.length > 0 && (
        <>
          <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, mb: 0.5 }}>Journal entries</Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                {['Entry', 'Date', 'Reference', 'State', 'Amount'].map((h) => (
                  <TableCell key={h} align={h === 'Amount' ? 'right' : 'left'} sx={headCellSx}>{h}</TableCell>))}
              </TableRow>
            </TableHead>
            <TableBody>
              {data.entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell sx={cellSx}><EntryLink entry={e} /></TableCell>
                  <TableCell sx={cellSx}>{formatDate(e.date)}</TableCell>
                  <TableCell sx={cellSx}>{e.ref}</TableCell>
                  <TableCell sx={cellSx}>{e.state === 'posted' ? 'Posted' : e.state === 'draft' ? 'Draft' : e.state}</TableCell>
                  <TableCell align="right" sx={cellSx}>{money(e.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </Box>
  );
}

/** Manufacturing > Reporting > Production Costs: done orders, their cost and where it went. */
export function ProductionCosts() {
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const [range, setRange] = useState({ date_from: iso(first), date_to: iso(today) });
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    setError(null);
    setRows(null);
    costingService.reconciliation(range).then((r) => alive && setRows(r))
      .catch((err) => alive && setError(errorText(err, 'The production costs could not be loaded.')));
    return () => { alive = false; };
  }, [range]);
  const sum = (key) => (rows || []).reduce((total, r) => total + Number(r[key] || 0), 0);
  const subcontracted = (rows || []).some((r) => Number(r.subcontract || 0) !== 0);
  const columns = [['material', 'Components'], ['labour', 'Labour'], ['workcenter', 'Work Centers'], ['overhead', 'Overhead'],
    ...(subcontracted ? [['subcontract', 'Subcontracting']] : []), ['total', 'Total Cost'], ['produced_value', 'Product Value'], ['byproduct_value', 'By-products'], ['variance', 'Variance'],
    ['wip_balance', 'WIP Left']];
  const unreconciled = (rows || []).filter((r) => !r.reconciled).length;
  return (
    <Box sx={{ p: 2 }}>
      <Typography sx={{ fontSize: '1.125rem', fontWeight: 700 }}>Production Costs</Typography>
      <Typography sx={{ fontSize: '0.8125rem', color: 'text.secondary', mb: 1.5 }}>
        Manufacturing orders done in the period: what they cost (components, labour, work centers, overhead) and where
        it went (the products made, by-products, the production variance). An order reconciles when its cost equals
        what it made plus its variance and nothing is left in Work in Progress.
      </Typography>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        {[['date_from', 'From'], ['date_to', 'To']].map(([field, label]) => (
          <TextField key={field} size="small" type="date" label={label} value={range[field]} InputLabelProps={{ shrink: true }}
            onChange={(e) => e.target.value && setRange((r) => ({ ...r, [field]: e.target.value }))} />
        ))}
        {rows && (
          <Chip size="small" color={unreconciled ? 'error' : 'success'} variant="outlined"
            label={unreconciled ? `${unreconciled} order(s) do not reconcile` : 'Every order reconciles'} />
        )}
      </Stack>
      {error && <Alert severity="error" sx={{ ...smallSx, mb: 1 }}>{error}</Alert>}
      {!rows ? (!error && <CircularProgress size={18} />) : !rows.length ? (
        <Typography sx={{ ...smallSx, color: 'text.secondary' }}>No manufacturing order was done in the period.</Typography>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small" sx={{ '& td, & th': { whiteSpace: 'nowrap' } }}>
            <TableHead>
              <TableRow>
                {['Order', 'Product', 'Done', 'Produced'].map((h) => <TableCell key={h} sx={headCellSx}>{h}</TableCell>)}
                {columns.map(([, label]) => <TableCell key={label} align="right" sx={headCellSx}>{label}</TableCell>)}
                <TableCell sx={headCellSx}>Reconciled</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.production_id} hover>
                  <TableCell sx={cellSx}>
                    <Link component="button" underline="hover" sx={smallSx}
                      onClick={() => navigate(['manufacturing', 'orders', String(r.production_id)])}>{r.name}</Link>
                  </TableCell>
                  <TableCell sx={cellSx}>{r.product_name}</TableCell>
                  <TableCell sx={cellSx}>{formatDateTime(r.date_done)}</TableCell>
                  <TableCell sx={cellSx}>{fmtQty(r.qty_produced)}</TableCell>
                  {columns.map(([key]) => (
                    <TableCell key={key} align="right" sx={cellSx}>{key === 'variance' ? signed(r[key]) : money(r[key])}</TableCell>
                  ))}
                  <TableCell sx={cellSx}>
                    {r.reconciled ? <Chip size="small" color="success" variant="outlined" label="Yes" sx={{ fontSize: '0.6875rem' }} />
                      : <Chip size="small" color="error" label={`Off by ${money(r.difference)}`} sx={{ fontSize: '0.6875rem' }} />}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell sx={{ ...cellSx, fontWeight: 700 }} colSpan={4}>Total</TableCell>
                {columns.map(([key]) => (
                  <TableCell key={key} align="right" sx={{ ...cellSx, fontWeight: 700 }}>
                    {key === 'variance' ? signed(sum(key)) : money(sum(key))}
                  </TableCell>
                ))}
                <TableCell sx={cellSx} />
              </TableRow>
            </TableBody>
          </Table>
        </Box>
      )}
    </Box>
  );
}

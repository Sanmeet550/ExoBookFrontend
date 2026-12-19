import { Fragment, useEffect, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Link, MenuItem, Paper, Tab, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { Many2oneField } from '../common';
import AppBreadcrumbs from '../AppBreadcrumbs';
import { useCompany } from '../../context/CompanyContext';
import { landedCostService } from '../../services/resources/valuationService';
import { openInvoices, openJournalEntry, openLandedCosts, openPurchaseOrder, openTransfer } from '../../navigation/recordLinks';
import { cellSx, fmtQty, headCellSx, sumQty } from './stockShared';
import { errorMessage } from './landedCostShared';

/**
 * Inventory > Valuation > Landed Cost Analysis (validated landed costs only; LANDED_COSTS.md "Reports").
 *   Analysis           amounts per day / month / vendor / product / receipt / cost type / cost product
 *   Product Costs      per received product line: original value, landed costs, final value and unit cost, and
 *                      the purchase order, receipt, vendor bills, landed costs and journal entries behind it
 */
const GROUPS = [['month', 'Month'], ['day', 'Day'], ['vendor', 'Vendor'], ['product', 'Product'], ['receipt', 'Receipt'],
  ['cost_type', 'Cost Type'], ['cost_product', 'Cost Product']];
const fieldSx = { InputProps: { sx: { fontSize: '0.75rem' } }, InputLabelProps: { shrink: true, sx: { fontSize: '0.75rem' } } };
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const downloadCsv = (name, header, rows) => {
  const text = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

function AnalysisTab({ companyId }) {
  const [groupBy, setGroupBy] = useState('month');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    setRows(null);
    landedCostService.analysis({ group_by: groupBy, date_from: dateFrom || undefined, date_to: dateTo || undefined })
      .then((r) => { if (alive) { setRows(Array.isArray(r) ? r : []); setError(null); } })
      .catch((err) => { if (alive) { setRows([]); setError(errorMessage(err, 'The analysis could not be loaded.')); } });
    return () => { alive = false; };
  }, [groupBy, dateFrom, dateTo, companyId]);
  const label = GROUPS.find(([k]) => k === groupBy)[1];
  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 1.5, mb: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField select size="small" label="Group by" value={groupBy} onChange={(e) => setGroupBy(e.target.value)} sx={{ width: 170 }} {...fieldSx}>
          {GROUPS.map(([k, v]) => <MenuItem key={k} value={k} sx={{ fontSize: '0.75rem' }}>{v}</MenuItem>)}
        </TextField>
        <TextField type="date" size="small" label="From" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} {...fieldSx} />
        <TextField type="date" size="small" label="To" value={dateTo} onChange={(e) => setDateTo(e.target.value)} {...fieldSx} />
        <Button size="small" variant="outlined" sx={{ textTransform: 'none', fontSize: '0.7rem' }} disabled={!rows?.length}
          onClick={() => downloadCsv(`landed-cost-analysis-${groupBy}.csv`, [label, 'Landed Costs', 'Amount', 'To Stock', 'To COGS'],
            rows.map((r) => [r.label, r.count, r.amount, r.to_stock, r.to_expense]))}>
          Export
        </Button>
      </Box>
      {error && <Alert severity="error" sx={{ mb: 1, fontSize: '0.75rem' }}>{error}</Alert>}
      {rows === null ? <CircularProgress size={20} /> : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead sx={{ bgcolor: '#F8FAFC' }}>
              <TableRow>
                <TableCell sx={headCellSx}>{label}</TableCell>
                <TableCell sx={headCellSx} align="right">Landed Costs</TableCell>
                <TableCell sx={headCellSx} align="right">Amount</TableCell>
                <TableCell sx={headCellSx} align="right">To Stock</TableCell>
                <TableCell sx={headCellSx} align="right">To COGS</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={5} align="center" sx={{ ...cellSx, py: 3, color: '#94A3B8' }}>No validated landed cost.</TableCell></TableRow>
              )}
              {rows.map((r) => (
                <TableRow key={`${r.key}-${r.key_id}`} hover>
                  <TableCell sx={cellSx}>{r.label || '—'}</TableCell>
                  <TableCell sx={cellSx} align="right">{r.count}</TableCell>
                  <TableCell sx={cellSx} align="right">{fmtQty(r.amount)}</TableCell>
                  <TableCell sx={cellSx} align="right">{fmtQty(r.to_stock)}</TableCell>
                  <TableCell sx={cellSx} align="right">{fmtQty(r.to_expense)}</TableCell>
                </TableRow>
              ))}
              {rows.length > 0 && (
                <TableRow>
                  <TableCell sx={cellSx}><strong>Total</strong></TableCell>
                  <TableCell sx={cellSx} />
                  {['amount', 'to_stock', 'to_expense'].map((k) => (
                    <TableCell key={k} sx={cellSx} align="right"><strong>{fmtQty(sumQty(rows.map((r) => r[k])))}</strong></TableCell>
                  ))}
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}

function ProductCostsTab({ companyId }) {
  const [productId, setProductId] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [expanded, setExpanded] = useState(null);
  useEffect(() => {
    let alive = true;
    setRows(null);
    landedCostService.productCosts({ product_id: productId || undefined, limit: 300 })
      .then((r) => { if (alive) { setRows(Array.isArray(r) ? r : []); setError(null); } })
      .catch((err) => { if (alive) { setRows([]); setError(errorMessage(err, 'The product costs could not be loaded.')); } });
    return () => { alive = false; };
  }, [productId, companyId]);
  const link = (text, onClick) => <Link component="button" sx={{ fontSize: '0.75rem' }} onClick={onClick}>{text}</Link>;
  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 1.5, mb: 1.5, alignItems: 'center' }}>
        <Box sx={{ width: 320 }}>
          <Many2oneField label="Product" model="product" value={productId} onChange={(id) => setProductId(id || '')} />
        </Box>
        <Button size="small" variant="outlined" sx={{ textTransform: 'none', fontSize: '0.7rem' }} disabled={!rows?.length}
          onClick={() => downloadCsv('landed-product-costs.csv',
            ['Product', 'Receipt', 'Purchase Order', 'Quantity', 'Original Value', 'Original Unit Cost', 'Landed Cost',
              'Price Difference', 'Final Value', 'Final Unit Cost', 'Landed Costs'],
            rows.map((r) => [r.product_name, r.picking_name, r.purchase_order_name, r.quantity, r.original_value, r.original_unit_cost,
              r.landed_cost, r.price_difference, r.final_value, r.final_unit_cost, (r.landed_costs || []).map((c) => c.name).join(' ')]))}>
          Export
        </Button>
      </Box>
      {error && <Alert severity="error" sx={{ mb: 1, fontSize: '0.75rem' }}>{error}</Alert>}
      {rows === null ? <CircularProgress size={20} /> : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead sx={{ bgcolor: '#F8FAFC' }}>
              <TableRow>
                {['Product', 'Receipt', 'Purchase Order', 'Vendor Bills', 'Quantity', 'Original Value', 'Original Unit Cost',
                  'Landed Cost', 'Price Difference', 'Final Value', 'Final Unit Cost', 'Landed Costs'].map((h, i) => (
                  <TableCell key={h} sx={headCellSx} align={i >= 4 && i <= 10 ? 'right' : 'left'}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={12} align="center" sx={{ ...cellSx, py: 3, color: '#94A3B8' }}>No received goods with landed costs.</TableCell></TableRow>
              )}
              {rows.map((r) => (
                <Fragment key={r.move_id}>
                  <TableRow hover onClick={() => setExpanded(expanded === r.move_id ? null : r.move_id)} sx={{ cursor: 'pointer' }}>
                    <TableCell sx={cellSx}>{r.product_name}</TableCell>
                    <TableCell sx={cellSx}>{r.picking_id ? link(r.picking_name, () => openTransfer(r.picking_id)) : ''}</TableCell>
                    <TableCell sx={cellSx}>{r.purchase_order_id ? link(r.purchase_order_name, () => openPurchaseOrder(r.purchase_order_id)) : ''}</TableCell>
                    <TableCell sx={cellSx}>
                      {(r.bill_ids || []).map((id) => <Box key={id} component="span" sx={{ mr: 0.75 }}>{link(`#${id}`, () => openInvoices('purchase', null, id))}</Box>)}
                    </TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(r.quantity)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(r.original_value)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(r.original_unit_cost)}</TableCell>
                    <TableCell sx={cellSx} align="right"><strong>{fmtQty(r.landed_cost)}</strong></TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(r.price_difference)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(r.final_value)}</TableCell>
                    <TableCell sx={cellSx} align="right">{fmtQty(r.final_unit_cost)}</TableCell>
                    <TableCell sx={cellSx}>
                      {(r.landed_costs || []).map((c) => (
                        <Box key={c.id} component="span" sx={{ mr: 0.75 }}>
                          {link(c.name, (e) => { e.stopPropagation(); openLandedCosts({ ids: [c.id], label: c.name }, c.id); })}
                        </Box>
                      ))}
                    </TableCell>
                  </TableRow>
                  {expanded === r.move_id && (r.landed_costs || []).map((c) => (
                    <TableRow key={`${r.move_id}-${c.id}`} sx={{ bgcolor: '#F8FAFC' }}>
                      <TableCell sx={{ ...cellSx, pl: 4 }} colSpan={7}>
                        {c.name}: {(c.lines || []).map((l) => `${l.name} ${fmtQty(l.amount)}`).join(', ')}
                      </TableCell>
                      <TableCell sx={cellSx} align="right">{fmtQty(c.amount)}</TableCell>
                      <TableCell sx={cellSx} colSpan={2} align="right">to stock {fmtQty(c.to_stock)}</TableCell>
                      <TableCell sx={cellSx} colSpan={2}>
                        {(c.account_move_ids || []).map((id) => <Box key={id} component="span" sx={{ mr: 0.75 }}>{link(`Entry #${id}`, () => openJournalEntry(id))}</Box>)}
                      </TableCell>
                    </TableRow>
                  ))}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}

export default function LandedCostAnalysis() {
  const { activeCompanyId } = useCompany();
  const [tab, setTab] = useState(0);
  return (
    <Box>
      <AppBreadcrumbs items={[{ label: 'Inventory' }, { label: 'Landed Cost Analysis' }]} />
      <Typography sx={{ fontSize: '1rem', fontWeight: 600, color: '#0F172A', mb: 0.5 }}>Landed Cost Analysis</Typography>
      <Typography sx={{ fontSize: '0.75rem', color: '#64748B', mb: 1.5 }}>
        Validated landed costs only. Amounts in the company currency; reversals are included with negative amounts.
      </Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 1.5, minHeight: 32, '& .MuiTab-root': { minHeight: 32, fontSize: '0.75rem', textTransform: 'none' } }}>
        <Tab label="Analysis" />
        <Tab label="Product Cost Analysis" />
      </Tabs>
      {tab === 0 ? <AnalysisTab companyId={activeCompanyId} /> : <ProductCostsTab companyId={activeCompanyId} />}
    </Box>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  Paper, Typography,
} from '@mui/material';
import { PublicOutlined } from '@mui/icons-material';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { localizationService } from '../../services/resources/accountService';
import { SettingsScreen } from '../inventory/InventorySettings';
import { actionSx, errorText } from '../inventory/stockShared';

/**
 * Accounting > Configuration > Settings: the fiscal localization of the active company (its country's taxes, accounts
 * and fiscal positions), the default taxes and accounts, and the invoicing policies of new products.
 * Backend: services/account/localization.py, api/config.py. ACCOUNTING.md "Fiscal localizations".
 */
const SECTIONS = [
  { category: 'Accounting', title: 'Taxes and Accounts', subtitle: 'Defaults of new products, orders, invoices and bills.',
    hidden: ['accounting.fiscal_localization', 'landed_cost.enabled'] },
  { category: 'Accounting', title: 'Landed Costs', keys: ['landed_cost.enabled'],
    subtitle: 'Add freight, customs, insurance ... to the cost of received goods (Inventory › Landed Costs). Each landed cost '
      + 'product sets its distribution method (Master › Product); each landed cost document its journal.' },
  { category: 'Sales', title: 'Customer Invoices', subtitle: 'Each product sets its own policy (Master › Product).', keys: ['sales.invoice_policy'] },
  { category: 'Purchase', title: 'Vendor Bills', subtitle: 'Each product sets its own policy (Master › Product).',
    keys: ['purchase.bill_control', 'purchase.price_variance_tolerance'] },
];
/** Which records a setting offers. */
const DOMAINS = {
  'accounting.default_sales_tax_id': [['type_tax_use', '=', 'sale'], ['active', '=', true]],
  'accounting.default_purchase_tax_id': [['type_tax_use', '=', 'purchase'], ['active', '=', true]],
  'accounting.receivable_account_id': [['account_type', '=', 'asset_receivable'], ['deprecated', '=', false]],
  'accounting.payable_account_id': [['account_type', '=', 'liability_payable'], ['deprecated', '=', false]],
};

function Localization({ onChanged }) {
  const notify = useNotify();
  const { can } = useAuth();
  const { activeCompanyId } = useCompany();
  const [packs, setPacks] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [toProducts, setToProducts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      setPacks(await localizationService.getAll());
    } catch (err) {
      setPacks([]);
      setError(errorText(err, 'The fiscal localizations could not be loaded.'));
    }
  }, [activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
  }, [load]);

  const install = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await localizationService.install({ code: chosen.code, apply_to_products: toProducts });
      const { taxes = 0 } = result.created;
      notify.success(`${result.name} is active: ${taxes} tax(es) created${result.products_updated ? `, ${result.products_updated} product(s) updated` : ''}.`);
      setChosen(null);
      load();
      onChanged();
    } catch (err) {
      setError(errorText(err, 'The localization could not be activated.'));
    } finally {
      setBusy(false);
    }
  };

  const canInstall = can('account_tax', 'create');
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2, borderColor: 'var(--border-color)', borderRadius: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <PublicOutlined sx={{ fontSize: 20, color: 'var(--color-primary)' }} />
        <Typography sx={{ fontSize: 'var(--font-lg)', fontWeight: 700, color: 'var(--text-primary)' }}>Fiscal Localization</Typography>
        {packs === null && <CircularProgress size={14} />}
      </Box>
      <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mb: 1 }}>
        Creates the taxes, tax groups, accounts and fiscal positions of a country for the active company. Taxes you changed are never
        overwritten. It is a starting configuration: have the rates and treatments checked by your tax advisor.
      </Typography>
      {error && !chosen && <Alert severity="error" sx={{ mb: 1, fontSize: 'var(--font-sm)' }} onClose={() => setError(null)}>{error}</Alert>}
      {(packs || []).map((pack) => (
        <Box key={pack.code} sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.25, borderBottom: '1px solid var(--bg-subtle)' }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
              <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--text-primary)' }}>{pack.name}</Typography>
              {pack.active && <Chip size="small" label="Active" color="success" sx={{ height: 22, fontSize: 'var(--font-xs)' }} />}
              {!pack.active && pack.installed && <Chip size="small" label="Installed" sx={{ height: 22, fontSize: 'var(--font-xs)' }} />}
              {pack.recommended && !pack.installed && <Chip size="small" label="Company's country" color="info" sx={{ height: 22, fontSize: 'var(--font-xs)' }} />}
            </Box>
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>{pack.taxes} taxes. {pack.note}</Typography>
          </Box>
          {canInstall && (
            <Button size="small" variant={pack.installed ? 'text' : 'outlined'} sx={actionSx}
              onClick={() => { setError(null); setToProducts(!pack.installed); setChosen(pack); }}>
              {pack.installed ? 'Load again' : 'Activate'}
            </Button>
          )}
        </Box>
      ))}
      <Dialog open={Boolean(chosen)} onClose={busy ? undefined : () => setChosen(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>{chosen?.installed ? 'Load again' : 'Activate'}: {chosen?.name}</DialogTitle>
        <DialogContent>
          {error && <Alert severity="error" sx={{ mb: 1, fontSize: 'var(--font-base)' }}>{error}</Alert>}
          <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>
            Missing taxes, groups, accounts and fiscal positions are added. What exists already stays as it is, with your changes.
          </Typography>
          <FormControlLabel sx={{ mt: 1, '& .MuiFormControlLabel-label': { fontSize: 'var(--font-base)' } }}
            control={<Checkbox size="small" checked={toProducts} onChange={(e) => setToProducts(e.target.checked)} />}
            label="Give the default taxes to the existing products that have none" />
        </DialogContent>
        <DialogActions>
          <Button size="small" sx={actionSx} onClick={() => setChosen(null)} disabled={busy}>Cancel</Button>
          <Button size="small" variant="contained" sx={actionSx} onClick={install} disabled={busy} startIcon={busy ? <CircularProgress size={12} /> : null}>
            {chosen?.installed ? 'Load again' : 'Activate'}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}

export default function AccountingSettings() {
  const [reloadKey, setReloadKey] = useState(0);
  return (
    <SettingsScreen
      title="Accounting Settings"
      intro="Settings of the active company."
      sections={SECTIONS}
      domains={DOMAINS}
      reloadKey={reloadKey}
      header={<Localization onChanged={() => setReloadKey((key) => key + 1)} />}
    />
  );
}

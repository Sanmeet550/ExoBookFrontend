import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper,
  TextField, Typography,
} from '@mui/material';
import { EditOutlined, RestartAlt, TuneOutlined } from '@mui/icons-material';
import { useAuth } from '../../context/AuthContext';
import { PageHeader } from '../common/ui';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { configService } from '../../services/resources/configService';
import { valuationService } from '../../services/resources/valuationService';
import { searchService } from '../../services/searchService';
import { Many2oneField } from '../common';
import { actionSx, errorText, useStockLookups } from './stockShared';

/**
 * Inventory > Configuration > Settings. As in Odoo, the Costing Method and Inventory Valuation are not here: they
 * are fields of the product category (Master › Product Category, api/product.py).
 * Backend: api/config.py, services/config/ (the value of the most specific scope wins: product category, its
 * parents, the company, all companies, the default). CONFIGURATION_GUIDE.md, INVENTORY_VALUATION_LOGIC.md.
 *
 * The costing method is changed through the costing change (POST /valuation/costing-change): the stock on hand is
 * revalued at the new method in the same transaction, so the valuation stays exact. Other valuation settings are
 * refused while stock is on hand in the scope when they would change how it is valued.
 *
 * SettingsScreen is shared with Accounting > Configuration > Settings.
 */
const COSTING_KEY = 'valuation.costing_method';
const VALUATION_KEY = 'valuation.valuation_method';
const fieldSx = { InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { shrink: true, sx: { fontSize: 'var(--font-sm)' } } };

/** The name of the record a setting points to. */
function RecordName({ model, id }) {
  const [name, setName] = useState('');
  useEffect(() => {
    let alive = true;
    searchService.names(model, [id]).then((names) => alive && setName(names.get(id) || `#${id}`)).catch(() => alive && setName(`#${id}`));
    return () => {
      alive = false;
    };
  }, [model, id]);
  return name;
}

const valueLabel = (setting, value, lookups) => {
  if (value === null || value === undefined || value === '') return 'Not set';
  if (setting.type === 'boolean') return value ? 'Yes' : 'No';
  if (setting.type === 'selection') return setting.options.find((o) => o.value === value)?.label || value;
  if (setting.type === 'many2one' && setting.model === 'warehouse') return lookups?.name.warehouse(value) || `#${value}`;
  if (setting.type === 'many2one' && setting.model) return <RecordName model={setting.model} id={value} />;
  return String(value);
};

const sourceLabel = (resolved, categId, categoryName) => {
  switch (resolved?.source_scope) {
    case 'product_category':
      return resolved.source_id === categId ? 'Set on this category' : `From parent category ${categoryName(resolved.source_id)}`;
    case 'company': return categId ? 'Company default' : 'Set for this company';
    case 'warehouse': return 'Set on a warehouse';
    case 'global': return 'All companies';
    default: return 'Default';
  }
};

/** Edit one setting at one scope: value, reason (financial settings), and the impact on the stock on hand. */
function SettingDialog({ open, setting, scope, scopeId, title, lookups, domain, onClose, onSaved }) {
  const notify = useNotify();
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [impact, setImpact] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const costing = setting?.key === COSTING_KEY;

  useEffect(() => {
    if (!open || !setting) return;
    setValue(setting.effective_value ?? '');
    setReason('');
    setError(null);
    setImpact(null);
    if ([COSTING_KEY, VALUATION_KEY].includes(setting.key)) {
      configService.impact({ key: setting.key, scope, scope_id: scopeId }).then(setImpact).catch(() => setImpact(null));
    }
  }, [open, setting, scope, scopeId]);

  if (!setting) return null;
  const toValue = (raw) => {
    if (setting.type === 'boolean') return raw === true || raw === 'true';
    if (setting.type === 'integer' || setting.type === 'many2one') return raw === '' ? null : Number(raw);
    return raw === '' ? null : raw;
  };
  const unchanged = toValue(value) === setting.effective_value;
  const needsReason = setting.financial;
  const stockInScope = impact?.valuation_layers_in_stock > 0;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (costing) {
        const changed = await valuationService.costingChange({ scope, scope_id: scope === 'company' ? null : scopeId, costing_method: value, reason });
        notify.success(changed.length ? `Costing method changed: ${changed.length} product(s) in stock revalued.` : 'Costing method changed.');
      } else {
        await configService.set({ key: setting.key, value: toValue(value), scope, scope_id: scopeId, reason: reason.trim() || null });
        notify.success(`${setting.label} changed.`);
      }
      onSaved();
    } catch (err) {
      setError(errorText(err, 'The setting could not be changed.'));
    } finally {
      setBusy(false);
    }
  };

  const options = setting.type === 'boolean'
    ? [{ value: true, label: 'Yes' }, { value: false, label: 'No' }]
    : setting.options || [];
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>{setting.label}{title ? `: ${title}` : ''}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>}
        {setting.help && <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>{setting.help}</Typography>}
        {setting.type === 'many2one' && setting.model ? (
          // type-ahead on the setting's table (e.g. warehouse)
          <Many2oneField label={setting.label} model={setting.model} domain={domain} value={value ?? ''} onChange={(id) => setValue(id)}
            selectedLabel={(setting.model === 'warehouse' && lookups?.name.warehouse(value)) || undefined} fontSize="var(--font-base)" />
        ) : ['selection', 'boolean', 'many2one'].includes(setting.type) ? (
          <TextField select label={setting.label} size="small" value={value ?? ''} onChange={(e) => setValue(e.target.value)} {...fieldSx}>
            {options.map((o) => <MenuItem key={String(o.value)} value={o.value} sx={{ fontSize: 'var(--font-base)' }}>{o.label}</MenuItem>)}
          </TextField>
        ) : (
          <TextField label={setting.label} size="small" value={value ?? ''} onChange={(e) => setValue(e.target.value)}
            inputProps={{ inputMode: 'decimal' }} {...fieldSx} />
        )}
        {costing && stockInScope && (
          <Alert severity="info" sx={{ fontSize: 'var(--font-sm)' }}>
            {impact.valuation_layers_in_stock} valuation layer(s) hold stock here. The stock on hand is revalued at the new
            method today (a revaluation out at the old value and in at the new one, with its journal entry).
          </Alert>
        )}
        {!costing && stockInScope && (
          <Alert severity="warning" sx={{ fontSize: 'var(--font-sm)' }}>{impact.message}</Alert>
        )}
        {needsReason && (
          <TextField label="Reason" required size="small" multiline value={reason} onChange={(e) => setReason(e.target.value)}
            helperText="This setting affects valuation: the reason is kept in the change history." {...fieldSx}
            FormHelperTextProps={{ sx: { fontSize: 'var(--font-sm)' } }} />
        )}
      </DialogContent>
      <DialogActions>
        <Button size="small" sx={actionSx} onClick={onClose} disabled={busy}>Cancel</Button>
        <Button size="small" variant="contained" sx={actionSx} onClick={submit}
          disabled={busy || unchanged || (needsReason && !reason.trim()) || (!costing && stockInScope)}
          startIcon={busy ? <CircularProgress size={12} /> : null}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function SettingRow({ setting, sourceText, lookups, canEdit, canReset, onEdit, onReset }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.25, borderBottom: '1px solid var(--bg-subtle)' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--text-primary)' }}>{setting.label}</Typography>
        {setting.help && <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>{setting.help}</Typography>}
      </Box>
      <Box sx={{ textAlign: 'right', minWidth: 200 }}>
        <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--color-primary)' }}>
          {valueLabel(setting, setting.effective_value, lookups)}
        </Typography>
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)' }}>{sourceText}</Typography>
      </Box>
      <Box sx={{ display: 'flex', gap: 0.5, width: 150, justifyContent: 'flex-end' }}>
        {canEdit && (
          <Button size="small" sx={actionSx} startIcon={<EditOutlined sx={{ fontSize: 16 }} />} onClick={() => onEdit(setting)}>Change</Button>
        )}
        {canEdit && canReset && (
          <Button size="small" color="inherit" sx={actionSx} startIcon={<RestartAlt sx={{ fontSize: 16 }} />} onClick={() => onReset(setting)}>
            Inherit
          </Button>
        )}
      </Box>
    </Box>
  );
}

/** Reset a setting to the inherited value (asks the reason of financial settings). */
const useReset = (scope, scopeId, reload) => {
  const notify = useNotify();
  return async (setting, onError) => {
    const reason = setting.financial ? window.prompt(`Reason for using the inherited ${setting.label.toLowerCase()}:`) : '';
    if (setting.financial && !reason?.trim()) return;
    if (!setting.financial && !window.confirm(`Use the inherited ${setting.label.toLowerCase()}?`)) return;
    try {
      await configService.reset({ key: setting.key, scope, scope_id: scopeId, reason: reason?.trim() || null });
      notify.success(`${setting.label}: the inherited value applies.`);
      reload();
    } catch (err) {
      onError(errorText(err, 'The setting could not be reset.'));
    }
  };
};

// ---------------------------------------------------------------- Inventory > Configuration > Settings
// Costing method and inventory valuation are fields of the product category (Master › Product Category); landed
// costs are enabled in Accounting › Configuration › Settings.
const SECTIONS = [
  { category: 'Valuation', title: 'Valuation', subtitle: 'Accounting of the stock: accounts, journals and checks.' },
  { category: 'Inventory', title: 'Operations', subtitle: 'Receipts, deliveries, reservations and adjustments.' },
];

export default function InventorySettings() {
  return (
    <SettingsScreen
      title="Inventory Settings"
      intro={'Rules of the active company. The costing method and inventory valuation are set on each product category '
        + '(Master › Product Category); a warehouse can set its own operation rules.'}
      sections={SECTIONS}
    />
  );
}

/**
 * The settings of the active company, in sections.
 *   sections   [{ category, title, subtitle, keys, hidden }]: the settings of a category, or only / all but some keys
 *   domains    { key: domain } which records a many2one setting offers; those of other tables than warehouses are
 *              editable only with a screen that gives `domains`
 *   header     shown above the sections; reloadKey: change it to load the values again
 */
export function SettingsScreen({ title, intro, sections, domains = null, header = null, reloadKey = 0 }) {
  const { can, refreshApplications } = useAuth();
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const categories = [...new Set(sections.map((s) => s.category))]; // two sections may show one category
      setRows((await Promise.all(categories.map((category) => configService.effective({ category })))).flat());
      setError(null);
    } catch (err) {
      setError(errorText(err, 'The settings could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, sections, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  // A setting may show or hide menus (Enable Landed Costs): the navigation is read again after each change.
  const changed = useCallback(() => {
    load();
    refreshApplications?.();
  }, [load, refreshApplications]);
  const reset = useReset('company', activeCompanyId, changed);
  const canWrite = can('config_value', 'write');
  const canApprove = can('config_value', 'approve');
  const grouped = useMemo(() => sections.map((section) => {
    const own = rows.filter((r) => r.category === section.category && r.scopes.includes('company')
      && (!section.keys || section.keys.includes(r.key)) && !section.hidden?.includes(r.key));
    const groups = [...new Set(own.map((r) => r.group || 'General'))];
    return { ...section, groups: groups.map((g) => ({ name: g, settings: own.filter((r) => (r.group || 'General') === g) })) };
  }), [rows, sections]);

  return (
    <Box>
      <PageHeader title={title} subtitle={intro} titleAdornment={loading && <CircularProgress size={16} />} />
      {header}
      {error && <Alert severity="error" sx={{ mb: 2, fontSize: 'var(--font-base)' }} onClose={() => setError(null)}>{error}</Alert>}
      {grouped.map((section) => (
        <Paper key={section.title} variant="outlined" sx={{ p: { xs: 2, md: 3 }, mb: 2.5, borderColor: 'var(--border-color)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-sm)' }}>
          <Typography sx={{ fontSize: 'var(--font-xl)', fontWeight: 600, color: 'var(--text-primary)' }}>{section.title}</Typography>
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mb: 1 }}>{section.subtitle}</Typography>
          {section.groups.map((group) => (
            <Box key={group.name} sx={{ mb: 1 }}>
              <Typography component="h3" sx={{ mt: 2.5, pb: 1, fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--color-primary)', borderBottom: '1px solid var(--border-color)' }}>{group.name}</Typography>
              {group.settings.map((setting) => {
                const isCosting = setting.key === COSTING_KEY;
                const canEdit = canWrite && (!setting.financial || canApprove) && (!isCosting || can('product_cost', 'approve'))
                  && (setting.type !== 'many2one' || setting.model === 'warehouse' || Boolean(domains));
                return (
                  <SettingRow key={setting.key} setting={setting} lookups={lookups}
                    sourceText={sourceLabel({ source_scope: setting.effective_source_scope, source_id: setting.effective_source_id }, null, () => '')}
                    canEdit={canEdit}
                    canReset={!isCosting && setting.effective_source_scope === 'company'}
                    onEdit={setEditing} onReset={(s) => reset(s, setError)} />
                );
              })}
            </Box>
          ))}
        </Paper>
      ))}
      <SettingDialog open={Boolean(editing)} setting={editing} scope="company" scopeId={activeCompanyId} lookups={lookups}
        domain={domains?.[editing?.key]}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); changed(); }} />
    </Box>
  );
}

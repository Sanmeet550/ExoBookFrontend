import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper,
  TextField, Typography,
} from '@mui/material';
import { EditOutlined, RestartAlt, TuneOutlined } from '@mui/icons-material';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useNotify } from '../../context/NotificationContext';
import { configService } from '../../services/resources/configService';
import { valuationService } from '../../services/resources/valuationService';
import { searchService } from '../../services/searchService';
import { Many2oneField } from '../common';
import { actionSx, errorText, useStockLookups } from './stockShared';

/**
 * Inventory > Configuration > Settings, and the Inventory Valuation section of a product category (as in Odoo:
 * Costing Method and Inventory Valuation on the category, company defaults in the settings).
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
const fieldSx = { InputProps: { sx: { fontSize: '0.8rem' } }, InputLabelProps: { shrink: true, sx: { fontSize: '0.8rem' } } };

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
      <DialogTitle sx={{ fontSize: '0.9375rem', fontWeight: 600 }}>{setting.label}{title ? `: ${title}` : ''}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error" sx={{ fontSize: '0.75rem' }}>{error}</Alert>}
        {setting.help && <Typography sx={{ fontSize: '0.75rem', color: '#475569' }}>{setting.help}</Typography>}
        {setting.type === 'many2one' && setting.model ? (
          // type-ahead on the setting's table (e.g. warehouse)
          <Many2oneField label={setting.label} model={setting.model} domain={domain} value={value ?? ''} onChange={(id) => setValue(id)}
            selectedLabel={(setting.model === 'warehouse' && lookups?.name.warehouse(value)) || undefined} fontSize="0.8rem" />
        ) : ['selection', 'boolean', 'many2one'].includes(setting.type) ? (
          <TextField select label={setting.label} size="small" value={value ?? ''} onChange={(e) => setValue(e.target.value)} {...fieldSx}>
            {options.map((o) => <MenuItem key={String(o.value)} value={o.value} sx={{ fontSize: '0.8rem' }}>{o.label}</MenuItem>)}
          </TextField>
        ) : (
          <TextField label={setting.label} size="small" value={value ?? ''} onChange={(e) => setValue(e.target.value)}
            inputProps={{ inputMode: 'decimal' }} {...fieldSx} />
        )}
        {costing && stockInScope && (
          <Alert severity="info" sx={{ fontSize: '0.72rem' }}>
            {impact.valuation_layers_in_stock} valuation layer(s) hold stock here. The stock on hand is revalued at the new
            method today (a revaluation out at the old value and in at the new one, with its journal entry).
          </Alert>
        )}
        {!costing && stockInScope && (
          <Alert severity="warning" sx={{ fontSize: '0.72rem' }}>{impact.message}</Alert>
        )}
        {needsReason && (
          <TextField label="Reason" required size="small" multiline value={reason} onChange={(e) => setReason(e.target.value)}
            helperText="This setting affects valuation: the reason is kept in the change history." {...fieldSx}
            FormHelperTextProps={{ sx: { fontSize: '0.65rem' } }} />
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
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.25, borderBottom: '1px solid #F1F5F9' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#0F172A' }}>{setting.label}</Typography>
        {setting.help && <Typography sx={{ fontSize: '0.68rem', color: '#64748B' }}>{setting.help}</Typography>}
      </Box>
      <Box sx={{ textAlign: 'right', minWidth: 200 }}>
        <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#262755' }}>
          {valueLabel(setting, setting.effective_value, lookups)}
        </Typography>
        <Typography sx={{ fontSize: '0.65rem', color: '#94A3B8' }}>{sourceText}</Typography>
      </Box>
      <Box sx={{ display: 'flex', gap: 0.5, width: 150, justifyContent: 'flex-end' }}>
        {canEdit && (
          <Button size="small" sx={actionSx} startIcon={<EditOutlined sx={{ fontSize: 14 }} />} onClick={() => onEdit(setting)}>Change</Button>
        )}
        {canEdit && canReset && (
          <Button size="small" color="inherit" sx={actionSx} startIcon={<RestartAlt sx={{ fontSize: 14 }} />} onClick={() => onReset(setting)}>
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

// ---------------------------------------------------------------- product category section
/**
 * Inventory Valuation of a product category (Master > Product Category form): costing method and inventory
 * valuation, set here or inherited from the parent category / the company.
 */
export function CategoryValuation({ categId, categories = [] }) {
  const { can } = useAuth();
  const { activeCompanyId } = useCompany();
  const [settings, setSettings] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!categId) return;
    setLoading(true);
    try {
      const rows = await configService.effective({ categ_id: categId, category: 'Valuation' });
      setSettings(rows.filter((r) => [COSTING_KEY, VALUATION_KEY].includes(r.key)));
      setError(null);
    } catch (err) {
      setError(errorText(err, 'The valuation settings could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [categId, activeCompanyId]);

  useEffect(() => {
    load();
  }, [load]);

  const reset = useReset('product_category', categId, load);
  const categoryName = (id) => categories.find((c) => c.id === id)?.complete_name || categories.find((c) => c.id === id)?.name || `#${id}`;
  const canEdit = can('config_value', 'write') && can('config_value', 'approve');
  const canChangeCosting = canEdit && can('product_cost', 'approve');
  if (!categId) {
    return (
      <Typography sx={{ fontSize: '0.72rem', color: '#64748B', mt: 2 }}>
        Save the category to set its costing method and inventory valuation.
      </Typography>
    );
  }
  return (
    <Paper variant="outlined" sx={{ mt: 2, p: 2, borderColor: '#E2E8F0', borderRadius: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
        <TuneOutlined sx={{ fontSize: 18, color: '#262755' }} />
        <Typography sx={{ fontSize: '0.875rem', fontWeight: 700, color: '#0F172A' }}>Inventory Valuation</Typography>
        {loading && <CircularProgress size={14} />}
      </Box>
      <Typography sx={{ fontSize: '0.68rem', color: '#64748B', mb: 1 }}>
        Applies to the products of this category and of its sub-categories (unless they set their own). Stock accounts
        per category: Accounting › Configuration › Stock Accounts.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 1, fontSize: '0.72rem' }} onClose={() => setError(null)}>{error}</Alert>}
      {settings.map((setting) => (
        <SettingRow key={setting.key} setting={setting}
          sourceText={sourceLabel({ source_scope: setting.effective_source_scope, source_id: setting.effective_source_id }, categId, categoryName)}
          canEdit={setting.key === COSTING_KEY ? canChangeCosting : canEdit}
          canReset={setting.effective_source_scope === 'product_category' && setting.effective_source_id === categId}
          onEdit={setEditing} onReset={(s) => reset(s, setError)} />
      ))}
      <SettingDialog open={Boolean(editing)} setting={editing} scope="product_category" scopeId={categId}
        title={categoryName(categId)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
    </Paper>
  );
}

// ---------------------------------------------------------------- Inventory > Configuration > Settings
const SECTIONS = [
  { category: 'Valuation', title: 'Valuation', subtitle: 'Costing and accounting of the stock. Product categories can set their own.' },
  { category: 'Inventory', title: 'Operations', subtitle: 'Receipts, deliveries, reservations and adjustments.' },
];

export default function InventorySettings() {
  return (
    <SettingsScreen
      title="Inventory Settings"
      intro={'Defaults of the active company. A product category can set its own costing method and inventory valuation '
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
  const { can } = useAuth();
  const { activeCompanyId } = useCompany();
  const lookups = useStockLookups();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows((await Promise.all(sections.map((s) => configService.effective({ category: s.category })))).flat());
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

  const reset = useReset('company', activeCompanyId, load);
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
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
        <Typography sx={{ fontSize: '1rem', fontWeight: 600, color: '#0F172A' }}>{title}</Typography>
        {loading && <CircularProgress size={16} />}
      </Box>
      <Typography sx={{ fontSize: '0.72rem', color: '#64748B', mb: 1.5 }}>
        {intro}
      </Typography>
      {header}
      {error && <Alert severity="error" sx={{ mb: 1.5, fontSize: '0.75rem' }} onClose={() => setError(null)}>{error}</Alert>}
      {grouped.map((section) => (
        <Paper key={section.category} variant="outlined" sx={{ p: 2, mb: 2, borderColor: '#E2E8F0', borderRadius: 1.5 }}>
          <Typography sx={{ fontSize: '0.9rem', fontWeight: 700, color: '#0F172A' }}>{section.title}</Typography>
          <Typography sx={{ fontSize: '0.7rem', color: '#64748B', mb: 1 }}>{section.subtitle}</Typography>
          {section.groups.map((group) => (
            <Box key={group.name} sx={{ mb: 1 }}>
              <Chip size="small" label={group.name} sx={{ height: 20, fontSize: '0.62rem', fontWeight: 700, mt: 1, bgcolor: '#F1F5F9' }} />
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
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
    </Box>
  );
}

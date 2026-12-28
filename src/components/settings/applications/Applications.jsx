import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { SearchOutlined } from '@mui/icons-material';
import { applicationService } from '../../../services/resources/applicationService';
import { useNotify } from '../../../context/NotificationContext';
import { useAuth } from '../../../context/AuthContext';
import ApplicationDialog from './ApplicationDialog';
import RoleAccessMatrix from './RoleAccessMatrix';
import ApplicationActivity from './ApplicationActivity';
import { AppIcon, STATUS, statusOf } from './appShared';

const fieldSx = { '& .MuiInputBase-input': { fontSize: 'var(--font-base)', py: 0.75 } };

/**
 * Settings > Applications (administrators): the application store, role access and activity.
 * Every state comes from the backend registry (APPLICATIONS.md); after a change the user's rights and
 * navigation are reloaded, so the sidebar follows at once.
 */
export default function Applications() {
  const [tab, setTab] = useState('store');
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('all');
  const [dialog, setDialog] = useState(null); // { app, action }
  const [busyId, setBusyId] = useState(null);
  const notify = useNotify();
  const { refreshApplications } = useAuth();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setApps(await applicationService.list());
    } catch (err) {
      setError(err.message || 'Failed to load the applications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(() => [...new Set(apps.map((app) => app.category).filter(Boolean))].sort(), [apps]);
  const counts = useMemo(() => ({
    all: apps.length,
    installed: apps.filter((app) => app.is_installed).length,
    notInstalled: apps.filter((app) => !app.is_installed).length,
    upgrade: apps.filter((app) => app.upgrade_available).length,
  }), [apps]);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return apps.filter((app) => {
      if (category && app.category !== category) return false;
      if (status === 'installed' && !app.is_installed) return false;
      if (status === 'notInstalled' && app.is_installed) return false;
      if (status === 'upgrade' && !app.upgrade_available) return false;
      if (!needle) return true;
      return [app.display_name, app.technical_name, app.summary, app.category]
        .filter(Boolean).some((text) => text.toLowerCase().includes(needle));
    });
  }, [apps, search, category, status]);

  const nameOf = (technicalName) => apps.find((app) => app.technical_name === technicalName)?.display_name || technicalName;

  const run = async (withDependents) => {
    const { app, action } = dialog;
    setBusyId(app.id);
    try {
      const result = action === 'install'
        ? await applicationService.install(app.id)
        : action === 'uninstall'
          ? await applicationService.uninstall(app.id, withDependents)
          : await applicationService.upgrade(app.id);
      notify.success(result.message);
      setDialog(null);
      await Promise.all([load(), refreshApplications()]);
    } catch (err) {
      notify.error(err.message || `${action} failed.`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card sx={{ bgcolor: 'white', p: 0, overflow: 'visible' }}>
      <Box sx={{ px: { xs: 2, md: 3 }, pt: 2.5, borderBottom: '1px solid var(--border-color)' }}>
        <Typography component="h1" variant="h5">Applications</Typography>
        <Typography sx={{ mt: 0.5, fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>
          Install the applications your company uses and decide which roles may use them.
        </Typography>
        <Tabs value={tab} onChange={(_e, value) => setTab(value)} sx={{ minHeight: 44, mt: 1,
          '& .MuiTab-root': { minHeight: 44, fontSize: 'var(--font-base)', textTransform: 'none', px: 1.5 } }}>
          <Tab value="store" label="Applications" />
          <Tab value="roles" label="Role Access" />
          <Tab value="activity" label="Activity" />
        </Tabs>
      </Box>

      {tab === 'roles' && <RoleAccessMatrix onChanged={() => Promise.all([load(), refreshApplications()])} />}
      {tab === 'activity' && <ApplicationActivity />}
      {tab === 'store' && (
        <Box sx={{ p: 2 }}>
          {/* Toolbar: search, category, installation status */}
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>
            <TextField
              size="small" placeholder="Search applications" value={search} onChange={(e) => setSearch(e.target.value)}
              sx={{ ...fieldSx, width: 260 }}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchOutlined sx={{ fontSize: 18 }} /></InputAdornment> }}
            />
            <TextField select size="small" value={category} onChange={(e) => setCategory(e.target.value)}
              sx={{ ...fieldSx, width: 180 }} SelectProps={{ displayEmpty: true }}>
              <MenuItem value="" sx={{ fontSize: 'var(--font-base)' }}>All categories</MenuItem>
              {categories.map((name) => <MenuItem key={name} value={name} sx={{ fontSize: 'var(--font-base)' }}>{name}</MenuItem>)}
            </TextField>
            <ToggleButtonGroup size="small" exclusive value={status} onChange={(_e, value) => value && setStatus(value)}
              sx={{ '& .MuiToggleButton-root': { fontSize: 'var(--font-sm)', textTransform: 'none', py: 0.4, px: 1.2 } }}>
              <ToggleButton value="all">All ({counts.all})</ToggleButton>
              <ToggleButton value="installed">Installed ({counts.installed})</ToggleButton>
              <ToggleButton value="notInstalled">Not Installed ({counts.notInstalled})</ToggleButton>
              {counts.upgrade > 0 && <ToggleButton value="upgrade">Upgrades ({counts.upgrade})</ToggleButton>}
            </ToggleButtonGroup>
          </Box>

          {loading && <LinearProgress sx={{ mb: 2 }} />}
          {error && <Alert severity="error" sx={{ mb: 2 }} action={<Button size="small" onClick={load}>Retry</Button>}>{error}</Alert>}
          {!loading && !error && shown.length === 0 && (
            <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-secondary)', textAlign: 'center', py: 4 }}>
              No application matches these filters.
            </Typography>
          )}

          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
            {shown.map((app) => (
              <AppCard key={app.id} app={app} busy={busyId === app.id} nameOf={nameOf}
                onAction={(action) => setDialog({ app, action })} />
            ))}
          </Box>
        </Box>
      )}

      {dialog && (
        <ApplicationDialog app={dialog.app} action={dialog.action} onClose={() => setDialog(null)} onConfirm={run} />
      )}
    </Card>
  );
}

function AppCard({ app, busy, nameOf, onAction }) {
  const state = STATUS[statusOf(app)];
  return (
    <Box
      sx={{
        position: 'relative', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', p: 2, bgcolor: 'var(--bg-card)',
        display: 'flex', flexDirection: 'column', gap: 1, minHeight: 170, overflow: 'hidden',
        opacity: app.installable || app.is_installed ? 1 : 0.75,
        transition: 'box-shadow 0.15s, border-color 0.15s',
        '&:hover': { boxShadow: 'var(--shadow-lg)', borderColor: 'var(--border-strong)' },
      }}
    >
      {busy && <LinearProgress sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3 }} />}
      <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start' }}>
        <AppIcon app={app} />
        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.2 }}>
            {app.display_name}
          </Typography>
          <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)' }}>
            {app.category} · v{app.is_installed && app.installed_version ? app.installed_version : app.version}
          </Typography>
        </Box>
        <Chip size="small" label={state.label} color={state.color} variant={app.is_installed ? 'filled' : 'outlined'}
          sx={{ fontSize: 'var(--font-2xs)', height: 22 }} />
      </Box>

      <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-body)', flexGrow: 1 }}>{app.summary}</Typography>

      {app.dependencies.length > 0 && (
        <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)' }}>
          Requires: {app.dependencies.map(nameOf).join(', ')}
        </Typography>
      )}

      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
        {app.is_installed && app.installed_by_name && (
          <Tooltip title={`Installed ${new Date(app.installation_date).toLocaleString()}`}>
            <Typography sx={{ fontSize: 'var(--font-2xs)', color: 'var(--text-muted)', mr: 'auto' }} noWrap>
              by {app.installed_by_name}
            </Typography>
          </Tooltip>
        )}
        {app.upgrade_available && (
          <Button size="small" variant="contained" color="warning" disabled={busy} onClick={() => onAction('upgrade')}
            sx={{ fontSize: 'var(--font-sm)', py: 0.75 }}>
            Upgrade
          </Button>
        )}
        {app.is_installed ? (
          <Button size="small" variant="outlined" color="error" disabled={busy} onClick={() => onAction('uninstall')}
            sx={{ fontSize: 'var(--font-sm)', py: 0.75 }}>
            Uninstall
          </Button>
        ) : (
          <Tooltip title={app.installable ? '' : 'Not available in this version yet.'}>
            <span>
              <Button size="small" variant="contained" disabled={busy || !app.installable} onClick={() => onAction('install')}
                startIcon={busy ? <CircularProgress size={12} color="inherit" /> : null}
                sx={{ fontSize: 'var(--font-sm)', py: 0.75 }}>
                Install
              </Button>
            </span>
          </Tooltip>
        )}
      </Box>
    </Box>
  );
}

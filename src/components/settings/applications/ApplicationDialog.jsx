import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Typography,
} from '@mui/material';
import { applicationService } from '../../../services/resources/applicationService';
import { AppIcon } from './appShared';

const TITLES = { install: 'Install', uninstall: 'Uninstall', upgrade: 'Upgrade' };
const sectionSx = { fontSize: 'var(--font-sm)', fontWeight: 700, color: 'var(--text-body)', mt: 1.5, mb: 0.5 };

/**
 * Confirmation before install / uninstall / upgrade, from the backend preview: the dependencies installed
 * with it, the installed applications that depend on it, and the records kept on uninstall.
 * onConfirm(withDependents) runs the operation; the dialog shows progress until it settles.
 */
export default function ApplicationDialog({ app, action, onClose, onConfirm }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [withDependents, setWithDependents] = useState(false);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!app) return undefined;
    let alive = true;
    setPreview(null);
    setError(null);
    setWithDependents(false);
    applicationService
      .preview(app.id)
      .then((result) => alive && setPreview(result))
      .catch((err) => alive && setError(err.message || 'Could not load the application details.'));
    return () => {
      alive = false;
    };
  }, [app]);

  if (!app) return null;
  const dependencies = (preview?.to_install || []).filter((item) => item.id !== app.id);
  const dependents = preview?.blocking_dependents || [];
  const records = (preview?.retained_records || []).filter((item) => item.count > 0);
  const blocked = action === 'uninstall' && dependents.length > 0 && !withDependents;
  const impossible = action === 'install' && preview && !preview.can_install;

  const confirm = async () => {
    setRunning(true);
    try {
      await onConfirm(withDependents);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open onClose={running ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, fontSize: 'var(--font-md)', fontWeight: 700 }}>
        <AppIcon app={app} size={32} />
        {TITLES[action]} {app.display_name}?
      </DialogTitle>
      {running && <LinearProgress />}
      <DialogContent dividers sx={{ fontSize: 'var(--font-base)' }}>
        <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)' }}>{app.description || app.summary}</Typography>
        <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
          <Chip size="small" label={app.category} sx={{ fontSize: 'var(--font-xs)' }} />
          <Chip size="small" variant="outlined" sx={{ fontSize: 'var(--font-xs)' }}
            label={action === 'upgrade' ? `Version ${app.installed_version} → ${app.version}` : `Version ${app.version}`} />
          {app.dependencies.length > 0 && (
            <Chip size="small" variant="outlined" sx={{ fontSize: 'var(--font-xs)' }} label={`Requires: ${app.dependencies.join(', ')}`} />
          )}
        </Box>

        {!preview && !error && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 2 }}>
            <CircularProgress size={14} />
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>Checking dependencies…</Typography>
          </Box>
        )}
        {error && <Alert severity="error" sx={{ mt: 2, fontSize: 'var(--font-sm)' }}>{error}</Alert>}

        {preview && action === 'install' && (
          <>
            {impossible && <Alert severity="warning" sx={{ mt: 2, fontSize: 'var(--font-sm)' }}>{preview.problem}</Alert>}
            {dependencies.length > 0 && (
              <>
                <Typography sx={sectionSx}>These applications are installed first (dependencies):</Typography>
                <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                  {dependencies.map((dep) => <Chip key={dep.id} size="small" color="primary" label={dep.display_name} />)}
                </Box>
              </>
            )}
            {records.length > 0 && (
              <Alert severity="info" sx={{ mt: 2, fontSize: 'var(--font-sm)' }}>
                Records kept from an earlier installation become available again:{' '}
                {records.map((r) => `${r.count} ${r.label}`).join(', ')}.
              </Alert>
            )}
          </>
        )}

        {preview && action === 'uninstall' && (
          <>
            {dependents.length > 0 && (
              <Alert severity="warning" sx={{ mt: 2, fontSize: 'var(--font-sm)' }}>
                Installed applications depend on {app.display_name}:{' '}
                <b>{dependents.map((d) => d.display_name).join(', ')}</b>. It can only be uninstalled together with them.
                <FormControlLabel
                  sx={{ display: 'flex', mt: 0.5, '& .MuiFormControlLabel-label': { fontSize: 'var(--font-sm)' } }}
                  control={<Checkbox size="small" checked={withDependents} onChange={(e) => setWithDependents(e.target.checked)} />}
                  label={`Also uninstall ${dependents.map((d) => d.display_name).join(', ')}`}
                />
              </Alert>
            )}
            <Alert severity="info" sx={{ mt: 2, fontSize: 'var(--font-sm)' }}>
              No data is deleted. Its menus and screens disappear for every user, and its records stay in the
              database until it is installed again
              {records.length > 0 ? `: ${records.map((r) => `${r.count} ${r.label}`).join(', ')}.` : '.'}
            </Alert>
          </>
        )}

        {preview && action === 'upgrade' && (
          <Typography sx={{ ...sectionSx, fontWeight: 500 }}>
            The upgrade steps of {app.display_name} between version {app.installed_version} and {app.version} run
            in one transaction: if one fails, nothing changes.
          </Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 2, py: 1 }}>
        <Button size="small" onClick={onClose} disabled={running}>Cancel</Button>
        <Button
          size="small"
          variant="contained"
          color={action === 'uninstall' ? 'error' : 'primary'}
          disabled={running || !preview || blocked || impossible}
          onClick={confirm}
          startIcon={running ? <CircularProgress size={12} color="inherit" /> : null}
        >
          {running ? `${TITLES[action].replace(/e$/, '')}ing…` : TITLES[action]}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

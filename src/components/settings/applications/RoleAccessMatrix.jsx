import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Checkbox,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { applicationService } from '../../../services/resources/applicationService';
import { useNotify } from '../../../context/NotificationContext';
import { AppIcon } from './appShared';

const headSx = { fontSize: 'var(--font-xs)', fontWeight: 700, color: 'var(--text-body)', py: 1.25, px: 1, whiteSpace: 'nowrap' };
const cellSx = { fontSize: 'var(--font-sm)', py: 0.5, px: 1 };

/**
 * Role Access: which roles (groups) may use which application, as in SAP's role matrix.
 * An application without ticked roles is open to every internal user (first row). Administrators may use
 * every installed application. Each change is saved at once (and logged in Activity).
 */
export default function RoleAccessMatrix({ onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(null);
  const notify = useNotify();

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await applicationService.roleAccess());
    } catch (err) {
      setError(err.message || 'Failed to load the role access.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (app, groupIds) => {
    setSaving(app.id);
    try {
      const updated = await applicationService.setRoles(app.id, groupIds);
      setData((prev) => ({ ...prev, applications: prev.applications.map((a) => (a.id === app.id ? updated : a)) }));
      notify.success(`${app.display_name}: ${groupIds.length ? 'roles updated' : 'open to every internal user'}.`);
      onChanged?.();
    } catch (err) {
      notify.error(err.message || 'The roles could not be saved.');
    } finally {
      setSaving(null);
    }
  };

  const toggle = (app, groupId, checked) => {
    const current = new Set(app.group_ids);
    if (checked) current.add(groupId);
    else current.delete(groupId);
    save(app, [...current]);
  };

  if (error) return <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>;
  if (!data) return <LinearProgress sx={{ m: 2 }} />;
  const { applications, groups } = data;

  return (
    <Box sx={{ p: 2 }}>
      <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mb: 2 }}>
        Tick the roles that may use each application; users get the applications of all their roles (and of the
        roles those include). An application without roles is open to every internal user. Installing an
        application and giving access to it are separate: an application that is not installed is unavailable to
        everyone.
      </Typography>
      {saving && <LinearProgress sx={{ mb: 1 }} />}
      <Box sx={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', overflow: 'auto', maxHeight: '65vh' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell sx={{ ...headSx, minWidth: 220, bgcolor: 'var(--bg-app)' }}>Role</TableCell>
              {applications.map((app) => (
                <TableCell key={app.id} align="center" sx={{ ...headSx, bgcolor: 'var(--bg-app)' }}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.25,
                    opacity: app.is_installed ? 1 : 0.5 }}>
                    <AppIcon app={app} size={22} />
                    <Tooltip title={app.is_installed ? '' : 'Not installed'}>
                      <span>{app.display_name}</span>
                    </Tooltip>
                  </Box>
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow sx={{ bgcolor: 'var(--warning-soft)' }}>
              <TableCell sx={{ ...cellSx, fontWeight: 600 }}>Every internal user (no role needed)</TableCell>
              {applications.map((app) => (
                <TableCell key={app.id} align="center" sx={cellSx}>
                  <Tooltip title={app.group_ids.length ? 'Tick to open it to everyone (clears its roles)' : 'Open to everyone: tick a role to restrict it'}>
                    <span>
                      <Checkbox size="small" sx={{ p: 0.25 }} checked={app.group_ids.length === 0}
                        disabled={saving === app.id || app.group_ids.length === 0}
                        onChange={() => save(app, [])} />
                    </span>
                  </Tooltip>
                </TableCell>
              ))}
            </TableRow>
            {groups.map((group) => (
              <TableRow key={group.id} hover>
                <TableCell sx={cellSx}>
                  {group.full_name}
                  {group.key && <Typography component="span" sx={{ fontSize: 'var(--font-2xs)', color: 'var(--text-muted)', ml: 0.75 }}>{group.key}</Typography>}
                </TableCell>
                {applications.map((app) => (
                  <TableCell key={app.id} align="center" sx={cellSx}>
                    {group.is_admin ? (
                      <Tooltip title="Administrators may use every installed application">
                        <span><Checkbox size="small" sx={{ p: 0.25 }} checked disabled /></span>
                      </Tooltip>
                    ) : (
                      <Checkbox size="small" sx={{ p: 0.25 }} checked={app.group_ids.includes(group.id)}
                        disabled={saving === app.id}
                        onChange={(e) => toggle(app, group.id, e.target.checked)}
                        inputProps={{ 'aria-label': `${group.full_name} may use ${app.display_name}` }} />
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Box>
  );
}

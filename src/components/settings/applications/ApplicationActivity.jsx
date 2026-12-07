import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Chip,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { applicationService } from '../../../services/resources/applicationService';
import { formatDate } from './appShared';

const headSx = { fontSize: '0.625rem', fontWeight: 700, color: '#475569', py: 0.75, bgcolor: '#F8FAFC' };
const cellSx = { fontSize: '0.6875rem', py: 0.5 };
const ACTIONS = { install: 'Install', uninstall: 'Uninstall', upgrade: 'Upgrade', access: 'Role Access' };

/** Who installed, uninstalled, upgraded or changed the roles of which application, and how it went. */
export default function ApplicationActivity() {
  const [logs, setLogs] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    applicationService.logs({ limit: 300 }).then(setLogs).catch((err) => setError(err.message || 'Failed to load.'));
  }, []);

  if (error) return <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>;
  if (!logs) return <LinearProgress sx={{ m: 2 }} />;
  if (logs.length === 0) {
    return <Typography sx={{ fontSize: '0.75rem', color: '#64748B', textAlign: 'center', py: 4 }}>No activity yet.</Typography>;
  }
  return (
    <Box sx={{ p: 2 }}>
      <Box sx={{ border: '1px solid #E2E8F0', borderRadius: '6px', overflow: 'auto', maxHeight: '65vh' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {['Date', 'Application', 'Action', 'Status', 'Version', 'User', 'Details'].map((label) => (
                <TableCell key={label} sx={headSx}>{label}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {logs.map((log) => (
              <TableRow key={log.id} hover>
                <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{formatDate(log.created_at)}</TableCell>
                <TableCell sx={cellSx}>{log.module_name}</TableCell>
                <TableCell sx={cellSx}>{ACTIONS[log.action] || log.action}</TableCell>
                <TableCell sx={cellSx}>
                  <Chip size="small" label={log.status === 'success' ? 'Success' : 'Failed'}
                    color={log.status === 'success' ? 'success' : 'error'} sx={{ fontSize: '0.5625rem', height: 18 }} />
                </TableCell>
                <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>
                  {[log.from_version, log.to_version].filter(Boolean).join(' → ')}
                </TableCell>
                <TableCell sx={cellSx}>{log.user_name || 'System'}</TableCell>
                <TableCell sx={{ ...cellSx, color: '#475569' }}>{log.message}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Box>
  );
}

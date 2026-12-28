import { useEffect, useState } from 'react';
import {
  Box, Button, Checkbox, Chip, Grid, IconButton, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs,
  TextField, Tooltip, Typography,
} from '@mui/material';
import { DeleteOutline as DeleteIcon } from '@mui/icons-material';
import { FormView } from '../common';
import Many2oneField from '../common/Many2oneField';
import Many2manyField from '../common/Many2manyField';
import { useNotify, MESSAGES, savedRecordOf } from '../../context/NotificationContext';
import apiClient from '../../services/apiClient';
import { securityServices } from './securityConfig';

// Create / Read / Update / Delete, then the operations that follow one of them unless ticked otherwise
// (Export: Read, Import: Create, Approve / Validate / Cancel: Update), as the backend does.
const PERMS = [
  ['perm_create', 'Create'], ['perm_read', 'Read'], ['perm_write', 'Update'], ['perm_unlink', 'Delete'],
  ['perm_export', 'Export'], ['perm_import', 'Import'], ['perm_approve', 'Approve'], ['perm_validate', 'Validate'],
  ['perm_cancel', 'Cancel'],
];
const FOLLOWS = { perm_export: 'perm_read', perm_import: 'perm_create', perm_approve: 'perm_write',
  perm_validate: 'perm_write', perm_cancel: 'perm_write' };
const inputSx = { style: { fontSize: 'var(--font-base)' } };
const cellSx = { fontSize: 'var(--font-sm)', py: 0.5, px: 0.75 };
const headSx = { fontSize: 'var(--font-xs)', fontWeight: 700, color: 'var(--text-secondary)', py: 1, px: 0.75 };

const toLine = (line) => ({
  id: line.id, name: line.name || '', model_id: line.model_id || '', domain: line.domain || '',
  ...Object.fromEntries(PERMS.map(([perm]) => [perm, Boolean(line[perm] ?? (FOLLOWS[perm] && line[FOLLOWS[perm]]))])),
});
const toForm = (record) => ({
  name: record?.name || '',
  key: record?.key || '',
  privilege_id: record?.privilege_id || '',
  sequence: record?.sequence ?? 10,
  comment: record?.comment || '',
  implied_ids: record?.implied_ids || [],
  user_ids: record?.user_ids || [],
  lines: (record?.access_ids || []).map(toLine),
});

/**
 * Group form, like Odoo's: name, privilege and notes, then the tabs
 *   Users          the group's members
 *   Dependencies   groups it implies (its users get them too) and the groups that imply it
 *   Access Rights  its access rules (permissions): operations per model, limited to a domain when one is set
 * Users, groups, privileges and models are type-ahead searches on the server (nothing is loaded up front).
 */
export default function GroupForm({ record, records, onNavigate, onNew, onBack, onSaved }) {
  const [form, setForm] = useState(() => toForm(record));
  const [initial, setInitial] = useState(() => JSON.stringify(toForm(record)));
  const [tab, setTab] = useState(2);
  const [implying, setImplying] = useState([]); // groups that imply this one
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const notify = useNotify();

  useEffect(() => {
    const next = toForm(record);
    setForm(next);
    setInitial(JSON.stringify(next));
    setError(null);
  }, [record]);

  useEffect(() => {
    let alive = true;
    if (!record?.id) {
      setImplying([]);
      return undefined;
    }
    apiClient.post('/records/res_groups/search', {
      domain: [['implied_ids', 'in', [record.id]]], fields: ['name', 'full_name'], order: 'sequence asc', limit: 500,
    }).then((result) => alive && setImplying(result.records || []))
      .catch(() => alive && setImplying([]));
    return () => { alive = false; };
  }, [record]);

  const set = (changes) => setForm((current) => ({ ...current, ...changes }));
  const setLine = (index, changes) => setForm((current) => ({
    ...current, lines: current.lines.map((line, i) => (i === index ? { ...line, ...changes } : line)),
  }));
  const isDirty = JSON.stringify(form) !== initial;

  const otherGroups = record?.id ? [['id', '!=', record.id]] : [];

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      key: form.key.trim() || null,
      privilege_id: form.privilege_id ? Number(form.privilege_id) : null,
      sequence: Number(form.sequence) || 10,
      comment: form.comment.trim() || null,
      implied_ids: form.implied_ids.map(Number),
      user_ids: form.user_ids.map(Number),
    };
    // Lines only when changed: managing users and groups does not need the right to edit access rules.
    if (JSON.stringify(form.lines) !== JSON.stringify(JSON.parse(initial).lines)) {
      payload.access_ids = form.lines.map((line) => ({
        ...(line.id ? { id: line.id } : {}),
        name: line.name.trim(),
        model_id: Number(line.model_id) || 0,
        domain: line.domain.trim() || null,
        ...Object.fromEntries(PERMS.map(([perm]) => [perm, line[perm]])),
      }));
    }
    try {
      const saved = record?.id
        ? await securityServices.groups.update(record.id, payload)
        : await securityServices.groups.create(payload);
      notify.success(record?.id ? MESSAGES.updated : MESSAGES.created);
      await onSaved(savedRecordOf(saved, payload, record));
    } catch (err) {
      setError(err.message || 'Failed to save the group.');
    } finally {
      setSaving(false);
    }
  };

  const currentIndex = record?.id ? records.findIndex((item) => item.id === record.id) : -1;

  return (
    <FormView
      parentLabel="Groups"
      onBack={onBack}
      recordName={record?.id ? record.full_name : 'New Group'}
      onNew={onNew}
      records={records}
      currentIndex={currentIndex}
      onNavigateRecord={onNavigate}
      isDirty={isDirty}
      saving={saving}
      onSave={handleSave}
      onDiscard={() => setForm(JSON.parse(initial))}
      error={error}
      record={record?.id ? record : null}
      model="res_groups"
      chatter={record?.id ? { model: 'res_groups', recordId: record.id, refreshKey: record } : null}
    >
      <Grid container spacing={2.5} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth size="small" required label="Group Name" value={form.name}
            onChange={(e) => set({ name: e.target.value })} inputProps={inputSx} InputLabelProps={inputSx} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <Many2oneField
            label="Privilege"
            value={form.privilege_id}
            model="res_groups_privilege"
            onChange={(id) => set({ privilege_id: id || '' })}
            helperText="Its groups are the levels to choose from on the user form."
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth size="small" label="Key" value={form.key} placeholder="e.g. sales.group_manager"
            onChange={(e) => set({ key: e.target.value })} inputProps={inputSx} InputLabelProps={inputSx} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth size="small" type="number" label="Sequence" value={form.sequence}
            onChange={(e) => set({ sequence: e.target.value })} inputProps={inputSx} InputLabelProps={inputSx} />
        </Grid>
        <Grid item xs={12}>
          <TextField fullWidth size="small" multiline minRows={2} label="Notes" value={form.comment}
            onChange={(e) => set({ comment: e.target.value })} inputProps={inputSx} InputLabelProps={inputSx} />
        </Grid>
      </Grid>

      <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ minHeight: 44, borderBottom: '1px solid var(--border-color)', mb: 2 }}>
        {[`Users (${form.user_ids.length})`, 'Dependencies', `Access Rights (${form.lines.length})`].map((label) => (
          <Tab key={label} label={label} sx={{ minHeight: 44, py: 0.5, fontSize: 'var(--font-sm)', textTransform: 'none' }} />
        ))}
      </Tabs>

      {tab === 0 && (
        <Many2manyField
          label="Users"
          value={form.user_ids}
          model="users"
          onChange={(ids) => set({ user_ids: ids })}
        />
      )}

      {tab === 1 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Many2manyField
            label="Implied groups"
            value={form.implied_ids}
            model="res_groups"
            domain={otherGroups}
            onChange={(ids) => set({ implied_ids: ids })}
            helperText="Users of this group automatically get these groups too."
          />
          <Box>
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mb: 0.5 }}>Implying groups (they include this one)</Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
              {implying.length === 0 && <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)' }}>None</Typography>}
              {implying.map((g) => (
                <Chip key={g.id} size="small" label={g.full_name || g.name} sx={{ height: 24, fontSize: 'var(--font-xs)' }} />
              ))}
            </Box>
          </Box>
        </Box>
      )}

      {tab === 2 && (
        <Box>
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mb: 0.75 }}>
            Permissions of this group: the ticked operations on the model, for the records the domain matches
            (empty: every record). Permissions add up (or); restrictions without group (Settings &gt; Access Rules) limit everyone.
          </Typography>
          <Box sx={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ ...headSx, minWidth: 160 }}>Name</TableCell>
                  <TableCell sx={{ ...headSx, minWidth: 170 }}>Model</TableCell>
                  {PERMS.map(([perm, label]) => <TableCell key={perm} sx={headSx} align="center">{label}</TableCell>)}
                  <TableCell sx={{ ...headSx, minWidth: 220 }}>Domain</TableCell>
                  <TableCell sx={headSx} />
                </TableRow>
              </TableHead>
              <TableBody>
                {form.lines.map((line, index) => (
                  <TableRow key={line.id || `new-${index}`} hover>
                    <TableCell sx={cellSx}>
                      <TextField variant="standard" fullWidth value={line.name} placeholder="Name"
                        onChange={(e) => setLine(index, { name: e.target.value })} inputProps={inputSx} />
                    </TableCell>
                    <TableCell sx={cellSx}>
                      <Many2oneField inline placeholder="Model" value={line.model_id} model="ir_model"
                        onChange={(id) => setLine(index, { model_id: id || '' })} />
                    </TableCell>
                    {PERMS.map(([perm, label]) => (
                      <TableCell key={perm} sx={cellSx} align="center">
                        <Checkbox size="small" sx={{ p: 0.25 }} checked={line[perm]}
                          onChange={(e) => setLine(index, { [perm]: e.target.checked })}
                          inputProps={{ 'aria-label': `${label} ${line.name}` }} />
                      </TableCell>
                    ))}
                    <TableCell sx={cellSx}>
                      <TextField variant="standard" fullWidth value={line.domain} placeholder="every record"
                        onChange={(e) => setLine(index, { domain: e.target.value })}
                        inputProps={{ style: { fontSize: 'var(--font-sm)', fontFamily: 'monospace' } }} />
                    </TableCell>
                    <TableCell sx={cellSx} align="right">
                      <Tooltip title="Remove line">
                        <IconButton size="small" aria-label={`Remove ${line.name}`}
                          onClick={() => set({ lines: form.lines.filter((_, i) => i !== index) })}>
                          <DeleteIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
          <Button size="small" sx={{ mt: 0.75, textTransform: 'none', fontSize: 'var(--font-sm)' }}
            onClick={() => set({ lines: [...form.lines, toLine({ perm_read: true })] })}>
            Add a line
          </Button>
        </Box>
      )}
    </FormView>
  );
}

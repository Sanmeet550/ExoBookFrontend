import React, { useState, useEffect } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import {
  Box,
  Card,
  Typography,
  Avatar,
  IconButton,
  Tooltip,
  Alert,
  TextField,
  Button,
  Snackbar,
} from '@mui/material';
import {
  Add as AddIcon,
  DeleteOutline as DeleteIcon,
  Groups as GroupsIcon,
  PersonOutline as PersonIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import { DynamicListView, EmptyState, FormView, LoadingState, Many2oneField, PageHeader, ViewSwitcher } from '../../common';
import { salesTeamService } from '../../../services/resources/salesTeamService';
import apiClient from '../../../services/apiClient';
import { searchService } from '../../../services/searchService';
import { MODEL_METADATA } from '../../../config/modelMetadata';

/**
 * Sales Team module config
 */
export const salesTeamConfig = {
  title: 'Sales Teams',
  primaryKey: 'id',
  createButtonText: 'New Team',
  model: 'salesTeam',
  columns: [
    { field: 'id', headerName: 'ID', width: 70, sortable: true },
    { field: 'name', headerName: 'Team Name', flex: 1.5, sortable: true },
    { field: 'member_name', headerName: 'Team Member', flex: 1.5, sortable: false },
    { field: 'created_at', headerName: 'Created', width: 160, sortable: true },
  ],
  formFields: MODEL_METADATA.salesTeam.fields,
  kanban: {
    kanbanCard: {
      titleField: 'name',
      subtitleField: 'member_name',
      badgeField: 'member_name',
    },
  },
};

/** A server row with the team member's name (the server sends it as team_member_id__display). */
const withMemberName = (r) => ({
  ...r,
  member_name: r.team_member_id ? (r.team_member_id__display || `User #${r.team_member_id}`) : '—',
});

// One page at a time from the server (POST /records/sales_team/search).
const SERVER = { model: 'sales_team', service: salesTeamService, mapRecord: withMemberName };

// ─────────────────────────────────────────────────────────────────────────────
// SalesTeamFormView – inline form for create / edit
// ─────────────────────────────────────────────────────────────────────────────
function SalesTeamFormView({
  initialData = null,
  records = [],
  onNavigateRecord,
  onNew,
  onSave,
  onBack,
  loading = false,
  error = null,
  fieldErrors = {},
}) {
  const isEditMode = Boolean(initialData && initialData.id);
  const [formData, setFormData] = useState({ name: '', team_member_id: '' });
  const [isDirty, setIsDirty] = useState(false);
  const initialRef = React.useRef({});

  const currentIndex = isEditMode ? records.findIndex((r) => r.id === initialData.id) : -1;

  useEffect(() => {
    const vals = {
      name: initialData?.name || '',
      team_member_id: initialData?.team_member_id ?? '',
    };
    setFormData(vals);
    initialRef.current = { ...vals };
    setIsDirty(false);
  }, [initialData]);

  const handleChange = (field) => (e) => {
    const val = e.target.value;
    const next = { ...formData, [field]: val };
    setFormData(next);
    setIsDirty(
      Object.keys(next).some(
        (k) => String(next[k] ?? '').trim() !== String(initialRef.current[k] ?? '').trim()
      )
    );
  };

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (onSave) {
      onSave({ ...formData });
      initialRef.current = { ...formData };
      setIsDirty(false);
    }
  };

  const handleDiscard = () => {
    setFormData({ ...initialRef.current });
    setIsDirty(false);
  };

  const breadcrumbLabel = initialData
    ? initialData.name || `Team #${initialData.id}`
    : 'New Team';

  return (
    <FormView
      parentLabel="Sales Teams"
      onBack={onBack}
      recordName={breadcrumbLabel}
      onNew={onNew}
      records={records}
      currentIndex={currentIndex}
      onNavigateRecord={onNavigateRecord}
      isDirty={isDirty}
      saving={loading}
      onSave={handleSubmit}
      onDiscard={handleDiscard}
      error={error}
      bodyPadding={2.5}
      record={isEditMode ? initialData : null}
      model="sales_team"
      chatter={isEditMode ? { model: 'sales_team', recordId: initialData.id, refreshKey: initialData } : null}
    >
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          {/* Team Name */}
          <TextField
            fullWidth
            size="small"
            required
            label="Team Name"
            placeholder="e.g. North India Sales"
            value={formData.name}
            onChange={handleChange('name')}
            error={Boolean(fieldErrors.name)}
            helperText={fieldErrors.name}
            disabled={loading}
            inputProps={{ style: { fontSize: 'var(--font-base)', fontWeight: 600 } }}
            InputLabelProps={{ style: { fontSize: 'var(--font-sm)' } }}
          />

          {/* Team Member (many-to-one → Users): type-ahead on the users table */}
          <Many2oneField
            label="Team Member"
            value={formData.team_member_id ?? ''}
            model="users"
            onChange={(id) => handleChange('team_member_id')({ target: { value: id } })}
            error={Boolean(fieldErrors.team_member_id)}
            helperText={fieldErrors.team_member_id}
            disabled={loading}
          />
        </Box>
    </FormView>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SalesTeamKanbanCard – individual card for Kanban
// ─────────────────────────────────────────────────────────────────────────────
function SalesTeamKanbanCard({ record, onClick, onDelete }) {
  const initials = (name) => {
    if (!name) return '?';
    const parts = name.trim().split(' ');
    return parts.length > 1
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : name.substring(0, 2).toUpperCase();
  };

  const avatarColor = (name) => {
    const palette = ['#262755', '#4B4D8F', '#0E7490', '#2F6DB8', '#6D5BD0', '#A8487A', '#B4691B'];
    if (!name) return palette[0];
    const idx = name.charCodeAt(0) % palette.length;
    return palette[idx];
  };

  return (
    <Card
      onClick={onClick}
      sx={{
        p: 2,
        cursor: 'pointer',
        border: '1px solid var(--border-color)',
        boxShadow: 'var(--shadow-sm)',
        borderRadius: 'var(--radius-md)',
        bgcolor: 'var(--bg-card)',
        transition: 'box-shadow 0.15s ease, border-color 0.15s ease',
        '&:hover': {
          boxShadow: 'var(--shadow-md)',
          borderColor: 'var(--border-strong)',
        },
      }}
    >
      {/* Team name + delete */}
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', mb: 0.75 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
          <Box
            sx={{
              width: 28,
              height: 28,
              borderRadius: 'var(--radius-md)',
              bgcolor: avatarColor(record.name),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <GroupsIcon sx={{ fontSize: 18, color: 'var(--text-inverse)' }} />
          </Box>
          <Typography
            sx={{
              fontSize: 'var(--font-base)',
              fontWeight: 700,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {record.name}
          </Typography>
        </Box>
        <Tooltip title="Delete team">
          <IconButton
            size="small"
            onClick={(e) => { e.stopPropagation(); onDelete && onDelete(record.id); }}
            sx={{
              p: 0.3,
              color: 'var(--text-muted)',
              '&:hover': { color: 'var(--danger-text)', bgcolor: 'rgba(220,38,38,0.08)' },
            }}
          >
            <DeleteIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      </Box>

      {/* Team member */}
      {record.member_name ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.5 }}>
          <Avatar
            sx={{
              width: 20,
              height: 20,
              fontSize: 'var(--font-2xs)',
              fontWeight: 700,
              bgcolor: avatarColor(record.member_name),
              color: 'var(--text-inverse)',
            }}
          >
            {initials(record.member_name)}
          </Avatar>
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-body)', fontWeight: 500 }}>
            {record.member_name}
          </Typography>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}>
          <PersonIcon sx={{ fontSize: 16, color: 'var(--border-strong)' }} />
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', fontStyle: 'italic' }}>
            No member assigned
          </Typography>
        </Box>
      )}
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SalesTeamKanbanView – ungrouped Kanban grid, one page of cards at a time from the server
// ─────────────────────────────────────────────────────────────────────────────
function SalesTeamKanbanView({ server, onRowsChange, loading: busy, error: errorProp, onCardClick, onCreateClick, onDeleteClick, breadcrumbs, viewSwitchControl }) {
  const [search, setSearch] = React.useState('');
  const [query, setQuery] = React.useState(''); // the search text, once typing pauses
  const [page, setPage] = React.useState(0);
  const [paged, setPaged] = React.useState([]);
  const [total, setTotal] = React.useState(0);
  const [loadingCards, setLoadingCards] = React.useState(false);
  const [loadError, setLoadError] = React.useState(null);
  const rowsPerPage = 12;
  const loading = busy || loadingCards;
  const error = errorProp || loadError;

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Teams whose name, or whose member's name, contains the search text.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingCards(true);
      setLoadError(null);
      try {
        let domain = [];
        if (query) {
          const members = (await searchService.nameSearch('users', query, 50)).map((user) => user.id);
          domain = members.length
            ? ['|', ['name', 'ilike', query], ['team_member_id', 'in', members]]
            : [['name', 'ilike', query]];
        }
        const result = await apiClient.post(`/records/${server.model}/search`, {
          domain, order: 'name asc', limit: rowsPerPage, offset: page * rowsPerPage,
        });
        if (cancelled) return;
        const cards = (result.records || []).map(server.mapRecord);
        setPaged(cards);
        setTotal(result.total || 0);
        onRowsChange?.(cards);
      } catch (err) {
        if (!cancelled) setLoadError(err.message || 'Failed to load sales teams.');
      } finally {
        if (!cancelled) setLoadingCards(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [server, query, page]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Box sx={{ width: '100%' }}>
      <PageHeader
        title="Sales Teams"
        breadcrumbs={breadcrumbs}
        actions={(
          <>
            {viewSwitchControl}
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => onCreateClick && onCreateClick()}>
              New
            </Button>
          </>
        )}
      />
      <TextField
        size="small"
        placeholder="Search teams..."
        value={search}
        onChange={(e) => { setSearch(e.target.value); setPage(0); }}
        sx={{ width: '100%', maxWidth: 560, mb: 2 }}
        InputProps={{ startAdornment: <SearchIcon sx={{ fontSize: 18, mr: 1, color: 'var(--text-muted)' }} /> }}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading ? (
        <LoadingState />
      ) : paged.length === 0 ? (
        <Card>
          <EmptyState icon={GroupsIcon} title={search ? 'No teams match your search.' : 'No sales teams yet. Create the first one!'} />
        </Card>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)', lg: 'repeat(4, 1fr)' },
            gap: 2,
          }}
        >
          {paged.map((record) => (
            <SalesTeamKanbanCard
              key={record.id}
              record={record}
              onClick={() => onCardClick && onCardClick(record)}
              onDelete={onDeleteClick}
            />
          ))}
        </Box>
      )}

      {/* Pagination */}
      {total > rowsPerPage && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>
              {page * rowsPerPage + 1}–{Math.min((page + 1) * rowsPerPage, total)} of {total}
            </Typography>
            <Button
              size="small"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
              sx={{ minWidth: 32, fontSize: 'var(--font-base)' }}
            >
              ‹
            </Button>
            <Button
              size="small"
              disabled={(page + 1) * rowsPerPage >= total}
              onClick={() => setPage((p) => p + 1)}
              sx={{ minWidth: 32, fontSize: 'var(--font-base)' }}
            >
              ›
            </Button>
          </Box>
        </Box>
      )}
    </Box>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SalesTeam – main orchestrator
// ─────────────────────────────────────────────────────────────────────────────
export default function SalesTeam({ parentBreadcrumb = 'CRM' }) {
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVER);
  const [listError, setListError] = useState(null);

  const [viewMode, setViewMode] = useState('list');   // 'list' | 'kanban' | 'form'
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();
  const [snackbar, setSnackbar] = useState(null);

  // ── Form handlers ───────────────────────────────────────────────────────
  const handleOpenForm = async (record = null) => {
    setFormError(null);
    setFieldErrors({});
    let full = record;
    if (record?.id) {
      setFormLoading(true);
      full = await fetchRecord(record);
      setFormLoading(false);
      if (!full) return;
    }
    setSelectedRecord(full);
    setViewMode('form');
  };

  const handleBackToList = () => {
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode((prev) => (prev === 'form' ? 'list' : prev));
  };

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});

    if (!formData.name?.trim()) {
      setFieldErrors({ name: 'Team name is required.' });
      setFormLoading(false);
      return;
    }

    const isExisting = Boolean(selectedRecord && selectedRecord.id);
    const payload = {
      name: formData.name.trim(),
      team_member_id: formData.team_member_id ? Number(formData.team_member_id) : null,
    };

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await salesTeamService.update(selectedRecord.id, payload);
      } else {
        savedRecord = await salesTeamService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      console.error('SalesTeam save error:', err);
      setFormError(err.message || 'Failed to save sales team.');
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this sales team?')) return;
    try {
      await salesTeamService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      console.error('SalesTeam delete error:', err);
      setListError(err.message || 'Failed to delete sales team.');
    }
  };

  // ── Breadcrumbs ─────────────────────────────────────────────────────────
  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: parentBreadcrumb },
    { label: 'Settings' },
    { label: 'Sales Teams', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `Team #${selectedRecord.id}`) : 'New Team',
    });
  }

  // ── View switcher ───────────────────────────────────────────────────────
  const viewSwitchControl = (
    <ViewSwitcher
      currentView={viewMode === 'form' ? 'list' : viewMode}
      onViewChange={(m) => setViewMode(m)}
    />
  );

  // ── Form view ───────────────────────────────────────────────────────────
  if (viewMode === 'form') {
    return (
      <>
        <SalesTeamFormView
          initialData={selectedRecord}
          records={data}
          onNavigateRecord={(rec) => handleOpenForm(rec)}
          onNew={() => handleOpenForm(null)}
          onSave={handleSave}
          onBack={handleBackToList}
          loading={formLoading}
          error={formError}
          fieldErrors={fieldErrors}
        />
        <Snackbar
          open={Boolean(snackbar)}
          autoHideDuration={3000}
          onClose={() => setSnackbar(null)}
          message={snackbar}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        />
      </>
    );
  }

  // ── Kanban view ─────────────────────────────────────────────────────────
  if (viewMode === 'kanban') {
    return (
      <>
        <SalesTeamKanbanView
          server={server}
          onRowsChange={setData}
          loading={formLoading}
          error={listError}
          onCardClick={(rec) => handleOpenForm(rec)}
          onCreateClick={() => handleOpenForm(null)}
          onDeleteClick={handleDelete}
          breadcrumbs={breadcrumbs}
          viewSwitchControl={viewSwitchControl}
        />
        <Snackbar
          open={Boolean(snackbar)}
          autoHideDuration={3000}
          onClose={() => setSnackbar(null)}
          message={snackbar}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        />
      </>
    );
  }

  // ── List view (default) ─────────────────────────────────────────────────
  return (
    <>
      <DynamicListView
        config={salesTeamConfig}
        data={data}
        server={server}
        onRowsChange={setData}
        loading={formLoading}
        error={listError}
        onRowClick={(rec) => handleOpenForm(rec)}
        onCreateClick={() => handleOpenForm(null)}
        onDeleteClick={handleDelete}
        breadcrumbs={breadcrumbs}
        viewSwitchControl={viewSwitchControl}
      />
      <Snackbar
        open={Boolean(snackbar)}
        autoHideDuration={3000}
        onClose={() => setSnackbar(null)}
        message={snackbar}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </>
  );
}


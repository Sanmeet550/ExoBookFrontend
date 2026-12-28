import { useState } from 'react';
import {
  Box, Button, Card, Chip, CircularProgress, Table, TableBody, TableCell, TableHead, TableRow, Typography,
} from '@mui/material';
import { Sync } from '@mui/icons-material';
import { DynamicListView } from '../../common';
import { PageHeader } from '../../common/ui';
import { modelRegistryService } from '../../../services/resources/modelRegistryService';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { useNotify } from '../../../context/NotificationContext';

const listConfig = {
  title: 'Models',
  primaryKey: 'id',
  modelName: 'ir_model',
  registryModel: 'ir_model',
  columns: [
    { field: 'name', headerName: 'Technical Name', flex: 1, sortable: true },
    { field: 'label', headerName: 'Model', flex: 1, sortable: true },
    { field: 'model_class', headerName: 'Class', flex: 1, sortable: true },
    { field: 'module', headerName: 'Module', width: 140, sortable: true },
    { field: 'field_count', headerName: 'Fields', width: 90, sortable: false }, // computed by the server
  ],
};

// One page at a time from the server (POST /records/ir_model/search, with the computed field_count).
const SERVER = { model: 'ir_model', service: modelRegistryService };

const TYPE_COLORS = {
  many2one: '#2563EB', one2many: '#7C3AED', many2many: '#DB2777', selection: '#D97706',
  boolean: '#059669', date: '#0891B2', datetime: '#0891B2', number: '#475569', text: '#64748B',
};

const cellSx = { fontSize: 'var(--font-sm)' };
const headSx = { fontSize: 'var(--font-xs)', fontWeight: 700, color: 'var(--text-secondary)' };
const yes = (value) => (value ? 'Yes' : '');

function ModelFields({ model, onBack }) {
  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <PageHeader
        title={model.label}
        titleAdornment={<Typography component="span" sx={{ color: 'var(--text-secondary)' }}>({model.name})</Typography>}
        subtitle={<>Class <strong>{model.model_class}</strong> · module <strong>{model.module}</strong> · {model.field_ids.length} fields</>}
        breadcrumbs={[{ label: 'Master' }, { label: 'Models', onClick: onBack }, { label: model.name }]}
      />
      <Card sx={{ bgcolor: 'white', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)', overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {['Field', 'Label', 'Type', 'Database Type', 'Related Model', 'Required', 'Unique', 'Selection Values'].map((h) => (
                <TableCell key={h} sx={headSx}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {model.field_ids.map((field) => (
              <TableRow key={field.id} hover>
                <TableCell sx={{ ...cellSx, fontWeight: 600, fontFamily: 'monospace' }}>
                  {field.name}{field.primary_key ? ' 🔑' : ''}
                </TableCell>
                <TableCell sx={cellSx}>{field.label}</TableCell>
                <TableCell sx={cellSx}>
                  <Chip size="small" label={field.field_type} sx={{ height: 22, fontSize: 'var(--font-2xs)', fontWeight: 700, color: 'var(--text-inverse)', bgcolor: TYPE_COLORS[field.field_type] || 'var(--text-secondary)' }} />
                </TableCell>
                <TableCell sx={{ ...cellSx, fontFamily: 'monospace', color: 'var(--text-body)' }}>{field.column_type || '—'}</TableCell>
                <TableCell sx={{ ...cellSx, fontFamily: 'monospace' }}>{field.relation || ''}</TableCell>
                <TableCell sx={cellSx}>{yes(field.required)}</TableCell>
                <TableCell sx={cellSx}>{yes(field.unique)}</TableCell>
                <TableCell sx={{ ...cellSx, color: 'var(--text-body)', maxWidth: 320 }}>{field.selection || ''}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Box>
  );
}

/**
 * Model Registry (Master > Models)
 *
 * Read-only view of every model and its fields, as stored in ir_model / ir_model_field.
 * The backend fills these tables from the code at startup; "Sync now" re-reads them on demand.
 */
export default function ModelRegistry() {
  const notify = useNotify();
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVER);
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const openModel = async (record) => {
    if (!record?.id) return;
    setDetailLoading(true);
    try {
      // The model with its fields; one that no longer exists returns to the list (useServerRecords).
      const model = await fetchRecord({ id: record.id });
      if (model) setSelected(model);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeModel = () => setSelected(null);

  useRecordRoute({ viewMode: selected ? 'form' : 'list', selectedRecord: selected, data, lookup, onOpen: openModel, onClose: closeModel });

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await modelRegistryService.sync();
      notify.success(`Synced ${result.models} models and ${result.fields} fields.`);
      refresh();
    } catch (err) {
      notify.error(err.message || 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  if (detailLoading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress size={24} sx={{ color: 'var(--color-primary)' }} /></Box>;
  }
  if (selected) return <ModelFields model={selected} onBack={closeModel} />;

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
        <Button
          size="small"
          variant="outlined"
          startIcon={syncing ? <CircularProgress size={12} /> : <Sync sx={{ fontSize: 18 }} />}
          onClick={handleSync}
          disabled={syncing}
          sx={{ height: 32, fontSize: 'var(--font-sm)', textTransform: 'none', color: 'var(--color-primary)', borderColor: 'var(--border-strong)' }}
        >
          Sync now
        </Button>
      </Box>
      <DynamicListView
        config={listConfig}
        data={data}
        server={server}
        onRowsChange={setData}
        onRowClick={openModel}
        onRefresh={refresh}
        breadcrumbs={[{ label: 'Master' }, { label: 'Models' }]}
      />
    </Box>
  );
}

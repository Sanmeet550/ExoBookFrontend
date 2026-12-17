import { useEffect, useState } from 'react';
import { Alert, Box, Card, Typography } from '@mui/material';
import FormViewToolbar from './FormViewToolbar';
import Chatter from './Chatter';
import { searchService } from '../../services/searchService';
import { formatDateTime } from '../../utils/dateTime';
import { useAuth } from '../../context/AuthContext';

/** "Created by Admin on … · Last updated by Admin on …" for a saved record (create_uid / write_uid). */
function RecordStamp({ record }) {
  const [users, setUsers] = useState({});
  const hasStamp = Boolean(record?.create_uid || record?.write_uid);
  const createUid = record?.create_uid;
  const writeUid = record?.write_uid;
  useEffect(() => {
    if (!hasStamp) return undefined;
    let alive = true;
    // Only these two users' names (not the whole user list)
    const ids = [createUid, writeUid].filter(Boolean);
    searchService
      .names('users', ids)
      .then((cache) => alive && setUsers(Object.fromEntries(ids.map((id) => [id, cache.get(id)]))))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hasStamp, createUid, writeUid]);
  if (!hasStamp) return null;
  const part = (label, uid, when) => {
    if (!uid) return null;
    const date = when ? ` on ${formatDateTime(when)}` : '';
    return `${label} ${users[uid] || `User #${uid}`}${date}`;
  };
  const text = [
    part('Created by', record.create_uid, record.created_at),
    part('Last updated by', record.write_uid, record.updated_at),
  ].filter(Boolean).join('  ·  ');
  return (
    <Typography sx={{ mt: 0.75, px: 0.5, fontSize: '0.65rem', color: '#64748B', textAlign: 'right' }}>
      {text}
    </Typography>
  );
}

/**
 * FormView: the standard form screen of every table.
 *
 *   [New] Parent / Record   [save][discard] (when changed)   1/80 < >     ← header (FormViewToolbar)
 *   error message (if any)
 *   ┌ form sheet ───────────────────────────────────────────────┐
 *   │ children (fields, notebooks, status bar …)                │
 *   └───────────────────────────────────────────────────────────┘
 *   chatter (saved records)
 *
 * Saving and discarding live only in the header; the sheet has no footer buttons.
 * DynamicFormView renders any table from metadata with it; custom forms pass their own fields as children.
 *
 * Props
 *   parentLabel, onBack           breadcrumb ("Leads / Acme")    recordName   current record title
 *   breadcrumbs                   crumbs before the parent: [{ label, onClick }] (e.g. the sales order a
 *                                 delivery was opened from: "Sales Orders / S00012 / Deliveries / WH/OUT/00003")
 *   onNew                         "New" button
 *   records, currentIndex, onNavigateRecord    record counter and < > (records = the list behind the form)
 *   isDirty, saving, disabled, onSave, onDiscard
 *   error                         message shown above the sheet
 *   bodyPadding                   padding inside the sheet (0 when the children draw their own sections)
 *   statSlot, extraRightSlot      extra header content (smart buttons, status chevrons)
 *   chatter                       { model, recordId, refreshKey, onActivity, activities, scheduleRequest,
 *                                   onActivitiesChange } for saved records (Chatter.jsx), or null
 *   record                        the saved record: shows who created / last updated it (create_uid, write_uid)
 *   model                         backend model (e.g. "crm_lead"): without the Create / Edit right the form
 *                                 has no New button and cannot be saved (access rights)
 */
export default function FormView({
  parentLabel,
  onBack,
  breadcrumbs = [],
  recordName,
  onNew,
  records = [],
  currentIndex = -1,
  onNavigateRecord,
  isDirty = false,
  saving = false,
  disabled = false,
  onSave,
  onDiscard,
  error = null,
  bodyPadding = 2,
  statSlot = null,
  extraRightSlot = null,
  chatter = null,
  record = null,
  model = null,
  children,
}) {
  const { can } = useAuth();
  const canSave = can(model, record?.id ? 'write' : 'create');
  const canCreate = can(model, 'create');
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex !== -1 && currentIndex < records.length - 1;

  const handleSubmit = (event) => {
    event?.preventDefault();
    if (isDirty && canSave && !saving) onSave?.();
  };

  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <FormViewToolbar
        onNew={canCreate ? onNew : undefined}
        hasPrev={hasPrev}
        hasNext={hasNext}
        onPrev={() => hasPrev && onNavigateRecord?.(records[currentIndex - 1])}
        onNext={() => hasNext && onNavigateRecord?.(records[currentIndex + 1])}
        currentIndex={currentIndex}
        totalRecords={records.length}
        onSave={handleSubmit}
        onDiscard={onDiscard}
        isDirty={isDirty && canSave}
        saving={saving}
        disabled={disabled}
        recordName={recordName}
        parentBreadcrumb={{ label: parentLabel, onClick: onBack }}
        ancestors={breadcrumbs}
        statSlot={statSlot}
        extraRightSlot={extraRightSlot}
      />

      {!canSave && (
        <Alert severity="info" sx={{ mb: 1.5, py: 0.25, fontSize: '0.6875rem' }}>
          {record?.id ? 'You can view this record but not change it.' : 'You are not allowed to create records here.'}
        </Alert>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 1.5, py: 0.25, fontSize: '0.6875rem' }}>
          {error}
        </Alert>
      )}

      <Card
        component="form"
        onSubmit={handleSubmit}
        noValidate
        sx={{
          bgcolor: 'white',
          p: bodyPadding,
          border: '1px solid #E2E8F0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          borderRadius: '4px',
          overflow: 'hidden',
          position: 'relative', // a CornerRibbon in the children
        }}
      >
        {children}
      </Card>

      <RecordStamp record={record} />

      {chatter?.recordId ? (
        <Chatter
          model={chatter.model}
          recordId={chatter.recordId}
          refreshKey={chatter.refreshKey}
          onActivity={chatter.onActivity}
          activities={chatter.activities}
          scheduleRequest={chatter.scheduleRequest}
          onActivitiesChange={chatter.onActivitiesChange}
        />
      ) : null}
    </Box>
  );
}

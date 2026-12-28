import { useState } from 'react';
import useRecordRoute from '../../../navigation/useRecordRoute';
import useServerRecords from '../useServerRecords';
import { MESSAGES, savedRecordOf, useNotify } from '../../../context/NotificationContext';
import { DynamicListView, DynamicFormView } from '../../common';
import { usersService } from '../../../services/resources/usersService';
import { MODEL_METADATA } from '../../../config/modelMetadata';
import { useAuth } from '../../../context/AuthContext';
import { Button } from '@mui/material';
import { LockResetOutlined } from '@mui/icons-material';
import SetPasswordDialog from './SetPasswordDialog';

/**
 * Users Master Component
 * 
 * Configured with dynamic model metadata:
 * - Endpoints: GET /view/users, POST /create/users, PATCH /update/users/{id}, DELETE /delete/users/{id}
 */
export const usersConfig = {
  title: 'Users',
  primaryKey: 'id',
  createButtonText: 'New User',
  model: 'users',
  columns: [
    { field: 'id', headerName: 'ID', width: 80, sortable: true },
    { field: 'name', headerName: 'Full Name', flex: 1, sortable: true },
    { field: 'login', headerName: 'Login Username', width: 180, sortable: true },
  ],
  formFields: MODEL_METADATA.users.fields,
};

// One page at a time from the server (POST /records/users/search).
const SERVER = { model: 'users', service: usersService, fields: ['name', 'login'] };

export default function Users() {
  const { data, setData, server, refresh, fetchRecord, lookup } = useServerRecords(SERVER);
  const [listError, setListError] = useState(null);

  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();
  const { user: currentUser, refreshUser, refreshAccess } = useAuth();
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);


  // The list rows hold the listed columns only: the form loads the whole record.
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
    setViewMode('list');
  };

  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});

    const pKey = usersConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);

    // The password is not part of the form: it is set with the "Set Password" button.
    const payload = {
      name: formData.name?.trim(),
      login: formData.login?.trim(),
      tz: formData.tz || null,
      group_ids: (formData.group_ids || []).map(Number),
    };

    let savedRecord = null;
    try {
      if (isExisting) {
        savedRecord = await usersService.update(selectedRecord[pKey], payload);
        if (Number(selectedRecord[pKey]) === Number(currentUser?.id)) {
          await refreshUser();
          refreshAccess();
        }
      } else {
        savedRecord = await usersService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on the form: a created record continues as an existing one (its id goes into the URL).
      const nextRecord = savedRecordOf(savedRecord, payload, selectedRecord);
      if (nextRecord) setSelectedRecord(nextRecord);
      else handleBackToList();
    } catch (err) {
      setFormError(err.message || 'Failed to save user.');
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this user?')) return;
    try {
      await usersService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      setListError(err.message || 'Failed to delete user.');
    }
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  useRecordRoute({ viewMode, selectedRecord, data, lookup, onOpen: handleOpenForm, onClose: handleBackToList });

  const breadcrumbs = [
    { label: 'Master' },
    { label: 'Users', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `User #${selectedRecord[usersConfig.primaryKey]}`) : 'New User',
    });
  }

  if (viewMode === 'form') {
    const isExistingUser = Boolean(selectedRecord?.[usersConfig.primaryKey]);
    return (
      <>
      <DynamicFormView
        statusBarSlot={
          isExistingUser ? (
            <Button
              size="small"
              variant="outlined"
              startIcon={<LockResetOutlined sx={{ fontSize: 18 }} />}
              onClick={() => setPasswordDialogOpen(true)}
              sx={{ height: 36, fontSize: 'var(--font-sm)', textTransform: 'none', color: 'var(--color-primary)', borderColor: 'var(--border-strong)' }}
            >
              Set Password
            </Button>
          ) : null
        }
        config={usersConfig}
        initialData={selectedRecord}
        records={data}
        onNavigateRecord={(rec) => handleOpenForm(rec)}
        onNew={() => handleOpenForm(null)}
        loading={formLoading}
        error={formError}
        fieldErrors={fieldErrors}
        onSave={handleSave}
        onBack={handleBackToList}
      />
      {isExistingUser && (
        <SetPasswordDialog user={selectedRecord} open={passwordDialogOpen} onClose={() => setPasswordDialogOpen(false)} />
      )}
      </>
    );
  }

  return (
    <DynamicListView
      config={usersConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      loading={formLoading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onDeleteClick={handleDelete}
      breadcrumbs={breadcrumbs}
    />
  );
}


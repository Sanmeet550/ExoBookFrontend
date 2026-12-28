import { useState, useEffect, useCallback, useMemo } from 'react';
import { DynamicListView, DynamicKanbanView, ViewSwitcher } from '../common';
import CRMFormView from './CRMFormView';
import { crmService } from '../../services/resources/crmService';
import { leadStatusService } from '../../services/resources/leadStatusService';
import { opportunityStatusService } from '../../services/resources/opportunityStatusService';
import { currencyService } from '../../services/resources/currencyService';
import { useCompany } from '../../context/CompanyContext';
import { MODEL_METADATA } from '../../config/modelMetadata';
import useRecordRoute from '../../navigation/useRecordRoute';
import { navigate } from '../../navigation/router';
import { MESSAGES, useNotify } from '../../context/NotificationContext';
import NextActivity from './NextActivity';
import { PriorityStars } from './CrmFormExtras';
import CrmImportDialog from './CrmImportDialog';
import { Box, Button, Tooltip } from '@mui/material';
import apiClient from '../../services/apiClient';

/**
 * CRM Lead / Opportunity Module Configuration
 *
 * Exclusively integrated with FastAPI backend:
 * - GET    /crm/view/all
 * - GET    /crm/view/{lead_id}
 * - POST   /crm/create
 * - PATCH  /crm/update/{lead_id}
 * - DELETE /crm/delete/{lead_id}
 */
export const baseCrmConfig = {
  title: 'CRM',
  primaryKey: 'id',
  createButtonText: 'New',
  model: 'crm',
  service: crmService,
  // Ready-made filters (Filters menu of the search bar); '$uid' is the signed-in user, '$...' dates are today's.
  searchFilters: [
    { key: 'my_pipeline', label: 'My Pipeline', group: 'owner',
      domain: { match: 'all', conditions: [{ field: 'user_id', operator: 'in', value: '$uid' }] } },
    { key: 'unassigned', label: 'Unassigned', group: 'owner',
      domain: { match: 'all', conditions: [{ field: 'user_id', operator: 'not set' }] } },
    { key: 'closing_this_month', label: 'Closing this month', group: 'closing',
      domain: { match: 'all', conditions: [{ field: 'expected_closing_date', operator: 'between', value: '$month_start', value2: '$month_end' }] } },
    { key: 'overdue', label: 'Overdue', group: 'closing',
      domain: { match: 'all', conditions: [{ field: 'expected_closing_date', operator: '<', value: '$today' }] } },
    // Planned activities (searched through activity_ids on the server)
    { key: 'my_activities', label: 'My Activities', group: 'activities',
      domain: { match: 'all', conditions: [{ field: 'activity_ids.user_id', operator: 'in', value: '$uid' }] } },
    { key: 'late_activities', label: 'Late Activities', group: 'activities',
      domain: { match: 'all', conditions: [{ field: 'activity_ids.date_deadline', operator: '<', value: '$today' }] } },
    { key: 'today_activities', label: "Today's Activities", group: 'activities',
      domain: { match: 'all', conditions: [{ field: 'activity_ids.date_deadline', operator: '=', value: '$today' }] } },
    { key: 'future_activities', label: 'Future Activities', group: 'activities',
      domain: { match: 'all', conditions: [{ field: 'activity_ids.date_deadline', operator: '>', value: '$today' }] } },
    // Priority, won, lost (lost records are archived: only the Lost filter shows them)
    { key: 'high_priority', label: 'High Priority (2-3 stars)', group: 'priority',
      domain: { match: 'all', conditions: [{ field: 'priority', operator: 'in', value: ['2', '3'] }] } },
  ],
  columns: [
    { field: 'id', headerName: 'ID', width: 80, sortable: true },
    { field: 'name', headerName: 'Name', flex: 1.2, sortable: true },
    { field: 'type', headerName: 'Type', width: 100, sortable: true },
    { sortable: false, field: 'stage_name', headerName: 'Stage', width: 130 },
    { sortable: false, field: 'customer_name', headerName: 'Customer / Partner', flex: 1 },
    { sortable: false, field: 'company_name', headerName: 'Company', width: 140 },
    { sortable: false, field: 'currency_name', headerName: 'Currency', width: 90 },
    { field: 'email', headerName: 'Email', flex: 1, sortable: true },
    { field: 'phone', headerName: 'Phone', width: 120, sortable: true },
    { field: 'expected_revenue', headerName: 'Expected Revenue', width: 130, sortable: true, type: 'currency' },
    { field: 'expected_closing_date', headerName: 'Closing Date', width: 110, sortable: true },
    { field: 'reference', headerName: 'Reference', width: 110, sortable: true },
  ],
  formFields: MODEL_METADATA.crm.fields,
};

// Stage badge colors for Kanban
const STAGE_COLORS = ['#3B82F6', '#EAB308', '#8B5CF6', '#10B981', '#EC4899', '#06B6D4', '#F97316'];

export default function CRM({ recordType = 'lead' }) {
  // Company context for company-based record isolation
  const { activeCompanyId, activeCompany, companies } = useCompany();

  // recordType: 'lead' or 'opportunity' — filters and defaults the type field
  const typeLabel = recordType === 'opportunity' ? 'Opportunity' : 'Lead';
  const typeValue = recordType === 'opportunity' ? 'opportunity' : 'lead';
  const [data, setData] = useState([]);
  const [stages, setStages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);

  const [viewMode, setViewMode] = useState('list'); // 'list' | 'kanban' | 'form'
  const [importOpen, setImportOpen] = useState(false); // CSV import dialog
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const notify = useNotify();

  const isOpportunity = recordType === 'opportunity';
  const statusService = isOpportunity ? opportunityStatusService : leadStatusService;
  const statusFieldKey = isOpportunity ? 'opportunity_status' : 'lead_status';
  const statusFieldIdKey = isOpportunity ? 'opportunity_status_id' : 'lead_status_id';

  // The leads themselves load page by page from the server (DynamicListView / DynamicKanbanView server
  // mode); this screen keeps the stages, currency symbols, and the records on screen (form navigation).
  const [currencySymbols, setCurrencySymbols] = useState({});
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const [stageRecords, currencyRecords] = await Promise.all([
        statusService.getAll().catch(() => []),
        currencyService.getAll().catch(() => []),
      ]);
      const sortedStages = Array.isArray(stageRecords)
        ? [...stageRecords].sort((a, b) => (a.sequence ?? a.id ?? 10) - (b.sequence ?? b.id ?? 10))
        : [];
      setStages(sortedStages);
      setCurrencySymbols(Object.fromEntries((Array.isArray(currencyRecords) ? currencyRecords : [])
        .filter((c) => c && c.id).map((c) => [c.id, c.symbol || c.name])));
    } catch (err) {
      setListError(err.message || 'Failed to load the CRM stages.');
    } finally {
      setLoading(false);
    }
  }, [statusService]);

  /** A server row shaped for the columns and cards (names of the stage, customer, company and currency). */
  const mapRecord = useCallback((r) => {
    const statusId = r[statusFieldKey] ?? null;
    return {
      ...r,
      type: r.type || 'lead',
      [statusFieldIdKey]: statusId,
      customer_name: r.partner_id__display || r.partner_name || '—',
      stage_name: r[`${statusFieldKey}__display`] || 'Unassigned',
      company_name: r.company_id__display || '—',
      currency_name: currencySymbols[r.currency_id] || r.currency_id__display || '—',
      expected_revenue: r.expected_revenue ?? 0,
      expected_closing_date: r.expected_closing_date || '—',
      email: r.email || '—',
      phone: r.phone || '—',
      reference: r.reference || '—',
    };
  }, [statusFieldKey, statusFieldIdKey, currencySymbols]);

  const server = useMemo(() => ({
    model: 'crm_lead',
    domain: [['type', '=', typeValue]],
    mapRecord,
    reloadKey: `${reloadKey}-${activeCompanyId}`, // the server filters by the active company: reload on a switch
  }), [typeValue, mapRecord, reloadKey, activeCompanyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  /**
   * Dynamic Kanban configuration built from backend stages
   */
  const dynamicConfig = useMemo(() => {
    const kanbanColumns = stages.map((s, idx) => ({
      value: s.id,
      label: s.name,
      color: s.is_won ? 'var(--success-text)' : STAGE_COLORS[idx % STAGE_COLORS.length],
    }));

    return {
      ...baseCrmConfig,
      title: typeLabel === 'Opportunity' ? 'Opportunities' : 'Leads',
      createButtonText: `New ${typeLabel}`,
      searchFilters: [
        ...baseCrmConfig.searchFilters,
        { key: 'won', label: 'Won', group: 'won_lost',
          domain: { match: 'all', conditions: [{ field: `${statusFieldKey}_id.is_won`, operator: 'true' }] } },
        { key: 'lost', label: 'Lost', group: 'won_lost',
          domain: { match: 'all', conditions: [{ field: 'active', operator: 'false' }] } },
      ],
      // Quick Group By choices (any other field: "Add Custom Group")
      searchGroupBys: [
        isOpportunity ? 'opportunity_status' : 'lead_status', 'user_id', 'sales_team', 'partner_id',
        'source_id', 'medium_id', 'campaign_id', 'lost_reason_id', 'priority',
        'expected_closing_date', 'date_conversion', 'date_closed', 'created_at',
      ],
      columns: [
        { field: 'id', headerName: 'ID', width: 80, sortable: true },
        { field: 'name', headerName: 'Name', flex: 1.2, sortable: true },
        { field: 'type', headerName: 'Type', width: 100, sortable: true },
        { sortable: false, field: 'stage_name', headerName: isOpportunity ? 'Opportunity Status' : 'Lead Status', width: 150 },
        { sortable: false, field: 'customer_name', headerName: 'Customer / Partner', flex: 1 },
        { sortable: false, field: 'company_name', headerName: 'Company', width: 140 },
        { sortable: false, field: 'currency_name', headerName: 'Currency', width: 90 },
        { field: 'email', headerName: 'Email', flex: 1, sortable: true },
        { field: 'phone', headerName: 'Phone', width: 120, sortable: true },
        { field: 'expected_revenue', headerName: 'Expected Revenue', width: 130, sortable: true, type: 'currency' },
        { field: 'probability', headerName: 'Probability', width: 100, sortable: true,
          render: (row) => (row.probability === undefined || row.probability === null ? '—' : `${Math.round(row.probability)}%`) },
        { field: 'prorated_revenue', headerName: 'Weighted Revenue', width: 140, sortable: true, type: 'currency' },
        { field: 'priority', headerName: 'Priority', width: 90, sortable: true,
          render: (row) => <PriorityStars value={row.priority} size={14} /> },
        { field: 'expected_closing_date', headerName: 'Closing Date', width: 110, sortable: true },
        { field: 'activity_date_deadline', headerName: 'Next Activity', width: 190, sortable: false,
          render: (row) => <NextActivity record={row} /> },
        { field: 'reference', headerName: 'Reference', width: 110, sortable: true },
      ],
      kanban: {
        defaultGroupField: statusFieldKey,
        groupingOptions: [
          {
            field: statusFieldKey,
            label: 'Stage / Pipeline',
            columns: kanbanColumns.length > 0 ? kanbanColumns : [
              { value: null, label: 'Default Stage', color: '#3B82F6' },
            ],
          },
        ],
        kanbanCard: {
          titleField: 'name',
          subtitleField: 'customer_name',
          monetaryField: 'expected_revenue',
          dateField: 'expected_closing_date',
          badgeField: 'stage_name',
          renderFooter: (record) => (
            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
              <PriorityStars value={record.priority} size={13} />
              <NextActivity record={record} compact />
            </Box>
          ),
          extraFields: [
            { name: 'company_name', label: 'Company' },
            { name: 'currency_name', label: 'Currency' },
            { name: 'phone', label: 'Phone' },
            { name: 'email', label: 'Email' },
          ],
        },
      },
    };
  }, [stages, typeLabel, statusFieldKey]);  // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Opens the FormView for creating or editing a lead
   */
  const handleOpenForm = async (record = null) => {
    setFormError(null);
    setFieldErrors({});
    if (record && record.id) {
      try {
        setFormLoading(true);
        const detailed = await crmService.getById(record.id);
        const rawStatusId = isOpportunity
          ? (detailed?.opportunity_status ?? detailed?.opportunity_status_id ?? record?.opportunity_status ?? null)
          : (detailed?.lead_status ?? detailed?.lead_status_id ?? record?.lead_status ?? null);
        const statusId = rawStatusId !== null && rawStatusId !== undefined ? Number(rawStatusId) : null;
        const compId = detailed?.company_id ?? record?.company_id ?? activeCompanyId ?? null;
        const currId = detailed?.currency_id ?? record?.currency_id ?? activeCompany?.currency_id ?? null;

        setSelectedRecord({
          ...(detailed || record),
          [statusFieldKey]: statusId,
          [statusFieldIdKey]: statusId,
          lead_status: detailed?.lead_status ?? record?.lead_status ?? null,
          opportunity_status: detailed?.opportunity_status ?? record?.opportunity_status ?? null,
          company_id: compId ? Number(compId) : null,
          currency_id: currId ? Number(currId) : null,
        });
      } catch (err) {
        console.error('Failed to fetch detailed lead record:', err);
        const rawStatusId = isOpportunity
          ? (record?.opportunity_status ?? record?.opportunity_status_id ?? null)
          : (record?.lead_status ?? record?.lead_status_id ?? null);
        const fallbackStatus = rawStatusId !== null && rawStatusId !== undefined ? Number(rawStatusId) : null;
        const compId = record?.company_id ?? activeCompanyId ?? null;
        const currId = record?.currency_id ?? activeCompany?.currency_id ?? null;
        setSelectedRecord({
          ...record,
          [statusFieldKey]: fallbackStatus,
          [statusFieldIdKey]: fallbackStatus,
          lead_status: record?.lead_status ?? null,
          opportunity_status: record?.opportunity_status ?? null,
          company_id: compId ? Number(compId) : null,
          currency_id: currId ? Number(currId) : null,
        });
      } finally {
        setFormLoading(false);
      }
    } else {
      // For new records, set default company from active company, its currency, and current view type
      const defaultCompanyId = activeCompanyId || (companies[0]?.id ?? null);
      const defaultCompanyObj = companies.find((c) => Number(c.id) === Number(defaultCompanyId)) || activeCompany;
      const defaultCurrencyId = defaultCompanyObj?.currency_id || (companies[0]?.currency_id ?? null);

      setSelectedRecord({
        ...(record || {}),
        type: typeValue,
        company_id: defaultCompanyId ? Number(defaultCompanyId) : null,
        currency_id: defaultCurrencyId ? Number(defaultCurrencyId) : null,
      });
    }
    setViewMode('form');
  };

  /** The open record again from the server (after save, Won, Lost, Restore). */
  const reloadRecord = async (recordId) => {
    try {
      const fresh = await crmService.getById(recordId);
      setSelectedRecord((prev) => ({ ...prev, ...fresh }));
    } catch { /* the form keeps what it has */ }
    refresh();
  };

  const handleBackToList = () => {
    setSelectedRecord(null);
    setFormError(null);
    setFieldErrors({});
    setViewMode('list');
  };

  /**
   * Saves or updates a lead, strictly matching FastAPI Pydantic schemas:
   * CrmLeadCreate / CrmLeadUpdate
   */
  const handleSave = async (formData) => {
    setFormLoading(true);
    setFormError(null);
    setFieldErrors({});

    const pKey = baseCrmConfig.primaryKey;
    const isExisting = Boolean(selectedRecord && selectedRecord[pKey]);
    const recordTypeToSave = formData.type || typeValue;
    const isRecordOpp = recordTypeToSave === 'opportunity';

    const resolvedStatus = isRecordOpp
      ? (formData.opportunity_status ?? formData.opportunity_status_id ?? null)
      : (formData.lead_status ?? formData.lead_status_id ?? null);

    const text = (value) => (value && String(value).trim() ? String(value).trim() : null);
    const id = (value) => (value ? Number(value) : null);

    // Construct backend payload conforming to CrmLeadCreate / CrmLeadUpdate
    const payload = {
      name: formData.name ? formData.name.trim() : '',
      type: recordTypeToSave,
      expected_revenue:
        formData.expected_revenue !== '' &&
        formData.expected_revenue !== null &&
        formData.expected_revenue !== undefined
          ? Number(formData.expected_revenue)
          : null,
      partner_id: formData.partner_id ? Number(formData.partner_id) : null,
      lead_status: !isRecordOpp && resolvedStatus ? Number(resolvedStatus) : (formData.lead_status ? Number(formData.lead_status) : null),
      opportunity_status: isRecordOpp && resolvedStatus ? Number(resolvedStatus) : (formData.opportunity_status ? Number(formData.opportunity_status) : null),
      email: formData.email && formData.email.trim() ? formData.email.trim().toLowerCase() : null,
      phone: formData.phone && formData.phone.trim() ? formData.phone.trim() : null,
      pan: formData.pan && formData.pan.trim() ? formData.pan.trim().toUpperCase() : null,
      reference: formData.reference && formData.reference.trim() ? formData.reference.trim() : null,
      notes: formData.notes && formData.notes.trim() ? formData.notes.trim() : null,
      expected_closing_date: formData.expected_closing_date || null,
      company_id: formData.company_id ? Number(formData.company_id) : (activeCompanyId || null),
      currency_id: formData.currency_id ? Number(formData.currency_id) : (activeCompany?.currency_id || null),
      // customer details, contact and sales ownership
      partner_name: text(formData.partner_name),
      contact_name: text(formData.contact_name),
      function: text(formData.function),
      street: text(formData.street),
      street2: text(formData.street2),
      city: text(formData.city),
      zip: text(formData.zip),
      state_id: id(formData.state_id),
      country_id: id(formData.country_id),
      user_id: id(formData.user_id),
      sales_team: id(formData.sales_team),
      tag_ids: (formData.tag_ids || []).map(Number),
      priority: formData.priority || '0',
      // typed over: that value; otherwise null = the stage's (CRM_ROADMAP.md point 3)
      probability: formData.probability_manual && formData.probability !== '' ? Number(formData.probability) : null,
      source_id: id(formData.source_id),
      medium_id: id(formData.medium_id),
      campaign_id: id(formData.campaign_id),
    };

    try {
      let savedRecord;
      if (isExisting) {
        savedRecord = await crmService.update(selectedRecord[pKey], payload);
      } else {
        savedRecord = await crmService.create(payload);
      }
      refresh();
      notify.success(isExisting ? MESSAGES.updated : MESSAGES.created);
      // Stay on form view: update selectedRecord with saved data instead of navigating away
      if (isExisting) {
        await reloadRecord(selectedRecord[pKey]); // probability, weighted revenue, won date come from the server
      } else if (savedRecord && savedRecord.id) {
        // For new records, the created record's form, as the server computed it (probability, weighted revenue)
        setSelectedRecord({ ...payload, ...savedRecord });
        await reloadRecord(savedRecord.id);
      } else {
        handleBackToList();
      }
    } catch (err) {
      console.error('CRM save error:', err);
      setFormError(err.message || 'Failed to save CRM lead.');
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setFormLoading(false);
    }
  };

  /**
   * Deletes a lead
   */
  const handleDelete = async (id, options = {}) => {
    if (!options?.skipConfirm && !window.confirm('Are you sure you want to delete this CRM lead?')) return;
    try {
      await crmService.delete(id);
      notify.success(MESSAGES.deleted);
      refresh();
    } catch (err) {
      console.error('Failed to delete CRM lead:', err);
      setListError(err.message || 'Failed to delete CRM lead.');
      throw err;
    }
  };

  /**
   * Handles optimistic drag-and-drop card move between columns in Kanban
   */
  const handleRecordMove = async (record, targetValue) => {
    const targetNum = targetValue ? Number(targetValue) : null;
    const isRecordOpp = (record.type || typeValue) === 'opportunity';
    await crmService.update(record[baseCrmConfig.primaryKey], { [isRecordOpp ? 'opportunity_status' : 'lead_status']: targetNum });
    refresh(); // the board reloads its columns (counts, totals) from the server
  };

  // URL <-> screen sync: refresh, deep links and Back/Forward reopen the same record.
  // A lead opened by its URL may not be on the page loaded: the form loads it by id.
  useRecordRoute({
    viewMode, selectedRecord, data, loading, onOpen: handleOpenForm, onClose: handleBackToList,
    lookup: (id) => data.find((item) => String(item.id) === String(id)) || { id: Number(id) },
  });

  const breadcrumbs = [
    { label: 'CRM' },
    { label: typeLabel === 'Opportunity' ? 'Opportunities' : 'Leads', onClick: viewMode === 'form' ? handleBackToList : undefined },
  ];
  if (viewMode === 'form') {
    breadcrumbs.push({
      label: selectedRecord ? (selectedRecord.name || `${typeLabel} #${selectedRecord[baseCrmConfig.primaryKey]}`) : `New ${typeLabel}`,
    });
  }

  // Render Full-Page CRM FormView with Odoo Status Progression bar
  if (viewMode === 'form') {
    return (
      <CRMFormView
        initialData={selectedRecord}
        recordType={typeValue}
        records={data}
        activeCompanyId={activeCompanyId}
        activeCompany={activeCompany}
        companies={companies}
        onNavigateRecord={(rec) => handleOpenForm(rec)}
        onNew={() => handleOpenForm(null)}
        loading={formLoading}
        error={formError}
        fieldErrors={fieldErrors}
        onSave={handleSave}
        onBack={handleBackToList}
        stages={stages}
        onStageUpdated={(newStageId) => {
          setSelectedRecord((prev) =>
            prev
              ? {
                  ...prev,
                  [statusFieldKey]: newStageId,
                  [statusFieldIdKey]: newStageId,
                }
              : prev
          );
          refresh();
        }}
        onRecordChanged={() => selectedRecord?.id && reloadRecord(selectedRecord.id)}
        onTypeConverted={(opportunity) => {
          // Open the resulting opportunity (the converted lead, or the one it was merged into).
          if (opportunity?.id) navigate(['crm', 'opportunities', String(opportunity.id)]);
          else refresh();
        }}
      />
    );
  }

  // View Switcher component to pass into both List and Kanban views
  const assignLeads = async () => {
    try {
      const result = await apiClient.post('/crm/assign', {});
      notify.success(`${result.assigned} assigned by the assignment rules${result.left ? `, ${result.left} left unassigned` : ''}.`);
      refresh();
    } catch (err) {
      setListError(err.message || 'Assignment failed.');
    }
  };
  const toolButton = { textTransform: 'none', fontSize: 'var(--font-sm)', height: 36, mr: 0.5 };
  const viewSwitchControl = (
    <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
      <Tooltip title="Import leads from a CSV file">
        <Button size="small" variant="outlined" sx={toolButton} onClick={() => setImportOpen(true)}>Import</Button>
      </Tooltip>
      <Tooltip title="Give unassigned leads a salesperson (CRM > Settings > Assignment Rules)">
        <Button size="small" variant="outlined" sx={toolButton} onClick={assignLeads}>Assign</Button>
      </Tooltip>
      <ViewSwitcher
        currentView={viewMode}
        onViewChange={(newMode) => setViewMode(newMode)}
      />
      <CrmImportDialog open={importOpen} leadType={typeValue} onClose={() => setImportOpen(false)} onImported={refresh} />
    </Box>
  );

  // Render Dynamic Kanban View
  if (viewMode === 'kanban') {
    return (
      <DynamicKanbanView
        config={dynamicConfig}
        data={data}
        server={server}
        onRowsChange={setData}
        loading={loading}
        error={listError}
        onCardClick={(rec) => handleOpenForm(rec)}
        onCreateClick={(defaults) => handleOpenForm(defaults ? { ...defaults } : null)}
        onRecordMove={handleRecordMove}
        breadcrumbs={breadcrumbs}
        viewSwitchControl={viewSwitchControl}
      />
    );
  }

  // Render Dynamic ListView
  return (
    <DynamicListView
      config={dynamicConfig}
      data={data}
      server={server}
      onRowsChange={setData}
      loading={loading}
      error={listError}
      onRowClick={(rec) => handleOpenForm(rec)}
      onCreateClick={() => handleOpenForm(null)}
      onDeleteClick={handleDelete}
      onRefresh={refresh}
      breadcrumbs={breadcrumbs}
      viewSwitchControl={viewSwitchControl}
    />
  );
}

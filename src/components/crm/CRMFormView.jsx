import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Box,
  Button,
  Grid,
  TextField,
  Divider,
  Snackbar,
  InputAdornment,
  Typography,
} from '@mui/material';
import {
  CalendarToday as CalendarTodayIcon,
  DescriptionOutlined as DescriptionOutlinedIcon,
  StarBorder as StarBorderIcon,
} from '@mui/icons-material';
import FormView from '../common/FormView';
import Many2oneField from '../common/Many2oneField';
import Many2manyField from '../common/Many2manyField';
import ConvertLeadDialog from './ConvertLeadDialog';
import {
  Customer360Dialog, LostDialog, PriorityStars, QuickPartnerDialog, QuotationsDialog, SequenceDialog,
  SimilarLeadsDialog, WonLostRibbon,
} from './CrmFormExtras';
import { navigate } from '../../navigation/router';
import { SALE_ORDERS_PATH } from '../../navigation/recordLinks';
import { formatDateTime } from '../../utils/dateTime';
import useUnsavedWarning from '../../navigation/useUnsavedWarning';
import StatusProgression from './StatusProgression';
import { searchService } from '../../services/searchService';
import { crmService } from '../../services/resources/crmService';
import { deadlineState, deadlineText, STATE_COLORS } from '../../services/resources/activityService';
import { currencyService } from '../../services/resources/currencyService';
import apiClient from '../../services/apiClient';
import { useCompany } from '../../context/CompanyContext';
import { useAuth } from '../../context/AuthContext';

/**
 * CRMFormView
 * 
 * Full-Page Odoo-style CRM FormView integrated with FastAPI:
 * - Single-Line Header: [New] [Breadcrumb] [Save] [Discard] ... [Status Progression Chevrons] [Page Counter] [<] [>]
 * - Stages displayed cleanly without enclosing box or container
 * - Dynamic stages fetched from LeadStatus master
 * - Clicking a stage updates the lead via PATCH /crm/update/{id}
 * - Customer / Partner dropdown loaded dynamically from contacts
 */
export default function CRMFormView({
  initialData = null,
  records = [],
  onNavigateRecord,
  onNew,
  loading = false,
  error = null,
  fieldErrors = {},
  onSave,
  onBack,
  stages = [],
  onStageUpdated,
  onTypeConverted,
  onRecordChanged,
  recordType = 'lead',
  activeCompanyId: propActiveCompanyId = null,
  activeCompany: propActiveCompany = null,
  companies: propCompanies = [],
}) {
  const isEditMode = Boolean(initialData && initialData.id);

  // Company and Currency context integration
  const companyContext = useCompany() || {};
  const companies = propCompanies.length > 0 ? propCompanies : (companyContext.companies || []);
  const activeCompanyId = propActiveCompanyId || companyContext.activeCompanyId;
  const activeCompany = propActiveCompany || companyContext.activeCompany;

  const [activeCurrency, setActiveCurrency] = useState(null); // the chosen currency (its symbol)

  // Form fields state and dirty tracking
  const [formData, setFormData] = useState({
    name: '',
    type: recordType || 'lead',
    expected_revenue: '',
    partner_id: '',
    company_id: '',
    currency_id: '',
    email: '',
    phone: '',
    pan: '',
    reference: '',
    expected_closing_date: '',
    notes: '',
    lead_status: '',
    lead_status_id: '',
    opportunity_status: '',
    opportunity_status_id: '',
    partner_name: '',
    street: '',
    street2: '',
    city: '',
    state_id: '',
    country_id: '',
    zip: '',
    contact_name: '',
    function: '',
    user_id: '',
    sales_team: '',
    tag_ids: [],
    priority: '0',
    probability: '',
    probability_manual: false,
    source_id: '',
    medium_id: '',
    campaign_id: '',
  });

  // Only the chosen currency is loaded (its symbol); the dropdown searches currencies as you type.
  useEffect(() => {
    if (!formData.currency_id) { setActiveCurrency(null); return undefined; }
    let cancelled = false;
    currencyService.getById(Number(formData.currency_id))
      .then((currency) => { if (!cancelled) setActiveCurrency(currency); })
      .catch(() => { if (!cancelled) setActiveCurrency(null); });
    return () => { cancelled = true; };
  }, [formData.currency_id]);
  const activeCurrencySymbol = activeCurrency?.symbol || activeCurrency?.name || '';
  const companyOptions = useMemo(() => companies.map((c) => ({ value: c.id, label: c.name })), [companies]);

  const [isDirty, setIsDirty] = useState(false);
  useUnsavedWarning(isDirty);
  const initialValuesRef = useRef({});

  // Current stage state
  const [currentStageId, setCurrentStageId] = useState(null);
  const [stageUpdating, setStageUpdating] = useState(false);
  const [stageMessage, setStageMessage] = useState(null);

  // Customer address: country and state are searched on the server as you type (with a country chosen,
  // only its states). The country of a state is looked up when the state is picked.
  const stateCountries = useRef(new Map()); // state id -> country id
  const countryOfState = async (stateId) => {
    const id = Number(stateId);
    if (!id) return null;
    if (!stateCountries.current.has(id)) {
      const result = await apiClient.post('/records/state/search', { domain: [['id', '=', id]], fields: ['country_id'], limit: 1 });
      stateCountries.current.set(id, result.records?.[0]?.country_id ?? null);
    }
    return stateCountries.current.get(id);
  };
  const stateDomain = formData.country_id ? [['country_id', '=', Number(formData.country_id)]] : undefined;

  // Customer / Partner: searched on the server as you type (contacts can be many); only its name is kept here.
  // Salesperson, sales team and tags: type-ahead searches too (nothing is loaded up front).
  const [partnerName, setPartnerName] = useState(null);
  const { user: currentUser, can } = useAuth();
  // "Create …" in a dropdown only for who may create that record (a sales rep may not add sources...)
  const quickCreate = (table) => (can(table, 'create')
    ? async (name) => { const r = await apiClient.post(`/${table}/create`, { name }); return { value: r.id, label: r.name }; }
    : undefined);
  // Odoo's default team for a new lead: the first sales team (one record, not the list).
  const [defaultTeamId, setDefaultTeamId] = useState('');
  useEffect(() => {
    let mounted = true;
    apiClient.post('/records/sales_team/search', { fields: ['name'], limit: 1 })
      .then((result) => mounted && setDefaultTeamId(result.records?.[0]?.id || ''))
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!formData.partner_id) { setPartnerName(null); return undefined; }
    let cancelled = false;
    searchService.names('partner', [Number(formData.partner_id)])  // cached: shared with the field
      .then((names) => { if (!cancelled) setPartnerName(names.get(Number(formData.partner_id)) ?? null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [formData.partner_id]);

  // Record navigation indices
  const currentIndex = isEditMode
    ? records.findIndex((r) => r.id === initialData.id)
    : -1;

  // Stages a sales team uses: its own plus the shared ones (no team). No team chosen: every stage.
  const stagesForTeam = (teamId) => {
    const team = Number(teamId) || null;
    if (!team) return stages;
    return stages.filter((s) => !(s.team_ids || []).length || s.team_ids.map(Number).includes(team));
  };
  const visibleStages = useMemo(() => stagesForTeam(formData.sales_team), [stages, formData.sales_team]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Initialize form data when initialData, stages, or active company changes
  useEffect(() => {
    let initialVals = {};
    const effectiveType = initialData?.type || recordType || 'lead';
    const isOpp = effectiveType === 'opportunity';

    if (initialData) {
      // Extract active status based on record type
      const rawLeadStatus = initialData.lead_status ?? initialData.lead_status_id ?? null;
      const leadStatusId = rawLeadStatus !== null && rawLeadStatus !== undefined ? Number(rawLeadStatus) : null;
      const rawOppStatus = initialData.opportunity_status ?? initialData.opportunity_status_id ?? null;
      const oppStatusId = rawOppStatus !== null && rawOppStatus !== undefined ? Number(rawOppStatus) : null;

      const activeStatusId = isOpp ? oppStatusId : leadStatusId;
      // A new record (no id; CRM passes starter values) gets the first sales team, like Odoo's default team.
      const teamId = initialData.sales_team || (initialData.id ? '' : defaultTeamId);
      const teamStages = stagesForTeam(teamId);

      // Retain previously selected company or fallback to active company
      const compId = initialData.company_id || activeCompanyId || (companies[0]?.id ?? '');
      const compObj = companies.find((c) => Number(c.id) === Number(compId)) || activeCompany;
      const currId = initialData.currency_id || compObj?.currency_id || ''; // the company's currency, never a guess

      initialVals = {
        name: initialData.name || '',
        type: effectiveType,
        expected_revenue: initialData.expected_revenue ?? '',
        partner_id: initialData.partner_id || '',
        company_id: compId ? Number(compId) : '',
        currency_id: currId ? Number(currId) : '',
        email: initialData.email || '',
        phone: initialData.phone || '',
        pan: initialData.pan || '',
        reference: initialData.reference || '',
        expected_closing_date: initialData.expected_closing_date || '',
        notes: initialData.notes || '',
        lead_status: leadStatusId || '',
        lead_status_id: leadStatusId || '',
        opportunity_status: oppStatusId || '',
        opportunity_status_id: oppStatusId || '',
        partner_name: initialData.partner_name || '',
        street: initialData.street || '',
        street2: initialData.street2 || '',
        city: initialData.city || '',
        state_id: initialData.state_id || '',
        country_id: initialData.country_id || '',
        zip: initialData.zip || '',
        contact_name: initialData.contact_name || '',
        function: initialData.function || '',
        // a new lead (no id yet; CRM passes starter values) belongs to whoever creates it, like Odoo
        user_id: initialData.user_id || (initialData.id ? '' : currentUser?.id || ''),
        sales_team: teamId,
        tag_ids: (initialData.tag_ids || []).map(Number),
        priority: initialData.priority || '0',
        probability: initialData.probability ?? '',
        probability_manual: Boolean(initialData.probability_manual),
        source_id: initialData.source_id || '',
        medium_id: initialData.medium_id || '',
        campaign_id: initialData.campaign_id || '',
      };
      setFormData(initialVals);
      setCurrentStageId(activeStatusId || (teamStages[0]?.id ?? null));
    } else {
      const defaultStageId = stagesForTeam(defaultTeamId)[0]?.id || null;
      // Default to active company and its configured currency
      const compId = activeCompanyId || (companies[0]?.id ?? '');
      const compObj = companies.find((c) => Number(c.id) === Number(compId)) || activeCompany;
      const currId = compObj?.currency_id || ''; // the company's currency, never a guess

      initialVals = {
        name: '',
        type: effectiveType,
        expected_revenue: '',
        partner_id: '',
        company_id: compId ? Number(compId) : '',
        currency_id: currId ? Number(currId) : '',
        email: '',
        phone: '',
        pan: '',
        reference: '',
        expected_closing_date: '',
        notes: '',
        lead_status: !isOpp ? (defaultStageId || '') : '',
        lead_status_id: !isOpp ? (defaultStageId || '') : '',
        opportunity_status: isOpp ? (defaultStageId || '') : '',
        opportunity_status_id: isOpp ? (defaultStageId || '') : '',
        partner_name: '',
        street: '',
        street2: '',
        city: '',
        state_id: '',
        country_id: '',
        zip: '',
        contact_name: '',
        function: '',
        user_id: currentUser?.id || '',
        sales_team: defaultTeamId,
        tag_ids: [],
        priority: '0',
        probability: '',
        probability_manual: false,
        source_id: '',
        medium_id: '',
        campaign_id: '',
      };
      setFormData(initialVals);
      setCurrentStageId(defaultStageId);
    }
    initialValuesRef.current = { ...initialVals };
    setIsDirty(false);
  }, [initialData, stages, recordType, activeCompanyId, activeCompany, companies, currentUser, defaultTeamId]);

  // Automatic currency update when company changes
  const handleCompanyChange = (e) => {
    const newCompId = e.target.value ? Number(e.target.value) : '';
    const foundComp = companies.find((c) => Number(c.id) === newCompId);
    const autoCurrencyId = foundComp?.currency_id || '';

    setFormData((prev) => ({
      ...prev,
      company_id: newCompId,
      currency_id: autoCurrencyId,
    }));
    setIsDirty(true);
  };

  // Handle stage change from StatusProgression or Stage dropdown
  const handleStageChange = async (newStageId) => {
    // Normalize both to numbers for reliable comparison
    const nextId = newStageId !== null && newStageId !== undefined ? Number(newStageId) : null;
    const prevId = currentStageId !== null && currentStageId !== undefined ? Number(currentStageId) : null;
    if (!nextId || nextId === prevId) return;

    const targetStage = stages.find((s) => Number(s.id) === nextId);
    const stageName = targetStage?.name || `Stage #${nextId}`;
    const isOpp = (formData.type || recordType) === 'opportunity';
    const statusField = isOpp ? 'opportunity_status' : 'lead_status';
    const statusFieldId = isOpp ? 'opportunity_status_id' : 'lead_status_id';

    if (isEditMode) {
      // Optimistic update: show immediately
      setCurrentStageId(nextId);
      setFormData((prev) => ({ ...prev, [statusField]: nextId, [statusFieldId]: nextId }));
      try {
        setStageUpdating(true);
        const teamChanged = String(initialValuesRef.current.sales_team ?? '') !== String(formData.sales_team ?? '');
        await crmService.update(initialData.id, {
          [statusField]: nextId,
          ...(teamChanged ? { sales_team: formData.sales_team || null } : {}),
        });
        if (teamChanged) initialValuesRef.current = { ...initialValuesRef.current, sales_team: formData.sales_team };
        setStageMessage(`Advanced to "${stageName}"`);
        if (onStageUpdated) onStageUpdated(nextId);
      } catch (err) {
        // Revert on failure
        console.error('Failed to update stage status:', err);
        setCurrentStageId(prevId);
        setFormData((prev) => ({ ...prev, [statusField]: prevId, [statusFieldId]: prevId }));
        setStageMessage(`Error updating stage: ${err.message || 'Server error'}`);
      } finally {
        setStageUpdating(false);
      }
    } else {
      setCurrentStageId(nextId);
      setFormData((prev) => {
        const next = { ...prev, [statusField]: nextId, [statusFieldId]: nextId };
        const dirty = Object.keys(next).some((k) => {
          const initV = initialValuesRef.current[k] ?? '';
          const currV = next[k] ?? '';
          return String(initV).trim() !== String(currV).trim();
        });
        setIsDirty(dirty);
        return next;
      });
    }
  };

  // Applies one or more field changes and recomputes the unsaved-changes flag.
  const updateFields = (changes) => {
    const newFormData = { ...formData, ...changes };
    setFormData(newFormData);
    const dirty = Object.keys(newFormData).some((k) => {
      const initV = initialValuesRef.current[k] ?? '';
      const currV = newFormData[k] ?? '';
      return String(initV).trim() !== String(currV).trim();
    });
    setIsDirty(dirty);
  };

  // A state brings its country; a country that does not contain the chosen state clears it.
  const handleStateSelect = async (stateId) => {
    if (!stateId) {
      updateFields({ state_id: '' });
      return;
    }
    updateFields({ state_id: stateId });
    const countryId = await countryOfState(stateId).catch(() => null);
    if (countryId) updateFields({ state_id: stateId, country_id: countryId });
  };
  const handleCountrySelect = async (countryId) => {
    const stateId = formData.state_id;
    updateFields({ country_id: countryId, ...(countryId ? {} : { state_id: '' }) });
    if (!countryId || !stateId) return;
    const stateCountry = await countryOfState(stateId).catch(() => null);
    if (Number(stateCountry) !== Number(countryId)) updateFields({ country_id: countryId, state_id: '' });
  };

  const handleTeamChange = (teamId) => {
    const changes = { sales_team: teamId };
    const allowed = stagesForTeam(teamId);
    if (currentStageId && !allowed.some((s) => Number(s.id) === Number(currentStageId))) {
      const firstStageId = allowed[0]?.id ?? null;
      const isOpp = (formData.type || recordType) === 'opportunity';
      const statusField = isOpp ? 'opportunity_status' : 'lead_status';
      changes[statusField] = firstStageId || '';
      changes[`${statusField}_id`] = firstStageId || '';
      setCurrentStageId(firstStageId);
      if (firstStageId) {
        setStageMessage(`Moved to "${allowed[0].name}": the previous stage is not used by this sales team.`);
      }
    }
    updateFields(changes);
  };

  const handleChange = (field) => (e) => {
    const val = e.target.value;
    const newFormData = { ...formData, [field]: val };
    setFormData(newFormData);

    // Check if form is modified compared to initial values
    const dirty = Object.keys(newFormData).some((k) => {
      const initV = initialValuesRef.current[k] ?? '';
      const currV = newFormData[k] ?? '';
      return String(initV).trim() !== String(currV).trim();
    });
    setIsDirty(dirty);

    if (
      field === 'lead_status' ||
      field === 'lead_status_id' ||
      field === 'opportunity_status' ||
      field === 'opportunity_status_id'
    ) {
      const numVal = val ? Number(val) : null;
      handleStageChange(numVal);
    }
  };

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (onSave) {
      const isOpp = (formData.type || recordType) === 'opportunity';
      const chosenStatus = currentStageId || (isOpp ? (formData.opportunity_status || formData.opportunity_status_id) : (formData.lead_status || formData.lead_status_id)) || null;
      const statusNum = chosenStatus ? Number(chosenStatus) : null;

      const payload = {
        ...formData,
        type: formData.type || recordType || 'lead',
        lead_status: !isOpp ? statusNum : null,
        lead_status_id: !isOpp ? statusNum : null,
        opportunity_status: isOpp ? statusNum : null,
        opportunity_status_id: isOpp ? statusNum : null,
      };
      onSave(payload);
      initialValuesRef.current = { ...payload };
      setIsDirty(false);
    }
  };

  const handleDiscard = () => {
    setFormData({ ...initialValuesRef.current });
    const isOpp = (initialValuesRef.current.type || recordType) === 'opportunity';
    const revertStatus = isOpp
      ? (initialValuesRef.current.opportunity_status || initialValuesRef.current.opportunity_status_id || null)
      : (initialValuesRef.current.lead_status || initialValuesRef.current.lead_status_id || null);
    setCurrentStageId(revertStatus ? Number(revertStatus) : null);
    setIsDirty(false);
  };

  const handleNew = () => {
    if (onNew) {
      onNew();
    }
  };

  // Won / Lost (CRM_ROADMAP.md point 2): Won moves to the team's won stage, Lost archives with a reason.
  const wonStatus = initialData?.won_status || 'pending';
  const isLost = wonStatus === 'lost';
  const [lostOpen, setLostOpen] = useState(false);
  const requireSaved = (what) => {
    if (!isEditMode) { setStageMessage(`Save the record before ${what}.`); return false; }
    if (isDirty) { setStageMessage(`Save your changes before ${what}.`); return false; }
    return true;
  };
  const handleWon = async () => {
    if (!requireSaved('marking it won')) return;
    if ((formData.type || recordType) !== 'opportunity') {
      setStageMessage('Convert the lead to an opportunity before marking it won.');
      return;
    }
    try {
      await crmService.markWon(initialData.id);
      setStageMessage('Marked as won.');
      onRecordChanged?.();
    } catch (err) {
      setStageMessage(err.message || 'Could not mark it won.');
    }
  };
  const handleLost = () => {
    if (requireSaved('marking it lost')) setLostOpen(true);
  };
  const handleLostDone = () => {
    setLostOpen(false);
    setStageMessage('Marked as lost: it no longer shows in the lists (filter "Lost" finds it).');
    onRecordChanged?.();
  };
  const handleRestore = async () => {
    try {
      await crmService.restore(initialData.id);
      setStageMessage('Restored.');
      onRecordChanged?.();
    } catch (err) {
      setStageMessage(err.message || 'Could not restore it.');
    }
  };

  // Similar leads (point 4): same email, phone, customer or company name.
  const [similar, setSimilar] = useState([]);
  const [similarOpen, setSimilarOpen] = useState(false);
  useEffect(() => {
    if (!initialData?.id) { setSimilar([]); return undefined; }
    let cancelled = false;
    crmService.similar(initialData.id).then((rows) => { if (!cancelled) setSimilar(rows || []); }).catch(() => {});
    return () => { cancelled = true; };
  }, [initialData]);

  // Quotations (point 6), Customer 360 (point 17), sequences (point 18), quick customer (point 12)
  const [quotationsOpen, setQuotationsOpen] = useState(false);
  const isOpportunityForm = (formData.type || recordType) === 'opportunity';
  const [c360Open, setC360Open] = useState(false);
  const [sequenceOpen, setSequenceOpen] = useState(false);
  const [quickPartner, setQuickPartner] = useState(null); // typed name while the dialog is open
  const quickCreatePartner = async (name) => {
    const created = await apiClient.post('/partner/create', { name, is_customer: true });
    return { value: created.id, label: created.name };
  };
  const pickPartner = (option) => {
    setPartnerName(option?.label ?? null);
    updateFields({ partner_id: option?.value ?? '' });
  };

  // "Convert to Opportunity" opens the wizard: a new opportunity, or merge into an existing one.
  const [convertOpen, setConvertOpen] = useState(false);
  const handleConvertToOpportunity = () => {
    if (!isEditMode) return;
    if (isDirty) {
      setStageMessage('Save the lead before converting it.');
      return;
    }
    setConvertOpen(true);
  };
  const handleConverted = (opportunity, action) => {
    setConvertOpen(false);
    setStageMessage(action === 'merge'
      ? `Merged into "${opportunity.name}".`
      : 'Converted to an opportunity.');
    onTypeConverted?.(opportunity);
  };

  // Activities: the chatter's panel reports the planned ones; the Meeting button shows the next meeting
  // and schedules one (the panel's dialog, Meeting preselected).
  const [plannedActivities, setPlannedActivities] = useState([]);
  const [scheduleRequest, setScheduleRequest] = useState(null);
  useEffect(() => { setPlannedActivities([]); }, [initialData?.id]);
  const meetings = plannedActivities.filter((a) => a.category === 'meeting');
  const nextMeeting = meetings[0] || null;
  const meetingColor = nextMeeting ? STATE_COLORS[deadlineState(nextMeeting.date_deadline)]?.color : '#475569';
  const handleMeeting = () => {
    if (!isEditMode) {
      setStageMessage('Save the record before scheduling a meeting.');
      return;
    }
    setScheduleRequest({ category: 'meeting', at: Date.now() });
  };

  const handleNewQuotation = async () => {
    if (!requireSaved('making a quotation')) return;
    if (!formData.partner_id) {
      setStageMessage('Set the Customer first: the quotation is made for this customer.');
      return;
    }
    try {
      const order = await apiClient.post(`/crm/new_quotation/${initialData.id}`, {});
      navigate([...SALE_ORDERS_PATH, String(order.id)]);
    } catch (err) {
      setStageMessage(err.message || 'Could not create the quotation.');
    }
  };

  const statButtonSx = {
    height: 28, px: 1, py: 0, fontSize: '0.6875rem', fontWeight: 600, color: '#475569', borderColor: '#CBD5E1',
    bgcolor: '#FFFFFF', textTransform: 'none', borderRadius: '4px', '&:hover': { bgcolor: '#F8FAFC', borderColor: '#94A3B8' },
  };
  // Odoo-style smart stat buttons in the toolbar
  const statSlot = (
    <Box sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center', gap: 0.75, mr: 1 }}>
      <Button
        variant="outlined"
        size="small"
        startIcon={<CalendarTodayIcon sx={{ fontSize: '0.8125rem !important', color: '#714B67' }} />}
        onClick={handleMeeting}
        title={nextMeeting ? `${nextMeeting.label} · ${nextMeeting.user_name}` : 'Schedule a meeting'}
        sx={{
          height: 28,
          px: 1,
          py: 0,
          fontSize: '0.6875rem',
          fontWeight: 600,
          color: '#475569',
          borderColor: '#CBD5E1',
          bgcolor: '#FFFFFF',
          textTransform: 'none',
          borderRadius: '4px',
          boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
          '&:hover': { bgcolor: '#F8FAFC', borderColor: '#94A3B8' },
        }}
      >
        {nextMeeting ? (
          <>
            Meeting
            <Box component="span" sx={{ ml: 0.5, color: meetingColor, fontWeight: 700 }}>{deadlineText(nextMeeting.date_deadline)}</Box>
            {meetings.length > 1 && <Box component="span" sx={{ ml: 0.5, color: '#94A3B8' }}>+{meetings.length - 1}</Box>}
          </>
        ) : 'No Meeting'}
      </Button>

      <Button
        variant="outlined"
        size="small"
        onClick={() => (isEditMode ? setQuotationsOpen(true) : setStageMessage('Save the record first.'))}
        startIcon={<DescriptionOutlinedIcon sx={{ fontSize: '0.875rem !important', color: '#714B67' }} />}
        sx={{
          height: 28,
          px: 1,
          py: 0,
          fontSize: '0.6875rem',
          fontWeight: 600,
          color: '#475569',
          borderColor: '#CBD5E1',
          bgcolor: '#FFFFFF',
          textTransform: 'none',
          borderRadius: '4px',
          boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
          '&:hover': { bgcolor: '#F8FAFC', borderColor: '#94A3B8' },
        }}
      >
        Quotations <Box component="span" sx={{ ml: 0.5, color: '#714B67', fontWeight: 700 }}>{initialData?.quotation_count ?? 0}</Box>
      </Button>

      <Button
        variant="outlined"
        size="small"
        onClick={() => setSimilarOpen(true)}
        disabled={!isEditMode}
        startIcon={<StarBorderIcon sx={{ fontSize: '0.875rem !important', color: '#D97706' }} />}
        sx={{
          height: 28,
          px: 1,
          py: 0,
          fontSize: '0.6875rem',
          fontWeight: 600,
          color: '#475569',
          borderColor: '#CBD5E1',
          bgcolor: '#FFFFFF',
          textTransform: 'none',
          borderRadius: '4px',
          boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
          '&:hover': { bgcolor: '#F8FAFC', borderColor: '#94A3B8' },
        }}
      >
        Similar Leads <Box component="span" sx={{ ml: 0.5, color: similar.length ? '#D97706' : '#475569', fontWeight: 700 }}>{similar.length}</Box>
      </Button>
      {isEditMode && (
        <Button variant="outlined" size="small" onClick={() => setSequenceOpen(true)} sx={statButtonSx}>Sequences</Button>
      )}
      {formData.partner_id && (
        <Button variant="outlined" size="small" onClick={() => setC360Open(true)} sx={statButtonSx}
          title="Everything about this customer">Customer 360</Button>
      )}
    </Box>
  );

  return (
    <>
      <FormView
        parentLabel={recordType === 'opportunity' ? 'Opportunities' : 'Leads'}
        onBack={onBack}
        recordName={formData.name || (initialData?.id ? `${recordType === 'opportunity' ? 'Opportunity' : 'Lead'} #${initialData.id}` : `New ${recordType === 'opportunity' ? 'Opportunity' : 'Lead'}`)}
        onNew={handleNew}
        records={records}
        currentIndex={currentIndex}
        onNavigateRecord={onNavigateRecord}
        isDirty={isDirty}
        saving={loading}
        disabled={stageUpdating}
        onSave={handleSubmit}
        onDiscard={handleDiscard}
        error={error}
        bodyPadding={0}
        statSlot={statSlot}
        record={isEditMode ? initialData : null}
        model="crm_lead"
        chatter={{
          model: 'crm_lead', recordId: isEditMode ? initialData.id : null, refreshKey: initialData,
          activities: true, scheduleRequest, onActivitiesChange: setPlannedActivities,
        }}
      >
        {/* Odoo Form Statusbar: Action buttons on left, Status Progression on right */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1.5,
            px: 2,
            py: 1,
            borderBottom: '1px solid #E2E8F0',
            bgcolor: '#FFFFFF',
          }}
        >
          {/* Action buttons on left: New Quotation, Won (opportunities only, as in Odoo: a lead is converted first), Lost */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {isOpportunityForm && (
            <Button
              variant="contained"
              size="small"
              onClick={handleNewQuotation}
              disabled={loading || stageUpdating}
              sx={{
                bgcolor: '#714B67',
                color: '#FFFFFF',
                fontSize: '0.75rem',
                fontWeight: 600,
                textTransform: 'none',
                px: 1.5,
                py: 0.4,
                boxShadow: 'none',
                borderRadius: '4px',
                '&:hover': {
                  bgcolor: '#5B3953',
                  boxShadow: 'none',
                },
              }}
            >
              New Quotation
            </Button>
            )}

            {isLost ? (
              <Button variant="contained" size="small" color="warning" onClick={handleRestore} disabled={loading}
                sx={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'none', px: 1.5, py: 0.4, boxShadow: 'none' }}>
                Restore
              </Button>
            ) : (<>
            {isOpportunityForm && (
            <Button
              variant="outlined"
              size="small"
              onClick={handleWon}
              disabled={loading || stageUpdating || wonStatus === 'won'}
              sx={{
                bgcolor: '#FFFFFF',
                color: '#1E293B',
                borderColor: '#CBD5E1',
                fontSize: '0.75rem',
                fontWeight: 600,
                textTransform: 'none',
                px: 1.5,
                py: 0.4,
                borderRadius: '4px',
                '&:hover': {
                  bgcolor: '#F1F5F9',
                  borderColor: '#94A3B8',
                },
              }}
            >
              Won
            </Button>
            )}

            <Button
              variant="outlined"
              size="small"
              onClick={handleLost}
              disabled={loading || stageUpdating}
              sx={{
                bgcolor: '#FFFFFF',
                color: '#1E293B',
                borderColor: '#CBD5E1',
                fontSize: '0.75rem',
                fontWeight: 600,
                textTransform: 'none',
                px: 1.5,
                py: 0.4,
                borderRadius: '4px',
                '&:hover': {
                  bgcolor: '#F1F5F9',
                  borderColor: '#94A3B8',
                },
              }}
            >
              Lost
            </Button>
            </>)}

            {/* Convert to Opportunity Button: Visible ONLY for Leads */}
            {(formData.type || recordType) === 'lead' && isEditMode && (
              <Button
                variant="outlined"
                size="small"
                onClick={handleConvertToOpportunity}
                disabled={loading || stageUpdating || convertOpen}
                sx={{
                  bgcolor: '#F8FAFC',
                  color: '#2563EB',
                  borderColor: '#93C5FD',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  textTransform: 'none',
                  px: 1.5,
                  py: 0.4,
                  borderRadius: '4px',
                  '&:hover': {
                    bgcolor: '#EFF6FF',
                    borderColor: '#60A5FA',
                  },
                }}
              >
                Convert to Opportunity
              </Button>
            )}
          </Box>

          {/* Status Progression Chevrons on right */}
          <Box sx={{ display: 'flex', alignItems: 'center', ml: 'auto' }}>
            <StatusProgression
              stages={visibleStages}
              currentStageId={currentStageId}
              onStageChange={handleStageChange}
              loading={stageUpdating}
              disabled={loading}
            />
          </Box>
        </Box>

        {/* Form Body */}
        <Box sx={{ p: 2.5, position: 'relative' }}>
          <WonLostRibbon status={wonStatus} reason={initialData?.lost_reason_name} />
          <Grid container spacing={2}>
          {/* Name and expected revenue: what the deal is and what it is worth */}
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              size="small"
              required
              label={(formData.type || recordType) === 'lead' ? 'Lead Name' : 'Opportunity Name'}
              placeholder="e.g. Enterprise Cloud ERP Implementation"
              value={formData.name}
              onChange={handleChange('name')}
              error={Boolean(fieldErrors.name)}
              helperText={fieldErrors.name}
              disabled={loading}
              inputProps={{ style: { fontSize: '0.8125rem', fontWeight: 600 } }}
              InputLabelProps={{ style: { fontSize: '0.75rem' } }}
            />
          </Grid>
          <Grid item xs={12} md={3}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Expected Revenue"
              placeholder="0.00"
              value={formData.expected_revenue}
              onChange={handleChange('expected_revenue')}
              error={Boolean(fieldErrors.expected_revenue)}
              helperText={fieldErrors.expected_revenue}
              disabled={loading}
              InputProps={{
                startAdornment: activeCurrencySymbol ? (
                  <InputAdornment position="start" sx={{ '& p': { fontSize: '0.75rem', fontWeight: 600, color: '#475569' } }}>
                    {activeCurrencySymbol}
                  </InputAdornment>
                ) : null,
              }}
              inputProps={{ min: 0, step: 'any', style: { fontSize: '0.75rem' } }}
              InputLabelProps={{ style: { fontSize: '0.75rem' } }}
            />
          </Grid>
          {/* Probability: the stage's until typed over (point 3); weighted revenue = revenue x probability */}
          <Grid item xs={8} md={2}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Probability"
              value={formData.probability}
              onChange={(e) => updateFields({ probability: e.target.value, probability_manual: true })}
              error={Boolean(fieldErrors.probability)}
              helperText={fieldErrors.probability || (formData.probability_manual
                ? <Box component="span" sx={{ cursor: 'pointer', color: '#2563EB' }} onClick={() => updateFields({ probability_manual: false, probability: '' })}>Use the stage's</Box>
                : `Weighted: ${activeCurrencySymbol}${Math.round((Number(formData.expected_revenue) || 0) * (Number(formData.probability) || 0) / 100).toLocaleString()}`)}
              disabled={loading || wonStatus !== 'pending'}
              InputProps={{ endAdornment: <InputAdornment position="end" sx={{ '& p': { fontSize: '0.75rem' } }}>%</InputAdornment> }}
              inputProps={{ min: 0, max: 100, step: 'any', style: { fontSize: '0.75rem' } }}
              InputLabelProps={{ shrink: true, style: { fontSize: '0.75rem' } }}
              FormHelperTextProps={{ sx: { fontSize: '0.65rem', mx: 0.5 } }}
            />
          </Grid>
          <Grid item xs={4} md={1} sx={{ display: 'flex', alignItems: 'flex-start', pt: '20px !important' }}>
            <PriorityStars value={formData.priority} onChange={(value) => updateFields({ priority: value })} disabled={loading} />
          </Grid>

          <Grid item xs={12}>
            <Divider sx={{ my: 0.5 }} />
          </Grid>

          {/* Left: who the deal is with */}
          <Grid item xs={12} md={6}>
            <Box sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 1.25 }}>
              Customer
            </Box>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <Many2oneField
                  label="Customer / Partner"
                  value={formData.partner_id}
                  model="partner"
                  selectedLabel={partnerName}
                  onChange={(id, option) => { setPartnerName(option?.label ?? null); updateFields({ partner_id: id }); }}
                  onQuickCreate={quickCreatePartner}
                  onCreateEdit={(name) => setQuickPartner(name || formData.partner_name || formData.contact_name || '')}
                  error={Boolean(fieldErrors.partner_id)}
                  helperText={fieldErrors.partner_id}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  size="small"
                  label="Company Name"
                  placeholder="When the customer is not a contact yet"
                  value={formData.partner_name}
                  onChange={handleChange('partner_name')}
                  error={Boolean(fieldErrors.partner_name)}
                  helperText={fieldErrors.partner_name}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Contact Person"
                  placeholder="Name of the person"
                  value={formData.contact_name}
                  onChange={handleChange('contact_name')}
                  error={Boolean(fieldErrors.contact_name)}
                  helperText={fieldErrors.contact_name}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Job Position"
                  placeholder="e.g. Purchase Manager"
                  value={formData.function}
                  onChange={handleChange('function')}
                  error={Boolean(fieldErrors.function)}
                  helperText={fieldErrors.function}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  size="small"
                  type="email"
                  label="Email"
                  placeholder="client@example.com"
                  value={formData.email}
                  onChange={handleChange('email')}
                  error={Boolean(fieldErrors.email)}
                  helperText={fieldErrors.email}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  size="small"
                  label="Phone"
                  placeholder="+1234567890"
                  value={formData.phone}
                  onChange={handleChange('phone')}
                  error={Boolean(fieldErrors.phone)}
                  helperText={fieldErrors.phone}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
            </Grid>
          </Grid>

          {/* Right: deal details. The status is set with the status steps at the top of the form. */}
          <Grid item xs={12} md={6}>
            <Box sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 1.25 }}>
              Deal details
            </Box>
            <Grid container spacing={2}>
              {initialData?.date_conversion && (
                <Grid item xs={12}>
                  <Typography sx={{ fontSize: '0.72rem', color: '#475569' }}>
                    Converted from a lead on <b>{formatDateTime(initialData.date_conversion)}</b>
                  </Typography>
                </Grid>
              )}
              <Grid item xs={12} sm={6}>
                <Many2oneField
                  label="Salesperson"
                  value={formData.user_id}
                  model="users"
                  onChange={(id) => updateFields({ user_id: id })}
                  error={Boolean(fieldErrors.user_id)}
                  helperText={fieldErrors.user_id}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Many2oneField
                  label="Sales Team"
                  value={formData.sales_team}
                  model="sales_team"
                  onChange={handleTeamChange}
                  error={Boolean(fieldErrors.sales_team)}
                  helperText={fieldErrors.sales_team}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12}>
                <Many2manyField
                  label="Tags"
                  value={formData.tag_ids}
                  model="crm_tag"
                  onChange={(ids) => updateFields({ tag_ids: ids })}
                  error={Boolean(fieldErrors.tag_ids)}
                  helperText={fieldErrors.tag_ids}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  size="small"
                  type="date"
                  label="Expected Closing Date"
                  value={formData.expected_closing_date || ''}
                  onChange={handleChange('expected_closing_date')}
                  error={Boolean(fieldErrors.expected_closing_date)}
                  helperText={fieldErrors.expected_closing_date}
                  disabled={loading}
                  InputLabelProps={{ shrink: true, style: { fontSize: '0.75rem' } }}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  size="small"
                  label="Reference"
                  placeholder="e.g. their enquiry number"
                  value={formData.reference}
                  onChange={handleChange('reference')}
                  error={Boolean(fieldErrors.reference)}
                  helperText={fieldErrors.reference}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <Many2oneField label="Source" value={formData.source_id} model="utm_source"
                  onChange={(id) => updateFields({ source_id: id })} disabled={loading}
                  onQuickCreate={quickCreate('utm_source')} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <Many2oneField label="Medium" value={formData.medium_id} model="utm_medium"
                  onChange={(id) => updateFields({ medium_id: id })} disabled={loading}
                  onQuickCreate={quickCreate('utm_medium')} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <Many2oneField label="Campaign" value={formData.campaign_id} model="utm_campaign"
                  onChange={(id) => updateFields({ campaign_id: id })} disabled={loading}
                  onQuickCreate={quickCreate('utm_campaign')} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Many2oneField
                  label="Company"
                  value={formData.company_id}
                  options={companyOptions}
                  onChange={(id) => handleCompanyChange({ target: { value: id } })}
                  error={Boolean(fieldErrors.company_id)}
                  helperText={fieldErrors.company_id}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Many2oneField
                  label="Currency"
                  value={formData.currency_id}
                  model="currency"
                  onChange={(id) => updateFields({ currency_id: id })}
                  error={Boolean(fieldErrors.currency_id)}
                  helperText={fieldErrors.currency_id}
                  disabled={loading}
                />
              </Grid>
            </Grid>
          </Grid>

          {/* Customer address (all optional). Choosing a state fills in its country. */}
          <Grid item xs={12}>
            <Box sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 1.25 }}>
              Address
            </Box>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Street"
                  placeholder="Building, street"
                  value={formData.street}
                  onChange={handleChange('street')}
                  error={Boolean(fieldErrors.street)}
                  helperText={fieldErrors.street}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Street 2"
                  placeholder="Area, landmark"
                  value={formData.street2}
                  onChange={handleChange('street2')}
                  error={Boolean(fieldErrors.street2)}
                  helperText={fieldErrors.street2}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  size="small"
                  label="City"
                  placeholder="City"
                  value={formData.city}
                  onChange={handleChange('city')}
                  error={Boolean(fieldErrors.city)}
                  helperText={fieldErrors.city}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <Many2oneField
                  label="State"
                  value={formData.state_id}
                  model="state"
                  domain={stateDomain}
                  onChange={handleStateSelect}
                  error={Boolean(fieldErrors.state_id)}
                  helperText={fieldErrors.state_id}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  size="small"
                  label="Zip Code"
                  placeholder="Zip / PIN code"
                  value={formData.zip}
                  onChange={handleChange('zip')}
                  error={Boolean(fieldErrors.zip)}
                  helperText={fieldErrors.zip}
                  disabled={loading}
                  inputProps={{ style: { fontSize: '0.75rem' } }}
                  InputLabelProps={{ style: { fontSize: '0.75rem' } }}
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <Many2oneField
                  label="Country"
                  value={formData.country_id}
                  model="country"
                  onChange={handleCountrySelect}
                  error={Boolean(fieldErrors.country_id)}
                  helperText={fieldErrors.country_id}
                  disabled={loading}
                />
              </Grid>
            </Grid>
          </Grid>

          {/* Internal Notes */}
          <Grid item xs={12}>
            <TextField
              fullWidth
              size="small"
              multiline
              rows={3}
              label="Internal Notes"
              placeholder="Add key deal details, client requirements, or follow-up notes..."
              value={formData.notes}
              onChange={handleChange('notes')}
              error={Boolean(fieldErrors.notes)}
              helperText={fieldErrors.notes}
              disabled={loading}
              inputProps={{ style: { fontSize: '0.75rem' } }}
              InputLabelProps={{ style: { fontSize: '0.75rem' } }}
            />
          </Grid>
        </Grid>
        </Box>
      </FormView>

      <LostDialog open={lostOpen} lead={initialData} onClose={() => setLostOpen(false)} onDone={handleLostDone} />
      <SimilarLeadsDialog open={similarOpen} rows={similar} onClose={() => setSimilarOpen(false)} />
      <QuotationsDialog open={quotationsOpen} leadId={initialData?.id} onClose={() => setQuotationsOpen(false)}
        onNew={() => { setQuotationsOpen(false); handleNewQuotation(); }} />
      <Customer360Dialog open={c360Open} partnerId={formData.partner_id} onClose={() => setC360Open(false)} />
      <SequenceDialog open={sequenceOpen} leadId={initialData?.id} onClose={() => setSequenceOpen(false)} />
      <QuickPartnerDialog open={quickPartner !== null} initialName={quickPartner || ''}
        defaults={{ email: formData.email, mobile: formData.phone, city: formData.city }}
        onClose={() => setQuickPartner(null)}
        onCreated={(option) => { setQuickPartner(null); pickPartner(option); }} />

      <ConvertLeadDialog
        open={convertOpen}
        lead={initialData}
        customerName={partnerName || undefined}
        onClose={() => setConvertOpen(false)}
        onDone={handleConverted}
      />

      {/* Snackbar feedback for stage change */}
      <Snackbar
        open={Boolean(stageMessage)}
        autoHideDuration={3000}
        onClose={() => setStageMessage(null)}
        message={stageMessage}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </>
  );
}

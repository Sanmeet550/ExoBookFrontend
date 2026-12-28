import { useState } from 'react';
import { Button, Snackbar } from '@mui/material';
import SimpleMaster from '../master/SimpleMaster';
import { MODEL_METADATA } from '../../config/modelMetadata';
import { lostReasonService } from '../../services/resources/crmService';
import { createResourceService } from '../../services/apiService';
import apiClient from '../../services/apiClient';
import { formatDateTime } from '../../utils/dateTime';
import { useCompany } from '../../context/CompanyContext';

/**
 * CRM > Settings screens built on SimpleMaster (CRM_ROADMAP.md): Lost Reasons, Sources, Mediums, Campaigns,
 * Assignment Rules, Web Forms, Targets, Email Templates. Sequences have their own screen (CrmSequences.jsx).
 */
const resource = (path) => createResourceService({
  list: `/${path}/view/all?include_archived=true`,
  detail: (id) => `/${path}/view/${id}`,
  create: `/${path}/create`,
  update: (id) => `/${path}/update/${id}`,
  delete: (id) => `/${path}/delete/${id}`,
  updateMethod: 'PATCH',
});
const services = {
  source: resource('utm_source'), medium: resource('utm_medium'), campaign: resource('utm_campaign'),
  rule: resource('crm_assignment_rule'), form: resource('crm_lead_form'), target: resource('crm_target'),
  template: resource('mail_template'),
};

const yesNo = (row) => ({ ...row, active_label: row.active === false ? 'No' : 'Yes' });
const activeColumn = { field: 'active_label', headerName: 'Active', width: 90, sortable: false };
const activeField = { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 2 };
const crumbs = ['CRM', 'Settings'];
const id = (value) => (value ? Number(value) : null);
const num = (value) => (value === '' || value === null || value === undefined ? null : Number(value));
const text = (value) => (value && String(value).trim() ? String(value).trim() : null);
const m2o = (model) => ({ type: 'many2one', relation: { model } });

// ------------------------------------------------------------------ lost reasons
export function LostReasons() {
  return (
    <SimpleMaster
      config={{ title: 'Lost Reasons', model: 'lostReason', chatterModel: 'crm_lost_reason',
        columns: [{ field: 'name', headerName: 'Reason', flex: 1, sortable: true }, activeColumn],
        formFields: MODEL_METADATA.lostReason.fields }}
      table="crm_lost_reason" service={lostReasonService} breadcrumbs={crumbs} mapRecord={yesNo}
      deleteMessage="Delete this lost reason? If records use it, untick Active instead."
      toPayload={(f) => ({ name: f.name?.trim(), active: f.active !== false })} />
  );
}

// ------------------------------------------------------------------ sources / mediums / campaigns
function NamedMaster({ title, table, service, label }) {
  return (
    <SimpleMaster
      config={{ title, model: table, chatterModel: table,
        columns: [{ field: 'name', headerName: label, flex: 1, sortable: true }, activeColumn],
        formFields: [{ name: 'name', label, type: 'text', required: true, cols: 2 }, activeField] }}
      table={table} service={service} breadcrumbs={crumbs} mapRecord={yesNo}
      toPayload={(f) => ({ name: f.name?.trim(), active: f.active !== false })} />
  );
}
export const UtmSources = () => <NamedMaster title="Sources" table="utm_source" service={services.source} label="Source" />;
export const UtmMediums = () => <NamedMaster title="Mediums" table="utm_medium" service={services.medium} label="Medium" />;

export function UtmCampaigns() {
  return (
    <SimpleMaster
      config={{ title: 'Campaigns', model: 'utm_campaign', chatterModel: 'utm_campaign',
        columns: [
          { field: 'name', headerName: 'Campaign', flex: 1, sortable: true },
          { field: 'date_start', headerName: 'Start', width: 110, sortable: true },
          { field: 'date_end', headerName: 'End', width: 110, sortable: true },
          { field: 'budget', headerName: 'Budget', width: 120, sortable: true, type: 'currency' },
          activeColumn,
        ],
        formFields: [
          { name: 'name', label: 'Campaign', type: 'text', required: true, cols: 2 },
          { name: 'budget', label: 'Budget', type: 'number', cols: 2 },
          { name: 'date_start', label: 'Start Date', type: 'date', cols: 2 },
          { name: 'date_end', label: 'End Date', type: 'date', cols: 2 },
          activeField,
        ] }}
      table="utm_campaign" service={services.campaign} breadcrumbs={crumbs} mapRecord={yesNo}
      toPayload={(f) => ({ name: f.name?.trim(), budget: num(f.budget), date_start: f.date_start || null,
        date_end: f.date_end || null, active: f.active !== false })} />
  );
}

// ------------------------------------------------------------------ assignment rules
const METHODS = [{ value: 'round_robin', label: 'Round robin' }, { value: 'balanced', label: 'Least open leads' }];
const LEAD_TYPES = [{ value: 'any', label: 'Leads and opportunities' }, { value: 'lead', label: 'Leads' }, { value: 'opportunity', label: 'Opportunities' }];

export function AssignmentRules() {
  return (
    <SimpleMaster
      config={{ title: 'Assignment Rules', model: 'crm_assignment_rule', chatterModel: 'crm_assignment_rule',
        columns: [
          { field: 'sequence', headerName: 'Seq.', width: 70, sortable: true },
          { field: 'name', headerName: 'Rule', flex: 1, sortable: true },
          { field: 'method_label', headerName: 'Method', width: 150, sortable: false },
          { field: 'max_open', headerName: 'Capacity / person', width: 140, sortable: true },
          activeColumn,
        ],
        formFields: [
          { name: 'name', label: 'Rule Name', type: 'text', required: true, cols: 2 },
          { name: 'sequence', label: 'Sequence (lower runs first)', type: 'number', default: 10, cols: 2 },
          { name: 'method', label: 'Method', type: 'selection', options: METHODS, default: 'round_robin', cols: 2 },
          { name: 'max_open', label: 'Max open leads per salesperson (0 = no limit)', type: 'number', default: 0, cols: 2 },
          { name: 'user_ids', label: 'Salespeople', type: 'many2many', relation: { model: 'users' }, cols: 1 },
          { name: 'section_conditions', label: 'Applies to (empty = any)', type: 'section', cols: 1 },
          { name: 'lead_type', label: 'Type', type: 'selection', options: LEAD_TYPES, default: 'any', cols: 2 },
          { name: 'sales_team_id', label: 'Sales Team of the lead', ...m2o('sales_team'), cols: 2 },
          { name: 'country_id', label: 'Country', ...m2o('country'), cols: 2 },
          { name: 'state_id', label: 'State', ...m2o('state'), cols: 2, depends_on: { field: 'country_id', filter_field: 'country_id' } },
          { name: 'source_id', label: 'Source', ...m2o('utm_source'), cols: 2 },
          { name: 'min_revenue', label: 'Minimum expected revenue', type: 'number', cols: 2 },
          { name: 'section_result', label: 'Result', type: 'section', cols: 1 },
          { name: 'set_team_id', label: 'Set Sales Team (when the lead has none)', ...m2o('sales_team'), cols: 2 },
          activeField,
        ] }}
      table="crm_assignment_rule" service={services.rule} breadcrumbs={crumbs}
      mapRecord={(row) => ({ ...yesNo(row), method_label: METHODS.find((m) => m.value === row.method)?.label || row.method })}
      toPayload={(f) => ({
        name: f.name?.trim(), sequence: num(f.sequence) ?? 10, method: f.method || 'round_robin',
        max_open: num(f.max_open) ?? 0, user_ids: (f.user_ids || []).map(Number), lead_type: f.lead_type || 'any',
        sales_team_id: id(f.sales_team_id), country_id: id(f.country_id), state_id: id(f.state_id),
        source_id: id(f.source_id), min_revenue: num(f.min_revenue), set_team_id: id(f.set_team_id),
        active: f.active !== false,
      })} />
  );
}

// ------------------------------------------------------------------ web forms / API keys
const formUrl = (token) => `${apiClient.getBaseUrl()}/public/lead_form/${token}`;
const htmlSnippet = (token) => `<form method="post" action="${formUrl(token)}">
  <input name="contact_name" placeholder="Your name" required>
  <input name="partner_name" placeholder="Company">
  <input name="email" type="email" placeholder="Email" required>
  <input name="phone" placeholder="Phone">
  <textarea name="notes" placeholder="How can we help?"></textarea>
  <input name="website" style="display:none" tabindex="-1" autocomplete="off">
  <button type="submit">Send</button>
</form>`;

// The list search never returns secret-looking columns (the token): it is read from the form's own record.
function CopyButtons({ row, onCopied }) {
  const copy = (what) => async (e) => {
    e.stopPropagation();
    try {
      const { token } = await services.form.getById(row.id);
      await navigator.clipboard.writeText(what === 'URL' ? formUrl(token) : htmlSnippet(token));
      onCopied(`${what} copied.`);
    } catch {
      onCopied('Copy failed: open the form and try again.');
    }
  };
  return (
    <>
      <Button size="small" onClick={copy('URL')} sx={{ textTransform: 'none', fontSize: 'var(--font-sm)' }}>Copy URL</Button>
      <Button size="small" onClick={copy('HTML form')} sx={{ textTransform: 'none', fontSize: 'var(--font-sm)' }}>Copy HTML</Button>
    </>
  );
}

export function WebForms() {
  const [message, setMessage] = useState(null);
  const { activeCompanyId } = useCompany() || {};  // a form's leads belong to a company: the current one by default
  return (
    <>
      <SimpleMaster
        config={{ title: 'Web Forms & API', model: 'crm_lead_form', chatterModel: 'crm_lead_form',
          columns: [
            { field: 'name', headerName: 'Form', flex: 1, sortable: true },
            { field: 'lead_count', headerName: 'Leads received', width: 130, sortable: true },
            { field: 'last_used_at', headerName: 'Last lead', width: 160, sortable: true,
              render: (row) => (row.last_used_at ? formatDateTime(row.last_used_at) : '—') },
            { field: 'token', headerName: 'Website / API', width: 190, sortable: false,
              render: (row) => <CopyButtons row={row} onCopied={setMessage} /> },
            activeColumn,
          ],
          formFields: [
            { name: 'name', label: 'Form Name', type: 'text', required: true, cols: 2 },
            { name: 'lead_type', label: 'Creates', type: 'selection', default: 'lead', cols: 2,
              options: [{ value: 'lead', label: 'Leads' }, { value: 'opportunity', label: 'Opportunities' }] },
            { name: 'company_id', label: 'Company (empty: the current one)', ...m2o('company'), cols: 2 },
            { name: 'sales_team_id', label: 'Sales Team', ...m2o('sales_team'), cols: 2 },
            { name: 'user_id', label: 'Salesperson (empty: assignment rules)', ...m2o('users'), cols: 2 },
            { name: 'source_id', label: 'Source', ...m2o('utm_source'), cols: 2 },
            { name: 'medium_id', label: 'Medium', ...m2o('utm_medium'), cols: 2 },
            { name: 'campaign_id', label: 'Campaign', ...m2o('utm_campaign'), cols: 2 },
            { name: 'tag_ids', label: 'Tags', type: 'many2many', relation: { model: 'crm_tag' }, cols: 2 },
            { name: 'redirect_url', label: 'Thank-you page (https://…, for HTML forms)', type: 'text', cols: 1 },
            activeField,
          ] }}
        table="crm_lead_form" service={services.form} breadcrumbs={crumbs} mapRecord={yesNo}
        toPayload={(f) => ({
          name: f.name?.trim(), lead_type: f.lead_type || 'lead', company_id: id(f.company_id) || id(activeCompanyId), sales_team_id: id(f.sales_team_id), user_id: id(f.user_id),
          source_id: id(f.source_id), medium_id: id(f.medium_id), campaign_id: id(f.campaign_id),
          tag_ids: (f.tag_ids || []).map(Number), redirect_url: text(f.redirect_url), active: f.active !== false,
        })} />
      <Snackbar open={Boolean(message)} autoHideDuration={2500} onClose={() => setMessage(null)} message={message} />
    </>
  );
}

// ------------------------------------------------------------------ targets
export function Targets() {
  return (
    <SimpleMaster
      config={{ title: 'Targets', model: 'crm_target', chatterModel: 'crm_target',
        columns: [
          { field: 'month_label', headerName: 'Month', width: 120, sortable: false },
          { field: 'who', headerName: 'Salesperson / Team', flex: 1, sortable: false },
          { field: 'amount', headerName: 'Target (won revenue)', width: 170, sortable: true, type: 'currency' },
          activeColumn,
        ],
        formFields: [
          { name: 'month', label: 'Month (any day of it)', type: 'date', required: true, cols: 2 },
          { name: 'amount', label: 'Target (won revenue)', type: 'number', required: true, cols: 2 },
          { name: 'user_id', label: 'Salesperson', ...m2o('users'), cols: 2 },
          { name: 'sales_team_id', label: 'or Sales Team', ...m2o('sales_team'), cols: 2 },
          activeField,
        ] }}
      table="crm_target" service={services.target} breadcrumbs={crumbs}
      mapRecord={(row) => ({ ...yesNo(row), month_label: String(row.month || '').slice(0, 7),
        who: row.user_id__display || row.sales_team_id__display || '—' })}
      toPayload={(f) => ({ month: f.month, amount: num(f.amount) ?? 0, user_id: id(f.user_id),
        sales_team_id: f.user_id ? null : id(f.sales_team_id), active: f.active !== false })} />
  );
}

// ------------------------------------------------------------------ email templates
export function EmailTemplates() {
  return (
    <SimpleMaster
      config={{ title: 'Email Templates', model: 'mail_template', chatterModel: 'mail_template',
        columns: [
          { field: 'name', headerName: 'Template', flex: 1, sortable: true },
          { field: 'subject', headerName: 'Subject', flex: 1.5, sortable: true },
          activeColumn,
        ],
        formFields: [
          { name: 'name', label: 'Template Name', type: 'text', required: true, cols: 2 },
          { name: 'subject', label: 'Subject', type: 'text', required: true, cols: 2 },
          { name: 'body_html', label: 'Body (HTML). Placeholders: {{name}} {{contact_name}} {{partner_name}} {{customer}} {{email}} {{phone}} {{expected_revenue}} {{salesperson}} {{company}} {{stage}}',
            type: 'textarea', rows: 12, cols: 1 },
          activeField,
        ] }}
      table="mail_template" service={services.template} breadcrumbs={crumbs} mapRecord={yesNo}
      toPayload={(f) => ({ name: f.name?.trim(), subject: f.subject?.trim(), body_html: f.body_html || '',
        active: f.active !== false })} />
  );
}

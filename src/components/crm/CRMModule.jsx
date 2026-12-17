import CRM from './CRM';
import LeadStatus from '../master/LeadStatus/LeadStatus';
import SalesTeam from '../master/SalesTeam/SalesTeam';
import CrmTag from '../master/CrmTag/CrmTag';
import ActivityType from '../master/ActivityType/ActivityType';
import MyActivities from './MyActivities';
import CrmReports from './CrmReports';
import CrmSequences from './CrmSequences';
import {
  AssignmentRules, EmailTemplates, LostReasons, Targets, UtmCampaigns, UtmMediums, UtmSources, WebForms,
} from './CrmSettings';

/**
 * CRMModule
 *
 * Top-level CRM wrapper. The active tab (lead / opportunity / settings sub-items)
 * is managed by MainLayout and passed down as crmActiveTab.
 */
export default function CRMModule({ crmActiveTab = 'lead' }) {
  switch (crmActiveTab) {
    case 'opportunity':
      return <CRM key="crm-opportunity" recordType="opportunity" />;
    case 'leadStatus':
      return <LeadStatus key="crm-lead-status" statusType="lead" parentBreadcrumb="CRM" />;
    case 'opportunityStatus':
      return <LeadStatus key="crm-opportunity-status" statusType="opportunity" parentBreadcrumb="CRM" />;
    case 'salesTeam':
      return <SalesTeam key="crm-sales-team" parentBreadcrumb="CRM" />;
    case 'crmTag':
      return <CrmTag key="crm-tag" />;
    case 'activityType':
      return <ActivityType key="crm-activity-type" />;
    case 'myActivities':
      return <MyActivities key="crm-my-activities" />;
    case 'crmPipelineReport':
      return <CrmReports key="crm-report-pipeline" view="pipeline" />;
    case 'crmForecast':
      return <CrmReports key="crm-report-forecast" view="forecast" />;
    case 'crmTargetsReport':
      return <CrmReports key="crm-report-targets" view="targets" />;
    case 'lostReason':
      return <LostReasons key="crm-lost-reason" />;
    case 'utmSource':
      return <UtmSources key="crm-utm-source" />;
    case 'utmMedium':
      return <UtmMediums key="crm-utm-medium" />;
    case 'utmCampaign':
      return <UtmCampaigns key="crm-utm-campaign" />;
    case 'assignmentRule':
      return <AssignmentRules key="crm-assignment-rule" />;
    case 'leadForm':
      return <WebForms key="crm-lead-form" />;
    case 'crmTarget':
      return <Targets key="crm-target" />;
    case 'mailTemplate':
      return <EmailTemplates key="crm-mail-template" />;
    case 'crmSequence':
      return <CrmSequences key="crm-sequence" />;
    case 'lead':
    default:
      return <CRM key="crm-lead" recordType="lead" />;
  }
}

import {
  MonetizationOnOutlined,
  FolderSpecialOutlined,
  TrendingUpOutlined,
} from '@mui/icons-material';

/**
 * Global navigation menu configuration.
 *
 * URLs (see navigation/appRoutes.js):
 * - path:      URL segments of a menu entry or submenu, e.g. ['contacts'] -> /contacts
 * - tabPaths:  for modules with top-nav tabs, the URL segment of each tab id, after `path`
 *              (e.g. CRM tab "lead" -> /crm/leads); defaultTab opens when the URL names none.
 * A record id follows the screen's URL: /crm/leads/28, /contacts/12, /helpdesk/tickets/42.
 *
 * Access rights (MainLayout hides what the user may not open):
 * - accessModel: backend model whose right shows the entry (accessOp, default 'read'; 'write' for
 *                screens meant for the people who manage that data, like Odoo's settings menus)
 * - adminOnly:   only for Administration / Settings users (and superusers)
 *
 * Which entries are shown, their order and names come from the backend menu registry (GET /auth/menus:
 * installed applications the user's roles may use, see APPLICATIONS.md). An `id` here is the registry's
 * menu key; this file only maps keys to screens. A new screen needs both: its entry here and its Menu in
 * the application's manifest (backend services/applications/manifests.py).
 */
export const menuConfig = [
  {
    id: 'sale-order',
    label: 'Sale Order',
    icon: 'MonetizationOnOutlined',
    hasSubmenu: false,
    viewKey: 'salesOrders',
    accessModel: 'sales_order',
    path: ['sales', 'orders'],
  },
  {
    // Requests for quotation and purchase orders to vendors (components/purchase)
    id: 'purchase',
    label: 'Purchase',
    icon: 'ShoppingCartOutlined',
    hasSubmenu: false,
    viewKey: 'purchaseOrders',
    accessModel: 'purchase_order',
    path: ['purchase', 'orders'],
  },
  {
    id: 'crm',
    label: 'CRM',
    icon: 'TrendingUpOutlined',
    hasSubmenu: false,
    viewKey: 'crm',
    accessModel: 'crm_lead',
    path: ['crm'],
    defaultTab: 'lead',
    tabPaths: {
      lead: 'leads',
      opportunity: 'opportunities',
      leadStatus: 'lead-statuses',
      opportunityStatus: 'opportunity-statuses',
      salesTeam: 'sales-teams',
      crmTag: 'tags',
    },
  },
  {
    id: 'helpdesk',
    label: 'Helpdesk',
    icon: 'SupportAgentOutlined',
    hasSubmenu: false,
    viewKey: 'helpdesk',
    path: ['helpdesk'],
    defaultTab: 'dashboard',
    tabPaths: {
      dashboard: 'dashboard',
      myTickets: 'my-tickets',
      allTickets: 'tickets',
      ratings: 'ratings',
      reporting: 'reporting',
      teams: 'teams',
      ticketTypes: 'ticket-types',
      stages: 'stages',
      tags: 'tags',
      priorities: 'priorities',
      slaPolicies: 'sla-policies',
      slaStatus: 'sla-status',
      assignmentRules: 'assignment-rules',
      accessRights: 'access-rights',
    },
  },
  {
    id: 'master',
    label: 'Master',
    icon: 'FolderSpecialOutlined',
    hasSubmenu: true,
    submenus: [
      { id: 'company', label: 'Company', moduleKey: 'company', path: ['companies'], accessModel: 'company' },
      { id: 'contacts', label: 'Contacts', moduleKey: 'contacts', path: ['contacts'], accessModel: 'partner' },
      { id: 'currencies', label: 'Currencies', moduleKey: 'currencies', path: ['currencies'], accessModel: 'currency' },
      { id: 'product', label: 'Product', moduleKey: 'product', path: ['products'], accessModel: 'product' },
      { id: 'country', label: 'Country', moduleKey: 'country', path: ['countries'], accessModel: 'country' },
      { id: 'state', label: 'State', moduleKey: 'state', path: ['states'], accessModel: 'state' },
      { id: 'warehouse', label: 'Warehouse', moduleKey: 'warehouse', path: ['warehouses'], accessModel: 'warehouse' },
      { id: 'productCategory', label: 'Product Category', moduleKey: 'productCategory', path: ['product-categories'], accessModel: 'product_category' },
      { id: 'uom', label: 'UOM', moduleKey: 'uom', path: ['uoms'], accessModel: 'uom' },
      { id: 'department', label: 'Department', moduleKey: 'department', path: ['departments'], accessModel: 'department' },
      { id: 'jobPosition', label: 'Job Position', moduleKey: 'jobPosition', path: ['job-positions'], accessModel: 'job_position' },
      { id: 'employee', label: 'Employee', moduleKey: 'employee', path: ['employees'], accessModel: 'employee' },
      { id: 'users', label: 'Users', moduleKey: 'users', path: ['users'], accessModel: 'users', accessOp: 'write' },
      { id: 'fieldTracking', label: 'Field Tracking', moduleKey: 'fieldTracking', path: ['field-tracking'], adminOnly: true },
      { id: 'models', label: 'Models', moduleKey: 'modelRegistry', path: ['models'], adminOnly: true },
    ],
  },
  {
    // Access rights, as in Odoo: groups (by privilege) and access rules (permissions and restrictions)
    id: 'settings',
    label: 'Settings',
    icon: 'AdminPanelSettingsOutlined',
    hasSubmenu: true,
    submenus: [
      // The application store (APPLICATIONS.md): install / uninstall / upgrade, role access, activity.
      { id: 'applications', label: 'Applications', moduleKey: 'applications', path: ['settings', 'applications'], adminOnly: true },
      { id: 'groups', label: 'Groups', moduleKey: 'groups', path: ['settings', 'groups'], accessModel: 'res_groups', accessOp: 'write' },
      { id: 'privileges', label: 'Privileges', moduleKey: 'privileges', path: ['settings', 'privileges'], accessModel: 'res_groups_privilege', accessOp: 'write' },
      { id: 'accessRules', label: 'Access Rules', moduleKey: 'accessRules', path: ['settings', 'access-rules'], accessModel: 'ir_access', accessOp: 'write' },
      // Settings > Technical > Email (EMAIL.md). `group` shows the "Technical · Email" heading in the sidebar.
      { id: 'incomingMailServers', label: 'Incoming Mail Servers', moduleKey: 'incomingMailServers', group: 'Technical · Email',
        path: ['settings', 'email', 'incoming-servers'], accessModel: 'incoming_mail_server', accessOp: 'write' },
      { id: 'outgoingMailServers', label: 'Outgoing Mail Servers', moduleKey: 'outgoingMailServers', group: 'Technical · Email',
        path: ['settings', 'email', 'outgoing-servers'], accessModel: 'outgoing_mail_server', accessOp: 'write' },
      // Administrators only (the backend checks Administration / Settings).
      { id: 'emailLogs', label: 'Email Logs', moduleKey: 'emailLogs', group: 'Technical · Email',
        path: ['settings', 'email', 'logs'], adminOnly: true },
      { id: 'emailAliases', label: 'Email Aliases', moduleKey: 'emailAliases', group: 'Technical · Email',
        path: ['settings', 'email', 'aliases'], accessModel: 'mail_alias', accessOp: 'write' },
      { id: 'emailProcessingLogs', label: 'Email Processing Logs', moduleKey: 'emailProcessingLogs', group: 'Technical · Email',
        path: ['settings', 'email', 'processing-logs'], adminOnly: true },
      // Settings > Technical > Automation (SCHEDULER.md): administrators only.
      { id: 'scheduledActions', label: 'Scheduled Actions', moduleKey: 'scheduledActions', group: 'Technical · Automation',
        path: ['settings', 'automation', 'scheduled-actions'], adminOnly: true },
      { id: 'scheduledActionLogs', label: 'Execution Logs', moduleKey: 'scheduledActionLogs', group: 'Technical · Automation',
        path: ['settings', 'automation', 'execution-logs'], adminOnly: true },
    ],
  },
];

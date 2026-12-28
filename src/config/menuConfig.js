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
 * - topNav:    the submenus show in the top bar instead of the sidebar: ungrouped ones as tabs, each `group`
 *              as a dropdown (`topNavGroup` groups a screen in the top bar only). Clicking the sidebar entry opens
 *              the first one.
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
    // Stock operations (components/inventory, INVENTORY_WORKFLOW.md). `group` shows the "Configuration" heading.
    id: 'inventory',
    label: 'Inventory',
    icon: 'WarehouseOutlined',
    hasSubmenu: true,
    topNav: true,
    submenus: [
      // Transfers by Operation Type (receipts / deliveries / internal), then all of them (components/inventory/Transfers).
      { id: 'stockReceipts', label: 'Receipts', moduleKey: 'stockReceipts', topNavGroup: 'Transfers', path: ['inventory', 'receipts'], accessModel: 'stock_picking' },
      { id: 'stockDeliveries', label: 'Deliveries', moduleKey: 'stockDeliveries', topNavGroup: 'Transfers', path: ['inventory', 'deliveries'], accessModel: 'stock_picking' },
      { id: 'stockInternal', label: 'Internal Transfers', moduleKey: 'stockInternal', topNavGroup: 'Transfers', path: ['inventory', 'internal'], accessModel: 'stock_picking' },
      { id: 'stockTransfers', label: 'All Transfers', moduleKey: 'stockTransfers', topNavGroup: 'Transfers', path: ['inventory', 'transfers'], accessModel: 'stock_picking' },
      { id: 'stockOnHand', label: 'Stock on Hand', moduleKey: 'stockOnHand', topNavGroup: 'Stock', path: ['inventory', 'stock'], accessModel: 'stock_quant' },
      { id: 'stockMoves', label: 'Moves History', moduleKey: 'stockMoves', topNavGroup: 'Stock', path: ['inventory', 'moves'], accessModel: 'stock_move' },
      { id: 'stockAdjustments', label: 'Inventory Adjustments', moduleKey: 'stockAdjustments', topNavGroup: 'Stock', path: ['inventory', 'adjustments'], accessModel: 'stock_inventory_adjustment' },
      { id: 'stockScrap', label: 'Scrap', moduleKey: 'stockScrap', topNavGroup: 'Stock', path: ['inventory', 'scrap'], accessModel: 'stock_scrap' },
      { id: 'stockLandedCosts', label: 'Landed Costs', moduleKey: 'stockLandedCosts', topNavGroup: 'Stock', path: ['inventory', 'landed-costs'],
        accessModel: 'stock_landed_cost' },
      { id: 'stockValuation', label: 'Stock Valuation', moduleKey: 'stockValuation', group: 'Valuation',
        path: ['inventory', 'valuation'], accessModel: 'stock_valuation_layer' },
      { id: 'stockValuationLayers', label: 'Valuation Layers', moduleKey: 'stockValuationLayers', group: 'Valuation',
        path: ['inventory', 'valuation-layers'], accessModel: 'stock_valuation_layer' },
      { id: 'stockPeriods', label: 'Inventory Periods', moduleKey: 'stockPeriods', group: 'Valuation',
        path: ['inventory', 'periods'], accessModel: 'inventory_period' },
      { id: 'stockLandedCostAnalysis', label: 'Landed Cost Analysis', moduleKey: 'stockLandedCostAnalysis', group: 'Valuation',
        path: ['inventory', 'landed-cost-analysis'], accessModel: 'stock_landed_cost' },
      { id: 'stockLots', label: 'Lots / Serial Numbers', moduleKey: 'stockLots', group: 'Configuration',
        path: ['inventory', 'lots'], accessModel: 'stock_lot' },
      { id: 'stockOrderpoints', label: 'Reordering Rules', moduleKey: 'stockOrderpoints', group: 'Configuration',
        path: ['inventory', 'reordering-rules'], accessModel: 'stock_warehouse_orderpoint' },
      { id: 'stockOperationTypes', label: 'Operation Types', moduleKey: 'stockOperationTypes', group: 'Configuration',
        path: ['inventory', 'operation-types'], accessModel: 'stock_picking_type', accessOp: 'write' },
      { id: 'stockReasons', label: 'Adjustment / Scrap Reasons', moduleKey: 'stockReasons', group: 'Configuration',
        path: ['inventory', 'reasons'], accessModel: 'stock_adjustment_reason', accessOp: 'write' },
      { id: 'stockSettings', label: 'Settings', moduleKey: 'stockSettings', group: 'Configuration',
        path: ['inventory', 'settings'], accessModel: 'config_value', accessOp: 'write' },
    ],
  },
  {
    // Manufacturing (components/manufacturing, MANUFACTURING.md): orders, work orders, shop floor, masters.
    id: 'mrp',
    label: 'Manufacturing',
    icon: 'PrecisionManufacturingOutlined',
    hasSubmenu: true,
    topNav: true,
    submenus: [
      { id: 'mrpProduction', label: 'Manufacturing Orders', moduleKey: 'mrpProduction', group: 'Operations',
        path: ['manufacturing', 'orders'], accessModel: 'mrp_production' },
      { id: 'mrpWorkorder', label: 'Work Orders', moduleKey: 'mrpWorkorder', group: 'Operations', path: ['manufacturing', 'work-orders'], accessModel: 'mrp_workorder' },
      { id: 'mrpShopFloor', label: 'Shop Floor', moduleKey: 'mrpShopFloor', group: 'Operations', path: ['manufacturing', 'shop-floor'], accessModel: 'mrp_workorder' },
      { id: 'mrpSubcontracting', label: 'Subcontracting', moduleKey: 'mrpSubcontracting', group: 'Operations',
        path: ['manufacturing', 'subcontracting'], accessModel: 'mrp_production' },
      { id: 'mrpUnbuild', label: 'Unbuild Orders', moduleKey: 'mrpUnbuild', group: 'Operations',
        path: ['manufacturing', 'unbuild'], accessModel: 'mrp_unbuild' },
      { id: 'mrpPlanning', label: 'Replenishment Planning', moduleKey: 'mrpPlanning', group: 'Planning',
        path: ['manufacturing', 'planning'], accessModel: 'mrp_production' },
      { id: 'mrpMps', label: 'Master Production Schedule', moduleKey: 'mrpMps', group: 'Planning',
        path: ['manufacturing', 'mps'], accessModel: 'mrp_production_schedule' },
      { id: 'mrpCapacity', label: 'Capacity Planning', moduleKey: 'mrpCapacity', group: 'Planning',
        path: ['manufacturing', 'capacity'], accessModel: 'mrp_workorder' },
      { id: 'mrpCostReport', label: 'Production Costs', moduleKey: 'mrpCostReport', group: 'Reporting',
        path: ['manufacturing', 'production-costs'], accessModel: 'mrp_production_cost_line' },
      { id: 'mrpReports', label: 'Manufacturing Reports', moduleKey: 'mrpReports', group: 'Reporting',
        path: ['manufacturing', 'reports'], accessModel: 'mrp_production' },
      { id: 'mrpBom', label: 'Bills of Materials', moduleKey: 'mrpBom', group: 'Products', path: ['manufacturing', 'boms'], accessModel: 'mrp_bom' },
      { id: 'mrpRouting', label: 'Routings', moduleKey: 'mrpRouting', group: 'Products', path: ['manufacturing', 'routings'], accessModel: 'mrp_routing' },
      { id: 'mrpWorkcenter', label: 'Work Centers', moduleKey: 'mrpWorkcenter', group: 'Products', path: ['manufacturing', 'work-centers'], accessModel: 'mrp_workcenter' },
      { id: 'mrpOperation', label: 'Operations', moduleKey: 'mrpOperation', group: 'Products', path: ['manufacturing', 'operations'], accessModel: 'mrp_operation' },
      { id: 'mrpCalendar', label: 'Working Calendars', moduleKey: 'mrpCalendar', group: 'Configuration',
        path: ['manufacturing', 'calendars'], accessModel: 'resource_calendar', accessOp: 'write' },
      { id: 'mrpLoss', label: 'Downtime Reasons', moduleKey: 'mrpLoss', group: 'Configuration',
        path: ['manufacturing', 'downtime-reasons'], accessModel: 'mrp_workcenter_productivity_loss', accessOp: 'write' },
      { id: 'mrpSettings', label: 'Settings', moduleKey: 'mrpSettings', group: 'Configuration',
        path: ['manufacturing', 'settings'], accessModel: 'config_value', accessOp: 'write' },
    ],
  },
  {
    // Quality (components/quality, QUALITY.md): checks on receipts, work orders and manufacturing orders.
    id: 'quality',
    label: 'Quality',
    icon: 'FactCheckOutlined',
    hasSubmenu: true,
    topNav: true,
    submenus: [
      { id: 'qualityCheck', label: 'Quality Checks', moduleKey: 'qualityCheck', group: 'Operations',
        path: ['quality', 'checks'], accessModel: 'quality_check' },
      { id: 'qualityPoint', label: 'Control Points', moduleKey: 'qualityPoint', group: 'Configuration',
        path: ['quality', 'control-points'], accessModel: 'quality_point' },
    ],
  },
  {
    // Accounting core (components/accounting, ACCOUNTING.md): invoices, bills, entries, reports, chart, journals, stock accounts.
    id: 'accounting',
    label: 'Accounting',
    icon: 'AccountBalanceOutlined',
    hasSubmenu: true,
    topNav: true,
    submenus: [
      // The same table (account_move) by type: customer invoices, vendor bills (each with its credit notes), entries.
      { id: 'accountInvoices', label: 'Invoices', moduleKey: 'accountInvoices', path: ['accounting', 'invoices'], accessModel: 'account_move' },
      { id: 'accountBills', label: 'Bills', moduleKey: 'accountBills', path: ['accounting', 'bills'], accessModel: 'account_move' },
      { id: 'accountEntries', label: 'Journal Entries', moduleKey: 'accountEntries', path: ['accounting', 'entries'], accessModel: 'account_move' },
      { id: 'accountItems', label: 'Journal Items', moduleKey: 'accountItems', path: ['accounting', 'items'], accessModel: 'account_move' },
      { id: 'accountTrialBalance', label: 'Trial Balance', moduleKey: 'accountTrialBalance', group: 'Reports',
        path: ['accounting', 'trial-balance'], accessModel: 'account_move' },
      { id: 'accountTaxes', label: 'Taxes', moduleKey: 'accountTaxes', group: 'Configuration',
        path: ['accounting', 'taxes'], accessModel: 'account_tax' },
      { id: 'accountTaxGroups', label: 'Tax Groups', moduleKey: 'accountTaxGroups', group: 'Configuration',
        path: ['accounting', 'tax-groups'], accessModel: 'account_tax_group' },
      { id: 'accountFiscalPositions', label: 'Fiscal Positions', moduleKey: 'accountFiscalPositions', group: 'Configuration',
        path: ['accounting', 'fiscal-positions'], accessModel: 'account_fiscal_position' },
      { id: 'accountPaymentTerms', label: 'Payment Terms', moduleKey: 'accountPaymentTerms', group: 'Configuration',
        path: ['accounting', 'payment-terms'], accessModel: 'account_payment_term' },
      { id: 'accountChart', label: 'Chart of Accounts', moduleKey: 'accountChart', group: 'Configuration',
        path: ['accounting', 'accounts'], accessModel: 'account_account' },
      { id: 'accountJournals', label: 'Journals', moduleKey: 'accountJournals', group: 'Configuration',
        path: ['accounting', 'journals'], accessModel: 'account_journal' },
      { id: 'accountStockMapping', label: 'Stock Accounts', moduleKey: 'accountStockMapping', group: 'Configuration',
        path: ['accounting', 'stock-accounts'], accessModel: 'stock_account_mapping' },
      { id: 'accountSettings', label: 'Settings', moduleKey: 'accountSettings', group: 'Configuration',
        path: ['accounting', 'settings'], accessModel: 'account_tax', accessOp: 'write' },
    ],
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
      activityType: 'activity-types',
      myActivities: 'my-activities',
      crmPipelineReport: 'pipeline-analysis',
      crmForecast: 'forecast',
      crmTargetsReport: 'targets-dashboard',
      lostReason: 'lost-reasons',
      utmSource: 'sources',
      utmMedium: 'mediums',
      utmCampaign: 'campaigns',
      assignmentRule: 'assignment-rules',
      leadForm: 'web-forms',
      crmTarget: 'targets',
      mailTemplate: 'email-templates',
      crmSequence: 'sequences',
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

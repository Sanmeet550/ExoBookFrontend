import { useEffect, useMemo, useState } from 'react';
import { Box } from '@mui/material';
import Header from './Header';
import Sidebar, { SIDEBAR_EXPANDED_WIDTH, SIDEBAR_COLLAPSED_WIDTH } from './Sidebar';
import { menuConfig } from '../config/menuConfig';
import { CompanyProvider } from '../context/CompanyContext';
import { navigate } from '../navigation/router';
import { menuPath } from '../navigation/appRoutes';
import { useAuth } from '../context/AuthContext';

/**
 * CRM top-nav configuration
 * Tabs: Lead, Opportunity, My Activities
 * Dropdowns: Reporting → Pipeline, Forecast, Targets
 *            Settings → stages, teams, tags, activity types, lost reasons, sources / mediums / campaigns,
 *                       assignment rules, web forms, targets, email templates, sequences
 */
const CRM_TOP_NAV_TABS = [
  { id: 'lead', label: 'Lead', accessModel: 'crm_lead' },
  { id: 'opportunity', label: 'Opportunity', accessModel: 'crm_lead' },
  { id: 'myActivities', label: 'My Activities', accessModel: 'crm_lead' },
];

const CRM_TOP_NAV_DROPDOWNS = [
  {
    id: 'reporting',
    label: 'Reporting',
    children: [
      { id: 'crmPipelineReport', label: 'Pipeline Analysis', accessModel: 'crm_lead' },
      { id: 'crmForecast', label: 'Forecast', accessModel: 'crm_lead' },
      { id: 'crmTargetsReport', label: 'Targets Dashboard', accessModel: 'crm_target' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    children: [
      { id: 'leadStatus', label: 'Lead Status', accessModel: 'lead_status' },
      { id: 'opportunityStatus', label: 'Opportunity Status', accessModel: 'opportunity_status' },
      { id: 'salesTeam', label: 'Sales Team', accessModel: 'sales_team' },
      { id: 'crmTag', label: 'Tags', accessModel: 'crm_tag' },
      { id: 'activityType', label: 'Activity Types', accessModel: 'mail_activity_type' },
      { id: 'lostReason', label: 'Lost Reasons', accessModel: 'crm_lost_reason' },
      { id: 'utmSource', label: 'Sources', accessModel: 'utm_source' },
      { id: 'utmMedium', label: 'Mediums', accessModel: 'utm_medium' },
      { id: 'utmCampaign', label: 'Campaigns', accessModel: 'utm_campaign' },
      { id: 'assignmentRule', label: 'Assignment Rules', accessModel: 'crm_assignment_rule' },
      { id: 'leadForm', label: 'Web Forms & API', accessModel: 'crm_lead_form' },
      { id: 'crmTarget', label: 'Targets', accessModel: 'crm_target' },
      { id: 'mailTemplate', label: 'Email Templates', accessModel: 'mail_template' },
      { id: 'crmSequence', label: 'Sequences', accessModel: 'crm_sequence' },
    ],
  },
];

const SUBMENUS = new Map(menuConfig.flatMap((menu) => (menu.submenus || []).map((sub) => [sub.id, sub])));

/** Sidebar entries from the backend registry tree: keys without a screen in menuConfig are skipped. */
function menusFromRegistry(nodes, allowed) {
  return nodes
    .map((node) => {
      const screen = menuConfig.find((item) => item.id === node.key);
      if (!screen) return null;
      const entry = { ...screen, label: node.name || screen.label, icon: node.icon || screen.icon };
      if (!screen.hasSubmenu) return allowed(entry) ? entry : null;
      const submenus = node.children
        .map((child) => {
          const sub = SUBMENUS.get(child.key);
          return sub && { ...sub, label: child.name || sub.label, group: child.group ?? sub.group };
        })
        .filter((sub) => sub && allowed(sub));
      return submenus.length ? { ...entry, submenus } : null;
    })
    .filter(Boolean);
}

export default function MainLayout({ activeView, moduleTopNav = null, children }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [expandedMenus, setExpandedMenus] = useState({ master: true });

  // Menus the user may open (access rights): accessModel needs its accessOp right (default read), adminOnly an admin.
  const { can, isAdmin, access, navigation } = useAuth();
  const allowed = useMemo(
    () => (item) => (item.adminOnly ? isAdmin : !item.accessModel || can(item.accessModel, item.accessOp || 'read')),
    [can, isAdmin]
  );
  // The sidebar follows the backend menu registry (installed applications the user may use, in the
  // registry's order and names); menuConfig only says which screen each menu key opens.
  const visibleMenu = useMemo(() => {
    if (navigation?.menus) return menusFromRegistry(navigation.menus, allowed);
    if (!navigation) return []; // still loading
    return menuConfig // the registry could not be loaded: the static menu, filtered by rights
      .map((item) => (item.hasSubmenu ? { ...item, submenus: item.submenus.filter(allowed) } : item))
      .filter((item) => allowed(item) && (!item.hasSubmenu || item.submenus.length > 0));
  }, [navigation, allowed]);
  // A screen the user may not open (e.g. the start page, or one of an uninstalled application) leads to
  // the first one they may.
  useEffect(() => {
    if (!access || !navigation || visibleMenu.length === 0) return;
    const menu = visibleMenu.find((item) => item.id === activeView.menuId);
    if (menu && (!activeView.subId || menu.submenus?.some((sub) => sub.id === activeView.subId))) return;
    const first = visibleMenu[0];
    navigate(first.hasSubmenu ? menuPath(first, first.submenus[0].id) : menuPath(first), { replace: true });
  }, [access, navigation, visibleMenu, activeView.menuId, activeView.subId]);

  // The active menu, submenu and top-nav tab all come from the URL (see navigation/appRoutes.js).
  const activeMenu = menuConfig.find((item) => item.id === activeView.menuId);
  const activeMenuId = activeView.menuId;
  const activeSubmenuId = activeView.subId;
  const activeTab = activeView.tab;
  const changeTab = (tabId) => navigate(menuPath(activeMenu, tabId));

  // CRM's tabs are static; other modules (Helpdesk) hand in their own, e.g. role-dependent, tabs.
  const topNav = activeView.moduleKey === 'crm'
    ? {
      tabs: CRM_TOP_NAV_TABS.filter(allowed),
      dropdowns: CRM_TOP_NAV_DROPDOWNS
        .map((dropdown) => ({ ...dropdown, children: dropdown.children.filter(allowed) }))
        .filter((dropdown) => dropdown.children.length > 0),
    }
    : moduleTopNav;

  // `expanded`: the sidebar is already shown expanded (pinned, or hover-expanded over the page).
  const handleToggleMenu = (menuItem, { expanded = isSidebarOpen } = {}) => {
    if (!menuItem.hasSubmenu) {
      // Re-entering a module with tabs opens its default tab.
      navigate(menuPath(menuItem));
      return;
    }
    // A click on an icon of the collapsed sidebar (no hover, e.g. touch) pins it open; while hover-expanded
    // the submenu just opens and the sidebar collapses again when the pointer leaves.
    if (!expanded) {
      setIsSidebarOpen(true);
    }
    setExpandedMenus((prev) => ({ ...prev, [menuItem.id]: !prev[menuItem.id] }));
  };

  const handleSelectSubmenu = (parentMenu, submenuItem) => {
    navigate(menuPath(parentMenu, submenuItem.id));
  };

  const currentSidebarWidth = isSidebarOpen ? SIDEBAR_EXPANDED_WIDTH : SIDEBAR_COLLAPSED_WIDTH;

  return (
    <CompanyProvider>
        {/* overflowX 'clip', not 'hidden': hidden would make this box a scroll container, and the sticky top bar and
            form header inside it would then never stick to the window. */}
        <Box sx={{ display: 'flex', minHeight: '100vh', width: '100%', bgcolor: 'background.default', overflowX: 'clip' }}>

          <Sidebar
            menuConfig={visibleMenu}
            activeMenuId={activeMenuId}
            activeSubmenuId={activeSubmenuId}
            isSidebarOpen={isSidebarOpen}
            expandedMenus={expandedMenus}
            onToggleMenu={handleToggleMenu}
            onSelectSubmenu={handleSelectSubmenu}
          />

          <Box
            component="main"
            sx={{
              flexGrow: 1,
              display: 'flex',
              flexDirection: 'column',
              minHeight: '100vh',
              minWidth: 0,
              width: `calc(100% - ${currentSidebarWidth}px)`,
              transition: 'width 0.22s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
          >
            <Header
              pageTitle={activeView.title}
              isSidebarOpen={isSidebarOpen}
              onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
              // CRM top-nav: pass tabs and dropdowns when CRM is active
              topNavTabs={topNav ? topNav.tabs : null}
              activeTopNavTab={topNav ? activeTab : null}
              onTopNavTabChange={topNav ? changeTab : null}
              topNavDropdowns={topNav ? topNav.dropdowns : null}
            />

            <Box sx={{ p: 1.5, flexGrow: 1, minWidth: 0 }}>
              {children}
            </Box>
          </Box>
        </Box>
    </CompanyProvider>
  );
}

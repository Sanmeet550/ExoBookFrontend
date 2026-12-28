import { useEffect, useMemo, useState } from 'react';
import { Backdrop, Box, useMediaQuery } from '@mui/material';
import Header from './Header';
import Sidebar, { SIDEBAR_EXPANDED_WIDTH, SIDEBAR_COLLAPSED_WIDTH } from './Sidebar';
import { menuConfig } from '../config/menuConfig';
import { CompanyProvider } from '../context/CompanyContext';
import { navigate } from '../navigation/router';
import { menuPath } from '../navigation/appRoutes';
import { useAuth } from '../context/AuthContext';
import { HEADER_HEIGHT, NAV_ROW_HEIGHT } from '../theme/tokens';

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

/** Top bar of a `topNav` menu: its ungrouped submenus as tabs, each group as a dropdown. */
function submenuTopNav(menu) {
  // A few screens (Quality) need no dropdowns.
  if (menu.submenus.length <= 3) return { tabs: menu.submenus, dropdowns: [] };
  const groupOf = (sub) => sub.topNavGroup || sub.group;
  const groups = [...new Set(menu.submenus.map(groupOf).filter(Boolean))];
  return {
    tabs: menu.submenus.filter((sub) => !groupOf(sub)),
    dropdowns: groups.map((group) => ({
      id: group,
      label: group,
      icon: group === 'Configuration' ? undefined : null, // only Configuration keeps the gear
      children: menu.submenus.filter((sub) => groupOf(sub) === group),
    })),
  };
}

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
  // Small screens: the sidebar is closed at first and opens over the page. Desktop: pinned open at first.
  const isMobile = useMediaQuery((theme) => theme.breakpoints.down('md'));
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => window.innerWidth >= 1100);
  useEffect(() => {
    if (isMobile) setIsSidebarOpen(false);
  }, [isMobile]);
  const closeOnMobile = () => isMobile && setIsSidebarOpen(false);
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
  // A `topNav` menu (e.g. Accounting) shows its submenus in the top bar; the sidebar keeps a single entry for it.
  const topNavMenu = visibleMenu.find((item) => item.id === activeMenuId && item.topNav);
  const sidebarMenu = useMemo(
    () => visibleMenu.map((item) => (item.topNav ? { ...item, hasSubmenu: false, submenus: [] } : item)),
    [visibleMenu]
  );
  const activeTab = topNavMenu ? activeSubmenuId : activeView.tab;
  const changeTab = (tabId) => navigate(menuPath(activeMenu, tabId));

  // CRM's tabs are static; other modules (Helpdesk) hand in their own, e.g. role-dependent, tabs.
  const topNav = activeView.moduleKey === 'crm'
    ? {
      tabs: CRM_TOP_NAV_TABS.filter(allowed),
      dropdowns: CRM_TOP_NAV_DROPDOWNS
        .map((dropdown) => ({ ...dropdown, children: dropdown.children.filter(allowed) }))
        .filter((dropdown) => dropdown.children.length > 0),
    }
    : topNavMenu ? submenuTopNav(topNavMenu) : moduleTopNav;

  // `expanded`: the sidebar is already shown expanded (pinned, or hover-expanded over the page).
  const handleToggleMenu = (menuItem, { expanded = isSidebarOpen } = {}) => {
    if (!menuItem.hasSubmenu) {
      // Re-entering a module with tabs opens its default tab (a `topNav` menu: the first screen the user may open).
      const menu = visibleMenu.find((item) => item.id === menuItem.id) || menuItem;
      navigate(menuPath(menu, menu.topNav ? menu.submenus[0].id : null));
      closeOnMobile();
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
    closeOnMobile();
  };

  const currentSidebarWidth = isMobile ? 0 : isSidebarOpen ? SIDEBAR_EXPANDED_WIDTH : SIDEBAR_COLLAPSED_WIDTH;

  return (
    <CompanyProvider>
        {/* overflowX 'clip', not 'hidden': hidden would make this box a scroll container, and the sticky top bar and
            form header inside it would then never stick to the window. */}
        <Box sx={{ display: 'flex', minHeight: '100vh', width: '100%', bgcolor: 'background.default', overflowX: 'clip' }}>

          <Sidebar
            menuConfig={sidebarMenu}
            activeMenuId={activeMenuId}
            activeSubmenuId={activeSubmenuId}
            isSidebarOpen={isSidebarOpen}
            expandedMenus={expandedMenus}
            onToggleMenu={handleToggleMenu}
            onSelectSubmenu={handleSelectSubmenu}
            isMobile={isMobile}
          />
          <Backdrop
            open={isMobile && isSidebarOpen}
            onClick={() => setIsSidebarOpen(false)}
            sx={{ zIndex: (theme) => theme.zIndex.drawer + 1 }}
          />

          <Box
            component="main"
            sx={{
              flexGrow: 1,
              display: 'flex',
              flexDirection: 'column',
              minHeight: '100vh',
              minWidth: 0,
              // what sticks under the top bar (form headers) starts below its tabs row, when it has one
              '--header-height': { xs: `${HEADER_HEIGHT + (topNav ? NAV_ROW_HEIGHT + 1 : 0)}px`, lg: `${HEADER_HEIGHT}px` },
              width: `calc(100% - ${currentSidebarWidth}px)`,
              transition: 'width 0.22s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
          >
            <Header
              pageTitle={activeView.title}
              moduleTitle={activeMenu?.hasSubmenu ? visibleMenu.find((item) => item.id === activeMenuId)?.label || activeMenu.label : null}
              isSidebarOpen={isSidebarOpen}
              onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
              // CRM top-nav: pass tabs and dropdowns when CRM is active
              topNavTabs={topNav ? topNav.tabs : null}
              activeTopNavTab={topNav ? activeTab : null}
              onTopNavTabChange={topNav ? changeTab : null}
              topNavDropdowns={topNav ? topNav.dropdowns : null}
            />

            <Box sx={{ px: { xs: 2, md: 3 }, py: { xs: 2, md: 2.5 }, flexGrow: 1, minWidth: 0 }}>
              {children}
            </Box>
          </Box>
        </Box>
    </CompanyProvider>
  );
}

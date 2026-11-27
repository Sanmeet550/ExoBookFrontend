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
 * Tabs: Lead, Opportunity
 * Dropdowns: Settings → Lead Status, Opportunity Status, Sales Team, Tags
 */
const CRM_TOP_NAV_TABS = [
  { id: 'lead', label: 'Lead', accessModel: 'crm_lead' },
  { id: 'opportunity', label: 'Opportunity', accessModel: 'crm_lead' },
];

const CRM_TOP_NAV_DROPDOWNS = [
  {
    id: 'settings',
    label: 'Settings',
    children: [
      { id: 'leadStatus', label: 'Lead Status', accessModel: 'lead_status' },
      { id: 'opportunityStatus', label: 'Opportunity Status', accessModel: 'opportunity_status' },
      { id: 'salesTeam', label: 'Sales Team', accessModel: 'sales_team' },
      { id: 'crmTag', label: 'Tags', accessModel: 'crm_tag' },
    ],
  },
];

export default function MainLayout({ activeView, moduleTopNav = null, children }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [expandedMenus, setExpandedMenus] = useState({ master: true });

  // Menus the user may open (access rights): accessModel needs its accessOp right (default read), adminOnly an admin.
  const { can, isAdmin, access } = useAuth();
  const allowed = useMemo(
    () => (item) => (item.adminOnly ? isAdmin : !item.accessModel || can(item.accessModel, item.accessOp || 'read')),
    [can, isAdmin]
  );
  const visibleMenu = useMemo(
    () => menuConfig
      .map((item) => (item.hasSubmenu ? { ...item, submenus: item.submenus.filter(allowed) } : item))
      .filter((item) => allowed(item) && (!item.hasSubmenu || item.submenus.length > 0)),
    [allowed]
  );
  // A screen the user may not open (e.g. the start page) leads to the first one they may.
  useEffect(() => {
    if (!access || visibleMenu.length === 0) return;
    const menu = visibleMenu.find((item) => item.id === activeView.menuId);
    if (menu && (!activeView.subId || menu.submenus?.some((sub) => sub.id === activeView.subId))) return;
    const first = visibleMenu[0];
    navigate(first.hasSubmenu ? menuPath(first, first.submenus[0].id) : menuPath(first), { replace: true });
  }, [access, visibleMenu, activeView.menuId, activeView.subId]);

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

  const handleToggleMenu = (menuItem) => {
    if (!menuItem.hasSubmenu) {
      // Re-entering a module with tabs opens its default tab.
      navigate(menuPath(menuItem));
      return;
    }
    if (!isSidebarOpen) {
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

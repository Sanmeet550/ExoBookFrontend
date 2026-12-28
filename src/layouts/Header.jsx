import React from 'react';
import { useAuth } from '../context/AuthContext';
import {
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Box,
  Badge,
  Avatar,
  Tooltip,
  Tab,
  Tabs,
  Menu,
  MenuItem,
} from '@mui/material';
import {
  MenuOpen as MenuOpenIcon,
  Menu as MenuIcon,
  NotificationsNoneOutlined as NotificationsIcon,
  HelpOutline as HelpIcon,
  SettingsOutlined,
  ExpandMore as ExpandMoreIcon,
  Logout,
  NavigateNext as NavigateNextIcon,
} from '@mui/icons-material';
import CompanySwitcher from '../components/CompanySwitcher';
import { HEADER_HEIGHT, NAV_ROW_HEIGHT } from '../theme/tokens';

/**
 * Header
 * Top bar: sidebar toggle, where you are (module / screen, or the module's tabs), company, help, notifications, user.
 * When topNavTabs is provided, renders tabs in place of the page title (e.g. CRM: Lead | Opportunity | Settings)
 */
export default function Header({
  pageTitle,
  moduleTitle = null, // the sidebar menu the screen belongs to ("Inventory" of Receipts)
  onToggleSidebar,
  isSidebarOpen,
  // Top nav tabs support (Odoo-style module sub-navigation)
  topNavTabs = null,
  activeTopNavTab = null,
  onTopNavTabChange = null,
  topNavDropdowns = null,
}) {
  const [settingsAnchor, setSettingsAnchor] = React.useState(null);
  const [userMenuAnchor, setUserMenuAnchor] = React.useState(null);
  const { user, logout } = useAuth();
  const userInitials = (user?.name || '?').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  const [openDropdownId, setOpenDropdownId] = React.useState(null);

  const handleDropdownClick = (dropdownId, event) => {
    setOpenDropdownId(dropdownId);
    setSettingsAnchor(event.currentTarget);
  };

  const handleDropdownClose = () => {
    setOpenDropdownId(null);
    setSettingsAnchor(null);
  };

  const handleDropdownSelect = (tabId) => {
    if (onTopNavTabChange) onTopNavTabChange(tabId);
    handleDropdownClose();
  };

  const hasTopNav = topNavTabs?.length > 0 || topNavDropdowns?.length > 0;

  return (
    <AppBar
      position="sticky"
      color="inherit"
      elevation={0}
      sx={{
        backgroundColor: 'var(--bg-card)',
        borderBottom: '1px solid var(--border-color)',
        zIndex: (theme) => theme.zIndex.appBar,
      }}
    >
      <Toolbar
        variant="dense"
        disableGutters
        sx={{
          minHeight: HEADER_HEIGHT,
          // below lg: the module's tabs take a second row of their own
          height: hasTopNav ? { xs: 'auto', lg: HEADER_HEIGHT } : HEADER_HEIGHT,
          flexWrap: hasTopNav ? { xs: 'wrap', lg: 'nowrap' } : 'nowrap',
          px: { xs: 1.5, md: 3 },
          columnGap: { xs: 1, md: 2 },
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        {/* Left: Sidebar Toggle + Title or Tabs */}
        <Box sx={{ display: hasTopNav ? { xs: 'contents', lg: 'flex' } : 'flex', alignItems: 'center', gap: 1.5, minWidth: 0, flex: 1 }}>
          <Tooltip title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}>
            <IconButton
              size="small"
              onClick={onToggleSidebar}
              aria-label={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              sx={{ color: 'var(--color-primary)', width: 36, height: 36, flexShrink: 0 }}
            >
              {isSidebarOpen ? <MenuOpenIcon sx={{ fontSize: 22 }} /> : <MenuIcon sx={{ fontSize: 22 }} />}
            </IconButton>
          </Tooltip>

          {hasTopNav ? (
            /* Module sub-navigation tabs inline in the header */
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                minWidth: 0,
                order: { xs: 3, lg: 0 },
                width: { xs: 'calc(100% + 24px)', md: 'calc(100% + 48px)', lg: 'auto' },
                mx: { xs: -1.5, md: -3, lg: 0 },
                px: { md: 1, lg: 0 },
                borderTop: { xs: '1px solid var(--border-subtle)', lg: 0 },
                overflowX: 'auto',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
              }}
            >
              {topNavTabs?.length > 0 && (
                <Tabs
                  value={topNavTabs.some((t) => t.id === activeTopNavTab) ? activeTopNavTab : false}
                  onChange={(_e, val) => onTopNavTabChange && onTopNavTabChange(val)}
                  sx={{
                    minHeight: { xs: NAV_ROW_HEIGHT, lg: HEADER_HEIGHT },
                    minWidth: 0,
                    flexShrink: { xs: 0, lg: 1 },
                    '& .MuiTab-root': { minHeight: { xs: NAV_ROW_HEIGHT, lg: HEADER_HEIGHT } },
                  }}
                >
                  {topNavTabs.map((tab) => (
                    <Tab key={tab.id} value={tab.id} label={tab.label} />
                  ))}
                </Tabs>
              )}

              {/* Dropdown menus (e.g. Settings) */}
              {topNavDropdowns && topNavDropdowns.map((dropdown) => {
                const isActive = dropdown.children.some((c) => c.id === activeTopNavTab);
                return (
                  <React.Fragment key={dropdown.id}>
                    <Box
                      component="button"
                      type="button"
                      aria-haspopup="menu"
                      onClick={(e) => handleDropdownClick(dropdown.id, e)}
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.75,
                        cursor: 'pointer',
                        flexShrink: 0,
                        px: { xs: 2, lg: 1, xl: 2 },
                        height: { xs: NAV_ROW_HEIGHT, lg: HEADER_HEIGHT },
                        border: 0,
                        font: 'inherit',
                        bgcolor: 'transparent',
                        boxShadow: isActive ? 'inset 0 -3px 0 var(--color-secondary)' : 'none',
                        color: isActive ? 'var(--color-primary)' : 'var(--text-secondary)',
                        transition: 'color 0.15s ease',
                        '&:hover': { color: 'var(--color-primary)' },
                        '&:focus-visible': { outline: '2px solid var(--color-primary)', outlineOffset: -4 },
                      }}
                    >
                      {dropdown.icon === undefined ? <SettingsOutlined sx={{ fontSize: 18 }} /> : dropdown.icon}
                      <Typography component="span" sx={{ fontSize: 'var(--font-base)', fontWeight: isActive ? 600 : 500 }}>
                        {dropdown.label}
                      </Typography>
                      <ExpandMoreIcon sx={{ fontSize: 18 }} />
                    </Box>

                    <Menu
                      anchorEl={settingsAnchor}
                      open={openDropdownId === dropdown.id && Boolean(settingsAnchor)}
                      onClose={handleDropdownClose}
                      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
                      slotProps={{ paper: { sx: { minWidth: 200 } } }}
                    >
                      {dropdown.children.map((child) => (
                        <MenuItem
                          key={child.id}
                          onClick={() => handleDropdownSelect(child.id)}
                          selected={activeTopNavTab === child.id}
                        >
                          {child.label}
                        </MenuItem>
                      ))}
                    </Menu>
                  </React.Fragment>
                );
              })}
            </Box>
          ) : (
            /* Default: module / screen */
            <Box aria-label="Current page" sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center', gap: 1, minWidth: 0, fontSize: 'var(--font-base)' }}>
              {moduleTitle && moduleTitle !== pageTitle && (
                <>
                  <Typography noWrap sx={{ color: 'var(--text-secondary)', display: { xs: 'none', sm: 'block' } }}>{moduleTitle}</Typography>
                  <NavigateNextIcon sx={{ fontSize: 18, color: 'var(--text-muted)', display: { xs: 'none', sm: 'block' } }} />
                </>
              )}
              <Typography noWrap sx={{ fontWeight: 600, color: 'var(--text-primary)' }}>{pageTitle || 'ExoBook ERP'}</Typography>
            </Box>
          )}
        </Box>

        {/* Right: Company Switcher + Actions and User Profile */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.5, sm: 1 }, flexShrink: 0, ml: 'auto', minHeight: HEADER_HEIGHT }}>
          <CompanySwitcher />

          <Tooltip title="Documentation">
            <IconButton size="small" sx={{ color: 'var(--text-secondary)', width: 36, height: 36 }}>
              <HelpIcon sx={{ fontSize: 21 }} />
            </IconButton>
          </Tooltip>

          <Tooltip title="Notifications">
            <IconButton size="small" sx={{ color: 'var(--text-secondary)', width: 36, height: 36 }}>
              <Badge
                badgeContent={3}
                sx={{
                  '& .MuiBadge-badge': {
                    bgcolor: 'var(--color-secondary)',
                    color: 'var(--color-primary)',
                    fontSize: 'var(--font-2xs)',
                    height: 16,
                    minWidth: 16,
                    px: 0.5,
                    fontWeight: 700,
                  },
                }}
              >
                <NotificationsIcon sx={{ fontSize: 21 }} />
              </Badge>
            </IconButton>
          </Tooltip>

          <Box
            component="button"
            type="button"
            aria-label="Account menu"
            aria-haspopup="menu"
            onClick={(e) => setUserMenuAnchor(e.currentTarget)}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              ml: 0.5,
              px: 1,
              py: 0.5,
              border: 0,
              font: 'inherit',
              textAlign: 'left',
              bgcolor: 'transparent',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              transition: 'background-color 0.15s ease',
              '&:hover': { bgcolor: 'var(--bg-subtle)' },
              '&:focus-visible': { outline: '2px solid var(--color-primary)' },
            }}
          >
            <Avatar
              alt={user?.name || 'User'}
              sx={{ width: 34, height: 34, bgcolor: 'var(--color-primary)', color: 'var(--color-secondary)', fontSize: 'var(--font-sm)', fontWeight: 600 }}
            >
              {userInitials}
            </Avatar>
            <Box sx={{ display: 'none', '@media (min-width: 1400px)': { display: 'block' }, maxWidth: 180 }}>
              <Typography noWrap sx={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 'var(--font-sm)', lineHeight: 1.35 }}>
                {user?.name}
              </Typography>
              <Typography noWrap sx={{ color: 'var(--text-secondary)', fontSize: 'var(--font-xs)', lineHeight: 1.35 }}>
                {user?.login}
              </Typography>
            </Box>
          </Box>
          <Menu
            anchorEl={userMenuAnchor}
            open={Boolean(userMenuAnchor)}
            onClose={() => setUserMenuAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          >
            <MenuItem
              onClick={() => {
                setUserMenuAnchor(null);
                logout();
              }}
              sx={{ gap: 1.25, minWidth: 160 }}
            >
              <Logout sx={{ fontSize: 18 }} /> Sign out
            </MenuItem>
          </Menu>
        </Box>
      </Toolbar>
    </AppBar>
  );
}

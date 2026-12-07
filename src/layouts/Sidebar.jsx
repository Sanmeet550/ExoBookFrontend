import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
  Collapse,
  Tooltip,
} from '@mui/material';
import {
  MonetizationOnOutlined,
  FolderSpecialOutlined,
  TrendingUpOutlined,
  SupportAgentOutlined,
  AdminPanelSettingsOutlined,
  ShoppingCartOutlined,
  ExpandLess,
  ExpandMore,
  FiberManualRecord,
  CorporateFare,
  WarehouseOutlined,
  BadgeOutlined,
  ContactsOutlined,
  AccountBalanceOutlined,
  PrecisionManufacturingOutlined,
  AccountTreeOutlined,
  AppsOutlined,
} from '@mui/icons-material';

const iconMap = {
  MonetizationOnOutlined: <MonetizationOnOutlined sx={{ fontSize: 18 }} />,
  FolderSpecialOutlined: <FolderSpecialOutlined sx={{ fontSize: 18 }} />,
  TrendingUpOutlined: <TrendingUpOutlined sx={{ fontSize: 18 }} />,
  SupportAgentOutlined: <SupportAgentOutlined sx={{ fontSize: 18 }} />,
  AdminPanelSettingsOutlined: <AdminPanelSettingsOutlined sx={{ fontSize: 18 }} />,
  ShoppingCartOutlined: <ShoppingCartOutlined sx={{ fontSize: 18 }} />,
  // Icons the application registry may give to menus (backend manifests)
  WarehouseOutlined: <WarehouseOutlined sx={{ fontSize: 18 }} />,
  BadgeOutlined: <BadgeOutlined sx={{ fontSize: 18 }} />,
  ContactsOutlined: <ContactsOutlined sx={{ fontSize: 18 }} />,
  AccountBalanceOutlined: <AccountBalanceOutlined sx={{ fontSize: 18 }} />,
  PrecisionManufacturingOutlined: <PrecisionManufacturingOutlined sx={{ fontSize: 18 }} />,
  AccountTreeOutlined: <AccountTreeOutlined sx={{ fontSize: 18 }} />,
  AppsOutlined: <AppsOutlined sx={{ fontSize: 18 }} />,
};

export const SIDEBAR_EXPANDED_WIDTH = 220;
export const SIDEBAR_COLLAPSED_WIDTH = 56;

// Hover intent: a short delay before expanding (passing over the sidebar does not open it) and before
// collapsing (a brief slip off the edge does not close it).
const HOVER_EXPAND_DELAY = 120;
const HOVER_COLLAPSE_DELAY = 180;

/**
 * Sidebar Component
 * - Collapsible state: Keeps visible with icons only when collapsed
 * - Expanded state: Displays icons with labels and accordion submenus
 * - Hover: a collapsed sidebar expands while the pointer is over it, as an overlay above the page
 *   (the space it takes in the layout stays the collapsed width, so the content never shifts), and
 *   collapses again when the pointer leaves. Expanded with the toggle button, it stays expanded.
 * - Smooth transition between states
 * - Brand styling (#262755, #fdd53d)
 */
export default function Sidebar({
  menuConfig,
  activeMenuId,
  activeSubmenuId,
  isSidebarOpen,
  expandedMenus,
  onToggleMenu,
  onSelectSubmenu,
}) {
  const [isHovered, setIsHovered] = useState(false);
  const hoverTimer = useRef(null);
  // Shown expanded: pinned open with the toggle button, or hovered while collapsed.
  const expanded = isSidebarOpen || isHovered;
  const isOverlay = !isSidebarOpen && isHovered;
  // Space in the layout: only the pinned state counts, so hovering never moves the main content.
  const layoutWidth = isSidebarOpen ? SIDEBAR_EXPANDED_WIDTH : SIDEBAR_COLLAPSED_WIDTH;
  const currentWidth = expanded ? SIDEBAR_EXPANDED_WIDTH : SIDEBAR_COLLAPSED_WIDTH;

  const scheduleHover = (value, delay) => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setIsHovered(value), delay);
  };
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  // Pinned or unpinned with the toggle button: the hover state starts over.
  useEffect(() => {
    clearTimeout(hoverTimer.current);
    setIsHovered(false);
  }, [isSidebarOpen]);

  return (
    <Drawer
      variant="permanent"
      PaperProps={{
        onMouseEnter: () => !isSidebarOpen && scheduleHover(true, HOVER_EXPAND_DELAY),
        onMouseLeave: () => scheduleHover(false, HOVER_COLLAPSE_DELAY),
      }}
      sx={{
        width: layoutWidth,
        transition: 'width 0.22s cubic-bezier(0.4, 0, 0.2, 1)',
        flexShrink: 0,
        whiteSpace: 'nowrap',
        boxSizing: 'border-box',
        '& .MuiDrawer-paper': {
          width: currentWidth,
          transition: 'width 0.22s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.22s ease',
          boxShadow: isOverlay ? '4px 0 18px rgba(15, 23, 42, 0.28)' : 'none',
          boxSizing: 'border-box',
          backgroundColor: '#262755', // Brand Navy
          color: '#F8FAFC',
          borderRight: '1px solid rgba(255, 255, 255, 0.08)',
          overflowX: 'hidden',
          zIndex: (theme) => theme.zIndex.drawer + 2,
        },
      }}
    >
      {/* Brand Header */}
      <Box
        sx={{
          height: 42,
          px: expanded ? 1.5 : 0.8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: expanded ? 'flex-start' : 'center',
          gap: 1.2,
          bgcolor: '#1B1C3D',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <CorporateFare sx={{ color: '#fdd53d', fontSize: 20 }} />
        {expanded && (
          <Box sx={{ overflow: 'hidden' }}>
            <Typography
              sx={{
                fontWeight: 800,
                letterSpacing: '0.06em',
                color: '#FFFFFF',
                lineHeight: 1.1,
                fontSize: '0.78rem',
              }}
            >
              EXOBOOK
            </Typography>
            <Typography sx={{ color: 'rgba(253, 213, 61, 0.85)', fontSize: '0.52rem', letterSpacing: '0.08em', fontWeight: 600 }}>
              ENTERPRISE ERP
            </Typography>
          </Box>
        )}
      </Box>

      {/* Menus */}
      <List sx={{ px: 0.8, py: 1 }}>
        {menuConfig.map((item) => {
          const isSelected = activeMenuId === item.id;
          const isExpanded = Boolean(expandedMenus[item.id]) && expanded;
          const hasChildren = item.hasSubmenu && item.submenus?.length > 0;

          const buttonContent = (
            <ListItemButton
              onClick={() => onToggleMenu(item, { expanded })}
              sx={{
                borderRadius: '5px',
                py: 0.6,
                px: expanded ? 1 : 0.8,
                minHeight: 32,
                justifyContent: expanded ? 'initial' : 'center',
                backgroundColor:
                  isSelected && !hasChildren
                    ? '#fdd53d'
                    : isSelected
                    ? 'rgba(253, 213, 61, 0.12)'
                    : 'transparent',
                color: isSelected && !hasChildren ? '#262755' : isSelected ? '#fdd53d' : '#CBD5E1',
                '&:hover': {
                  backgroundColor:
                    isSelected && !hasChildren
                      ? '#e6be27'
                      : 'rgba(255, 255, 255, 0.08)',
                  color: isSelected && !hasChildren ? '#262755' : '#FFFFFF',
                },
              }}
            >
              <ListItemIcon
                sx={{
                  minWidth: 0,
                  mr: expanded ? 1.2 : 'auto',
                  justifyContent: 'center',
                  color: isSelected && !hasChildren ? '#262755' : isSelected ? '#fdd53d' : '#CBD5E1',
                }}
              >
                {iconMap[item.icon] || <FolderSpecialOutlined sx={{ fontSize: 18 }} />}
              </ListItemIcon>

              {expanded && (
                <>
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{
                      fontSize: '0.72rem',
                      fontWeight: isSelected ? 600 : 500,
                    }}
                  />
                  {hasChildren &&
                    (isExpanded ? (
                      <ExpandLess sx={{ fontSize: 15, color: '#94A3B8' }} />
                    ) : (
                      <ExpandMore sx={{ fontSize: 15, color: '#64748B' }} />
                    ))}
                </>
              )}
            </ListItemButton>
          );

          return (
            <React.Fragment key={item.id}>
              <ListItem disablePadding sx={{ mb: 0.3 }}>
                {!expanded ? (
                  <Tooltip title={item.label} placement="right">
                    {buttonContent}
                  </Tooltip>
                ) : (
                  buttonContent
                )}
              </ListItem>

              {/* Submenus (Accordion) */}
              {hasChildren && expanded && (
                <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                  <List component="div" disablePadding sx={{ pl: 2, pb: 0.3 }}>
                    {item.submenus.map((sub, index) => {
                      const isSubSelected = activeSubmenuId === sub.id;
                      // Optional group heading (menuConfig `group`), shown above the first entry of each group,
                      // e.g. "Technical · Email" in Settings.
                      const showGroup = sub.group && sub.group !== item.submenus[index - 1]?.group;

                      return (
                        <React.Fragment key={sub.id}>
                        {showGroup && (
                          <Typography
                            component="div"
                            sx={{ px: 1, pt: 1, pb: 0.4, fontSize: '0.5625rem', fontWeight: 700, letterSpacing: '0.06em',
                              textTransform: 'uppercase', color: '#64748B' }}
                          >
                            {sub.group}
                          </Typography>
                        )}
                        <ListItem disablePadding sx={{ mb: 0.2 }}>
                          <ListItemButton
                            onClick={() => onSelectSubmenu(item, sub)}
                            sx={{
                              borderRadius: '4px',
                              py: 0.45,
                              px: 1,
                              minHeight: 26,
                              backgroundColor: isSubSelected ? '#fdd53d' : 'transparent',
                              color: isSubSelected ? '#262755' : '#CBD5E1',
                              '&:hover': {
                                backgroundColor: isSubSelected ? '#e6be27' : 'rgba(255, 255, 255, 0.06)',
                                color: isSubSelected ? '#262755' : '#FFFFFF',
                              },
                            }}
                          >
                            <ListItemIcon sx={{ minWidth: 16, color: isSubSelected ? '#262755' : '#64748B' }}>
                              <FiberManualRecord sx={{ fontSize: 4 }} />
                            </ListItemIcon>
                            <ListItemText
                              primary={sub.label}
                              primaryTypographyProps={{
                                fontSize: '0.6875rem',
                                fontWeight: isSubSelected ? 600 : 400,
                              }}
                            />
                          </ListItemButton>
                        </ListItem>
                        </React.Fragment>
                      );
                    })}
                  </List>
                </Collapse>
              )}
            </React.Fragment>
          );
        })}
      </List>
    </Drawer>
  );
}

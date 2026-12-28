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
  ExpandMore,
  FactCheckOutlined,
  CorporateFare,
  WarehouseOutlined,
  BadgeOutlined,
  ContactsOutlined,
  AccountBalanceOutlined,
  PrecisionManufacturingOutlined,
  AccountTreeOutlined,
  AppsOutlined,
} from '@mui/icons-material';
import { HEADER_HEIGHT, SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_EXPANDED_WIDTH } from '../theme/tokens';

const iconMap = {
  MonetizationOnOutlined,
  FolderSpecialOutlined,
  TrendingUpOutlined,
  SupportAgentOutlined,
  AdminPanelSettingsOutlined,
  ShoppingCartOutlined,
  // Icons the application registry may give to menus (backend manifests)
  WarehouseOutlined,
  BadgeOutlined,
  ContactsOutlined,
  AccountBalanceOutlined,
  PrecisionManufacturingOutlined,
  AccountTreeOutlined,
  FactCheckOutlined,
  AppsOutlined,
};

export { SIDEBAR_EXPANDED_WIDTH, SIDEBAR_COLLAPSED_WIDTH };

// A caption above these menus: business modules first, then what administrators set up. The order of the
// menus stays the registry's.
const ADMIN_MENUS = ['master', 'settings'];
const sectionOf = (menuId) => (ADMIN_MENUS.includes(menuId) ? 'Administration' : 'Modules');

const ink = { idle: 'rgba(255, 255, 255, 0.74)', faint: 'rgba(255, 255, 255, 0.5)', line: 'rgba(255, 255, 255, 0.1)' };
// "You are here": the yellow marker on the left edge of the active entry.
const marker = {
  content: '""', position: 'absolute', left: 0, top: 9, bottom: 9, width: 3,
  borderRadius: '0 3px 3px 0', backgroundColor: 'var(--color-secondary)',
};
const captionSx = { fontSize: 'var(--font-xs)', fontWeight: 500, color: ink.faint };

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
 * - Small screens (`isMobile`): hidden until opened, then over the page with a backdrop (MainLayout)
 * - Brand styling: navy surface, yellow marker on the active entry
 */
export default function Sidebar({
  menuConfig,
  activeMenuId,
  activeSubmenuId,
  isSidebarOpen,
  expandedMenus,
  onToggleMenu,
  onSelectSubmenu,
  isMobile = false,
}) {
  const [isHovered, setIsHovered] = useState(false);
  const hoverTimer = useRef(null);
  // Shown expanded: pinned open with the toggle button, or hovered while collapsed.
  const expanded = isSidebarOpen || isHovered;
  const isOverlay = isMobile ? isSidebarOpen : !isSidebarOpen && isHovered;
  // Space in the layout: only the pinned state counts, so hovering never moves the main content.
  const layoutWidth = isMobile ? 0 : isSidebarOpen ? SIDEBAR_EXPANDED_WIDTH : SIDEBAR_COLLAPSED_WIDTH;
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
          transform: isMobile && !isSidebarOpen ? 'translateX(-100%)' : 'none',
          visibility: isMobile && !isSidebarOpen ? 'hidden' : 'visible',
          transition: 'width 0.22s cubic-bezier(0.4, 0, 0.2, 1), transform 0.22s cubic-bezier(0.4, 0, 0.2, 1), visibility 0.22s, box-shadow 0.22s ease',
          boxShadow: isOverlay ? '8px 0 32px rgba(27, 28, 61, 0.32)' : 'none',
          boxSizing: 'border-box',
          backgroundColor: 'var(--color-primary)',
          color: 'var(--text-inverse)',
          borderRight: 'none',
          overflow: 'hidden', // the menu list scrolls, the brand stays
          zIndex: (theme) => theme.zIndex.drawer + 2,
        },
      }}
    >
      {/* Brand */}
      <Box
        sx={{
          height: HEADER_HEIGHT,
          flexShrink: 0,
          px: 2.25,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          borderBottom: `1px solid ${ink.line}`,
        }}
      >
        <Box
          sx={{
            width: 36, height: 36, flexShrink: 0, borderRadius: 'var(--radius-md)', bgcolor: 'var(--color-secondary)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <CorporateFare sx={{ color: 'var(--color-primary)', fontSize: 21 }} />
        </Box>
        {expanded && (
          <Box sx={{ overflow: 'hidden' }}>
            <Typography sx={{ fontWeight: 700, letterSpacing: '-0.01em', color: 'var(--text-inverse)', lineHeight: 1.2, fontSize: 'var(--font-xl)' }}>
              ExoBook
            </Typography>
            <Typography sx={{ ...captionSx, lineHeight: 1.3 }}>Enterprise ERP</Typography>
          </Box>
        )}
      </Box>

      {/* Menus */}
      <List
        component="nav"
        aria-label="Main navigation"
        sx={{
          px: 1.5, py: 1.5, flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden',
          scrollbarWidth: 'thin', scrollbarColor: 'rgba(255, 255, 255, 0.22) transparent',
        }}
      >
        {menuConfig.map((item, itemIndex) => {
          const isSelected = activeMenuId === item.id;
          const isExpanded = Boolean(expandedMenus[item.id]) && expanded;
          const hasChildren = item.hasSubmenu && item.submenus?.length > 0;
          const Icon = iconMap[item.icon] || FolderSpecialOutlined;
          const section = sectionOf(item.id);
          const startsSection = itemIndex === 0 || sectionOf(menuConfig[itemIndex - 1].id) !== section;

          const buttonContent = (
            <ListItemButton
              onClick={() => onToggleMenu(item, { expanded })}
              aria-label={item.label}
              aria-expanded={hasChildren ? isExpanded : undefined}
              aria-current={isSelected && !hasChildren ? 'page' : undefined}
              sx={{
                position: 'relative',
                minHeight: 42,
                px: 1.75,
                py: 0.75,
                borderRadius: 'var(--radius-md)',
                color: isSelected ? 'var(--text-inverse)' : ink.idle,
                backgroundColor: isSelected ? 'rgba(255, 255, 255, 0.12)' : 'transparent',
                transition: 'background-color 0.15s ease, color 0.15s ease',
                '&::before': isSelected ? marker : undefined,
                '&:hover': { backgroundColor: isSelected ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.07)', color: 'var(--text-inverse)' },
                '&.Mui-focusVisible': { outline: '2px solid var(--color-secondary)', outlineOffset: -2 },
              }}
            >
              <ListItemIcon sx={{ minWidth: 0, mr: expanded ? 1.5 : 0, color: isSelected ? 'var(--color-secondary)' : 'inherit' }}>
                <Icon sx={{ fontSize: 20 }} />
              </ListItemIcon>

              {expanded && (
                <>
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{ fontSize: 'var(--font-base)', fontWeight: isSelected ? 600 : 500, noWrap: true }}
                  />
                  {hasChildren && (
                    <ExpandMore
                      sx={{ fontSize: 18, color: ink.faint, transition: 'transform 0.2s ease', transform: isExpanded ? 'rotate(180deg)' : 'none' }}
                    />
                  )}
                </>
              )}
            </ListItemButton>
          );

          return (
            <React.Fragment key={item.id}>
              {startsSection && (expanded ? (
                <Typography component="div" sx={{ ...captionSx, px: 1.75, pt: itemIndex === 0 ? 0.5 : 2.25, pb: 0.75 }}>{section}</Typography>
              ) : (
                itemIndex > 0 && <Box sx={{ height: '1px', bgcolor: ink.line, mx: 1, my: 1.25 }} />
              ))}
              <ListItem component="div" disablePadding sx={{ mb: 0.5 }}>
                {!expanded ? (
                  <Tooltip title={item.label} placement="right" arrow>
                    {buttonContent}
                  </Tooltip>
                ) : (
                  buttonContent
                )}
              </ListItem>

              {/* Submenus (Accordion) */}
              {hasChildren && expanded && (
                <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                  <List component="div" disablePadding sx={{ ml: 2.9, pl: 1.25, mb: 1.25, borderLeft: `1px solid ${ink.line}` }}>
                    {item.submenus.map((sub, index) => {
                      const isSubSelected = activeSubmenuId === sub.id;
                      // Optional group heading (menuConfig `group`), shown above the first entry of each group,
                      // e.g. "Technical · Email" in Settings.
                      const showGroup = sub.group && sub.group !== item.submenus[index - 1]?.group;

                      return (
                        <React.Fragment key={sub.id}>
                          {showGroup && (
                            <Typography component="div" sx={{ ...captionSx, px: 1.25, pt: index === 0 ? 0.25 : 1.5, pb: 0.5 }}>
                              {sub.group}
                            </Typography>
                          )}
                          <ListItem component="div" disablePadding sx={{ mb: 0.25 }}>
                            <ListItemButton
                              onClick={() => onSelectSubmenu(item, sub)}
                              aria-current={isSubSelected ? 'page' : undefined}
                              title={sub.label}
                              sx={{
                                minHeight: 34,
                                px: 1.25,
                                py: 0.5,
                                borderRadius: 'var(--radius-sm)',
                                color: isSubSelected ? 'var(--color-secondary)' : ink.idle,
                                backgroundColor: isSubSelected ? 'rgba(253, 213, 61, 0.12)' : 'transparent',
                                transition: 'background-color 0.15s ease, color 0.15s ease',
                                '&:hover': {
                                  backgroundColor: isSubSelected ? 'rgba(253, 213, 61, 0.18)' : 'rgba(255, 255, 255, 0.07)',
                                  color: isSubSelected ? 'var(--color-secondary)' : 'var(--text-inverse)',
                                },
                                '&.Mui-focusVisible': { outline: '2px solid var(--color-secondary)', outlineOffset: -2 },
                              }}
                            >
                              <ListItemText
                                primary={sub.label}
                                primaryTypographyProps={{ fontSize: 'var(--font-sm)', fontWeight: isSubSelected ? 600 : 400, noWrap: true }}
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

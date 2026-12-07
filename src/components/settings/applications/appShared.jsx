import { Box } from '@mui/material';
import {
  AccountBalanceOutlined,
  AccountTreeOutlined,
  AppsOutlined,
  BadgeOutlined,
  ContactsOutlined,
  MonetizationOnOutlined,
  PrecisionManufacturingOutlined,
  ShoppingCartOutlined,
  SupportAgentOutlined,
  TrendingUpOutlined,
  WarehouseOutlined,
} from '@mui/icons-material';

// Icon names the backend manifests use (services/applications/manifests.py)
const ICONS = {
  AccountBalanceOutlined,
  AccountTreeOutlined,
  BadgeOutlined,
  ContactsOutlined,
  MonetizationOnOutlined,
  PrecisionManufacturingOutlined,
  ShoppingCartOutlined,
  SupportAgentOutlined,
  TrendingUpOutlined,
  WarehouseOutlined,
};

/** The application's icon on a tinted tile in its color. */
export function AppIcon({ app, size = 40 }) {
  const Icon = ICONS[app?.icon] || AppsOutlined;
  const color = app?.color || '#262755';
  return (
    <Box
      sx={{
        width: size, height: size, borderRadius: '8px', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        bgcolor: `${color}1A`, color, border: `1px solid ${color}33`,
      }}
    >
      <Icon sx={{ fontSize: size * 0.55 }} />
    </Box>
  );
}

export const STATUS = {
  installed: { label: 'Installed', color: 'success' },
  notInstalled: { label: 'Not Installed', color: 'default' },
  upgrade: { label: 'Upgrade Available', color: 'warning' },
  unavailable: { label: 'Coming Soon', color: 'default' },
};

export const statusOf = (app) => {
  if (app.is_installed) return app.upgrade_available ? 'upgrade' : 'installed';
  return app.installable ? 'notInstalled' : 'unavailable';
};

export const formatDate = (value) => (value ? new Date(value).toLocaleString() : '');

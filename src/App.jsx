import { useEffect, useState } from 'react';
import MainLayout from './layouts/MainLayout';
import SaleOrder from './components/sales/SaleOrder';
import PurchaseOrder from './components/purchase/PurchaseOrder';
import CRMModule from './components/crm/CRMModule';
import HelpdeskModule from './components/helpdesk/HelpdeskModule';
import Transfers from './components/inventory/Transfers';
import StockOnHand from './components/inventory/StockOnHand';
import StockMoves from './components/inventory/StockMoves';
import Adjustments from './components/inventory/Adjustments';
import Scrap from './components/inventory/Scrap';
import { Lots, OperationTypes, StockReasons } from './components/inventory/StockConfiguration';
import { BillsOfMaterials, Operations as MrpOperations, Routings, WorkCenters, WorkingCalendars } from './components/manufacturing/MrpMasters';
import { DowntimeReasons, ManufacturingOrders, ShopFloor, WorkOrders } from './components/manufacturing/MrpOrders';
import { CapacityPlanning, ManufacturingSettings, MasterProductionSchedule, ReplenishmentPlanning } from './components/manufacturing/MrpPlanning';
import { ProductionCosts } from './components/manufacturing/MrpCosting';
import { UnbuildOrders } from './components/manufacturing/MrpUnbuild';
import { ManufacturingReports } from './components/manufacturing/MrpReports';
import { QualityChecks, QualityPoints } from './components/quality/Quality';
import ReorderingRules from './components/inventory/ReorderingRules';
import { InventoryPeriods, StockValuation, ValuationLayers } from './components/inventory/Valuation';
import LandedCosts from './components/inventory/LandedCosts';
import LandedCostAnalysis from './components/inventory/LandedCostAnalysis';
import InventorySettings from './components/inventory/InventorySettings';
import Invoices from './components/accounting/Invoices';
import { FiscalPositions, PaymentTerms, TaxGroups, Taxes } from './components/accounting/TaxConfiguration';
import AccountingSettings from './components/accounting/AccountingSettings';
import JournalEntries from './components/accounting/JournalEntries';
import { JournalItems, TrialBalance } from './components/accounting/AccountingReports';
import { ChartOfAccounts, Journals, StockAccounts } from './components/accounting/AccountConfiguration';
import Company from './components/master/Company/Company';
import Contacts from './components/master/Contacts/Contacts';
import Currencies from './components/master/Currencies/Currencies';
import Product from './components/master/Product/Product';
import Country from './components/master/Country/Country';
import State from './components/master/State/State';
import Warehouse from './components/master/Warehouse/Warehouse';
import ProductCategory from './components/master/ProductCategory/ProductCategory';
import UOM from './components/master/UOM/UOM';
import Department from './components/master/Department/Department';
import JobPosition from './components/master/JobPosition/JobPosition';
import Employee from './components/master/Employee/Employee';
import Users from './components/master/Users/Users';
import FieldTracking from './components/master/FieldTracking/FieldTracking';
import ModelRegistry from './components/master/ModelRegistry/ModelRegistry';
import SecurityMaster from './components/settings/SecurityMaster';
import IncomingMailServers from './components/settings/email/IncomingMailServers';
import OutgoingMailServers from './components/settings/email/OutgoingMailServers';
import EmailLogs from './components/settings/email/EmailLogs';
import EmailAliases from './components/settings/email/EmailAliases';
import EmailProcessingLogs from './components/settings/email/EmailProcessingLogs';
import ScheduledActions from './components/settings/automation/ScheduledActions';
import ScheduledActionLogs from './components/settings/automation/ScheduledActionLogs';
import Applications from './components/settings/applications/Applications';
import { Card, Typography, Button, CssBaseline, ThemeProvider } from '@mui/material';
import { theme } from './theme';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import AuthGate from './components/auth/AuthGate';
import { ConstructionOutlined } from '@mui/icons-material';
import { navigate, RouteBaseContext, toPath, useRoute } from './navigation/router';
import { resolveRoute, tabPath } from './navigation/appRoutes';

function ErpApp() {
  // The URL decides which screen is shown, so refresh, deep links and Back/Forward all work.
  const route = useRoute();
  const activeView = resolveRoute(route);
  const basePath = toPath(activeView.base);
  // Helpdesk supplies its own top navigation (it depends on the user's Helpdesk role).
  const [helpdeskNav, setHelpdeskNav] = useState(null);

  // Empty or unknown URL: settle on the resolved screen's URL (without adding a history entry).
  useEffect(() => {
    if (!activeView.matched) navigate(activeView.base, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView.matched, basePath]);

  const renderContent = () => {
    switch (activeView.moduleKey) {
      case 'salesOrders':
        return <SaleOrder key="sale-order-view" />;
      case 'purchaseOrders':
        return <PurchaseOrder key="purchase-order-view" />;

      // Inventory (components/inventory)
      case 'stockReceipts':
        return <Transfers key="stock-receipts-view" operation="incoming" />;
      case 'stockDeliveries':
        return <Transfers key="stock-deliveries-view" operation="outgoing" />;
      case 'stockInternal':
        return <Transfers key="stock-internal-view" operation="internal" />;
      case 'stockTransfers':
        return <Transfers key="stock-transfers-view" />;
      case 'stockOnHand':
        return <StockOnHand key="stock-on-hand-view" />;
      case 'stockMoves':
        return <StockMoves key="stock-moves-view" />;
      case 'stockAdjustments':
        return <Adjustments key="stock-adjustments-view" />;
      case 'stockScrap':
        return <Scrap key="stock-scrap-view" />;
      case 'stockValuation':
        return <StockValuation key="stock-valuation-view" />;
      case 'stockValuationLayers':
        return <ValuationLayers key="stock-valuation-layers-view" />;
      case 'stockLandedCosts':
        return <LandedCosts key="stock-landed-costs-view" />;
      case 'stockLandedCostAnalysis':
        return <LandedCostAnalysis key="stock-landed-cost-analysis-view" />;
      case 'stockPeriods':
        return <InventoryPeriods key="stock-periods-view" />;
      case 'stockLots':
        return <Lots key="stock-lots-view" />;
      case 'stockOperationTypes':
        return <OperationTypes key="stock-operation-types-view" />;
      case 'stockReasons':
        return <StockReasons key="stock-reasons-view" />;
      case 'stockOrderpoints':
        return <ReorderingRules key="stock-orderpoints-view" />;
      case 'stockSettings':
        return <InventorySettings key="stock-settings-view" />;

      // Manufacturing (components/manufacturing)
      case 'mrpProduction':
        return <ManufacturingOrders key="mrp-production-view" />;
      case 'mrpSubcontracting':
        return <ManufacturingOrders key="mrp-subcontracting-view" subcontracted />;
      case 'mrpUnbuild':
        return <UnbuildOrders key="mrp-unbuild-view" />;
      case 'mrpWorkorder':
        return <WorkOrders key="mrp-workorder-view" />;
      case 'mrpShopFloor':
        return <ShopFloor key="mrp-shop-floor-view" />;
      case 'mrpLoss':
        return <DowntimeReasons key="mrp-loss-view" />;
      case 'mrpPlanning':
        return <ReplenishmentPlanning key="mrp-planning-view" />;
      case 'mrpMps':
        return <MasterProductionSchedule key="mrp-mps-view" />;
      case 'mrpCapacity':
        return <CapacityPlanning key="mrp-capacity-view" />;
      case 'mrpCostReport':
        return <ProductionCosts key="mrp-cost-report-view" />;
      case 'mrpReports':
        return <ManufacturingReports key="mrp-reports-view" />;

      // Quality (components/quality)
      case 'qualityCheck':
        return <QualityChecks key="quality-check-view" />;
      case 'qualityPoint':
        return <QualityPoints key="quality-point-view" />;
      case 'mrpSettings':
        return <ManufacturingSettings key="mrp-settings-view" />;
      case 'mrpBom':
        return <BillsOfMaterials key="mrp-bom-view" />;
      case 'mrpRouting':
        return <Routings key="mrp-routing-view" />;
      case 'mrpWorkcenter':
        return <WorkCenters key="mrp-workcenter-view" />;
      case 'mrpOperation':
        return <MrpOperations key="mrp-operation-view" />;
      case 'mrpCalendar':
        return <WorkingCalendars key="mrp-calendar-view" />;

      // Accounting (components/accounting)
      case 'accountInvoices':
        return <Invoices key="account-invoices-view" use="sale" />;
      case 'accountBills':
        return <Invoices key="account-bills-view" use="purchase" />;
      case 'accountTaxes':
        return <Taxes key="account-taxes-view" />;
      case 'accountTaxGroups':
        return <TaxGroups key="account-tax-groups-view" />;
      case 'accountFiscalPositions':
        return <FiscalPositions key="account-fiscal-positions-view" />;
      case 'accountPaymentTerms':
        return <PaymentTerms key="account-payment-terms-view" />;
      case 'accountSettings':
        return <AccountingSettings key="account-settings-view" />;
      case 'accountEntries':
        return <JournalEntries key="account-entries-view" />;
      case 'accountItems':
        return <JournalItems key="account-items-view" />;
      case 'accountTrialBalance':
        return <TrialBalance key="account-trial-balance-view" />;
      case 'accountChart':
        return <ChartOfAccounts key="account-chart-view" />;
      case 'accountJournals':
        return <Journals key="account-journals-view" />;
      case 'accountStockMapping':
        return <StockAccounts key="account-stock-mapping-view" />;

      // CRM module — single entry point with top nav for Lead / Opportunity / Settings
      case 'crm':
        return <CRMModule key="crm-module-view" crmActiveTab={activeView.tab} />;

      // Helpdesk module — single entry point with top nav (tabs depend on the user's Helpdesk role)
      case 'helpdesk':
        return (
          <HelpdeskModule
            key="helpdesk-module-view"
            activeTab={activeView.tab}
            onTabChange={(tab) => navigate(tabPath('helpdesk', tab))}
            onRegisterNav={setHelpdeskNav}
          />
        );

      case 'company':
        return <Company key="company-view" />;
      case 'contacts':
        return <Contacts key="contacts-view" />;
      case 'currencies':
        return <Currencies key="currencies-view" />;
      case 'product':
        return <Product key="product-view" />;
      case 'country':
        return <Country key="country-view" />;
      case 'state':
        return <State key="state-view" />;
      case 'warehouse':
        return <Warehouse key="warehouse-view" />;
      case 'productCategory':
        return <ProductCategory key="productCategory-view" />;
      case 'uom':
        return <UOM key="uom-view" />;
      case 'department':
        return <Department key="department-view" />;
      case 'jobPosition':
        return <JobPosition key="jobPosition-view" />;
      case 'employee':
        return <Employee key="employee-view" />;
      case 'users':
        return <Users key="users-view" />;
      case 'fieldTracking':
        return <FieldTracking key="fieldTracking-view" />;
      case 'modelRegistry':
        return <ModelRegistry key="modelRegistry-view" />;
      // Settings: Odoo-style security (groups, privileges, access rules)
      case 'groups':
      case 'privileges':
      case 'accessRules':
        return <SecurityMaster key={`security-${activeView.moduleKey}`} screen={activeView.moduleKey} />;
      case 'incomingMailServers':
        return <IncomingMailServers key="incoming-mail-servers-view" />;
      case 'outgoingMailServers':
        return <OutgoingMailServers key="outgoing-mail-servers-view" />;
      case 'emailLogs':
        return <EmailLogs key="email-logs-view" />;
      case 'emailAliases':
        return <EmailAliases key="email-aliases-view" />;
      case 'emailProcessingLogs':
        return <EmailProcessingLogs key="email-processing-logs-view" />;
      case 'scheduledActions':
        return <ScheduledActions key="scheduled-actions-view" />;
      case 'scheduledActionLogs':
        return <ScheduledActionLogs key="scheduled-action-logs-view" />;
      case 'applications':
        return <Applications key="applications-view" />;

      default:
        return (
          <Card sx={{ p: 4, textAlign: 'center', bgcolor: 'white' }}>
            <ConstructionOutlined sx={{ fontSize: 36, color: 'var(--text-muted)', mb: 2 }} />
            <Typography variant="h6" sx={{ fontWeight: 600, color: 'var(--text-primary)', mb: 1 }}>
              {activeView.title}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 450, mx: 'auto', mb: 2 }}>
              Select a module from the sidebar.
            </Typography>
            <Button variant="outlined" onClick={() => navigate([])}>
              Go to the start page
            </Button>
          </Card>
        );
    }
  };

  return (
    <MainLayout activeView={activeView} moduleTopNav={activeView.moduleKey === 'helpdesk' ? helpdeskNav : null}>
      {/* Screens read and write their record id relative to this base path */}
      <RouteBaseContext.Provider value={activeView.base}>{renderContent()}</RouteBaseContext.Provider>
    </MainLayout>
  );
}

/** Theme, notifications and sign-in wrap the whole app; ERP screens load only after sign-in. */
export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <NotificationProvider>
        <AuthProvider>
          <AuthGate>
            <ErpApp />
          </AuthGate>
        </AuthProvider>
      </NotificationProvider>
    </ThemeProvider>
  );
}

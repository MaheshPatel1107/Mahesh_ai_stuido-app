import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LayoutShell } from './components/LayoutShell';
import { LoginScreen } from './components/LoginScreen';
import { ERPProvider, useERP } from './context/ERPContext';
import { BankCashModule } from './modules/BankCashModule';
import { DashboardModule } from './modules/DashboardModule';
import { ExpensesModule } from './modules/ExpensesModule';
import { MastersModule } from './modules/MastersModule';
import { PartyLedgerModule } from './modules/PartyLedgerModule';
import { PaymentsModule } from './modules/PaymentsModule';
import { ProfitLossModule } from './modules/ProfitLossModule';
import { PurchasesModule } from './modules/PurchasesModule';
import { ReceiptsModule } from './modules/ReceiptsModule';
import { ReportsSettingsModule } from './modules/ReportsSettingsModule';
import { SalesModule } from './modules/SalesModule';

const AppContent: React.FC = () => {
  const { authReady, firebaseUser, activeNav } = useERP();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Initializing MP RCC ERP...
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginScreen />;
  }

  const renderSection = () => {
    switch (activeNav) {
      case 'dashboard':
        return <DashboardModule />;
      case 'sales':
        return <SalesModule />;
      case 'purchases':
        return <PurchasesModule />;
      case 'receipts':
        return <ReceiptsModule />;
      case 'payments':
        return <PaymentsModule />;
      case 'customer-ledger':
        return <PartyLedgerModule partyType="Customer" />;
      case 'supplier-ledger':
        return <PartyLedgerModule partyType="Supplier" />;
      case 'expenses':
        return <ExpensesModule />;
      case 'profit-loss':
        return <ProfitLossModule />;
      case 'accounts':
        return <BankCashModule />;
      case 'masters':
        return <MastersModule />;
      case 'reports-settings':
        return <ReportsSettingsModule />;
      default:
        return <DashboardModule />;
    }
  };

  return <LayoutShell>{renderSection()}</LayoutShell>;
};

export default function App() {
  return (
    <ErrorBoundary>
      <ERPProvider>
        <AppContent />
      </ERPProvider>
    </ErrorBoundary>
  );
}

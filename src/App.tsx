import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { MasterSwitcher } from './components/layout/MasterSwitcher';
import { WindowsAppShell } from './components/layout/WindowsAppShell';
import { WebAdminShell } from './components/layout/WebAdminShell';

// Installer Steps (9 Steps)
import { Step1Welcome } from './components/installer/Step1Welcome';
import { Step2MainServer } from './components/installer/Step2MainServer';
import { Step3MultiLocation } from './components/installer/Step3MultiLocation';
import { Step4TunnelServer } from './components/installer/Step4TunnelServer';
import { Step5ProtocolSelection } from './components/installer/Step5ProtocolSelection';
import { Step6WebPanelConfig } from './components/installer/Step6WebPanelConfig';
import { Step7ReviewInstall } from './components/installer/Step7ReviewInstall';
import { Step8Progress } from './components/installer/Step8Progress';
import { Step9Complete } from './components/installer/Step9Complete';

// Application Screens
import { DashboardScreen } from './components/screens/DashboardScreen';
import { ServersScreen } from './components/screens/ServersScreen';
import { ClientsScreen } from './components/screens/ClientsScreen';
import { ProtocolsScreen } from './components/screens/ProtocolsScreen';
import { SubscriptionScreen } from './components/screens/SubscriptionScreen';
import { RoutesScreen } from './components/screens/RoutesScreen';
import { CountryRoutingScreen } from './components/screens/CountryRoutingScreen';
import { TunnelsScreen } from './components/screens/TunnelsScreen';
import { TrafficScreen } from './components/screens/TrafficScreen';
import { CertificatesScreen } from './components/screens/CertificatesScreen';
import { LogsScreen } from './components/screens/LogsScreen';
import { SettingsScreen } from './components/screens/SettingsScreen';
import { HelpCenterScreen } from './components/screens/HelpCenterScreen';
import { MultiLocationScreen } from './components/screens/MultiLocationScreen';
import { WebLoginScreen } from './components/screens/WebLoginScreen';
import { DesktopLoginScreen } from './components/screens/DesktopLoginScreen';

const MainExperienceRouter: React.FC = () => {
  const { 
    experience, 
    installerStep, 
    windowsScreen, 
    webScreen, 
    webAuthenticated,
    toast,
    setToast 
  } = useApp();

  return (
    <div className="min-h-screen bg-[#0B0F12] text-slate-100 flex flex-col font-sans">
      {/* Top Master Switcher Bar */}
      <MasterSwitcher />

      {/* Experience 1: Installer Wizard */}
      {experience === 'installer' && (
        <main className="flex-1 flex flex-col">
          {installerStep === 1 && <Step1Welcome />}
          {installerStep === 2 && <Step2MainServer />}
          {installerStep === 3 && <Step3MultiLocation />}
          {installerStep === 4 && <Step4TunnelServer />}
          {installerStep === 5 && <Step5ProtocolSelection />}
          {installerStep === 6 && <Step6WebPanelConfig />}
          {installerStep === 7 && <Step7ReviewInstall />}
          {installerStep === 8 && <Step8Progress />}
          {installerStep === 9 && <Step9Complete />}
        </main>
      )}

      {/* Experience 2: Windows Management Desktop App (13 Modules) */}
      {experience === 'windows-app' && !webAuthenticated && <DesktopLoginScreen />}
      {experience === 'windows-app' && webAuthenticated && (
        <WindowsAppShell>
          {windowsScreen === 'dashboard' && <DashboardScreen />}
          {windowsScreen === 'servers' && <ServersScreen />}
          {windowsScreen === 'clients' && <ClientsScreen />}
          {windowsScreen === 'protocols' && <ProtocolsScreen />}
          {windowsScreen === 'subscription' && <SubscriptionScreen />}
          {windowsScreen === 'routes' && <RoutesScreen />}
          {windowsScreen === 'country-routing' && <CountryRoutingScreen />}
          {windowsScreen === 'tunnels' && <TunnelsScreen />}
          {windowsScreen === 'traffic' && <TrafficScreen />}
          {windowsScreen === 'certificates' && <CertificatesScreen />}
          {windowsScreen === 'logs' && <LogsScreen />}
          {windowsScreen === 'settings' && <SettingsScreen />}
          {windowsScreen === 'help' && <HelpCenterScreen />}
        </WindowsAppShell>
      )}

      {/* Experience 3: Web Administration Panel (15 Screens) */}
      {experience === 'web-admin' && (
        <>
          {!webAuthenticated || webScreen === 'login' ? (
            <WebLoginScreen />
          ) : (
            <WebAdminShell>
              {webScreen === 'dashboard' && <DashboardScreen />}
              {webScreen === 'servers' && <ServersScreen />}
              {webScreen === 'clients' && <ClientsScreen />}
              {webScreen === 'multi-location' && <MultiLocationScreen />}
              {webScreen === 'tunnels' && <TunnelsScreen />}
              {webScreen === 'protocols' && <ProtocolsScreen />}
              {webScreen === 'subscription' && <SubscriptionScreen />}
              {webScreen === 'routes' && <RoutesScreen />}
              {webScreen === 'country-routing' && <CountryRoutingScreen />}
              {webScreen === 'traffic' && <TrafficScreen />}
              {webScreen === 'certificates' && <CertificatesScreen />}
              {webScreen === 'logs' && <LogsScreen />}
              {webScreen === 'settings' && <SettingsScreen />}
              {webScreen === 'help' && <HelpCenterScreen />}
            </WebAdminShell>
          )}
        </>
      )}

      {/* Global Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div className="px-4 py-2.5 rounded-xl bg-[#131B20] border border-[#3BF282]/40 text-[#3BF282] font-mono text-xs shadow-2xl flex items-center gap-3">
            <span className="w-2 h-2 rounded-full bg-[#3BF282] animate-ping" />
            <span>{toast}</span>
            <button
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-white text-xs ml-1"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainExperienceRouter />
    </AppProvider>
  );
}

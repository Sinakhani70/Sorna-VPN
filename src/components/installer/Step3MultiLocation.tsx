import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import { apiService } from '../../services/apiService';
import { Globe, Plus, Trash2, Server, CheckCircle2, AlertCircle, Loader2, Key } from 'lucide-react';

export const Step3MultiLocation: React.FC = () => {
  const { installerDraft, updateInstallerDraft, setInstallerStep, language, isRtl } = useApp();
  const [testingId, setTestingId] = useState<string | null>(null);

  const enabled = installerDraft.multiLocationEnabled;
  const servers = installerDraft.additionalServers;

  const handleToggle = () => {
    updateInstallerDraft(prev => ({
      ...prev,
      multiLocationEnabled: !prev.multiLocationEnabled
    }));
  };

  const handleAddServer = () => {
    const newId = 'add-srv-' + Date.now();
    updateInstallerDraft(prev => ({
      ...prev,
      additionalServers: [
        ...prev.additionalServers,
        {
          id: newId,
          name: language === 'fa' ? `نود-کلاستر-${prev.additionalServers.length + 1}` : `Cluster-Node-${prev.additionalServers.length + 1}`,
          location: language === 'fa' ? 'موقعیت سفارشی' : 'Custom Location',
          countryCode: 'UN',
          ip: '',
          sshUsername: 'root',
          authMethod: 'password',
          sshPassword: '',
          sshPort: 22,
          testStatus: 'idle'
        }
      ]
    }));
  };

  const handleRemoveServer = (id: string) => {
    updateInstallerDraft(prev => ({
      ...prev,
      additionalServers: prev.additionalServers.filter(s => s.id !== id)
    }));
  };

  const handleUpdateServer = (id: string, fields: any) => {
    updateInstallerDraft(prev => ({
      ...prev,
      additionalServers: prev.additionalServers.map(s => s.id === id ? { ...s, ...fields } : s)
    }));
  };

  const handleTestServer = async (server: any) => {
    setTestingId(server.id);
    handleUpdateServer(server.id, { testStatus: 'testing' });

    const res = await apiService.testSSHConnection(server.ip, server.sshPort, server.sshUsername, server.authMethod, server);
    setTestingId(null);

    if (res.success) {
      handleUpdateServer(server.id, { testStatus: 'connected' });
    } else {
      handleUpdateServer(server.id, { testStatus: res.status });
    }
  };

  return (
    <InstallerShell
      title={language === 'fa' ? 'نودهای کلاستر چندموقعیتی (Multi-Location)' : 'Multi-Location Cluster Nodes'}
      subtitle={language === 'fa'
        ? 'سرورهای خروجی دیگر را برای تجمیع سهمیه اشتراکی (Quota Pooling)، توزیع بار و هماهنگی دومرحله‌ای تراکنش‌ها اضافه کنید.'
        : 'Add secondary exit servers with cluster-wide quota pooling, load balancing, and 2-phase transactional coordination.'}
      onNext={() => setInstallerStep(4)}
    >
      <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Enable Multi-Location Toggle */}
        <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#3BF282]/10 border border-[#3BF282]/20 flex items-center justify-center text-[#3BF282]">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">
                {language === 'fa' ? 'فعال‌سازی کلاسترینگ چند سروره (Multi-Node Quota Pooling)' : 'Enable Multi-Location Clustering (Quota Pooling)'}
              </div>
              <div className="text-xs text-slate-400">
                {language === 'fa'
                  ? 'سهمیه ترافیک کلاینت در تمام نودها تجمیع شده و ژورنال دومرحله‌ای از بروز ناهماهنگی در کلاستر جلوگیری می‌کند.'
                  : 'Aggregates client traffic quotas across all nodes with 2-phase crash recovery journals.'}
              </div>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={handleToggle}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#3BF282]"></div>
          </label>
        </div>

        {/* Dynamic Server List */}
        {enabled && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                {language === 'fa' ? `نودهای تکمیلی کلاستر (${servers.length})` : `Additional Nodes (${servers.length})`}
              </span>
              <button
                type="button"
                onClick={handleAddServer}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3BF282]/15 hover:bg-[#3BF282]/25 text-[#3BF282] font-semibold text-xs border border-[#3BF282]/30 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'fa' ? 'افزودن نود جدید' : 'Add Node'}</span>
              </button>
            </div>

            {servers.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-white/10 text-center text-slate-400 text-xs">
                {language === 'fa'
                  ? 'هنوز هیچ نود فرعی اضافه نشده است. با کلیک بر روی «افزودن نود جدید» سرورهای دیگر را اضافه کنید.'
                  : 'No additional nodes added. Click "Add Node" to include secondary exit locations.'}
              </div>
            ) : (
              <div className="space-y-4">
                {servers.map((srv, idx) => (
                  <div
                    key={srv.id}
                    className="p-4 rounded-xl bg-[#0D1216] border border-white/10 space-y-4 relative"
                  >
                    {/* Node Header */}
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-white/10 text-xs font-bold flex items-center justify-center text-slate-300 font-mono">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-bold text-white font-mono">{srv.name}</span>
                        {srv.location && (
                          <span className="text-[11px] text-slate-400 bg-white/5 px-2 py-0.5 rounded">
                            {srv.location}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveServer(srv.id)}
                        className="p-1 text-slate-500 hover:text-red-400 transition-colors"
                        title={language === 'fa' ? 'حذف نود' : 'Remove server'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Node Inputs */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          {language === 'fa' ? 'نام سرور' : 'Server Name'}
                        </label>
                        <input
                          type="text"
                          value={srv.name}
                          onChange={(e) => handleUpdateServer(srv.id, { name: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          {language === 'fa' ? 'موقعیت (شهر / کشور)' : 'Location (e.g. City, Country)'}
                        </label>
                        <input
                          type="text"
                          value={srv.location}
                          onChange={(e) => handleUpdateServer(srv.id, { location: e.target.value })}
                          placeholder={language === 'fa' ? 'مثال: لندن، انگلیس' : 'e.g. London, UK'}
                          className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          {language === 'fa' ? 'آی‌پی عمومی / دامنه' : 'Public IP / Domain'}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={srv.ip}
                          onChange={(e) => handleUpdateServer(srv.id, { ip: e.target.value, testStatus: 'idle' })}
                          placeholder="198.51.100.89"
                          className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
                        />
                      </div>
                    </div>

                    {/* SSH Details Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          {language === 'fa' ? 'نام کاربری SSH' : 'SSH Username'}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={srv.sshUsername}
                          onChange={(e) => handleUpdateServer(srv.id, { sshUsername: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          {language === 'fa' ? 'پورت SSH' : 'SSH Port'}
                        </label>
                        <input
                          type="number"
                          dir="ltr"
                          value={srv.sshPort}
                          onChange={(e) => handleUpdateServer(srv.id, { sshPort: parseInt(e.target.value) || 22 })}
                          className="w-full px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          {language === 'fa' ? 'روش احراز هویت' : 'Auth Method'}
                        </label>
                        <select
                          value={srv.authMethod}
                          onChange={(e) => handleUpdateServer(srv.id, { authMethod: e.target.value as any })}
                          className="w-full px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none"
                        >
                          <option value="password">{language === 'fa' ? 'کلمه عبور' : 'Password'}</option>
                          <option value="private_key">{language === 'fa' ? 'کلید خصوصی' : 'Private Key'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          {language === 'fa' ? 'رمز عبور SSH' : 'SSH Password / Key'}
                        </label>
                        <input
                          type="password"
                          dir="ltr"
                          value={srv.sshPassword || ''}
                          onChange={(e) => handleUpdateServer(srv.id, { sshPassword: e.target.value })}
                          placeholder={language === 'fa' ? 'رمز عبور' : 'Password'}
                          className="w-full px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
                        />
                      </div>
                    </div>

                    {/* Test Row */}
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => handleTestServer(srv)}
                        disabled={testingId === srv.id || !srv.ip}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 border border-white/10 transition-colors disabled:opacity-40"
                      >
                        {testingId === srv.id ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 text-[#3BF282] animate-spin" />
                            <span>{language === 'fa' ? 'در حال تست...' : 'Probing...'}</span>
                          </>
                        ) : (
                          <>
                            <Server className="w-3.5 h-3.5 text-[#3BF282]" />
                            <span>{language === 'fa' ? 'تست اتصال SSH' : 'Test SSH'}</span>
                          </>
                        )}
                      </button>

                      {srv.testStatus === 'connected' && (
                        <div className="flex items-center gap-1 text-xs text-[#3BF282]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{language === 'fa' ? 'اتصال موفق' : 'Connected'}</span>
                        </div>
                      )}
                      {srv.testStatus === 'auth_failed' && (
                        <div className="flex items-center gap-1 text-xs text-red-400">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>{language === 'fa' ? 'خطای احراز هویت' : 'Auth Failed'}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </InstallerShell>
  );
};

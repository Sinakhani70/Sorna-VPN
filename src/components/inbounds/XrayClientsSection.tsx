import React, { useState } from 'react';
import { 
  XrayClient, 
  XrayProtocolType, 
  XraySecurityType, 
  XrayTransportType 
} from '../../types/xray';
import { xrayInboundService } from '../../services/xrayInboundService';
import { 
  Users, 
  Plus, 
  Trash2, 
  Copy, 
  Check, 
  RefreshCw, 
  Key, 
  Eye, 
  EyeOff, 
  Clock, 
  HardDrive, 
  ShieldCheck,
  AlertCircle
} from 'lucide-react';

interface Props {
  clients: XrayClient[];
  protocol: XrayProtocolType;
  transport: XrayTransportType;
  security: XraySecurityType;
  language: 'en' | 'fa';
  onChange: (clients: XrayClient[]) => void;
}

export const XrayClientsSection: React.FC<Props> = ({
  clients,
  protocol,
  transport,
  security,
  language,
  onChange
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [editingClientId, setEditingClientId] = useState<string | null>(null);

  const isVlessOrVmess = protocol === 'vless' || protocol === 'vmess';
  const isTrojanOrSs = protocol === 'trojan' || protocol === 'shadowsocks';
  const supportsVisionFlow = protocol === 'vless' && transport === 'tcp' && (security === 'reality' || security === 'tls');

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleAddClient = () => {
    const newClient: XrayClient = {
      id: `c-${Date.now()}`,
      email: `client${clients.length + 1}@sorna.local`,
      uuid: isVlessOrVmess ? xrayInboundService.generateUUID() : undefined,
      password: isTrojanOrSs ? xrayInboundService.generatePassword() : undefined,
      flow: supportsVisionFlow ? 'xtls-rprx-vision' : '',
      enable: true,
      expiryTime: 0,
      totalGB: 0,
      ipLimit: 0,
      deviceLimit: 2
    };
    onChange([...clients, newClient]);
    setEditingClientId(newClient.id);
  };

  const handleUpdateClient = (id: string, updates: Partial<XrayClient>) => {
    onChange(clients.map(c => c.id === id ? { ...c, ...updates } : c));
  };

  const handleRemoveClient = (id: string) => {
    onChange(clients.filter(c => c.id !== id));
    if (editingClientId === id) setEditingClientId(null);
  };

  const handleDuplicateClient = (client: XrayClient) => {
    const cloned: XrayClient = {
      ...client,
      id: `c-${Date.now()}`,
      email: `copy-${client.email}`,
      uuid: isVlessOrVmess ? xrayInboundService.generateUUID() : undefined,
      password: isTrojanOrSs ? xrayInboundService.generatePassword() : undefined
    };
    onChange([...clients, cloned]);
  };

  const toggleShowSecret = (id: string) => {
    setShowSecrets(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-[#3BF282]" />
            <span>{language === 'fa' ? 'مدیریت کاربران و کلاینت‌ها (Multi-User Clients)' : 'Client Credentials & Subscriptions'}</span>
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            {language === 'fa' 
              ? 'تخصیص شناسه، سهمیه حجم و اعتبار به ازای هر مشترک در این اینباند' 
              : 'Configure individual user credentials, cryptographic keys, quotas, and device limits.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleAddClient}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3BF282]/15 hover:bg-[#3BF282]/25 text-[#3BF282] border border-[#3BF282]/30 text-xs font-bold transition-all"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{language === 'fa' ? 'افزودن کاربر' : 'Add Client'}</span>
        </button>
      </div>

      {clients.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-white/10 text-center bg-black/20">
          <Users className="w-8 h-8 text-slate-600 mx-auto mb-2" />
          <p className="text-xs text-slate-400 font-medium">
            {language === 'fa' ? 'هیچ کاربری برای این اینباند تعریف نشده است.' : 'No clients attached to this inbound listener.'}
          </p>
          <button
            type="button"
            onClick={handleAddClient}
            className="mt-3 px-3.5 py-1.5 rounded-lg bg-[#3BF282] text-slate-950 text-xs font-bold"
          >
            {language === 'fa' ? 'ایجاد اولین کاربر' : 'Create First Client'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {clients.map((client, index) => {
            const isEditing = editingClientId === client.id;
            const secret = client.uuid || client.password || '';

            return (
              <div 
                key={client.id}
                className="p-3.5 rounded-xl bg-black/40 border border-white/10 hover:border-white/20 transition-all text-xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="w-6 h-6 rounded-full bg-white/5 border border-white/10 flex items-center justify-center font-mono text-[10px] text-slate-400 font-bold shrink-0">
                      {index + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-xs truncate">{client.email}</span>
                        {client.flow && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 font-mono">
                            {client.flow}
                          </span>
                        )}
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                          client.enable ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                        }`}>
                          {client.enable ? 'Active' : 'Disabled'}
                        </span>
                      </div>

                      {/* Credential display */}
                      <div className="flex items-center gap-2 mt-1 text-[11px] font-mono text-slate-400 truncate">
                        <span className="text-slate-500">{isVlessOrVmess ? 'UUID:' : 'Pass:'}</span>
                        <span className="text-slate-300">
                          {showSecrets[client.id] ? secret : (secret.slice(0, 8) + '••••••••' + secret.slice(-4))}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleShowSecret(client.id)}
                          className="hover:text-white transition-colors"
                          title="Show/Hide"
                        >
                          {showSecrets[client.id] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(client.id, secret)}
                          className="hover:text-[#3BF282] transition-colors"
                          title="Copy Credential"
                        >
                          {copiedId === client.id ? <Check className="w-3 h-3 text-[#3BF282]" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingClientId(isEditing ? null : client.id)}
                      className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white font-medium transition-colors"
                    >
                      {isEditing ? (language === 'fa' ? 'بستن' : 'Done') : (language === 'fa' ? 'ویرایش' : 'Edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateClient(client)}
                      className="p-1.5 rounded hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                      title="Duplicate"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {clients.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveClient(client.id)}
                        className="p-1.5 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 transition-colors"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Edit Form for this client */}
                {isEditing && (
                  <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-black/20 p-3 rounded-lg">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">
                        {language === 'fa' ? 'ایمیل یا نام کاربر' : 'User Email / Label'}
                      </label>
                      <input
                        type="text"
                        value={client.email}
                        onChange={(e) => handleUpdateClient(client.id, { email: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                      />
                    </div>

                    {isVlessOrVmess && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-slate-400 font-semibold">User UUID</label>
                          <button
                            type="button"
                            onClick={() => handleUpdateClient(client.id, { uuid: xrayInboundService.generateUUID() })}
                            className="flex items-center gap-1 text-[10px] text-[#3BF282] hover:underline"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            <span>{language === 'fa' ? 'تولید مجدد' : 'Regenerate'}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          value={client.uuid || ''}
                          onChange={(e) => handleUpdateClient(client.id, { uuid: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px] focus:border-[#3BF282] focus:outline-none"
                        />
                      </div>
                    )}

                    {isTrojanOrSs && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-slate-400 font-semibold">Password</label>
                          <button
                            type="button"
                            onClick={() => handleUpdateClient(client.id, { password: xrayInboundService.generatePassword() })}
                            className="flex items-center gap-1 text-[10px] text-[#3BF282] hover:underline"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            <span>{language === 'fa' ? 'تولید مجدد' : 'Regenerate'}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          value={client.password || ''}
                          onChange={(e) => handleUpdateClient(client.id, { password: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                        />
                      </div>
                    )}

                    {supportsVisionFlow && (
                      <div>
                        <label className="block text-slate-400 font-semibold mb-1">
                          XTLS Flow Control
                        </label>
                        <select
                          value={client.flow || ''}
                          onChange={(e) => handleUpdateClient(client.id, { flow: e.target.value as any })}
                          className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                        >
                          <option value="xtls-rprx-vision">xtls-rprx-vision (Anti-DPI Recommended)</option>
                          <option value="">None / Standard Stream</option>
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">
                        {language === 'fa' ? 'سقف حجم (GB)' : 'Traffic Limit (GB)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={client.totalGB || 0}
                        onChange={(e) => handleUpdateClient(client.id, { totalGB: Number(e.target.value) })}
                        placeholder="0 = Unlimited"
                        className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

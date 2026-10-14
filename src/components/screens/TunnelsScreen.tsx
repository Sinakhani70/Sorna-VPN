import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { liveServerDetected } from '../../services/liveMode';
import { GlassCard } from '../common/GlassCard';
import { Modal } from '../common/Modal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AddLocationServerModal } from '../common/AddLocationServerModal';
import {liveRpc} from '../../services/liveRpc';
import { 
  Zap, 
  Plus, 
  Trash2, 
  Pencil,
  ArrowRight, 
  RefreshCw,
  Server,
  Check,
  Layers,
  Network,
  ShieldCheck,
  Globe2,
  Cpu,
  Activity,
  AlertCircle
} from 'lucide-react';
import { TunnelNode } from '../../types';

export const TunnelsScreen: React.FC = () => {
  const { 
    tunnels, 
    addTunnel, 
    updateTunnel,
    removeTunnel, 
    testTunnel, 
    setToast, 
    servers, 
    provisionServer,
    reloadDomainData,
    language 
  } = useApp();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isAddOriginOpen, setIsAddOriginOpen] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dependencyId,setDependencyId]=useState<string|null>(null);
  const [dependencyBusy,setDependencyBusy]=useState(false);
  const [dependencyError,setDependencyError]=useState('');
  const [dependencyResult,setDependencyResult]=useState<{checkedNodes:string[];dependencies:{nodeId:string;kind:string;id:string;name:string}[]}|null>(null);
  const inspectDependencies=async(id:string)=>{
    if(dependencyBusy)return;
    setDependencyId(id);setDependencyBusy(true);setDependencyError('');setDependencyResult(null);
    try{setDependencyResult(await liveRpc<NonNullable<typeof dependencyResult>>('getTunnelDependencies',[id]));}
    catch(error){setDependencyError(error instanceof Error?error.message:String(error));}
    finally{setDependencyBusy(false);}
  };

  // Edit Tunnel state
  const [editingTunnel, setEditingTunnel] = useState<TunnelNode | null>(null);
  const [editName, setEditName] = useState('');
  const [savingEdit,setSavingEdit]=useState(false);
  const [editEntryId, setEditEntryId] = useState('');
  const [editExitIds, setEditExitIds] = useState<string[]>([]);
  const [editType, setEditType] = useState<'reverse' | 'standard'>('reverse');
  const [editStrategy, setEditStrategy] = useState<'round-robin' | 'failover' | 'least-ping'>('round-robin');
  const [editStatus, setEditStatus] = useState<'healthy' | 'degraded' | 'down'>('healthy');

  // New Origin Server form state
  const [originName, setOriginName] = useState('');
  const [originIp, setOriginIp] = useState('');
  const [originPort, setOriginPort] = useState(22);
  const [originUser, setOriginUser] = useState('root');
  const [originAuthMethod, setOriginAuthMethod] = useState<'password' | 'private_key'>('password');
  const [originSecret, setOriginSecret] = useState('');
  const [isSubmittingOrigin, setIsSubmittingOrigin] = useState(false);

  // New Tunnel state with selective origin & multi-server exit
  const [tunnelName, setTunnelName] = useState('');
  const [selectedEntryId, setSelectedEntryId] = useState<string>(() => {
    const defaultEntry = servers.find(s => s.role === 'ENTRY' || s.countryCode === 'IR');
    return defaultEntry ? defaultEntry.id : (servers[0]?.id || '');
  });
  const [selectedExitIds, setSelectedExitIds] = useState<string[]>(() => {
    const exitServers = servers.filter(s => s.role !== 'ENTRY' && s.isExitEligible);
    return exitServers.length > 0 ? [exitServers[0].id] : (servers[0] ? [servers[0].id] : []);
  });
  const [tunnelType, setTunnelType] = useState<'reverse' | 'standard'>('reverse');
  const [exitStrategy, setExitStrategy] = useState<'round-robin' | 'failover' | 'least-ping'>('round-robin');
  const [creationBusy,setCreationBusy]=useState(false);
  const [creationTargets,setCreationTargets]=useState<{tag:string;port:number;protocol:string}[]>([]);
  const [creationPorts,setCreationPorts]=useState<Record<string,number>>({});
  const [creationRelayPort,setCreationRelayPort]=useState(24446);
  const [creationError,setCreationError]=useState('');
  const newCreationId=()=> 'web-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
  const [creationId,setCreationId]=useState(newCreationId);
  const [creationStatus,setCreationStatus]=useState<{phase:string;name?:string;completedSteps?:number;totalSteps?:number}|null>(null);
  const availableServerIds=servers.map(server=>server.id).join('|');
  useEffect(()=>{
    if(!isAddOpen)return;
    setSelectedExitIds(previous=>{
      const candidates=servers.filter(server=>server.id!==selectedEntryId).map(server=>server.id);
      const valid=previous.filter(id=>candidates.includes(id));
      const next=valid.length?valid:candidates.slice(0,1);
      return next.length===previous.length&&next.every((id,index)=>id===previous[index])?previous:next;
    });
  },[isAddOpen,selectedEntryId,availableServerIds]);
  const exitSelectionKey=selectedExitIds.join('|');
  useEffect(()=>{
    if(!isAddOpen||!liveServerDetected())return;
    let current=true;setCreationTargets([]);setCreationPorts({});setCreationError('');
    if(selectedExitIds.length===1)liveRpc<{targets:typeof creationTargets}>('getTunnelCreationTargets',[selectedExitIds[0]]).then(value=>{if(current)setCreationTargets(value.targets);}).catch(error=>{if(current)setCreationError(String(error));});
    liveRpc<NonNullable<typeof creationStatus>>('getTunnelCreationStatus').then(value=>{if(current)setCreationStatus(value);}).catch(error=>{if(current)setCreationError(String(error));});
    return ()=>{current=false;};
  },[isAddOpen,exitSelectionKey]);
  const recoverCreation=async(cancel:boolean)=>{
    if(creationBusy)return;setCreationBusy(true);setCreationError('');
    try{
      const result=await liveRpc<{completed?:boolean;cancelled?:boolean}>(cancel?'cancelTunnelCreation':'resumeTunnelCreation');
      if(cancel?!result.cancelled:!result.completed)throw Error(language==='fa'?'وضعیت عملیات تغییر کرده است؛ نتیجه را دوباره بررسی کنید':'Operation state changed; check its current result');
      await reloadDomainData();
      setCreationStatus(await liveRpc<NonNullable<typeof creationStatus>>('getTunnelCreationStatus'));
      setCreationId(newCreationId());
      setToast(language==='fa'?(cancel?'عملیات نیمه‌تمام لغو شد':'ساخت تانل تکمیل شد'):(cancel?'Incomplete creation cancelled':'Tunnel creation completed'));
    }catch(error){setCreationError(error instanceof Error?error.message:String(error));try{setCreationStatus(await liveRpc<NonNullable<typeof creationStatus>>('getTunnelCreationStatus'));}catch{/* Retain the recovery error. */}}
    finally{setCreationBusy(false);}
  };

  // Handle adding an Origin (Entry Relay) server directly in the Tunnels view
  const handleCreateOriginServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!originName.trim() || !originIp.trim()) return;

    setIsSubmittingOrigin(true);
    try {
      const generatedDomain = `${originName.toLowerCase().replace(/[^a-z0-9]/g, '-')}.relay.local`;
      const createdServer = await provisionServer({
        name: originName.trim(),
        country: 'Iran',
        countryCode: 'IR',
        city: 'Iran',
        ip: originIp.trim(),
        domain: generatedDomain,
        role: 'ENTRY',
        ssh: {
          username: originUser.trim() || 'root',
          authMethod: originAuthMethod,
          password: originAuthMethod === 'password' ? originSecret : undefined,
          privateKey: originAuthMethod === 'private_key' ? originSecret : undefined,
          port: Number(originPort) || 22
        },
        isExitEligible: false
      });

      if (createdServer?.id) {
        setSelectedEntryId(createdServer.id);
      } else {
        const newlyAdded = servers.find(s => s.ip === originIp.trim() || s.name === originName.trim());
        if (newlyAdded) {
          setSelectedEntryId(newlyAdded.id);
        }
      }

      setIsAddOriginOpen(false);
      setToast(
        language === 'fa' 
          ? `سرور مبدا «${originName}» با موفقیت اضافه و به عنوان رله ورودی تنظیم شد`
          : `Origin relay server "${originName}" provisioned successfully`
      );

      // Reset form
      setOriginName('');
      setOriginIp('');
      setOriginSecret('');
    } catch (err) {
      console.error(err);
      setToast('Failed to add origin server');
    } finally {
      setIsSubmittingOrigin(false);
    }
  };

  // Toggle exit server selection (multi-select)
  const toggleExitServer = (serverId: string) => {
    setSelectedExitIds(prev => {
      if (prev.includes(serverId)) {
        // Keep at least one selected if possible
        if (prev.length === 1) return prev;
        return prev.filter(id => id !== serverId);
      } else {
        return [...prev, serverId];
      }
    });
  };

  // Open Edit Tunnel modal and populate existing values
  const handleOpenEdit = (tunnel: TunnelNode) => {
    setEditingTunnel(tunnel);
    setEditName(tunnel.name);
    setEditEntryId(tunnel.entryServerId || (servers[0]?.id || ''));
    const initialExitIds = tunnel.exitServerIds && tunnel.exitServerIds.length > 0
      ? tunnel.exitServerIds
      : (tunnel.exitServerId ? [tunnel.exitServerId] : []);
    setEditExitIds(initialExitIds.length > 0 ? initialExitIds : (servers[0] ? [servers[0].id] : []));
    setEditType(tunnel.type);
    setEditStrategy(tunnel.multiExitStrategy || 'round-robin');
    setEditStatus(tunnel.status);
  };

  // Toggle exit server in edit mode
  const toggleEditExitServer = (serverId: string) => {
    if(liveServerDetected()){setEditExitIds([serverId]);return;}
    setEditExitIds(prev => {
      if (prev.includes(serverId)) {
        if (prev.length === 1) return prev;
        return prev.filter(id => id !== serverId);
      } else {
        return [...prev, serverId];
      }
    });
  };

  // Save changes to the tunnel
  const handleSaveEditTunnel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTunnel || !editName.trim() || !editEntryId || editExitIds.length === 0) return;

    const entryServer = servers.find(s => s.id === editEntryId);
    const exitServers = servers.filter(s => editExitIds.includes(s.id));
    const entryName = entryServer ? entryServer.name : 'Domestic Relay';
    const exitNames = exitServers.map(s => s.name);
    const bestLatency = Math.min(...exitServers.map(s => s.latencyMs || 42));

    setSavingEdit(true);
    try {
    await updateTunnel(editingTunnel.id, {
      name: editName.trim(),
      type: editType,
      status: editStatus,
      entryServerId: editEntryId,
      entryServerName: entryName,
      exitServerId: editExitIds[0],
      exitServerName: exitNames.join(', '),
      exitServerIds: editExitIds,
      exitServerNames: exitNames,
      multiExitStrategy: editStrategy,
      latencyMs: bestLatency
    });

    setEditingTunnel(null);
    setToast(
      language === 'fa'
        ? `مشخصات تانل «${editName}» با موفقیت ویرایش و ذخیره شد`
        : `Tunnel "${editName}" updated successfully`
    );
    } catch(error) {setToast(error instanceof Error?error.message:String(error));}
    finally {setSavingEdit(false);}
  };

  // Handle tunnel creation
  const handleCreateTunnel = async (e: React.FormEvent) => {
    e.preventDefault();
    if(liveServerDetected()) {
      if(creationBusy)return;
      if(selectedExitIds.length!==1||selectedExitIds[0]===selectedEntryId){setCreationError(language==='fa'?'فعلاً یک مقصد متفاوت از مبدا انتخاب کنید؛ ساخت چندخروجی هنوز تکمیل نشده است':'Select one exit different from the entry; multi-exit creation is not implemented yet');return;}
      if(!Object.keys(creationPorts).length){setCreationError(language==='fa'?'حداقل یک پروتکل نصب‌شده انتخاب کنید':'Select at least one installed protocol');return;}
      setCreationBusy(true);setCreationError('');
      try{
        const result=await liveRpc<{completed:boolean}>('createTunnel',[{id:creationId,name:tunnelName.trim(),type:tunnelType,entryServerId:selectedEntryId,exitServerId:selectedExitIds[0],ports:creationPorts,relayPort:creationRelayPort}]);
        if(!result.completed)throw Error('Tunnel creation was not completed');
        await reloadDomainData();setCreationId(newCreationId());setIsAddOpen(false);setTunnelName('');
        setToast(language==='fa'?'تانل روی دو سرور ساخته و سلامت آن تأیید شد':'Tunnel created and service health verified on both servers');
      }catch(error){
        setCreationError(error instanceof Error?error.message:String(error));
        try{setCreationStatus(await liveRpc<NonNullable<typeof creationStatus>>('getTunnelCreationStatus'));}catch{/* Keep the original creation error visible. */}
      }finally{setCreationBusy(false);}
      return;
    }
    if (!tunnelName.trim()) return;
    if (!selectedEntryId) return;
    if (selectedExitIds.length === 0) return;

    const entryServer = servers.find(s => s.id === selectedEntryId);
    const exitServers = servers.filter(s => selectedExitIds.includes(s.id));

    const entryName = entryServer ? entryServer.name : 'Domestic Relay';
    const exitNames = exitServers.map(s => s.name);
    const bestLatency = Math.min(...exitServers.map(s => s.latencyMs || 42));

    addTunnel({
      name: tunnelName.trim(),
      entryServerId: selectedEntryId,
      entryServerName: entryName,
      exitServerId: selectedExitIds[0],
      exitServerName: exitNames.join(', '),
      exitServerIds: selectedExitIds,
      exitServerNames: exitNames,
      multiExitStrategy: exitStrategy,
      type: tunnelType,
      status: 'healthy',
      latencyMs: bestLatency,
      jitterMs: 2.8,
      packetLossPercent: 0.1
    });

    setIsAddOpen(false);
    setToast(
      language === 'fa'
        ? `پل ارتباطی تانل «${tunnelName}» با ${exitServers.length} سرور خروجی برقرار شد`
        : `Tunnel bridge "${tunnelName}" established with ${exitServers.length} exit nodes`
    );

    // Reset tunnel form
    setTunnelName('');
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {await testTunnel(id);}
    catch(error) {setToast(error instanceof Error ? error.message : 'Tunnel check failed');}
    finally {setTestingId(null);}
  };

  // Eligible origin servers (prioritize ENTRY role or Iran)
  const entryCandidates = servers.length > 0 ? servers : [];
  // Eligible exit servers (exclude current selected entry if possible, prioritize foreign/exit)
  const exitCandidates = servers.filter(s => s.id !== selectedEntryId);
  const editExitCandidates=servers.filter(s=>s.id!==editEntryId);

  return (
    <div className="space-y-6">
      {/* Header with dual action buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Zap className="w-6 h-6 text-amber-400" />
            <span>
              {language === 'fa' ? 'تانل‌های رله و معکوس دو سروره' : 'Dual-Node Reverse Tunnels'}
            </span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {language === 'fa'
              ? 'برقراری تانل معکوس و مستقیم مالتی‌پلکس بین سرورهای مبدا (رله داخلی) و چندین سرور خروجی (VPS خارجی)'
              : 'Establish censorship-bypassing reverse multiplex tunnels between domestic relay hosts and foreign exit nodes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {/* Add Origin Server Button */}
          <button
            type="button"
            onClick={() => setIsAddOriginOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-bold transition-all shadow-sm"
          >
            <Server className="w-4 h-4 text-amber-400" />
            <span>
              {language === 'fa' ? 'افزودن سرور مبدا (رله)' : 'Add Origin Server'}
            </span>
          </button>

          {/* New Tunnel Bridge Button */}
          <button
            type="button"
            onClick={() => {
              // Ensure default entry is selected
              if (!selectedEntryId && servers.length > 0) {
                const defEntry = servers.find(s => s.role === 'ENTRY' || s.countryCode === 'IR') || servers[0];
                setSelectedEntryId(defEntry.id);
              }
              setIsAddOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>
              {language === 'fa' ? 'ایجاد تانل بریج' : 'New Tunnel Bridge'}
            </span>
          </button>
        </div>
      </div>

      {/* Tunnel Cards List */}
      <div className="space-y-4">
        {tunnels.map(tunnel => {
          const exitList = tunnel.exitServerNames && tunnel.exitServerNames.length > 0
            ? tunnel.exitServerNames
            : [tunnel.exitServerName];
          const isMultiExit = exitList.length > 1;

          return (
            <GlassCard key={tunnel.id} className="p-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                {/* Left Details */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-sm font-bold text-white font-mono">{tunnel.name}</h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 font-mono font-bold uppercase border border-amber-400/30">
                      {tunnel.type} Bridge
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#3BF282]/15 text-[#3BF282] font-mono font-bold uppercase border border-[#3BF282]/30">
                      {tunnel.status}
                    </span>
                    {isMultiExit && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 font-mono font-bold uppercase border border-sky-500/30 flex items-center gap-1">
                        <Layers className="w-3 h-3" />
                        {exitList.length} {language === 'fa' ? 'خروجی (لود بالانس)' : 'Exits (Multi-Balancing)'}
                      </span>
                    )}
                  </div>

                  {/* Node Routing Paths */}
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400 pt-1">
                    <div className="flex items-center gap-1.5 bg-black/40 px-2 py-0.5 rounded border border-white/5">
                      <span className="text-slate-500">{language === 'fa' ? 'مبدا:' : 'Entry:'}</span>
                      <strong className="text-amber-300">{tunnel.entryServerName}</strong>
                    </div>

                    <ArrowRight className="w-3.5 h-3.5 text-[#3BF282]" />

                    <div className="flex items-center gap-1.5 bg-black/40 px-2 py-0.5 rounded border border-white/5">
                      <span className="text-slate-500">{language === 'fa' ? 'مقصد/خروجی:' : 'Exit(s):'}</span>
                      {isMultiExit ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {exitList.map((ex, idx) => (
                            <span key={idx} className="px-1.5 py-0.5 rounded bg-white/10 text-emerald-300 font-bold text-[11px]">
                              {ex}
                            </span>
                          ))}
                          {tunnel.multiExitStrategy && (
                            <span className="text-[10px] text-sky-400 font-normal">
                              ({tunnel.multiExitStrategy})
                            </span>
                          )}
                        </div>
                      ) : (
                        <strong className="text-emerald-300">{tunnel.exitServerName}</strong>
                      )}
                    </div>
                  </div>
                </div>

                {/* Metrics */}
                <div className="flex items-center gap-5 text-xs font-mono">
                  <div>
                    <span className="text-slate-500 block text-[10px]">Tunnel Latency</span>
                    <span className="text-[#3BF282] font-bold">{tunnel.metricsAvailable === false ? '—' : `${tunnel.latencyMs} ms`}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Packet Loss</span>
                    <span className="text-slate-300">{tunnel.metricsAvailable === false ? '—' : `${tunnel.packetLossPercent}%`}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Jitter</span>
                    <span className="text-slate-300">{tunnel.metricsAvailable === false ? '—' : `${tunnel.jitterMs} ms`}</span>
                  </div>
                </div>

                {/* Controls */}
                <div className="flex items-center gap-2 self-end lg:self-center">
                  <button
                    type="button"
                    onClick={() => handleTest(tunnel.id)}
                    disabled={testingId === tunnel.id}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testingId === tunnel.id ? 'animate-spin text-[#3BF282]' : 'text-amber-400'}`} />
                    <span>{language === 'fa' ? 'بررسی اتصال' : 'Probe'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenEdit(tunnel)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 hover:text-white text-xs border border-sky-500/30 transition-colors font-medium"
                    title={language === 'fa' ? 'ویرایش تانل' : 'Edit Tunnel'}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{language === 'fa' ? 'ویرایش' : 'Edit'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {if(liveServerDetected())void inspectDependencies(tunnel.id);else setConfirmDeleteId(tunnel.id);}}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-500 hover:text-red-400 transition-colors"
                    title={language === 'fa' ? 'حذف تانل' : 'Tear Down Tunnel'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* 1. Add Origin Server Modal (در قسمت تانل اضافه کردن سرور مبدا) */}
      {/* ========================================================================= */}
      <Modal
        isOpen={isAddOriginOpen && !liveServerDetected()}
        onClose={() => setIsAddOriginOpen(false)}
        title={language === 'fa' ? 'افزودن سرور مبدا جدید (رله ورودی)' : 'Add New Origin Server (Entry Relay)'}
        maxWidth="md"
      >
        <form onSubmit={handleCreateOriginServer} className="space-y-4 text-xs">
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-slate-300 text-xs flex items-start gap-2.5">
            <Server className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white block mb-0.5">
                {language === 'fa' ? 'تعریف سرور مبدا (رله داخلی ایران)' : 'Domestic Origin Relay Node'}
              </strong>
              {language === 'fa' 
                ? 'این سرور به عنوان نقطه ورودی (Entry) ترافیک کلاینت‌ها عمل کرده و داده‌ها را با استفاده از تانل معکوس و بدون فیلتر به سرورهای مقصد ارسال می‌کند.'
                : 'This server acts as the local ingress gateway (Entry Relay), proxying client requests across multiplex tunnels to remote exit nodes.'}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">
              {language === 'fa' ? 'نام سرور مبدا' : 'Origin Server Name'}
            </label>
            <input
              type="text"
              value={originName}
              onChange={(e) => setOriginName(e.target.value)}
              placeholder="e.g. IR-Tehran-Asiatech or IR-MCI-Relay-01"
              className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-amber-400 focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">
              {language === 'fa' ? 'آدرس IP عمومی سرور مبدا' : 'Origin Public IP Address'}
            </label>
            <input
              type="text"
              value={originIp}
              onChange={(e) => setOriginIp(e.target.value)}
              placeholder="e.g. 91.92.241.102"
              className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-amber-400 focus:outline-none"
              required
            />
          </div>

          {/* SSH Configuration */}
          <div className="p-3 rounded-lg bg-black/40 border border-white/5 space-y-3">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              {language === 'fa' ? 'مشخصات اتصال SSH' : 'SSH Connection Details'}
            </span>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">SSH Port</label>
                <input
                  type="number"
                  value={originPort}
                  onChange={(e) => setOriginPort(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-amber-400 focus:outline-none text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">SSH User</label>
                <input
                  type="text"
                  value={originUser}
                  onChange={(e) => setOriginUser(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-amber-400 focus:outline-none text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                {language === 'fa' ? 'روش احراز هویت' : 'Auth Method'}
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setOriginAuthMethod('password')}
                  className={`flex-1 py-1.5 px-2 rounded-lg border text-xs font-mono transition-colors ${
                    originAuthMethod === 'password'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-300 font-bold'
                      : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  Password
                </button>
                <button
                  type="button"
                  onClick={() => setOriginAuthMethod('private_key')}
                  className={`flex-1 py-1.5 px-2 rounded-lg border text-xs font-mono transition-colors ${
                    originAuthMethod === 'private_key'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-300 font-bold'
                      : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  SSH Key
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                {originAuthMethod === 'password' ? 'Password' : 'Private Key (PEM/OpenSSH)'}
              </label>
              <input
                type={originAuthMethod === 'password' ? 'password' : 'text'}
                value={originSecret}
                onChange={(e) => setOriginSecret(e.target.value)}
                placeholder={originAuthMethod === 'password' ? '••••••••' : '-----BEGIN OPENSSH PRIVATE KEY-----'}
                className="w-full px-3 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-amber-400 focus:outline-none text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsAddOriginOpen(false)}
              className="px-3 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10"
            >
              {language === 'fa' ? 'انصراف' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSubmittingOrigin}
              className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 font-bold hover:bg-amber-300 flex items-center gap-1.5"
            >
              {isSubmittingOrigin ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              )}
              <span>{language === 'fa' ? 'ثبت و اتصال سرور مبدا' : 'Provision Origin Server'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* ========================================================================= */}
      {/* 2. Establish Tunnel Bridge Modal (مبدا و مقصد سلکتیو + خروجی چند سروره) */}
      {/* ========================================================================= */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => {if(!creationBusy)setIsAddOpen(false);}}
        title={language === 'fa' ? 'راه‌اندازی تانل بریج (اتصال مبدا به مقاصد)' : 'Establish Dual-Node Relay Tunnel'}
        maxWidth="lg"
      >
        <form onSubmit={handleCreateTunnel} className="space-y-4 text-xs">
          {/* Tunnel Name & Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نام تانل' : 'Tunnel Name'}
              </label>
              <input
                type="text"
                value={tunnelName}
                onChange={(e) => setTunnelName(e.target.value)}
                placeholder="e.g. Tehran-Relay-To-MultiExit"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نوع ساختار تانل' : 'Tunnel Architecture'}
              </label>
              <select
                value={tunnelType}
                onChange={(e) => setTunnelType(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white focus:border-[#3BF282] focus:outline-none"
              >
                <option value="reverse">
                  {language === 'fa' ? 'معکوس TLS (پیشنهادی برای دورزدن فیلترینگ)' : 'Reverse Multiplex (Recommended for Filtered Firewalls)'}
                </option>
                <option value="standard">
                  {language === 'fa' ? 'مستقیم مالتی‌پلکس (Direct Multi-Plex)' : 'Direct Multi-Plex Bridge'}
                </option>
              </select>
            </div>
          </div>

          {/* ------------------------------------------------------------- */}
          {/* Selective Origin Server (سرور مبدا به صورت انتخابی) */}
          {/* ------------------------------------------------------------- */}
          <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Server className="w-4 h-4 text-amber-400" />
                <label className="font-bold text-white text-xs">
                  {language === 'fa' ? 'سرور مبدا (رله ورودی / Entry Relay)' : 'Origin Server (Entry Relay Host)'}
                </label>
                <span className="text-[10px] px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-mono font-semibold">
                  مبدا
                </span>
              </div>

              {/* Quick shortcut to add new origin server */}
              <button
                type="button"
                onClick={() => {
                  setIsAddOpen(false);
                  setIsAddOriginOpen(true);
                }}
                className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1 hover:underline"
              >
                <Plus className="w-3 h-3 stroke-[3]" />
                <span>{language === 'fa' ? '+ افزودن سرور مبدا جدید' : '+ Add New Origin'}</span>
              </button>
            </div>

            {/* Selective dropdown for Origin Server */}
            <select
              value={selectedEntryId}
              onChange={(e) => setSelectedEntryId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/15 text-white font-mono focus:border-amber-400 focus:outline-none"
              required
            >
              {entryCandidates.map(srv => (
                <option key={srv.id} value={srv.id}>
                  [{srv.countryCode}] {srv.name} — IP: {srv.ip} {srv.role ? `[${srv.role}]` : ''}
                </option>
              ))}
            </select>

            {/* Preview of chosen origin node */}
            {(() => {
              const curEntry = servers.find(s => s.id === selectedEntryId);
              if (!curEntry) return null;
              return (
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 bg-white/5 p-2 rounded-lg border border-white/5">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    <span className="text-white font-bold">{curEntry.name}</span>
                    <span className="text-slate-400">({curEntry.ip})</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span>Role: <strong className="text-amber-400">{curEntry.role}</strong></span>
                    <span>Ping: <strong className="text-[#3BF282]">{curEntry.latencyMs}ms</strong></span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* ------------------------------------------------------------- */}
          {/* Multi-Server Exit / Destination (مقصد با انتخاب چند سرور) */}
          {/* ------------------------------------------------------------- */}
          <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <Globe2 className="w-4 h-4 text-[#3BF282]" />
                <label className="font-bold text-white text-xs">
                  {language === 'fa' 
                    ? 'سرورهای مقصد / خروجی (انتخاب چند سرور / Multi-Exit Selection)' 
                    : 'Exit Servers / Egress Nodes (Multi-Select Supported)'}
                </label>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-[#3BF282] font-semibold bg-[#3BF282]/10 px-2 py-0.5 rounded border border-[#3BF282]/20">
                  {selectedExitIds.length} {language === 'fa' ? 'سرور انتخاب شده' : 'selected'}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    const allExitIds = exitCandidates.map(s => s.id);
                    setSelectedExitIds(allExitIds);
                  }}
                  className="text-[10px] text-slate-400 hover:text-white underline font-mono"
                >
                  {language === 'fa' ? 'انتخاب همه' : 'Select All'}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-400">
              {language === 'fa'
                ? 'یک یا چند سرور خارج از کشور را برای خروج ترافیک و توزیع بار (Load-Balancing / Failover) علامت بزنید:'
                : 'Check one or more foreign exit servers to route traffic with auto-balancing or failover redundancy:'}
            </p>

            {/* Grid of Exit Server Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {exitCandidates.map(srv => {
                const isSelected = selectedExitIds.includes(srv.id);
                return (
                  <div
                    key={srv.id}
                    onClick={() => toggleExitServer(srv.id)}
                    className={`p-2.5 rounded-lg border cursor-pointer transition-all flex items-center justify-between select-none ${
                      isSelected
                        ? 'bg-[#3BF282]/15 border-[#3BF282] text-white shadow-sm'
                        : 'bg-black/30 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                        isSelected 
                          ? 'bg-[#3BF282] border-[#3BF282] text-slate-950' 
                          : 'border-white/20 bg-transparent'
                      }`}>
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] px-1 rounded bg-white/10 font-bold">
                            {srv.countryCode}
                          </span>
                          <span className="font-bold text-xs truncate">{srv.name}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                          {srv.ip}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 text-[10px] font-mono">
                      <span className="text-[#3BF282] font-semibold">{srv.latencyMs || 40}ms</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Multi-Exit Distribution Strategy (shown when > 1 exit servers selected) */}
            {selectedExitIds.length > 1 && (
              <div className="pt-2 border-t border-white/5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-semibold text-slate-300 text-[11px] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-sky-400" />
                    {language === 'fa' ? 'استراتژی توزیع خروجی چندگانه:' : 'Multi-Exit Routing Strategy:'}
                  </span>
                  <span className="text-[10px] font-mono text-sky-400">
                    {exitStrategy.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => setExitStrategy('round-robin')}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      exitStrategy === 'round-robin'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-bold'
                        : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="font-bold">{language === 'fa' ? 'چرخشی متوازن' : 'Round-Robin'}</div>
                    <div className="text-[9px] text-slate-400 font-normal mt-0.5">
                      {language === 'fa' ? 'تقسیم یکنواخت درخواست‌ها' : 'Even distribution'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExitStrategy('failover')}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      exitStrategy === 'failover'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-bold'
                        : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="font-bold">{language === 'fa' ? 'پشتیبان خودکار' : 'Failover'}</div>
                    <div className="text-[9px] text-slate-400 font-normal mt-0.5">
                      {language === 'fa' ? 'سوییچ در صورت قطعی' : 'Primary + Redundancy'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExitStrategy('least-ping')}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      exitStrategy === 'least-ping'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-bold'
                        : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="font-bold">{language === 'fa' ? 'کمترین پینگ' : 'Lowest Ping'}</div>
                    <div className="text-[9px] text-slate-400 font-normal mt-0.5">
                      {language === 'fa' ? 'مسیردهی به سریع‌ترین سرور' : 'Route to fastest node'}
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>

          {liveServerDetected()&&<div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3">
            <label className="block font-semibold text-slate-300">{language==='fa'?'پورت اتصال بین سرورها':'Server relay port'}
              <input type="number" min={1024} max={65535} value={creationRelayPort} disabled={creationBusy} onChange={event=>setCreationRelayPort(Number(event.target.value))} className="w-full mt-1 px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono"/>
            </label>
            <div className="font-semibold text-slate-300">{language==='fa'?'پروتکل‌های نصب‌شده و پورت ورودی تانل':'Installed protocols and tunnel entry ports'}</div>
            {creationTargets.map(target=><div key={target.tag} className="flex items-center gap-3">
              <label className="flex-1 flex items-center gap-2 font-mono"><input type="checkbox" disabled={creationBusy} checked={target.tag in creationPorts} onChange={event=>setCreationPorts(previous=>{const next={...previous};if(event.target.checked)next[target.tag]=target.tag==='wireguard'?51823:Math.min(target.port+10000,65535);else delete next[target.tag];return next;})}/>{target.tag} → {target.port}</label>
              {target.tag in creationPorts&&<input aria-label={`${target.tag} entry port`} type="number" min={1} max={65535} disabled={creationBusy} value={creationPorts[target.tag]} onChange={event=>setCreationPorts(previous=>({...previous,[target.tag]:Number(event.target.value)}))} className="w-24 px-2 py-1 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono"/>}
            </div>)}
            {creationError&&<p role="alert" className="text-red-300">{creationError}</p>}
            {creationBusy&&<p role="status" className="text-[#3BF282]">{language==='fa'?'در حال بررسی و اجرای عملیات روی سرورها…':'Checking and applying changes on the servers…'}</p>}
            {creationStatus&&['running','cancelling'].includes(creationStatus.phase)&&<div className="space-y-2">
              <p>{creationStatus.name}: {creationStatus.completedSteps}/{creationStatus.totalSteps}</p>
              <div className="flex gap-2">
                {creationStatus.phase==='running'&&<button type="button" disabled={creationBusy} onClick={()=>recoverCreation(false)} className="px-3 py-2 rounded-lg bg-[#3BF282] text-slate-950">{language==='fa'?'ادامه عملیات':'Resume operation'}</button>}
                <button type="button" disabled={creationBusy} onClick={()=>recoverCreation(true)} className="px-3 py-2 rounded-lg bg-white/10">{language==='fa'?'لغو و بازیابی':'Cancel and recover'}</button>
              </div>
            </div>}
          </div>}
          {/* Buttons */}
          <div className="flex items-center justify-between pt-3 border-t border-white/10">
            <span className="text-[11px] text-slate-400">
              {selectedExitIds.length === 0 && (
                <span className="text-amber-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {language === 'fa' ? 'لطفاً حداقل یک سرور مقصد انتخاب کنید.' : 'Select at least one exit server.'}
                </span>
              )}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-3 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10"
              >
                {language === 'fa' ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={creationBusy || selectedExitIds.length === 0 || !tunnelName.trim() || (!!creationStatus&&['running','cancelling'].includes(creationStatus.phase))}
                className="px-4 py-2 rounded-lg bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f] disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>
                  {language === 'fa' ? 'راه‌اندازی تانل با خروجی‌های انتخابی' : 'Establish Multi-Exit Tunnel'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* ========================================================================= */}
      {/* 3. Edit Tunnel Bridge Modal (ویرایش تانل بریج) */}
      {/* ========================================================================= */}
      <Modal
        isOpen={!!editingTunnel}
        onClose={() => setEditingTunnel(null)}
        title={language === 'fa' ? `ویرایش تانل رله: ${editingTunnel?.name}` : `Edit Relay Tunnel: ${editingTunnel?.name}`}
        maxWidth="lg"
      >
        <form onSubmit={handleSaveEditTunnel} className="space-y-4 text-xs">
          {/* Tunnel Name, Type & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نام تانل' : 'Tunnel Name'}
              </label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="e.g. Tehran-Relay-To-MultiExit"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-sky-400 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نوع ساختار تانل' : 'Tunnel Architecture'}
              </label>
              <select
                value={editType}
                onChange={(e) => setEditType(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white focus:border-sky-400 focus:outline-none"
              >
                <option value="reverse">
                  {language === 'fa' ? 'معکوس TLS (Reverse Multiplex)' : 'Reverse Multiplex Bridge'}
                </option>
                <option value="standard">
                  {language === 'fa' ? 'مستقیم مالتی‌پلکس (Direct Multi-Plex)' : 'Direct Multi-Plex Bridge'}
                </option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'وضعیت عملیاتی' : 'Operational Status'}
              </label>
              <select
                disabled={liveServerDetected() || savingEdit}
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white focus:border-sky-400 focus:outline-none"
              >
                <option value="healthy">{language === 'fa' ? 'فعال و سالم (Healthy)' : 'Healthy'}</option>
                <option value="degraded">{language === 'fa' ? 'افت کیفیت (Degraded)' : 'Degraded'}</option>
                <option value="down">{language === 'fa' ? 'غیرفعال / قطع (Down)' : 'Down'}</option>
              </select>
            </div>
          </div>

          {/* ------------------------------------------------------------- */}
          {/* Selective Origin Server in Edit Mode */}
          {/* ------------------------------------------------------------- */}
          <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Server className="w-4 h-4 text-amber-400" />
                <label className="font-bold text-white text-xs">
                  {language === 'fa' ? 'سرور مبدا (رله ورودی / Entry Relay)' : 'Origin Server (Entry Relay Host)'}
                </label>
                <span className="text-[10px] px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-mono font-semibold">
                  مبدا
                </span>
              </div>
            </div>

            {/* Selective dropdown for Origin Server */}
            <select
              disabled={liveServerDetected() || savingEdit}
              value={editEntryId}
              onChange={(e) => setEditEntryId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/15 text-white font-mono focus:border-amber-400 focus:outline-none"
              required
            >
              {entryCandidates.map(srv => (
                <option key={srv.id} value={srv.id}>
                  [{srv.countryCode}] {srv.name} — IP: {srv.ip} {srv.role ? `[${srv.role}]` : ''}
                </option>
              ))}
            </select>

            {/* Preview of chosen origin node */}
            {(() => {
              const curEntry = servers.find(s => s.id === editEntryId);
              if (!curEntry) return null;
              return (
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 bg-white/5 p-2 rounded-lg border border-white/5">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    <span className="text-white font-bold">{curEntry.name}</span>
                    <span className="text-slate-400">({curEntry.ip})</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span>Role: <strong className="text-amber-400">{curEntry.role}</strong></span>
                    <span>Ping: <strong className="text-[#3BF282]">{curEntry.latencyMs}ms</strong></span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* ------------------------------------------------------------- */}
          {/* Multi-Server Exit / Destination in Edit Mode */}
          {/* ------------------------------------------------------------- */}
          <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <Globe2 className="w-4 h-4 text-sky-400" />
                <label className="font-bold text-white text-xs">
                  {language === 'fa' 
                    ? 'سرورهای مقصد / خروجی (انتخاب چند سرور)' 
                    : 'Exit Servers / Egress Nodes (Multi-Select Supported)'}
                </label>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-sky-400 font-semibold bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20">
                  {editExitIds.length} {language === 'fa' ? 'سرور انتخاب شده' : 'selected'}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    const allExitIds = editExitCandidates.map(s => s.id);
                    setEditExitIds(allExitIds);
                  }}
                  className="text-[10px] text-slate-400 hover:text-white underline font-mono"
                >
                  {language === 'fa' ? 'انتخاب همه' : 'Select All'}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-400">
              {language === 'fa'
                ? 'سرورهای مقصد را علامت بزنید یا از حالت انتخاب خارج کنید:'
                : 'Select or deselect foreign egress endpoints for this tunnel bridge:'}
            </p>

            {/* Grid of Exit Server Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {editExitCandidates.map(srv => {
                const isSelected = editExitIds.includes(srv.id);
                return (
                  <div
                    key={srv.id}
                    onClick={() => toggleEditExitServer(srv.id)}
                    className={`p-2.5 rounded-lg border cursor-pointer transition-all flex items-center justify-between select-none ${
                      isSelected
                        ? 'bg-sky-500/15 border-sky-400 text-white shadow-sm'
                        : 'bg-black/30 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                        isSelected 
                          ? 'bg-sky-400 border-sky-400 text-slate-950' 
                          : 'border-white/20 bg-transparent'
                      }`}>
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] px-1 rounded bg-white/10 font-bold">
                            {srv.countryCode}
                          </span>
                          <span className="font-bold text-xs truncate">{srv.name}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                          {srv.ip}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 text-[10px] font-mono">
                      <span className="text-sky-300 font-semibold">{srv.latencyMs || 40}ms</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Multi-Exit Distribution Strategy (shown when > 1 exit servers selected) */}
            {editExitIds.length > 1 && (
              <div className="pt-2 border-t border-white/5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-semibold text-slate-300 text-[11px] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-sky-400" />
                    {language === 'fa' ? 'استراتژی توزیع خروجی چندگانه:' : 'Multi-Exit Routing Strategy:'}
                  </span>
                  <span className="text-[10px] font-mono text-sky-400">
                    {editStrategy.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => setEditStrategy('round-robin')}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      editStrategy === 'round-robin'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-bold'
                        : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="font-bold">{language === 'fa' ? 'چرخشی متوازن' : 'Round-Robin'}</div>
                    <div className="text-[9px] text-slate-400 font-normal mt-0.5">
                      {language === 'fa' ? 'تقسیم یکنواخت درخواست‌ها' : 'Even distribution'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditStrategy('failover')}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      editStrategy === 'failover'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-bold'
                        : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="font-bold">{language === 'fa' ? 'پشتیبان خودکار' : 'Failover'}</div>
                    <div className="text-[9px] text-slate-400 font-normal mt-0.5">
                      {language === 'fa' ? 'سوییچ در صورت قطعی' : 'Primary + Redundancy'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditStrategy('least-ping')}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      editStrategy === 'least-ping'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-bold'
                        : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="font-bold">{language === 'fa' ? 'کمترین پینگ' : 'Lowest Ping'}</div>
                    <div className="text-[9px] text-slate-400 font-normal mt-0.5">
                      {language === 'fa' ? 'مسیردهی به سریع‌ترین سرور' : 'Route to fastest node'}
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Buttons */}
          <div className="flex items-center justify-between pt-3 border-t border-white/10">
            <span className="text-[11px] text-slate-400">
              {editExitIds.length === 0 && (
                <span className="text-amber-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {language === 'fa' ? 'حداقل یک سرور مقصد باید انتخاب شود.' : 'Select at least one exit server.'}
                </span>
              )}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingTunnel(null)}
                className="px-3 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10"
              >
                {language === 'fa' ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={savingEdit || editExitIds.length === 0 || !editName.trim()}
                className="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 font-bold hover:bg-sky-400 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>
                  {language === 'fa' ? 'ذخیره تغییرات تانل' : 'Save Changes'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <Modal isOpen={!!dependencyId} onClose={()=>setDependencyId(null)} title={language==='fa'?'وابستگی‌های تانل':'Tunnel dependencies'}>
        {dependencyBusy && <p role="status">{language==='fa'?'بررسی هر دو سرور…':'Checking both servers…'}</p>}
        {dependencyError && <p role="alert" className="text-red-400">{dependencyError}</p>}
        {dependencyResult && <div className="space-y-3 text-sm">
          <p>{language==='fa'?'سرورهای بررسی‌شده: ':'Checked nodes: '}{dependencyResult.checkedNodes.join(', ')}</p>
          {dependencyResult.dependencies.length ? <ul className="space-y-2">{dependencyResult.dependencies.map((item,index)=><li key={index} className="p-2 rounded border border-white/10"><strong>{item.name}</strong><span className="block text-xs text-slate-400">{item.nodeId} · {item.kind} · {item.id}</span></li>)}</ul> : <p>{language==='fa'?'وابستگی ثبت‌شده‌ای پیدا نشد.':'No registered dependencies found.'}</p>}
          <p className="text-amber-400">{language==='fa'?'حذف اتصال کاربران این تانل را قطع می‌کند. ابتدا وابستگی‌های ثبت‌شده را به مسیر مستقیم یا تانل دیگری منتقل کنید.':'Removal disconnects users of this tunnel. Move registered dependencies to direct routes or another tunnel first.'}</p>
          <button type="button" disabled={dependencyBusy || dependencyResult.dependencies.length>0} onClick={()=>{setConfirmDeleteId(dependencyId);setDependencyId(null);}} className="text-red-400 disabled:opacity-40">{language==='fa'?'ادامه برای تأیید حذف':'Continue to removal confirmation'}</button>
        </div>}
        <button type="button" disabled={dependencyBusy} onClick={()=>{if(dependencyId)void inspectDependencies(dependencyId);}} className="mt-4 text-sm text-[#3BF282]">{language==='fa'?'بررسی مجدد':'Retry inspection'}</button>
      </Modal>
      <AddLocationServerModal
        isOpen={isAddOriginOpen && liveServerDetected()}
        onClose={() => setIsAddOriginOpen(false)}
        isRtl={language === 'fa'}
        onRegistered={async () => {
          await reloadDomainData();
          setToast(language === 'fa' ? 'نود متصل ثبت و فهرست سرورها به‌روز شد' : 'Connected node registered and server inventory refreshed');
        }}
      />
      <ConfirmDialog
        isOpen={!!confirmDeleteId}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={async () => {
          if (confirmDeleteId) await removeTunnel(confirmDeleteId);
        }}
        title={language === 'fa' ? 'حذف و قطع تانل رله' : 'Tear Down Relay Tunnel'}
        message={
          language === 'fa'
            ? 'آیا از متوقف‌سازی و حذف این پل تانل مطمئن هستید؟ ارتباط کلاینت‌هایی که از این رله استفاده می‌کنند قطع خواهد شد.'
            : 'Are you sure you want to terminate this reverse tunnel bridge? Domestic clients connecting via this relay will be disconnected.'
        }
        confirmLabel={language === 'fa' ? 'قطع و حذف تانل' : 'Terminate Tunnel'}
        isDestructive={true}
      />
    </div>
  );
};

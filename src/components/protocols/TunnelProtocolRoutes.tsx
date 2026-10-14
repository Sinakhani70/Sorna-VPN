import React,{useEffect,useState} from 'react';
import {apiService} from '../../services/apiService';
import {liveRpc} from '../../services/liveRpc';
import {TunnelNode} from '../../types';
import {ConnectionProfile,TunnelProtocolKind,protocolTunnels,tunnelProtocolPorts,tunnelReady,connectionExports} from '../../services/tunnelProtocolProfiles';
import {wireguardFilename} from '../../services/profileExport';
import {ProfileQr} from '../common/ProfileQr';

export function TunnelProtocolRoutes({kind,language}:{kind:TunnelProtocolKind;language:'fa'|'en';key?:string}){
  const fa=language==='fa';
  const [tunnels,setTunnels]=useState<TunnelNode[]>([]);
  const [clients,setClients]=useState<{id:string;name:string;status:string}[]>([]);
  const [route,setRoute]=useState('');const [client,setClient]=useState('');
  const [exports,setExports]=useState<ReturnType<typeof connectionExports>>([]);
  const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  useEffect(()=>{
    if(kind!=='hysteria2')return;
    let active=true;
    void liveRpc<string>('getHysteriaTunnel').then(value=>{if(active)setRoute(value);}).catch(e=>{if(active)setError(String(e));});
    return()=>{active=false;};
  },[kind]);
  useEffect(()=>{
    let active=true;let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try{
        const [routes,accounts]=await Promise.all([apiService.getTunnels(),liveRpc<typeof clients>('getClients')]);
        if(active){setTunnels(routes);setClients(accounts.filter(account=>account.status==='ACTIVE'));setError('');}
      }catch(e){if(active){setTunnels([]);setExports([]);setError(e instanceof Error?e.message:String(e));}}
      finally{if(active)timer=setTimeout(refresh,20000);}
    }
    void refresh();return()=>{active=false;clearTimeout(timer);};
  },[]);
  const compatible=protocolTunnels(tunnels,kind);
  const selected=compatible.find(tunnel=>tunnel.id===route);
  const ready=!route||!!selected&&tunnelReady(selected);
  useEffect(()=>{setExports([]);},[route,client,kind,ready]);
  async function load(){
    setBusy(true);setExports([]);setError('');
    try{
      if(route){const fresh=(await apiService.getTunnels()).find(tunnel=>tunnel.id===route);if(!fresh||!tunnelReady(fresh))throw Error(fa?'تانل برقرار نیست':'Tunnel is unavailable');}
      const bundle=await liveRpc<{profiles:ConnectionProfile[]}>('getClientProfileBundle',[client]);
      const values=connectionExports(bundle.profiles,kind,route);
      if(!values.length)throw Error(fa?'این حساب برای مسیر انتخاب‌شده کانفیگ فعال ندارد':'This account has no active profile for the selected route');
      setExports(values);
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }
  async function saveDefault(){
    setBusy(true);setError('');setSaved(false);
    try{await liveRpc('setHysteriaTunnel',[route]);setSaved(true);}
    catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setBusy(false);}
  }
  function download(value:string){
    const url=URL.createObjectURL(new Blob([value],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=wireguardFilename('sorna',client);a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
    <h2 className="font-bold text-white">{fa?'مسیر اتصال مستقیم یا تانل':'Direct or tunnel connection'} — {kind==='xray'?'Xray':kind==='hysteria2'?'Hysteria2':'WireGuard'}</h2>
    <div className="flex flex-wrap gap-3">
      <label className="text-xs text-slate-300">{fa?'مسیر اتصال':'Connection route'}<select aria-label="Connection route" value={route} disabled={busy} onChange={event=>setRoute(event.target.value)} className="block mt-1 bg-slate-950 border border-white/10 rounded-lg p-2">
        <option value="">{fa?'اتصال مستقیم':'Direct connection'}</option>
        {compatible.map(tunnel=><option key={tunnel.id} value={tunnel.id} disabled={!tunnelReady(tunnel)}>{tunnel.name} · {tunnel.type} · {tunnelReady(tunnel)?(fa?'برقرار':'Connected'):(fa?'قطع':'Unavailable')}</option>)}
      </select></label>
      <label className="text-xs text-slate-300">{fa?'حساب کاربر':'Subscriber'}<select aria-label="Subscriber" value={client} disabled={busy} onChange={event=>setClient(event.target.value)} className="block mt-1 bg-slate-950 border border-white/10 rounded-lg p-2"><option value="">{fa?'انتخاب حساب':'Select account'}</option>{clients.map(account=><option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
      <button type="button" disabled={busy||!client||!ready} onClick={()=>void load()} className="self-end rounded-lg bg-[#3BF282] text-slate-950 p-2 text-xs font-bold disabled:opacity-40">{busy?'…':fa?'دریافت کانفیگ و QR':'Get configuration & QR'}</button>
      {kind==='hysteria2'&&<button type="button" disabled={busy||!ready} onClick={()=>void saveDefault()} className="self-end rounded-lg border border-white/10 p-2 text-xs text-white disabled:opacity-40">{fa?'ذخیره مسیر پیش‌فرض':'Save default route'}</button>}
    </div>
    {selected&&<p className="text-xs text-slate-300">{selected.entryServerName||selected.entryServerId} → {selected.exitServerName||selected.exitServerId} · {tunnelProtocolPorts(selected,kind).map(([protocol,port])=>`${protocol}: ${port}`).join(' · ')}</p>}
    {!compatible.length&&<p className="text-xs text-slate-400">{fa?'تانل ثبت‌شده‌ای برای این پروتکل موجود نیست.':'No registered tunnel forwards this protocol.'}</p>}
    {saved&&<p role="status" className="text-xs text-[#3BF282]">{fa?'مسیر پیش‌فرض ذخیره شد':'Default route saved'}</p>}
    {error&&<p role="alert" className="text-xs text-amber-300">{error}</p>}
    {exports.map((profile,index)=><div key={index} className="space-y-2 border-t border-white/10 pt-3"><p className="text-xs text-slate-300">{profile.label}</p><div className="bg-white rounded-xl p-2 w-fit"><ProfileQr value={profile.value}/></div><div className="flex gap-3"><button type="button" className="text-xs text-[#3BF282]" onClick={()=>void navigator.clipboard.writeText(profile.value).catch(e=>setError(String(e)))}>{fa?'کپی کانفیگ':'Copy configuration'}</button>{profile.file&&<button type="button" className="text-xs text-[#3BF282]" onClick={()=>download(profile.value)}>{fa?'دانلود فایل conf':'Download .conf'}</button>}</div></div>)}
  </div>;
}

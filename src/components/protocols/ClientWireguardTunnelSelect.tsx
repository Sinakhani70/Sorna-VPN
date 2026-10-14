import React from 'react';
import { TunnelNode } from '../../types';
import { protocolTunnels, tunnelReady } from '../../services/tunnelProtocolProfiles';
export function ClientWireguardTunnelSelect({value,onChange,tunnels,serverIds,language}:{value:string;onChange:(value:string)=>void;tunnels:TunnelNode[];serverIds:string[];language:string}){
 const ready=protocolTunnels(tunnels,'wireguard').filter(tunnelReady);
 const selectedPresent=ready.some(tunnel=>tunnel.id===value);
 return <div className="space-y-1">
  <label className="block font-semibold text-slate-300">{language==='fa'?'سرور تانل متصل / مسیر WireGuard':'Connected Tunnel Server / WireGuard Route'}</label>
  <select aria-label="WireGuard Connection Route" value={value} onChange={event=>onChange(event.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white focus:border-purple-400 focus:outline-none">
   <option value="">{language==='fa'?'مستقیم به سرور حساب':'Direct to account server'}</option>
   {value&&!selectedPresent&&<option value={value} disabled>{value} — {language==='fa'?'تانل در دسترس نیست':'Tunnel unavailable'}</option>}
   {ready.map(tunnel=><option key={tunnel.id} value={tunnel.id} disabled={!serverIds.includes(tunnel.exitServerId)}>{tunnel.name} — {tunnel.entryServerName} → {tunnel.exitServerName} · UDP {tunnel.ports?.wireguard}{!serverIds.includes(tunnel.exitServerId)?' (different account server)':''}</option>)}
  </select>
  <p className="text-[10px] text-slate-400">{ready.length?(language==='fa'?'فایل و QR از ورودی تانل انتخاب‌شده استفاده می‌کنند.':'The file and QR use the selected tunnel entry.'):(language==='fa'?'تانل متصل با پورت WireGuard یافت نشد.':'No connected tunnel forwarding WireGuard was found.')}</p>
 </div>;
}

import {TunnelNode} from '../types';
import {checkedWireguardProfile} from './profileExport';
export type TunnelProtocolKind='wireguard'|'xray'|'hysteria2';
export interface ConnectionProfile {
  serverId:string; serverHost:string; tunnelId?:string;
  links:{tag?:string;id?:string;uri:string}[]; wireguardConfig?:string;
}
export function tunnelProtocolPorts(tunnel:TunnelNode,kind:TunnelProtocolKind){
  return Object.entries(tunnel.ports||{}).filter(([tag,port])=>{
    if(!Number.isInteger(port)||port<1||port>65535)return false;
    if(kind==='wireguard')return tag==='wireguard';
    if(kind==='hysteria2')return tag==='hysteria2';
    if(tag==='wireguard'||tag==='ssh-direct'||tag==='ssh-tls')return false;
    const declared=tunnel.protocolTypes?.[tag];
    return declared!==undefined?['vless','trojan','vmess','shadowsocks'].includes(declared):['vless-reality','vless-ws-tls','trojan-tls','shadowsocks-2022'].includes(tag);
  });
}
export function protocolTunnels(tunnels:TunnelNode[],kind:TunnelProtocolKind){
  return tunnels.filter(tunnel=>tunnelProtocolPorts(tunnel,kind).length>0);
}
export function tunnelReady(tunnel:TunnelNode){
  return tunnel.status==='healthy'&&tunnel.reconnectState==='connected'&&tunnel.serviceHealth?.entry===true&&tunnel.serviceHealth?.exit===true;
}
export function connectionExports(profiles:ConnectionProfile[],kind:TunnelProtocolKind,tunnelId:string){
  return profiles.filter(profile=>tunnelId?profile.tunnelId===tunnelId:!profile.tunnelId).flatMap(profile=>{
    if(kind==='wireguard')return profile.wireguardConfig?[{label:profile.serverHost,value:checkedWireguardProfile(profile.wireguardConfig),file:true}]:[];
    return (profile.links||[]).filter(link=>kind==='hysteria2'?/^hysteria2:\/\//.test(link.uri):/^(vless|trojan|vmess|ss):\/\//.test(link.uri)).map(link=>({label:link.tag||link.id||profile.serverHost,value:link.uri,file:false}));
  });
}

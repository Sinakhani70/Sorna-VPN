import type { InstallationDraft, GlobalDnsSettings } from '../types';
import type { SSHTestResult } from './apiService';
export interface ProvisionEvent {jobId:string;id:string;title:string;status:'waiting'|'running'|'completed'|'warning'|'failed';serverTarget:string;message?:string;}
export interface DesktopBridge {
  product:'installer'|'management';
  login(input:{target:unknown;username:string;password:string}):Promise<void>;
  logout():Promise<void>;
  connectionInfo():Promise<any>;
  openManagement():Promise<void>;
  openWebPanel(url?:string):Promise<void>;
  copy?(text:string):Promise<boolean>;
  onSessionExpired(callback:()=>void):()=>void;
  testSSH(target:unknown):Promise<SSHTestResult>;
  freeDomain(input:string|{ip:string;provider?:'sslip.io'|'nip.io'|'traefik.me'|'a-i.sh'|'duckdns'|'dynu';domain?:string;token?:string;username?:string;password?:string}):Promise<{hostname:string;dnsStatus:string;certificateStatus:string}>;
  plan(draft:unknown):Promise<{ok:boolean;ports?:Record<string,number>;error?:string}>;
  install(draft:unknown):Promise<{jobId:string}>;
  status():Promise<{jobId:string;status:string;events:ProvisionEvent[]}|null>;
  rpc(method:string,args:unknown[]):Promise<any>;
  localInfo():Promise<{installPath:string;autoStart:boolean}>;
  localOptions(options:{autoStart:boolean;createShortcut:boolean}):Promise<{success:boolean}>;
  resetServerLocks?(target:unknown):Promise<{success:boolean;message?:string}>;
  onProgress(callback:(event:ProvisionEvent)=>void):()=>void;
}
declare global {interface Window {sornaDesktop?:DesktopBridge;}}
export const desktopBridge=()=>typeof window!=='undefined'?window.sornaDesktop:undefined;
export const provisionPayload=(draft:InstallationDraft,dns:GlobalDnsSettings)=>({...draft,dns});
export function effectivePorts(draft:InstallationDraft){
  const used=new Set([draft.mainServer.sshPort,draft.webPanel.port,8091,8093]);
  const defaults:Record<string,number>={'vless-reality':draft.preferredRealityPort||443,'vless-ws-tls':8443,'trojan-tls':2053,'wireguard':51820,'ssh-direct':2222,'ssh-tls':4443,'shadowsocks-2022':8388,'hysteria2':8444};
  const protocols=[...draft.selectedProtocolIds];if(protocols.includes('ssh-tls')&&!protocols.includes('ssh-direct'))protocols.push('ssh-direct');
  return Object.fromEntries(protocols.map(id=>{let port=defaults[id];while(used.has(port))port++;used.add(port);return [id,port];}));
}

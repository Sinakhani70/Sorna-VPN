import {desktopBridge} from './desktopProvisioning';
import {webRpcResponse} from './webRpc';

export type TrafficPeriod='1h'|'24h'|'7d'|'30d';
export interface TrafficVolume {uploadBytes:number;downloadBytes:number;wireguardBytes:number;}
export interface TrafficAnalytics {
  period:TrafficPeriod;bucketSeconds:number;startedAt:string|null;measuredAt:string;
  historyAvailable:boolean;complete:boolean;totals:TrafficVolume;peakObservedMbps:number|null;
  hours:Array<TrafficVolume & {at:number;lastSampleAt:string;missingProtocols:string[]}>;
  daily:Array<TrafficVolume & {day:string}>;
  unattributedBytes:number;directionalScope:string;scope:string;
}
export async function readTrafficAnalytics(period:TrafficPeriod):Promise<TrafficAnalytics>{
  const bridge=desktopBridge();
  let value;
  if(bridge)value=await bridge.rpc('getTrafficAnalytics',[period]);
  else{
    const response=await webRpcResponse('getTrafficAnalytics',[period]);
    const body=await response.json();
    if(!response.ok || body.error)throw new Error(body.error || 'Traffic analytics unavailable');
    value=body.result;
  }
  if(!value || Array.isArray(value) || !Array.isArray(value.hours) || !Array.isArray(value.daily) || !value.totals || value.period!==period)throw new Error('Measured traffic is unavailable; connect to an updated server.');
  return value;
}

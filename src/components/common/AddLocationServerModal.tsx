import React,{useState} from 'react';
import {Modal} from './Modal';
import {liveRpc} from '../../services/liveRpc';

export function AddLocationServerModal({isOpen,onClose,onRegistered,isRtl}:{isOpen:boolean;onClose:()=>void;onRegistered:()=>Promise<void>;isRtl:boolean}){
  const [request,setRequest]=useState({ip:'',sshPort:22,sshUsername:'root',sshPassword:'',fingerprint:''});
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[verified,setVerified]=useState<{nodeId:string;server:{name:string}}|null>(null);
  const close=()=>{if(!busy){setRequest({...request,sshPassword:''});setVerified(null);setError('');onClose();}};
  const change=(key:keyof typeof request,value:string|number)=>{setRequest(previous=>({...previous,[key]:value}));setVerified(null);setError('');};
  const run=async(register:boolean)=>{
    if(busy)return;setBusy(true);setError('');
    try{
      const result=await liveRpc<{success:boolean;nodeId:string;server:{name:string};alreadyRegistered?:boolean}>(register?'registerExistingNode':'testNodeSsh',[request]);
      if(result.success!==true)throw new Error('Server connection was not confirmed');
      setVerified(result);
      if(register){setRequest(previous=>({...previous,sshPassword:''}));await onRegistered();setVerified(null);onClose();}
    }catch(error){setError(error instanceof Error?error.message:'SSH connection failed');}
    finally{setBusy(false);}
  };
  return <Modal isOpen={isOpen} onClose={close} title={isRtl?'افزودن سرور مولتی‌لوکیشن':'Add Multi-Location Server'} maxWidth="lg">
    <form className="space-y-4 text-sm" onSubmit={event=>{event.preventDefault();void run(true);}}>
      <p className="text-xs text-slate-400">{isRtl?'به نودی که سورنا روی آن نصب شده متصل شوید. نام و موقعیت از خود سرور خوانده می‌شوند. سرور خام را ابتدا با اینستالر آماده کنید. رمز SSH ذخیره نمی‌شود.':'Connect an existing Sorna node. Its name and location are read from the server. Prepare fresh Ubuntu servers with the installer first. SSH passwords are not stored.'}</p>
      <fieldset disabled={busy} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-xs text-slate-300">{isRtl?'IP یا دامنه':'IP / Hostname'}<input required aria-label="SSH Host" value={request.ip} onChange={event=>change('ip',event.target.value.trim())} className="w-full mt-1 p-2 rounded-lg bg-[#0D1216] border border-white/10" dir="ltr" /></label>
        <label className="text-xs text-slate-300">{isRtl?'پورت SSH':'SSH Port'}<input required type="number" min={1} max={65535} aria-label="SSH Port" value={request.sshPort} onChange={event=>change('sshPort',Number(event.target.value))} className="w-full mt-1 p-2 rounded-lg bg-[#0D1216] border border-white/10" dir="ltr" /></label>
        <label className="text-xs text-slate-300">{isRtl?'نام کاربری SSH':'SSH Username'}<input required aria-label="SSH Username" value={request.sshUsername} onChange={event=>change('sshUsername',event.target.value)} className="w-full mt-1 p-2 rounded-lg bg-[#0D1216] border border-white/10" dir="ltr" /></label>
        <label className="text-xs text-slate-300">{isRtl?'رمز SSH':'SSH Password'}<input required type="password" autoComplete="off" aria-label="SSH Password" value={request.sshPassword} onChange={event=>change('sshPassword',event.target.value)} className="w-full mt-1 p-2 rounded-lg bg-[#0D1216] border border-white/10" dir="ltr" /></label>
        <label className="text-xs text-slate-300 sm:col-span-2">{isRtl?'اثر انگشت تأییدشدهٔ کلید SSH':'Verified SSH Host Fingerprint'}<input required aria-label="SSH Fingerprint" placeholder="SHA256:..." value={request.fingerprint} onChange={event=>change('fingerprint',event.target.value.trim())} className="w-full mt-1 p-2 rounded-lg bg-[#0D1216] border border-white/10" dir="ltr" /></label>
      </fieldset>
      <p className="text-xs text-slate-400">{isRtl?'اثر انگشت را از کنسول سرور بگیرید و با کلید میزبان تطبیق دهید.':'Get the host fingerprint from the server console before connecting.'}</p>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      {verified && <p role="status" className="text-xs text-[#3BF282]">{isRtl?'اتصال SSH و سلامت نود تأیید شد: ':'SSH and node health verified: '}{verified.server.name} ({verified.nodeId})</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} onClick={close} className="px-3 py-2 rounded-lg border border-white/10">{isRtl?'انصراف':'Cancel'}</button>
        <button type="button" disabled={busy || !request.ip || !request.sshPassword || !request.fingerprint} onClick={()=>void run(false)} className="px-3 py-2 rounded-lg border border-white/10">{busy?(isRtl?'در حال اتصال…':'Connecting…'):(isRtl?'آزمون SSH':'Test SSH')}</button>
        <button type="submit" disabled={busy || !verified} className="px-3 py-2 rounded-lg bg-[#3BF282] text-slate-950 disabled:opacity-40">{isRtl?'افزودن به کلاستر':'Add to Cluster'}</button>
      </div>
    </form>
  </Modal>;
}

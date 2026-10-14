import React,{useEffect,useState} from 'react';
import {useApp} from '../../context/AppContext';
import {desktopBridge} from '../../services/desktopProvisioning';

export function DesktopLoginScreen(){
  const {setWebAuthenticated,setWindowsScreen,setToast,isRtl}=useApp();
  const [username,setUsername]=useState(''),[password,setPassword]=useState('');
  const [ip,setIp]=useState(''),[sshPort,setPort]=useState(22),[sshUsername,setSshUser]=useState('root');
  const [sshPassword,setSshPassword]=useState(''),[privateKey,setPrivateKey]=useState(''),[authMethod,setAuthMethod]=useState<'password'|'private_key'>('password');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{desktopBridge()?.connectionInfo().then(info=>{if(info){setIp(info.ip);setPort(info.sshPort);setSshUser(info.sshUsername);}}).catch(()=>setError('Could not read connection settings'));},[]);
  async function submit(event:React.FormEvent){
    event.preventDefault();setBusy(true);setError('');
    try{
      await desktopBridge()!.login({target:{ip,sshPort,sshUsername,authMethod,sshPassword,privateKey},username,password});
      setPassword('');setSshPassword('');setPrivateKey('');setWindowsScreen('dashboard');setWebAuthenticated(true);
      setToast(isRtl?'ورود به برنامه ویندوز انجام شد':'Signed in to Sorna Manager');
    }catch(failure){setError(String(failure));}finally{setBusy(false);}
  }
  const input='w-full rounded-xl bg-black/50 border border-white/10 p-3 text-white focus:border-[#3BF282] outline-none';
  return <main className="min-h-screen flex items-center justify-center p-5" dir={isRtl?'rtl':'ltr'}>
    <form onSubmit={submit} className="w-full max-w-md bg-[#0E1418] border border-white/10 rounded-2xl p-7 space-y-4">
      <h1 className="text-xl font-bold">{isRtl?'ورود به برنامه ویندوز سورنا':'Sorna Manager — Sign in'}</h1>
      <p className="text-xs text-slate-400">{isRtl?'با همان حساب ادمین پنل وب وارد شوید.':'Use your web panel administrator account.'}</p>
      <label className="block text-xs">{isRtl?'نام کاربری ادمین':'Admin username'}<input className={input} value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required dir="ltr"/></label>
      <label className="block text-xs">{isRtl?'رمز ادمین':'Admin password'}<input className={input} type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required dir="ltr"/></label>
      <details open={!ip} className="text-xs space-y-3"><summary className="cursor-pointer text-slate-300">{isRtl?'اتصال امن به سرور (SSH)':'Secure server connection (SSH)'}</summary>
        <label className="block">{isRtl?'آدرس سرور':'Server address'}<input className={input} value={ip} onChange={e=>setIp(e.target.value)} required dir="ltr"/></label>
        <label className="block">SSH port<input className={input} type="number" min="1" max="65535" value={sshPort} onChange={e=>setPort(Number(e.target.value))} required/></label>
        <label className="block">SSH user<input className={input} value={sshUsername} onChange={e=>setSshUser(e.target.value)} required/></label>
        <select aria-label="SSH authentication" className={input} value={authMethod} onChange={e=>setAuthMethod(e.target.value as typeof authMethod)}><option value="password">SSH password</option><option value="private_key">SSH private key</option></select>
        {authMethod==='password'?<label className="block">SSH password<input className={input} type="password" value={sshPassword} onChange={e=>setSshPassword(e.target.value)} required autoComplete="off"/></label>:<label className="block">SSH private key<textarea className={input} value={privateKey} onChange={e=>setPrivateKey(e.target.value)} required/></label>}
        <p className="text-slate-400">{isRtl?'رمزها در فایل تنظیمات ذخیره نمی‌شوند.':'Passwords are not saved in configuration files.'}</p>
      </details>
      {error&&<p role="alert" className="text-red-400 text-xs">{error}</p>}
      <button disabled={busy} className="w-full p-3 rounded-xl bg-[#3BF282] text-black font-bold disabled:opacity-50">{busy?(isRtl?'در حال ورود…':'Signing in…'):(isRtl?'ورود':'Sign in')}</button>
    </form>
  </main>;
}

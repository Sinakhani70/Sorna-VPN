/// <reference types="vite/client" />
let detected:Promise<boolean>|undefined;
// Only the development server may use the visual preview data.
// An unavailable production API must never turn the panel into a mock.
let confirmed=import.meta.env?.DEV!==true;
export const liveServerDetected=()=>!!window.sornaDesktop || confirmed;
export function isLiveServer():Promise<boolean>{
  if(window.sornaDesktop)return Promise.resolve(true);
  if(confirmed)return Promise.resolve(true);
  if(!['http:','https:'].includes(location.protocol))return Promise.resolve(false);
  if(!detected)detected=fetch('/api/health',{cache:'no-store'}).then(async r=>{confirmed=r.ok&&(await r.json()).service==='sorna-control-plane';return confirmed;}).catch(()=>false);
  return detected;
}

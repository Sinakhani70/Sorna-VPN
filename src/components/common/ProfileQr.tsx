import React from 'react';
import {QRCodeSVG} from 'qrcode.react';

export function ProfileQr({value,label='Connection profile',size=240}:{value:string;label?:string;size?:number}){
  if(!value)return <p role="status" className="text-xs text-slate-700 p-5">Profile unavailable — refresh the account.</p>;
  if(new TextEncoder().encode(value).length>2200)return <p role="status" className="text-xs text-slate-700 p-5">Profile is too large for a QR code. Download the configuration file.</p>;
  return <QRCodeSVG value={value} size={size} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" title={label}/>;
}

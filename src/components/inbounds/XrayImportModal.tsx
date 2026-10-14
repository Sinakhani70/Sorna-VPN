import React, { useState } from 'react';
import { XrayInbound } from '../../types/xray';
import { xrayInboundService } from '../../services/xrayInboundService';
import { Modal } from '../common/Modal';
import { 
  FileCode, 
  Upload, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRight,
  Shield,
  Layers,
  Network
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  language: 'en' | 'fa';
  onClose: () => void;
  onImport: (inbound: Partial<XrayInbound>) => void;
}

const SAMPLE_JSON = `{
  "tag": "inbound-vless-443",
  "port": 443,
  "listen": "0.0.0.0",
  "protocol": "vless",
  "settings": {
    "clients": [
      {
        "id": "77c210ab-56ef-42d1-b582-849921ff4410",
        "flow": "xtls-rprx-vision",
        "email": "user@example.com"
      }
    ],
    "decryption": "none"
  },
  "streamSettings": {
    "network": "tcp",
    "security": "reality",
    "realitySettings": {
      "dest": "gateway.icloud.com:443",
      "serverNames": ["gateway.icloud.com"],
      "privateKey": "2G...secret...cM=",
      "shortIds": ["a1b2c3d4e5f60718"],
      "fingerprint": "chrome"
    }
  },
  "sniffing": {
    "enabled": true,
    "destOverride": ["http", "tls"]
  }
}`;

export const XrayImportModal: React.FC<Props> = ({
  isOpen,
  language,
  onClose,
  onImport
}) => {
  const [jsonText, setJsonText] = useState('');
  const [parseResult, setParseResult] = useState<{
    inbound: Partial<XrayInbound> | null;
    error?: string;
  } | null>(null);

  const handleParse = (text: string) => {
    setJsonText(text);
    if (!text.trim()) {
      setParseResult(null);
      return;
    }
    const res = xrayInboundService.parseInboundJson(text);
    setParseResult(res);
  };

  const handleApplyImport = () => {
    if (parseResult?.inbound) {
      onImport(parseResult.inbound);
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={language === 'fa' ? 'وارد کردن اینباند از JSON استاندارد Xray' : 'Import Inbound from Xray JSON'}
      maxWidth="2xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex items-center justify-between">
          <p className="text-slate-400">
            {language === 'fa' 
              ? 'کد JSON اینباند را از هسته Xray یا پنل 3x-ui الصاق نمایید تا به فرم ساختاریافته تبدیل شود:' 
              : 'Paste standard Xray/V2Ray inbound JSON configuration below. Detected options will populate the visual editor:'}
          </p>
          <button
            type="button"
            onClick={() => handleParse(SAMPLE_JSON)}
            className="text-[11px] font-mono text-[#3BF282] hover:underline"
          >
            {language === 'fa' ? 'بارگذاری نمونه' : 'Load Sample'}
          </button>
        </div>

        <div>
          <textarea
            dir="ltr"
            value={jsonText}
            onChange={(e) => handleParse(e.target.value)}
            placeholder={`{\n  "tag": "inbound-vless-443",\n  "port": 443,\n  "protocol": "vless",\n  ...\n}`}
            rows={10}
            className="w-full p-3 rounded-xl bg-black/80 border border-white/10 text-emerald-400 font-mono text-[11px] focus:border-[#3BF282] focus:outline-none"
          />
        </div>

        {/* Parsing feedback */}
        {parseResult && (
          <div>
            {parseResult.error ? (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{parseResult.error}</span>
              </div>
            ) : parseResult.inbound ? (
              <div className="p-3.5 rounded-xl bg-[#3BF282]/10 border border-[#3BF282]/20 text-white space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold flex items-center gap-1.5 text-[#3BF282]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{language === 'fa' ? 'کانفیگ با موفقیت شناسایی شد' : 'Valid Xray Inbound Detected'}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-300">
                    Port: <strong className="text-white">{parseResult.inbound.port}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1 border-t border-white/10 text-slate-300">
                  <div>Protocol: <strong className="text-white uppercase">{parseResult.inbound.protocol}</strong></div>
                  <div>Transport: <strong className="text-white uppercase">{parseResult.inbound.streamSettings?.network}</strong></div>
                  <div>Security: <strong className="text-[#3BF282] uppercase">{parseResult.inbound.streamSettings?.security}</strong></div>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-2.5 pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white font-medium transition-colors"
          >
            {language === 'fa' ? 'انصراف' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!parseResult?.inbound}
            onClick={handleApplyImport}
            className="px-5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold flex items-center gap-2 transition-colors disabled:opacity-40"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{language === 'fa' ? 'وارد کردن به ویرایشگر' : 'Load Into Editor'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};

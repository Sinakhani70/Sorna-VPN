import React, { useState } from 'react';
import { XrayInboundTemplate, XrayInbound } from '../../types/xray';
import { xrayInboundService } from '../../services/xrayInboundService';
import { 
  Sparkles, 
  ShieldCheck, 
  ArrowRight, 
  Lock, 
  Network, 
  Server, 
  Radio, 
  Trash2, 
  CheckCircle2,
  Copy
} from 'lucide-react';

interface Props {
  language: 'en' | 'fa';
  onUseTemplate: (inbound: XrayInbound) => void;
}

export const XrayTemplatesView: React.FC<Props> = ({
  language,
  onUseTemplate
}) => {
  const [templates, setTemplates] = useState<XrayInboundTemplate[]>(() => 
    xrayInboundService.getTemplates()
  );

  const handleLaunch = (tpl: XrayInboundTemplate) => {
    const inbound = xrayInboundService.instantiateTemplate(tpl, 'srv-de-01');
    onUseTemplate(inbound);
  };

  const handleDelete = (id: string) => {
    xrayInboundService.deleteCustomTemplate(id);
    setTemplates(xrayInboundService.getTemplates());
  };

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#3BF282]" />
          <span>{language === 'fa' ? 'الگوهای آماده ضد فیلترینگ (Inbound Presets & Templates)' : 'Anti-Censorship Battle-Tested Presets'}</span>
        </h4>
        <p className="text-xs text-slate-400 mt-0.5">
          {language === 'fa'
            ? 'الگوهای از پیش بهینه‌سازی شده برای شبکه‌های با فیلترینگ شدید (همراه اول، ایرانسل، رایتل و مخابرات)'
            : 'Turnkey configurations optimized for strict DPI environments with pre-calibrated anti-probing.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {templates.map(tpl => {
          const isBuiltIn = tpl.isBuiltIn ?? tpl.id.startsWith('tmpl-');
          const blueprint = tpl.inboundBlueprint || tpl.inboundConfig || {};
          const stream = blueprint.streamSettings;
          const proto = blueprint.protocol || tpl.protocol || 'vless';
          const network = stream?.network || tpl.transport || 'tcp';
          const security = stream?.security || tpl.security || 'none';
          const port = blueprint.port || 443;
          const isReality = security === 'reality';

          return (
            <div
              key={tpl.id}
              className="p-4 rounded-2xl bg-[#0D1216] border border-white/10 hover:border-[#3BF282]/40 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h5 className="font-bold text-white text-sm">{tpl.name}</h5>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-mono font-semibold ${
                        isBuiltIn ? 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30' : 'bg-white/5 text-slate-300'
                      }`}>
                        {isBuiltIn ? 'Verified Preset' : 'Custom'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{tpl.description}</p>
                  </div>

                  {!isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => handleDelete(tpl.id)}
                      className="p-1 rounded text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Specs */}
                <div className="grid grid-cols-3 gap-2 py-3 my-3 border-y border-white/5 font-mono text-[11px] text-slate-300">
                  <div>
                    <div className="text-[10px] text-slate-500">PROTOCOL</div>
                    <div className="font-bold text-white uppercase">{proto}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">TRANSPORT</div>
                    <div className="font-bold text-white uppercase">{network}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">SECURITY</div>
                    <div className="font-bold text-[#3BF282] uppercase">{security}</div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] font-mono text-slate-400">
                  Default Port: <strong className="text-white">{port}</strong>
                </span>

                <button
                  type="button"
                  onClick={() => handleLaunch(tpl)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-colors"
                >
                  <span>{language === 'fa' ? 'استفاده و شخصی‌سازی' : 'Use Template'}</span>
                  <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

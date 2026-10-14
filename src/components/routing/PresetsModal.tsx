import React from 'react';
import { Modal } from '../common/Modal';
import { ROUTING_PRESETS } from '../../services/routingService';
import { Sparkles, Check, Globe, Shield, Tv, Zap, Plus } from 'lucide-react';

interface PresetsModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'en' | 'fa';
  onApplyPreset: (presetId: string) => void;
}

export const PresetsModal: React.FC<PresetsModalProps> = ({
  isOpen,
  onClose,
  language,
  onApplyPreset
}) => {
  const isFa = language === 'fa';

  const getCategoryIcon = (cat: string) => {
    switch (cat) {
      case 'direct':
        return <Globe className="w-4 h-4 text-sky-400" />;
      case 'security':
        return <Shield className="w-4 h-4 text-rose-400" />;
      case 'streaming':
        return <Tv className="w-4 h-4 text-purple-400" />;
      case 'tunnel':
        return <Zap className="w-4 h-4 text-amber-400" />;
      default:
        return <Sparkles className="w-4 h-4 text-[#3BF282]" />;
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isFa ? 'الگوهای آماده و امن مسیریابی (Routing Presets)' : 'Production Routing Presets'}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4 text-xs text-slate-300">
        <p className="text-slate-400">
          {isFa 
            ? 'الگوهای از پیش آزمایش شده زیر را با یک کلیک به جدول قوانین اضافه کنید. تغییرات در مرحله پیش‌نویس ذخیره خواهند شد.'
            : 'Pre-tested routing templates inspired by Xray & 3x-ui standard deployment practices.'}
        </p>

        <div className="space-y-3">
          {ROUTING_PRESETS.map(preset => {
            return (
              <div
                key={preset.id}
                className="p-4 rounded-2xl bg-black/40 border border-white/10 hover:border-white/20 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                    {getCategoryIcon(preset.category)}
                  </div>
                  <div>
                    <h4 className="font-bold text-white text-sm">
                      {isFa ? preset.nameFa : preset.name}
                    </h4>
                    <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                      {isFa ? preset.descriptionFa : preset.description}
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/5 text-slate-300 border border-white/10 uppercase">
                        {preset.category}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {preset.rules.length} rule(s)
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onApplyPreset(preset.id);
                    onClose();
                  }}
                  className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-all shadow-md shadow-[#3BF282]/20 shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                  <span>{isFa ? 'افزودن به پیش‌نویس' : 'Add Preset'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};

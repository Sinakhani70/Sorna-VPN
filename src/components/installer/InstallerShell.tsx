import React from 'react';
import { useApp } from '../../context/AppContext';
import { Check, ChevronRight, ChevronLeft, ShieldCheck, HelpCircle } from 'lucide-react';

interface InstallerShellProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  onNext?: () => void;
  onBack?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  hideControls?: boolean;
}

export const INSTALLER_STEPS_EN = [
  { step: 1, title: 'Welcome', shortTitle: 'Welcome' },
  { step: 2, title: 'Main Server', shortTitle: 'Main' },
  { step: 3, title: 'Multi-Location', shortTitle: 'Nodes' },
  { step: 4, title: 'Tunnel Server', shortTitle: 'Tunnel' },
  { step: 5, title: 'Protocols', shortTitle: 'Protocols' },
  { step: 6, title: 'Web Panel', shortTitle: 'Panel' },
  { step: 7, title: 'Review', shortTitle: 'Review' },
  { step: 8, title: 'Progress', shortTitle: 'Install' },
  { step: 9, title: 'Complete', shortTitle: 'Finish' }
];

export const INSTALLER_STEPS_FA = [
  { step: 1, title: 'شروع و ساختار', shortTitle: 'شروع' },
  { step: 2, title: 'سرور اصلی (خارج)', shortTitle: 'سرور اصلی' },
  { step: 3, title: 'نودهای کلاستر', shortTitle: 'نودها' },
  { step: 4, title: 'تانل رله ایران', shortTitle: 'تانل' },
  { step: 5, title: 'پروتکل‌ها و TLS', shortTitle: 'پروتکل' },
  { step: 6, title: 'اطلاعات پنل وب', shortTitle: 'پنل' },
  { step: 7, title: 'بررسی نهایی', shortTitle: 'بررسی' },
  { step: 8, title: 'نصب خودکار', shortTitle: 'نصب' },
  { step: 9, title: 'تکمیل راه‌اندازی', shortTitle: 'پایان' }
];

export const InstallerShell: React.FC<InstallerShellProps> = ({
  children,
  title,
  subtitle,
  onNext,
  onBack,
  nextLabel,
  nextDisabled = false,
  hideControls = false
}) => {
  const { installerStep, setInstallerStep, isRtl } = useApp();

  const currentSteps = isRtl ? INSTALLER_STEPS_FA : INSTALLER_STEPS_EN;
  const defaultNextLabel = nextLabel || (isRtl ? 'مرحله بعد' : 'Next');
  const backLabel = isRtl ? 'مرحله قبل' : 'Back';

  const handleNext = () => {
    if (onNext) {
      onNext();
    } else if (installerStep < 9) {
      setInstallerStep(installerStep + 1);
    }
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (installerStep > 1) {
      setInstallerStep(installerStep - 1);
    }
  };

  return (
    <div className="min-h-[calc(100vh-45px)] bg-ambient-dark flex flex-col justify-between text-slate-200">
      {/* Top Wizard Navigation Steps (1 to 9) */}
      <div className="w-full bg-[#080C0F]/90 border-b border-white/[0.08] px-4 py-3.5 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center justify-between overflow-x-auto pb-1 gap-2 scrollbar-none">
            {currentSteps.map((s, idx) => {
              const isCompleted = installerStep > s.step;
              const isCurrent = installerStep === s.step;
              const isUpcoming = installerStep < s.step;

              return (
                <div key={s.step} className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => {
                      if (s.step <= installerStep || isCompleted) {
                        setInstallerStep(s.step);
                      }
                    }}
                    disabled={isUpcoming}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs transition-all ${
                      isCurrent
                        ? 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 font-bold shadow-[0_0_12px_rgba(59,242,130,0.15)]'
                        : isCompleted
                        ? 'text-slate-300 hover:text-white bg-white/5 cursor-pointer'
                        : 'text-slate-600 cursor-not-allowed opacity-50'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                        isCompleted
                          ? 'bg-[#3BF282] text-slate-950 font-black'
                          : isCurrent
                          ? 'bg-[#3BF282]/30 text-[#3BF282] border border-[#3BF282]'
                          : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {isCompleted ? <Check className="w-3 h-3 stroke-[3]" /> : s.step}
                    </span>
                    <span className="hidden sm:inline whitespace-nowrap">{s.title}</span>
                    <span className="sm:hidden whitespace-nowrap">{s.shortTitle}</span>
                  </button>

                  {idx < currentSteps.length - 1 && (
                    <div
                      className={`w-3 h-0.5 rounded ${
                        isCompleted ? 'bg-[#3BF282]/40' : 'bg-white/10'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Wizard Content Card */}
      <div className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 md:p-8 flex flex-col justify-center">
        <div className="bg-[#0A0E12]/95 border border-white/[0.1] rounded-3xl p-6 sm:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-2xl relative">
          {/* Top highlight */}
          <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/[0.1] to-transparent pointer-events-none rounded-t-3xl" />

          {/* Header */}
          <div className="mb-6 pb-4 border-b border-white/[0.08] flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-[#3BF282] tracking-wider uppercase font-mono">
                {isRtl ? `مرحله ${installerStep} از ۹` : `Step ${installerStep} of 9`}
              </span>
              <h1 className="text-xl sm:text-2xl font-black text-white mt-0.5 tracking-tight font-sans">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
                  {subtitle}
                </p>
              )}
            </div>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 bg-[#0E151A] px-3.5 py-1.5 rounded-xl border border-white/[0.08]">
              <ShieldCheck className="w-4 h-4 text-[#3BF282]" />
              <span dir="ltr" className="font-mono text-[11px]">Sorna Provisioner · Test Build</span>
            </div>
          </div>

          {/* Body */}
          <div className="py-2">
            {children}
          </div>

          {/* Footer Controls */}
          {!hideControls && (
            <div className="mt-8 pt-6 border-t border-white/[0.08] flex items-center justify-between">
              {installerStep > 1 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl btn-secondary font-bold text-xs sm:text-sm transition-all"
                >
                  <ChevronLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
                  <span>{backLabel}</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={nextDisabled}
                  className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all ${
                    nextDisabled
                      ? 'bg-white/10 text-slate-500 cursor-not-allowed border border-white/5'
                      : 'btn-primary'
                  }`}
                >
                  <span>{defaultNextLabel}</span>
                  <ChevronRight className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Subtle bottom note */}
      <div className="w-full text-center py-3 text-[11px] text-slate-400 border-t border-white/[0.06] bg-[#06090B]/90">
        {isRtl 
          ? 'سورنا وی‌پی‌ان — نصب روی اوبونتو از طریق SSH. اطلاعات ورود فقط در حافظه برنامه نگهداری می‌شوند و روی دیسک ذخیره نمی‌شوند.'
          : 'Sorna VPN — Ubuntu provisioning through SSH. SSH credentials remain in memory and are not saved to disk.'
        }
      </div>
    </div>
  );
};

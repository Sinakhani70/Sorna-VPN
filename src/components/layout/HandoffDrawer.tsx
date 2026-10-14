import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { 
  Shield, 
  Server, 
  Terminal, 
  FileCode, 
  CheckCircle2, 
  Layers, 
  BookOpen, 
  ExternalLink,
  Cpu,
  Boxes,
  Code2,
  AlertCircle
} from 'lucide-react';

interface HandoffDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HandoffDrawer: React.FC<HandoffDrawerProps> = ({ isOpen, onClose }) => {
  const { isRtl, language } = useApp();
  const [activeTab, setActiveTab] = useState<'matrix' | 'architecture' | 'api' | 'components' | 'integration'>('matrix');

  return (
    <Modal 
      isOpen={isOpen} 
      onClose={onClose} 
      title={isRtl ? 'مستندات فنی و معماری مهندسی Sorna VPN' : 'Sorna VPN — Master Engineering Handoff & Architecture'} 
      maxWidth="4xl"
    >
      <div className="space-y-4 text-xs text-slate-300" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Banner */}
        <div className="p-3.5 rounded-xl bg-[#3BF282]/10 border border-[#3BF282]/25 flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#3BF282] shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-white text-sm">
              {isRtl ? 'راهنمای یکپارچه‌سازی و انطباق با مشخصات فنی' : 'Specification Compliance & Integration Guide'}
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
              {isRtl 
                ? 'این معماری فرانت‌اند شامل ۱۰۰٪ صفحات درخواستی در ۳ بخش ویزارد نصب ویندوز (۹ مرحله)، نرم‌افزار مدیریت ویندوز (۱۳ ماژول) و پنل وب ادمین (۱۵ صفحه) با سیستم طراحی یکپارچه، موتور دوزبانه فارسی/انگلیسی و تایپ‌های کامل است.'
                : 'This standalone prototype satisfies the complete Master UI/UX & Frontend Specification for Sorna VPN. It contains 100% of the 37 required screen configurations across Windows Installer (9/9), Windows Management (13/13), and Web Admin (15/15), unified by a single design system, bilingual Persian/English RTL+LTR engine, and typed service abstraction.'
              }
            </p>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1.5 border-b border-white/10 pb-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab('matrix')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all shrink-0 ${
              activeTab === 'matrix' ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white bg-white/5'
            }`}
          >
            {isRtl ? 'ماتریس صفحات (۳۷/۳۷)' : 'Screens Matrix (37/37)'}
          </button>
          <button
            onClick={() => setActiveTab('architecture')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all shrink-0 ${
              activeTab === 'architecture' ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white bg-white/5'
            }`}
          >
            {isRtl ? 'معماری و توکن‌های طراحی' : 'Architecture & Tokens'}
          </button>
          <button
            onClick={() => setActiveTab('components')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all shrink-0 ${
              activeTab === 'components' ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white bg-white/5'
            }`}
          >
            {isRtl ? 'سیستم کامپوننت‌ها' : 'Component System'}
          </button>
          <button
            onClick={() => setActiveTab('api')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all shrink-0 ${
              activeTab === 'api' ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white bg-white/5'
            }`}
          >
            {isRtl ? 'قراردادهای API سرویس' : 'API Service Contracts'}
          </button>
          <button
            onClick={() => setActiveTab('integration')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all shrink-0 ${
              activeTab === 'integration' ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white bg-white/5'
            }`}
          >
            {isRtl ? 'راهنمای اتصال به بک‌اند' : 'Backend Integration Guide'}
          </button>
        </div>

        {/* TAB 1: SCREEN MATRIX */}
        {activeTab === 'matrix' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Installer */}
              <div className="p-3 rounded-lg bg-black/40 border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between pb-1 border-b border-white/10">
                  <span className="font-bold text-[#3BF282]">{isRtl ? '۱. ویزارد نصب ویندوز' : '1. Windows Installer'}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#3BF282]/20 text-[#3BF282] text-[10px] font-mono">9 / 9</span>
                </div>
                <div className="space-y-1 text-[11px]">
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱. خوش‌آمدگویی و انتخاب حالت' : '1. Welcome (3D Hero & Mode)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۲. سرور اصلی و اتصال SSH' : '2. Main Server (SSH Port & Auth)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۳. نودهای چندمکانه (Multi-Location)' : '3. Multi-Location (Independent VPS)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۴. سرور تانل رله ایران' : '4. Tunnel Server (Standard/Reverse)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۵. انتخاب پروتکل‌ها و اینباندها' : '5. Protocol Selection (Dynamic Catalog)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۶. اطلاعات ورود و پورت پنل وب' : '6. Web Panel Configuration (Port & Auth)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۷. بازبینی نهایی و ماسک اسرار' : '7. Review & Install (Secret Masking)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۸. پیشرفت نصب زنده (۲۱ وظیفه)' : '8. Installation Progress (21 Tasks)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۹. تکمیل و دریافت توکن‌ها' : '9. Installation Complete (Access Tokens)'}</span></div>
                </div>
              </div>

              {/* Windows App */}
              <div className="p-3 rounded-lg bg-black/40 border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between pb-1 border-b border-white/10">
                  <span className="font-bold text-[#3BF282]">{isRtl ? '۲. برنامه ویندوز' : '2. Windows Management'}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#3BF282]/20 text-[#3BF282] text-[10px] font-mono">13 / 13</span>
                </div>
                <div className="space-y-1 text-[11px]">
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱. داشبورد و سلامت شبکه' : '1. Dashboard (Health, Metrics, Map)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۲. سرورها و راه‌اندازی هسته' : '2. Servers (Cluster Management & Reboot)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۳. کلاینت‌ها و کیو‌آرکدها' : '3. Clients (Users, Limits, QR Codes)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۴. پروتکل‌ها و اینباندها' : '4. Protocols (Inbounds & Transports)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۵. سامانه اشتراک عمومی' : '5. Subscription (Universal Profiles)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۶. قوانین و ماتریس روتینگ' : '6. Routes (Priority Rules & Actions)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۷. روتینگ کشوری و شبیه‌ساز' : '7. Country Routing (Simulator & GeoIP)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۸. تانل‌های رله و معکوس' : '8. Tunnels (Reverse Multiplex & Failover)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۹. آنالیز ترافیک زنده' : '9. Traffic (Real-time Live Throughput)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۰. گواهینامه‌های ACME و TLS' : '10. Certificates (ACME & Auto-Renewal)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۱. لاگ‌های سیستمی و امنیتی' : '11. Logs (System, Audit & Protocols)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۲. تنظیمات کلاستر و DNS' : '12. Settings (Categorized Preferences)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۳. مرکز راهنما و عیب‌یابی DPI' : '13. Help Center (Operator Handbook)'}</span></div>
                </div>
              </div>

              {/* Web Admin */}
              <div className="p-3 rounded-lg bg-black/40 border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between pb-1 border-b border-white/10">
                  <span className="font-bold text-[#3BF282]">{isRtl ? '۳. پنل مدیریت وب' : '3. Web Administration'}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#3BF282]/20 text-[#3BF282] text-[10px] font-mono">15 / 15</span>
                </div>
                <div className="space-y-1 text-[11px]">
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱. صفحه ورود و احراز هویت' : '1. Login (Secure Auth & Lockout)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۲. داشبورد متمرکز عملیات' : '2. Dashboard (Cluster Overview)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۳. مدیریت نودهای سرور' : '3. Servers (Node Orchestration)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۴. کلاینت‌ها و کنترل سهمیه' : '4. Clients (Access Control & Devices)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۵. سرورهای چندمکانه توزیع‌شده' : '5. Multi-Location (Distributed VPS)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۶. تانل‌های ضدفیلتر و پل‌ها' : '6. Tunnels (Multiplex Bridge & Health)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۷. پروتکل‌های هسته Xray' : '7. Protocols (Xray, WireGuard, SSH)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۸. اشتراک و ساب‌اسکریپشن' : '8. Subscription (Dynamic Inbounds)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۹. ماتریس روتینگ و فیلترها' : '9. Routes (CIDR & Domain Filters)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۰. مسیریابی کشوری GeoIP' : '10. Country Routing (Dataset & Profiles)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۱. آمار پهنای باند و ترافیک' : '11. Traffic (Analytics & Quota Usage)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۲. گواهینامه‌های SSL/TLS' : '12. Certificates (Let\'s Encrypt / ZeroSSL)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۳. لاگ‌های زنده سیستم' : '13. Logs (Cluster Diagnostics)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۴. تنظیمات امنیتی و DNS' : '14. Settings (Admin & Security)'}</span></div>
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-[#3BF282]" /> <span>{isRtl ? '۱۵. مرکز راهنما و مستندات' : '15. Help Center (Integrated Manual)'}</span></div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ARCHITECTURE & DESIGN TOKENS */}
        {activeTab === 'architecture' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-lg bg-black/40 border border-white/10 space-y-2">
              <div className="font-bold text-white text-xs flex items-center gap-1.5">
                <Code2 className="w-4 h-4 text-[#3BF282]" />
                <span>{isRtl ? 'توکن‌های طراحی و سلسله‌مراتب بصری' : 'Centralized Design Tokens & Visual Hierarchy'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="p-2 rounded bg-white/5 border border-white/5 space-y-1">
                  <div className="text-[#3BF282] font-bold">{isRtl ? 'رنگ‌ها و اکسنت‌ها' : 'Colors & Accents'}</div>
                  <div>Canvas: <span className="text-white">#0B0F12</span> (Charcoal Graphite)</div>
                  <div>Elevated Cards: <span className="text-white">#11161B / #141B20</span></div>
                  <div>Primary Accent: <span className="text-[#3BF282]">#3BF282</span> (Luminous Pistachio)</div>
                  <div>Warning/Attention: <span className="text-amber-400">#F59E0B</span> (Warm Orange)</div>
                  <div>Error/Critical: <span className="text-rose-400">#EF4444</span></div>
                </div>
                <div className="p-2 rounded bg-white/5 border border-white/5 space-y-1">
                  <div className="text-[#3BF282] font-bold">{isRtl ? 'تایپوگرافی و موتور دوزبانه' : 'Typography & Bidirectional Engine'}</div>
                  <div>Body Latin: <span className="text-white">Plus Jakarta Sans (300-800)</span></div>
                  <div>Body Persian: <span className="text-white">Vazirmatn (300-800)</span></div>
                  <div>Technical/Data: <span className="text-white">JetBrains Mono (400-700)</span></div>
                  <div>RTL Rule: Full layout mirrors; IP/Domain/UUID remain strict LTR.</div>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-black/40 border border-white/10 space-y-2">
              <div className="font-bold text-white text-xs flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-[#3BF282]" />
                <span>{isRtl ? 'مدیریت وضعیت و سادگی/پیشرفته' : 'State & Complexity Management'}</span>
              </div>
              <ul className="list-disc pr-5 pl-5 space-y-1 text-[11px] text-slate-300">
                <li><strong className="text-white">Unified AppContext:</strong> {isRtl ? 'مدیریت تجربه کاربری (installer | windows-app | web-admin)، زبان (fa | en) و حالت سادگی (simple | advanced).' : 'Manages current experience, language, and complexity level.'}</li>
                <li><strong className="text-white">Progressive Disclosure:</strong> {isRtl ? 'حالت پیشرفته پارامترهای ترانسپورت، ماسک‌های CIDR و سایفرهای امنیتی را بدون شلوغ کردن UI نمایش می‌دهد.' : 'Advanced mode reveals deep transport parameters and fallback paths.'}</li>
                <li><strong className="text-white">Tauri & Browser Ready:</strong> {isRtl ? 'معماری استاندارد ری‌اکت بدون وابستگی سخت به نود، مناسب اجرا در Tauri دسکتاپ یا توزیع تحت وب.' : 'Standalone React architecture without node runtime assumptions.'}</li>
              </ul>
            </div>
          </div>
        )}

        {/* TAB 3: COMPONENT SYSTEM */}
        {activeTab === 'components' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-lg bg-black/40 border border-white/10 space-y-2">
              <div className="font-bold text-white text-xs flex items-center gap-1.5">
                <Boxes className="w-4 h-4 text-[#3BF282]" />
                <span>{isRtl ? 'کامپوننت‌های ماژولار دیزاین سیستم' : 'Modular Design System Components'}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">GlassCard:</strong> {isRtl ? 'کارت‌های شیشه‌ای تیره با عمق و بردر ظریف' : 'Premium translucent depth with subtle borders'}</div>
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">StatusBadge:</strong> {isRtl ? 'بج‌های استاندارد وضعیت سالم، هشدار و خطا' : 'Standardized healthy, warning, degraded states'}</div>
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">MetricCard:</strong> {isRtl ? 'کارت‌های آماری تله‌متری با نمودارهای خطی' : 'Telemetry metrics with spark trends & indicators'}</div>
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">TrafficChart:</strong> {isRtl ? 'نمودار SVG پهنای باند و ترافیک زنده' : 'Real-time SVG throughput visualizer with time scopes'}</div>
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">NetworkMap:</strong> {isRtl ? 'نقشه پینگ جغرافیایی و خطوط تانل' : 'Geographic node latency matrix with status links'}</div>
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">TechnicalValue:</strong> {isRtl ? 'نمایش مقادیر فنی و کپی آسان با فونت مونو' : 'Copyable monospace data (IPs, keys, tokens)'}</div>
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">Modal & Drawer:</strong> {isRtl ? 'دیالوگ‌های مدرن با پس‌زمینه بلور' : 'Accessible backdrop-blurred focus dialogs'}</div>
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">QrModal:</strong> {isRtl ? 'نمایش کیو‌آرکد اشتراک برای اسکن سریع' : 'Fast client subscription QR scanning & copy'}</div>
                <div className="p-2 rounded bg-white/5 border border-white/5"><strong className="text-white">ConfirmDialog:</strong> {isRtl ? 'تأیید عملیات‌های حساس مانند ریبوت و حذف' : 'Destructive confirmation for reboots & deletes'}</div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: API SERVICES & CONTRACTS */}
        {activeTab === 'api' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-lg bg-black/50 border border-white/10 font-mono text-[11px] space-y-2 text-slate-300" dir="ltr">
              <div className="font-bold text-white font-sans text-xs pb-1 border-b border-white/10 flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#3BF282]" />
                <span>Expected Production Endpoints (Implemented as typed ISornaApiService)</span>
              </div>
              <div><span className="text-[#3BF282]">POST</span> /api/v1/auth/login <span className="text-slate-500">// Authenticates admin session</span></div>
              <div><span className="text-[#3BF282]">POST</span> /api/v1/provision/test-ssh <span className="text-slate-500">// Validates target Linux machine credentials & OS</span></div>
              <div><span className="text-[#3BF282]">POST</span> /api/v1/provision/execute <span className="text-slate-500">// Non-blocking deployment execution stream</span></div>
              <div><span className="text-[#3BF282]">GET</span>  /api/v1/servers <span className="text-slate-500">// Returns cluster nodes telemetry, CPU, RAM, Latency</span></div>
              <div><span className="text-[#3BF282]">POST</span> /api/v1/servers <span className="text-slate-500">// Enrolls new server into cluster</span></div>
              <div><span className="text-[#3BF282]">POST</span> /api/v1/clients <span className="text-slate-500">// Generates UUID, Xray inbounds & WireGuard peer config</span></div>
              <div><span className="text-[#3BF282]">GET</span>  /api/v1/tunnels <span className="text-slate-500">// Reverse bridge sockets & multi-exit routing health</span></div>
              <div><span className="text-[#3BF282]">POST</span> /api/v1/routes/simulate <span className="text-slate-500">// Policy engine dry-run for domain/IP resolution</span></div>
              <div><span className="text-[#3BF282]">POST</span> /api/v1/certificates/:id/renew <span className="text-slate-500">// Triggers certbot/acme.sh renewal challenge</span></div>
            </div>
          </div>
        )}

        {/* TAB 5: BACKEND INTEGRATION GUIDE */}
        {activeTab === 'integration' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-lg bg-black/40 border border-white/10 space-y-2 text-[11px] leading-relaxed">
              <div className="font-bold text-white text-xs flex items-center gap-1.5">
                <FileCode className="w-4 h-4 text-[#3BF282]" />
                <span>{isRtl ? 'دستورالعمل یکپارچه‌سازی بک‌اند لینوکس' : 'Instructions for Core Engineering Team'}</span>
              </div>
              <p>
                {isRtl 
                  ? 'جهت اتصال لایه نمایشی به ایجنت سرور لینوکس و کنترل‌پلن واقعی:' 
                  : 'To replace the prototype mock layer with real Linux Server Agent and Control Plane backend:'
                }
              </p>
              <ol className="list-decimal pr-5 pl-5 space-y-1.5">
                <li>
                  <strong className="text-white">{isRtl ? 'پیاده‌سازی ISornaApiService:' : 'Implement ISornaApiService in /src/services/apiService.ts:'}</strong>
                  <br />
                  {isRtl 
                    ? 'آرایه‌های تستی درون حافظه را با فراخوانی‌های fetch() یا کانال‌های Tauri IPC (دستور invoke) جایگزین کنید.' 
                    : 'Replace the local in-memory arrays and simulated promises with HTTP fetch() calls or Tauri invoke() IPC channels.'
                  }
                </li>
                <li>
                  <strong className="text-white">{isRtl ? 'تفکیک پورت مدیریت SSH از پورت‌های VPN:' : 'Separate Management SSH Port from VPN Service Ports:'}</strong>
                  <br />
                  {isRtl 
                    ? 'پورت مدیریت SSH (پیش‌فرض ۲۲) کاملاً از پورت‌های پروکسی (۴۴۳، ۸۴۴۳، ۵۱۸۲۰) تفکیک شده است.' 
                    : 'The UI already strictly separates management SSH port (default 22) from user proxy ports (443, 8443, 51820).'
                  }
                </li>
                <li>
                  <strong className="text-white">{isRtl ? 'تولید توکن و پروفایل‌های اشتراک:' : 'Subscription Token Generation:'}</strong>
                  <br />
                  {isRtl 
                    ? 'اندپوینت /api/v1/subscriptions/:token پروفایل‌های Base64 یا JSON مطابق استاندارد v2rayN/Clash/Sing-box خروجی می‌دهد.' 
                    : 'Connect the /api/v1/subscriptions/:token endpoint to output Base64 or JSON profiles matching standard formats.'
                  }
                </li>
                <li>
                  <strong className="text-white">{isRtl ? 'قابلیت گسترش پویای پروتکل‌ها:' : 'Dynamic Protocols Extensibility:'}</strong>
                  <br />
                  {isRtl 
                    ? 'افزودن پروتکل‌های جدید در کاتالوگ protocolsCatalog بدون نیاز به بازنویسی کامپوننت‌های فرانت‌اند صورت می‌گیرد.' 
                    : 'Adding new protocols only requires registering them in the catalog without restructuring the UI.'
                  }
                </li>
              </ol>
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <span className="text-[10px] text-slate-400 font-mono">
            Sorna VPN • Master Architecture & Specification
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 font-medium text-xs transition-colors"
          >
            {isRtl ? 'بستن مستندات' : 'Close Documentation'}
          </button>
        </div>
      </div>
    </Modal>
  );
};

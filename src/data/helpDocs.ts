export interface HelpArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  content: string[];
  tags: string[];
}

export const HELP_ARTICLES_EN: HelpArticle[] = [
  {
    id: 'getting-started',
    category: 'Getting Started',
    title: 'Platform Architecture & Self-Hosting Overview',
    summary: 'Understanding how Sorna VPN coordinates Control Plane, Server Agents, Tunnels, and Ingress routing.',
    content: [
      'Sorna VPN operates on a decoupled architecture designed for resilient censorship circumvention and carrier-grade server orchestration.',
      'Control Plane: Provides the centralized Web Admin API and cryptographic key management. The Windows Management App connects to this Control Plane or directly to a designated server agent.',
      'Server Agent: A lightweight daemon installed on each provisioned Linux server (Ubuntu 20.04/22.04/24.04, Debian 11/12). It manages systemd services, updates Xray configurations, monitors bandwidth, and enforces client quotas.',
      'Tunnel Nodes: In restricted networks (such as Iran or China), an Entry Relay inside the country connects to an Exit Server abroad through a high-resilience reverse tunnel, shielding foreign IPs from active probing.'
    ],
    tags: ['Architecture', 'Basics', 'Control Plane', 'Relays']
  },
  {
    id: 'server-management',
    category: 'Servers',
    title: 'Managing Server Roles, SSH Keys & Ports',
    summary: 'Distinguishing Management SSH ports from VPN protocol ports, and clustering multiple exit nodes.',
    content: [
      'CRITICAL: Sorna VPN strictly distinguishes the Management SSH Port (typically port 22 or custom port like 2202) used by administrators from VPN Service Ports (such as 443 for VLESS REALITY, 8443 for WebSocket, or 51820 for WireGuard).',
      'Server Roles: MAIN (primary management node with Web Panel), MULTI-LOCATION (additional exit node in another geographic zone), ENTRY (relay inside restricted region), and EXIT (foreign internet egress node).',
      'Key Authentication: We strongly recommend Ed25519 or RSA 4096-bit private keys over password authentication for production servers.',
      'Firewall Hardening: UFW rules are automatically maintained by Sorna Daemon to allow only authorized administrative and proxy listening ports.'
    ],
    tags: ['SSH', 'Ports', 'Roles', 'Security', 'Clustering']
  },
  {
    id: 'tunnel-topology',
    category: 'Tunnels',
    title: 'Standard vs. Reverse Tunnel Topologies',
    summary: 'How to bypass deep packet inspection and network firewalls using dual-node tunnel bridges.',
    content: [
      'Standard Tunnel: The Entry Node initiates an outbound TCP/UDP connection to the foreign Exit Node. Works well when outbound international connections are relatively unrestricted.',
      'Reverse Tunnel: The foreign Exit Node listens, or the Entry Node creates a persistent reverse multiplex socket. Ideal when international TCP handshakes from the inside are heavily throttled or RST-injected by DPI systems.',
      'Failover: When enabled, if packet loss across Tunnel 01 exceeds 15% for 3 consecutive check intervals, the Server Agent immediately swings user egress to the secondary backup tunnel.',
      'Tunnel Transports: Supports ShadowTLS v3, SSH Multiplex, and Encrypted WireGuard UDP encapsulation to avoid fingerprinting by state firewalls.'
    ],
    tags: ['Tunnels', 'Reverse Tunnel', 'DPI', 'Failover', 'ShadowTLS']
  },
  {
    id: 'country-routing',
    category: 'Country Routing',
    title: 'Configuring GeoIP/GeoSite Bypass & Split Tunneling',
    summary: 'Preventing domestic traffic (banking, domestic platforms) from traveling through international VPN egress.',
    content: [
      'Bypass Profiles: Built-in presets for Iran (IR), China (CN), and Russia (RU) route domestic IP subnets and national top-level domains directly through the client\'s native ISP.',
      'Benefits: Maximum browsing speed for domestic sites, zero unnecessary bandwidth consumption on foreign VPS servers, and zero risk of domestic banking platforms blocking international IP logins.',
      'Route Simulator: Use the built-in simulator in the management panel to input any IP or domain and preview the rule resolution order in real time.'
    ],
    tags: ['Routing', 'GeoIP', 'Iran Direct', 'Split Tunneling', 'GeoSite']
  },
  {
    id: 'protocols-overview',
    category: 'Protocols',
    title: 'Protocol Deep Dive: VLESS REALITY vs. WS-TLS vs. WireGuard',
    summary: 'Guidelines for choosing the optimal protocol based on local censorship intensity and client device types.',
    content: [
      'VLESS REALITY: Recommended for hostile DPI environments. It borrows the authentic TLS certificate from an unblocked third-party domain (e.g., Yahoo, Apple, Microsoft) without running your own domain cert.',
      'VLESS WebSocket + TLS: Standard choice when you require CDN proxying (e.g. Cloudflare, Arvan) or have a dedicated custom domain.',
      'WireGuard: Ultra-fast kernel VPN. Best when connected from networks with clean UDP routing or across the internal tunnel bridge between servers.',
      'Trojan & ShadowTLS: Camouflage transports disguised as standard HTTPS web traffic to withstand active TLS probing.'
    ],
    tags: ['Protocols', 'REALITY', 'WireGuard', 'Trojan', 'VLESS']
  },
  {
    id: 'certificates-acme',
    category: 'Certificates',
    title: 'SSL/TLS Automated Renewal with Let\'s Encrypt & ACME',
    summary: 'Ensuring certificates for Web Admin and TLS-based protocols never expire unexpectedly.',
    content: [
      'Auto-Renewal: The built-in ACME client checks validity every 12-24 hours and issues renewal requests automatically when less than 30 days remain.',
      'Mode A (Custom Domain): Point your DNS A/AAAA record to the server IP and Sorna handles verification, HTTP-01 challenge, and installation.',
      'Mode B (Managed Free Hostname): Allocates an Anycast dynamic subdomain (e.g. node-de-842.sorna-tunnel.net) with zero configuration and instant TLS certificates.'
    ],
    tags: ['SSL', 'TLS', 'Certificates', 'ACME', 'Let\'s Encrypt']
  },
  {
    id: 'managed-free-domains',
    category: 'Domains & DNS',
    title: 'Free Managed Hostnames (Anycast DNS & Let\'s Encrypt TLS)',
    summary: 'How Sorna VPN automates domain allocation, Cloudflare Anycast DNS records, and zero-touch TLS issuance for your servers.',
    content: [
      'Overview: The Free Managed Hostname feature allows you to allocate dynamic, fully managed subdomains (e.g., node-de-7f3c.sorna-tunnel.net) linked directly to your VPS public IPv4 address without purchasing your own domain.',
      'Anycast DNS Engine: When requested, the Control Plane creates a standard A record pointing to your node IP on Cloudflare Anycast DNS infrastructure with a 120-second TTL.',
      'DNS-ONLY (Grey Cloud): Sorna strictly enforces unproxied DNS-ONLY records so that VPN transport protocols (VLESS, VMess, Trojan, WireGuard) are delivered directly to your server without being terminated or filtered by HTTP CDN reverse proxies.',
      'Zero-Touch ACME Certificates: An automated Let\'s Encrypt ECC-P256 SSL certificate is requested and installed into the Xray core directory (/etc/sorna/certs/<hostname>/fullchain.pem) and renewed automatically 30 days before expiration.',
      'Zero-Downtime Migration: If your server IP changes or you wish to regenerate the hostname, Sorna keeps the old hostname active until the new hostname is verified and bound to daemon inbounds.'
    ],
    tags: ['Managed Domain', 'Anycast DNS', 'Cloudflare', 'Let\'s Encrypt', 'Zero-Downtime', 'SSL']
  },
  {
    id: 'client-apps',
    category: 'Client Setup',
    title: 'Connecting Client Devices (Windows, Android, iOS, macOS)',
    summary: 'Recommended applications and configuration steps for connecting end users to Sorna VPN.',
    content: [
      'Universal Subscription: Copy the client subscription link or scan the QR code in the Clients screen.',
      'Windows: v2rayN (with Xray core), Sing-Box Core, or Clash Verge Rev.',
      'Android: v2rayNG, Sing-Box, or NekoBox for Android. Import subscription and update regularly.',
      'iOS / iPadOS: Streisand, Shadowrocket, FoXray, or Sing-Box from the App Store.',
      'macOS / Linux: Sing-Box graphical client, Clash Verge, or command-line Xray core.'
    ],
    tags: ['Clients', 'v2rayN', 'v2rayNG', 'Shadowrocket', 'Sing-Box']
  },
  {
    id: 'dpi-troubleshooting',
    category: 'Troubleshooting',
    title: 'Troubleshooting Connection Drops & DPI Throttling',
    summary: 'Step-by-step diagnostic procedures when connections are throttled by local ISP firewalls.',
    content: [
      'Symptoms of DPI Filtering: Handshake timeouts, TCP RST packets injected after 5-10 seconds of streaming, or UDP packet dropping.',
      'Step 1: Test connection with the built-in DPI Diagnostics Wizard tab.',
      'Step 2: Switch protocol to VLESS REALITY with an unblocked SNI target (e.g. yahoo.com, speedtest.net, gateway.icloud.com).',
      'Step 3: Enable Iran Entry Reverse Tunnel to route client traffic through an internal relay server before egressing abroad.',
      'Step 4: Check if your server IP is clean or blocked in Iran using the Ping & Latency tools in the Servers screen.'
    ],
    tags: ['Troubleshooting', 'DPI', 'ISP Throttling', 'SNI', 'Fixes']
  }
];

export const HELP_ARTICLES_FA: HelpArticle[] = [
  {
    id: 'getting-started',
    category: 'شروع کار و معماری',
    title: 'معماری جامع پلتفرم Sorna VPN و راهنمای سلف‌هاست',
    summary: 'آشنایی با نحوه کارکرد پنل کنترل مرکزی (Control Plane)، ایجنت سرورها، تانل‌های رله و مسیریابی کاربران.',
    content: [
      'سامانه سورنا وی‌پی‌ان (Sorna VPN) بر پایه یک معماری ماژولار و تفکیک‌شده طراحی شده است تا امکان دور زدن فیلترینگ شدید و مدیریت آسان سرورهای متعدد را فراهم سازد.',
      '۱. پنل کنترل مرکزی (Control Plane): مدیریت متمرکز کلیدهای رمزنگاری، حساب‌های کاربری و API وب‌پنل را بر عهده دارد. نرم‌افزار ویندوز و پنل تحت وب مستقیماً به این مرکز متصل می‌شوند.',
      '۲. دیمون ایجنت سرور (Server Agent): یک سرویس بسیار سبک که روی سرورهای لینوکس (اوبونتو ۲۰.۰۴/۲۲.۰۴/۲۴.۰۴ و دبیان ۱۱/۱۲) نصب می‌شود. این سرویس هسته Xray را مدیریت کرده، فایروال را پیکربندی می‌کند و حجم مصرفی کاربران را پایش می‌نماید.',
      '۳. نودهای تانل و رله: در شبکه‌های دارای فیلترینگ شدید (مانند ایران)، یک سرور ورودی (Entry) در داخل کشور از طریق تانل معکوس امن به سرور خروجی (Exit) در خارج متصل می‌شود تا از مسدود شدن IP سرورهای خارجی جلوگیری به عمل آید.'
    ],
    tags: ['معماری', 'اصول پایه', 'کنترل پلن', 'رله و تانل']
  },
  {
    id: 'server-management',
    category: 'مدیریت سرورها',
    title: 'نقش‌های سرور، پورت‌های SSH و امنیت کلیدها',
    summary: 'تفکیک پورت‌های مدیریت SSH از پورت‌های سرویس VPN و کلاسترینگ چندین نود خروجی.',
    content: [
      'نکته بسیار حیاتی: سامانه سورنا به‌طور دقیق پورت مدیریت SSH (پیش‌فرض ۲۲ یا پورت سفارشی مثل ۲۲۰۲) را از پورت‌های سرویس پروکسی (مانند ۴۴۳ برای REALITY، ۸۴۴۳ برای وب‌سوکت یا ۵۱۸۲۰ برای وایرگارد) تفکیک می‌کند.',
      'نقش‌های سرور در کلاستر: سرور اصلی (MAIN) دارای وب‌پنل، سرورهای چندمکانه (MULTI-LOCATION) به عنوان نودهای خروجی مجزا در کشورهای مختلف، سرور ورودی (ENTRY) داخل ایران و سرور خروجی (EXIT) در خارج از کشور.',
      'احراز هویت با کلید امن: برای امنیت حداکثری و جلوگیری از حملات Brute-Force، استفاده از کلیدهای خصوصی Ed25519 یا RSA با طول ۴۰۹۶ بیت به جای رمز عبور پیشنهاد می‌شود.',
      'سخت‌سازی فایروال: فایروال UFW و زنجیره‌های iptables توسط دیمون سورنا به‌طور خودکار تنظیم می‌شوند تا فقط پورت‌های مجاز فعال باشند.'
    ],
    tags: ['SSH', 'پورت‌ها', 'نقش‌های سرور', 'امنیت', 'کلاستر']
  },
  {
    id: 'tunnel-topology',
    category: 'تانل‌ها و رله',
    title: 'توپولوژی تانل استاندارد در مقابل تانل معکوس (Reverse)',
    summary: 'راهنمای عبور از فیلترینگ عمیق بسته‌ها (DPI) و فایروال ملی با ساختار پل دو سروره.',
    content: [
      'تانل استاندارد (Standard Tunnel): سرور ایران یک اتصال خروجی TCP/UDP به سرور خارج برقرار می‌کند. این روش زمانی که ارتباطات بین‌الملل بدون اختلال شدید هستند، بسیار سریع و بهینه است.',
      'تانل معکوس (Reverse Multiplex Tunnel): سرور خارج سوکت را باز نگه داشته یا سرور ایران یک کانکشن معکوس مداوم می‌سازد. این ساختار در زمان اعمال فیلترینگ شدید و بستن هندشیک‌های بین‌المللی مانع از قطعی می‌شود.',
      'سوئیچینگ اضطراری (Failover): در صورت فعال بودن، اگر پکت‌لاس تانل اول برای ۳ بررسی متوالی از ۱۵٪ بیشتر شود، سامانه به طور هوشمند ترافیک کاربران را به تانل پشتیبان دوم منتقل می‌کند.',
      'روش‌های انتقال تانل: پشتیبانی از ShadowTLS نسخه ۳، SSH Bridge و وایرگارد رمزنگاری‌شده با تغییر خودکار امضای پکت‌ها.'
    ],
    tags: ['تانل', 'تانل معکوس', 'ضدفیلتر', 'Failover', 'ShadowTLS']
  },
  {
    id: 'country-routing',
    category: 'مسیریابی و روتینگ',
    title: 'تفکیک ترافیک داخلی و بین‌المللی (Split Tunneling و GeoIP)',
    summary: 'جلوگیری از عبور سایت‌های بانکی و ایرانی از فیلترشکن جهت حفظ امنیت و افزایش سرعت.',
    content: [
      'پروفایل‌های هوشمند: پریست‌های اختصاصی برای ایران (IR)، چین (CN) و روسیه (RU) تمام رنج‌های IP کشوری و دامنه‌های ملی (.ir) را بدون عبور از VPN مستقیماً از اینترنت محلی کاربر رد می‌کنند.',
      'مزایای تفکیک ترافیک: باز شدن سریع سایت‌های داخلی بدون کاهش سرعت، عدم مصرف حجم سرور خارج برای دانلودهای داخلی و جلوگیری قطعی از مسدود شدن حساب‌های بانکی.',
      'شبیه‌ساز هوشمند مسیر (Route Simulator): با وارد کردن هر IP یا آدرس دامنه در پنل مدیریت، می‌توانید اولویت و خروجی تصمیم‌گیری قوانین روتینگ را به صورت لحظه‌ای بررسی کنید.'
    ],
    tags: ['روتینگ', 'GeoIP', 'ایران مستقیم', 'Split Tunneling', 'GeoSite']
  },
  {
    id: 'protocols-overview',
    category: 'پروتکل‌های اتصال',
    title: 'راهنمای جامع پروتکل‌ها: VLESS REALITY در برابر WS-TLS و WireGuard',
    summary: 'راهنمای انتخاب بهترین پروتکل بر اساس وضعیت فیلترینگ و دستگاه‌های کاربران.',
    content: [
      'پروتکل VLESS REALITY: بهترین و پایدارترین گزینه در شرایط فیلترینگ هوشمند و بررسی عمیق پکت‌ها (DPI). این پروتکل از گواهینامه معتبر سایت‌های خارجی (مثل یاهو، اپل یا مایکروسافت) قرض گرفته و نیازی به ثبت دامنه اختصاصی ندارد.',
      'پروتکل VLESS WebSocket + TLS: گزینه‌ای عالی برای اتصال از طریق شبکه توزیع محتوا (CDN مانند کلودفلر) با دامنه اختصاصی.',
      'پروتکل WireGuard: فوق‌العاده پرسرعت در سطح کرنل لینوکس. مناسب برای اتصالات دارای UDP پایدار و پل‌های ارتباطی بین‌سروری.',
      'پروتکل‌های Trojan و ShadowTLS: شبیه‌سازی کامل ترافیک وب HTTPS واقعی با رفتارهای ضد پروبینگ فعال.'
    ],
    tags: ['پروتکل‌ها', 'REALITY', 'WireGuard', 'Trojan', 'VLESS']
  },
  {
    id: 'certificates-acme',
    category: 'گواهینامه‌های TLS',
    title: 'صدور و تمدید خودکار گواهینامه SSL با Let\'s Encrypt و ACME',
    summary: 'مدیریت هوشمند گواهینامه‌های امنیتی پنل وب و پروتکل‌های مبتنی بر TLS بدون نیاز به دخالت دستی.',
    content: [
      'تمدید خودکار (Auto-Renew): کلاینت داخلی ACME هر ۱۲ تا ۲۴ ساعت اعتبار گواهینامه‌ها را بررسی کرده و ۳۰ روز قبل از تاریخ انقضا، به‌صورت کاملاً خودکار آنها را تمدید می‌کند.',
      'حالت ۱ (دامنه شخصی): با تنظیم رکورد A یا AAAA دامنه روی IP سرور، سامانه از طریق چالش HTTP-01 گواهینامه رسمی دریافت و نصب می‌نماید.',
      'حالت ۲ (هاست‌نیم رایگان مدیریت‌شده): بدون نیاز به پرداخت هزینه یا خرید دامنه، یک زیردامنه معتبر بین‌المللی با Anycast DNS جهانی و گواهینامه TLS فعال در اختیار شما قرار می‌گیرد.'
    ],
    tags: ['SSL', 'TLS', 'گواهینامه', 'ACME', 'Let\'s Encrypt']
  },
  {
    id: 'managed-free-domains',
    category: 'دامنه‌ها و DNS',
    title: 'هاست‌نیم رایگان مدیریت‌شده (Anycast DNS و گواهینامه Let\'s Encrypt)',
    summary: 'چگونگی کارکرد سیستم خودکار تخصیص هاست‌نیم، رکوردهای Anycast کلودفلر و صدور گواهینامه TLS بدون نیاز به دامنه شخصی.',
    content: [
      'معرفی قابلیت: با استفاده از این ویژگی، بدون نیاز به خرید دامنه و پرداخت هزینه، یک زیردامنه معتبر بین‌المللی (مانند node-de-7f3c.sorna-tunnel.net) متصل به آدرس IP عمومی سرور لینوکسی شما ساخته می‌شود.',
      'موتور Anycast DNS: سیستم مرکزی یک رکورد A مستقیم روی سرورهای Anycast کلودفلر با مدت زمان اعتبار (TTL) ۱۲۰ ثانیه ثبت می‌کند تا در سراسر دنیا فورا در دسترس باشد.',
      'حالت DNS-ONLY (پروکسی غیرفعال): کلودفلر در حالت ابری خاکستری (DNS ONLY) تنظیم می‌گردد تا ترافیک پروتکل‌های VPN (VLESS, VMess, Trojan, WireGuard) مستقیما به سرور شما برسد و توسط پروکسی وب قطع نشود.',
      'صدور خودکار گواهینامه ACME: گواهینامه امنیتی Let\'s Encrypt با کلید ECC-P256 فورا صادر شده و در مسیر سرور (/etc/sorna/certs/<hostname>/fullchain.pem) نصب و ۳۰ روز قبل از انقضا به شکل خودکار تمدید می‌شود.',
      'مهاجرت بدون قطعی (Zero-Downtime): در صورت تغییر سرور یا نیاز به تعویض هاست‌نیم، هاست‌نیم قبلی تا زمان استقرار و تایید کامل هاست‌نیم جدید فعال باقی می‌ماند تا ارتباط کاربران قطع نگردد.'
    ],
    tags: ['هاست‌نیم رایگان', 'Anycast DNS', 'کلودفلر', 'Let\'s Encrypt', 'مهاجرت امن', 'SSL']
  },
  {
    id: 'client-apps',
    category: 'برنامه‌های کلاینت',
    title: 'آموزش اتصال در انواع سیستم‌عامل‌ها (ویندوز، اندروید، iOS، مک)',
    summary: 'معرفی نرم‌افزارهای استاندارد و مراحل وارد کردن لینک اشتراک برای کاربران نهایی.',
    content: [
      'لینک اشتراک جامع (Universal Subscription): از منوی کلاینت‌ها، لینک اشتراک یا کیو‌آرکد کاربر را کپی کنید.',
      'ویندوز (Windows): نرم‌افزار v2rayN (با هسته Xray)، کلاینت گرافیکی Sing-Box یا نرم‌افزار Clash Verge Rev.',
      'اندروید (Android): اپلیکیشن‌های v2rayNG، Sing-Box یا NekoBox. با دکمه + لینک اشتراک را اضافه کرده و بروزرسانی خودکار را فعال کنید.',
      'آیفون و آیپد (iOS): نرم‌افزارهای Streisand، Shadowrocket، FoXray یا Sing-Box را از اپ استور دانلود کنید.',
      'مک و لینوکس (macOS / Linux): نرم‌افزارهای Clash Verge، Sing-Box GUI یا ابزارهای خط فرمان هسته Xray.'
    ],
    tags: ['کلاینت‌ها', 'v2rayN', 'v2rayNG', 'Shadowrocket', 'Sing-Box']
  },
  {
    id: 'dpi-troubleshooting',
    category: 'عیب‌یابی و پشتیبانی',
    title: 'عیب‌یابی قطعی‌ها، تاخیر بالا و اختلالات اینترنت',
    summary: 'مراحل گام‌به‌گام بررسی علل افت سرعت یا عدم برقراری ارتباط در شبکه‌های دارای اختلال.',
    content: [
      'نشانه‌های فیلترینگ و اختلال DPI: عدم دریافت پاسخ در هندشیک اولیه (Handshake Timeout)، ارسال پکت ریست TCP (RST) بعد از چند ثانیه یا افت شدید پکت‌های UDP.',
      'گام ۱: تست کامل ارتباط با استفاده از زبانه «ویزارد عیب‌یابی DPI» در همین صفحه.',
      'گام ۲: تغییر پروتکل کاربر به VLESS REALITY و تست دامنه‌های مجاز SNI (مانند yahoo.com، speedtest.net یا icloud.com).',
      'گام ۳: فعال‌سازی تانل رله ایران تا ترافیک کاربر ابتدا وارد سرور داخلی شده و سپس به خارج ارسال گردد.',
      'گام ۴: بررسی وضعیت تمیز بودن آدرس IP سرور و پینگ در صفحه مدیریت سرورها.'
    ],
    tags: ['عیب‌یابی', 'DPI', 'اختلال شبکه', 'SNI', 'راهکارها']
  }
];

export const getHelpArticles = (lang: string): HelpArticle[] => {
  return lang === 'fa' ? HELP_ARTICLES_FA : HELP_ARTICLES_EN;
};

// Default export for backwards compatibility
export const HELP_ARTICLES: HelpArticle[] = HELP_ARTICLES_EN;

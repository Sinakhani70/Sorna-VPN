# منابع نسخه‌های پروتکل در اینستالر

در بازبینی وبِ این نوبت، نشانی رسمی آخرین انتشار Xray به نسخه `v26.3.27` و نشانی رسمی Hysteria به `app/v2.13.0` هدایت شد. این دو نسخه با ثابت‌های فعلی `remote/provision.py` مطابقت دارند. برچسب «آخرین» ممکن است در آینده تغییر کند؛ این یادداشت شاهد زمان بررسی است.

- Xray: https://github.com/XTLS/Xray-core/releases/tag/v26.3.27
- Hysteria: https://github.com/HyNetworks/hysteria/releases/tag/app/v2.13.0
- تنظیمات خروجی Shadowsocks و کلیدهای ۲۰۲۲: https://xtls.github.io/en/config/outbounds/shadowsocks.html
- تنظیمات کلاینت Hysteria، CA و SOCKS5: https://v2.hysteria.network/docs/advanced/Full-Client-Config/
- ساختار خروجی URI هیستریا: https://v2.hysteria.network/docs/developers/URI-Scheme/

اینستالر نسخه‌ها را ثابت نگه می‌دارد و SHA256 را پیش از اجرای باینری بررسی می‌کند. برای Hysteria، فایل همراه بسته نیز با هش ثابت کنترل می‌شود. تطبیق نسخه یا هش، جای آزمون نصب، ترافیک واقعی و دسترسی ورودی عمومی را نمی‌گیرد.

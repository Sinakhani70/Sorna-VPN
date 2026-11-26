import { desktopBridge } from '../services/desktopProvisioning';

/**
 * Universal clipboard utility that works across:
 * 1. Electron Desktop Bridge (bypasses browser focus/permission checks)
 * 2. Modern Clipboard API (navigator.clipboard)
 * 3. Fallback hidden textarea with document.execCommand('copy')
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  const value = String(text ?? '');
  if (!value) return false;

  // 1. Native Electron bridge
  try {
    const bridge = desktopBridge();
    if (bridge && typeof bridge.copy === 'function') {
      const ok = await bridge.copy(value);
      if (ok !== false) return true;
    }
  } catch (err) {
    console.warn('Desktop bridge copy failed:', err);
  }

  // 2. Browser navigator.clipboard
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (err) {
      console.warn('navigator.clipboard.writeText failed, falling back:', err);
    }
  }

  // 3. Fallback textarea + execCommand
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, value.length);
      const success = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (success) return true;
    } catch (err) {
      console.warn('execCommand copy failed:', err);
    }
  }

  return false;
}

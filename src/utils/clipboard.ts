/** WebView 优先使用异步剪贴板，旧版或不安全上下文回退到 execCommand。 */
export async function copyTextToClipboard(value: string): Promise<void> {
  const text = value.trim();
  if (!text) throw new Error('没有可复制的便签内容。');
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch { /* fall through to legacy WebView path */ }
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.left = '-9999px';
  helper.style.opacity = '0';
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.appendChild(helper);
  helper.focus();
  helper.select();
  helper.setSelectionRange(0, helper.value.length);
  let copied = false;
  try { copied = document.execCommand('copy'); } finally { helper.remove(); previous?.focus({ preventScroll: true }); }
  if (!copied) throw new Error('系统剪贴板不可用，请稍后重试。');
}

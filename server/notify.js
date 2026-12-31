// Fire-and-forget optional Telegram Bot notification helper for Admin alerts
export function sendAdminTelegram(settings, text) {
  const token = String(settings?.telegram_bot_token || '').trim();
  const chatId = String(settings?.telegram_chat_id || '').trim();
  if (!token || !chatId || !text) return;

  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: String(text).slice(0, 3800),
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});
}

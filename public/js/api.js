export function formatRupiah(num) {
  return 'Rp' + Math.round(Number(num) || 0).toLocaleString('id-ID');
}

export function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function waLink(phone, message) {
  const digits = String(phone || '').replace(/\D/g, '');
  const normalized = digits.startsWith('0') ? '62' + digits.slice(1) : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message || '')}`;
}

export async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request gagal (${res.status})`);
  }
  return data;
}

export const ORDER_STATUS_LABEL = {
  WAITING_PAYMENT: 'Menunggu Pembayaran',
  PROOF_UPLOADED: 'Bukti Transfer Diterima (Cek Admin)',
  FUNDS_HELD: 'Dana Diamankan di Rekber CV Hasil USA',
  SHIPPED: 'Barang Dikirim Ekspedisi',
  BUYER_CONFIRMED: 'Pembeli Konfirmasi Aman (Proses Cair)',
  COMPLETED: 'Selesai — Dana Cair ke Penjual',
  CANCELLED: 'Dibatalkan / Refund',
};

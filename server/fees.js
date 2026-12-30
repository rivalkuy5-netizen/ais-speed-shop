/**
 * Rekber escrow & seller payout calculation engine for AIS Speed by CV Hasil USA.
 */

export function normalizeBank(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function calculateEscrowBreakdown({
  itemPrice,
  sourceType = 'MEMBER',
  sellerBankName = '',
  settings = {},
}) {
  const price = Math.max(0, Math.round(Number(itemPrice) || 0));
  const officialFree = String(settings.official_free_fee ?? '1') === '1';
  const threshold = Number(settings.fee_threshold ?? 500000);
  const lowPct = Number(settings.fee_low_percent ?? 2);
  const highPct = Number(settings.fee_high_percent ?? 3);
  const feeMin = Number(settings.fee_min ?? 10000);
  const interbankFeeCfg = Number(settings.interbank_fee ?? 6500);
  const sellerFeePct = Number(settings.seller_fee_percent ?? 0);
  const mainBank = normalizeBank(settings.bank_name || 'BCA');
  const sellerBank = normalizeBank(sellerBankName);

  const isOfficial = String(sourceType).toUpperCase() === 'OFFICIAL';

  let escrowFee = 0;
  if (!isOfficial || !officialFree) {
    const pct = price >= threshold ? highPct : lowPct;
    const rawFee = Math.round((price * pct) / 100);
    escrowFee = price > 0 ? Math.max(feeMin, rawFee) : 0;
  }

  const isSameBank = isOfficial || !sellerBank || sellerBank === mainBank;
  const interbankFee = isOfficial ? 0 : (isSameBank ? 0 : interbankFeeCfg);
  const sellerFee = isOfficial ? 0 : Math.round((price * sellerFeePct) / 100);
  const sellerPayout = Math.max(0, price - sellerFee - interbankFee);
  const totalAmount = price + escrowFee;

  return {
    itemPrice: price,
    escrowFee,
    sellerFee,
    interbankFee,
    isSameBank,
    sellerPayout,
    totalAmount,
  };
}

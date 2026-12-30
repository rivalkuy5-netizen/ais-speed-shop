import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateEscrowBreakdown } from '../server/fees.js';

const DEFAULT_SETTINGS = {
  bank_name: 'BCA',
  fee_low_percent: '2',
  fee_high_percent: '3',
  fee_threshold: '500000',
  fee_min: '10000',
  interbank_fee: '6500',
  seller_fee_percent: '0',
  official_free_fee: '1',
};

test('OFFICIAL stock has Rp0 escrow fee when official_free_fee is enabled', () => {
  const res = calculateEscrowBreakdown({
    itemPrice: 1250000,
    sourceType: 'OFFICIAL',
    sellerBankName: 'BCA',
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(res.escrowFee, 0);
  assert.equal(res.sellerFee, 0);
  assert.equal(res.interbankFee, 0);
  assert.equal(res.totalAmount, 1250000);
  assert.equal(res.sellerPayout, 1250000);
});

test('MEMBER stock below 500k uses 2% clamped to minimum Rp10.000', () => {
  const res = calculateEscrowBreakdown({
    itemPrice: 250000,
    sourceType: 'MEMBER',
    sellerBankName: 'BCA',
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(res.escrowFee, 10000);
  assert.equal(res.totalAmount, 260000);
  assert.equal(res.isSameBank, true);
  assert.equal(res.interbankFee, 0);
  assert.equal(res.sellerPayout, 250000);
});

test('MEMBER stock at or above 500k uses 3% Rekber fee', () => {
  const res = calculateEscrowBreakdown({
    itemPrice: 1000000,
    sourceType: 'MEMBER',
    sellerBankName: 'BCA',
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(res.escrowFee, 30000);
  assert.equal(res.totalAmount, 1030000);
  assert.equal(res.isSameBank, true);
  assert.equal(res.interbankFee, 0);
  assert.equal(res.sellerPayout, 1000000);
});

test('Same bank comparison is case-insensitive and trims whitespace', () => {
  const res = calculateEscrowBreakdown({
    itemPrice: 600000,
    sourceType: 'MEMBER',
    sellerBankName: '  bca  ',
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(res.isSameBank, true);
  assert.equal(res.interbankFee, 0);
  assert.equal(res.sellerPayout, 600000);
});

test('Different bank deducts Rp6.500 interbank fee from seller payout', () => {
  const res = calculateEscrowBreakdown({
    itemPrice: 1000000,
    sourceType: 'MEMBER',
    sellerBankName: 'BRI',
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(res.isSameBank, false);
  assert.equal(res.interbankFee, 6500);
  assert.equal(res.sellerPayout, 993500);
});

test('Configurable seller listing fee deducts percentage from seller payout', () => {
  const res = calculateEscrowBreakdown({
    itemPrice: 1000000,
    sourceType: 'MEMBER',
    sellerBankName: 'Mandiri',
    settings: { ...DEFAULT_SETTINGS, seller_fee_percent: '2' },
  });
  assert.equal(res.sellerFee, 20000);
  assert.equal(res.interbankFee, 6500);
  assert.equal(res.sellerPayout, 973500);
});

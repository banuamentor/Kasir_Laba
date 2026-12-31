import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePosTotals,
  calculateProductMargin,
  generateInvoiceNo,
  getDefaultMarketingChannelsSeed,
  sanitizeProductForRole,
  sanitizeTransactionForRole,
  validateHppAgainstSellingPrice,
} from './pos';

test('calculatePosTotals computes exact integer Rupiah totals with commission and discount', () => {
  const result = calculatePosTotals({
    items: [
      { priceAtSale: 22000, hppAtSale: 8500, qty: 2 },
      { priceAtSale: 24000, hppAtSale: 11000, qty: 1 },
    ],
    discount: 8000,
    commissionPct: 20,
    fixedFee: 1000,
    amountPaid: 100000,
  });

  // grossTotal = 44000 + 24000 = 68000
  // customerPayable = 68000 - 8000 = 60000
  // channelFee = 20% of 60000 (12000) + 1000 = 13000
  // netTotal = 60000 - 13000 = 47000
  // totalHpp = 17000 + 11000 = 28000
  // grossProfit = 47000 - 28000 = 19000
  // changeAmount = 100000 - 60000 = 40000
  assert.equal(result.grossTotal, 68000);
  assert.equal(result.discount, 8000);
  assert.equal(result.customerPayable, 60000);
  assert.equal(result.channelFee, 13000);
  assert.equal(result.netTotal, 47000);
  assert.equal(result.totalHpp, 28000);
  assert.equal(result.grossProfit, 19000);
  assert.equal(result.changeAmount, 40000);
});

test('calculatePosTotals clamps excessive discount and handles zero commission walk-in', () => {
  const result = calculatePosTotals({
    items: [{ priceAtSale: 15000, hppAtSale: 5000, qty: 1 }],
    discount: 999999,
    commissionPct: 0,
    fixedFee: 0,
    amountPaid: 0,
  });

  assert.equal(result.grossTotal, 15000);
  assert.equal(result.discount, 15000);
  assert.equal(result.customerPayable, 0);
  assert.equal(result.channelFee, 0);
  assert.equal(result.netTotal, 0);
  assert.equal(result.changeAmount, 0);
});

test('calculateProductMargin handles normal and zero-price products safely', () => {
  const m1 = calculateProductMargin(20000, 8000);
  assert.equal(m1.grossProfit, 12000);
  assert.equal(m1.marginPct, 60);

  const m2 = calculateProductMargin(0, 5000);
  assert.equal(m2.grossProfit, -5000);
  assert.equal(m2.marginPct, 0);
});

test('validateHppAgainstSellingPrice blocks HPP strictly higher than sellingPrice and allows equal or lower', () => {
  const okNormal = validateHppAgainstSellingPrice(22000, 8500);
  assert.equal(okNormal.valid, true);
  assert.equal(okNormal.error, null);

  const okBreakEven = validateHppAgainstSellingPrice(15000, 15000);
  assert.equal(okBreakEven.valid, true);
  assert.equal(okBreakEven.error, null);

  const blocked = validateHppAgainstSellingPrice(18000, 20000);
  assert.equal(blocked.valid, false);
  assert.ok(blocked.error && blocked.error.includes('Rp 20.000') && blocked.error.includes('Rp 18.000'));
});

test('sanitizeProductForRole strictly strips currentHpp, grossProfit, and marginPct for cashier', () => {
  const raw = {
    id: 10,
    name: 'Kopi Susu Gula Aren',
    category: 'Kopi',
    sellingPrice: 22000,
    currentHpp: 8500,
    isActive: true,
    updatedAt: new Date('2026-11-23T00:00:00.000Z'),
  };

  const cashierView = sanitizeProductForRole(raw, 'cashier') as unknown as Record<string, unknown>;
  assert.equal(cashierView.name, 'Kopi Susu Gula Aren');
  assert.equal(cashierView.sellingPrice, 22000);
  assert.equal('currentHpp' in cashierView, false);
  assert.equal('grossProfit' in cashierView, false);
  assert.equal('marginPct' in cashierView, false);

  const ownerView = sanitizeProductForRole(raw, 'owner') as unknown as Record<string, unknown>;
  assert.equal(ownerView.currentHpp, 8500);
  assert.equal(ownerView.grossProfit, 13500);
  assert.equal(typeof ownerView.marginPct, 'number');
});

test('sanitizeTransactionForRole strictly strips hppAtSale, totalHpp, grossProfit, and marginPct for cashier', () => {
  const rawTx = {
    id: 100,
    invoiceNo: 'KL-1-20261123-1234',
    entryMode: 'pos',
    channelId: 1,
    channelName: 'Walk-in / Toko',
    cashierName: 'Nadia Putri',
    grossTotal: 44000,
    discount: 0,
    channelFee: 0,
    netTotal: 44000,
    amountPaid: 50000,
    changeAmount: 6000,
    paymentStatus: 'paid',
    transactedAt: new Date('2026-11-23T05:00:00.000Z'),
    items: [
      {
        id: 1,
        productId: 10,
        productNameSnapshot: 'Kopi Susu Gula Aren',
        qty: 2,
        priceAtSale: 22000,
        hppAtSale: 8500,
      },
    ],
  };

  const cashierTx = sanitizeTransactionForRole(rawTx, 'cashier') as unknown as Record<string, unknown>;
  assert.equal('totalHpp' in cashierTx, false);
  assert.equal('grossProfit' in cashierTx, false);
  assert.equal('marginPct' in cashierTx, false);
  const cItem = (cashierTx.items as Array<Record<string, unknown>>)[0];
  assert.equal('hppAtSale' in cItem, false);
  assert.equal('lineHpp' in cItem, false);
  assert.equal('lineProfit' in cItem, false);
  assert.equal(cItem.lineTotal, 44000);

  const ownerTx = sanitizeTransactionForRole(rawTx, 'owner') as unknown as Record<string, unknown>;
  assert.equal(ownerTx.totalHpp, 17000);
  assert.equal(ownerTx.grossProfit, 27000);
  const oItem = (ownerTx.items as Array<Record<string, unknown>>)[0];
  assert.equal(oItem.hppAtSale, 8500);
});

test('default marketing channels include Walk-in (default 0%), WA (0%), IG/TikTok (0%), GoFood/GrabFood (20%)', () => {
  const defaults = getDefaultMarketingChannelsSeed();
  assert.equal(defaults.length, 4);
  assert.equal(defaults.find((c) => c.isDefault)?.name, 'Walk-in / Toko');
  assert.equal(defaults.find((c) => c.name.includes('GoFood'))?.commissionPct, '20.00');
});

test('generateInvoiceNo builds structured invoice string', () => {
  const inv = generateInvoiceNo(1, new Date('2026-11-23T10:00:00Z'), 42);
  assert.equal(inv, 'KL-1-20261123-0042');
});

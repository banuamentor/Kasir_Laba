import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReceiptWhatsAppText,
  buildWhatsAppShareUrl,
  computeAnalyticsReport,
  computeInvoicePaymentBreakdown,
  extractInvoiceSequence,
  formatSequentialInvoiceNumber,
  normalizeIndonesianWhatsAppPhone,
  resolveAnalyticsPeriodRange,
  sortTopProducts,
} from './analytics';

test('resolveAnalyticsPeriodRange handles today, 7d, month, quarter, and custom presets', () => {
  const fixedNow = new Date(2026, 10, 25, 10, 0, 0); // 2026-11-25 local

  const today = resolveAnalyticsPeriodRange({ preset: 'today', now: fixedNow });
  assert.equal(today.startDate, '2026-11-25');
  assert.equal(today.endDate, '2026-11-25');
  assert.equal(today.granularity, 'day');

  const sevenDays = resolveAnalyticsPeriodRange({ preset: '7d', now: fixedNow });
  assert.equal(sevenDays.startDate, '2026-11-19');
  assert.equal(sevenDays.endDate, '2026-11-25');
  assert.equal(sevenDays.granularity, 'day');

  const month = resolveAnalyticsPeriodRange({ preset: 'month', now: fixedNow });
  assert.equal(month.startDate, '2026-11-01');
  assert.equal(month.endDate, '2026-11-25');

  const quarter = resolveAnalyticsPeriodRange({ preset: 'quarter', now: fixedNow });
  assert.equal(quarter.startDate, '2026-10-01');
  assert.equal(quarter.endDate, '2026-11-25');
  assert.equal(quarter.granularity, 'month');

  // Reversed custom dates are normalized cleanly
  const custom = resolveAnalyticsPeriodRange({
    preset: 'custom',
    startDate: '2026-11-20',
    endDate: '2026-11-05',
    now: fixedNow,
  });
  assert.equal(custom.startDate, '2026-11-05');
  assert.equal(custom.endDate, '2026-11-20');
  assert.equal(custom.granularity, 'day');
});

test('computeAnalyticsReport calculates exact 4-layer P&L, top products, and channel effectiveness', () => {
  const period = resolveAnalyticsPeriodRange({
    preset: 'custom',
    startDate: '2026-11-20',
    endDate: '2026-11-25',
  });

  const report = computeAnalyticsReport({
    period,
    transactions: [
      {
        id: 1,
        channelId: 1,
        channelName: 'Walk-in / Toko',
        grossTotal: 110000,
        discount: 10000,
        channelFee: 0,
        netTotal: 100000,
        transactedAt: '2026-11-21T08:00:00.000Z',
        items: [
          {
            productId: 10,
            productNameSnapshot: 'Es Kopi Susu Gula Aren',
            qty: 5,
            priceAtSale: 22000,
            hppAtSale: 8500,
          },
        ],
      },
      {
        id: 2,
        channelId: 4,
        channelName: 'GoFood / GrabFood',
        grossTotal: 104000,
        discount: 0,
        channelFee: 20800,
        netTotal: 83200,
        transactedAt: '2026-11-22T10:00:00.000Z',
        items: [
          {
            productId: 11,
            productNameSnapshot: 'Matcha Latte Dingin',
            qty: 4,
            priceAtSale: 26000,
            hppAtSale: 10500,
          },
        ],
      },
    ],
    expenses: [
      { category: 'Listrik & Air', amount: 30000 },
      { category: 'Bahan Kemasan Tambahan', amount: 20000 },
    ],
  });

  // 4-Layer P&L exact integer math
  assert.equal(report.pnl.grossRevenue, 214000);
  assert.equal(report.pnl.totalDiscount, 10000);
  assert.equal(report.pnl.totalChannelFee, 20800);
  assert.equal(report.pnl.totalDeductions, 30800);
  assert.equal(report.pnl.netRevenue, 183200);
  assert.equal(report.pnl.totalHpp, 5 * 8500 + 4 * 10500); // 42500 + 42000 = 84500
  assert.equal(report.pnl.grossProfit, 183200 - 84500); // 98700
  assert.equal(report.pnl.totalOpex, 50000);
  assert.equal(report.pnl.netProfit, 98700 - 50000); // 48700

  // Sort top products by qty vs profit
  const byQty = sortTopProducts(report.topProducts, 'qty');
  assert.equal(byQty[0].productName, 'Es Kopi Susu Gula Aren');
  assert.equal(byQty[0].qtySold, 5);

  const byProfit = sortTopProducts(report.topProducts, 'profit');
  assert.equal(byProfit[0].productName, 'Es Kopi Susu Gula Aren'); // 110000 - 42500 = 67500 vs 62000

  // Channel effectiveness
  assert.equal(report.channels.length, 2);
  const gofood = report.channels.find((c) => c.channelName === 'GoFood / GrabFood')!;
  assert.equal(gofood.aov, 104000);
  assert.equal(gofood.totalChannelFee, 20800);
  assert.equal(gofood.grossProfit, 83200 - 42000); // 41200
});

test('sequential invoice number formatting & extraction per month', () => {
  assert.equal(formatSequentialInvoiceNumber('202611', 1), 'INV-202611-0001');
  assert.equal(formatSequentialInvoiceNumber('2026-11', 42), 'INV-202611-0042');
  assert.equal(extractInvoiceSequence('INV-202611-0042', '202611'), 42);
  assert.equal(extractInvoiceSequence('INV-202610-0099', '202611'), 0);
});

test('computeInvoicePaymentBreakdown derives Lunas, DP, and Belum Lunas accurately', () => {
  const lunas = computeInvoicePaymentBreakdown({ customerPayable: 200000, dpAmount: 200000 });
  assert.equal(lunas.paymentStatusLabel, 'Lunas');
  assert.equal(lunas.remainingAmount, 0);

  const dp = computeInvoicePaymentBreakdown({ customerPayable: 200000, dpAmount: 75000 });
  assert.equal(dp.paymentStatusLabel, 'DP');
  assert.equal(dp.remainingAmount, 125000);

  const unpaid = computeInvoicePaymentBreakdown({ customerPayable: 200000, dpAmount: 0 });
  assert.equal(unpaid.paymentStatusLabel, 'Belum Lunas');
  assert.equal(unpaid.remainingAmount, 200000);
});

test('WhatsApp phone normalization converts Indonesian 08... numbers to 628...', () => {
  assert.equal(normalizeIndonesianWhatsAppPhone('0812-8840-1122'), '6281288401122');
  assert.equal(normalizeIndonesianWhatsAppPhone('+62 813 9021 4477'), '6281390214477');
  assert.ok(buildWhatsAppShareUrl('Halo', '08123456789').startsWith('https://wa.me/628123456789?text='));
});

test('buildReceiptWhatsAppText shows optional customerName and strictly hides internal notes', () => {
  const baseTx = {
    id: 1,
    invoiceNo: 'KL-1-20261126-9001',
    entryMode: 'pos' as const,
    channelId: 1,
    channelName: 'Walk-in / Toko',
    cashierName: 'Rina',
    grossTotal: 44000,
    discount: 0,
    customerPayable: 44000,
    channelFee: 0,
    netTotal: 44000,
    amountPaid: 50000,
    changeAmount: 6000,
    paymentStatus: 'paid',
    customerName: 'Ibu Sari',
    notes: 'RAHASIA_INTERNAL_PROMO_TETANGGA',
    transactedAt: '2026-11-26T08:00:00.000Z',
    items: [
      {
        id: 1,
        productId: 10,
        productNameSnapshot: 'Es Kopi Susu Gula Aren',
        qty: 2,
        priceAtSale: 22000,
        lineTotal: 44000,
      },
    ],
  };

  const withBuyer = buildReceiptWhatsAppText(baseTx);
  assert.ok(withBuyer.includes('Pembeli: Ibu Sari'));
  assert.ok(!withBuyer.includes('RAHASIA_INTERNAL_PROMO_TETANGGA'));

  const withoutBuyer = buildReceiptWhatsAppText({ ...baseTx, customerName: null });
  assert.ok(!withoutBuyer.includes('Pembeli:'));
  assert.ok(!withoutBuyer.includes('RAHASIA_INTERNAL_PROMO_TETANGGA'));
});

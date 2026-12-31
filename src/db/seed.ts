import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db, ensureDatabaseSchema } from './index.ts';
import {
  adminAuditLogs,
  marketingChannels,
  operationalExpenses,
  productHppHistory,
  products,
  tenants,
  transactionItems,
  transactions,
  users,
} from './schema.ts';
import { calculatePosTotals, getDefaultMarketingChannelsSeed } from '../utils/pos.ts';
import { getPreviousMonthRange, toLocalMonthInputValue } from '../utils/bookkeeping.ts';

let seedPromise: Promise<void> | null = null;
let seeded = false;

/**
 * Lazy, idempotent database seeder.
 * Runs at most once per server boot on first API request (no eager startup probe).
 */
export async function ensureSeedData(): Promise<void> {
  if (seeded) return;
  if (!seedPromise) {
    seedPromise = runSeed()
      .then(() => {
        seeded = true;
      })
      .catch((err) => {
        seedPromise = null;
        throw err;
      });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  await ensureDatabaseSchema();

  const existingAdmin = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, 'admin@kasirlaba.id'))
    .limit(1);

  if (existingAdmin.length === 0) {
    await seedStage1Core();
  }

  // Always idempotently ensure Stage 2 default marketing channels & sample products exist
  await seedStage2Defaults();

  // Always idempotently ensure Stage 3 sample OpEx & dated historical HPP points exist
  await seedStage3BookkeepingDefaults();

  // Always idempotently ensure Stage 4 business profile defaults & sample analytics transactions exist
  await seedStage4AnalyticsDefaults();
}

async function seedStage1Core(): Promise<void> {
  const [adminHash, ownerHash, cashierHash] = await Promise.all([
    bcrypt.hash('Admin123!', 10),
    bcrypt.hash('Owner123!', 10),
    bcrypt.hash('Kasir123!', 10),
  ]);

  const insertedAdmin = await db
    .insert(users)
    .values({
      name: 'Raka Pratama',
      email: 'admin@kasirlaba.id',
      passwordHash: adminHash,
      role: 'super_admin',
      mustChangePassword: false,
      tenantId: null,
      createdBy: null,
      isActive: true,
    })
    .onConflictDoNothing({ target: users.email })
    .returning();

  let adminId = insertedAdmin[0]?.id;
  if (!adminId) {
    const found = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, 'admin@kasirlaba.id'))
      .limit(1);
    adminId = found[0]?.id;
  }

  const insertedKopi = await db
    .insert(tenants)
    .values({
      name: 'Kopi Kita Nusantara',
      slug: 'kopi-kita',
      businessType: 'Kedai Kopi & Bakery',
      plan: 'pro',
      monthlyFeeRp: 249000,
      monthlyRevenueTargetRp: 45000000,
      phone: '0812-8840-1122',
      address: 'Jl. Kemang Raya No. 18, Jakarta Selatan',
      isActive: true,
    })
    .onConflictDoNothing({ target: tenants.slug })
    .returning();

  let kopiTenantId = insertedKopi[0]?.id;
  if (!kopiTenantId) {
    const found = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, 'kopi-kita'))
      .limit(1);
    kopiTenantId = found[0]?.id;
  }

  const insertedWarung = await db
    .insert(tenants)
    .values({
      name: 'Warung Nusantara Ibu Sari',
      slug: 'warung-ibu-sari',
      businessType: 'Kuliner Rumahan',
      plan: 'starter',
      monthlyFeeRp: 99000,
      monthlyRevenueTargetRp: 18500000,
      phone: '0813-9021-4477',
      address: 'Jl. Dago Atas No. 42, Bandung',
      isActive: true,
    })
    .onConflictDoNothing({ target: tenants.slug })
    .returning();

  let warungTenantId = insertedWarung[0]?.id;
  if (!warungTenantId) {
    const found = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, 'warung-ibu-sari'))
      .limit(1);
    warungTenantId = found[0]?.id;
  }

  const insertedOwner = await db
    .insert(users)
    .values({
      name: 'Budi Santoso',
      email: 'owner@kopikita.id',
      passwordHash: ownerHash,
      role: 'owner',
      mustChangePassword: false,
      tenantId: kopiTenantId ?? null,
      createdBy: adminId ?? null,
      isActive: true,
    })
    .onConflictDoNothing({ target: users.email })
    .returning();

  const insertedCashier = await db
    .insert(users)
    .values({
      name: 'Nadia Putri',
      email: 'kasir@kopikita.id',
      passwordHash: cashierHash,
      role: 'cashier',
      mustChangePassword: false,
      tenantId: kopiTenantId ?? null,
      createdBy: adminId ?? null,
      isActive: true,
    })
    .onConflictDoNothing({ target: users.email })
    .returning();

  const insertedSari = await db
    .insert(users)
    .values({
      name: 'Sari Wulandari',
      email: 'sari@warungnusantara.id',
      passwordHash: ownerHash,
      role: 'owner',
      mustChangePassword: true,
      tenantId: warungTenantId ?? null,
      createdBy: adminId ?? null,
      isActive: true,
    })
    .onConflictDoNothing({ target: users.email })
    .returning();

  if (adminId && kopiTenantId && insertedOwner[0]) {
    await db.insert(adminAuditLogs).values([
      {
        adminId,
        targetUserId: insertedOwner[0].id,
        targetTenantId: kopiTenantId,
        action: 'CREATE_TENANT',
        reason: 'Inisialisasi Tenant Awal',
        metadata: JSON.stringify({
          tenantName: 'Kopi Kita Nusantara',
          plan: 'pro',
          ownerEmail: 'owner@kopikita.id',
        }),
      },
      ...(insertedCashier[0]
        ? [
            {
              adminId,
              targetUserId: insertedCashier[0].id,
              targetTenantId: kopiTenantId,
              action: 'CREATE_USER',
              reason: 'Penambahan Kasir Gerai',
              metadata: JSON.stringify({
                role: 'cashier',
                email: 'kasir@kopikita.id',
              }),
            },
          ]
        : []),
      ...(insertedSari[0] && warungTenantId
        ? [
            {
              adminId,
              targetUserId: insertedSari[0].id,
              targetTenantId: warungTenantId,
              action: 'CREATE_TENANT',
              reason: 'Inisialisasi Tenant UMKM Starter',
              metadata: JSON.stringify({
                tenantName: 'Warung Nusantara Ibu Sari',
                plan: 'starter',
                ownerEmail: 'sari@warungnusantara.id',
              }),
            },
          ]
        : []),
    ]);
  }
}

async function seedStage2Defaults(): Promise<void> {
  const allTenants = await db.select().from(tenants);
  const defaultChannels = getDefaultMarketingChannelsSeed();

  for (const tenant of allTenants) {
    const existingChannels = await db
      .select({ id: marketingChannels.id })
      .from(marketingChannels)
      .where(eq(marketingChannels.tenantId, tenant.id))
      .limit(1);

    if (existingChannels.length === 0) {
      await db.insert(marketingChannels).values(
        defaultChannels.map((ch) => ({
          tenantId: tenant.id,
          name: ch.name,
          commissionPct: ch.commissionPct,
          fixedFee: ch.fixedFee,
          isDefault: ch.isDefault,
        }))
      );
    }

    const existingProducts = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.tenantId, tenant.id))
      .limit(1);

    if (existingProducts.length === 0) {
      if (tenant.slug === 'kopi-kita') {
        const ownerRows = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, 'owner@kopikita.id'))
          .limit(1);
        const ownerId = ownerRows[0]?.id ?? null;

        const insertedProducts = await db
          .insert(products)
          .values([
            {
              tenantId: tenant.id,
              name: 'Es Kopi Susu Gula Aren',
              category: 'Kopi',
              sellingPrice: 22000,
              currentHpp: 8500,
              isActive: true,
            },
            {
              tenantId: tenant.id,
              name: 'Iced Americano Gayo',
              category: 'Kopi',
              sellingPrice: 18000,
              currentHpp: 5200,
              isActive: true,
            },
            {
              tenantId: tenant.id,
              name: 'Matcha Latte Dingin',
              category: 'Non-Kopi',
              sellingPrice: 26000,
              currentHpp: 10500,
              isActive: true,
            },
            {
              tenantId: tenant.id,
              name: 'Es Teh Leci Segar',
              category: 'Non-Kopi',
              sellingPrice: 16000,
              currentHpp: 4800,
              isActive: true,
            },
            {
              tenantId: tenant.id,
              name: 'Butter Croissant',
              category: 'Bakery',
              sellingPrice: 24000,
              currentHpp: 11000,
              isActive: true,
            },
            {
              tenantId: tenant.id,
              name: 'Roti Bakar Cokelat Keju',
              category: 'Makanan',
              sellingPrice: 20000,
              currentHpp: 8000,
              isActive: true,
            },
          ])
          .returning();

        const kopiSusu = insertedProducts.find((p) => p.name === 'Es Kopi Susu Gula Aren');
        if (kopiSusu) {
          await db.insert(productHppHistory).values({
            tenantId: tenant.id,
            productId: kopiSusu.id,
            oldHpp: 7800,
            newHpp: 8500,
            reason: 'Penyesuaian harga susu segar & gula aren organik',
            changedBy: ownerId,
          });
        }
      } else if (tenant.slug === 'warung-ibu-sari') {
        await db.insert(products).values([
          {
            tenantId: tenant.id,
            name: 'Nasi Ayam Goreng Lengkuas',
            category: 'Makanan',
            sellingPrice: 25000,
            currentHpp: 13500,
            isActive: true,
          },
          {
            tenantId: tenant.id,
            name: 'Soto Ayam Kampung',
            category: 'Makanan',
            sellingPrice: 22000,
            currentHpp: 11000,
            isActive: true,
          },
          {
            tenantId: tenant.id,
            name: 'Es Teh Manis Jumbo',
            category: 'Minuman',
            sellingPrice: 6000,
            currentHpp: 1800,
            isActive: true,
          },
        ]);
      }
    }
  }
}

async function seedStage3BookkeepingDefaults(): Promise<void> {
  const kopiTenantRows = await db
    .select()
    .from(tenants)
    .where(eq(tenants.slug, 'kopi-kita'))
    .limit(1);

  const kopiTenant = kopiTenantRows[0];
  if (!kopiTenant) return;

  const ownerRows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, 'owner@kopikita.id'))
    .limit(1);
  const ownerId = ownerRows[0]?.id ?? null;

  // 1. Ensure Es Kopi Susu Gula Aren has at least 2 dated historical HPP points
  //    (e.g. 40 days ago: 7200 -> 7800, 10 days ago: 7800 -> 8500) so backdated HPP lookup is immediately testable.
  const kopiProducts = await db
    .select()
    .from(products)
    .where(eq(products.tenantId, kopiTenant.id));
  const kopiSusu = kopiProducts.find((p) => p.name === 'Es Kopi Susu Gula Aren');

  if (kopiSusu) {
    const existingHistory = await db
      .select()
      .from(productHppHistory)
      .where(eq(productHppHistory.productId, kopiSusu.id));

    if (existingHistory.length <= 1) {
      const nowMs = Date.now();
      const fortyDaysAgo = new Date(nowMs - 40 * 24 * 60 * 60 * 1000);
      const tenDaysAgo = new Date(nowMs - 10 * 24 * 60 * 60 * 1000);

      if (existingHistory.length === 1) {
        // Backdate the single initial entry to 10 days ago and add an earlier 40-days-ago entry
        await db
          .update(productHppHistory)
          .set({ effectiveFrom: tenDaysAgo })
          .where(eq(productHppHistory.id, existingHistory[0].id));
        await db.insert(productHppHistory).values({
          tenantId: kopiTenant.id,
          productId: kopiSusu.id,
          oldHpp: 7200,
          newHpp: 7800,
          effectiveFrom: fortyDaysAgo,
          reason: 'Kenaikan harga biji kopi robusta & cup 16oz',
          changedBy: ownerId,
        });
      } else {
        await db.insert(productHppHistory).values([
          {
            tenantId: kopiTenant.id,
            productId: kopiSusu.id,
            oldHpp: 7200,
            newHpp: 7800,
            effectiveFrom: fortyDaysAgo,
            reason: 'Kenaikan harga biji kopi robusta & cup 16oz',
            changedBy: ownerId,
          },
          {
            tenantId: kopiTenant.id,
            productId: kopiSusu.id,
            oldHpp: 7800,
            newHpp: 8500,
            effectiveFrom: tenDaysAgo,
            reason: 'Penyesuaian harga susu segar & gula aren organik',
            changedBy: ownerId,
          },
        ]);
      }
    }
  }

  // 2. Seed sample operational expenses for Kopi Kita Nusantara if none exist yet
  const existingOpex = await db
    .select({ id: operationalExpenses.id })
    .from(operationalExpenses)
    .where(eq(operationalExpenses.tenantId, kopiTenant.id))
    .limit(1);

  if (existingOpex.length === 0) {
    const currentMonth = toLocalMonthInputValue(new Date());
    const { previousMonth } = getPreviousMonthRange(currentMonth);

    await db.insert(operationalExpenses).values([
      // Previous month recurring expenses (ready for "Salin Biaya Rutin Bulan Lalu"!)
      {
        tenantId: kopiTenant.id,
        category: 'Sewa Tempat',
        amount: 4500000,
        expenseDate: `${previousMonth}-01`,
        isRecurring: true,
        notes: 'Sewa kios Jl. Kemang Raya bulanan',
        createdBy: ownerId,
      },
      {
        tenantId: kopiTenant.id,
        category: 'Gaji Karyawan',
        amount: 3200000,
        expenseDate: `${previousMonth}-25`,
        isRecurring: true,
        notes: 'Gaji pokok kasir & barista shift penuh',
        createdBy: ownerId,
      },
      {
        tenantId: kopiTenant.id,
        category: 'Listrik & Air',
        amount: 850000,
        expenseDate: `${previousMonth}-20`,
        isRecurring: true,
        notes: 'Token listrik mesin espresso & tagihan air',
        createdBy: ownerId,
      },
      // Current month non-recurring expenses
      {
        tenantId: kopiTenant.id,
        category: 'Bahan Kemasan Tambahan',
        amount: 320000,
        expenseDate: `${currentMonth}-04`,
        isRecurring: false,
        notes: 'Cup sealer, sedotan kertas, dan kantong takeaway',
        createdBy: ownerId,
      },
      {
        tenantId: kopiTenant.id,
        category: 'Iklan & Promosi',
        amount: 250000,
        expenseDate: `${currentMonth}-10`,
        isRecurring: false,
        notes: 'Boost Instagram Reels menu Es Kopi Susu',
        createdBy: ownerId,
      },
    ]);
  }
}

async function seedStage4AnalyticsDefaults(): Promise<void> {
  const kopiTenantRows = await db
    .select()
    .from(tenants)
    .where(eq(tenants.slug, 'kopi-kita'))
    .limit(1);

  const kopiTenant = kopiTenantRows[0];
  if (!kopiTenant) return;

  // 1. Ensure business profile defaults (WhatsApp & Bank/QRIS info) are populated if empty
  if (!kopiTenant.whatsappNumber || !kopiTenant.bankInfo) {
    await db
      .update(tenants)
      .set({
        whatsappNumber: kopiTenant.whatsappNumber || '0812-8840-1122',
        bankInfo:
          kopiTenant.bankInfo ||
          'BCA 5420-8812-90 a.n. Kopi Kita Nusantara · QRIS resmi tersedia di kasir',
      })
      .where(eq(tenants.id, kopiTenant.id));
  }

  // 2. Seed realistic multi-channel transactions across the past 10 days idempotently
  const existingTx = await db
    .select({ id: transactions.id, invoiceNo: transactions.invoiceNo })
    .from(transactions)
    .where(eq(transactions.tenantId, kopiTenant.id));

  if (existingTx.some((t) => /-SD\d{2}$/.test(t.invoiceNo)) || existingTx.length >= 8) return;

  const [tenantUsers, tenantProducts, tenantChannels] = await Promise.all([
    db.select().from(users).where(eq(users.tenantId, kopiTenant.id)),
    db.select().from(products).where(eq(products.tenantId, kopiTenant.id)),
    db.select().from(marketingChannels).where(eq(marketingChannels.tenantId, kopiTenant.id)),
  ]);

  const ownerUser = tenantUsers.find((u) => u.role === 'owner') ?? tenantUsers[0];
  const cashierUser = tenantUsers.find((u) => u.role === 'cashier') ?? ownerUser;
  if (!ownerUser || !cashierUser || tenantProducts.length === 0 || tenantChannels.length === 0) {
    return;
  }

  const findProduct = (partial: string) =>
    tenantProducts.find((p) => p.name.toLowerCase().includes(partial.toLowerCase())) ??
    tenantProducts[0];

  const findChannel = (partial: string) =>
    tenantChannels.find((c) => c.name.toLowerCase().includes(partial.toLowerCase())) ??
    tenantChannels[0];

  const walkIn = findChannel('walk-in');
  const goFood = findChannel('gofood');
  const whatsApp = findChannel('whatsapp');
  const igTikTok = findChannel('instagram');

  const kopiSusu = findProduct('gula aren');
  const americano = findProduct('americano');
  const matcha = findProduct('matcha');
  const tehLeci = findProduct('leci');
  const croissant = findProduct('croissant');
  const rotiBakar = findProduct('roti bakar');

  const sampleOrders = [
    {
      daysAgo: 8,
      hour: 10,
      userId: cashierUser.id,
      entryMode: 'pos',
      channel: walkIn,
      discount: 0,
      items: [
        { prod: kopiSusu, qty: 6 },
        { prod: croissant, qty: 4 },
      ],
    },
    {
      daysAgo: 7,
      hour: 14,
      userId: cashierUser.id,
      entryMode: 'pos',
      channel: goFood,
      discount: 0,
      items: [
        { prod: kopiSusu, qty: 8 },
        { prod: matcha, qty: 3 },
      ],
    },
    {
      daysAgo: 6,
      hour: 11,
      userId: ownerUser.id,
      entryMode: 'manual_log',
      channel: whatsApp,
      discount: 10000,
      items: [
        { prod: kopiSusu, qty: 10 },
        { prod: rotiBakar, qty: 5 },
      ],
    },
    {
      daysAgo: 5,
      hour: 16,
      userId: cashierUser.id,
      entryMode: 'pos',
      channel: walkIn,
      discount: 0,
      items: [
        { prod: americano, qty: 7 },
        { prod: croissant, qty: 5 },
      ],
    },
    {
      daysAgo: 4,
      hour: 13,
      userId: cashierUser.id,
      entryMode: 'pos',
      channel: igTikTok,
      discount: 5000,
      items: [
        { prod: matcha, qty: 6 },
        { prod: tehLeci, qty: 4 },
      ],
    },
    {
      daysAgo: 3,
      hour: 15,
      userId: cashierUser.id,
      entryMode: 'pos',
      channel: goFood,
      discount: 0,
      items: [
        { prod: kopiSusu, qty: 9 },
        { prod: rotiBakar, qty: 4 },
      ],
    },
    {
      daysAgo: 1,
      hour: 10,
      userId: ownerUser.id,
      entryMode: 'manual_log',
      channel: whatsApp,
      discount: 15000,
      items: [
        { prod: kopiSusu, qty: 12 },
        { prod: croissant, qty: 6 },
        { prod: americano, qty: 4 },
      ],
    },
    {
      daysAgo: 0,
      hour: 9,
      userId: cashierUser.id,
      entryMode: 'pos',
      channel: walkIn,
      discount: 0,
      items: [
        { prod: kopiSusu, qty: 5 },
        { prod: matcha, qty: 2 },
        { prod: tehLeci, qty: 3 },
      ],
    },
  ];

  const now = new Date();
  for (let i = 0; i < sampleOrders.length; i++) {
    const order = sampleOrders[i];
    const txDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - order.daysAgo,
      order.hour,
      15 + i * 3,
      0
    );

    const calc = calculatePosTotals({
      items: order.items.map((it) => ({
        priceAtSale: Number(it.prod.sellingPrice),
        hppAtSale: Number(it.prod.currentHpp),
        qty: it.qty,
      })),
      discount: order.discount,
      commissionPct: Number(order.channel.commissionPct),
      fixedFee: Number(order.channel.fixedFee),
    });

    const ymd = `${txDate.getFullYear()}${String(txDate.getMonth() + 1).padStart(2, '0')}${String(
      txDate.getDate()
    ).padStart(2, '0')}`;
    const invoiceNo = `KL-${ymd}-SD${String(i + 1).padStart(2, '0')}`;

    const [insertedTx] = await db
      .insert(transactions)
      .values({
        tenantId: kopiTenant.id,
        userId: order.userId,
        invoiceNo,
        entryMode: order.entryMode,
        channelId: order.channel.id,
        grossTotal: calc.grossTotal,
        discount: calc.discount,
        channelFee: calc.channelFee,
        netTotal: calc.netTotal,
        amountPaid: calc.amountPaid,
        changeAmount: calc.changeAmount,
        paymentStatus: 'paid',
        transactedAt: txDate,
      })
      .returning();

    if (insertedTx) {
      await db.insert(transactionItems).values(
        order.items.map((it) => ({
          tenantId: kopiTenant.id,
          transactionId: insertedTx.id,
          productId: it.prod.id,
          productNameSnapshot: it.prod.name,
          qty: it.qty,
          priceAtSale: Number(it.prod.sellingPrice),
          hppAtSale: Number(it.prod.currentHpp),
        }))
      );
    }
  }
}



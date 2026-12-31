import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Minus,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type {
  MarketingChannelDTO,
  ProductDTO,
  TenantInfo,
  TransactionDTO,
} from '../../types/kasirlaba';
import { formatRupiah, parseRupiahInput } from '../../utils/kasirlaba';
import { calculatePosTotals } from '../../utils/pos';
import { DigitalReceiptModal } from './DigitalReceiptModal';

interface PosScreenProps {
  tenant: TenantInfo | null;
  isOwner?: boolean;
  products: ProductDTO[];
  channels: MarketingChannelDTO[];
  isLoading: boolean;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onTransactionCreated: (tx: TransactionDTO) => void;
  onCreateFormalInvoice?: (tx: TransactionDTO) => void;
  onBack?: () => void;
}

interface CartEntry {
  product: ProductDTO;
  qty: number;
}

const QUICK_CASH_AMOUNTS = [20000, 50000, 100000];

export function PosScreen({
  tenant,
  isOwner = false,
  products,
  channels,
  isLoading,
  authFetch,
  onTransactionCreated,
  onCreateFormalInvoice,
  onBack,
}: PosScreenProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartHistory, setCartHistory] = useState<CartEntry[][]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<number | null>(null);
  const [discountInput, setDiscountInput] = useState('');
  const [amountPaidInput, setAmountPaidInput] = useState('');
  const [customerNameInput, setCustomerNameInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receiptTx, setReceiptTx] = useState<TransactionDTO | null>(null);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of activeProducts) {
      set.add(p.category);
    }
    return ['Semua', ...Array.from(set)];
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategory !== 'Semua' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    });
  }, [activeProducts, search, selectedCategory]);

  const activeChannel = useMemo(() => {
    if (selectedChannelId !== null) {
      const found = channels.find((c) => c.id === selectedChannelId);
      if (found) return found;
    }
    return channels.find((c) => c.isDefault) ?? channels[0] ?? null;
  }, [channels, selectedChannelId]);

  const qtyMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of cart) {
      map.set(entry.product.id, entry.qty);
    }
    return map;
  }, [cart]);

  const totalItemsCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.qty, 0),
    [cart]
  );

  const discountVal = parseRupiahInput(discountInput);
  const parsedAmountPaid =
    amountPaidInput.trim() === '' ? undefined : parseRupiahInput(amountPaidInput);

  const totals = useMemo(
    () =>
      calculatePosTotals({
        items: cart.map((entry) => ({
          priceAtSale: entry.product.sellingPrice,
          hppAtSale: 0, // Never calculated or exposed on POS screen
          qty: entry.qty,
        })),
        discount: discountVal,
        commissionPct: activeChannel?.commissionPct ?? 0,
        fixedFee: activeChannel?.fixedFee ?? 0,
        amountPaid: parsedAmountPaid,
      }),
    [cart, discountVal, activeChannel, parsedAmountPaid]
  );

  const isUnderpaid =
    parsedAmountPaid !== undefined && parsedAmountPaid < totals.customerPayable;

  const pushCartSnapshot = (currentCart: CartEntry[]) => {
    setCartHistory((prev) => [...prev.slice(-19), currentCart]);
  };

  const addToCart = (product: ProductDTO) => {
    setError(null);
    setCart((prev) => {
      pushCartSnapshot(prev);
      const idx = prev.findIndex((e) => e.product.id === product.id);
      if (idx === -1) return [...prev, { product, qty: 1 }];
      const next = [...prev];
      next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
      return next;
    });
  };

  const updateCartQty = (productId: number, delta: number) => {
    setError(null);
    setCart((prev) => {
      pushCartSnapshot(prev);
      return prev
        .map((entry) =>
          entry.product.id === productId
            ? { ...entry, qty: entry.qty + delta }
            : entry
        )
        .filter((entry) => entry.qty > 0);
    });
  };

  const handleUndoCartStep = () => {
    setError(null);
    setCartHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setCart(last);
      return prev.slice(0, -1);
    });
  };

  const clearCart = () => {
    if (cart.length > 0) {
      pushCartSnapshot(cart);
    }
    setCart([]);
    setDiscountInput('');
    setAmountPaidInput('');
    setCustomerNameInput('');
    setNotesInput('');
    setError(null);
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (cart.length === 0) {
      setError('Tambahkan minimal 1 produk ke keranjang.');
      return;
    }

    if (!activeChannel) {
      setError('Kanal pemasaran belum tersedia.');
      return;
    }

    if (isUnderpaid) {
      setError('Nominal uang diterima kurang dari tagihan pelanggan.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authFetch('/api/tenant/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: activeChannel.id,
          entryMode: 'pos',
          discount: totals.discount,
          amountPaid:
            parsedAmountPaid !== undefined ? parsedAmountPaid : totals.customerPayable,
          customerName: customerNameInput.trim() || null,
          notes: notesInput.trim() || null,
          items: cart.map((c) => ({ productId: c.product.id, qty: c.qty })),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan transaksi.');
        return;
      }

      const savedTx = data.transaction as TransactionDTO;
      onTransactionCreated(savedTx);
      setReceiptTx(savedTx);
      setMobileCartOpen(false);
      setCart([]);
      setCartHistory([]);
      setDiscountInput('');
      setAmountPaidInput('');
      setCustomerNameInput('');
      setNotesInput('');
    } catch {
      setError('Gagal terhubung ke server saat menyimpan transaksi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderCartPanelContent = (idPrefix: string, isMobileDrawer: boolean) => (
    <form
      onSubmit={handleCheckout}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* Cart Header (Pinned Top) */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <ShoppingBag className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <h2 className="truncate font-display text-sm font-bold text-slate-950 lg:text-base">
            Keranjang
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
            ({totalItemsCount})
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {cartHistory.length > 0 && (
            <button
              type="button"
              onClick={handleUndoCartStep}
              title="Kembali ke langkah sebelumnya"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Urungkan</span>
            </button>
          )}
          {cart.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-red-700 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hapus</span>
            </button>
          )}
        </div>
      </div>

      {/* Single Scrollable Middle Pane (Items + Channel + Discount/Cash Inputs) */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {cart.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
            <p className="text-sm font-medium text-slate-700">Keranjang masih kosong</p>
            <p className="mt-1 text-xs text-slate-500">
              Ketuk produk di katalog untuk mulai mencatat pesanan.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {cart.map((entry) => (
              <div key={entry.product.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {entry.product.name}
                  </p>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    {formatRupiah(entry.product.sellingPrice)} × {entry.qty} ={' '}
                    <span className="font-semibold text-slate-800">
                      {formatRupiah(entry.product.sellingPrice * entry.qty)}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Kurangi ${entry.product.name}`}
                    onClick={() => updateCartQty(entry.product.id, -1)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="w-6 text-center font-mono text-sm font-bold text-slate-950 tabular-nums">
                    {entry.qty}
                  </span>
                  <button
                    type="button"
                    aria-label={`Tambah ${entry.product.name}`}
                    onClick={() => updateCartQty(entry.product.id, 1)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Marketing Channel Selector */}
        <div>
          <label
            htmlFor={`${idPrefix}-channel`}
            className="block text-xs font-semibold text-slate-700"
          >
            Kanal Pemasaran
          </label>
          <select
            id={`${idPrefix}-channel`}
            value={activeChannel?.id ?? ''}
            onChange={(e) => setSelectedChannelId(Number(e.target.value))}
            className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white pl-3 pr-8 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          >
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
                {ch.commissionPct > 0 || ch.fixedFee > 0
                  ? ` (Komisi ${ch.commissionPct}%${ch.fixedFee > 0 ? ` + ${formatRupiah(ch.fixedFee)}` : ''})`
                  : ' (0%)'}
              </option>
            ))}
          </select>
        </div>

        {/* Discount & Cash Paid */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor={`${idPrefix}-discount`}
              className="block text-xs font-semibold text-slate-700"
            >
              Diskon (Rp)
            </label>
            <input
              id={`${idPrefix}-discount`}
              type="text"
              inputMode="numeric"
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              placeholder="0"
              className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-paid`}
              className="block text-xs font-semibold text-slate-700"
            >
              Uang Diterima (Rp)
            </label>
            <input
              id={`${idPrefix}-paid`}
              type="text"
              inputMode="numeric"
              value={amountPaidInput}
              onChange={(e) => setAmountPaidInput(e.target.value)}
              placeholder={String(totals.customerPayable)}
              className="mt-1 block min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
        </div>

        {/* Quick Cash Chips */}
        {cart.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setAmountPaidInput(String(totals.customerPayable))}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900 whitespace-nowrap"
            >
              Uang Pas
            </button>
            {QUICK_CASH_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setAmountPaidInput(String(amt))}
                className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs font-medium text-slate-700 tabular-nums hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900 whitespace-nowrap"
              >
                {formatRupiah(amt)}
              </button>
            ))}
          </div>
        )}

        {/* Optional Buyer Name & Internal Description/Notes */}
        <div className="space-y-2.5 border-t border-slate-100 pt-2.5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`${idPrefix}-customer-name`}
                className="block text-xs font-semibold text-slate-700"
              >
                Nama Pembeli <span className="font-normal text-slate-400">(opsional)</span>
              </label>
              <span className="text-[11px] text-emerald-700">Tampil di struk</span>
            </div>
            <input
              id={`${idPrefix}-customer-name`}
              type="text"
              maxLength={120}
              value={customerNameInput}
              onChange={(e) => setCustomerNameInput(e.target.value)}
              placeholder="Contoh: Ibu Sari / Meja 4"
              className="mt-1 block min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`${idPrefix}-notes`}
                className="block text-xs font-semibold text-slate-700"
              >
                Deskripsi / Catatan <span className="font-normal text-slate-400">(opsional)</span>
              </label>
              <span className="text-[11px] text-slate-400">Tidak di struk</span>
            </div>
            <textarea
              id={`${idPrefix}-notes`}
              rows={2}
              maxLength={500}
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="Catatan internal usaha (tidak muncul di struk)"
              className="mt-1 block w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
          >
            {error}
          </div>
        )}
      </div>

      {/* Pinned Bottom Totals + Action Buttons (ALWAYS visible on PC, Tablet, and Mobile) */}
      <div className="shrink-0 space-y-2.5 border-t border-slate-200 bg-slate-50/90 px-4 py-3">
        <div className="space-y-1 text-xs">
          {totals.discount > 0 && (
            <div className="flex justify-between text-amber-800">
              <span>Diskon</span>
              <span className="font-mono tabular-nums">-{formatRupiah(totals.discount)}</span>
            </div>
          )}
          {totals.channelFee > 0 && (
            <div className="flex justify-between text-slate-500">
              <span>Komisi {activeChannel?.name}</span>
              <span className="font-mono tabular-nums">-{formatRupiah(totals.channelFee)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm font-bold text-slate-950">
            <span>Tagihan</span>
            <span className="font-mono tabular-nums">{formatRupiah(totals.customerPayable)}</span>
          </div>
          <div className="flex justify-between text-xs font-semibold text-emerald-800">
            <span>Kembalian</span>
            <span className="font-mono tabular-nums">
              {isUnderpaid ? 'Kurang bayar' : formatRupiah(totals.changeAmount)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (isMobileDrawer) {
                setMobileCartOpen(false);
              } else if (cart.length > 0) {
                clearCart();
              } else if (onBack) {
                onBack();
              }
            }}
            className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isMobileDrawer ? 'Kembali' : cart.length > 0 ? 'Batal' : 'Kembali'}</span>
          </button>

          <button
            type="submit"
            disabled={isSubmitting || cart.length === 0 || isUnderpaid}
            className="inline-flex min-h-[46px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 lg:gap-2 lg:px-4 lg:text-sm"
          >
            <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isSubmitting
                ? 'Menyimpan...'
                : `Simpan & Bayar ${formatRupiah(totals.customerPayable)}`}
            </span>
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="pb-20 md:pb-0">
      {/* Split-Screen Adaptive POS Layout:
          - Phone (< 768px): 2-col catalog + sticky bottom cart bar
          - Tablet (768-1024px): flexible catalog left + pinned 340px right cart panel
          - Desktop (> 1024px): wide catalog grid + pinned 380-400px right cart panel */}
      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        {/* Left Catalog Pane */}
        <section
          aria-label="Katalog Produk POS"
          className="min-w-0 flex-1"
        >
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Kembali</span>
              </button>
            )}
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari menu atau kategori..."
                aria-label="Cari produk di POS"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[44px] shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Product Grid */}
          {isLoading ? (
            <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              Belum ada produk aktif yang cocok dengan pencarian Anda.
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-3">
              {filteredProducts.map((prod) => {
                const qty = qtyMap.get(prod.id) ?? 0;
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => addToCart(prod)}
                    aria-label={`Tambah ${prod.name} harga ${formatRupiah(prod.sellingPrice)}`}
                    className={`group flex min-h-[112px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors active:scale-[0.99] sm:p-4 ${
                      qty > 0
                        ? 'border-emerald-600 bg-emerald-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="w-full">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-500">
                          {prod.category}
                        </span>
                        {qty > 0 && (
                          <span className="font-mono text-xs font-bold text-emerald-800 tabular-nums">
                            {qty}×
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm font-bold leading-snug text-slate-950">
                        {prod.name}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-emerald-800 tabular-nums">
                        {formatRupiah(prod.sellingPrice)}
                      </span>
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 group-hover:bg-emerald-700 group-hover:text-white">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Active Cart Pane (Tablet & Desktop — fixed viewport height, pinned footer always visible!) */}
        <aside
          aria-label="Keranjang Belanja & Pembayaran"
          className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:sticky md:top-20 md:flex md:h-[calc(100vh-6rem)] md:w-[330px] md:shrink-0 md:flex-col lg:w-[370px] xl:w-[400px]"
        >
          {renderCartPanelContent('desktop-pos', false)}
        </aside>
      </div>

      {/* Mobile Sticky Cart Bar above Bottom Nav (< 768px) */}
      <div className="fixed bottom-16 left-0 right-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          disabled={cart.length === 0}
          className="flex min-h-[48px] w-full items-center justify-between rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500"
        >
          <span className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="font-mono tabular-nums">{totalItemsCount} item</span>
          </span>
          <span className="font-mono tabular-nums">
            {cart.length > 0
              ? `Lanjut Bayar · ${formatRupiah(totals.customerPayable)}`
              : 'Pilih Produk'}
          </span>
        </button>
      </div>

      {/* Mobile Bottom Sheet Cart Drawer (Single scroll container + Back to Catalog button) */}
      {mobileCartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-950/55 backdrop-blur-xs md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang Pembayaran POS"
        >
          <div className="flex h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-2.5">
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Kembali ke Katalog</span>
              </button>
              <div className="h-1.5 w-10 rounded-full bg-slate-300" />
              <span className="w-14 text-right font-mono text-xs text-slate-500">
                {totalItemsCount} item
              </span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {renderCartPanelContent('mobile-pos', true)}
            </div>
          </div>
        </div>
      )}

      {/* Digital Receipt Modal */}
      <DigitalReceiptModal
        transaction={receiptTx}
        tenant={tenant}
        isOwner={isOwner}
        subtitle="Transaksi Berhasil Disimpan"
        primaryCloseLabel="Transaksi Baru"
        onClose={() => setReceiptTx(null)}
        onCreateFormalInvoice={
          isOwner && onCreateFormalInvoice
            ? (tx) => {
                setReceiptTx(null);
                onCreateFormalInvoice(tx);
              }
            : undefined
        }
      />
    </div>
  );
}

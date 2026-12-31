import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  BarChart3,
  Calendar,
  Download,
  History,
  Megaphone,
  ReceiptText,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AnalyticsPeriodPreset,
  AnalyticsTopProductDTO,
  OwnerAnalyticsReportDTO,
  TenantInfo,
} from '../../types/kasirlaba';
import { sortTopProducts } from '../../utils/analytics';
import { formatDateOnlyId, toLocalDateInputValue } from '../../utils/bookkeeping';
import { formatDateTimeId, formatRupiah } from '../../utils/kasirlaba';
import { generateFinancialReportPdf } from '../../utils/pdf-generator';
import { PaginationBar, usePagination } from '../PaginationBar';

interface OwnerAnalyticsDashboardProps {
  tenant: TenantInfo | null;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  refreshSignal?: number;
}

const PRESET_OPTIONS: Array<{ id: AnalyticsPeriodPreset; label: string }> = [
  { id: 'today', label: 'Hari Ini' },
  { id: '7d', label: '7 Hari Terakhir' },
  { id: 'month', label: 'Bulan Ini' },
  { id: 'quarter', label: 'Kuartal Ini' },
  { id: 'custom', label: 'Kustom' },
];

export function OwnerAnalyticsDashboard({
  tenant,
  authFetch,
  refreshSignal = 0,
}: OwnerAnalyticsDashboardProps) {
  const todayStr = useMemo(() => toLocalDateInputValue(new Date()), []);
  const [preset, setPreset] = useState<AnalyticsPeriodPreset>('month');
  const [customStart, setCustomStart] = useState(() => `${todayStr.slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState(todayStr);

  const [report, setReport] = useState<OwnerAnalyticsReportDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [topSortBy, setTopSortBy] = useState<'qty' | 'profit'>('qty');

  // Export PDF modal state
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfMode, setPdfMode] = useState<'active' | 'custom'>('active');
  const [pdfStart, setPdfStart] = useState(() => `${todayStr.slice(0, 7)}-01`);
  const [pdfEnd, setPdfEnd] = useState(todayStr);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ preset });
      if (preset === 'custom') {
        params.set('startDate', customStart);
        params.set('endDate', customEnd);
      }
      const res = await authFetch(`/api/tenant/analytics?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal memuat analitik keuangan.');
        return;
      }
      setReport(data.report as OwnerAnalyticsReportDTO);
    } catch {
      setError('Gagal terhubung ke server saat memuat analitik.');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, preset, customStart, customEnd]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics, refreshSignal]);

  const sortedTopProducts: AnalyticsTopProductDTO[] = useMemo(() => {
    if (!report) return [];
    return sortTopProducts(report.topProducts, topSortBy);
  }, [report, topSortBy]);

  const topProductsPagination = usePagination(sortedTopProducts, 10);
  const periodTxPagination = usePagination(report?.transactions ?? [], 10);
  const periodAuditPagination = usePagination(report?.auditLogs ?? [], 5);

  const handleOpenPdfModal = () => {
    if (report) {
      setPdfStart(report.period.startDate);
      setPdfEnd(report.period.endDate);
    }
    setPdfMode('active');
    setPdfModalOpen(true);
  };

  const handleGeneratePdf = async () => {
    setIsExportingPdf(true);
    setError(null);
    try {
      let targetReport = report;
      if (pdfMode === 'custom') {
        const params = new URLSearchParams({
          preset: 'custom',
          startDate: pdfStart,
          endDate: pdfEnd,
        });
        const res = await authFetch(`/api/tenant/analytics?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.report) {
          setError(data.error || 'Gagal memuat data untuk periode PDF.');
          return;
        }
        targetReport = data.report as OwnerAnalyticsReportDTO;
      }
      if (!targetReport) return;

      const { filename, byteSize } = generateFinancialReportPdf(targetReport, tenant);
      const kb = Math.max(1, Math.round(byteSize / 1024));
      setPdfFeedback(`Laporan ${filename} (${kb} KB) berhasil diunduh.`);
      setPdfModalOpen(false);
      window.setTimeout(() => setPdfFeedback(null), 5000);
    } catch {
      setError('Gagal membuat file PDF laporan keuangan.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Compute SVG chart coordinates for Omzet vs Estimasi Laba Kotor
  const chartData = report?.trend ?? [];
  const chartMaxVal = useMemo(() => {
    let maxV = 0;
    for (const pt of chartData) {
      if (pt.grossRevenue > maxV) maxV = pt.grossRevenue;
      if (pt.grossProfit > maxV) maxV = pt.grossProfit;
    }
    return maxV > 0 ? maxV : 100000;
  }, [chartData]);

  const pnl = report?.pnl;

  return (
    <div className="space-y-6">
      {/* Header + Global Period Filter + PDF Generator Trigger */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-950">
              Dashboard Analitik & Laba Rugi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {report
                ? `Periode aktif: ${report.period.label} (${formatDateOnlyId(report.period.startDate)} – ${formatDateOnlyId(report.period.endDate)})`
                : 'Ringkasan 4 lapis Laba Rugi berbasis snapshot HPP transaksi.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenPdfModal}
            disabled={!report || isLoading}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 sm:text-sm whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh Laporan Keuangan PDF
          </button>
        </div>

        {/* Global Period Selector */}
        <div className="flex flex-col gap-3 border-t border-slate-100 pt-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter Periode Analitik">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  preset === opt.id
                    ? 'bg-slate-950 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <span>Dari</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900"
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <span>s.d.</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {pdfFeedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 sm:text-sm"
        >
          {pdfFeedback}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : report && pnl ? (
        <>
          {/* 4-Layer P&L Summary Cards */}
          <section
            aria-label="Ringkasan 4 Lapis Laba Rugi"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {/* Layer 1: Omzet Kotor & Potongan */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">
                1. Omzet Kotor ({pnl.transactionCount} transaksi)
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                {formatRupiah(pnl.grossRevenue)}
              </p>
              <p className="mt-2 font-mono text-xs text-slate-500 tabular-nums">
                Potongan kanal & diskon: -{formatRupiah(pnl.totalDeductions)}
              </p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                Pendapatan Bersih: {formatRupiah(pnl.netRevenue)}
              </p>
            </div>

            {/* Layer 2: Total HPP */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">2. Total HPP (Snapshot)</p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                {formatRupiah(pnl.totalHpp)}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                SUM(hpp_at_sale × qty) terkunci per transaksi
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                Rasio HPP:{' '}
                {pnl.netRevenue > 0
                  ? `${Math.round((pnl.totalHpp / pnl.netRevenue) * 1000) / 10}%`
                  : '0%'}
              </p>
            </div>

            {/* Layer 3: Laba Kotor & OpEx */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">3. Laba Kotor & OpEx</p>
              <p className="mt-2 font-mono text-2xl font-bold text-emerald-800 tabular-nums">
                {formatRupiah(pnl.grossProfit)}
              </p>
              <p className="mt-2 font-mono text-xs text-slate-500 tabular-nums">
                Margin Kotor: {pnl.grossMarginPct}%
              </p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-amber-800 tabular-nums">
                Biaya Operasional (OpEx): -{formatRupiah(pnl.totalOpex)}
              </p>
            </div>

            {/* Layer 4: Estimasi Laba Bersih */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
              <p className="text-xs font-semibold text-emerald-900">4. Estimasi Laba Bersih</p>
              <p
                className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                  pnl.netProfit >= 0 ? 'text-emerald-900' : 'text-red-700'
                }`}
              >
                {formatRupiah(pnl.netProfit)}
              </p>
              <p className="mt-2 font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                Margin Bersih: {pnl.netMarginPct}%
              </p>
              <p className="mt-0.5 text-xs text-emerald-900/75">
                Laba Kotor dikurangi OpEx periode terpilih
              </p>
            </div>
          </section>

          {/* Trend Chart + Compact Laba Rugi Waterfall */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Trend Chart: Omzet vs Estimasi Laba Kotor */}
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-8">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  <div>
                    <h3 className="text-base font-bold text-slate-950">
                      Tren Omzet vs Estimasi Laba Kotor
                    </h3>
                    <p className="text-xs text-slate-500">
                      Pergerakan harian/bulanan selama {report.period.label.toLowerCase()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-xs bg-slate-900" />
                    Omzet Kotor
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-800">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                    Laba Kotor
                  </span>
                </div>
              </div>

              {chartData.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 py-12 text-center text-sm text-slate-500">
                  Belum ada data penjualan pada periode ini.
                </div>
              ) : (
                <div className="mt-5 overflow-x-auto">
                  <div className="min-w-[460px]">
                    <svg
                      viewBox="0 0 640 230"
                      className="h-56 w-full"
                      role="img"
                      aria-label="Grafik tren Omzet Kotor versus Estimasi Laba Kotor"
                    >
                      {/* Horizontal gridlines */}
                      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                        const y = 185 - ratio * 155;
                        const val = Math.round(chartMaxVal * ratio);
                        return (
                          <g key={ratio}>
                            <line
                              x1={68}
                              y1={y}
                              x2={624}
                              y2={y}
                              stroke="#E2E8F0"
                              strokeDasharray={ratio === 0 ? undefined : '3 3'}
                            />
                            <text
                              x={62}
                              y={y + 4}
                              textAnchor="end"
                              fill="#64748B"
                              fontSize="10"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {val >= 1000000
                                ? `${(val / 1000000).toFixed(1)}jt`
                                : val >= 1000
                                  ? `${Math.round(val / 1000)}rb`
                                  : String(val)}
                            </text>
                          </g>
                        );
                      })}

                      {/* Grouped Bars per bucket */}
                      {chartData.map((pt, idx) => {
                        const plotWidth = 550;
                        const slotWidth = plotWidth / Math.max(1, chartData.length);
                        const barWidth = Math.max(6, Math.min(20, slotWidth * 0.34));
                        const centerX = 72 + slotWidth * idx + slotWidth / 2;

                        const revHeight = Math.max(
                          pt.grossRevenue > 0 ? 3 : 0,
                          (pt.grossRevenue / chartMaxVal) * 155
                        );
                        const profHeight = Math.max(
                          pt.grossProfit > 0 ? 3 : 0,
                          (Math.max(0, pt.grossProfit) / chartMaxVal) * 155
                        );

                        const step = Math.ceil(chartData.length / 7);
                        const isLast = idx === chartData.length - 1;
                        const showLabel =
                          chartData.length <= 10 ||
                          isLast ||
                          (idx % step === 0 && chartData.length - 1 - idx >= Math.max(2, Math.ceil(step * 0.6)));

                        return (
                          <g key={pt.bucket}>
                            <rect
                              x={centerX - barWidth - 1.5}
                              y={185 - revHeight}
                              width={barWidth}
                              height={revHeight}
                              rx={3}
                              fill="#0F172A"
                            >
                              <title>
                                {`${pt.label} · Omzet Kotor: ${formatRupiah(pt.grossRevenue)}`}
                              </title>
                            </rect>
                            <rect
                              x={centerX + 1.5}
                              y={185 - profHeight}
                              width={barWidth}
                              height={profHeight}
                              rx={3}
                              fill="#059669"
                            >
                              <title>
                                {`${pt.label} · Laba Kotor: ${formatRupiah(pt.grossProfit)}`}
                              </title>
                            </rect>
                            {showLabel && (
                              <text
                                x={centerX}
                                y={206}
                                textAnchor="middle"
                                fill="#64748B"
                                fontSize="10"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {pt.label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              )}
            </section>

            {/* Structured Laba Rugi Summary Panel */}
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-950">Rincian Laba Rugi</h3>
              </div>
              <dl className="mt-4 divide-y divide-slate-100 text-xs">
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-600">Omzet Kotor</dt>
                  <dd className="font-mono font-semibold text-slate-950 tabular-nums">
                    {formatRupiah(pnl.grossRevenue)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-600">Diskon</dt>
                  <dd className="font-mono text-amber-800 tabular-nums">
                    -{formatRupiah(pnl.totalDiscount)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-600">Komisi Kanal</dt>
                  <dd className="font-mono text-amber-800 tabular-nums">
                    -{formatRupiah(pnl.totalChannelFee)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="font-semibold text-slate-900">Pendapatan Bersih</dt>
                  <dd className="font-mono font-semibold text-slate-950 tabular-nums">
                    {formatRupiah(pnl.netRevenue)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-600">Total HPP</dt>
                  <dd className="font-mono text-slate-700 tabular-nums">
                    -{formatRupiah(pnl.totalHpp)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="font-semibold text-emerald-900">Laba Kotor ({pnl.grossMarginPct}%)</dt>
                  <dd className="font-mono font-bold text-emerald-800 tabular-nums">
                    {formatRupiah(pnl.grossProfit)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-600">Total Biaya OpEx</dt>
                  <dd className="font-mono text-amber-800 tabular-nums">
                    -{formatRupiah(pnl.totalOpex)}
                  </dd>
                </div>
                <div className="flex justify-between pt-3 text-sm font-bold">
                  <dt className="text-slate-950">Laba Bersih ({pnl.netMarginPct}%)</dt>
                  <dd
                    className={`font-mono tabular-nums ${
                      pnl.netProfit >= 0 ? 'text-emerald-800' : 'text-red-700'
                    }`}
                  >
                    {formatRupiah(pnl.netProfit)}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Widget: Produk Terlaris */}
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-950">Produk Terlaris</h3>
                <p className="text-xs text-slate-500">
                  Kontribusi omzet, total HPP snapshot, dan laba kotor setiap SKU pada periode ini.
                </p>
              </div>
              <div
                className="grid w-full grid-cols-1 gap-1 rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto"
                role="group"
                aria-label="Urutkan Produk Terlaris"
              >
                <button
                  type="button"
                  onClick={() => setTopSortBy('qty')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    topSortBy === 'qty'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowDownUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Unit Terjual Terbanyak
                </button>
                <button
                  type="button"
                  onClick={() => setTopSortBy('profit')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    topSortBy === 'profit'
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowDownUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Kontribusi Laba Kotor Terbesar
                </button>
              </div>
            </div>

            {sortedTopProducts.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 py-8 text-center text-sm text-slate-500">
                Belum ada produk terjual pada periode terpilih.
              </p>
            ) : (
              <>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="pb-3 pr-4">Produk</th>
                      <th className="pb-3 px-3 text-right">Qty</th>
                      <th className="pb-3 px-3 text-right">Omzet</th>
                      <th className="pb-3 px-3 text-right">Total HPP</th>
                      <th className="pb-3 px-3 text-right">Laba Kotor</th>
                      <th className="pb-3 pl-3 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topProductsPagination.pageItems.map((prod, idx) => (
                      <tr key={`${prod.productId ?? 'recap'}-${prod.productName}-${idx}`} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-semibold text-slate-900">
                          <span className="mr-2 font-mono text-xs text-slate-400">
                            {String(topProductsPagination.startItem + idx).padStart(2, '0')}
                          </span>
                          {prod.productName}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-900 tabular-nums">
                          {prod.qtySold}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-900 tabular-nums">
                          {formatRupiah(prod.grossRevenue)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-600 tabular-nums">
                          {formatRupiah(prod.totalHpp)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-800 tabular-nums">
                          {formatRupiah(prod.grossProfit)}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums">
                          {prod.marginPct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="-mx-5 -mb-5 mt-3 overflow-hidden rounded-b-2xl">
                <PaginationBar
                  currentPage={topProductsPagination.currentPage}
                  totalPages={topProductsPagination.totalPages}
                  totalItems={topProductsPagination.totalItems}
                  startItem={topProductsPagination.startItem}
                  endItem={topProductsPagination.endItem}
                  pageSize={topProductsPagination.pageSize}
                  onPageChange={topProductsPagination.setPage}
                  onPageSizeChange={topProductsPagination.setPageSize}
                  pageSizeOptions={[5, 10, 20]}
                  itemLabel="produk"
                />
              </div>
              </>
            )}
          </section>

          {/* Widget: Efektivitas Kanal Pemasaran */}
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  Efektivitas Kanal Pemasaran
                </h3>
                <p className="text-xs text-slate-500">
                  Perbandingan transaksi, rata-rata belanja (AOV), komisi, dan estimasi laba kotor bersih tiap kanal.
                </p>
              </div>
            </div>

            {report.channels.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 py-8 text-center text-sm text-slate-500">
                Belum ada transaksi kanal pada periode terpilih.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[660px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="pb-3 pr-4">Kanal Pemasaran</th>
                      <th className="pb-3 px-3 text-right">Transaksi</th>
                      <th className="pb-3 px-3 text-right">AOV</th>
                      <th className="pb-3 px-3 text-right">Omzet Kotor</th>
                      <th className="pb-3 px-3 text-right">Potongan Komisi</th>
                      <th className="pb-3 pl-3 text-right">Est. Laba Kotor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.channels.map((ch) => (
                      <tr key={`${ch.channelId ?? 'none'}-${ch.channelName}`} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-semibold text-slate-900">
                          {ch.channelName}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-900 tabular-nums">
                          {ch.transactionCount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-700 tabular-nums">
                          {formatRupiah(ch.aov)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-900 tabular-nums">
                          {formatRupiah(ch.grossRevenue)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-amber-800 tabular-nums">
                          {ch.totalChannelFee > 0 ? `-${formatRupiah(ch.totalChannelFee)}` : 'Rp 0'}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono font-semibold text-emerald-800 tabular-nums">
                          {formatRupiah(ch.grossProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section 5: Daftar Seluruh Transaksi Periode (termasuk Pembeli & Catatan) */}
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <ReceiptText className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  Daftar Seluruh Transaksi Periode ({report.transactions.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Mencatat seluruh transaksi pada periode terpilih lengkap dengan nama pembeli, catatan internal, dan status perubahan.
                </p>
              </div>
            </div>

            {report.transactions.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 py-8 text-center text-sm text-slate-500">
                Belum ada transaksi tercatat pada periode terpilih.
              </p>
            ) : (
              <>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="pb-3 pr-3">No. Nota & Waktu</th>
                      <th className="pb-3 px-3">Pembeli & Kanal</th>
                      <th className="pb-3 px-3">Item & Catatan</th>
                      <th className="pb-3 px-3 text-right">Omzet & Bersih</th>
                      <th className="pb-3 pl-3 text-right">HPP & Laba</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periodTxPagination.pageItems.map((tx) => (
                      <tr key={tx.id} className="align-top hover:bg-slate-50/70">
                        <td className="py-3 pr-3">
                          <p className="font-mono text-xs font-semibold text-slate-950">
                            {tx.invoiceNo}
                            {tx.lastEditedAt && (
                              <span className="ml-1.5 font-sans text-[11px] font-semibold text-amber-700">
                                · Diedit
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {formatDateTimeId(tx.transactedAt)}
                          </p>
                          {tx.lastEditReason && (
                            <p className="mt-1 text-[11px] font-medium text-amber-800">
                              Alasan edit: {tx.lastEditReason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <p className="text-xs font-semibold text-slate-900">
                            {tx.customerName?.trim() ? `Pembeli: ${tx.customerName.trim()}` : 'Pembeli: -'}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {tx.channelName}
                            {tx.cashierName ? ` · ${tx.cashierName}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs">
                          <p className="text-slate-800">{tx.itemsSummary}</p>
                          {tx.notes?.trim() && (
                            <p className="mt-1 rounded-lg bg-slate-50 px-2 py-1 text-[11px] text-slate-600">
                              <span className="font-semibold text-slate-700">Catatan:</span>{' '}
                              {tx.notes.trim()}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <p className="text-slate-500">Omzet: {formatRupiah(tx.grossTotal)}</p>
                          <p className="mt-0.5 font-semibold text-slate-950">
                            Bersih: {formatRupiah(tx.netTotal)}
                          </p>
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <p className="text-slate-500">HPP: {formatRupiah(tx.totalHpp)}</p>
                          <p className="mt-0.5 font-semibold text-emerald-800">
                            Laba: {formatRupiah(tx.grossProfit)}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="-mx-5 -mb-5 mt-3 overflow-hidden rounded-b-2xl">
                <PaginationBar
                  currentPage={periodTxPagination.currentPage}
                  totalPages={periodTxPagination.totalPages}
                  totalItems={periodTxPagination.totalItems}
                  startItem={periodTxPagination.startItem}
                  endItem={periodTxPagination.endItem}
                  pageSize={periodTxPagination.pageSize}
                  onPageChange={periodTxPagination.setPage}
                  onPageSizeChange={periodTxPagination.setPageSize}
                  pageSizeOptions={[5, 10, 20, 50]}
                  itemLabel="transaksi"
                />
              </div>
              </>
            )}
          </section>

          {/* Section 6: Informasi Transaksi yang Diedit & Dihapus beserta Alasannya */}
          <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="p-5 pb-0">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-bold text-slate-950">
                    Informasi Transaksi yang Diedit & Dihapus ({report.auditLogs.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Catatan audit setiap transaksi yang diubah maupun dihapus pada periode terpilih beserta alasannya.
                  </p>
                </div>
              </div>

              {report.auditLogs.length === 0 ? (
                <p className="mb-5 mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 py-6 text-center text-xs text-slate-500">
                  Tidak ada transaksi yang diedit atau dihapus pada periode terpilih.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {periodAuditPagination.pageItems.map((log) => (
                    <div key={log.id} className="py-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-bold ${
                              log.action === 'DELETE' ? 'text-red-700' : 'text-amber-800'
                            }`}
                          >
                            {log.action === 'DELETE' ? 'DIHAPUS' : 'DIEDIT'}
                          </span>
                          <span className="font-mono font-semibold text-slate-950">
                            {log.invoiceNoSnapshot}
                          </span>
                          <span className="text-slate-500">oleh {log.actedByName || 'Pengguna'}</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatDateTimeId(log.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 font-semibold text-slate-800">
                        Alasan: <span className="font-normal text-slate-700">{log.reason}</span>
                      </p>
                      {log.previousSummary && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Sebelum: {log.previousSummary}
                        </p>
                      )}
                      {log.updatedSummary && (
                        <p className="mt-0.5 text-[11px] font-medium text-emerald-800">
                          Sesudah: {log.updatedSummary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <PaginationBar
              currentPage={periodAuditPagination.currentPage}
              totalPages={periodAuditPagination.totalPages}
              totalItems={periodAuditPagination.totalItems}
              startItem={periodAuditPagination.startItem}
              endItem={periodAuditPagination.endItem}
              pageSize={periodAuditPagination.pageSize}
              onPageChange={periodAuditPagination.setPage}
              onPageSizeChange={periodAuditPagination.setPageSize}
              pageSizeOptions={[5, 10, 20]}
              itemLabel="catatan"
            />
          </section>
        </>
      ) : null}

      {/* Export Financial Report PDF Modal */}
      {pdfModalOpen && report && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-pdf-modal-title"
        >
          <div className="w-full rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-700">
                  Dokumen A4 · Ringan &lt; 300 KB
                </p>
                <h3
                  id="export-pdf-modal-title"
                  className="mt-0.5 font-display text-lg font-bold text-slate-950"
                >
                  Unduh Laporan Keuangan PDF
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                aria-label="Tutup modal export PDF"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Laporan mencakup Kop Profil UMKM, Ringkasan Laba Rugi 4 Lapis, Rincian OpEx per
              kategori, Top 10 Produk Terlaris, Efektivitas Kanal Pemasaran, Daftar Seluruh
              Transaksi (beserta Pembeli &amp; Catatan), serta Informasi Transaksi yang Diedit
              maupun Dihapus beserta Alasannya.
            </p>

            <div className="mt-4 space-y-2.5">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50">
                <input
                  type="radio"
                  name="pdfPeriodMode"
                  checked={pdfMode === 'active'}
                  onChange={() => setPdfMode('active')}
                  className="mt-0.5 h-4 w-4 accent-emerald-700"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">
                    Gunakan Periode Aktif ({report.period.label})
                  </p>
                  <p className="mt-0.5 font-mono text-slate-500 tabular-nums">
                    {formatDateOnlyId(report.period.startDate)} –{' '}
                    {formatDateOnlyId(report.period.endDate)}
                  </p>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50">
                <input
                  type="radio"
                  name="pdfPeriodMode"
                  checked={pdfMode === 'custom'}
                  onChange={() => setPdfMode('custom')}
                  className="mt-0.5 h-4 w-4 accent-emerald-700"
                />
                <div className="flex-1 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Calendar className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    Pilih Rentang Tanggal Kustom
                  </p>
                  {pdfMode === 'custom' && (
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={pdfStart}
                        onChange={(e) => setPdfStart(e.target.value)}
                        aria-label="Tanggal mulai laporan PDF"
                        className="min-h-[40px] rounded-lg border border-slate-300 px-2 font-mono text-xs text-slate-900"
                      />
                      <input
                        type="date"
                        value={pdfEnd}
                        onChange={(e) => setPdfEnd(e.target.value)}
                        aria-label="Tanggal akhir laporan PDF"
                        className="min-h-[40px] rounded-lg border border-slate-300 px-2 font-mono text-xs text-slate-900"
                      />
                    </div>
                  )}
                </div>
              </label>
            </div>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void handleGeneratePdf()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {isExportingPdf ? 'Membuat PDF...' : 'Unduh PDF A4'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

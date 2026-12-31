import { useState } from 'react';
import {
  ArrowRight,
  Check,
  FileSpreadsheet,
  Lock,
  MessageSquareText,
  ReceiptText,
  Smartphone,
} from 'lucide-react';
import type { AuthUser } from '../types/kasirlaba';
import { formatRupiah, getDashboardPathForRole } from '../utils/kasirlaba';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingPageProps {
  user: AuthUser | null;
  onNavigate: (path: string) => void;
}

const HERO_IMAGE = '/src/assets/images/hero_kasirlaba_cafe_1795422530381.jpg';
const INVENTORY_IMAGE = '/src/assets/images/feature_umkm_inventory_1795422530937.jpg';
const MOBILE_POS_IMAGE = '/src/assets/images/feature_mobile_pos_1795422530064.jpg';

const PLAN_COMPARISON_ROWS = [
  {
    feature: 'Jumlah Perangkat & Kasir',
    starter: '1 Owner + 1 Kasir',
    pro: '1 Owner + Hingga 10 Kasir',
  },
  {
    feature: 'Hitung HPP Dinamis per Produk',
    starter: 'HPP Bahan Dasar',
    pro: 'HPP Dinamis + Riwayat Harga Modal',
  },
  {
    feature: 'Catatan Penjualan Waktu Luang',
    starter: 'Ya, input susulan harian',
    pro: 'Ya, input susulan + koreksi shift',
  },
  {
    feature: 'Ekspor Laporan Keuangan PDF',
    starter: 'Ringkasan Omzet & Kas',
    pro: 'Laba-Rugi Lengkap, HPP & Arus Kas',
  },
  {
    feature: 'Invoice & Struk via WhatsApp',
    starter: 'Format teks standar',
    pro: 'Invoice bermerek usaha + catatan lunas',
  },
  {
    feature: 'Persistent Login (180 Hari)',
    starter: 'Ya, sekali masuk tetap aktif',
    pro: 'Ya + manajemen sesi lintas perangkat',
  },
  {
    feature: 'Kontrol Keamanan & Audit Akun',
    starter: 'Ubah password mandiri',
    pro: 'Reset paksa lintas perangkat & Audit Log',
  },
];

export function LandingPage({ user, onNavigate }: LandingPageProps) {
  const [heroImgError, setHeroImgError] = useState(false);
  const [invImgError, setInvImgError] = useState(false);
  const [posImgError, setPosImgError] = useState(false);

  const isLoggedIn = Boolean(user);
  const primaryDestination = user ? getDashboardPathForRole(user.role) : '/login';
  const primaryLabel = isLoggedIn ? 'Buka Dashboard' : 'Masuk';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-6 sm:px-6 lg:px-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl whitespace-nowrap shrink-0"
          >
            KasirLaba
          </a>

          <nav
            aria-label="Navigasi Utama"
            className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex"
          >
            <a href="#fitur" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Fitur
            </a>
            <a href="#keunggulan" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Keunggulan
            </a>
            <a href="#harga" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Harga
            </a>
            <a href="#keamanan" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Keamanan
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => onNavigate(primaryDestination)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
            >
              <span>{primaryLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-10 sm:px-6 sm:pt-14 lg:px-8 lg:pb-16 lg:pt-20">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-sm font-medium text-emerald-800">
                Aplikasi Kasir POS & Pembukuan UMKM Indonesia
              </p>
              <h1 className="text-balance mt-3 text-[2.15rem] font-extrabold leading-[1.12] tracking-tight text-slate-950 sm:text-5xl">
                Kasir cepat dan hitung laba bersih UMKM dalam satu tempat.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                Kelola penjualan harian, hitung HPP dinamis saat harga bahan berubah, catat transaksi di waktu luang, ekspor laporan PDF rapi, hingga kirim invoice langsung ke WhatsApp pelanggan — cukup dari HP, tablet, atau komputer.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => onNavigate(primaryDestination)}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
                >
                  <span>{isLoggedIn ? 'Buka Dashboard' : 'Masuk ke KasirLaba'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href="#harga"
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Lihat Paket Harga
                </a>
              </div>

              <div className="mt-7 flex flex-col gap-1.5 text-xs text-slate-500 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1">
                <span>Presisi Rupiah tanpa koma</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span>Sekali masuk aktif 180 hari</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span>Multi-gerai & peran terpisah</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 sm:min-h-[340px]">
                {!heroImgError ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Barista kedai kopi Indonesia melayani pelanggan menggunakan kasir tablet KasirLaba di meja kayu"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[300px] flex-col items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100 p-8 text-center">
                    <ReceiptText className="h-12 w-12 text-emerald-700" aria-hidden="true" />
                    <p className="mt-3 font-display text-lg font-bold text-slate-800">
                      KasirLaba POS UMKM
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      Meja kasir, HPP dinamis, dan pembukuan otomatis.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width Quantitative Proof Strip below Hero */}
          <div className="mt-12 grid grid-cols-2 gap-6 border-y border-slate-200 py-7 lg:grid-cols-4">
            <div>
              <p className="font-mono text-2xl font-semibold tracking-tight text-slate-950 tabular-nums sm:text-3xl">
                Rp 0
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Selisih pembulatan berkat penyimpanan BIGINT murni
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tracking-tight text-slate-950 tabular-nums sm:text-3xl">
                180 Hari
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Sesi login aktif otomatis tanpa ketik ulang password
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tracking-tight text-slate-950 tabular-nums sm:text-3xl">
                PDF & WA
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Laporan laba-rugi cetak & nota WhatsApp sekali klik
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tracking-tight text-slate-950 tabular-nums sm:text-3xl">
                3 Peran
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Isolasi penuh Super Admin, Owner UMKM, dan Kasir
              </p>
            </div>
          </div>
        </section>

        {/* Core Features — Asymmetric Editorial Bento Grid */}
        <section id="fitur" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="max-w-2xl">
            <h2 className="text-balance text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Dirancang khusus untuk ritme kerja UMKM sehari-hari.
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Bukan sekadar mesin kasir biasa — setiap transaksi langsung memperbarui modal bahan baku dan laporan laba bersih usaha Anda.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Feature 01 (Wide) */}
            <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
              <div className="grid h-full grid-cols-1 sm:grid-cols-12">
                <div className="flex flex-col justify-between p-6 sm:col-span-7 sm:p-8">
                  <div>
                    <p className="text-xs font-medium text-emerald-800">01. HPP Dinamis</p>
                    <h3 className="mt-2 text-xl font-bold tracking-tight text-slate-950">
                      Modal berubah, margin tetap terjaga otomatis
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">
                      Saat harga biji kopi, susu, atau kemasan naik dari pemasok, KasirLaba menghitung ulang HPP per porsi secara akurat dalam nilai Rupiah bulat tanpa koma. Anda langsung tahu produk mana yang paling menguntungkan.
                    </p>
                  </div>
                  <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
                    Cocok untuk kedai kopi, kuliner, bakery, dan usaha produksi harian
                  </div>
                </div>
                <div className="min-h-[210px] bg-slate-100 sm:col-span-5">
                  {!invImgError ? (
                    <img
                      src={INVENTORY_IMAGE}
                      alt="Pemilik usaha kopi memeriksa stok bahan baku dan HPP di tablet"
                      referrerPolicy="no-referrer"
                      onError={() => setInvImgError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-emerald-50/70 p-6">
                      <FileSpreadsheet className="h-10 w-10 text-emerald-700" aria-hidden="true" />
                    </div>
                  )}
                </div>
              </div>
            </article>

            {/* Feature 02 */}
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5">
              <div>
                <p className="text-xs font-medium text-emerald-800">02. Laporan PDF Siap Pakai</p>
                <h3 className="mt-2 text-xl font-bold tracking-tight text-slate-950">
                  Laba-rugi rapi untuk evaluasi dan perbankan
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Unduh rekap omzet, total HPP, pengeluaran operasional, dan laba bersih bulanan dalam format PDF siap cetak — praktis untuk laporan mitra maupun pengajuan KUR.
                </p>
              </div>
              <div className="mt-6 space-y-2.5 border-t border-slate-100 pt-5 text-sm">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Contoh Omzet Bulanan</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {formatRupiah(45000000)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>HPP Bahan Baku</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {formatRupiah(18900000)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 font-semibold text-emerald-800">
                  <span>Laba Kotor Tercatat</span>
                  <span className="font-mono tabular-nums">{formatRupiah(26100000)}</span>
                </div>
              </div>
            </article>

            {/* Feature 03 */}
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5">
              <div>
                <p className="text-xs font-medium text-emerald-800">03. Invoice WhatsApp Instan</p>
                <h3 className="mt-2 text-xl font-bold tracking-tight text-slate-950">
                  Kirim struk & tagihan langsung ke WA pelanggan
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Hemat kertas termal dan tampil lebih profesional. Kirim rincian pesanan, status lunas, dan nama gerai Anda langsung ke WhatsApp pembeli dalam satu ketukan.
                </p>
              </div>
              <div className="mt-6 flex items-center gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600">
                <MessageSquareText className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>Mendukung transaksi tunai, QRIS, transfer, dan pesanan katering</span>
              </div>
            </article>

            {/* Feature 04 (Wide) */}
            <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
              <div className="grid h-full grid-cols-1 sm:grid-cols-12">
                <div className="min-h-[210px] bg-slate-100 sm:col-span-5">
                  {!posImgError ? (
                    <img
                      src={MOBILE_POS_IMAGE}
                      alt="Ponsel pintar dan printer struk kasir di meja kedai"
                      referrerPolicy="no-referrer"
                      onError={() => setPosImgError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-slate-100 p-6">
                      <Smartphone className="h-10 w-10 text-emerald-700" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="flex flex-col justify-between p-6 sm:col-span-7 sm:p-8">
                  <div>
                    <p className="text-xs font-medium text-emerald-800">04. Catatan Waktu Luang</p>
                    <h3 className="mt-2 text-xl font-bold tracking-tight text-slate-950">
                      Antrean ramai? Catat susulan saat toko mulai tenang
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">
                      Kami paham kondisi lapangan UMKM. Gunakan mode kasir langsung di meja depan, atau rekap nota penjualan di waktu luang sore hari dengan tanggal transaksi yang tetap tertib.
                    </p>
                  </div>
                  <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
                    Responsif penuh untuk ponsel satu tangan, tablet kasir, dan layar PC
                  </div>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Security & Persistent Login Advantage */}
        <section id="keunggulan" className="border-y border-slate-200 bg-white py-12 lg:py-16">
          <div id="keamanan" className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <h2 className="text-balance text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                  Sekali login tetap aktif, namun kendali keamanan tetap di tangan Anda.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                  Kasir tidak perlu repot login berulang kali setiap pagi. Sesi perangkat diperpanjang otomatis hingga 180 hari dengan enkripsi cookie HttpOnly, dan dapat dicabut seketika saat ada pergantian karyawan.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-7">
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
                  <Lock className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  <h3 className="mt-3 text-base font-bold text-slate-900">
                    Rotasi Token 180 Hari
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Access Token singkat 15 menit dipadukan Refresh Token 180 hari yang tersimpan aman di cookie server dan dicatat per perangkat.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
                  <Smartphone className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  <h3 className="mt-3 text-base font-bold text-slate-900">
                    Cabut Akses Semua Perangkat
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Reset password oleh Super Admin langsung memutus semua sesi perangkat lama dan mewajibkan penggantian password baru.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing Comparison Table (UMKM Starter vs UMKM Pro) */}
        <section id="harga" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="text-balance text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Pilihan paket transparan untuk skala usaha Anda.
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Mulai dari gerai rintisan hingga operasional multi-kasir tanpa biaya tersembunyi.
            </p>
          </div>

          {/* Plan Summary Header Cards */}
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
              <div>
                <p className="text-sm font-medium text-slate-500">Untuk usaha rintisan & 1 gerai</p>
                <h3 className="mt-1 text-2xl font-bold text-slate-950">UMKM Starter</h3>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-mono text-3xl font-bold tracking-tight text-slate-950 tabular-nums">
                    {formatRupiah(99000)}
                  </span>
                  <span className="text-sm text-slate-500">/ bulan</span>
                </div>
                <p className="mt-3 text-sm text-slate-600">
                  Ideal bagi pemilik usaha yang baru beralih dari catatan kertas ke POS digital & laporan kas harian.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(primaryDestination)}
                className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                {isLoggedIn ? 'Buka Dashboard' : 'Masuk & Mulai Starter'}
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border-2 border-emerald-700 bg-white p-6 sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <p className="text-sm font-medium text-emerald-800">
                    Untuk usaha berkembang & multi-kasir
                  </p>
                  <span className="text-xs font-semibold text-emerald-800">Rekomendasi</span>
                </div>
                <h3 className="mt-1 text-2xl font-bold text-slate-950">UMKM Pro</h3>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-mono text-3xl font-bold tracking-tight text-slate-950 tabular-nums">
                    {formatRupiah(249000)}
                  </span>
                  <span className="text-sm text-slate-500">/ bulan</span>
                </div>
                <p className="mt-3 text-sm text-slate-600">
                  Lengkap dengan HPP dinamis, laporan laba-rugi PDF mendetail, invoice WA bermerek, dan kontrol tim kasir penuh.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(primaryDestination)}
                className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
              >
                {isLoggedIn ? 'Buka Dashboard' : 'Masuk & Pilih UMKM Pro'}
              </button>
            </div>
          </div>

          {/* Comparison Matrix Table */}
          <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="px-6 py-4">Fitur & Kapasitas</th>
                  <th className="px-6 py-4">UMKM Starter</th>
                  <th className="px-6 py-4 text-emerald-800">UMKM Pro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PLAN_COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-50/60">
                    <td className="px-6 py-4 font-medium text-slate-900">{row.feature}</td>
                    <td className="px-6 py-4 text-slate-600">{row.starter}</td>
                    <td className="px-6 py-4 font-medium text-slate-900">
                      <span className="inline-flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                        <span>{row.pro}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display font-bold text-slate-900">KasirLaba</span>
            <span aria-hidden="true">·</span>
            <span>Multi-Tenant SaaS POS & Pembukuan UMKM</span>
          </div>
          <p className="text-xs text-slate-500">© 2026 KasirLaba. Seluruh hak cipta dilindungi.</p>
        </div>
      </footer>
    </div>
  );
}

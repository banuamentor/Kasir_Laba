import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  FormalInvoiceDTO,
  OwnerAnalyticsReportDTO,
  TenantInfo,
  TransactionDTO,
} from '../types/kasirlaba';
import { formatDateOnlyId } from './bookkeeping';
import { formatDateTimeId, formatRupiah } from './kasirlaba';

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const internal = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return internal.lastAutoTable?.finalY ?? fallbackY;
}

function tryDrawLogo(doc: jsPDF, logoBase64?: string | null, x = 14, y = 12, size = 18): boolean {
  if (!logoBase64 || !logoBase64.startsWith('data:image/')) return false;
  try {
    const format = logoBase64.includes('image/png')
      ? 'PNG'
      : logoBase64.includes('image/webp')
        ? 'WEBP'
        : 'JPEG';
    doc.addImage(logoBase64, format, x, y, size, size, undefined, 'FAST');
    return true;
  } catch {
    return false;
  }
}

/**
 * 1. OWNER FINANCIAL REPORT PDF (A4, client-side)
 * Includes: Kop Profil UMKM, Periode, 4-Layer Laba Rugi, OpEx per Kategori,
 * Top 10 Produk Terlaris, Performa Kanal Pemasaran, Daftar Seluruh Transaksi
 * (termasuk Pembeli & Catatan), serta Informasi Transaksi Diedit & Dihapus beserta Alasannya.
 */
export function generateFinancialReportPdf(
  report: OwnerAnalyticsReportDTO,
  tenant: TenantInfo | null
): { filename: string; byteSize: number } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Kop Profil UMKM
  const hasLogo = tryDrawLogo(doc, tenant?.logoBase64, 14, 12, 18);
  const textX = hasLogo ? 36 : 14;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(tenant?.name || 'KasirLaba UMKM', textX, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const addrLines = [
    tenant?.address || 'Alamat gerai belum diatur',
    [
      tenant?.whatsappNumber ? `WA: ${tenant.whatsappNumber}` : tenant?.phone ? `Telp: ${tenant.phone}` : '',
      tenant?.businessType || '',
    ]
      .filter(Boolean)
      .join(' · '),
  ].filter(Boolean);
  addrLines.forEach((line, idx) => {
    doc.text(line, textX, 23.5 + idx * 4.2);
  });

  // Right title block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(6, 95, 70);
  doc.text('LAPORAN KEUANGAN', pageWidth - 14, 18, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Periode: ${report.period.label}`, pageWidth - 14, 23.5, { align: 'right' });
  doc.text(`Dicetak: ${formatDateTimeId(new Date().toISOString())}`, pageWidth - 14, 27.7, {
    align: 'right',
  });

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(14, 34, pageWidth - 14, 34);

  // Section 1: Ringkasan Laba Rugi Sederhana
  let y = 41;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Ringkasan Laba Rugi Sederhana', 14, y);

  const { pnl } = report;
  autoTable(doc, {
    startY: y + 3,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 115 },
      1: { halign: 'right', fontStyle: 'bold' },
    },
    head: [['Komponen Laba Rugi', 'Nominal (Rp)']],
    body: [
      [`Omzet Kotor (${pnl.transactionCount} transaksi)`, formatRupiah(pnl.grossRevenue)],
      ['Potongan Diskon', `-${formatRupiah(pnl.totalDiscount)}`],
      ['Potongan Komisi Kanal Pemasaran', `-${formatRupiah(pnl.totalChannelFee)}`],
      ['Pendapatan Bersih (Net Revenue)', formatRupiah(pnl.netRevenue)],
      ['Total HPP / Modal Produk (Snapshot)', `-${formatRupiah(pnl.totalHpp)}`],
      [
        `Laba Kotor (Margin Kotor ${pnl.grossMarginPct}%)`,
        formatRupiah(pnl.grossProfit),
      ],
      ['Total Biaya Operasional (OpEx)', `-${formatRupiah(pnl.totalOpex)}`],
      [
        `Estimasi Laba Bersih (Margin Bersih ${pnl.netMarginPct}%)`,
        formatRupiah(pnl.netProfit),
      ],
    ],
    didParseCell(data) {
      if (data.section === 'body' && (data.row.index === 5 || data.row.index === 7)) {
        data.cell.styles.fillColor = data.row.index === 7 ? [236, 253, 245] : [248, 250, 252];
        data.cell.styles.fontStyle = 'bold';
        if (data.row.index === 7) {
          data.cell.styles.textColor = pnl.netProfit >= 0 ? [6, 95, 70] : [185, 28, 28];
        }
      }
    },
  });

  // Section 2: Rincian Biaya Operasional per Kategori
  y = getLastTableY(doc, 110) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Rincian Biaya Operasional (OpEx) per Kategori', 14, y);

  autoTable(doc, {
    startY: y + 3,
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 2.3, textColor: [30, 41, 59] },
    headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right', fontStyle: 'bold' },
    },
    head: [['Kategori Biaya', 'Jumlah Pos', 'Total Nominal']],
    body:
      report.opexByCategory.length > 0
        ? report.opexByCategory.map((c) => [c.category, `${c.count} pos`, formatRupiah(c.totalAmount)])
        : [['Belum ada biaya operasional tercatat pada periode ini', '-', 'Rp 0']],
  });

  // Section 3: Top 10 Produk Terlaris
  y = getLastTableY(doc, 150) + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Top 10 Produk Terlaris', 14, y);

  const top10 = report.topProducts.slice(0, 10);
  autoTable(doc, {
    startY: y + 3,
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right' },
    },
    head: [['Produk', 'Qty', 'Omzet', 'Total HPP', 'Laba Kotor', 'Margin']],
    body:
      top10.length > 0
        ? top10.map((p) => [
            p.productName,
            String(p.qtySold),
            formatRupiah(p.grossRevenue),
            formatRupiah(p.totalHpp),
            formatRupiah(p.grossProfit),
            `${p.marginPct}%`,
          ])
        : [['Belum ada penjualan produk pada periode ini', '0', 'Rp 0', 'Rp 0', 'Rp 0', '0%']],
  });

  // Section 4: Performa Kanal Pemasaran
  y = getLastTableY(doc, 200) + 8;
  if (y > 240) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Efektivitas Kanal Pemasaran', 14, y);

  autoTable(doc, {
    startY: y + 3,
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    head: [['Kanal Pemasaran', 'Transaksi', 'AOV', 'Omzet Kotor', 'Komisi', 'Laba Kotor']],
    body:
      report.channels.length > 0
        ? report.channels.map((ch) => [
            ch.channelName,
            String(ch.transactionCount),
            formatRupiah(ch.aov),
            formatRupiah(ch.grossRevenue),
            formatRupiah(ch.totalChannelFee),
            formatRupiah(ch.grossProfit),
          ])
        : [['Belum ada transaksi kanal pada periode ini', '0', 'Rp 0', 'Rp 0', 'Rp 0', 'Rp 0']],
  });

  // Section 5: Daftar Seluruh Transaksi Periode (termasuk Pembeli & Catatan)
  y = getLastTableY(doc, 220) + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `5. Daftar Seluruh Transaksi Periode (${report.transactions.length} transaksi)`,
    14,
    y
  );

  autoTable(doc, {
    startY: y + 3,
    theme: 'striped',
    showHead: 'everyPage',
    styles: {
      fontSize: 7.2,
      cellPadding: 2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
      valign: 'top',
    },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 32 },
      1: { cellWidth: 32 },
      2: { cellWidth: 54 },
      3: { cellWidth: 21, halign: 'right' },
      4: { cellWidth: 21, halign: 'right' },
      5: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
    },
    head: [['No. Nota & Waktu', 'Pembeli & Kanal', 'Item & Catatan', 'Omzet', 'Bersih', 'Laba']],
    body:
      report.transactions.length > 0
        ? report.transactions.map((tx) => {
            const notaLines = [
              tx.invoiceNo + (tx.lastEditedAt ? ' [DIEDIT]' : ''),
              formatDateTimeId(tx.transactedAt),
            ];
            const buyerLines = [
              `Pembeli: ${tx.customerName?.trim() || '-'}`,
              tx.channelName + (tx.cashierName ? ` · ${tx.cashierName}` : ''),
            ];
            const detailLines = [tx.itemsSummary];
            if (tx.notes?.trim()) {
              detailLines.push(`Catatan: ${tx.notes.trim()}`);
            }
            if (tx.lastEditReason?.trim()) {
              detailLines.push(`Alasan edit: ${tx.lastEditReason.trim()}`);
            }
            return [
              notaLines.join('\n'),
              buyerLines.join('\n'),
              detailLines.join('\n'),
              formatRupiah(tx.grossTotal),
              formatRupiah(tx.netTotal),
              formatRupiah(tx.grossProfit),
            ];
          })
        : [['Belum ada transaksi tercatat pada periode ini', '-', '-', 'Rp 0', 'Rp 0', 'Rp 0']],
  });

  // Section 6: Informasi Transaksi yang Diedit & Dihapus beserta Alasannya
  y = getLastTableY(doc, 220) + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `6. Informasi Transaksi yang Diedit & Dihapus (${report.auditLogs.length} catatan)`,
    14,
    y
  );

  autoTable(doc, {
    startY: y + 3,
    theme: 'striped',
    showHead: 'everyPage',
    styles: {
      fontSize: 7.2,
      cellPadding: 2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
      valign: 'top',
    },
    headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 34 },
      2: { cellWidth: 56 },
      3: { cellWidth: 62 },
    },
    head: [['Aksi & Waktu', 'No. Nota & Pelaku', 'Alasan Perubahan / Penghapusan', 'Ringkasan Perubahan']],
    body:
      report.auditLogs.length > 0
        ? report.auditLogs.map((log) => {
            const actionLabel = log.action === 'DELETE' ? 'DIHAPUS' : 'DIEDIT';
            const summaryParts: string[] = [];
            if (log.previousSummary) summaryParts.push(`Sebelum: ${log.previousSummary}`);
            if (log.updatedSummary) summaryParts.push(`Sesudah: ${log.updatedSummary}`);
            return [
              `${actionLabel}\n${formatDateTimeId(log.createdAt)}`,
              `${log.invoiceNoSnapshot}\nOleh: ${log.actedByName || 'Pengguna'}`,
              log.reason,
              summaryParts.join('\n') || '-',
            ];
          })
        : [['Tidak ada transaksi yang diedit atau dihapus pada periode ini.', '-', '-', '-']],
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 0 && report.auditLogs.length > 0) {
        const log = report.auditLogs[data.row.index];
        if (log) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = log.action === 'DELETE' ? [185, 28, 28] : [146, 64, 14];
        }
      }
    },
  });

  // Footer pagination
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `KasirLaba · Laporan Keuangan UMKM · Halaman ${i} dari ${totalPages}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 8,
      { align: 'center' }
    );
  }

  const filename = `Laporan-Keuangan-${report.period.startDate}_sd_${report.period.endDate}.pdf`;
  const blob = doc.output('blob');
  doc.save(filename);
  return { filename, byteSize: blob.size };
}

/**
 * 2. COMPACT RECEIPT PDF (80mm-style thermal/compact receipt, Kasir & Owner)
 * Strictly NEVER includes HPP or gross profit!
 */
export function generateCompactReceiptPdf(
  tx: TransactionDTO,
  tenant: TenantInfo | null
): { filename: string; byteSize: number } {
  const buyerName = tx.customerName?.trim() || null;
  const heightMm = Math.max(120, 92 + (buyerName ? 5 : 0) + tx.items.length * 10);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, heightMm], compress: true });
  const w = 80;

  let y = 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(tenant?.name || 'KasirLaba', w / 2, y, { align: 'center' });
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  if (tenant?.address) {
    const wrapped = doc.splitTextToSize(tenant.address, 68);
    doc.text(wrapped, w / 2, y, { align: 'center' });
    y += wrapped.length * 3.4;
  }
  if (tenant?.whatsappNumber || tenant?.phone) {
    doc.text(`WA: ${tenant.whatsappNumber || tenant.phone}`, w / 2, y, { align: 'center' });
    y += 4;
  }

  doc.setDrawColor(148, 163, 184);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(6, y, w - 6, y);
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(tx.invoiceNo, 6, y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(tx.channelName, w - 6, y, { align: 'right' });
  y += 3.8;
  doc.text(formatDateTimeId(tx.transactedAt), 6, y);
  if (tx.cashierName) {
    doc.text(`Kasir: ${tx.cashierName}`, w - 6, y, { align: 'right' });
  }
  if (buyerName) {
    y += 3.8;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`Pembeli: ${buyerName.slice(0, 32)}`, 6, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
  }
  y += 4.5;
  doc.line(6, y, w - 6, y);
  y += 5;

  // Items
  doc.setTextColor(15, 23, 42);
  for (const item of tx.items) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(item.productNameSnapshot.slice(0, 34), 6, y);
    y += 3.6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${item.qty} x ${formatRupiah(item.priceAtSale)}`, 6, y);
    doc.setTextColor(15, 23, 42);
    doc.text(formatRupiah(item.lineTotal), w - 6, y, { align: 'right' });
    y += 4.8;
  }

  doc.line(6, y, w - 6, y);
  y += 4.8;

  const drawRow = (label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9 : 8);
    doc.setTextColor(15, 23, 42);
    doc.text(label, 6, y);
    doc.text(val, w - 6, y, { align: 'right' });
    y += bold ? 5 : 4;
  };

  drawRow('Subtotal', formatRupiah(tx.grossTotal));
  if (tx.discount > 0) {
    drawRow('Diskon', `-${formatRupiah(tx.discount)}`);
  }
  drawRow('TOTAL BAYAR', formatRupiah(tx.customerPayable), true);
  drawRow('Uang Diterima', formatRupiah(tx.amountPaid));
  drawRow('Kembalian', formatRupiah(tx.changeAmount));

  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Terima kasih atas kunjungan Anda!', w / 2, y, { align: 'center' });

  const filename = `Struk-${tx.invoiceNo}.pdf`;
  const blob = doc.output('blob');
  doc.save(filename);
  return { filename, byteSize: blob.size };
}

/**
 * 3. FORMAL CUSTOMER INVOICE PDF (A4, Owner Only)
 */
export function generateFormalInvoicePdf(
  invoice: FormalInvoiceDTO,
  tenant: TenantInfo | null
): { filename: string; byteSize: number } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header & Logo
  const hasLogo = tryDrawLogo(doc, tenant?.logoBase64, 14, 14, 20);
  const textX = hasLogo ? 38 : 14;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(tenant?.name || 'KasirLaba UMKM', textX, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  if (tenant?.address) {
    const addr = doc.splitTextToSize(tenant.address, 95);
    doc.text(addr, textX, 25.5);
  }
  const contactStr = [
    tenant?.whatsappNumber ? `WhatsApp: ${tenant.whatsappNumber}` : tenant?.phone ? `Telp: ${tenant.phone}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (contactStr) {
    doc.text(contactStr, textX, 34);
  }

  // Invoice badge & number on right
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(6, 95, 70);
  doc.text('INVOICE', pageWidth - 14, 21, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.invoiceNumber, pageWidth - 14, 27.5, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  if (invoice.paymentStatusLabel === 'Lunas') {
    doc.setTextColor(6, 95, 70);
  } else if (invoice.paymentStatusLabel === 'DP') {
    doc.setTextColor(180, 83, 9);
  } else {
    doc.setTextColor(185, 28, 28);
  }
  doc.text(`STATUS: ${invoice.paymentStatusLabel.toUpperCase()}`, pageWidth - 14, 33.5, {
    align: 'right',
  });

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(14, 41, pageWidth - 14, 41);

  // Bill To & Dates
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('DITAGIHKAN KEPADA', 14, 49);
  doc.text('DETAIL INVOICE', pageWidth - 75, 49);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.customerName, 14, 55);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  if (invoice.customerPhone) {
    doc.text(`No. WA / Telp: ${invoice.customerPhone}`, 14, 60.5);
  }

  doc.text(`Tanggal Terbit: ${formatDateOnlyId(invoice.createdAt.slice(0, 10))}`, pageWidth - 75, 55);
  doc.text(
    `Jatuh Tempo: ${invoice.dueDate ? formatDateOnlyId(invoice.dueDate) : 'Sesuai Kesepakatan'}`,
    pageWidth - 75,
    60.5
  );
  doc.text(`Kanal: ${invoice.channelName}`, pageWidth - 75, 66);

  // Items Table
  autoTable(doc, {
    startY: 74,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'right', cellWidth: 20 },
      2: { halign: 'right', cellWidth: 38 },
      3: { halign: 'right', cellWidth: 40, fontStyle: 'bold' },
    },
    head: [['Deskripsi Item', 'Qty', 'Harga Satuan', 'Jumlah']],
    body: invoice.items.map((item) => [
      item.productNameSnapshot,
      String(item.qty),
      formatRupiah(item.priceAtSale),
      formatRupiah(item.lineTotal),
    ]),
  });

  // Totals Summary Table (Right-aligned)
  const totalsY = getLastTableY(doc, 120) + 6;
  const summaryBody: string[][] = [
    ['Subtotal', formatRupiah(invoice.grossTotal)],
  ];
  if (invoice.discount > 0) {
    summaryBody.push(['Diskon', `-${formatRupiah(invoice.discount)}`]);
  }
  summaryBody.push(['Total Tagihan', formatRupiah(invoice.customerPayable)]);
  summaryBody.push(['DP / Sudah Dibayar', formatRupiah(invoice.dpAmount)]);
  summaryBody.push(['Sisa Tagihan', formatRupiah(invoice.remainingAmount)]);

  autoTable(doc, {
    startY: totalsY,
    margin: { left: pageWidth - 96 },
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 2, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { halign: 'right', cellWidth: 38, fontStyle: 'bold' },
    },
    body: summaryBody,
    didParseCell(data) {
      if (data.row.index === summaryBody.length - 1) {
        data.cell.styles.fillColor = [236, 253, 245];
        data.cell.styles.textColor = [6, 95, 70];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // Bank / QRIS Payment Information Box
  let infoY = getLastTableY(doc, totalsY + 35) + 10;
  if (infoY > 240) {
    doc.addPage();
    infoY = 20;
  }

  if (tenant?.bankInfo || invoice.paymentNote) {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(14, infoY, pageWidth - 28, 36, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Informasi Pembayaran & Rekening / QRIS', 19, infoY + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    let innerY = infoY + 13;
    if (tenant?.bankInfo) {
      const bankLines = doc.splitTextToSize(tenant.bankInfo, pageWidth - 38);
      doc.text(bankLines, 19, innerY);
      innerY += bankLines.length * 4.2 + 2;
    }
    if (invoice.paymentNote) {
      const noteLines = doc.splitTextToSize(`Catatan: ${invoice.paymentNote}`, pageWidth - 38);
      doc.text(noteLines, 19, innerY);
    }
  }

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Dokumen invoice ini diterbitkan secara resmi oleh ${tenant?.name || 'KasirLaba UMKM'}.`,
    pageWidth / 2,
    doc.internal.pageSize.getHeight() - 10,
    { align: 'center' }
  );

  const filename = `${invoice.invoiceNumber}.pdf`;
  const blob = doc.output('blob');
  doc.save(filename);
  return { filename, byteSize: blob.size };
}

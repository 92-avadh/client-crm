import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { AppSettings, Brand, Invoice } from '../types';
import { numberToWordsINR } from './numberToWords';
import { buildUpiDeepLink, resolveInvoiceBank } from './bankAccounts';

interface LoadedImage {
  dataUrl: string;
  width: number;
  height: number;
}

function safeCurr(sym?: string): string {
  const s = (sym || '₹').trim();
  if (s === '₹') return 'Rs. ';
  if (s === '€') return 'EUR ';
  if (s === '£') return 'GBP ';
  return s;
}

function fmtMoney(n: number, sym?: string): string {
  return `${safeCurr(sym)}${Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtMoneyPlain(n: number, sym?: string): string {
  return `${safeCurr(sym)}${Number(n || 0).toLocaleString('en-IN')}`;
}

function formatBrandAddress(brand?: Partial<Brand>): string {
  if (!brand) return '';
  const parts = [
    brand.billingAddress,
    brand.city,
    brand.state,
    brand.pincode ? `- ${brand.pincode}` : '',
  ].filter(Boolean);
  return parts.join(', ').replace(', - ', ' - ');
}

function loadImageForPdf(src?: string): Promise<LoadedImage | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const done = (val: LoadedImage | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = setTimeout(() => done(null), 4000);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(timer);
      try {
        const w = img.naturalWidth || img.width || 240;
        const h = img.naturalHeight || img.height || 80;
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, w * scale);
        canvas.height = Math.max(1, h * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          done(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        done({
          dataUrl: canvas.toDataURL('image/png'),
          width: w,
          height: h,
        });
      } catch {
        done(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      done(null);
    };
    img.src = src;
  });
}

function drawFittedImage(
  doc: jsPDF,
  img: LoadedImage | null,
  boxX: number,
  boxY: number,
  maxW: number,
  maxH: number,
  align: 'left' | 'right' | 'center' = 'left'
) {
  if (!img) return;
  const ratio = Math.min(maxW / img.width, maxH / img.height);
  const drawW = img.width * ratio;
  const drawH = img.height * ratio;
  let x = boxX;
  if (align === 'right') x = boxX + maxW - drawW;
  else if (align === 'center') x = boxX + (maxW - drawW) / 2;
  const y = boxY + (maxH - drawH) / 2;
  doc.addImage(img.dataUrl, 'PNG', x, y, drawW, drawH, undefined, 'FAST');
}

export function triggerFileDownload(file: File | Blob, filename: string): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Generates an accurate A4 PDF File for any invoice, including company logo,
 * GST breakdown, scannable UPI QR code, bank details, signature & company stamp.
 */
export async function generateInvoicePdfFile(
  invoice: Invoice,
  settings: AppSettings,
  brand?: Brand
): Promise<File> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const sym = invoice.currencySymbol || settings.currencySymbol || '₹';

  const bank = resolveInvoiceBank(invoice, settings);
  const payable = invoice.status === 'Paid'
    ? 0
    : Math.max(0, Number(invoice.totalAmount || 0) - Number(invoice.paidAmount || 0));
  const upiDeepLink = buildUpiDeepLink({
    upiId: bank?.upiId,
    companyName: settings.companyName,
    amount: payable,
    invoiceNumber: invoice.invoiceNumber,
  });

  const showLogo = settings.invoiceDesign?.showLogo !== false;
  const showCompanyName = settings.invoiceDesign?.showCompanyName !== false;
  const showSignature = settings.invoiceDesign?.showSignature !== false;
  const logoSrc = showLogo
    ? settings.companyLogo || settings.invoiceDesign?.logoUrl || '/retentio-logo-horizontal.png'
    : undefined;

  let qrDataUrl: string | undefined = bank?.qrCodeUrl || undefined;
  if (!qrDataUrl && upiDeepLink) {
    try {
      qrDataUrl = await QRCode.toDataURL(upiDeepLink, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#0f172a', light: '#ffffff' },
      });
    } catch {
      qrDataUrl = undefined;
    }
  }

  const [logoImg, qrImg, sigImg, stampImg] = await Promise.all([
    loadImageForPdf(logoSrc),
    loadImageForPdf(qrDataUrl),
    showSignature ? loadImageForPdf(settings.invoiceDesign?.signatureUrl) : Promise.resolve(null),
    showSignature ? loadImageForPdf(settings.invoiceDesign?.stampUrl) : Promise.resolve(null),
  ]);

  let y = 14;

  // ── Header ────────────────────────────────────────────────────────
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 58, 138);
  doc.text('TAX INVOICE', margin, y + 4);

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('ORIGINAL FOR RECIPIENT', pageW - margin, y + 4, { align: 'right' });

  if (logoImg) {
    drawFittedImage(doc, logoImg, pageW - margin - 42, y + 6, 42, 14, 'right');
  }

  let leftY = y + 10;
  if (showCompanyName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(settings.companyName || 'Agency', margin, leftY);
    leftY += 5.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (settings.companyGst) {
    doc.text(`GSTIN: ${settings.companyGst}`, margin, leftY);
    leftY += 4;
  }
  if (settings.companyAddress) {
    const addrLines = doc.splitTextToSize(settings.companyAddress, 110);
    doc.text(addrLines, margin, leftY);
    leftY += addrLines.length * 3.8;
  }
  const contactParts = [
    settings.companyPhone ? `Mobile: ${settings.companyPhone}` : '',
    settings.companyEmail ? `Email: ${settings.companyEmail}` : '',
  ].filter(Boolean);
  if (contactParts.length > 0) {
    doc.text(contactParts.join('  •  '), margin, leftY);
    leftY += 4;
  }

  y = Math.max(leftY + 3, y + 24);
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ── Meta & Client Details (3 columns) ─────────────────────────────
  const colW = contentW / 3;
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Invoice #:', margin, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(String(invoice.invoiceNumber || ''), margin + 15, y);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Invoice Date:', margin + colW, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(String(invoice.issueDate || ''), margin + colW + 20, y);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Due Date:', margin + colW * 2, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(String(invoice.dueDate || ''), margin + colW * 2 + 16, y);

  y += 5.5;

  const clientName = invoice.brandName || brand?.name || 'Client';
  const clientAddr = formatBrandAddress(brand);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Client Details:', margin, y);
  doc.text('Billing address:', margin + colW, y);
  doc.text('Shipping address:', margin + colW * 2, y);

  let cY = y + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  const clientNameLines = doc.splitTextToSize(clientName, colW - 4);
  doc.text(clientNameLines, margin, cY);
  cY += clientNameLines.length * 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  if (brand?.mobile) {
    doc.text(`Ph: ${brand.mobile}`, margin, cY);
    cY += 3.8;
  }
  if (brand?.email) {
    doc.text(brand.email, margin, cY);
    cY += 3.8;
  }
  if (brand?.gstNumber) {
    doc.text(`GSTIN: ${brand.gstNumber}`, margin, cY);
    cY += 3.8;
  }

  let aY = y + 4;
  if (clientAddr) {
    const addrLines = doc.splitTextToSize(clientAddr, colW - 4);
    doc.text(addrLines, margin + colW, aY);
    doc.text(addrLines, margin + colW * 2, aY);
    aY += addrLines.length * 3.8;
  }

  y = Math.max(cY, aY) + 3;
  const placeOfSupply = brand?.state || settings.companyState || '';
  if (placeOfSupply) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Place of Supply: ${placeOfSupply}`, margin, y);
    y += 4;
  }

  y += 2;

  // ── Services Table ────────────────────────────────────────────────
  const colWidths = [8, 56, 20, 22, 12, 22, 20, 22]; // sum = 182mm (contentW)
  const headers = ['#', 'Service', 'HSN/SAC', 'Rate', 'Qty', 'Taxable', 'Tax', 'Line Total'];

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  let xCursor = margin;
  headers.forEach((h, idx) => {
    const align = idx >= 3 ? 'right' : idx === 2 ? 'center' : 'left';
    const xPos = align === 'right' ? xCursor + colWidths[idx] - 1 : align === 'center' ? xCursor + colWidths[idx] / 2 : xCursor + 1;
    doc.text(h, xPos, y, { align });
    xCursor += colWidths[idx];
  });

  y += 2.5;
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  const subtotal = Number(invoice.subtotal || 0);
  const taxRate = subtotal > 0 && invoice.hasGst
    ? Math.round((((invoice.cgstAmount || 0) + (invoice.sgstAmount || 0) + (invoice.igstAmount || 0)) / subtotal) * 100)
    : 0;

  const items: Array<{ id: string; description: string; quantity: number; unitPrice: number; amount: number; hsnSac?: string }> =
    Array.isArray(invoice.items) && invoice.items.length > 0
      ? invoice.items
      : [{ id: '1', description: 'Professional Services', quantity: 1, unitPrice: subtotal, amount: subtotal }];

  doc.setLineWidth(0.2);
  items.forEach((item, idx) => {
    const qty = Number(item.quantity || 1);
    const rate = Number(item.unitPrice || item.amount || 0);
    const amount = Number(item.amount || qty * rate);
    const taxAmt = invoice.hasGst ? (amount * taxRate) / 100 : 0;
    const lineTotal = amount + taxAmt;
    const descLines = doc.splitTextToSize(String(item.description || 'Service'), colWidths[1] - 3);
    const rowH = Math.max(7, descLines.length * 3.8 + 2.5);

    if (y + rowH > pageH - 65) {
      doc.addPage();
      y = 18;
    }

    let rx = margin;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(String(idx + 1), rx + 1, y);
    rx += colWidths[0];

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(descLines, rx + 1, y);
    rx += colWidths[1];

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(String(item.hsnSac || settings.defaultHsnSac || '-'), rx + colWidths[2] / 2, y, { align: 'center' });
    rx += colWidths[2];

    doc.setTextColor(15, 23, 42);
    doc.text(rate.toFixed(2), rx + colWidths[3] - 1, y, { align: 'right' });
    rx += colWidths[3];

    doc.text(String(qty), rx + colWidths[4] - 1, y, { align: 'right' });
    rx += colWidths[4];

    doc.text(amount.toFixed(2), rx + colWidths[5] - 1, y, { align: 'right' });
    rx += colWidths[5];

    doc.setTextColor(71, 85, 105);
    doc.text(`${taxAmt.toFixed(2)} (${taxRate}%)`, rx + colWidths[6] - 1, y, { align: 'right' });
    rx += colWidths[6];

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(lineTotal.toFixed(2), rx + colWidths[7] - 1, y, { align: 'right' });

    y += rowH;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y - 1.5, pageW - margin, y - 1.5);
  });

  y += 4;

  // ── Summary Totals ────────────────────────────────────────────────
  const labelX = pageW - margin - 68;
  const valX = pageW - margin;
  const halfRate = Math.round((taxRate / 2) * 10) / 10;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Taxable Amount', labelX, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(fmtMoney(subtotal, sym), valX, y, { align: 'right' });
  y += 4.5;

  if (invoice.gstType === 'CGST_SGST') {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`CGST (${halfRate}%)`, labelX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(fmtMoney(invoice.cgstAmount || 0, sym), valX, y, { align: 'right' });
    y += 4.5;
    doc.setTextColor(100, 116, 139);
    doc.text(`SGST (${halfRate}%)`, labelX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(fmtMoney(invoice.sgstAmount || 0, sym), valX, y, { align: 'right' });
    y += 4.5;
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`IGST ${invoice.hasGst ? `${taxRate}%` : '0%'}`, labelX, y);
    doc.setTextColor(15, 23, 42);
    doc.text(fmtMoney(invoice.igstAmount || 0, sym), valX, y, { align: 'right' });
    y += 4.5;
  }

  y += 1;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Total', labelX, y);
  doc.text(fmtMoneyPlain(invoice.totalAmount, sym), valX, y, { align: 'right' });
  y += 5;

  doc.setFontSize(8.5);
  doc.text('Amount Payable:', labelX, y);
  doc.text(fmtMoney(payable, sym), valX, y, { align: 'right' });
  y += 7;

  // Amount in words box
  const wordsText = `Total amount (in words): INR ${numberToWordsINR(invoice.totalAmount)}`;
  const wordsLines = doc.splitTextToSize(wordsText, contentW - 6);
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentW, wordsLines.length * 4 + 4, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(wordsLines, margin + 3, y + 4.5);
  y += wordsLines.length * 4 + 9;

  if (y > pageH - 60) {
    doc.addPage();
    y = 18;
  }

  // ── Footer Grid: UPI QR + Bank Details + Signature/Stamp ──────────
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  const footerTopY = y;

  // Left: UPI QR
  if (qrImg || bank?.upiId) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Pay using UPI:', margin, footerTopY + 3);
    if (qrImg) {
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, footerTopY + 5, 26, 26);
      drawFittedImage(doc, qrImg, margin + 1, footerTopY + 6, 24, 24, 'center');
    }
    if (bank?.upiId) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(bank.upiId, margin, footerTopY + 35);
    }
  }

  // Middle: Bank Details
  const bankX = margin + 48;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Bank Details:', bankX, footerTopY + 3);
  let bY = footerTopY + 7.5;
  const bankRows: Array<[string, string | undefined]> = [
    ['Bank:', bank?.bankName],
    ['A/c Name:', bank?.bankAccountName],
    ['Account #:', bank?.bankAccountNumber],
    ['IFSC:', bank?.bankIfsc],
    ['Branch:', bank?.bankBranch],
    ['UPI ID:', bank?.upiId],
  ];
  doc.setFontSize(8);
  bankRows.forEach(([lbl, val]) => {
    if (!val) return;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(lbl, bankX, bY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(String(val), bankX + 18, bY);
    bY += 4.2;
  });

  // Right: Signatory (Signature + Overlapping Stamp)
  if (showSignature) {
    const sigBoxX = pageW - margin - 46;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`For ${settings.companyName || 'Agency'}`, pageW - margin, footerTopY + 3, { align: 'right' });

    if (sigImg) {
      drawFittedImage(doc, sigImg, sigBoxX, footerTopY + 7, 28, 16, 'left');
    }
    if (stampImg) {
      drawFittedImage(doc, stampImg, sigBoxX + 14, footerTopY + 5, 24, 22, 'right');
    }

    doc.setDrawColor(203, 213, 225);
    doc.line(sigBoxX + 4, footerTopY + 29, pageW - margin, footerTopY + 29);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Authorized Signatory', pageW - margin - 2, footerTopY + 33, { align: 'right' });
  }

  y = Math.max(footerTopY + 40, bY + 4);

  // Notes & Terms
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('Notes:', margin, y);
  y += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  const noteLines = doc.splitTextToSize(
    invoice.notes || 'Thank you for your business. Payment due via online payment link.',
    contentW
  );
  doc.text(noteLines, margin, y);
  y += noteLines.length * 3.8 + 3;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Terms and Conditions:', margin, y);
  y += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  const termsText = settings.invoiceDesign?.termsAndConditions
    || 'Services once delivered/confirmed cannot be cancelled or refunded. Interest @18% p.a. may be charged for overdue invoices beyond 15 days.';
  const termLines = doc.splitTextToSize(termsText, contentW);
  doc.text(termLines, margin, y);

  const safeName = `${(invoice.invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const blob = doc.output('blob');
  return new File([blob], safeName, { type: 'application/pdf' });
}

export async function downloadInvoicePdf(
  invoice: Invoice,
  settings: AppSettings,
  brand?: Brand
): Promise<string> {
  const file = await generateInvoicePdfFile(invoice, settings, brand);
  triggerFileDownload(file, file.name);
  return file.name;
}

export async function shareInvoiceViaWhatsApp({
  invoice,
  settings,
  brand,
  onNotice,
}: {
  invoice: Invoice;
  settings: AppSettings;
  brand?: Brand;
  onNotice?: (message: string, tone: 'success' | 'info' | 'error') => void;
}): Promise<void> {
  const sym = invoice.currencySymbol || settings.currencySymbol || '₹';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const portalUrl = brand?.magicToken
    ? `${origin}/portal/${brand.magicToken}?invoice=${encodeURIComponent(invoice.id)}`
    : '';

  const lines = [
    `Invoice *${invoice.invoiceNumber}* for *${sym}${Number(invoice.totalAmount || 0).toLocaleString('en-IN')}* from *${settings.companyName || 'Agency'}*.`,
    `Due Date: ${invoice.dueDate}`,
    portalUrl ? `\nView & Download Invoice PDF:\n${portalUrl}` : '',
    '\nThank you!',
  ].filter(Boolean);
  const message = lines.join('\n');

  let pdfFile: File | null = null;
  try {
    pdfFile = await generateInvoicePdfFile(invoice, settings, brand);
  } catch {
    pdfFile = null;
  }

  // On mobile/supporting browsers, try native Share Sheet with actual PDF file attached
  if (
    pdfFile &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [pdfFile] })
  ) {
    try {
      await navigator.share({
        title: `Invoice ${invoice.invoiceNumber}`,
        text: message,
        files: [pdfFile],
      });
      onNotice?.(`Shared ${pdfFile.name} with invoice link!`, 'success');
      return;
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      // Fall through to desktop download + WhatsApp Web launch
    }
  }

  // Desktop fallback: download real PDF file AND open WhatsApp chat with message + direct PDF link
  if (pdfFile) {
    triggerFileDownload(pdfFile, pdfFile.name);
  }

  const rawDigits = String(brand?.mobile || '').replace(/\D/g, '');
  const waPhone = rawDigits.length === 10 ? `91${rawDigits}` : rawDigits.length >= 8 ? rawDigits : '';
  const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
  window.open(waUrl, '_blank', 'noopener,noreferrer');

  if (pdfFile) {
    onNotice?.(
      `Downloaded ${pdfFile.name} & opened WhatsApp — drag the PDF into the chat or send the direct invoice link included.`,
      'info'
    );
  } else {
    onNotice?.('Opened WhatsApp with invoice details and portal link.', 'info');
  }
}

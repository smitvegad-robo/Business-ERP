import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { isCapacitorNativePlatform, sanitizeFilename } from './security';

function sanitizeFilePart(value: string): string {
  return (value || 'invoice')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'invoice';
}

export function buildInvoicePdfFilename(billNumber: string, customerName?: string): string {
  const numPart = sanitizeFilePart(billNumber);
  const custPart = customerName ? sanitizeFilePart(customerName.split('·')[0]) : '';
  const raw = custPart ? `Invoice-${numPart}-${custPart}.pdf` : `Invoice-${numPart}.pdf`;
  return sanitizeFilename(raw, 96);
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to encode file for native export.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read file blob for native export.'));
    reader.readAsDataURL(blob);
  });
}

async function writeBlobToCapacitor(blob: Blob, filename: string): Promise<string> {
  const safeName = sanitizeFilename(filename, 96);
  const base64Data = await blobToBase64(blob);
  const path = `priya-erp/${safeName}`;

  try {
    const res = await Filesystem.writeFile({
      path,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    return res.uri;
  } catch {
    const fallback = await Filesystem.writeFile({
      path,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    return fallback.uri;
  }
}

export async function renderInvoiceElementToPdfBlob(element: HTMLElement): Promise<Blob> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue with currently loaded fonts
    }
  }

  const dataUrl = await toPng(element, {
    backgroundColor: '#ffffff',
    pixelRatio: 2,
    skipFonts: true,
  });

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Unable to render invoice image for PDF export.'));
    img.src = dataUrl;
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const maxWidth = pageWidth - margin * 2;
  const maxHeight = pageHeight - margin * 2;

  const aspectRatio = img.height / Math.max(1, img.width);
  let renderWidth = maxWidth;
  let renderHeight = renderWidth * aspectRatio;

  if (renderHeight > maxHeight) {
    renderHeight = maxHeight;
    renderWidth = renderHeight / aspectRatio;
  }

  const offsetX = (pageWidth - renderWidth) / 2;
  pdf.addImage(dataUrl, 'PNG', offsetX, margin, renderWidth, renderHeight, undefined, 'FAST');

  return pdf.output('blob');
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const safeName = sanitizeFilename(filename, 96);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function downloadInvoicePdf(
  element: HTMLElement | null,
  billNumber: string,
  customerName?: string,
  cachedBlob?: Blob | null
): Promise<{ filename: string; blob: Blob; nativeSaved?: boolean }> {
  const filename = buildInvoicePdfFilename(billNumber, customerName);
  let blob = cachedBlob || null;
  if (!blob) {
    if (!element) {
      throw new Error('Invoice sheet is not ready for PDF export.');
    }
    blob = await renderInvoiceElementToPdfBlob(element);
  }

  if (isCapacitorNativePlatform()) {
    const fileUri = await writeBlobToCapacitor(blob, filename);
    try {
      await Share.share({
        title: filename,
        files: [fileUri],
        dialogTitle: 'Save or Share Invoice PDF',
      });
    } catch (err) {
      // User cancelling share sheet after saving to Cache/Documents is not an error
      const message = err instanceof Error ? err.message.toLowerCase() : '';
      if (!message.includes('cancel')) {
        throw err;
      }
    }
    return { filename, blob, nativeSaved: true };
  }

  triggerBlobDownload(blob, filename);
  return { filename, blob, nativeSaved: false };
}

export function supportsNativePdfShare(): boolean {
  if (isCapacitorNativePlatform()) return true;
  if (typeof navigator === 'undefined' || typeof File === 'undefined') return false;
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try {
    const probe = new File([''], 'invoice.pdf', { type: 'application/pdf' });
    return nav.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareInvoicePdfNative(
  element: HTMLElement,
  billNumber: string,
  customerName: string,
  messageText: string,
  cachedBlob?: Blob | null
): Promise<{ outcome: 'shared' | 'cancelled' | 'downloaded'; filename: string; blob: Blob }> {
  const filename = buildInvoicePdfFilename(billNumber, customerName);
  const blob = cachedBlob || (await renderInvoiceElementToPdfBlob(element));

  if (isCapacitorNativePlatform()) {
    const fileUri = await writeBlobToCapacitor(blob, filename);
    try {
      await Share.share({
        title: filename,
        text: messageText,
        files: [fileUri],
        dialogTitle: 'Share Invoice PDF on WhatsApp',
      });
      return { outcome: 'shared', filename, blob };
    } catch (err) {
      const message = err instanceof Error ? err.message.toLowerCase() : '';
      if (message.includes('cancel') || (err instanceof Error && err.name === 'AbortError')) {
        return { outcome: 'cancelled', filename, blob };
      }
      throw err;
    }
  }

  const pdfFile = new File([blob], filename, { type: 'application/pdf' });
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };

  if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [pdfFile] })) {
    try {
      await nav.share({
        text: messageText,
        files: [pdfFile],
      });
      return { outcome: 'shared', filename, blob };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { outcome: 'cancelled', filename, blob };
      }
    }
  }

  triggerBlobDownload(blob, filename);
  return { outcome: 'downloaded', filename, blob };
}

/**
 * Cross-platform helper for exporting JSON/encrypted backup files on Desktop, Web, Electron,
 * and native Capacitor mobile (via Filesystem + Share).
 */
export async function exportTextFile(
  content: string,
  filename: string,
  mimeType = 'application/json;charset=utf-8'
): Promise<{ filename: string; nativeShared: boolean }> {
  const safeName = sanitizeFilename(filename, 96);

  if (isCapacitorNativePlatform()) {
    const path = `priya-erp/backups/${safeName}`;
    let fileUri: string;
    try {
      const res = await Filesystem.writeFile({
        path,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      fileUri = res.uri;
    } catch {
      const fallback = await Filesystem.writeFile({
        path,
        data: content,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      fileUri = fallback.uri;
    }

    try {
      await Share.share({
        title: safeName,
        files: [fileUri],
        dialogTitle: 'Save Priya Electricals Backup',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (!msg.includes('cancel')) {
        throw err;
      }
    }
    return { filename: safeName, nativeShared: true };
  }

  const blob = new Blob([content], { type: mimeType });
  triggerBlobDownload(blob, safeName);
  return { filename: safeName, nativeShared: false };
}

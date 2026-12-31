/**
 * Compresses an uploaded image File in the browser via Canvas into a lightweight
 * data URI strictly under `maxBytes` (default 95 KB, keeping well below 100 KB)
 * so it can be safely stored in PostgreSQL `tenants.logo_base64` without touching Cloud Run disk.
 */
export async function compressLogoFileToBase64(
  file: File,
  options: { maxDimension?: number; maxBytes?: number } = {}
): Promise<{ dataUrl: string; byteSize: number }> {
  const maxDimension = options.maxDimension ?? 240;
  const maxBytes = options.maxBytes ?? 95 * 1024;

  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Format logo harus PNG, JPG/JPEG, atau WebP.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File gambar tidak dapat diproses.'));
    el.src = rawDataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxDimension || height > maxDimension) {
    const scale = Math.min(maxDimension / width, maxDimension / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak tersedia di browser.');
  }

  // Fill white background for JPEG compatibility if needed
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const estimateBytes = (uri: string) => {
    const base64 = uri.split(',')[1] ?? '';
    return Math.ceil((base64.length * 3) / 4);
  };

  // Try PNG first if original was PNG and compact enough
  if (file.type === 'image/png') {
    const pngUrl = canvas.toDataURL('image/png');
    const pngBytes = estimateBytes(pngUrl);
    if (pngBytes <= maxBytes) {
      return { dataUrl: pngUrl, byteSize: pngBytes };
    }
  }

  // Otherwise encode JPEG with white background and step down quality
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  for (const quality of [0.85, 0.72, 0.6, 0.48, 0.35]) {
    const jpegUrl = canvas.toDataURL('image/jpeg', quality);
    const bytes = estimateBytes(jpegUrl);
    if (bytes <= maxBytes) {
      return { dataUrl: jpegUrl, byteSize: bytes };
    }
  }

  // Final smaller scale pass if still oversized
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = Math.max(1, Math.round(width * 0.65));
  smallCanvas.height = Math.max(1, Math.round(height * 0.65));
  const smallCtx = smallCanvas.getContext('2d');
  if (!smallCtx) {
    throw new Error('Gagal mengompres logo usaha.');
  }
  smallCtx.fillStyle = '#FFFFFF';
  smallCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
  smallCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);

  const finalUrl = smallCanvas.toDataURL('image/jpeg', 0.6);
  const finalBytes = estimateBytes(finalUrl);
  if (finalBytes > maxBytes) {
    throw new Error('Ukuran logo masih di atas 100 KB. Pilih gambar yang lebih sederhana.');
  }

  return { dataUrl: finalUrl, byteSize: finalBytes };
}

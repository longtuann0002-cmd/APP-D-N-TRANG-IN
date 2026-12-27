import fileSaver from 'file-saver';
const saveAs = (fileSaver as any).saveAs || fileSaver;
import { SheetLayout, PaperConfig, LayoutConfig, PhotoItem } from '../../types';
import { renderSheetToCanvas, clearFailedImageUrl, setCachedImage } from '../canvas/canvasRenderer';
import { scalePageForBorderless } from './borderlessScale';

export type ExportDpi = 150 | 300 | 600;

export interface ImageExportOptions {
  pages: SheetLayout[];
  paperConfig: PaperConfig;
  layoutConfig: LayoutConfig;
  photosMap: Map<string, PhotoItem>;
  dpi: ExportDpi;
  pageIndexToExport?: number; // if undefined, export all pages directly as JPG files
  baseFilename?: string;
  zipFilename?: string;
  borderlessScaleFactor?: number;
  onProgress?: (percent: number, status: string) => void;
}

/**
 * Computes pixels per mm for a given DPI
 * 1 inch = 25.4 mm
 */
export function getScaleForDpi(dpi: ExportDpi): number {
  return dpi / 25.4;
}

function loadImageToCache(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    clearFailedImageUrl(url);
    const img = new Image();
    if (/^https?:\/\//i.test(url)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      setCachedImage(url, img);
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

async function preloadBestPhoto(photo: PhotoItem): Promise<void> {
  // Always try full-resolution local url first, then high-res cloudUrl (2000px).
  // Never prefer tiny thumbnailUrl when exporting print images.
  const candidates = [photo.url, photo.cloudUrl].filter(
    (u): u is string => Boolean(u) && u !== photo.thumbnailUrl
  );
  for (const url of candidates) {
    const ok = await loadImageToCache(url);
    if (ok) return;
  }
  if (photo.thumbnailUrl) {
    await loadImageToCache(photo.thumbnailUrl);
  }
}

/**
 * Renders a high-resolution canvas for a single page and returns it as a Blob
 */
export async function renderPageToBlob(
  rawPage: SheetLayout,
  paperConfig: PaperConfig,
  rawLayoutConfig: LayoutConfig,
  photosMap: Map<string, PhotoItem>,
  dpi: ExportDpi,
  borderlessScaleFactor: number = 1
): Promise<Blob> {
  const { page, layoutConfig } = scalePageForBorderless(rawPage, rawLayoutConfig, borderlessScaleFactor);
  // Pre-load all photos (including sub-slots) into imageCache using highest-res available source
  const photoIds = new Set<string>();
  for (const s of page.placedPhotos) {
    if (s.photoId) photoIds.add(s.photoId);
    if (s.subPhotos) {
      for (const id of Object.values(s.subPhotos)) {
        if (typeof id === 'string' && id) photoIds.add(id);
      }
    }
  }
  const photosToLoad = Array.from(photoIds)
    .map(id => photosMap.get(id))
    .filter((p): p is PhotoItem => Boolean(p));
  await Promise.all(photosToLoad.map(preloadBestPhoto));

  const scale = getScaleForDpi(dpi);
  const canvas = document.createElement('canvas');

  renderSheetToCanvas(
    canvas,
    page,
    paperConfig,
    layoutConfig,
    photosMap,
    {
      scale,
      showMargins: false,
      showCutLines: layoutConfig.cutLineStyle !== 'none',
      dprOverride: 1,
      isExport: true
    }
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob failed'));
      },
      'image/jpeg',
      0.96
    );
  });
}

/**
 * Exports single page or all pages directly as high-resolution JPG files (no ZIP)
 */
export async function exportToJpg(options: ImageExportOptions): Promise<void> {
  const {
    pages,
    paperConfig,
    layoutConfig,
    photosMap,
    dpi,
    pageIndexToExport,
    baseFilename,
    zipFilename,
    borderlessScaleFactor = 1,
    onProgress
  } = options;

  const cleanBase = (baseFilename || (zipFilename ? zipFilename.replace(/\.zip$/i, '') : 'CaosPrint'))
    .replace(/[/\\?%*:|"<>]/g, '_');

  if (pageIndexToExport !== undefined) {
    if (onProgress) onProgress(30, `Đang tạo ảnh trang ${pageIndexToExport + 1} (${dpi} DPI)...`);
    const blob = await renderPageToBlob(
      pages[pageIndexToExport],
      paperConfig,
      layoutConfig,
      photosMap,
      dpi,
      borderlessScaleFactor
    );
    if (onProgress) onProgress(90, 'Đang tải file ảnh về máy...');
    saveAs(blob, `${cleanBase}_trang_${pageIndexToExport + 1}_${dpi}dpi.jpg`);
    if (onProgress) onProgress(100, 'Hoàn thành!');
    return;
  }

  // Export all pages directly as individual .jpg files (no ZIP packaging)
  const total = pages.length;
  for (let idx = 0; idx < total; idx++) {
    if (onProgress) {
      const pct = Math.round(10 + ((idx + 0.5) / total) * 85);
      onProgress(pct, `Đang xuất & tải trực tiếp ảnh tờ ${idx + 1}/${total} (${dpi} DPI)...`);
    }

    const blob = await renderPageToBlob(
      pages[idx],
      paperConfig,
      layoutConfig,
      photosMap,
      dpi,
      borderlessScaleFactor
    );

    saveAs(blob, `${cleanBase}_to_${idx + 1}_${dpi}dpi.jpg`);

    if (idx < total - 1) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  if (onProgress) onProgress(100, `Hoàn thành tải ${total} ảnh JPG!`);
}

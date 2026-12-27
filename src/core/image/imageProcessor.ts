import exifr from 'exifr';
import { PhotoItem, PhotoFilterSettings } from '../../types';

/**
 * Reads EXIF orientation and returns rotation in degrees
 */
export async function getExifRotationDegrees(file: File): Promise<number> {
  try {
    const exif = await Promise.race([
      exifr.parse(file, ['Orientation']),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
    ]);
    if (!exif || !exif.Orientation) return 0;

    switch (exif.Orientation) {
      case 3:
        return 180;
      case 6:
        return 90;
      case 8:
        return 270;
      default:
        return 0;
    }
  } catch (err) {
    console.warn('Could not read EXIF data:', err);
    return 0;
  }
}

import { savePhotoBlob, getPhotoBlob } from '../storage/indexedDbStorage';

/**
 * Loads an image file and returns PhotoItem with dimensions and aspect ratio.
 * Persists binary Blob in IndexedDB to survive page reloads/F5.
 */
export async function processUploadedFile(file: File): Promise<PhotoItem> {
  const photoId = 'photo-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
  const url = URL.createObjectURL(file);

  // Persist blob in IndexedDB and await completion so iOS Safari doesn't drop it on quick app exit
  const savePromise = savePhotoBlob(photoId, file).catch((err) => {
    console.warn('Could not save photo blob to IndexedDB:', err);
  });

  // Read EXIF orientation and image dimensions + tiny fallback thumbnail in parallel
  const exifPromise = getExifRotationDegrees(file);
  const imgPromise = new Promise<{ naturalWidth: number; naturalHeight: number; thumbnailUrl?: string }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let thumbnailUrl: string | undefined;
      try {
        thumbnailUrl = createThumbnail(img, 180, 0.6);
      } catch {
        thumbnailUrl = undefined;
      }
      resolve({ naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, thumbnailUrl });
    };
    img.onerror = () => reject(new Error(`Không thể đọc file ảnh: ${file.name}`));
    img.src = url;
  });

  const [exifRotation, dims] = await Promise.all([exifPromise, imgPromise, savePromise]);
  let width = dims.naturalWidth;
  let height = dims.naturalHeight;

  if (exifRotation === 90 || exifRotation === 270) {
    const temp = width;
    width = height;
    height = temp;
  }

  return {
    id: photoId,
    file,
    url,
    thumbnailUrl: dims.thumbnailUrl,
    originalName: file.name,
    widthPx: width,
    heightPx: height,
    aspect: width / height,
    rotation: exifRotation,
    sizeBytes: file.size,
    status: 'ready'
  };
}

/**
 * Restores live blob URLs for photos from IndexedDB (full print quality),
 * or falls back to lightweight cloud preview URL / embedded thumbnail if needed.
 */
export async function restoreProjectPhotos(photos: PhotoItem[]): Promise<PhotoItem[]> {
  return Promise.all(
    photos.map(async (photo) => {
      if (!photo.url || photo.url.startsWith('blob:') || photo.url.startsWith('data:')) {
        const blob = await getPhotoBlob(photo.id);
        if (blob) {
          const freshUrl = URL.createObjectURL(blob);
          const restoredFile = photo.file || (blob instanceof File ? blob : new File([blob], photo.originalName, { type: blob.type || 'image/jpeg' }));
          return {
            ...photo,
            url: freshUrl,
            file: restoredFile,
            status: 'ready'
          };
        }
        // Not in this device's IndexedDB -> fall back to Cloud preview if available
        if (photo.cloudUrl) {
          return {
            ...photo,
            url: photo.cloudUrl,
            status: 'ready'
          };
        }
        // Last resort -> embedded lightweight thumbnail so iOS Safari never shows broken [?]
        if (photo.thumbnailUrl && photo.url !== photo.thumbnailUrl) {
          return {
            ...photo,
            url: photo.thumbnailUrl,
            status: 'ready'
          };
        }
      }
      return photo;
    })
  );
}

/**
 * Generates a print-ready lightweight WebP/JPEG copy (~200-350KB, max 2000px) for Supabase Storage sync
 * without altering the full-resolution original file stored locally in IndexedDB for printing.
 */
export async function createCloudPreviewBlob(file: File, maxDim: number = 2000): Promise<Blob | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.max(1, Math.round((h * maxDim) / w));
            w = maxDim;
          } else {
            w = Math.max(1, Math.round((w * maxDim) / h));
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(objectUrl);

        canvas.toBlob(
          (webpBlob) => {
            if (webpBlob) {
              resolve(webpBlob);
            } else {
              canvas.toBlob((jpgBlob) => resolve(jpgBlob), 'image/jpeg', 0.85);
            }
          },
          'image/webp',
          0.85
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

/**
 * Analyzes an image on a tiny 64x64 canvas to calculate smart per-photo
 * brightness / contrast / saturation compensation for Epson L8050 printers.
 * Dark photos receive a stronger boost; bright/high-highlight photos receive minimal or zero boost.
 */
export async function analyzePhotoForL8050(photo: PhotoItem): Promise<PhotoFilterSettings> {
  const fallback: PhotoFilterSettings = {
    brightness: 8,
    contrast: 3,
    saturation: -10,
    redCastCorrection: 5,
    preset: 'l8050'
  };
  const candidateUrl = photo.url || photo.cloudUrl || photo.thumbnailUrl;
  if (!candidateUrl) return fallback;

  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(candidateUrl)) {
      img.crossOrigin = 'anonymous';
    }

    const timeout = setTimeout(() => resolve(fallback), 1800);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const totalPixels = size * size;

        let lumaSum = 0;
        let highlightCount = 0;
        let satSum = 0;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          rSum += r;
          gSum += g;
          bSum += b;
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          lumaSum += luma;
          if (luma > 235) highlightCount++;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          if (max > 0) {
            satSum += ((max - min) / max) * 100;
          }
        }

        const meanLuma = lumaSum / totalPixels;
        const highlightRatio = highlightCount / totalPixels;
        const meanSat = satSum / totalPixels;
        const meanR = rSum / totalPixels;
        const meanG = gSum / totalPixels;
        const meanB = bSum / totalPixels;

        let brightness = 0;
        let contrast = 2;
        let saturation = -10;

        // Avoid negative contrast (negative contrast lifts blacks -> dull/hazy prints on L8050)
        if (meanLuma > 190 || highlightRatio > 0.15) {
          brightness = 0;
          contrast = 4;
          saturation = -8;
        } else if (meanLuma >= 155) {
          brightness = Math.round(1 + ((190 - meanLuma) / 35) * 3); // +1 to +4
          contrast = 3;
          saturation = -10;
        } else if (meanLuma >= 120) {
          brightness = Math.round(5 + ((155 - meanLuma) / 35) * 4); // +5 to +9
          contrast = 2;
          saturation = -10;
        } else if (meanLuma >= 85) {
          brightness = Math.round(10 + ((120 - meanLuma) / 35) * 4); // +10 to +14
          contrast = 2;
          saturation = -9;
        } else {
          brightness = Math.round(15 + Math.min(1, (85 - meanLuma) / 60) * 5); // +15 to +20
          contrast = 1;
          saturation = -7;
        }

        // Guard highlights if moderately bright (>8% near-white pixels)
        if (highlightRatio > 0.08 && brightness > 6) {
          brightness = Math.max(2, Math.round(brightness * 0.5));
        }

        // Ease oversaturated photos more for L8050 dye ink
        if (meanSat > 55) {
          saturation -= 4;
        } else if (meanSat > 42) {
          saturation -= 2;
        }

        // Smart anti-red cast compensation (adds subtle Cyan by cutting Red)
        // Base 5% compensates Epson L8050 dye/compatible ink magenta-red drift
        const redExcess = meanR - (meanG + meanB) / 2;
        let redCastCorrection = 5;
        if (redExcess > 28) {
          redCastCorrection = 9;
        } else if (redExcess > 16) {
          redCastCorrection = 7;
        } else if (redExcess < -10) {
          redCastCorrection = 3;
        }

        resolve({
          brightness,
          contrast,
          saturation,
          redCastCorrection,
          preset: 'l8050'
        });
      } catch {
        resolve(fallback);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(fallback);
    };

    img.src = candidateUrl;
  });
}

/**
 * Creates a scaled thumbnail data URL for lightweight rendering
 */
export function createThumbnail(img: HTMLImageElement, maxDim: number = 300, quality: number = 0.85): string {
  const canvas = document.createElement('canvas');
  let { width, height } = img;

  if (width > height) {
    if (width > maxDim) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    }
  } else {
    if (height > maxDim) {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  }
  return img.src;
}

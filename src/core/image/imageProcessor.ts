import exifr from 'exifr';
import { PhotoItem } from '../../types';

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

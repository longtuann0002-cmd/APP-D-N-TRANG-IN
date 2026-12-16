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

  // Persist blob in IndexedDB asynchronously without blocking UI display
  savePhotoBlob(photoId, file).catch((err) => {
    console.warn('Could not save photo blob to IndexedDB:', err);
  });

  // Read EXIF orientation and image dimensions in parallel
  const exifPromise = getExifRotationDegrees(file);
  const imgPromise = new Promise<{ naturalWidth: number; naturalHeight: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight });
    img.onerror = () => reject(new Error(`Không thể đọc file ảnh: ${file.name}`));
    img.src = url;
  });

  const [exifRotation, dims] = await Promise.all([exifPromise, imgPromise]);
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
 * or falls back to lightweight cloud preview URL if opened on another device.
 */
export async function restoreProjectPhotos(photos: PhotoItem[]): Promise<PhotoItem[]> {
  return Promise.all(
    photos.map(async (photo) => {
      if (!photo.url || photo.url.startsWith('blob:')) {
        const blob = await getPhotoBlob(photo.id);
        if (blob) {
          const freshUrl = URL.createObjectURL(blob);
          const restoredFile = photo.file || (blob instanceof File ? blob : new File([blob], photo.originalName, { type: blob.type }));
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
      }
      return photo;
    })
  );
}

/**
 * Generates a lightweight WebP/JPEG preview Blob (~30-50KB) for Supabase Storage sync
 * without altering the full-resolution original file stored locally for printing.
 */
export async function createCloudPreviewBlob(file: File, maxDim: number = 900): Promise<Blob | null> {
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
              canvas.toBlob((jpgBlob) => resolve(jpgBlob), 'image/jpeg', 0.8);
            }
          },
          'image/webp',
          0.8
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
export function createThumbnail(img: HTMLImageElement, maxDim: number = 300): string {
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
    return canvas.toDataURL('image/jpeg', 0.85);
  }
  return img.src;
}

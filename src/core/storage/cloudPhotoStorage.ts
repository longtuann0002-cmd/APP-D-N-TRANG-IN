import { supabase, isSupabaseConfigured } from './supabaseClient';

export const ORDER_PHOTOS_BUCKET = 'order-photos';

/**
 * Uploads a lightweight preview WebP/JPEG blob (~30-50KB) to Supabase Storage
 * so other devices can view & arrange the order without consuming heavy storage.
 */
export async function uploadPreviewToCloud(
  projectId: string,
  photoId: string,
  previewBlob: Blob
): Promise<{ cloudUrl: string; cloudPath: string } | null> {
  if (!isSupabaseConfigured() || !supabase) return null;

  try {
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) return null;

    const ext = previewBlob.type.includes('webp') ? 'webp' : 'jpg';
    const cloudPath = `${userId}/${projectId}/${photoId}.${ext}`;

    const { error } = await supabase.storage
      .from(ORDER_PHOTOS_BUCKET)
      .upload(cloudPath, previewBlob, {
        contentType: previewBlob.type || 'image/webp',
        upsert: true
      });

    if (error) {
      console.warn('Cloud photo preview upload skipped:', error.message);
      return null;
    }

    const { data: publicData } = supabase.storage
      .from(ORDER_PHOTOS_BUCKET)
      .getPublicUrl(cloudPath);

    return {
      cloudUrl: publicData.publicUrl,
      cloudPath
    };
  } catch (err) {
    console.warn('Cloud photo upload exception:', err);
    return null;
  }
}

/**
 * Deletes preview images from Supabase Storage when an order is delivered or deleted
 * to automatically free up storage quota.
 */
export async function deleteCloudPhotos(cloudPaths: string[]): Promise<void> {
  const validPaths = cloudPaths.filter(Boolean);
  if (validPaths.length === 0 || !isSupabaseConfigured() || !supabase) return;

  try {
    const { error } = await supabase.storage
      .from(ORDER_PHOTOS_BUCKET)
      .remove(validPaths);

    if (error) {
      console.warn('Could not clean up cloud photos:', error.message);
    }
  } catch (err) {
    console.warn('deleteCloudPhotos exception:', err);
  }
}

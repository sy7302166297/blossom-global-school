import { getSupabaseClient } from '@/lib/supabase';

export const AVATAR_BUCKET = 'avatars';
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function validateAvatarFile(file: File): string | null {
  if (!(ALLOWED_AVATAR_TYPES as readonly string[]).includes(file.type)) {
    return 'Please choose a JPG, PNG, or WEBP image file.';
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return 'Image must be 2 MB or smaller.';
  }
  return null;
}

/**
 * Uploads an image file to the public Supabase Storage "avatars" bucket
 * under the specified folder prefix (e.g., "<auth_uid>", "students/<id>", "teachers/<id>")
 * and returns its public URL.
 */
export async function uploadAvatarFile(
  file: File,
  folderPath: string
): Promise<string> {
  const validationError = validateAvatarFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const ext = MIME_TO_EXT[file.type] ?? 'jpg';
  const cleanFolder = folderPath.replace(/^\/+|\/+$/g, '');
  const objectPath = `${cleanFolder}/${Date.now()}.${ext}`;

  const supabase = getSupabaseClient();
  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(objectPath, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadError) {
    const msg = uploadError.message || 'Upload failed.';
    if (msg.toLowerCase().includes('bucket') && msg.toLowerCase().includes('not found')) {
      throw new Error(
        'Storage bucket "avatars" not found. Run migration 005_avatars_and_timetable_teachers.sql in Supabase SQL Editor.'
      );
    }
    throw new Error(msg);
  }

  const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw new Error('Could not resolve public URL for the uploaded photo.');
  }
  return data.publicUrl;
}

export function getInitialsFromName(name: string | null | undefined, fallback = 'U'): string {
  const clean = (name ?? '').trim();
  if (!clean) return fallback;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

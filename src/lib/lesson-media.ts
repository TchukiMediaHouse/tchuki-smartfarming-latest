import { supabase } from './supabase';

export async function uploadLessonMedia(file: File, userId: string, kind: 'image' | 'video'): Promise<string> {
  const limit = kind === 'image' ? 10 : 50;
  if (!file.type.startsWith(`${kind}/`)) throw new Error(`Please select a ${kind} file.`);
  if (file.size > limit * 1024 * 1024) throw new Error(`${kind === 'image' ? 'Image' : 'Video'} must be smaller than ${limit} MB.`);

  const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || (kind === 'image' ? 'jpg' : 'mp4');
  const path = `lessons/${userId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from('lesson-media').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(`File upload failed: ${error.message}`);

  const { data, error: signedError } = await supabase.storage.from('lesson-media').createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
  if (signedError || !data?.signedUrl) throw new Error(`Could not display uploaded ${kind}. Please try again.`);
  return data.signedUrl;
}
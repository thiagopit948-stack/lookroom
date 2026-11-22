import { z } from 'zod';
import { createSupabaseRestrictedAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_LOOK_IMAGE_BYTES,
} from '@/modules/social/domain/media-security';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import { isOwnedMediaPath, LOOK_MEDIA_BUCKET } from '@/modules/social/server/media-storage';

export const runtime = 'nodejs';

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ imageId: string }> },
): Promise<Response> {
  const { imageId } = await params;
  if (!z.uuid().safeParse(imageId).success) {
    return new Response(null, { status: 404, headers: privateHeaders });
  }

  try {
    // The viewer's RLS controls both the image row and the joined post.
    const viewer = await createSupabaseServerClient<Phase3Database>();
    const { data: image, error } = await viewer.from('post_images')
      .select('storage_path, mime_type, byte_size, posts!inner(author_id)')
      .eq('id', imageId)
      .eq('is_server_validated', true)
      .eq('posts.is_hidden_by_moderation', false)
      .maybeSingle();
    if (error) {
      return new Response(null, { status: 503, headers: privateHeaders });
    }
    const mime = ALLOWED_IMAGE_MIME_TYPES.find((type) => type === image?.mime_type);
    if (!image || !mime || !isOwnedMediaPath(image.storage_path, image.posts.author_id)) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }

    const admin = createSupabaseRestrictedAdminClient<Phase3Database>();
    const { data: file, error: readError } = await admin.storage.from(LOOK_MEDIA_BUCKET)
      .download(image.storage_path);
    if (readError || !file || file.size !== image.byte_size || file.size > MAX_LOOK_IMAGE_BYTES) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }

    return new Response(file, { headers: { ...privateHeaders, 'Content-Type': mime } });
  } catch {
    return new Response(null, { status: 503, headers: privateHeaders });
  }
}

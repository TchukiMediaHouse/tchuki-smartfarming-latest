import { createFileRoute } from '@tanstack/react-router';
import { getAuthenticatedAppUser, isSameOriginMutation } from '@/lib/app-auth.server';
import type { Lesson } from '@/types';

const LESSON_FIELDS = 'id, title, title_chichewa, category, content, content_chichewa, image_url, video_url, document_url, created_by, created_at, updated_at, is_free';

function errorResponse(message: string, status = 400): Response {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function isLessonCategory(value: unknown): value is Lesson['category'] {
  return typeof value === 'string' && [
    'Crop Production',
    'Livestock',
    'Irrigation',
    'Agribusiness',
    'Climate Smart Agriculture',
    'Farm Technology',
  ].includes(value);
}

export const Route = createFileRoute('/api/lessons')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getAuthenticatedAppUser(request);
        if (!user) return errorResponse('Sign in to view lessons.', 401);

        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        let query = supabaseAdmin.from('lessons').select(LESSON_FIELDS).order('created_at', { ascending: false });
        if (user.role !== 'admin' && user.subscription_plan !== 'lifetime_premium') {
          query = query.eq('is_free', true);
        }
        const { data, error } = await query;
        if (error) {
          console.error('[lessons] Could not load lessons:', error.message);
          return errorResponse('Lessons could not be loaded.', 500);
        }
        return Response.json({ lessons: data }, { headers: { 'Cache-Control': 'no-store' } });
      },
      POST: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        const user = await getAuthenticatedAppUser(request);
        if (user?.role !== 'admin') return errorResponse('Administrator access required.', 403);

        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (
          typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 180 ||
          !isLessonCategory(body.category) ||
          (body.content !== null && body.content !== undefined && typeof body.content !== 'string') ||
          (body.is_free !== undefined && typeof body.is_free !== 'boolean')
        ) {
          return errorResponse('Enter a valid lesson title, category, content and access level.');
        }

        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const { data, error } = await supabaseAdmin
          .from('lessons')
          .insert({
            title: body.title.trim(),
            category: body.category,
            content: typeof body.content === 'string' ? body.content : null,
            image_url: typeof body.image_url === 'string' ? body.image_url : null,
            video_url: typeof body.video_url === 'string' ? body.video_url : null,
            created_by: user.id,
            is_free: body.is_free !== false,
          })
          .select(LESSON_FIELDS)
          .single();
        if (error || !data) {
          console.error('[lessons] Could not create lesson:', error?.message);
          return errorResponse('Lesson could not be saved.', 500);
        }
        return Response.json({ lesson: data }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
      },
      PATCH: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        const user = await getAuthenticatedAppUser(request);
        if (user?.role !== 'admin') return errorResponse('Administrator access required.', 403);

        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (
          typeof body.id !== 'string' ||
          typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 180 ||
          !isLessonCategory(body.category) ||
          (body.content !== null && body.content !== undefined && typeof body.content !== 'string') ||
          (body.is_free !== undefined && typeof body.is_free !== 'boolean')
        ) {
          return errorResponse('Enter a valid lesson update.');
        }

        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const { data, error } = await supabaseAdmin
          .from('lessons')
          .update({
            title: body.title.trim(),
            category: body.category,
            content: typeof body.content === 'string' ? body.content : null,
            image_url: typeof body.image_url === 'string' ? body.image_url : null,
            video_url: typeof body.video_url === 'string' ? body.video_url : null,
            is_free: body.is_free !== false,
            updated_at: new Date().toISOString(),
          })
          .eq('id', body.id)
          .select(LESSON_FIELDS)
          .maybeSingle();
        if (error || !data) {
          console.error('[lessons] Could not update lesson:', error?.message);
          return errorResponse('Lesson could not be updated.', 500);
        }
        return Response.json({ lesson: data }, { headers: { 'Cache-Control': 'no-store' } });
      },
      DELETE: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        const user = await getAuthenticatedAppUser(request);
        if (user?.role !== 'admin') return errorResponse('Administrator access required.', 403);

        let body: { id?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (typeof body.id !== 'string') return errorResponse('Select a lesson to delete.');

        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const { error } = await supabaseAdmin.from('lessons').delete().eq('id', body.id);
        if (error) {
          console.error('[lessons] Could not delete lesson:', error.message);
          return errorResponse('Lesson could not be deleted.', 500);
        }
        return Response.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
      },
    },
  },
});

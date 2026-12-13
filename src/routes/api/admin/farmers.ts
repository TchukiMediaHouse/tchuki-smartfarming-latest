import { createFileRoute } from '@tanstack/react-router';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { getAuthenticatedAppUser, isSameOriginMutation } from '@/lib/app-auth.server';

const FARMER_FIELDS = 'id, phone, email, full_name, role, district, is_approved, status, created_at, updated_at, subscription_plan';

function errorResponse(message: string, status = 400): Response {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function isAdmin(request: Request): Promise<boolean> {
  return (await getAuthenticatedAppUser(request))?.role === 'admin';
}

export const Route = createFileRoute('/api/admin/farmers')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!(await isAdmin(request))) return errorResponse('Administrator access required.', 403);
        const { data, error } = await supabaseAdmin.from('users')
          .select(FARMER_FIELDS).eq('role', 'farmer').order('created_at', { ascending: false });
        if (error) {
          console.error('[admin-farmers] Could not load farmers:', error.message);
          return errorResponse('Farmer accounts could not be loaded.', 500);
        }
        return Response.json({ farmers: data }, { headers: { 'Cache-Control': 'no-store' } });
      },
      PATCH: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        if (!(await isAdmin(request))) return errorResponse('Administrator access required.', 403);
        let body: { id?: unknown; status?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (typeof body.id !== 'string' || !['approved', 'rejected', 'suspended'].includes(String(body.status))) {
          return errorResponse('Invalid farmer status update.');
        }
        const status = body.status as 'approved' | 'rejected' | 'suspended';
        const { error } = await supabaseAdmin.from('users')
          .update({ status, is_approved: status === 'approved', updated_at: new Date().toISOString() })
          .eq('id', body.id).eq('role', 'farmer');
        if (error) {
          console.error('[admin-farmers] Could not update farmer:', error.message);
          return errorResponse('Farmer account could not be updated.', 500);
        }
        return Response.json({ success: true });
      },
      DELETE: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        if (!(await isAdmin(request))) return errorResponse('Administrator access required.', 403);
        let body: { id?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (typeof body.id !== 'string') return errorResponse('Select a farmer account to delete.');
        const { error } = await supabaseAdmin.from('users').delete().eq('id', body.id).eq('role', 'farmer');
        if (error) {
          console.error('[admin-farmers] Could not delete farmer:', error.message);
          return errorResponse('Farmer account could not be deleted.', 500);
        }
        return Response.json({ success: true });
      },
    },
  },
});

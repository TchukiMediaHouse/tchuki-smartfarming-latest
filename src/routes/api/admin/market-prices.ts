import { createFileRoute } from '@tanstack/react-router';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { getAuthenticatedAppUser, isSameOriginMutation } from '@/lib/app-auth.server';

const FIELDS = 'id, crop_id, crop_name, market_name, buying_price, selling_price, unit, updated_at, created_at';

function errorResponse(message: string, status = 400) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function requireAdmin(request: Request) {
  return (await getAuthenticatedAppUser(request))?.role === 'admin';
}

function validatePriceBody(body: Record<string, unknown>) {
  return typeof body.crop_name === 'string' && body.crop_name.trim().length > 0 &&
    typeof body.market_name === 'string' && body.market_name.trim().length > 0 &&
    typeof body.unit === 'string' && body.unit.trim().length > 0 &&
    typeof body.buying_price === 'number' && Number.isFinite(body.buying_price) && body.buying_price >= 0 &&
    typeof body.selling_price === 'number' && Number.isFinite(body.selling_price) && body.selling_price >= 0;
}

export const Route = createFileRoute('/api/admin/market-prices')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        if (!(await requireAdmin(request))) return errorResponse('Administrator access required.', 403);
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (!validatePriceBody(body)) return errorResponse('Enter valid market price details.');
        const { data, error } = await supabaseAdmin.from('market_prices').insert({
          crop_name: (body.crop_name as string).trim(),
          market_name: (body.market_name as string).trim(),
          buying_price: body.buying_price as number,
          selling_price: body.selling_price as number,
          unit: (body.unit as string).trim(),
          updated_at: new Date().toISOString(),
        }).select(FIELDS).single();
        if (error || !data) {
          console.error('[admin-market-prices] Could not create market price:', error?.message);
          return errorResponse('Market price could not be saved.', 500);
        }
        return Response.json({ price: data }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
      },
      PATCH: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        if (!(await requireAdmin(request))) return errorResponse('Administrator access required.', 403);
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (typeof body.id !== 'string' || !validatePriceBody(body)) return errorResponse('Enter valid market price details.');
        const { data, error } = await supabaseAdmin.from('market_prices').update({
          crop_name: (body.crop_name as string).trim(),
          market_name: (body.market_name as string).trim(),
          buying_price: body.buying_price as number,
          selling_price: body.selling_price as number,
          unit: (body.unit as string).trim(),
          updated_at: new Date().toISOString(),
        }).eq('id', body.id).select(FIELDS).maybeSingle();
        if (error || !data) {
          console.error('[admin-market-prices] Could not update market price:', error?.message);
          return errorResponse('Market price could not be updated.', 500);
        }
        return Response.json({ price: data }, { headers: { 'Cache-Control': 'no-store' } });
      },
      DELETE: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        if (!(await requireAdmin(request))) return errorResponse('Administrator access required.', 403);
        let body: { id?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (typeof body.id !== 'string') return errorResponse('Select a market price to delete.');
        const { error } = await supabaseAdmin.from('market_prices').delete().eq('id', body.id);
        if (error) {
          console.error('[admin-market-prices] Could not delete market price:', error.message);
          return errorResponse('Market price could not be deleted.', 500);
        }
        return Response.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
      },
    },
  },
});

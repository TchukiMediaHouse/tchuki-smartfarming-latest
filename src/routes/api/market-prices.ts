import { createFileRoute } from '@tanstack/react-router';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { getAuthenticatedAppUser } from '@/lib/app-auth.server';

const MARKET_PRICE_FIELDS = 'id, crop_id, crop_name, market_name, buying_price, selling_price, unit, updated_at, created_at';

export const Route = createFileRoute('/api/market-prices')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getAuthenticatedAppUser(request);
        if (!user) return Response.json({ error: 'Sign in to view market prices.' }, { status: 401 });
        let query = supabaseAdmin.from('market_prices').select(MARKET_PRICE_FIELDS).order('crop_name');
        if (user.role !== 'admin' && user.subscription_plan !== 'lifetime_premium') query = query.limit(5);
        const { data, error } = await query;
        if (error) {
          console.error('[market-prices] Could not load market prices:', error.message);
          return Response.json({ error: 'Market prices could not be loaded.' }, { status: 500 });
        }
        return Response.json(
          { prices: data, premiumOnly: user.role !== 'admin' && user.subscription_plan !== 'lifetime_premium' },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      },
    },
  },
});

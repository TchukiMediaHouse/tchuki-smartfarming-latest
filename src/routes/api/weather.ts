import { createFileRoute } from '@tanstack/react-router';
import { getAuthenticatedAppUser } from '@/lib/app-auth.server';

const DAILY_WEATHER = [
  { high: 28, low: 16, condition: 'Partly Cloudy', icon: 'cloud' },
  { high: 26, low: 15, condition: 'Rain Showers', icon: 'rain' },
  { high: 24, low: 14, condition: 'Rain', icon: 'rain' },
  { high: 25, low: 15, condition: 'Cloudy', icon: 'cloud' },
  { high: 27, low: 16, condition: 'Sunny', icon: 'sun' },
  { high: 29, low: 17, condition: 'Sunny', icon: 'sun' },
  { high: 28, low: 16, condition: 'Partly Cloudy', icon: 'cloud' },
] as const;

export const Route = createFileRoute('/api/weather')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getAuthenticatedAppUser(request);
        if (!user) {
          return Response.json({ error: 'Sign in to view weather information.' }, { status: 401 });
        }

        const fullForecast = user.role === 'admin' || user.subscription_plan === 'lifetime_premium';
        const today = new Date();
        const forecast = DAILY_WEATHER.slice(0, fullForecast ? 7 : 3).map((conditions, index) => {
          const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + index));
          return {
            ...conditions,
            day: index === 0 ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
            date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
          };
        });

        return Response.json({
          current: {
            temp: 26,
            condition: 'Partly Cloudy',
            humidity: 65,
            wind: 12,
            feelsLike: 28,
            uvIndex: 6,
          },
          forecast,
          fullForecast,
        }, { headers: { 'Cache-Control': 'no-store' } });
      },
    },
  },
});

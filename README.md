# Exact Screen Match

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/a2d4ce26-ec12-4541-bc05-ac4f908e1058).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Premium subscriptions deployment

Before deploying the subscription features, apply `supabase/migrations/20261212163000_subscriptions_and_activation.sql` to the Supabase project used by the app. Configure these server-only environment variables in the hosting provider:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TCHUKI_SESSION_SECRET` (a randomly generated secret with at least 32 characters)
- `OPENAI_API_KEY` for the server-side AI endpoints (and `OPENAI_BASE_URL` / `AI_MODEL` only when required by the provider)

Keep the Supabase service-role key out of all `VITE_` variables. The public browser configuration continues to use `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
Metered AI requests use the app's same-origin API so the server can verify the farmer's session and monthly allowance; do not route them through a different origin.

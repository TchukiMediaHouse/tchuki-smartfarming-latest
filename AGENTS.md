<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## App rules

- Farmer accounts live in the app's own `public.users` table (phone + password hash, admin approval), not Supabase Auth — the app was built for phone-based farmer sign-in with manual approval.
- The whole app is one client-rendered shell: `src/routes/index.tsx` renders `src/AppRoot.tsx`, which switches screens from `src/contexts/AppContext.tsx`. Add screens as components under `src/components/<Feature>/`, not as new routes.
- AI calls go through Lovable AI Gateway in `src/lib/*.server.ts` and the `src/routes/api/*` endpoints; never call model providers from the browser.
- Marketplace and diagnosis photos use private storage buckets with long-lived signed URLs, because public buckets are blocked in this workspace.
- Lesson images and videos use the private `lesson-media` bucket and shared signed-URL upload helper, so both lesson editors store playable device uploads without public bucket access.

// Base URL for the AI endpoints. Empty = same site (Lovable hosting).
// On other hosts (e.g. Netlify) set VITE_AI_API_BASE=https://tchuki.lovable.app
// so AI requests go to the Lovable-hosted server, where the key lives.
const BASE = ((import.meta.env.VITE_AI_API_BASE as string | undefined) ?? "").replace(/\/+$/, "");

export const aiUrl = (path: string) => `${BASE}${path}`;

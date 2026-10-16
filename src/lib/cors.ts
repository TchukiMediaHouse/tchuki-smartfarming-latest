export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "https://tchuki-smartapp.netlify.app",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
};

export const corsPreflight = () => new Response(null, { status: 204, headers: CORS_HEADERS });

export async function withCors(response: Response): Promise<Response> {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

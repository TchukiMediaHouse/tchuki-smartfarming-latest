// Metered AI requests must share the app origin so the HttpOnly session cookie is sent.
export const aiUrl = (path: string) => path;

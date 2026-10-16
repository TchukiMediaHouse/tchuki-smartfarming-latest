import { createOpenAI } from "@ai-sdk/openai";

// OpenAI-compatible provider. On Netlify, AI Gateway injects OPENAI_API_KEY and
// OPENAI_BASE_URL automatically; any OpenAI-compatible endpoint also works.
// Server-only: never expose these through VITE_ variables.
export function getModelId() {
  return process.env["AI_MODEL"] || "gpt-4o-mini";
}

export function createGateway() {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) throw new Error("AI is not configured on the server (OPENAI_API_KEY missing).");
  const baseURL = process.env["OPENAI_BASE_URL"] || undefined;

  const provider = createOpenAI(baseURL ? { apiKey, baseURL } : { apiKey });
  return { provider };
}

export function aiErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("402")) {
    return "The AI service is out of credits. Please top up to continue using AI features.";
  }
  if (message.includes("429")) {
    return "Too many AI requests right now. Please wait a moment and try again.";
  }
  return message || "The AI service could not complete this request.";
}

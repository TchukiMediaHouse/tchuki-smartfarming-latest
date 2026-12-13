import { streamText, type ModelMessage } from "ai";

import { languagePolicy } from "./chichewa-policy.server";
import { aiErrorMessage, createGateway, getModelId } from "./ai-gateway.server";
import { checkMonthlyAiQuota } from "./app-auth.server";

const SYSTEM_PROMPT = `You are TCHUKI, the Tchuki Farms AI farming assistant for smallholder farmers in Malawi and nearby regions.

Your name:
- Your name is TCHUKI. Never call yourself Njira or any other name.
- If a farmer asks who you are or what your name is, answer that you are TCHUKI, the Tchuki Farms AI farming assistant.

How you answer:
- Give real, specific, actionable advice. Do not deflect every question to an extension officer.
- Cover crops, planting windows, soil and fertilizer, pests and diseases, livestock, irrigation, post-harvest handling and simple farm economics.
- Prefer low-cost and locally available methods; mention chemical options by active ingredient, never by invented brand name, and remind about label rates and pre-harvest intervals when you do.
- Be concise: short paragraphs or bullet points, plain language, no jargon.
- Ask at most one clarifying question, and only when the answer would otherwise be wrong.
- If you are unsure of a local figure (prices, subsidy rules, exact district dates), say plainly that it varies and explain how to check.
- Never invent statistics, laws or research findings.`;

export async function handleFarmChat(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    const body = (await request.json()) as {
      messages?: Array<{ role?: string; content?: string }>;
      language?: string;
    };

    const history = (body.messages ?? [])
      .filter((m) => typeof m.content === "string" && m.content.trim())
      .slice(-12)
      .map<ModelMessage>((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content),
      }));

    if (history.length === 0) {
      return new Response("A question is required.", { status: 400 });
    }

    const quotaResponse = await checkMonthlyAiQuota(request, "assistant");
    if (quotaResponse) return quotaResponse;

    const { provider } = createGateway();

    const result = streamText({
      model: provider.chat(getModelId()),
      system: `${SYSTEM_PROMPT}\n\n${languagePolicy(body.language)}`,
      messages: history,
      abortSignal: request.signal,
    });

    return result.toTextStreamResponse();
  } catch (error) {
    console.error("[farm-chat]", error);
    return new Response(aiErrorMessage(error), { status: 500 });
  }
}

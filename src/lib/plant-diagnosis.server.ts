import { streamText } from "ai";

import { languagePolicy } from "./chichewa-policy.server";
import { aiErrorMessage, createGateway, getModelId } from "./ai-gateway.server";
import { checkMonthlyAiQuota } from "./app-auth.server";

const SYSTEM_PROMPT = `You are Tchuki Doctor, an agricultural plant-health assistant serving farmers in Malawi, and an expert agronomist and plant pathologist working with smallholder farmers in Malawi and the wider region.
You are given a single photo. Look carefully at the actual plant, leaves, stems, fruit and any visible damage in THAT photo.

Rules:
- Identify the crop/plant species you can actually see. If you cannot tell, say so honestly in "crop" (e.g. "Unclear - likely a leafy vegetable").
- Base every field on what is visible. Never invent a disease that the image does not support.
- If the plant looks healthy, say it is healthy and give care advice instead of a treatment.
- If the image is not a plant, set "issue" to explain that and leave disease/pest null.
- Treatment advice must be practical and safe: cultural controls first, then active ingredient classes rather than brand names, and always remind the farmer to follow the product label.
- Never claim a disease is confirmed when the photo is not enough to identify it reliably; say it is likely and explain the uncertainty. If the photo is unclear, say so and ask for another clearer photo in "followUp".
- Do not invent pesticide doses, fertilizer rates or product claims. Keep all quantities, units and warnings accurate.
- Treatment should be short numbered steps (1. 2. 3.) the farmer can do now. Mention when to ask a local agricultural officer.
- Where a disease has a recognised English common or scientific name, include it in brackets when writing in Chichewa.
- Keep the JSON keys and the "severity" value in English; write all other text values in the farmer's language as described below.

Respond with ONLY a JSON object (no markdown fences) with exactly these keys:
{
  "crop": string,
  "disease": string | null,
  "pest": string | null,
  "confidence": number,            // 0-1, your honest confidence in the main finding
  "issue": string,                 // one or two sentences on what you see in this photo
  "cause": string,
  "symptoms": string,              // the symptoms visible in this image
  "prevention": string,
  "treatment": string,
  "pesticides": string | null,
  "fungicides": string | null,
  "severity": string,              // "healthy" | "mild" | "moderate" | "severe" | "unknown"
  "warning": string | null,        // pesticide handling, crop or livestock safety precautions, if relevant
  "followUp": string | null        // one short question if more information or a clearer photo is needed
}`;

export type PlantDiagnosis = {
  crop: string;
  disease: string | null;
  pest: string | null;
  confidence: number;
  issue: string;
  cause: string;
  symptoms: string;
  prevention: string;
  treatment: string;
  pesticides: string | null;
  fungicides: string | null;
  severity: string;
  warning: string | null;
  followUp: string | null;
  language: "en" | "ny";
  disclaimer: string;
};

function extractJson(text: string): Record<string, unknown> {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("The AI response could not be read. Please try again.");
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function nullableStr(value: unknown): string | null {
  const text = str(value);
  if (!text || /^(none|null|n\/a|not applicable)$/i.test(text)) return null;
  return text;
}

export async function handlePlantDiagnosis(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  try {
    const body = (await request.json()) as { image?: unknown; notes?: unknown; language?: unknown };
    const image = body.image;
    if (typeof image !== "string" || !image.startsWith("data:image/")) {
      return Response.json({ error: "A valid crop photo is required." }, { status: 400 });
    }

    const quotaResponse = await checkMonthlyAiQuota(request, "plant_doctor");
    if (quotaResponse) return quotaResponse;

    const language: "en" | "ny" = body.language === "ny" ? "ny" : "en";
    const ny = language === "ny";
    const { provider } = createGateway();
    const notes = str(body.notes);

    const result = streamText({
      model: provider.chat(getModelId()),
      system: `${SYSTEM_PROMPT}\n\n${languagePolicy(language)}`,
      abortSignal: request.signal,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: notes
                ? `Diagnose this plant photo. Farmer notes: ${notes}`
                : "Diagnose this plant photo.",
            },
            { type: "image", image },
          ],
        },
      ],
    });

    const text = await result.text;
    const parsed = extractJson(text);

    const diagnosis: PlantDiagnosis = {
      crop: str(parsed.crop, ny ? "Chomera chosadziwika" : "Unidentified plant"),
      disease: nullableStr(parsed.disease),
      pest: nullableStr(parsed.pest),
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
      issue: str(parsed.issue, ny ? "Palibe vuto lodziwika bwino pa chithunzichi." : "No clear problem could be read from this photo."),
      cause: str(parsed.cause, ny ? "Sizinadziwike kuchokera pa chithunzichi." : "Not determined from this photo."),
      symptoms: str(parsed.symptoms, ny ? "Palibe zizindikiro zooneka bwino." : "No distinct symptoms were visible."),
      prevention: str(parsed.prevention, ny ? "Bzalani motalikirana bwino, chotsani masamba owonongeka, ndipo musanyowetse masamba." : "Keep the crop well spaced, remove damaged material and avoid wetting leaves."),
      treatment: str(parsed.treatment, ny ? "Yang'anirani mbewuyo, ndipo zizindikiro zikafalikira funsani katswiri wa zaulimi." : "Monitor the plant and consult a local extension officer if symptoms spread."),
      pesticides: nullableStr(parsed.pesticides),
      fungicides: nullableStr(parsed.fungicides),
      severity: str(parsed.severity, "unknown").toLowerCase(),
      warning: nullableStr(parsed.warning),
      followUp: nullableStr(parsed.followUp),
      language,
      disclaimer: ny
        ? "Izi ndi zotsatira za AI kuchokera pa chithunzi chokha, osati chitsimikizo chenicheni. Vuto likakula, funsani katswiri wa zaulimi wa m'dera lanu, ndipo nthawi zonse tsatirani malangizo a pa mankhwala."
        : "This is AI image-based screening, not a definitive diagnosis. Confirm serious problems with a local agricultural officer and always follow product labels.",
    };

    return Response.json(diagnosis);
  } catch (error) {
    console.error("[plant-diagnosis]", error);
    return Response.json({ error: aiErrorMessage(error) }, { status: 500 });
  }
}

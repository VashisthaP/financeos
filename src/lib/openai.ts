import OpenAI from "openai";
import { z } from "zod";
import { getLLMConfig, getLLMTimeoutMs } from "./llm-config";
export const recommendationSchema = z
  .object({
    recommendation: z.enum(["approve", "escalate", "reject"]),
    rationale: z.string().trim().min(1).max(1000),
    confidence: z.number().min(0).max(1),
    flags: z.array(z.string().trim().min(1).max(200)).max(20),
  })
  .strict();
export type Recommendation = z.infer<typeof recommendationSchema>;
export type LLMMetadata = {
  model: string;
  endpoint: string;
  responseModel: string;
  responseId: string;
};
export type TriageResult =
  | { ok: true; data: Recommendation; metadata: LLMMetadata }
  | { ok: false; error: "AI_UNAVAILABLE"; message: string };
export function unavailable(): TriageResult {
  return {
    ok: false,
    error: "AI_UNAVAILABLE",
    message: "AI unavailable, manual triage required.",
  };
}
export async function requestTriage(
  system: string,
  user: string,
  client?: OpenAI,
): Promise<TriageResult> {
  if (!client && !process.env.OPENAI_API_KEY) {
    console.warn("AI_UNAVAILABLE: OPENAI_API_KEY is not configured");
    return unavailable();
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = getLLMTimeoutMs();
    timer = setTimeout(() => controller.abort(), timeout);
    const { model, endpoint } = getLLMConfig();
    const api =
      client ??
      new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
        baseURL: endpoint,
        timeout,
        maxRetries: 0,
      });
    const completion = await api.chat.completions.create(
      {
        model,
        response_format: { type: "json_object" },
        temperature: 0.5,
        top_p: 1,
        max_tokens: 1024,
        stream: false,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      },
      { signal: controller.signal, timeout, maxRetries: 0 },
    );
    const choice = completion.choices[0];
    if (
      choice?.finish_reason !== "stop" ||
      !choice.message.content ||
      choice.message.refusal ||
      !completion.id ||
      !completion.model
    )
      throw new Error("Incomplete AI output");
    return {
      ok: true,
      data: recommendationSchema.parse(JSON.parse(choice.message.content)),
      metadata: {
        model,
        endpoint,
        responseModel: completion.model,
        responseId: completion.id,
      },
    };
  } catch (error) {
    console.error(
      "AI_UNAVAILABLE:",
      controller.signal.aborted
        ? "Configured inference deadline exceeded"
        : error instanceof OpenAI.APIError
          ? error.status
            ? `HTTP ${error.status}`
            : error.name
          : error instanceof Error
            ? error.name
            : "Unknown error",
    );
    return unavailable();
  } finally {
    clearTimeout(timer);
  }
}

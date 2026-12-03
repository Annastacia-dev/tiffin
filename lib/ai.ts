import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { keyFor } from "@/lib/user-keys";

/** An Anthropic client using the person's own key, or the server's. Null when there's neither. */
export async function anthropicFor(uid: string): Promise<{ client: Anthropic; own: boolean } | null> {
  const k = await keyFor(uid, "anthropic");
  return k ? { client: new Anthropic({ apiKey: k.key }), own: k.own } : null;
}

export function noAiKey() {
  return NextResponse.json({ error: "AI is off until you add your Anthropic key in Settings.", code: "no_key" }, { status: 503 });
}

/** Turns an AI failure into a reply the planner can explain. */
export function aiFailed(e: any, own: boolean) {
  const whose = own ? "Your Anthropic key" : "The app's Anthropic key";
  if (e?.status === 401 || e?.status === 403)
    return NextResponse.json({ error: `${whose} was refused.${own ? " Check it in Settings." : ""}`, code: "bad_key" }, { status: 502 });
  if (e?.status === 400 && /credit balance/i.test(String(e?.message)))
    return NextResponse.json({ error: `${whose} is out of credit.${own ? " Add some in the Anthropic Console." : ""}`, code: "no_credit" }, { status: 402 });
  if (e?.status === 429) return NextResponse.json({ error: "Too many AI requests", code: "rate_limited" }, { status: 429 });
  return NextResponse.json({ error: e?.message || "AI request failed", code: "ai_error" }, { status: 502 });
}

/**
 * Asks the AI for JSON. Low effort, because thinking hard about a recipe about
 * doubles the wait. Models from before effort existed reject the setting.
 */
export async function askJson(client: Anthropic, prompt: string, maxTokens: number): Promise<any> {
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  const effort = /claude-(3|haiku-4|sonnet-4-[05]|sonnet-4-2|opus-4-[01])/.test(model) ? {} : { output_config: { effort: "low" } };
  const msg = await client.messages.create({
    model,
    max_tokens: maxTokens,
    messages: [{ role: "user", content: prompt }],
    ...effort, // newer than this SDK version's types
  } as Anthropic.MessageCreateParamsNonStreaming);
  return parseJson(msg.content.map((c) => (c.type === "text" ? c.text : "")).join(""));
}

/** Pulls the JSON object out of a model reply, ignoring code fences or stray text around it. */
export function parseJson(text: string): any {
  const t = text.replace(/```(?:json)?/g, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("no JSON in response");
  return JSON.parse(t.slice(a, b + 1));
}

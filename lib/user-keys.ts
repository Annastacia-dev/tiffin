import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { supabase } from "@/lib/supabase";

// People can use their own Anthropic and OpenAI keys instead of the server's.
// Keys are encrypted with a key derived from NEXTAUTH_SECRET, so changing that secret
// makes saved keys unreadable, and they have to be added again.

export const PROVIDERS = ["anthropic", "openai"] as const;
export type Provider = (typeof PROVIDERS)[number];
const SERVER_KEY: Record<Provider, string> = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY" };

export type KeyStatus = Record<Provider, { own: string | null; server: boolean }>;

function secret() {
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("NEXTAUTH_SECRET must be set to save API keys");
  return Buffer.from(hkdfSync("sha256", s, "tiffin", "user api keys", 32));
}

function encrypt(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secret(), iv);
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

function decrypt(stored: string): string | null {
  try {
    const [iv, tag, data] = stored.split(".").map((p) => Buffer.from(p, "base64"));
    const d = createDecipheriv("aes-256-gcm", secret(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function isProvider(v: unknown): v is Provider {
  return (PROVIDERS as readonly string[]).includes(v as string);
}

/** The person's own key if they saved one, otherwise the server's. Null when there's neither. */
export async function keyFor(uid: string, provider: Provider): Promise<{ key: string; own: boolean } | null> {
  const { data, error } = await supabase().from("api_keys").select("secret").eq("user_id", uid).eq("provider", provider).maybeSingle();
  if (error) console.error("api key lookup", error);
  const own = data ? decrypt(data.secret) : null;
  if (own) return { key: own, own: true };
  const server = process.env[SERVER_KEY[provider]];
  return server ? { key: server, own: false } : null;
}

/** What the settings page shows: the end of the person's own key, and whether the server has one. Never the key itself. */
export async function keyStatus(uid: string): Promise<KeyStatus> {
  const { data, error } = await supabase().from("api_keys").select("provider, hint").eq("user_id", uid);
  if (error) console.error("api key status", error);
  const hints = new Map((data || []).map((r) => [r.provider, r.hint]));
  return Object.fromEntries(PROVIDERS.map((p) => [p, { own: hints.get(p) ?? null, server: !!process.env[SERVER_KEY[p]] }])) as KeyStatus;
}

/** Asks the provider whether it accepts the key. Listing models is free on both. */
export async function checkKey(provider: Provider, key: string): Promise<"ok" | "refused" | "unreachable"> {
  try {
    const res = await fetch(provider === "anthropic" ? "https://api.anthropic.com/v1/models?limit=1" : "https://api.openai.com/v1/models", {
      headers: provider === "anthropic" ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return "ok";
    return res.status === 401 || res.status === 403 ? "refused" : "unreachable";
  } catch {
    return "unreachable";
  }
}

export async function saveKey(uid: string, provider: Provider, key: string) {
  const { error } = await supabase()
    .from("api_keys")
    .upsert({ user_id: uid, provider, secret: encrypt(key), hint: key.slice(-4), created_at: new Date().toISOString() }, { onConflict: "user_id,provider" });
  if (error) throw error;
}

export async function removeKey(uid: string, provider: Provider) {
  const { error } = await supabase().from("api_keys").delete().eq("user_id", uid).eq("provider", provider);
  if (error) throw error;
}

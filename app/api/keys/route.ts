import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { checkKey, isProvider, keyStatus, removeKey, saveKey } from "@/lib/user-keys";

const NAMES = { anthropic: "Anthropic", openai: "OpenAI" };

/** Body: { provider, key } saves the person's own key once the provider accepts it. -> { keys: KeyStatus } */
export async function PUT(req: Request) {
  const uid = await requireUser();
  if (uid instanceof NextResponse) return uid;
  const b = await req.json().catch(() => ({}));
  const key = String(b.key || "").trim();
  if (!isProvider(b.provider)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const name = NAMES[b.provider as keyof typeof NAMES];
  if (!/^\S{20,300}$/.test(key)) return NextResponse.json({ error: `That doesn't look like an ${name} key. Paste the whole key.` }, { status: 400 });

  const check = await checkKey(b.provider, key);
  if (check === "refused") return NextResponse.json({ error: `${name} didn't accept that key. Check you copied all of it.` }, { status: 400 });
  if (check === "unreachable") return NextResponse.json({ error: `Couldn't check the key with ${name}. Try again.` }, { status: 502 });
  try {
    await saveKey(uid, b.provider, key);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Couldn't save the key. Try again." }, { status: 500 });
  }
  return NextResponse.json({ keys: await keyStatus(uid) });
}

/** Body: { provider } removes the person's own key, so the server's is used again if there is one. */
export async function DELETE(req: Request) {
  const uid = await requireUser();
  if (uid instanceof NextResponse) return uid;
  const b = await req.json().catch(() => ({}));
  if (!isProvider(b.provider)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  try {
    await removeKey(uid, b.provider);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Couldn't remove the key. Try again." }, { status: 500 });
  }
  return NextResponse.json({ keys: await keyStatus(uid) });
}

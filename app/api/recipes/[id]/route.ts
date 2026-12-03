import { after, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { clearAiPhotos } from "@/lib/photo-store";
import { supabase } from "@/lib/supabase";

/** Deletes a recipe; plan slots using it are removed by the foreign key cascade. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await requireUser();
  if (uid instanceof NextResponse) return uid;
  const { id } = await params;
  const { data, error } = await supabase().from("recipes").delete().eq("user_id", uid).eq("id", id).select("photo");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (data.some((r) => r.photo?.ai)) after(() => clearAiPhotos(uid, id));
  return NextResponse.json({ ok: true });
}

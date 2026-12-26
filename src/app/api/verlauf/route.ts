import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

// Liefert Presses + Entwarnungen der letzten Tage für den Verlauf-Tab.
// Läuft über supabaseAdmin (statt direktem Client-Read wie zuvor), weil wir
// hier zusätzlich den Namen der entwarnenden Person brauchen - und
// contacts.name ist per RLS nicht öffentlich lesbar.
// (Die früheren "Opa erinnern"-Einträge aus buzzer_triggers werden seit
// v2.5.0 nicht mehr geladen - es gibt kein Erinnerungs-Piepen mehr.)
// force-dynamic: ohne Cookies/Header/URL-Parameter würde Next.js dieses GET
// sonst statisch cachen - ein neuer Druck würde dann weder im Verlauf-Tab
// noch in der 7-Tage-Übersicht auf "Heute" auftauchen.
export const dynamic = "force-dynamic";

export async function GET() {
  const { data: presses, error: pressesError } = await supabaseAdmin
    .from("presses")
    .select("type, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (pressesError) {
    return NextResponse.json({ error: pressesError.message }, { status: 500 });
  }

  const { data: standDowns, error: standDownsError } = await supabaseAdmin
    .from("evening_stand_downs")
    .select("created_at, contacts(name)")
    .order("created_at", { ascending: false })
    .limit(100);

  if (standDownsError) {
    return NextResponse.json({ error: standDownsError.message }, { status: 500 });
  }

  // Pro Tag: wurde abends echt gedrückt oder nur entwarnt? (für "Entwarnt"
  // in der Gute-Nacht-Spalte des Verlaufs)
  const { data: dailyStatuses, error: dailyStatusError } = await supabaseAdmin
    .from("daily_status")
    .select("date_key, evening_press_time, evening_stood_down_at")
    .order("date_key", { ascending: false })
    .limit(14);

  if (dailyStatusError) {
    return NextResponse.json({ error: dailyStatusError.message }, { status: 500 });
  }

  return NextResponse.json({
    presses,
    standDowns: (standDowns ?? []).map((row) => ({
      created_at: row.created_at,
      contact_name: (row.contacts as unknown as { name: string } | null)?.name ?? "Unbekannt",
    })),
    dailyStatuses: dailyStatuses ?? [],
  });
}

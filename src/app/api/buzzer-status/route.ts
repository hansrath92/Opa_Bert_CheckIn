import { NextRequest, NextResponse } from "next/server";

// Seit v2.5.0 gibt es kein Erinnerungs-Piepen mehr (Opa hört es nicht).
// Das Ding-Dong beim Knopfdruck spielt der Pi selbst ab, ohne diese Route.
// Diese Route bleibt trotzdem bestehen und antwortet IMMER mit "nicht piepen":
// Solange auf dem Pi noch das alte Skript läuft, fragt es hier weiter alle
// 30 Sekunden nach - so bleibt der Summer schon ab dem Deploy still, auch
// bevor der Pi aktualisiert ist. Nach dem Pi-Update fragt niemand mehr nach,
// dann kann die Route irgendwann gelöscht werden (siehe Backlog).
export async function GET(request: NextRequest) {
  const apiKey = request.headers.get("x-api-key");
  if (!apiKey || apiKey !== process.env.PI_API_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ shouldBuzz: false });
}

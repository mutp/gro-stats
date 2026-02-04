import { prisma } from "@/server/db";
import { refreshAndCompute } from "@/server/metrics/refresh";

export const dynamic = "force-dynamic";

// Simple debounce so the button can't hammer the backend.
const MIN_SECONDS_BETWEEN_REFRESH = 60;

export async function POST() {
  const state = await prisma.appState.findUnique({ where: { id: "main" } });
  const last = state?.lastUpdatedAt?.getTime();
  if (last && Date.now() - last < MIN_SECONDS_BETWEEN_REFRESH * 1000) {
    return Response.json(
      {
        ok: true,
        skipped: true,
        reason: `Refreshed recently (within ${MIN_SECONDS_BETWEEN_REFRESH}s).`
      },
      { status: 200 }
    );
  }

  try {
    const result = await refreshAndCompute();
    return Response.json({ ok: true, skipped: false, result });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // Return 200 with ok=false so PowerShell and the UI both show the error body cleanly.
    return Response.json({ ok: false, skipped: false, error: message }, { status: 200 });
  }
}


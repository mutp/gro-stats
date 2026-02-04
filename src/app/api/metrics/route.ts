import { getMetricsBoard } from "@/server/metrics/query";

export const dynamic = "force-dynamic";

export async function GET() {
  const payload = await getMetricsBoard();
  return Response.json(payload);
}


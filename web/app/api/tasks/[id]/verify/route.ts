import { verifyTask } from "@/lib/server/verify-task";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return verifyTask(id);
}

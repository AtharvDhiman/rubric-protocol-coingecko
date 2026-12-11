import { NextResponse } from "next/server";
import { checkTaskRequestBudget } from "@/lib/server/task-request-budget";
import { verifyTask } from "@/lib/server/verify-task";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }
  const limited = await checkTaskRequestBudget(request, "verify");
  return limited ?? verifyTask(id);
}

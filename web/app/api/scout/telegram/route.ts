import { NextResponse } from "next/server";
import { receiveTelegramStart, validTelegramWebhook } from "@/lib/server/scout-telegram";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!validTelegramWebhook(request.headers.get("x-telegram-bot-api-secret-token"))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const reader = request.body?.getReader();
  if (!reader) return NextResponse.json({ ok: false }, { status: 400 });
  const decoder = new TextDecoder();
  let bytes = 0, body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 12_000) {
        await reader.cancel();
        return NextResponse.json({ ok: false }, { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    const json: unknown = JSON.parse(body + decoder.decode());
    await receiveTelegramStart(json);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}

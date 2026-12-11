export async function readBoundedJson(request: Request, maxBytes: number) {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > maxBytes) return { ok: false, status: 413 } as const;
  const reader = request.body?.getReader();
  if (!reader) return { ok: false, status: 400 } as const;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, status: 413 } as const;
      }
      body += decoder.decode(value, { stream: true });
    }
    return { ok: true, value: JSON.parse(body + decoder.decode()) as unknown } as const;
  } catch {
    return { ok: false, status: 400 } as const;
  } finally {
    reader.releaseLock();
  }
}

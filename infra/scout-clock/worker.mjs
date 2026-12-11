const app = "https://rubric-protocol-coingecko.vercel.app/api/cron/scout";

export async function dispatchScout(controller, env, fetchRequest = fetch) {
  if (!env.SCOUT_WORKER_SECRET || env.SCOUT_WORKER_SECRET.length < 32) {
    throw new Error("The Scout scheduler secret is missing.");
  }
  const bytes = new TextEncoder();
  const time = controller.scheduledTime;
  const key = await crypto.subtle.importKey("raw", bytes.encode(env.SCOUT_WORKER_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, bytes.encode("rubric:scout:clock:v1:" + time));
  const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
  const options = { method: "POST", headers: { Authorization: "Rubric-Scout " + time + "." + hex } };
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetchRequest(app, { ...options, signal: AbortSignal.timeout(115_000) }).catch(() => null);
    if (response?.ok) return;
    await response?.body?.cancel();
    if (response && response.status < 500 && response.status !== 429) {
      throw new Error("Scout rejected this authenticated dispatch with HTTP " + response.status);
    }
    if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 15_000));
  }
  throw new Error("Scout dispatch did not complete after retry.");
}

export default {
  scheduled(controller, env, ctx) {
    ctx.waitUntil(dispatchScout(controller, env));
  },
};

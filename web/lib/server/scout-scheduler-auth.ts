import "server-only";

import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type JWTPayload } from "jose";

const issuer = "https://token.actions.githubusercontent.com";
const audience = "https://rubric-protocol-coingecko.vercel.app/api/cron/scout";
const workflow = "AtharvDhiman/rubric-protocol-coingecko/.github/workflows/market-scout.yml@refs/heads/main";
const githubKeys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks`), { timeoutDuration: 5_000 });

function workflowRun(claims: JWTPayload) {
  const { run_id, run_attempt } = claims;
  if (claims.repository_id !== "1489725906" || claims.repository_owner_id !== "181313419" ||
      claims.workflow_ref !== workflow || claims.ref !== "refs/heads/main" ||
      claims.runner_environment !== "github-hosted" || claims.event_name !== "schedule" ||
      typeof claims.iat !== "number" || typeof run_id !== "string" || !/^\d{1,20}$/.test(run_id) ||
      typeof run_attempt !== "string" || !/^[1-9]\d{0,3}$/.test(run_attempt)) return null;
  return {
    id: run_attempt === "1" ? run_id : "github:" + run_id + ":" + run_attempt,
    source: run_attempt === "1" ? "github-schedule" : "github-rerun",
    workflowRunId: run_id,
    workflowAttempt: Number(run_attempt),
    issuedAt: claims.iat,
  } as const;
}

export async function authenticateScoutScheduler(header: string | null, keys: JWTVerifyGetKey = githubKeys) {
  if (!header || header.length > 8_000 || !header.startsWith("Bearer ")) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), keys, {
      issuer,
      audience,
      algorithms: ["RS256"],
      maxTokenAge: "5m",
      requiredClaims: ["iat", "nbf", "exp"],
    });
    return workflowRun(payload);
  } catch {
    return null;
  }
}

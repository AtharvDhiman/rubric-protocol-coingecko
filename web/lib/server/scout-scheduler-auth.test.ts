import { expect, it } from "vitest";
import { generateKeyPair, SignJWT } from "jose";
import { authenticateScoutScheduler } from "./scout-scheduler-auth";

const keys = await generateKeyPair("RS256");
const claims = {
  repository_id: "1489725906",
  repository_owner_id: "181313419",
  workflow_ref: "AtharvDhiman/rubric-protocol-coingecko/.github/workflows/market-scout.yml@refs/heads/main",
  ref: "refs/heads/main",
  runner_environment: "github-hosted",
  event_name: "schedule",
  run_id: "1234",
  run_attempt: "1",
};

function token(changes: Partial<typeof claims> = {}, audience = "https://rubric-protocol-coingecko.vercel.app/api/cron/scout") {
  return new SignJWT({ ...claims, ...changes }).setProtectedHeader({ alg: "RS256" })
    .setIssuer("https://token.actions.githubusercontent.com").setAudience(audience)
    .setIssuedAt().setNotBefore("0s").setExpirationTime("4m").sign(keys.privateKey);
}

it("authenticates only the scheduled workflow and separates reruns from clock events", async () => {
  for (const [attempt, source] of [["1", "github-schedule"], ["2", "github-rerun"]]) {
    await expect(authenticateScoutScheduler(`Bearer ${await token({ run_attempt: attempt })}`, async () => keys.publicKey))
      .resolves.toEqual({ id: attempt === "1" ? "1234" : "github:1234:2", source,
        workflowRunId: "1234", workflowAttempt: Number(attempt), issuedAt: expect.any(Number) });
  }
});

it.each([{ event_name: "workflow_dispatch" }, { repository_id: "0" }, { workflow_ref: "other" }, { ref: "refs/heads/preview" }])(
  "rejects an authentic token with unrelated claims %j",
  async changes => {
    await expect(authenticateScoutScheduler(`Bearer ${await token(changes)}`, async () => keys.publicKey)).resolves.toBeNull();
  },
);

it("rejects another audience or signer", async () => {
  const wrongKeys = await generateKeyPair("RS256");
  await expect(authenticateScoutScheduler(`Bearer ${await token({}, "other")}`, async () => keys.publicKey)).resolves.toBeNull();
  await expect(authenticateScoutScheduler(`Bearer ${await token()}`, async () => wrongKeys.publicKey)).resolves.toBeNull();
});

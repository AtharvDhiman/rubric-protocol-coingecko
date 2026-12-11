import { expect, it } from "vitest";
import { MONITORING_FOCUSES, scoutConfigSchema } from "./market-scout";
import { monitoringSettings, scoutTemplates } from "./scout-templates";

const mint = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";

it.each(MONITORING_FOCUSES)("produces signable bounded settings for the %s template", focus => {
  const config = { watchlist: [mint], intervalDays: 1, intervalMinutes: scoutTemplates[focus].intervalMinutes,
    paused: false, notificationsEnabled: true, settings: monitoringSettings(focus) };
  expect(scoutConfigSchema.safeParse(config).success).toBe(true);
  expect(scoutConfigSchema.safeParse({ ...config, intervalMinutes: 14 }).success).toBe(false);
  expect(scoutConfigSchema.safeParse({ ...config, watchlist: [] }).success).toBe(focus === "emerging");
});

it("preserves the validated discovery floor from the assistant", () => {
  expect(monitoringSettings("emerging", 72_500)).toMatchObject({ minLiquidity: 72_500, maxPoolAgeDays: 7 });
});

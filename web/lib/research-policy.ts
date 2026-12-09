type PolicyState = "meets policy" | "outside policy" | "unverified" | "off";
export type PolicyCheck = { rule: string; value: string; state: PolicyState; sourceUrl: string };
export type ResearchPolicy = {
  minimumReserve: number | null;
  minimumVolume: number | null;
  requireRevokedAuthorities: boolean;
};

export function reviewPolicy(
  policy: ResearchPolicy,
  evidence: {
    reserve: number | null;
    volume: number | null;
    marketUrl: string;
    chainUrl: string;
    authorities: { mintAuthority: string | null; freezeAuthority: string | null } | null;
  },
): PolicyCheck[] {
  function minimum(rule: string, threshold: number | null, value: number | null): PolicyCheck {
    return {
      rule: threshold === null ? rule : `${rule} ≥ ${threshold} USD`,
      value: value === null ? "Unavailable" : `${value} USD`,
      state: threshold === null ? "off" : value === null ? "unverified" : value >= threshold ? "meets policy" : "outside policy",
      sourceUrl: evidence.marketUrl,
    };
  }

  function authority(rule: string, value: string | null | undefined): PolicyCheck {
    return {
      rule,
      value: value === undefined ? "Unavailable" : value === null ? "Revoked" : value,
      state: !policy.requireRevokedAuthorities ? "off" : value === undefined ? "unverified" : value === null ? "meets policy" : "outside policy",
      sourceUrl: evidence.chainUrl,
    };
  }

  return [
    minimum("Reported reserve", policy.minimumReserve, evidence.reserve),
    minimum("24h volume", policy.minimumVolume, evidence.volume),
    authority("Mint authority revoked", evidence.authorities?.mintAuthority),
    authority("Freeze authority revoked", evidence.authorities?.freezeAuthority),
  ];
}

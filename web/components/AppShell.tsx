"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { RubricMark } from "./RubricMark";
import { ConnectWallet } from "./ConnectWallet";
import { MainnetBanner } from "./MainnetBanner";

const NAV = [
  { href: "/docket", label: "Docket" },
  { href: "/research", label: "Token research" },
  { href: "/agents", label: "Market Scout" },
  { href: "/demo", label: "Demo" },
  { href: "/create", label: "Create" },
  { href: "/my-work", label: "My work" },
  { href: "/stats", label: "Stats" },
];

export function AppHeader() {
  const pathname = usePathname();

  return (
    <header className="app-topbar">
      <div className="app-navbar app-container">
        <Link href="/" className="app-brand"><RubricMark /> Rubric</Link>
        <nav className="app-navigation" aria-label="App navigation">
          {NAV.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <ConnectWallet />
      </div>
    </header>
  );
}

export function AppShell({
  children,
  demoMode = false,
}: {
  children: React.ReactNode;
  demoMode?: boolean;
}) {
  return (
    <div className="rubric-app">
      <AppHeader />
      <MainnetBanner />
      {demoMode && (
        <div className="app-demo-note" role="status">
          <strong>Sample records.</strong> No database is attached and these tasks have no escrow.
        </div>
      )}
      <main className="app-container app-workspace">{children}</main>
    </div>
  );
}

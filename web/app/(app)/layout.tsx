import { WalletProvider } from "@/components/WalletProvider";
import { AppShell } from "@/components/AppShell";
import { DEMO_MODE } from "@/lib/demo";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WalletProvider>
      <AppShell demoMode={DEMO_MODE}>{children}</AppShell>
    </WalletProvider>
  );
}

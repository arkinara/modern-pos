import { AuthGate } from '@/components/auth-gate';
import { BackOfficeShell } from '@/components/back-office-shell';
import { ActiveOutletProvider } from '@/lib/active-outlet';

export default function BackOfficeLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <AuthGate>
      <ActiveOutletProvider>
        <BackOfficeShell>{children}</BackOfficeShell>
      </ActiveOutletProvider>
    </AuthGate>
  );
}

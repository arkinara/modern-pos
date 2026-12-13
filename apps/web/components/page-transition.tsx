'use client';

import { usePathname } from 'next/navigation';

export function PageTransition({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="pos-animate-enter">
      {children}
    </div>
  );
}

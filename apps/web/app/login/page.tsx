import Image from 'next/image';
import type { Metadata } from 'next';
import { SignInForm } from '@/components/sign-in-form';
import { ThemeToggle } from '@/components/theme-toggle';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at top, color-mix(in srgb, var(--pos-tone) 8%, transparent), transparent 56%)',
        }}
      />
      <div className="absolute right-4 top-4 sm:right-8 sm:top-6">
        <ThemeToggle />
      </div>
      <div className="pos-animate-enter relative w-full max-w-[26rem]">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-5 flex items-center gap-3.5 text-left">
            <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-1 shadow-[var(--pos-shadow-sm)] ring-1 ring-border">
              <Image
                src="/mingpos-logo.png"
                alt="MingPOS logo"
                width={56}
                height={56}
                className="size-full rounded-full object-contain"
                priority
              />
            </div>
            <div>
              <span className="block text-base font-bold tracking-[-0.02em] text-text">
                MingPOS
              </span>
              <span className="block text-xs font-medium text-muted">Back office</span>
            </div>
          </div>
          <h1 className="text-3xl font-semibold tracking-[-0.025em] text-text">Sign in</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Access the owner back office for your outlet.
          </p>
        </div>
        <SignInForm />
      </div>
    </main>
  );
}

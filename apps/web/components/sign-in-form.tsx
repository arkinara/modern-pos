'use client';

import { ApiError } from '@modern-pos/api-client';
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/lib/auth';

export function SignInForm() {
  const { status, signIn, user } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (status === 'authenticated') {
      router.replace(user?.role === 'OWNER' ? '/home' : '/menu');
    }
  }, [router, status, user?.role]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setPending(true);

    try {
      // The authenticated-status effect above routes owners to Home, others to Menu.
      await signIn(email.trim(), password);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setError('Email or password is incorrect.');
      } else if (caught instanceof ApiError && caught.status === 429) {
        setError('Too many sign-in attempts. Wait a few minutes and try again.');
      } else {
        setError('Unable to sign in. Check the API connection and try again.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="shadow-[var(--pos-shadow-md)]">
      <CardContent className="p-7">
        <form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text" htmlFor="email">
              Email
            </label>
            <div className="relative">
              <Mail
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                strokeWidth={1.75}
              />
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-12 w-full rounded-control border border-control/75 bg-surface pl-10 pr-3.5 text-sm text-text placeholder:text-muted"
                placeholder="owner@example.test"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text" htmlFor="password">
              Password
            </label>
            <div className="relative">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                strokeWidth={1.75}
              />
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-12 w-full rounded-control border border-control/75 bg-surface pl-10 pr-11 text-sm text-text placeholder:text-muted"
                placeholder="Enter your password"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-text"
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" className="size-4" strokeWidth={1.75} />
                ) : (
                  <Eye aria-hidden="true" className="size-4" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </div>

          {error ? (
            <p
              role="alert"
              className="pos-animate-enter rounded-control bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger ring-1 ring-inset ring-danger/15"
            >
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            className="mt-1 h-12 w-full text-sm font-semibold"
            disabled={pending || email.trim() === '' || password === ''}
          >
            {pending ? (
              <>
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                Signing in
              </>
            ) : (
              'Sign in'
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

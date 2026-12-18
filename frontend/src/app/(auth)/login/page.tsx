'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { Loader2, Mail, Lock, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { authApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { markBrowserSession } from '@/lib/browser-session';

export default function LoginPage() {
  const t = useTranslations('auth');
  const router = useRouter();
  const { setTokens, setUser } = useAuthStore();
  const [error, setError] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  // Sent back here because the session ended (api.ts): the screen says so, instead of looking like a fresh start.
  const [expired, setExpired] = useState(false);
  useEffect(() => { setExpired(new URLSearchParams(window.location.search).get('reason') === 'expired'); }, []);
  // Accounts with 2FA: the server asks for the code once the password is right.
  const [mfaRequired, setMfaRequired] = useState(false);
  // Without the phone: one of the recovery codes takes the place of the code of the app.
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);

  const schema = z.object({
    email: z.string().email(t('invalidEmail') as string),
    password: z.string().min(8, t('minPassword') as string),
    totpCode: z.string().optional(),
  });
  type FormData = z.infer<typeof schema>;

  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    setError('');
    try {
      const code = data.totpCode?.replace(/\s/g, '');
      const res = await authApi.login(data.email, data.password, code, rememberMe);
      if (res.data.mfaRequired) {
        setMfaRequired(true);
        return;
      }
      const { accessToken, refreshToken, user } = res.data;
      // Pass rememberMe flag so auth-store knows whether to enforce TTL
      setTokens(accessToken, refreshToken, rememberMe);
      setUser(user);
      markBrowserSession();
      const redirect = sessionStorage.getItem('redirectAfterLogin') || '/dashboard';
      sessionStorage.removeItem('redirectAfterLogin');
      router.push(redirect);
    } catch (err: any) {
      setError(err.response?.data?.message || t('invalidCredentials'));
    }
  };

  return (
    <>
      <h1 className="text-2xl font-bold text-gray-900 mb-1">{t('welcomeBack')}</h1>
      <p className="text-gray-500 text-sm mb-6">{t('loginSubtitle')}</p>

      {expired && !error && (
        <div role="status" data-access="expired" className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm">
          {t('sessionExpired')}
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('email')}</label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              {...register('email')}
              type="email"
              autoComplete="email"
              placeholder={t('emailPlaceholder')}
              className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary outline-none text-sm"
            />
          </div>
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div>
          <div className="flex justify-between items-center mb-1">
            <label className="block text-sm font-medium text-gray-700">{t('password')}</label>
            <Link href="/forgot-password" className="text-xs text-primary hover:underline">
              {t('forgotPassword')}
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              {...register('password')}
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary outline-none text-sm"
            />
          </div>
          {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
        </div>

        {mfaRequired && (
          <div>
            <label htmlFor="totpCode" className="block text-sm font-medium text-gray-700 mb-1">
              {useRecoveryCode ? t('recoveryCodeLabel') : t('totpLabel')}
            </label>
            <div className="relative">
              <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                {...register('totpCode')}
                id="totpCode"
                type="text"
                inputMode={useRecoveryCode ? 'text' : 'numeric'}
                autoComplete={useRecoveryCode ? 'off' : 'one-time-code'}
                placeholder={useRecoveryCode ? 'XXXXX-XXXXX' : undefined}
                maxLength={useRecoveryCode ? 20 : 8}
                autoFocus
                className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary outline-none text-sm tracking-widest"
              />
            </div>
            <p className="mt-1 text-xs text-gray-500">{useRecoveryCode ? t('recoveryCodeHint') : t('totpHint')}</p>
            <button
              type="button"
              onClick={() => { setUseRecoveryCode((v) => !v); setValue('totpCode', ''); setError(''); }}
              className="mt-2 text-xs text-primary hover:underline"
            >
              {useRecoveryCode ? t('useAuthenticatorCode') : t('useRecoveryCode')}
            </button>
          </div>
        )}

        {/* ── Remember Me ─────────────────────────────────────── */}
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary accent-primary"
          />
          <span className="text-sm text-gray-600">{t('rememberMe')}</span>
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-primary text-white py-2.5 rounded-lg font-medium hover:bg-primary/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {isSubmitting ? t('signingIn') : t('signIn')}
        </button>
      </form>
    </>
  );
}

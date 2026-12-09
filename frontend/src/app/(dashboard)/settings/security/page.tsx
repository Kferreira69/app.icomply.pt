'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { authApi } from '@/lib/api';
import {
  Shield, Smartphone, CheckCircle, AlertCircle, Loader2,
  Eye, EyeOff, Key, Lock, ShieldCheck, ShieldOff, Copy,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export default function SecurityPage() {
  const t = useTranslations('security');
  const qc = useQueryClient();

  const [showPassword, setShowPassword]   = useState(false);
  const [twoFAStep, setTwoFAStep]         = useState<'idle' | 'setup' | 'verify' | 'disable' | 'codes'>('idle');
  const [qrCodeUrl, setQrCodeUrl]         = useState<string | null>(null);
  const [otpSecret, setOtpSecret]         = useState<string | null>(null);
  const [totpToken, setTotpToken]         = useState('');
  const [secretCopied, setSecretCopied]   = useState(false);
  const [twoFAMsg, setTwoFAMsg]           = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [msg, setMsg]                     = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  // Shown once: the server keeps only their hashes.
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [codesCopied, setCodesCopied]     = useState(false);

  const { register, handleSubmit, reset, watch } = useForm<{
    currentPassword: string; newPassword: string; confirmPassword: string;
  }>();

  const { data: status2FA, isLoading: statusLoading } = useQuery({
    queryKey: ['2fa-status'],
    queryFn: () => authApi.get2FAStatus().then(r => r.data),
  });
  const is2FAEnabled = status2FA?.enabled ?? false;
  const codesLeft: number = status2FA?.recoveryCodesLeft ?? 0;
  /** The message of the server (already in the chosen language), or the one of this screen. */
  const reason = (error: any, fallback: string) => {
    const message = error?.response?.data?.message;
    return typeof message === 'string' ? message : fallback;
  };

  const changePwMutation = useMutation({
    mutationFn: ({ currentPassword, newPassword }: any) =>
      authApi.changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setMsg({ type: 'success', text: t('changeSuccess') });
      reset();
      setTimeout(() => setMsg(null), 4000);
    },
    onError: (e: any) => setMsg({ type: 'error', text: reason(e, t('changeError')) }),
  });

  const setup2FAMutation = useMutation({
    mutationFn: () => authApi.setup2FA().then(r => r.data),
    onSuccess: (data: any) => { setQrCodeUrl(data.qrCodeUrl); setOtpSecret(data.secret); setTwoFAStep('setup'); },
  });

  // The server says why a code was refused (wrong, already used, too many tries), in the chosen language.
  const showCodeError = (err: any) => {
    const known = [400, 401, 429].includes(err?.response?.status);
    setTwoFAMsg({ type: 'error', text: known ? reason(err, t('invalidCode')) : t('invalidCode') });
  };

  const verify2FAMutation = useMutation({
    mutationFn: (token: string) => authApi.verify2FA(token),
    onSuccess: (res: any) => {
      setTwoFAStep('idle'); setTwoFAMsg({ type: 'success', text: t('enabledMessage') });
      setRecoveryCodes(res.data?.recoveryCodes ?? null);
      setQrCodeUrl(null); setOtpSecret(null);
      qc.invalidateQueries({ queryKey: ['2fa-status'] }); setTotpToken('');
      setTimeout(() => setTwoFAMsg(null), 4000);
    },
    onError: showCodeError,
  });

  const newCodesMutation = useMutation({
    mutationFn: (token: string) => authApi.regenerateRecoveryCodes(token),
    onSuccess: (res: any) => {
      setTwoFAStep('idle'); setTwoFAMsg(null); setTotpToken('');
      setRecoveryCodes(res.data.recoveryCodes);
      qc.invalidateQueries({ queryKey: ['2fa-status'] });
    },
    onError: showCodeError,
  });

  const disable2FAMutation = useMutation({
    mutationFn: (token: string) => authApi.disable2FA(token),
    onSuccess: () => {
      setTwoFAStep('idle'); setTwoFAMsg({ type: 'success', text: t('disabledMessage') });
      setRecoveryCodes(null);
      qc.invalidateQueries({ queryKey: ['2fa-status'] }); setTotpToken('');
      setTimeout(() => setTwoFAMsg(null), 4000);
    },
    onError: showCodeError,
  });

  const onSubmitPassword = handleSubmit((data) => {
    if (data.newPassword !== data.confirmPassword) return;
    changePwMutation.mutate(data);
  });

  const copyCodes = () => {
    if (recoveryCodes) { navigator.clipboard.writeText(recoveryCodes.join('\n')); setCodesCopied(true); setTimeout(() => setCodesCopied(false), 2000); }
  };

  const copySecret = () => {
    if (otpSecret) { navigator.clipboard.writeText(otpSecret); setSecretCopied(true); setTimeout(() => setSecretCopied(false), 2000); }
  };

  return (
    <div className="max-w-xl space-y-6">

      {/* ── Password ─────────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
            <Key className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">{t('title')}</h2>
            <p className="text-xs text-gray-500">{t('subtitle')}</p>
          </div>
        </div>

        <form onSubmit={onSubmitPassword} className="space-y-4">
          {[
            { label: t('currentPassword'), name: 'currentPassword', ph: '••••••••' },
            { label: t('newPassword'),     name: 'newPassword',     ph: t('minLength') },
            { label: t('confirmPassword'), name: 'confirmPassword', ph: '••••••••' },
          ].map(({ label, name, ph }) => (
            <div key={name}>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">{label}</label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} placeholder={ph}
                  {...register(name as any, { required: true, minLength: name !== 'currentPassword' ? 8 : 1 })}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm pr-10 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" />
                {name === 'newPassword' && (
                  <button type="button" onClick={() => setShowPassword(p => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </div>
          ))}

          {watch('newPassword') !== watch('confirmPassword') && watch('confirmPassword') && (
            <p className="text-xs text-red-500">{t('passwordMismatch')}</p>
          )}

          {msg && (
            <div className={cn('flex items-center gap-2 text-sm p-3 rounded-lg',
              msg.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700')}>
              {msg.type === 'success' ? <CheckCircle className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
              {msg.text}
            </div>
          )}

          <p className="text-xs text-gray-500">{t('otherSessionsEnd')}</p>

          <button type="submit" disabled={changePwMutation.isPending}
            className="w-full flex items-center justify-center gap-2 bg-primary text-white py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors">
            {changePwMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            {t('changePasswordBtn')}
          </button>
        </form>
      </div>

      {/* ── 2FA / TOTP ───────────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center', is2FAEnabled ? 'bg-green-50' : 'bg-gray-50')}>
            {is2FAEnabled ? <ShieldCheck className="w-5 h-5 text-green-600" /> : <Shield className="w-5 h-5 text-gray-400" />}
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">{t('twoFATitle')}</h2>
            <p className="text-xs text-gray-500">{t('twoFASubtitle')}</p>
          </div>
          <div className="ml-auto">
            {statusLoading ? <Loader2 className="w-4 h-4 animate-spin text-gray-400" /> : (
              <span className={cn('text-xs px-2.5 py-1 rounded-full font-medium',
                is2FAEnabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500')}>
                {is2FAEnabled ? t('badgeActive') : t('badgeInactive')}
              </span>
            )}
          </div>
        </div>

        {twoFAMsg && (
          <div className={cn('flex items-center gap-2 text-sm p-3 rounded-lg mb-4',
            twoFAMsg.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700')}>
            {twoFAMsg.type === 'success' ? <CheckCircle className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
            {twoFAMsg.text}
          </div>
        )}

        {recoveryCodes && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold text-amber-900">{t('recoveryTitle')}</p>
              <p className="text-xs text-amber-800 mt-1">{t('recoveryOnce')}</p>
            </div>
            <ul className="grid grid-cols-2 gap-2">
              {recoveryCodes.map((code) => (
                <li key={code} className="bg-white border border-amber-100 rounded px-2 py-1.5 text-center font-mono text-sm text-gray-800">{code}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copyCodes}
                className="flex items-center gap-2 text-sm border border-amber-300 bg-white text-amber-900 px-3 py-2 rounded-lg hover:bg-amber-100">
                {codesCopied ? <CheckCircle className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                {t('recoveryCopy')}
              </button>
              <button type="button" onClick={() => setRecoveryCodes(null)}
                className="text-sm bg-primary text-white px-3 py-2 rounded-lg hover:bg-primary/90">
                {t('recoveryKept')}
              </button>
            </div>
          </div>
        )}

        {/* Idle + not enabled */}
        {twoFAStep === 'idle' && !is2FAEnabled && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              {t('intro')}
            </p>
            <div className="flex gap-2 text-xs text-gray-500 bg-blue-50 rounded-lg p-3">
              <Smartphone className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
              <span>{t('compatible')}</span>
            </div>
            <button onClick={() => setup2FAMutation.mutate()} disabled={setup2FAMutation.isPending}
              className="flex items-center gap-2 bg-primary text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors">
              {setup2FAMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
              {t('enableButton')}
            </button>
          </div>
        )}

        {/* Setup: show QR code */}
        {twoFAStep === 'setup' && qrCodeUrl && (
          <div className="space-y-5">
            <p className="text-sm font-medium text-gray-700">{t('scanStep')}</p>
            <div className="flex justify-center">
              <img src={qrCodeUrl} alt={t('qrAlt')} className="w-48 h-48 rounded-xl border border-gray-200 p-2 bg-white" />
            </div>
            {otpSecret && (
              <div>
                <p className="text-xs font-medium text-gray-500 mb-2">{t('manualCode')}</p>
                <div className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2 border border-gray-200">
                  <code className="text-xs font-mono text-gray-700 tracking-wider flex-1 break-all">{otpSecret}</code>
                  <button onClick={copySecret} title={t('copySecret')} aria-label={t('copySecret')} className="text-gray-400 hover:text-primary flex-shrink-0">
                    {secretCopied ? <CheckCircle className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
            <p className="text-sm font-medium text-gray-700">{t('codeStep')}</p>
            <input type="text" inputMode="numeric" maxLength={6} value={totpToken}
              onChange={e => setTotpToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className="w-full border border-gray-200 rounded-lg px-4 py-3 text-center text-2xl font-mono tracking-[0.5em] focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" />
            <div className="flex gap-2">
              <button onClick={() => { setTwoFAStep('idle'); setQrCodeUrl(null); setOtpSecret(null); setTotpToken(''); }}
                className="flex-1 py-2.5 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">
                {t('cancel')}
              </button>
              <button onClick={() => verify2FAMutation.mutate(totpToken)}
                disabled={totpToken.length !== 6 || verify2FAMutation.isPending}
                className="flex-1 flex items-center justify-center gap-2 bg-primary text-white py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
                {verify2FAMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                {t('verifyAndEnable')}
              </button>
            </div>
          </div>
        )}

        {/* Enabled */}
        {twoFAStep === 'idle' && is2FAEnabled && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 bg-green-50 rounded-lg border border-green-100">
              <ShieldCheck className="w-5 h-5 text-green-600 flex-shrink-0" />
              <p className="text-sm text-green-700">{t('enabledInfo')}</p>
            </div>
            <p className={cn('text-sm', codesLeft <= 3 ? 'text-amber-700' : 'text-gray-600')}>
              {t('recoveryLeft', { count: codesLeft })}
            </p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => { setTwoFAStep('codes'); setTotpToken(''); setTwoFAMsg(null); }}
                className="flex items-center gap-2 text-sm text-gray-700 border border-gray-200 hover:border-gray-300 px-4 py-2 rounded-lg transition-colors">
                <Key className="w-4 h-4" />
                {t('recoveryNew')}
              </button>
              <button onClick={() => { setTwoFAStep('disable'); setTotpToken(''); setTwoFAMsg(null); }}
                className="flex items-center gap-2 text-sm text-red-600 hover:text-red-700 border border-red-200 hover:border-red-300 px-4 py-2 rounded-lg transition-colors">
                <ShieldOff className="w-4 h-4" />
                {t('disableButton')}
              </button>
            </div>
          </div>
        )}

        {/* New recovery codes */}
        {twoFAStep === 'codes' && (
          <div className="space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-100 rounded-lg text-sm text-amber-800">
              {t('recoveryReplaceWarning')}
            </div>
            <p className="text-sm font-medium text-gray-700">{t('confirmCode')}</p>
            <input type="text" inputMode="numeric" maxLength={6} value={totpToken}
              onChange={e => setTotpToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className="w-full border border-gray-200 rounded-lg px-4 py-3 text-center text-2xl font-mono tracking-[0.5em] focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" />
            <div className="flex gap-2">
              <button onClick={() => { setTwoFAStep('idle'); setTotpToken(''); setTwoFAMsg(null); }}
                className="flex-1 py-2.5 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">
                {t('cancel')}
              </button>
              <button onClick={() => newCodesMutation.mutate(totpToken)}
                disabled={totpToken.length !== 6 || newCodesMutation.isPending}
                className="flex-1 flex items-center justify-center gap-2 bg-primary text-white py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
                {newCodesMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Key className="w-4 h-4" />}
                {t('recoveryNew')}
              </button>
            </div>
          </div>
        )}

        {/* Disable confirmation */}
        {twoFAStep === 'disable' && (
          <div className="space-y-4">
            <div className="p-3 bg-red-50 border border-red-100 rounded-lg text-sm text-red-700">
              {t('disableWarning')}
            </div>
            <p className="text-sm font-medium text-gray-700">{t('confirmCodeOrRecovery')}</p>
            <input type="text" autoComplete="one-time-code" maxLength={20} value={totpToken}
              onChange={e => setTotpToken(e.target.value.toUpperCase())}
              placeholder="123456"
              className="w-full border border-gray-200 rounded-lg px-4 py-3 text-center text-xl font-mono tracking-widest focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none" />
            <div className="flex gap-2">
              <button onClick={() => { setTwoFAStep('idle'); setTotpToken(''); }}
                className="flex-1 py-2.5 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">
                {t('cancel')}
              </button>
              <button onClick={() => disable2FAMutation.mutate(totpToken.replace(/\s/g, ''))}
                disabled={totpToken.replace(/\s/g, '').length < 6 || disable2FAMutation.isPending}
                className="flex-1 flex items-center justify-center gap-2 bg-red-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50">
                {disable2FAMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldOff className="w-4 h-4" />}
                {t('confirmDisable')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Session policies ─────────────────────────────────── */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center">
            <Shield className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">{t('policiesTitle')}</h2>
            <p className="text-xs text-gray-500">{t('policiesSubtitle')}</p>
          </div>
        </div>
        <div className="divide-y divide-gray-50 text-sm text-gray-600">
          {[
            { label: t('sessionExpiry'),     value: t('eightHours'),   color: 'bg-gray-100 text-gray-600'    },
            { label: t('hashAlgorithm'),     value: 'Argon2id',    color: 'bg-green-100 text-green-700'  },
            { label: t('sessionTokens'),     value: 'JWT HS256',   color: 'bg-blue-100 text-blue-700'    },
            { label: t('minPasswordLength'), value: t('eightChars'),   color: 'bg-gray-100 text-gray-600'  },
            { label: t('throttle'),          value: t('attemptPause'), color: 'bg-amber-100 text-amber-700' },
          ].map(({ label, value, color }) => (
            <div key={label} className="flex items-center justify-between py-2.5">
              <span>{label}</span>
              <span className={`text-xs px-2 py-1 rounded font-medium ${color}`}>{value}</span>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}

'use client';
import { useAuthStore } from '@/store/auth-store';

import { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { formatDistanceToNow } from 'date-fns';
import { enGB, es, fr, pt } from 'date-fns/locale';
import { usersApi, permissionsApi, orgRolesApi } from '@/lib/api';
import {
  UserPlus, Search, Loader2, Mail, Shield, SlidersHorizontal,
  X, KeyRound, UserCheck, UserX, MoreVertical, Eye, EyeOff, Copy, Trash2, AlertTriangle, Send,
} from 'lucide-react';
import { cn, getStatusColor, getInitials } from '@/lib/utils';
import { useForm } from 'react-hook-form';
import { UserPermissionsPanel } from '@/components/permissions/user-permissions-panel';
import { WriteOnly } from '@/components/permissions/write-only';

const DATE_LOCALES: Record<string, typeof pt> = { pt, en: enGB, es, fr };

/** Changing how one of these accounts signs in asks for the administrator's own password. */
const CONFIRMATION_ROLES = ['ADMIN', 'SUPPORT', 'SUPER_ADMIN'];

type Notice = { type: 'success' | 'error'; text: string };

/** The message of the server (already in the reader's language), or the one of the screen. */
const reason = (error: any, fallback: string): string => error?.response?.data?.message || fallback;

/** The list and the count of places taken change together. */
function useRefreshUsers() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['users'] });
    qc.invalidateQueries({ queryKey: ['user-seats'] });
  };
}

/** Not marked as required: an account that signs in without a password has none to give. */
function OwnPasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('usersPage');
  return (
    <div>
      <label htmlFor="own-password" className="block text-sm font-medium text-gray-700 mb-1">{t('ownPassword')}</label>
      <input
        id="own-password"
        type="password"
        autoComplete="current-password"
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
      />
      <p className="mt-1 text-xs text-gray-500">{t('ownPasswordHint')}</p>
    </div>
  );
}

/* ── Invite Modal ─────────────────────────────────────────────── */
function InviteModal({ onClose, duplicateFrom }: { onClose: () => void; duplicateFrom?: any }) {
  const me = useAuthStore(st => st.user);
  const t = useTranslations('usersPage');
  const refreshUsers = useRefreshUsers();
  const { register, handleSubmit, formState: { isSubmitting } } = useForm<{
    email: string; firstName: string; lastName: string; role: string;
  }>({
    defaultValues: duplicateFrom
      ? { role: duplicateFrom.role, lastName: duplicateFrom.lastName }
      : undefined,
  });

  const inviteMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await usersApi.invite(data);
      const newUser = res.data;

      // If duplicating, copy the source user's module permissions onto the new user.
      if (duplicateFrom?.id && newUser?.id) {
        try {
          const sourcePerms = await permissionsApi
            .getUserPermissions(duplicateFrom.id)
            .then(r => r.data as Record<string, number>);
          const permsArray = Object.entries(sourcePerms).map(([module, level]) => ({ module, level }));
          await permissionsApi.setUserPermissions(newUser.id, permsArray);
        } catch {
          // Non-fatal: user was created successfully even if permission copy fails
          // (e.g. duplicating from an ADMIN, whose permissions are implicit/full-access).
        }
      }

      return res;
    },
    onSuccess: () => { refreshUsers(); onClose(); },
  });

  const ROLE_LABELS: Record<string, string> = {
    ADMIN: t('roleAdmin'),
    CISO: t('roleCiso'),
    COMPLIANCE_MANAGER: t('roleComplianceManager'),
    CONSULTANT: t('roleConsultant'),
    INTERNAL_AUDITOR: t('roleInternalAuditor'),
    EXTERNAL_AUDITOR: t('roleExternalAuditor'),
    LEGAL: t('roleLegal'),
    HEAD_RH: t('roleHeadRh'),
    TECNICO_IT: t('roleTecnicoIt'),
    VIEWER: t('roleViewer'),
    // support agents can only be created by a platform super-admin (the server enforces it too)
    ...(me?.role === 'SUPER_ADMIN' ? { SUPPORT: t('roleSupport') } : {}),
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{t('inviteUser')}</h3>
            {duplicateFrom && (
              <p className="text-sm text-gray-500 mt-0.5">
                {t('duplicating', { name: `${duplicateFrom.firstName} ${duplicateFrom.lastName}` })}
              </p>
            )}
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={handleSubmit(d => inviteMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('email')} *</label>
            <input
              {...register('email', { required: true })}
              type="email"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
              placeholder={t('emailPlaceholder')}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('firstName')} *</label>
              <input
                {...register('firstName', { required: true })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
                placeholder={t('firstNamePlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('lastName')} *</label>
              <input
                {...register('lastName', { required: true })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
                placeholder={t('lastNamePlaceholder')}
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('role')}</label>
            <select {...register('role')} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none">
              {Object.entries(ROLE_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          {/* The server's message (already in the reader's language): address in use, role not allowed… */}
          {inviteMutation.isError && (
            <p role="alert" className="text-sm text-red-600">
              {(inviteMutation.error as any)?.response?.data?.message || (inviteMutation.error as any)?.message}
            </p>
          )}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={inviteMutation.isPending || isSubmitting}
              className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {inviteMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <Mail className="w-4 h-4" /> {t('sendInvite')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Set Password Modal ───────────────────────────────────────── */
function SetPasswordModal({ user, onClose }: { user: any; onClose: () => void }) {
  const t = useTranslations('usersPage');
  const refreshUsers = useRefreshUsers();
  const [ownPassword, setOwnPassword] = useState('');
  const isSelf = useAuthStore((s) => s.user?.id) === user.id;
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => usersApi.setPassword(user.id, password, ownPassword),
    onSuccess: () => { refreshUsers(); onClose(); },
    onError: (e: any) => setError(reason(e, t('setPasswordError'))),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError(t('minChars'));
    if (password !== confirm) return setError(t('passwordMismatch'));
    setError('');
    mutation.mutate();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{t('setPassword')}</h3>
            <p className="text-sm text-gray-500 mt-0.5">{user.firstName} {user.lastName} — {user.email}</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('newPassword')}</label>
            <div className="relative">
              <input
                type={show ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-10 text-sm focus:ring-2 focus:ring-primary outline-none"
                placeholder={t('minChars')}
              />
              <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('confirmPassword')}</label>
            <input
              type={show ? 'text' : 'password'}
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary outline-none"
              placeholder={t('repeatPassword')}
            />
          </div>

          {/* Strength indicator */}
          <div className="flex gap-1">
            {[8, 12, 16].map((len, i) => (
              <div key={i} className={cn('h-1 flex-1 rounded', password.length >= len ? ['bg-red-400', 'bg-yellow-400', 'bg-green-500'][i] : 'bg-gray-200')} />
            ))}
            <span className="text-xs text-gray-400 ml-1">{password.length < 8 ? t('strengthWeak') : password.length < 12 ? t('strengthFair') : password.length < 16 ? t('strengthGood') : t('strengthStrong')}</span>
          </div>

          {CONFIRMATION_ROLES.includes(user.role) && <OwnPasswordField value={ownPassword} onChange={setOwnPassword} />}

          {!isSelf && <p className="text-xs text-gray-500">{t('setPasswordEffect')}</p>}

          {error && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {mutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <KeyRound className="w-4 h-4" /> {t('savePassword')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Reset 2FA Modal ──────────────────────────────────────────── */
function ResetTwoFactorModal({ user, onClose }: { user: any; onClose: () => void }) {
  const t = useTranslations('usersPage');
  const refreshUsers = useRefreshUsers();
  const [ownPassword, setOwnPassword] = useState('');
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => usersApi.reset2FA(user.id, ownPassword),
    onSuccess: () => { refreshUsers(); onClose(); },
    onError: (e: any) => setError(reason(e, t('actionError'))),
  });

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <form
        onSubmit={e => { e.preventDefault(); setError(''); mutation.mutate(); }}
        className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{t('reset2fa')}</h3>
            <p className="text-sm text-gray-500 mt-0.5">{user.firstName} {user.lastName} — {user.email}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <p className="text-sm text-gray-600">{t('reset2faConfirm')}</p>
        {CONFIRMATION_ROLES.includes(user.role) && <OwnPasswordField value={ownPassword} onChange={setOwnPassword} />}
        {error && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="flex-1 bg-primary text-white rounded-lg py-2 text-sm font-medium hover:bg-primary/90 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {mutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            {t('reset2fa')}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ── Permissions Drawer ───────────────────────────────────────── */
function PermissionsDrawer({ user, onClose }: { user: any; onClose: () => void }) {
  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40 transition-opacity" onClick={onClose} />
      <div className="fixed right-0 top-0 h-full w-full max-w-2xl bg-white shadow-2xl z-50 flex flex-col animate-in slide-in-from-right duration-300">
        <UserPermissionsPanel
          userId={user.id}
          userName={`${user.firstName} ${user.lastName}`}
          userRole={user.role}
          onClose={onClose}
        />
      </div>
    </>
  );
}

/* ── Delete Confirmation Modal ────────────────────────────────── */
function DeleteUserModal({ user, onClose }: { user: any; onClose: () => void }) {
  const t = useTranslations('usersPage');
  const refreshUsers = useRefreshUsers();
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => usersApi.remove(user.id),
    onSuccess: () => { refreshUsers(); onClose(); },
    onError: (e: any) => {
      setError(e?.response?.data?.message || t('deleteError'));
    },
  });

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-4.5 h-4.5 text-red-600" />
            </div>
            <h3 className="text-lg font-bold text-gray-900">{t('deleteUser')}</h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <p className="text-sm text-gray-600 mb-1">
          {t.rich('deleteConfirm', { name: `${user.firstName} ${user.lastName}`, email: user.email, strong: c => <strong>{c}</strong> })}
        </p>
        <p className="text-sm text-gray-500 mb-4">
          {t('deleteWarning')}
        </p>

        {error && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mb-4">
            {error}
          </p>
        )}

        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 border border-gray-300 rounded-lg py-2 text-sm hover:bg-gray-50">
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={() => { setError(''); mutation.mutate(); }}
            disabled={mutation.isPending}
            className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-medium hover:bg-red-700 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            {t('delete')}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── User Actions Menu ────────────────────────────────────────── */
function UserActionsMenu({ user, onSetPassword, onReset2FA, onPermissions, onDuplicate, onDelete, onNotice }: {
  user: any;
  onSetPassword: () => void;
  onReset2FA: () => void;
  onNotice: (notice: Notice | null) => void;
  onPermissions: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('usersPage');
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, right: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const refreshUsers = useRefreshUsers();
  const done = () => { refreshUsers(); setOpen(false); onNotice(null); };
  const failed = (e: any) => { setOpen(false); onNotice({ type: 'error', text: reason(e, t('actionError')) }); };

  const suspendMutation = useMutation({
    mutationFn: () => usersApi.suspend(user.id),
    onSuccess: done,
    onError: failed,
  });
  const reactivateMutation = useMutation({
    mutationFn: () => usersApi.reactivate(user.id),
    onSuccess: done,
    onError: failed,
  });
  const resendMutation = useMutation({
    mutationFn: () => usersApi.resendInvite(user.id),
    onSuccess: done,
    onError: failed,
  });
  const linkMutation = useMutation({
    mutationFn: () => usersApi.sendPasswordLink(user.id),
    onSuccess: () => { setOpen(false); onNotice({ type: 'success', text: t('passwordLinkSent', { email: user.email }) }); },
    onError: failed,
  });
  const isSelf = useAuthStore((s) => s.user?.id) === user.id;
  const canSendLink = user.status === 'ACTIVE' && !isSelf;

  const handleOpen = () => {
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const menuHeight = 220 + (user.totpEnabled ? 36 : 0) + (canSendLink ? 52 : 0);
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < menuHeight ? rect.top - menuHeight - 4 : rect.bottom + 4;
      setMenuPos({ top, right: window.innerWidth - rect.right });
    }
    setOpen(o => !o);
  };

  return (
    <div className="relative">
      <button
        ref={btnRef}
        onClick={handleOpen}
        aria-label={t('userActions')}
        className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
          <div
            className="fixed w-52 bg-white border border-gray-200 rounded-xl shadow-xl z-[70] overflow-hidden py-1"
            style={{ top: menuPos.top, right: menuPos.right }}
          >
            <button
              onClick={() => { setOpen(false); onPermissions(); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              <SlidersHorizontal className="w-4 h-4 text-gray-400" />
              {t('managePermissions')}
            </button>

            <button
              onClick={() => { setOpen(false); onSetPassword(); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              <KeyRound className="w-4 h-4 text-gray-400" />
              {t('setPassword')}
            </button>

            {canSendLink && (
              <button
                onClick={() => linkMutation.mutate()}
                disabled={linkMutation.isPending}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {linkMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin text-gray-400" /> : <Send className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                {t('sendPasswordLink')}
              </button>
            )}

            <button
              onClick={() => { setOpen(false); onDuplicate(); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              <Copy className="w-4 h-4 text-gray-400" />
              {t('duplicateUser')}
            </button>

            {user.status === 'INVITED' && (
              <button
                onClick={() => resendMutation.mutate()}
                disabled={resendMutation.isPending}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                <Mail className="w-4 h-4 text-gray-400" />
                {t('resendInvite')}
              </button>
            )}

            {user.totpEnabled && !isSelf && (
              <button
                onClick={() => { setOpen(false); onReset2FA(); }}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4 text-gray-400" />
                {t('reset2fa')}
              </button>
            )}

            <div className="border-t border-gray-100 mt-1 pt-1">
              {user.status === 'SUSPENDED' ? (
                <button
                  onClick={() => reactivateMutation.mutate()}
                  disabled={reactivateMutation.isPending}
                  className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-green-600 hover:bg-green-50 disabled:opacity-50"
                >
                  {reactivateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                  {t('reactivateUser')}
                </button>
              ) : user.status === 'ACTIVE' ? (
                <button
                  onClick={() => suspendMutation.mutate()}
                  disabled={suspendMutation.isPending}
                  className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  {suspendMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserX className="w-4 h-4" />}
                  {t('suspend')}
                </button>
              ) : null}

              <button
                onClick={() => { setOpen(false); onDelete(); }}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />
                {t('deleteUser')}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ── Custom Org Role Select ───────────────────────────────────── */
function OrgRoleSelect({ user, onNotice }: { user: any; onNotice: (notice: Notice | null) => void }) {
  const t = useTranslations('usersPage');
  const qc = useQueryClient();
  const { data: orgRoles = [] } = useQuery({
    queryKey: ['org-roles'],
    queryFn: () => orgRolesApi.list().then(r => r.data),
  });

  const mutation = useMutation({
    mutationFn: (orgRoleId: string | null) => usersApi.setOrgRole(user.id, orgRoleId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); onNotice(null); },
    onError: (e: any) => onNotice({ type: 'error', text: reason(e, t('actionError')) }),
  });

  if ((orgRoles as any[]).length === 0) return null;

  return (
    <select
      value={user.orgRoleId || ''}
      onChange={e => mutation.mutate(e.target.value || null)}
      disabled={mutation.isPending}
      className="mt-1 text-xs border border-gray-200 rounded-lg px-1.5 py-0.5 text-gray-600 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none disabled:opacity-50"
    >
      <option value="">{t('noCustomRole')}</option>
      {(orgRoles as any[]).map(r => (
        <option key={r.id} value={r.id}>{r.name}</option>
      ))}
    </select>
  );
}

/* ── Status badge ─────────────────────────────────────────────── */
const STATUSES = ['ACTIVE', 'SUSPENDED', 'INVITED', 'DELETED'];

/* ── Main Page ────────────────────────────────────────────────── */
export default function UsersSettingsPage() {
  const t = useTranslations('usersPage');
  const dateLocale = DATE_LOCALES[useLocale()] ?? pt;
  const [search, setSearch] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [passwordUser, setPasswordUser] = useState<any>(null);
  const [permissionsUser, setPermissionsUser] = useState<any>(null);
  const [duplicateUser, setDuplicateUser] = useState<any>(null);
  const [deleteUser, setDeleteUser] = useState<any>(null);
  const [reset2faUser, setReset2faUser] = useState<any>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const myRole = useAuthStore((s) => s.user?.role);

  const ROLE_LABELS: Record<string, string> = {
    SUPER_ADMIN: 'Super Admin',
    ADMIN: t('roleAdmin'),
    CISO: t('roleCiso'),
    COMPLIANCE_MANAGER: t('roleComplianceManager'),
    CONSULTANT: t('roleConsultant'),
    INTERNAL_AUDITOR: t('roleInternalAuditor'),
    EXTERNAL_AUDITOR: t('roleExternalAuditor'),
    LEGAL: t('roleLegal'),
    HEAD_RH: t('roleHeadRh'),
    TECNICO_IT: t('roleTecnicoIt'),
    VIEWER: t('roleViewer'),
    SUPPORT: t('roleSupport'),
  };

  const { data, isLoading } = useQuery({
    queryKey: ['users', search],
    queryFn: () => usersApi.list({ search, limit: 200 }).then(r => r.data),
  });

  const users = data?.data || [];

  const { data: seats } = useQuery({
    queryKey: ['user-seats'],
    queryFn: () => usersApi.seats().then(r => r.data),
  });
  const full = !!seats && seats.limit !== null && seats.used >= seats.limit;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary outline-none"
          />
        </div>
        <div className="flex items-center gap-3">
          {seats && (
            <span className={cn('text-sm', full ? 'text-amber-700 font-medium' : 'text-gray-500')}>
              {seats.limit === null
                ? t('seatsNoLimit', { used: seats.used })
                : t('seats', { used: seats.used, limit: seats.limit })}
            </span>
          )}
          <WriteOnly module="users">
            <button
              onClick={() => setShowInvite(true)}
              disabled={full && myRole !== 'SUPER_ADMIN'}
              className="flex items-center gap-2 bg-primary text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <UserPlus className="w-4 h-4" /> {t('invite')}
            </button>
          </WriteOnly>
        </div>
      </div>

      {full && (
        <div className="flex gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <p>{t('seatsFull')}</p>
        </div>
      )}

      {notice && (
        <div role={notice.type === 'error' ? 'alert' : 'status'} className={cn(
          'flex items-start justify-between gap-3 rounded-lg p-3 text-sm',
          notice.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700',
        )}>
          <p>{notice.text}</p>
          <button onClick={() => setNotice(null)} aria-label={t('closeNotice')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {[t('colUser'), t('colProfile'), t('colStatus'), t('colLastAccess'), ''].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u: any) => (
                <tr key={u.id} className={cn('border-b border-gray-100 hover:bg-gray-50', u.status === 'SUSPENDED' && 'opacity-60')}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-primary rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                        {getInitials(u.firstName, u.lastName)}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-900">{u.firstName} {u.lastName}</p>
                        <p className="text-xs text-gray-500">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-gray-400" />
                      <span className="text-sm text-gray-600">{ROLE_LABELS[u.role] || u.role}</span>
                    </div>
                    <OrgRoleSelect user={u} onNotice={setNotice} />
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn(
                      'text-xs px-2.5 py-1 rounded-full font-medium',
                      u.status === 'ACTIVE' ? 'bg-green-100 text-green-700' :
                      u.status === 'SUSPENDED' ? 'bg-red-100 text-red-700' :
                      u.status === 'INVITED' ? 'bg-blue-100 text-blue-700' :
                      'bg-gray-100 text-gray-600',
                    )}>
                      {STATUSES.includes(u.status) ? t(`status.${u.status}`) : u.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {u.lastLoginAt ? formatDistanceToNow(new Date(u.lastLoginAt), { addSuffix: true, locale: dateLocale }) : t('never')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <WriteOnly module="users">
                      <UserActionsMenu
                        user={u}
                        onSetPassword={() => setPasswordUser(u)}
                        onReset2FA={() => setReset2faUser(u)}
                        onPermissions={() => setPermissionsUser(u)}
                        onDuplicate={() => setDuplicateUser(u)}
                        onDelete={() => setDeleteUser(u)}
                        onNotice={setNotice}
                      />
                    </WriteOnly>
                  </td>
                </tr>
              ))}

              {users.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-gray-400 text-sm">
                    {t('noUsers')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="px-4 py-3 border-t border-gray-100 text-xs text-gray-500">
            {t('shownOfTotal', { shown: users.length, total: data?.total ?? 0 })}
          </div>
        </div>
      )}

      {showInvite && <InviteModal onClose={() => setShowInvite(false)} />}
      {duplicateUser && (
        <InviteModal duplicateFrom={duplicateUser} onClose={() => setDuplicateUser(null)} />
      )}
      {passwordUser && <SetPasswordModal user={passwordUser} onClose={() => setPasswordUser(null)} />}
      {reset2faUser && <ResetTwoFactorModal user={reset2faUser} onClose={() => setReset2faUser(null)} />}
      {permissionsUser && (
        <PermissionsDrawer user={permissionsUser} onClose={() => setPermissionsUser(null)} />
      )}
      {deleteUser && <DeleteUserModal user={deleteUser} onClose={() => setDeleteUser(null)} />}
    </div>
  );
}

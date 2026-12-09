import { Response } from 'express';

export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 8 * 60 * 60 * 1000, // 8h — matches JWT_EXPIRES_IN default
};

export const REFRESH_COOKIE_OPTIONS = {
  ...COOKIE_OPTIONS,
  path: '/api/v1/auth/refresh',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7d
};

// What "Remember me for 30 days" on the sign-in screen promises.
export const REMEMBER_ME_DAYS = 30;

export function setSessionCookies(
  res: Response,
  session: { accessToken: string; refreshToken: string },
  rememberMe?: boolean,
): void {
  res.cookie('access_token', session.accessToken, COOKIE_OPTIONS);
  res.cookie('refresh_token', session.refreshToken, rememberMe
    ? { ...REFRESH_COOKIE_OPTIONS, maxAge: REMEMBER_ME_DAYS * 24 * 60 * 60 * 1000 }
    : REFRESH_COOKIE_OPTIONS);
}

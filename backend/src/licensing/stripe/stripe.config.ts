/*
 * What Stripe is allowed to do in this environment. The keys live only on the server (or in GitHub secrets).
 * A live key does nothing until STRIPE_ALLOW_LIVE=1: no real charge can happen just because a key is there.
 */

export type StripeStatus =
  | { ok: true; secretKey: string; mode: 'test' | 'live'; webhookSecret: string }
  | { ok: false; reason: string };

export function stripeStatus(get: (key: string) => string | undefined): StripeStatus {
  const secretKey = get('STRIPE_SECRET_KEY')?.trim();
  if (!secretKey) return { ok: false, reason: 'O pagamento online não está configurado neste ambiente.' };

  const mode = /^(sk|rk)_test_/.test(secretKey) ? 'test' : /^(sk|rk)_live_/.test(secretKey) ? 'live' : null;
  if (!mode) return { ok: false, reason: 'A chave do Stripe não tem um formato reconhecido.' };
  if (mode === 'live' && get('STRIPE_ALLOW_LIVE') !== '1') {
    return { ok: false, reason: 'Há uma chave real do Stripe, mas as cobranças reais não estão autorizadas (STRIPE_ALLOW_LIVE).' };
  }

  // without the webhook secret a payment would be taken and never recorded
  const webhookSecret = get('STRIPE_WEBHOOK_SECRET')?.trim();
  if (!webhookSecret) return { ok: false, reason: 'Falta o segredo do webhook do Stripe neste ambiente.' };

  return { ok: true, secretKey, mode, webhookSecret };
}

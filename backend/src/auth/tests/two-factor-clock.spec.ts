import { authenticator } from 'otplib';
import '../auth.service';

const STEP_MS = 30_000;

describe('Authentication codes and clocks that drift', () => {
  const secret = authenticator.generateSecret();
  const at = (epoch: number) => authenticator.clone({ epoch }).generate(secret);

  it('accepts the code of the step just before or after', () => {
    expect(authenticator.verify({ token: at(Date.now() - STEP_MS), secret })).toBe(true);
    expect(authenticator.verify({ token: at(Date.now() + STEP_MS), secret })).toBe(true);
  });

  it('refuses anything further away', () => {
    expect(authenticator.verify({ token: at(Date.now() - 3 * STEP_MS), secret })).toBe(false);
    expect(authenticator.verify({ token: at(Date.now() + 3 * STEP_MS), secret })).toBe(false);
  });
});

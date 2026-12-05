/** Shared by what the iGuard agents send (device report, probe report). */
import { Transform } from 'class-transformer';
import { NotContains } from 'class-validator';

// The global pipe converts implicitly ("false" would arrive as true, an object as "[object Object]"):
// validate what was sent
export const AsSent = () => Transform(({ obj, key }) => obj[key]);

// PostgreSQL refuses the NUL character in text
export const NoNul = (options?: { each: boolean }) =>
  NotContains('\u0000', { ...options, message: '$property must not contain a NUL character' });

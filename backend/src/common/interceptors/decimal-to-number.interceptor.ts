import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map, type Observable } from 'rxjs';

/*
 * Database decimals (prices, amounts) must reach the browser as numbers. The class serializer rebuilds every object in
 * a response and turned each decimal into its internals ({ s, e, d }), which screens showed as empty or "NaN".
 * Register AFTER ClassSerializerInterceptor, so that on the way out this runs first.
 */
const isDecimal = (v: any) => typeof v?.toNumber === 'function' && Array.isArray(v?.d);

export function decimalsToNumbers(value: any): any {
  if (isDecimal(value)) return value.toNumber();
  if (Array.isArray(value)) return value.map(decimalsToNumbers);
  // only plain objects: dates, buffers and file streams are left exactly as they are
  if (value && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decimalsToNumbers(v)]));
  }
  return value;
}

@Injectable()
export class DecimalToNumberInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(map(decimalsToNumbers));
  }
}

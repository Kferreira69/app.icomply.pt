/** The interactive API catalogue: on while developing, off on a server unless asked for with ENABLE_SWAGGER=true. */
export function swaggerEnabled(setting: string | undefined, isProd: boolean): boolean {
  if (setting === 'true') return true;
  if (setting) return false;
  return !isProd;
}

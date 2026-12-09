/** The few Redis commands used by the attempt control, in memory, with a clock the test can move. */
export class FakeRedis {
  now = 0;
  private data = new Map<string, { value: string; until: number | null }>();

  private read(key: string) {
    const entry = this.data.get(key);
    if (entry && entry.until !== null && entry.until <= this.now) this.data.delete(key);
    return this.data.get(key);
  }

  async get(key: string) {
    return this.read(key)?.value ?? null;
  }

  async set(key: string, value: string, _ex: 'EX', seconds: number, nx?: 'NX') {
    if (nx && this.read(key)) return null;
    this.data.set(key, { value, until: this.now + seconds });
    return 'OK';
  }

  async incr(key: string) {
    const entry = this.read(key) ?? { value: '0', until: null };
    entry.value = String(Number(entry.value) + 1);
    this.data.set(key, entry);
    return Number(entry.value);
  }

  async expire(key: string, seconds: number) {
    const entry = this.read(key);
    if (entry) entry.until = this.now + seconds;
    return entry ? 1 : 0;
  }

  async ttl(key: string) {
    const entry = this.read(key);
    if (!entry) return -2;
    return entry.until === null ? -1 : entry.until - this.now;
  }

  async del(key: string) {
    return this.data.delete(key) ? 1 : 0;
  }
}

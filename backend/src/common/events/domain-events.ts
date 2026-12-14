import { Logger } from '@nestjs/common';

// In-process notice that something happened in an organisation. Services announce it; whoever cares subscribes
// (webhooks deliver it, the plan rule forgets what it had cached). A failing subscriber never affects the operation that announced the event.
export type DomainEventListener = (organizationId: string, event: string, data: Record<string, unknown>) => unknown;

const listeners = new Set<DomainEventListener>();
const logger = new Logger('DomainEvents');

export const onDomainEvent = (listener: DomainEventListener) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const emitDomainEvent = (organizationId: string, event: string, data: Record<string, unknown>) => {
  for (const listener of listeners) {
    Promise.resolve()
      .then(() => listener(organizationId, event, data))
      .catch((e) => logger.warn(`${event}: ${e?.message}`));
  }
};

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Iso27701RegistersService } from '../iso27701-registers.service';

const ORG = 'org-1';
const OTHER = 'org-2';

/** In-memory stand-in for the two tables, honouring the `where` the service sends. */
function table() {
  const rows: any[] = [];
  let next = 1;
  const match = (where: any) => (row: any) => Object.entries(where).every(([k, v]) => row[k] === v);
  return {
    rows,
    findMany: jest.fn(async ({ where }: any) => rows.filter(match(where))),
    findFirst: jest.fn(async ({ where }: any) => rows.find(match(where)) ?? null),
    create: jest.fn(async ({ data }: any) => {
      const row = { id: `r${next++}`, ...data };
      rows.push(row);
      return row;
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const found = rows.filter(match(where));
      found.forEach((row) => Object.assign(row, data));
      return { count: found.length };
    }),
    deleteMany: jest.fn(async ({ where }: any) => {
      const found = rows.filter(match(where));
      found.forEach((row) => rows.splice(rows.indexOf(row), 1));
      return { count: found.length };
    }),
  };
}

function make() {
  const transfers = table();
  const subProcessors = table();
  const service = new Iso27701RegistersService({ iso27701Transfer: transfers, iso27701SubProcessor: subProcessors } as any);
  return { service, transfers, subProcessors };
}

const transfer = { destinationCountry: 'US', destinationOrg: 'Fornecedor X', reviewDate: '2027-03-15' };
const sub = { subProcessorName: 'Fornecedor Y', country: 'IE', service: 'Alojamento', dpaInPlace: true };

describe('Iso27701RegistersService', () => {
  it('saves a transfer for the caller organisation and returns the day as typed', async () => {
    const { service, transfers } = make();
    const saved = await service.create('transfer', ORG, transfer);
    expect(transfers.rows[0]).toMatchObject({ organizationId: ORG, mechanism: 'SCC', status: 'ACTIVE', importKey: null });
    expect(saved).toMatchObject({ destinationOrg: 'Fornecedor X', reviewDate: '2027-03-15' });
    expect(saved).not.toHaveProperty('organizationId');
    expect(await service.list('transfer', ORG)).toHaveLength(1);
  });

  it.each([
    ['transfer', transfer],
    ['subProcessor', sub],
  ] as const)('another organisation cannot see, change or delete a %s', async (register, body) => {
    const { service } = make();
    const saved: any = await service.create(register, ORG, body);
    expect(await service.list(register, OTHER)).toEqual([]);
    await expect(service.update(register, OTHER, saved.id, { notes: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove(register, OTHER, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(await service.list(register, ORG)).toHaveLength(1);
  });

  it('ignores organisation, id and unknown fields sent in the body', async () => {
    const { service, subProcessors } = make();
    const saved: any = await service.create('subProcessor', ORG, { ...sub, organizationId: OTHER, id: 'chosen', extra: 1 });
    await service.update('subProcessor', ORG, saved.id, { organizationId: OTHER, status: 'PENDING' });
    expect(subProcessors.rows[0]).toMatchObject({ organizationId: ORG, status: 'PENDING', id: saved.id });
    expect(subProcessors.rows[0]).not.toHaveProperty('extra');
  });

  it('updates only what was sent and clears an emptied date', async () => {
    const { service } = make();
    const saved: any = await service.create('transfer', ORG, transfer);
    const updated = await service.update('transfer', ORG, saved.id, { reviewDate: '' });
    expect(updated).toMatchObject({ destinationOrg: 'Fornecedor X', reviewDate: '' });
  });

  it('refuses missing or invalid values', async () => {
    const { service, transfers } = make();
    await expect(service.create('transfer', ORG, { destinationOrg: 'X' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create('transfer', ORG, { ...transfer, mechanism: 'NONE' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create('transfer', ORG, { ...transfer, reviewDate: 'amanhã' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create('subProcessor', ORG, { ...sub, dpaInPlace: 'talvez' })).rejects.toBeInstanceOf(BadRequestException);
    expect(transfers.rows).toHaveLength(0);
  });

  it('importing the same browser record twice does not duplicate it; each organisation has its own keys', async () => {
    const { service, transfers } = make();
    const first: any = await service.create('transfer', ORG, { ...transfer, importKey: 'browser-1' });
    const second: any = await service.create('transfer', ORG, { ...transfer, destinationOrg: 'Outro', importKey: 'browser-1' });
    expect(second.id).toBe(first.id);
    expect(second.destinationOrg).toBe('Fornecedor X');
    await service.create('transfer', OTHER, { ...transfer, importKey: 'browser-1' });
    expect(transfers.rows).toHaveLength(2);
  });
});

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../permissions/permissions.guard';
import { AuditsController } from '../audits.controller';
import { AuditsService } from '../audits.service';

// Over real HTTP: which handler answers depends on the order the routes are declared in.
describe('AuditsController routes', () => {
  let app: INestApplication;
  let url: string;
  const service = {
    findOne: jest.fn().mockResolvedValue({ id: 'a1' }),
    listFindings: jest.fn().mockResolvedValue([{ id: 'f1' }]),
    createFinding: jest.fn().mockResolvedValue({ id: 'f2' }),
  };
  const allow = { canActivate: () => true };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuditsController],
      providers: [{ provide: AuditsService, useValue: service }],
    })
      .overrideGuard(JwtAuthGuard).useValue(allow)
      .overrideGuard(PermissionsGuard).useValue(allow)
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })); // as main.ts
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  it('GET /audits/findings lists the findings (not an audit called "findings")', async () => {
    const res = await fetch(`${url}/audits/findings`);
    expect(await res.json()).toEqual([{ id: 'f1' }]);
    expect(service.findOne).not.toHaveBeenCalled();
  });

  it('GET /audits/:id still returns one audit', async () => {
    const res = await fetch(`${url}/audits/a1`);
    expect(await res.json()).toEqual({ id: 'a1' });
    expect(service.listFindings).not.toHaveBeenCalled();
  });

  it('POST /audits/:id/findings accepts a finding without a description', async () => {
    const res = await fetch(`${url}/audits/a1/findings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Sem MFA', severity: 'MINOR' }), // the form drops blank fields
    });
    expect(res.status).toBe(201);
    expect(service.createFinding.mock.calls[0][1]).toMatchObject({ title: 'Sem MFA' });
  });
});

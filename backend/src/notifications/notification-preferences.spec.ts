import { ValidationPipe } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationSettingsDto, UpdatePreferencesDto } from './dto/preferences.dto';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
});
const check = (metatype: any, body: unknown) => pipe.transform(body, { type: 'body', metatype });

const SETTINGS = { emailEnabled: false, frequency: 'weekly', days: ['tue', 'fri'], time: '12:00' };

function build(stored: any[] = [], settings: unknown = null) {
  const prisma: any = {
    notificationPreference: { findMany: jest.fn().mockResolvedValue(stored), upsert: jest.fn() },
    user: {
      findUnique: jest.fn().mockResolvedValue({ notificationSettings: settings }),
      update: jest.fn(),
    },
  };
  return { prisma, service: new NotificationsService(prisma, {} as any, {} as any) };
}

describe('notification preferences', () => {
  it('returns every type the screen offers, with the stored choice', async () => {
    const { service } = build([{ type: 'REPORT_READY', inApp: false, email: false }]);
    const result = await service.getPreferences('u1');
    const types = result.map(p => p.type);

    expect(types).toEqual(expect.arrayContaining(['AUDIT_SCHEDULED', 'USER_INVITED', 'REPORT_READY']));
    expect(new Set(types).size).toBe(13);
    expect(result.find(p => p.type === 'REPORT_READY')).toEqual({ type: 'REPORT_READY', inApp: false, email: false });
    expect(result.find(p => p.type === 'TASK_OVERDUE')).toEqual({ type: 'TASK_OVERDUE', inApp: true, email: true });
  });

  it('gives the initial settings while the person has not saved any', async () => {
    const { service } = build();
    expect(await service.getSettings('u1')).toEqual({ emailEnabled: true, frequency: 'immediately', days: ['mon'], time: '09:00' });
  });

  it('saves the settings of the signed-in person and returns what is stored', async () => {
    const { service, prisma } = build([], SETTINGS);
    const result = await service.updateSettings('u1', SETTINGS as NotificationSettingsDto);

    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { notificationSettings: SETTINGS } });
    expect(result).toEqual(SETTINGS);
  });

  it('accepts what the screen sends', async () => {
    await expect(check(NotificationSettingsDto, SETTINGS)).resolves.toMatchObject(SETTINGS);
    await expect(
      check(UpdatePreferencesDto, { preferences: [{ type: 'TASK_OVERDUE', inApp: false, email: false }] }),
    ).resolves.toMatchObject({ preferences: [{ type: 'TASK_OVERDUE', inApp: false, email: false }] });
  });

  it.each([
    [{ ...SETTINGS, frequency: 'monthly' }],
    [{ ...SETTINGS, days: ['sun'] }],
    [{ ...SETTINGS, time: '25:00' }],
    [{ ...SETTINGS, role: 'ADMIN' }],
  ])('refuses settings the screen cannot produce: %j', async body => {
    await expect(check(NotificationSettingsDto, body)).rejects.toThrow();
  });
});

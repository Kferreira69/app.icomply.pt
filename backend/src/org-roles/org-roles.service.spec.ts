import { ConflictException, ValidationPipe } from '@nestjs/common';
import { OrgRolesService } from './org-roles.service';
import { UpdateOrgRoleDto } from './dto/update-org-role.dto';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const ROLE = { id: 'r1', organizationId: 'o1', name: 'Consulta', description: null, permissions: {} };

function build(sameName: unknown = null) {
  const prisma: any = {
    orgRole: {
      findFirst: jest.fn(async ({ where }: any) => (where.id ? ROLE : sameName)),
      update: jest.fn(async ({ data }: any) => ({ ...ROLE, ...data })),
    },
  };
  return { prisma, service: new OrgRolesService(prisma) };
}

describe('editing a custom role', () => {
  it('accepts the fields the screen sends', async () => {
    const body = { name: 'Consulta', description: '', permissions: { risks: 'read' } };
    await expect(pipe.transform(body, { type: 'body', metatype: UpdateOrgRoleDto })).resolves.toMatchObject(body);
  });

  it('saves name, description and levels', async () => {
    const { service, prisma } = build();
    await service.update('r1', 'o1', { name: 'Consulta externa', description: 'x', permissions: { risks: 'write' } });

    expect(prisma.orgRole.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { name: 'Consulta externa', description: 'x', permissions: { risks: 'write' } },
    });
  });

  it('refuses the name of another role of the organisation', async () => {
    const { service, prisma } = build({ id: 'r2' });
    await expect(service.update('r1', 'o1', { name: 'Outro' })).rejects.toThrow(ConflictException);
    expect(prisma.orgRole.update).not.toHaveBeenCalled();
  });
});

describe('permission levels of a custom role', () => {
  it('refuses a level other than none, read or write, and writes nothing', async () => {
    const { service, prisma } = build();

    await expect(service.update('r1', 'o1', { permissions: { risks: 'admin' as any } })).rejects.toThrow('Nível de permissão inválido');
    await expect(service.create('o1', { name: 'Novo', permissions: { risks: 2 as any } })).rejects.toThrow('Nível de permissão inválido');
    expect(prisma.orgRole.update).not.toHaveBeenCalled();
  });
});

describe('editing a role held by administrators', () => {
  const holding = (others: unknown[]) => {
    const { prisma, service } = build();
    prisma.orgRole.findFirst.mockImplementation(async ({ where }: any) => (where.id ? { ...ROLE, isActive: true } : null));
    prisma.user = {
      findMany: jest.fn().mockResolvedValueOnce([{ id: 'boss' }]).mockResolvedValueOnce(others),
    };
    return { prisma, service };
  };

  it('cannot take user management away from the last one who has it', async () => {
    const { prisma, service } = holding([]);
    await expect(service.update('r1', 'o1', { permissions: { users: 'read' } })).rejects.toThrow('único administrador ativo');
    expect(prisma.orgRole.update).not.toHaveBeenCalled();
  });

  it('can when another administrator keeps it', async () => {
    const { prisma, service } = holding([{ orgRole: null }]);
    await service.update('r1', 'o1', { permissions: { users: 'read' } });
    expect(prisma.orgRole.update).toHaveBeenCalled();
  });
});

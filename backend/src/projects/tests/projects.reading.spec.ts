import 'reflect-metadata';
import { ProjectsController } from '../projects.controller';
import { REQUIRE_MODULE_KEY } from '../../permissions/require-module.decorator';

const row = { id: 'p1', name: 'ISO 27001', frameworkId: 'f1', description: 'interno', statusNarrative: 'atrasado' };
const page = { data: [row], total: 1, page: 1, limit: 20, totalPages: 1 };

const make = (projects?: number) => new ProjectsController(
  { findAll: jest.fn().mockResolvedValue(page) } as any,
  { getUserPermissions: jest.fn().mockResolvedValue(projects === undefined ? {} : { projects }) } as any,
);
const list = (c: ProjectsController) => c.findAll({ id: 'u1', organizationId: 'o1' }, 1, 20);

describe('reading projects', () => {
  it.each([1, 2])('gives the whole row with access level %s', async (level) => {
    expect(await list(make(level))).toEqual(page);
  });

  it.each([0, undefined])('gives only what a form needs to choose one (level %s)', async (level) => {
    expect(await list(make(level))).toEqual({ ...page, data: [{ id: 'p1', name: 'ISO 27001', frameworkId: 'f1' }] });
  });

  it.each(['gantt', 'findOne', 'getStats'])('asks for read access in %s', (name) => {
    expect(Reflect.getMetadata(REQUIRE_MODULE_KEY, (ProjectsController.prototype as any)[name]))
      .toEqual({ module: 'projects', minLevel: 1 });
  });
});

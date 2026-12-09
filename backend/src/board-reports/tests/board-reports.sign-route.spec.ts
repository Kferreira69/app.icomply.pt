import 'reflect-metadata';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { BoardReportsController } from '../board-reports.controller';

const proto = BoardReportsController.prototype;

describe('the route that signs a board report', () => {
  it('needs a session (JWT), never anonymous', () => {
    const guards: unknown[] = Reflect.getMetadata('__guards__', proto.sign) ?? [];
    expect(guards).toContain(JwtAuthGuard);
    expect(Reflect.getMetadata('isPublic', proto.sign)).toBeFalsy();
  });

  it('takes the email from the session, not from the body, the query or the address', () => {
    const args: Record<string, { index: number; data?: unknown }> =
      Reflect.getMetadata('__routeArguments__', BoardReportsController, 'sign') ?? {};
    const kinds = Object.keys(args).map((key) => Number(key.split(':')[0]));
    expect(kinds).not.toContain(RouteParamtypes.BODY);
    expect(kinds).not.toContain(RouteParamtypes.QUERY);
    // the only things read from the address are the report id and the language header
    expect(kinds.filter((k) => k === RouteParamtypes.PARAM)).toHaveLength(1);
  });

  it('is a POST on :id/sign', () => {
    expect(Reflect.getMetadata('path', proto.sign)).toBe(':id/sign');
    expect(Reflect.getMetadata('method', proto.sign)).toBe(1); // RequestMethod.POST
  });
});

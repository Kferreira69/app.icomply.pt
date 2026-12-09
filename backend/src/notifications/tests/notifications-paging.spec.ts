import { NotificationsController } from '../notifications.controller';

describe('GET /notifications paging', () => {
  const call = (page: number, limit: number) => {
    const service = { findAll: jest.fn().mockResolvedValue({}) };
    new NotificationsController(service as any).findAll({ id: 'u1', organizationId: 'o1' }, page, limit, false);
    return service.findAll.mock.calls[0];
  };

  it('keeps the page at 1 or more and the page size between 1 and 50', () => {
    expect(call(-4, 500).slice(2, 4)).toEqual([1, 50]);
    expect(call(0, 0).slice(2, 4)).toEqual([1, 1]);
    expect(call(3, -7).slice(2, 4)).toEqual([3, 1]);
    expect(call(2, 20).slice(2, 4)).toEqual([2, 20]);
  });
});

import { createWithReference, nextFreeVersion, writeVersion } from './reference';

const clash = () => Object.assign(new Error('unique'), { code: 'P2002' });

describe('createWithReference', () => {
  const free = async () => false;

  it('draws again when another record takes the reference first', async () => {
    const create = jest.fn(async (ref: string) => ({ ref }));
    create.mockRejectedValueOnce(clash());
    const record = await createWithReference('AML', free, create);
    expect(create).toHaveBeenCalledTimes(2);
    expect(record.ref).toBe(create.mock.calls[1][0]);
    expect(record.ref).toMatch(/^AML-\d{6}$/);
  });

  it('gives up with a message, not a database error', async () => {
    const create = jest.fn().mockRejectedValue(clash());
    await expect(createWithReference('AML', free, create)).rejects.toThrow('Não foi possível gerar uma referência');
    expect(create).toHaveBeenCalledTimes(5);
  });

  it('does not repeat other failures', async () => {
    const create = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(createWithReference('AML', free, create)).rejects.toThrow('offline');
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('versions', () => {
  it('takes the first free number', () => {
    expect(nextFreeVersion('1.0', ['1.0'])).toBe('1.1');
    expect(nextFreeVersion('1.0', ['1.0', '1.1', '1.2'])).toBe('1.3');
    expect(nextFreeVersion('A', ['A', 'A.1'])).toBe('A.1.1');
  });

  it('moves on when the number chosen by the system is taken meanwhile', async () => {
    const write = jest.fn(async (v: string) => v);
    write.mockRejectedValueOnce(clash());
    await expect(writeVersion('1.1', write, async () => ['1.0', '1.1'])).resolves.toBe('1.2');
  });

  it('says that a typed number already exists', async () => {
    const write = jest.fn().mockRejectedValue(clash());
    await expect(writeVersion('2.0', write)).rejects.toThrow('A versão 2.0 já existe');
    expect(write).toHaveBeenCalledTimes(1);
  });
});

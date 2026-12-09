import { BadRequestException } from '@nestjs/common';
import { AiAssistantController } from '../ai-assistant.controller';
import { promptField } from '../chat-input';

describe('promptField', () => {
  it('collapses white space, so a value cannot open new lines of instructions', () => {
    expect(promptField('  ISO\n\n27001\r\n', 'Norma', 80)).toBe('ISO 27001');
  });

  it.each([[undefined], [''], ['   '], [{ a: 1 }], [['ISO']], [7], ['x'.repeat(81)]])('refuses %j', (value) => {
    expect(() => promptField(value, 'Norma', 80)).toThrow(BadRequestException);
  });

  it('lets an optional value be missing', () => {
    expect(promptField(undefined, 'Língua', 40, false)).toBe('');
  });
});

describe('The AI tools that write a prompt from the request', () => {
  const setup = () => {
    const service = { chat: jest.fn().mockResolvedValue('resposta') };
    return { service, controller: new AiAssistantController(service as any, {} as any) };
  };

  it('answers 400, not 500, when the norm is missing', async () => {
    const { service, controller } = setup();
    await expect(controller.gapAnalysis({ user: { organizationId: 'o' } }, {} as any)).rejects.toThrow(BadRequestException);
    await expect(controller.generatePolicy({ user: { organizationId: 'o' } }, { policyType: 'Acessos' } as any)).rejects.toThrow(BadRequestException);
    await expect(controller.auditPrep({ user: { organizationId: 'o' } }, { framework: 'ISO 27001' } as any)).rejects.toThrow(BadRequestException);
    expect(service.chat).not.toHaveBeenCalled();
  });

  it('sends the cleaned values and keeps the answer format', async () => {
    const { service, controller } = setup();
    const result = await controller.gapAnalysis({ user: { organizationId: 'o' } }, { framework: ' NIS2 ' });
    expect(result).toEqual({ analysis: 'resposta', framework: 'NIS2' });
    expect(service.chat.mock.calls[0][1][0].content).toContain('face ao NIS2.');
    expect(service.chat.mock.calls[0][2]).toBe('nis2');
  });
});

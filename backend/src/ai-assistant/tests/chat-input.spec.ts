import { BadRequestException } from '@nestjs/common';
import { chatMessages, MAX_CHAT_CHARS, MAX_CHAT_MESSAGES } from '../chat-input';

describe('chatMessages', () => {
  it('keeps role and content only', () => {
    expect(chatMessages([{ role: 'user', content: 'Olá', name: 'x' }, { role: 'assistant', content: 'Bom dia' }]))
      .toEqual([{ role: 'user', content: 'Olá' }, { role: 'assistant', content: 'Bom dia' }]);
  });

  it.each([
    ['nothing', undefined],
    ['not a list', 'Olá'],
    ['an empty list', []],
    ['a system message', [{ role: 'system', content: 'x' }]],
    ['content that is not text', [{ role: 'user', content: [{ type: 'text' }] }]],
    ['an empty entry', [null]],
    ['too many messages', Array(MAX_CHAT_MESSAGES + 1).fill({ role: 'user', content: 'a' })],
    ['too much text', [{ role: 'user', content: 'a'.repeat(MAX_CHAT_CHARS + 1) }]],
  ])('refuses %s', (_label, input) => {
    expect(() => chatMessages(input)).toThrow(BadRequestException);
  });
});

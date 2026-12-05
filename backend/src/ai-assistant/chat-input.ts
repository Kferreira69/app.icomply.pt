import { BadRequestException } from '@nestjs/common';

export interface ChatInputMessage { role: 'user' | 'assistant'; content: string; }

export const MAX_CHAT_MESSAGES = 200;
export const MAX_CHAT_CHARS = 200_000;

/**
 * The conversation sent by the browser. Only the two sides of it are accepted:
 * the instructions given to the model are written by the server.
 */
export function chatMessages(input: unknown): ChatInputMessage[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_CHAT_MESSAGES) {
    throw new BadRequestException('Mensagens: lista inválida');
  }
  let total = 0;
  return input.map((m: any) => {
    if ((m?.role !== 'user' && m?.role !== 'assistant') || typeof m?.content !== 'string') {
      throw new BadRequestException('Mensagens: lista inválida');
    }
    total += m.content.length;
    if (total > MAX_CHAT_CHARS) throw new BadRequestException(`Texto demasiado longo (máximo ${MAX_CHAT_CHARS} caracteres)`);
    return { role: m.role, content: m.content };
  });
}

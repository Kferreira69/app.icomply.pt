import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const AI_PROVIDERS = ['ANTHROPIC', 'OPENAI'] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

/** The organisation's own AI API key. */
export class SaveAiKeyDto {
  @IsIn(AI_PROVIDERS)
  provider!: AiProviderId;

  @Transform(trim) @IsString() @MinLength(20) @MaxLength(300)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'A chave só pode ter letras, números, "-" e "_".' })
  apiKey!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(80)
  @Matches(/^[A-Za-z0-9_.:-]*$/, { message: 'Nome de modelo inválido.' })
  model?: string;
}

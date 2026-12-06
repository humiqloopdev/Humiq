import { IsString, MaxLength, MinLength } from 'class-validator';

export class SetLlmApiKeyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  apiKey: string;
}

import { IsBoolean, IsObject, IsOptional, IsString } from 'class-validator';

// Lets an admin repoint the AI module at a different provider/model/endpoint
// (and, via `config`, add provider-specific options) without a code change.
export class UpsertLlmSettingDto {
  @IsString()
  provider: string;

  @IsString()
  model: string;

  @IsString()
  endpoint: string;

  @IsOptional()
  @IsString()
  apiKeyRef?: string;

  @IsOptional()
  @IsString()
  promptTemplate?: string;

  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

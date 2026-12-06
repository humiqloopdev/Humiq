import { IsBoolean, IsObject, IsOptional, IsString } from 'class-validator';

export class UpsertInterviewConfigDto {
  @IsString()
  name: string;

  @IsObject()
  questionSet: Record<string, unknown>;

  @IsObject()
  rubric: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

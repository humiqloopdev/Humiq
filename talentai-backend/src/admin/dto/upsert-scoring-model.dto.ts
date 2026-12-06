import { IsBoolean, IsObject, IsOptional, IsString } from 'class-validator';

export class UpsertScoringModelDto {
  @IsString()
  name: string;

  @IsObject()
  weights: Record<string, number>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

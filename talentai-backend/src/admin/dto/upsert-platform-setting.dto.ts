import { IsNotEmpty, IsString } from 'class-validator';

export class UpsertPlatformSettingDto {
  @IsString()
  key: string;

  @IsNotEmpty()
  value: unknown;
}

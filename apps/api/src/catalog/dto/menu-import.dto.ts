import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class MenuImportDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(15_000_000)
  contentBase64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  sheetName?: string;

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

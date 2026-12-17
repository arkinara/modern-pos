import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trim } from '../../common/transforms';

export class SettingsUpdateDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  businessName!: string;

  @Transform(trim)
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  timezone!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(500)
  receiptHeader!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(500)
  receiptFooter!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  receiptAddress!: string;

  @IsInt()
  @Min(0)
  @Max(10_000)
  taxBps!: number;

  @IsInt()
  @Min(0)
  @Max(10_000)
  serviceBps!: number;

  @IsOptional()
  @IsBoolean()
  taxIncludesServiceCharge?: boolean;

  @IsOptional()
  @IsBoolean()
  roundingEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  cashPaymentEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  qrisPaymentEnabled?: boolean;

  @IsInt()
  @Min(1)
  version!: number;
}

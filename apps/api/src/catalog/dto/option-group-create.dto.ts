import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class OptionGroupOptionInputDto {
  @IsOptional()
  @IsString()
  id?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsInt()
  @Min(0)
  @Max(9_007_199_254_740_991)
  priceDeltaMinor!: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class OptionGroupCreateDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsIn(['SINGLE', 'MULTIPLE'])
  selectionType?: 'SINGLE' | 'MULTIPLE';

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(50)
  minSelect?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  maxSelect?: number | null;

  @IsOptional()
  @IsBoolean()
  isTemplate?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OptionGroupOptionInputDto)
  options!: OptionGroupOptionInputDto[];
}

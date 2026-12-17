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
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { OptionGroupOptionInputDto } from './option-group-create.dto';

export class OptionGroupUpdateDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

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

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OptionGroupOptionInputDto)
  options?: OptionGroupOptionInputDto[];

  @IsOptional()
  @IsIn(['ALL_LINKED', 'THIS_MENU_ONLY'])
  scope?: 'ALL_LINKED' | 'THIS_MENU_ONLY';

  @IsOptional()
  @IsUUID()
  menuId?: string;
}

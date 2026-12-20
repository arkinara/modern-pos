import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { trim } from '../../common/transforms';
import { NON_NEGATIVE_QUANTITY_PATTERN } from './stock-create.dto';

export class StockUpdateDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsString()
  @Matches(NON_NEGATIVE_QUANTITY_PATTERN)
  reorderThreshold!: string;
}

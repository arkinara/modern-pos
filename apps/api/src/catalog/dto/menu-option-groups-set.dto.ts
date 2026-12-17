import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';

export class MenuOptionGroupsSetDto {
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID(undefined, { each: true })
  optionGroupIds!: string[];
}

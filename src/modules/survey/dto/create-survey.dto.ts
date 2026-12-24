import {
  IsString,
  IsOptional,
  IsArray,
  ValidateNested,
  IsBoolean,
  IsEnum,
  IsInt,
  Min,
  MaxLength,
  IsNotEmpty,
  IsDateString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FieldType } from '../entities/survey-field.entity';
import { SurveyContextType, SurveyEntryType } from '../entities/survey.entity';

export class CreateFieldDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  field_name: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  field_label: string;

  @ApiProperty({ enum: FieldType })
  @IsEnum(FieldType)
  field_type: FieldType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_required?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  display_order?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  placeholder?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  help_text?: string;

  @ApiPropertyOptional()
  @IsOptional()
  default_value?: any;

  @ApiPropertyOptional()
  @IsOptional()
  validations?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  data_source?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  upload_config?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  ui_config?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  conditional_logic?: Record<string, any>;
}

export class CreateSectionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  section_title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  section_description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  display_order?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_visible?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  conditional_logic?: Record<string, any>;

  @ApiPropertyOptional({ type: [CreateFieldDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateFieldDto)
  fields?: CreateFieldDto[];
}

export class CreateSurveyDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  survey_title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  survey_description?: string;

  @ApiPropertyOptional({
    description: 'Whether the survey accepts one submission or many per user',
    enum: SurveyEntryType,
    example: SurveyEntryType.SINGLE,
  })
  @IsOptional()
  @IsEnum(SurveyEntryType)
  survey_type?: SurveyEntryType;

  @ApiPropertyOptional()
  @IsOptional()
  settings?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  theme?: Record<string, any>;

  @ApiPropertyOptional({
    description: 'Roles that can see/fill this survey. Null/empty = visible to all roles. Admins always see all surveys.',
    example: ['teacher', 'admin'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  target_roles?: string[];

  @ApiPropertyOptional({
    description: 'What entity the survey is filled against (e.g. per learner, per center, self)',
    enum: SurveyContextType,
    example: SurveyContextType.LEARNER,
  })
  @IsOptional()
  @IsEnum(SurveyContextType)
  context_type?: SurveyContextType;

  @ApiPropertyOptional({
    description: 'Date after which the survey can no longer be filled (ISO 8601)',
    example: '2026-12-31T23:59:59.000Z',
  })
  @IsOptional()
  @IsDateString()
  end_date?: string;

  @ApiPropertyOptional({
    description: 'Date from which the survey becomes available (ISO 8601)',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional({
    description: 'Geographic target for the survey stored as JSON',
    example: { label: 'State name' },
  })
  @IsOptional()
  target_geo?: Record<string, any>;

  @ApiPropertyOptional({
    description: 'Academic year(s) this survey applies to',
    example: ['2025-26', '2026-27'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  academic_year?: string[];

  @ApiPropertyOptional({ type: [CreateSectionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSectionDto)
  sections?: CreateSectionDto[];
}

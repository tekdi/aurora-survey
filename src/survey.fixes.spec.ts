/**
 * Tests for the Aurora cleanup of the survey service:
 * - Excel import tenant check kept; tenant map = kept tenants, overridable by TENANT_MAP
 * - file upload without a response id stores NULL, not ''
 * - fieldId cannot change the storage path
 * - survey list only sorts by known columns
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as ExcelJS from 'exceljs';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BadRequestException } from '@nestjs/common';

import appConfig, { parseTenantMap, DEFAULT_TENANT_MAP } from '@/config/app.config';
import { ExcelImportService } from '@/modules/survey/services/excel-import.service';
import { SurveyService } from '@/modules/survey/services/survey.service';
import { FileUploadController } from '@/modules/file-upload/controllers/file-upload.controller';
import { UploadFileDto } from '@/modules/file-upload/dto/upload-file.dto';
import { StorageService } from '@/modules/storage/services/storage.service';
import { PaginationDto } from '@/common/dto/pagination.dto';

const HEADER_TENANT = '11111111-1111-4111-8111-111111111111';

const QUESTION_HEADERS = [
  'Question ID *',
  'Question *',
  'Question Type *',
  'Required?',
  'Validation',
  'Min Value',
  'Max Value',
  'Option R1',
  'Option R2',
  'Option R3',
  'Allow "Other" + Text Box?',
  'File Required',
  'File Formats',
  'Helper Text',
  'Show when Question ID →',
  'Show when Answer equals →',
  'AND: Question ID →',
  'AND: Answer equals →',
];

async function buildWorkbook(info: Record<string, string>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const infoSheet = wb.addWorksheet('SurveyInfo');
  for (const [key, value] of Object.entries(info)) infoSheet.addRow([key, value]);
  const q = wb.addWorksheet('Survey Questions');
  q.addRow(QUESTION_HEADERS);
  q.addRow(['q1', 'Your name', 'Text', 'Yes']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function excelService(tenantMap: Record<string, string>): ExcelImportService {
  const config = { get: jest.fn((key: string) => (key === 'app.tenantMap' ? tenantMap : undefined)) };
  return new ExcelImportService(config as any);
}

async function importErrors(service: ExcelImportService, buffer: Buffer, headerTenant: string) {
  try {
    await service.parseAndValidate(buffer, headerTenant);
    return [];
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return ((e as BadRequestException).getResponse() as any).errors as Array<{ field?: string; message: string }>;
  }
}

describe('Tenant map (Excel import tenant check)', () => {
  const original = process.env.TENANT_MAP;
  afterEach(() => {
    if (original === undefined) delete process.env.TENANT_MAP;
    else process.env.TENANT_MAP = original;
  });

  it('defaults to the tenants kept in the user service (parent tenant and SCP)', () => {
    delete process.env.TENANT_MAP;
    expect((appConfig() as any).tenantMap).toEqual(DEFAULT_TENANT_MAP);
    expect(Object.values(DEFAULT_TENANT_MAP).sort()).toEqual(['Pratham', 'Second Chance Program']);
  });

  it('TENANT_MAP replaces the default map', () => {
    process.env.TENANT_MAP = JSON.stringify({ [HEADER_TENANT]: 'Demo Programme' });
    expect((appConfig() as any).tenantMap).toEqual({ [HEADER_TENANT]: 'Demo Programme' });
  });

  it('rejects a TENANT_MAP that is not a JSON object', () => {
    expect(() => parseTenantMap('not json')).toThrow(/TENANT_MAP must be a JSON object/);
    expect(() => parseTenantMap('["a"]')).toThrow(/TENANT_MAP must be a JSON object/);
  });
});

describe('Excel import tenant check (original behaviour kept)', () => {
  const SCP = 'ef99949b-7f3a-4a5f-806a-e67e683e38f3';
  const baseInfo = { SurveyName: 'Feedback', Context: 'self' };

  it('accepts the kept SCP tenant by name, including the "Second Chance" alias', async () => {
    const service = excelService(DEFAULT_TENANT_MAP);
    for (const name of ['Second Chance Program', 'second chance']) {
      const buffer = await buildWorkbook({ ...baseInfo, 'Tenant name': name });
      const result = await service.parseAndValidate(buffer, SCP);
      expect(result.info.tenantId).toBe(SCP);
    }
  });

  it('rejects a sheet whose tenant is not the tenantid header (wrong programme)', async () => {
    const service = excelService(DEFAULT_TENANT_MAP);
    const buffer = await buildWorkbook({ ...baseInfo, 'Tenant name': 'Pratham' });
    const errors = await importErrors(service, buffer, SCP);
    expect(errors.some((e) => /does not match the active tenant/.test(e.message))).toBe(true);
  });

  it('still requires the "Tenant name" row', async () => {
    const service = excelService(DEFAULT_TENANT_MAP);
    const errors = await importErrors(service, await buildWorkbook(baseInfo), SCP);
    expect(errors.some((e) => e.field === 'Tenant name')).toBe(true);
  });

  it('rejects a tenant name that is not in the map', async () => {
    const service = excelService(DEFAULT_TENANT_MAP);
    const buffer = await buildWorkbook({ ...baseInfo, 'Tenant name': 'Camp to Club' });
    const errors = await importErrors(service, buffer, SCP);
    expect(errors.some((e) => /could not be resolved/.test(e.message))).toBe(true);
  });

  it('accepts a tenant added through TENANT_MAP', async () => {
    const service = excelService({ [HEADER_TENANT]: 'Demo Programme' });
    const buffer = await buildWorkbook({ ...baseInfo, 'Tenant name': 'Demo Programme' });
    const result = await service.parseAndValidate(buffer, HEADER_TENANT);
    expect(result.info.tenantId).toBe(HEADER_TENANT);
  });
});

describe('File upload without a response id', () => {
  it('passes undefined (stored as NULL), not an empty string', async () => {
    const uploadFile = jest.fn();
    const controller = new FileUploadController({ uploadFile } as any);
    await controller.uploadFile(
      {} as any,
      {} as any,
      HEADER_TENANT,
      '33333333-3333-4333-8333-333333333333',
      'user-1',
      { originalname: 'a.png' } as any,
      { fieldId: 'photo' } as UploadFileDto,
    );
    expect(uploadFile.mock.calls[0][1].responseId).toBeUndefined();
    expect(uploadFile.mock.calls[0][1].fieldId).toBe('photo');
  });
});

describe('fieldId cannot change the storage path', () => {
  const dtoErrors = async (fieldId: string) =>
    validate(plainToInstance(UploadFileDto, { fieldId }));

  it.each(['photo', 'q_1', 'Q1.2', '3f2b6c1e-0d4a-4c1b-9d7e-1a2b3c4d5e6f'])('accepts "%s"', async (id) => {
    expect(await dtoErrors(id)).toHaveLength(0);
  });

  it.each(['../../etc', 'a/b', '..', '.hidden', 'a b', ''])('rejects "%s"', async (id) => {
    expect((await dtoErrors(id)).length).toBeGreaterThan(0);
  });

  describe('StorageService (local)', () => {
    let dir: string;
    let storage: StorageService;

    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'survey-storage-'));
      const values: Record<string, any> = {
        'storage.provider': 'local',
        'storage.local.uploadPath': dir,
        'storage.limits.image.maxSize': 1024 * 1024,
        'storage.limits.image.allowedMimeTypes': ['image/png'],
      };
      storage = new StorageService({ get: (k: string) => values[k] } as any);
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    const file = (originalname: string) =>
      ({ originalname, mimetype: 'image/png', size: 4, buffer: Buffer.from('test') }) as any;

    it('rejects a fieldId with path characters and writes nothing', async () => {
      await expect(
        storage.uploadFile({ tenantId: HEADER_TENANT, surveyId: 's1', fieldId: '../../escape', file: file('a.png') }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(fs.readdirSync(dir)).toHaveLength(0);
    });

    it('keeps the file inside the upload folder and cleans the extension', async () => {
      const info = await storage.uploadFile({
        tenantId: HEADER_TENANT,
        surveyId: 's1',
        fieldId: 'photo',
        file: file('x.p/n"g'),
      });
      expect(info.filePath.startsWith(`${HEADER_TENANT}/surveys/s1/photo/`)).toBe(true);
      expect(info.storedFilename).toMatch(/^[0-9a-f-]+(\.[A-Za-z0-9.]*)?$/);
      expect(fs.existsSync(path.join(dir, info.filePath))).toBe(true);
    });
  });
});

describe('Survey list sortBy', () => {
  function setup() {
    const queryBuilder: any = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const service = new SurveyService(
      { createQueryBuilder: jest.fn().mockReturnValue(queryBuilder) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { log: jest.fn(), error: jest.fn() } as any,
      {} as any,
      {} as any,
    );
    const response: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    return { service, queryBuilder, response };
  }

  it('sorts by a known column', async () => {
    const { service, queryBuilder, response } = setup();
    await service.findAll({} as any, HEADER_TENANT, { sortBy: 'surveyTitle', sortOrder: 'ASC' } as PaginationDto, response);
    expect(queryBuilder.orderBy).toHaveBeenCalledWith('survey.surveyTitle', 'ASC');
    expect(response.status).toHaveBeenCalledWith(200);
  });

  it('returns 400 for an unknown column and never builds the ORDER BY', async () => {
    const { service, queryBuilder, response } = setup();
    await service.findAll({} as any, HEADER_TENANT, { sortBy: 'createdAt; DROP TABLE x' } as PaginationDto, response);
    expect(response.status).toHaveBeenCalledWith(400);
    expect(queryBuilder.orderBy).not.toHaveBeenCalled();
  });
});

describe('Survey list targetRoles filter', () => {
  it('uses jsonb_exists_any (the old "??|" operator does not exist in PostgreSQL)', async () => {
    const andWhere = jest.fn().mockReturnThis();
    const queryBuilder: any = {
      where: jest.fn().mockReturnThis(),
      andWhere,
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const service = new SurveyService(
      { createQueryBuilder: jest.fn().mockReturnValue(queryBuilder) } as any,
      {} as any, {} as any, {} as any, {} as any,
      { log: jest.fn(), error: jest.fn() } as any,
      {} as any, {} as any,
    );
    const response: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await service.findAll({} as any, HEADER_TENANT, { filters: { targetRoles: ['teacher'] } } as PaginationDto, response);
    const [sql, params] = andWhere.mock.calls[0];
    expect(sql).toContain('jsonb_exists_any(survey."targetRoles", ARRAY[:...targetRoles]::text[])');
    expect(sql).not.toContain('??|');
    expect(params).toEqual({ targetRoles: ['teacher'] });
  });
});

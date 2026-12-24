import { registerAs } from '@nestjs/config';

// Tenants the Excel import accepts in the "Tenant name" row (tenantId -> name).
// The import checks that the sheet's tenant name matches the tenantid header,
// so a sheet cannot be imported into the wrong programme. These are the
// tenants kept in the Aurora user service (parent tenant and its SCP
// sub-tenant). Set TENANT_MAP to add or replace tenants without a code change.
export const DEFAULT_TENANT_MAP: Record<string, string> = {
  'e39447df-069d-4ccf-b92c-576f70b350f3': 'Pratham',
  'ef99949b-7f3a-4a5f-806a-e67e683e38f3': 'Second Chance Program',
};

export function parseTenantMap(raw?: string): Record<string, string> {
  if (!raw?.trim()) return DEFAULT_TENANT_MAP;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // fall through
  }
  throw new Error('TENANT_MAP must be a JSON object, e.g. {"<tenantId>":"<tenant name>"}');
}

export default registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  apiPrefix: process.env.API_PREFIX || 'api/v1',
  corsOrigins: (() => {
    if (!process.env.CORS_ORIGINS?.trim()) return true; // true = reflect any origin
    const list = process.env.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    return list.length > 0 ? list : true;
  })(),
  throttleTtl: parseInt(process.env.THROTTLE_TTL || '60000', 10),
  throttleLimit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
  // tenantId -> tenantName (used by Excel import reverse lookup)
  tenantMap: parseTenantMap(process.env.TENANT_MAP),
}));

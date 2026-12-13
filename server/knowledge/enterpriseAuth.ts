import fs from 'node:fs';
import { AuthClient, GoogleAuth } from 'google-auth-library';

export type EnterpriseAuthMethod =
  | 'runtime_adc'
  | 'service_account_json'
  | 'temporary_oauth_token'
  | 'none';

export interface AcquiredEnterpriseToken {
  token: string;
  method: EnterpriseAuthMethod;
  detail: string;
  expiresAtMs: number | null;
  autoRefreshable: boolean;
}

export interface AdcAuthClientLike {
  credentials?: {
    access_token?: string | null;
    expiry_date?: number | null;
  };
  getAccessToken(): Promise<{ token?: string | null }>;
}

export interface EnterpriseAuthManagerOptions {
  /** Optional custom ADC client factory for deterministic unit testing. */
  adcClientFactory?: () => Promise<AdcAuthClientLike>;
  /** Maximum time to wait for ADC metadata/token acquisition before falling back. */
  adcTimeoutMs?: number;
}

const CLOUD_PLATFORM_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const DEFAULT_ADC_TIMEOUT_MS = 3_000;
const REFRESH_SKEW_MS = 60_000;

function isProductionRuntime(): boolean {
  return (process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
}

function isCloudRunRuntime(): boolean {
  return Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
}

function hasValidOptionalKeyFile(): boolean {
  const gacPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (!gacPath) return false;
  try {
    return fs.existsSync(gacPath);
  } catch {
    return false;
  }
}

function readSanitizedTemporaryToken(): string | null {
  // Temporary development fallback only — strictly ignored in production.
  if (isProductionRuntime()) {
    return null;
  }
  const raw = process.env.GEMINI_ENTERPRISE_ACCESS_TOKEN;
  if (!raw) return null;
  // Strip accidental line wraps or whitespace without ever logging the token
  const compact = raw.replace(/\s+/g, '').trim();
  if (!compact || compact.length < 16 || compact === 'MY_ACCESS_TOKEN') {
    return null;
  }
  return compact;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('ADC token acquisition timed out')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Manages Google Cloud OAuth2 access tokens for Discovery Engine using the
 * official `google-auth-library` with automatic credential acquisition and refresh.
 *
 * Authentication precedence:
 * 1. Application Default Credentials (ADC) via `GoogleAuth` (`google-auth-library`):
 *    - On Cloud Run / GCE / GKE, uses the attached runtime service account keylessly
 *      (no `GOOGLE_APPLICATION_CREDENTIALS` key file or secret required) with automatic
 *      short-lived token refresh.
 *    - Locally, supports optional `GOOGLE_APPLICATION_CREDENTIALS` or `gcloud auth
 *      application-default login` with automatic refresh.
 * 2. Temporary Development Fallback (`GEMINI_ENTERPRISE_ACCESS_TOKEN`):
 *    - Used ONLY in non-production environments when ADC is unavailable.
 *    - Automatically ignored when `NODE_ENV=production`.
 *
 * Never logs, prints, or returns raw tokens, private keys, or credential paths.
 */
export class EnterpriseAuthManager {
  private readonly adcClientFactory?: () => Promise<AdcAuthClientLike>;
  private readonly adcTimeoutMs: number;
  private googleAuth: GoogleAuth | null = null;
  private adcClient: AdcAuthClientLike | null = null;
  private cachedToken: AcquiredEnterpriseToken | null = null;
  private lastAdcMethod: 'runtime_adc' | 'service_account_json' | null = null;
  private tempTokenMarkedExpired = false;

  constructor(options?: EnterpriseAuthManagerOptions) {
    this.adcClientFactory = options?.adcClientFactory;
    this.adcTimeoutMs = options?.adcTimeoutMs ?? DEFAULT_ADC_TIMEOUT_MS;
  }

  public invalidateCurrentToken(reason: 'expired' | 'reset'): void {
    if (this.cachedToken?.method === 'temporary_oauth_token' && reason === 'expired') {
      this.tempTokenMarkedExpired = true;
    }
    if (this.adcClient?.credentials) {
      this.adcClient.credentials.access_token = undefined;
      this.adcClient.credentials.expiry_date = undefined;
    }
    if (reason === 'reset') {
      this.adcClient = null;
      this.googleAuth = null;
      this.tempTokenMarkedExpired = false;
    }
    this.cachedToken = null;
  }

  public getAuthStatusSummary(): {
    method: EnterpriseAuthMethod;
    detail: string;
    autoRefreshable: boolean;
    temporaryTokenExpired: boolean;
  } {
    if (this.cachedToken?.method === 'runtime_adc' || this.lastAdcMethod === 'runtime_adc') {
      return {
        method: 'runtime_adc',
        detail:
          'Keyless Application Default Credentials (Cloud Run / GCP runtime service account via google-auth-library) with automatic token refresh.',
        autoRefreshable: true,
        temporaryTokenExpired: false,
      };
    }

    if (
      this.cachedToken?.method === 'service_account_json' ||
      this.lastAdcMethod === 'service_account_json' ||
      hasValidOptionalKeyFile()
    ) {
      return {
        method: 'service_account_json',
        detail:
          'Application Default Credentials via optional GOOGLE_APPLICATION_CREDENTIALS (google-auth-library) with automatic token refresh.',
        autoRefreshable: true,
        temporaryTokenExpired: false,
      };
    }

    if (isCloudRunRuntime()) {
      return {
        method: 'runtime_adc',
        detail:
          'Keyless Cloud Run runtime service account ADC (google-auth-library) ready with automatic token refresh.',
        autoRefreshable: true,
        temporaryTokenExpired: false,
      };
    }

    const tempToken = readSanitizedTemporaryToken();
    if (tempToken && !this.tempTokenMarkedExpired) {
      return {
        method: 'temporary_oauth_token',
        detail:
          'Temporary development fallback token (GEMINI_ENTERPRISE_ACCESS_TOKEN, non-production only). Production uses keyless Cloud Run ADC.',
        autoRefreshable: false,
        temporaryTokenExpired: false,
      };
    }

    if (tempToken && this.tempTokenMarkedExpired) {
      return {
        method: 'temporary_oauth_token',
        detail:
          'Temporary development fallback token expired or rejected (HTTP 401). Attach a Cloud Run runtime service account (keyless ADC) for automatic refresh.',
        autoRefreshable: false,
        temporaryTokenExpired: true,
      };
    }

    return {
      method: 'none',
      detail:
        'Application Default Credentials (google-auth-library) will be acquired automatically on Cloud Run; local SQLite fallback remains ready.',
      autoRefreshable: false,
      temporaryTokenExpired: false,
    };
  }

  public async getAccessToken(options?: {
    forceRefresh?: boolean;
    skipTemporaryToken?: boolean;
  }): Promise<AcquiredEnterpriseToken | null> {
    const now = Date.now();
    if (
      !options?.forceRefresh &&
      this.cachedToken &&
      (!options?.skipTemporaryToken || this.cachedToken.method !== 'temporary_oauth_token') &&
      (this.cachedToken.expiresAtMs === null || this.cachedToken.expiresAtMs - REFRESH_SKEW_MS > now)
    ) {
      return this.cachedToken;
    }

    // 1. Official google-auth-library Application Default Credentials (keyless Cloud Run ADC first;
    //    optional GOOGLE_APPLICATION_CREDENTIALS or gcloud ADC supported automatically).
    const adcToken = await this.acquireAdcToken(Boolean(options?.forceRefresh));
    if (adcToken) {
      this.cachedToken = adcToken;
      return adcToken;
    }

    // 2. Temporary development fallback token ONLY (ignored in production and if already expired).
    const tempToken = readSanitizedTemporaryToken();
    if (tempToken && !this.tempTokenMarkedExpired && !options?.skipTemporaryToken) {
      const acquired: AcquiredEnterpriseToken = {
        token: tempToken,
        method: 'temporary_oauth_token',
        detail:
          'Temporary development fallback token (GEMINI_ENTERPRISE_ACCESS_TOKEN, non-production only; expires ~1 hour).',
        expiresAtMs: null,
        autoRefreshable: false,
      };
      this.cachedToken = acquired;
      return acquired;
    }

    return null;
  }

  private async getOrCreateAdcClient(forceRefresh: boolean): Promise<AdcAuthClientLike> {
    if (forceRefresh) {
      if (this.adcClient?.credentials) {
        this.adcClient.credentials.access_token = undefined;
        this.adcClient.credentials.expiry_date = undefined;
      }
      if (!this.adcClientFactory) {
        this.adcClient = null;
        this.googleAuth = null;
      }
    }

    if (this.adcClient) {
      return this.adcClient;
    }

    if (this.adcClientFactory) {
      const client = await withTimeout(this.adcClientFactory(), this.adcTimeoutMs);
      this.adcClient = client;
      return client;
    }

    // Ensure an empty or non-existent optional GOOGLE_APPLICATION_CREDENTIALS never breaks keyless ADC
    const rawGac = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    const shouldTemporarilyOmitGac =
      rawGac !== undefined && (!rawGac.trim() || !hasValidOptionalKeyFile());
    if (shouldTemporarilyOmitGac) {
      delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    }

    try {
      if (!this.googleAuth) {
        this.googleAuth = new GoogleAuth({
          scopes: [CLOUD_PLATFORM_SCOPE],
        });
      }

      const client: AuthClient = await withTimeout(
        this.googleAuth.getClient(),
        this.adcTimeoutMs
      );
      this.adcClient = client;
      return client;
    } finally {
      if (shouldTemporarilyOmitGac && rawGac && rawGac.trim()) {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = rawGac;
      }
    }
  }

  private async acquireAdcToken(forceRefresh: boolean): Promise<AcquiredEnterpriseToken | null> {
    try {
      const client = await this.getOrCreateAdcClient(forceRefresh);
      if (forceRefresh && client.credentials) {
        client.credentials.access_token = undefined;
        client.credentials.expiry_date = undefined;
      }

      const tokenResponse = await withTimeout(client.getAccessToken(), this.adcTimeoutMs);
      const token = typeof tokenResponse?.token === 'string' ? tokenResponse.token.trim() : '';
      if (!token) {
        return null;
      }

      const method: 'runtime_adc' | 'service_account_json' = hasValidOptionalKeyFile()
        ? 'service_account_json'
        : 'runtime_adc';
      this.lastAdcMethod = method;

      const expiryDate =
        typeof client.credentials?.expiry_date === 'number' &&
        Number.isFinite(client.credentials.expiry_date)
          ? client.credentials.expiry_date
          : Date.now() + 45 * 60_000;

      return {
        token,
        method,
        detail:
          method === 'service_account_json'
            ? 'Application Default Credentials via optional GOOGLE_APPLICATION_CREDENTIALS (google-auth-library) with automatic token refresh.'
            : 'Keyless Application Default Credentials (Cloud Run / GCP runtime service account via google-auth-library) with automatic token refresh.',
        expiresAtMs: expiryDate,
        autoRefreshable: true,
      };
    } catch {
      return null;
    }
  }
}

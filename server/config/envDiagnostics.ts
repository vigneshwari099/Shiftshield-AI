import { EnvValidationEntry } from '../../src/shared/types';
import { getConfiguredApiKey, getGeminiLiveStatus } from '../ai/geminiProvider';

const PLACEHOLDER_VALUES = new Set(['MY_GEMINI_API_KEY', 'MY_APP_URL', '']);

export function readCleanEnv(name: string): string | null {
  const raw = process.env[name];
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Validates server environment configuration safely without ever printing,
 * logging, or returning secret values (API keys or OAuth access tokens).
 */
export function getEnvironmentValidationReport(): EnvValidationEntry[] {
  const provider = (readCleanEnv('GEMINI_PROVIDER') || 'developer').toLowerCase();
  const isVertex = provider === 'vertex';
  const liveStatus = getGeminiLiveStatus();

  const geminiKey = getConfiguredApiKey();
  const rawLiveModel = readCleanEnv('GEMINI_LIVE_MODEL');
  const gcpProject = readCleanEnv('GOOGLE_CLOUD_PROJECT');
  const gcpLocation = readCleanEnv('GOOGLE_CLOUD_LOCATION');
  const entProject = readCleanEnv('GEMINI_ENTERPRISE_PROJECT_ID');
  const entDatastore = readCleanEnv('GEMINI_ENTERPRISE_DATASTORE_ID');
  const entLocation = readCleanEnv('GEMINI_ENTERPRISE_LOCATION');
  const entToken = readCleanEnv('GEMINI_ENTERPRISE_ACCESS_TOKEN');
  const gacPath = readCleanEnv('GOOGLE_APPLICATION_CREDENTIALS');
  const port = readCleanEnv('PORT');
  const nodeEnv = readCleanEnv('NODE_ENV');
  const dbPath = readCleanEnv('DB_PATH');
  const appUrl = readCleanEnv('APP_URL');

  return [
    {
      name: 'GEMINI_API_KEY',
      configured: Boolean(geminiKey),
      isSecret: true,
      requiredFor: 'Gemini Developer API (Live & Text)',
      status: geminiKey ? 'configured' : isVertex ? 'optional_unset' : 'missing_required',
      detail: geminiKey
        ? 'Configured on server (value redacted; never exposed to browser).'
        : isVertex
          ? 'Not set (optional when GEMINI_PROVIDER=vertex).'
          : 'Not configured; running in Key-Free / Manual Text Fallback mode.',
    },
    {
      name: 'GEMINI_PROVIDER',
      configured: Boolean(readCleanEnv('GEMINI_PROVIDER')),
      isSecret: false,
      requiredFor: 'Live API provider routing (developer | vertex)',
      status: 'configured',
      detail: `Effective provider: ${provider} (${readCleanEnv('GEMINI_PROVIDER') ? 'explicitly set' : 'defaulted to developer'}).`,
    },
    {
      name: 'GEMINI_LIVE_MODEL',
      configured: Boolean(rawLiveModel),
      isSecret: false,
      requiredFor: 'Gemini Live native audio model ID',
      status: liveStatus.normalizationNotice ? 'normalized' : 'configured',
      detail: liveStatus.normalizationNotice
        ? liveStatus.normalizationNotice
        : `Active validated model: ${liveStatus.model} (${rawLiveModel ? 'configured' : 'default'}).`,
    },
    {
      name: 'GOOGLE_CLOUD_PROJECT',
      configured: Boolean(gcpProject),
      isSecret: false,
      requiredFor: 'Vertex AI Live (only required when GEMINI_PROVIDER=vertex)',
      status: gcpProject ? 'configured' : isVertex ? 'missing_required' : 'optional_unset',
      detail: gcpProject
        ? `Set to ${gcpProject}.`
        : isVertex
          ? 'Required when GEMINI_PROVIDER=vertex.'
          : 'Not set (optional when using Gemini Developer API).',
    },
    {
      name: 'GOOGLE_CLOUD_LOCATION',
      configured: Boolean(gcpLocation),
      isSecret: false,
      requiredFor: 'Vertex AI region (only required when GEMINI_PROVIDER=vertex)',
      status: gcpLocation ? 'configured' : 'optional_unset',
      detail: gcpLocation ? `Set to ${gcpLocation}.` : 'Not set (defaults to us-central1 for Vertex AI).',
    },
    {
      name: 'GEMINI_ENTERPRISE_PROJECT_ID',
      configured: Boolean(entProject),
      isSecret: false,
      requiredFor: 'Optional Discovery Engine Data Store retrieval',
      status: entProject ? 'configured' : 'optional_unset',
      detail: entProject
        ? `Set to ${entProject}.`
        : 'Not set (optional; local SQLite knowledge repository remains active).',
    },
    {
      name: 'GEMINI_ENTERPRISE_DATASTORE_ID',
      configured: Boolean(entDatastore),
      isSecret: false,
      requiredFor: 'Optional Discovery Engine Data Store retrieval',
      status: entDatastore ? 'configured' : 'optional_unset',
      detail: entDatastore
        ? `Set to ${entDatastore}.`
        : 'Not set (optional; local SQLite knowledge repository remains active).',
    },
    {
      name: 'GEMINI_ENTERPRISE_LOCATION',
      configured: Boolean(entLocation),
      isSecret: false,
      requiredFor: 'Optional Discovery Engine Data Store location',
      status: entLocation ? 'configured' : 'optional_unset',
      detail: entLocation ? `Set to ${entLocation}.` : 'Not set (defaults to global).',
    },
    {
      name: 'GEMINI_ENTERPRISE_ACCESS_TOKEN',
      configured: Boolean(entToken),
      isSecret: true,
      requiredFor: 'Temporary development fallback only (ignored in production)',
      status: entToken ? 'configured' : 'optional_unset',
      detail: entToken
        ? (nodeEnv || '').toLowerCase() === 'production'
          ? 'Set but ignored in production (value redacted). Production uses keyless Cloud Run Application Default Credentials.'
          : 'Configured as temporary development fallback only (value redacted; used only when ADC is unavailable).'
        : 'Not set (recommended — keyless Cloud Run Application Default Credentials with automatic refresh is used by default).',
    },
    {
      name: 'GOOGLE_APPLICATION_CREDENTIALS',
      configured: Boolean(gacPath),
      isSecret: false,
      requiredFor: 'Optional local override only (not required on Cloud Run)',
      status: gacPath ? 'configured' : 'optional_unset',
      detail: gacPath
        ? 'Optional local credential path configured (path redacted; keyless Cloud Run ADC is preferred in production).'
        : 'Not set (optional — keyless Cloud Run runtime service account ADC via google-auth-library is used automatically).',
    },
    {
      name: 'PORT',
      configured: Boolean(port),
      isSecret: false,
      requiredFor: 'HTTP & WebSocket server port',
      status: 'configured',
      detail: `Listening port: ${port || '3000 (default)'}.`,
    },
    {
      name: 'NODE_ENV',
      configured: Boolean(nodeEnv),
      isSecret: false,
      requiredFor: 'Server runtime mode',
      status: 'configured',
      detail: `Runtime environment: ${nodeEnv || 'development (default)'}.`,
    },
    {
      name: 'DB_PATH',
      configured: Boolean(dbPath),
      isSecret: false,
      requiredFor: 'Local SQLite database path (optional)',
      status: dbPath ? 'configured' : 'optional_unset',
      detail: dbPath
        ? `Configured custom path (${dbPath}).`
        : 'Not set (defaults safely to ./data/shiftshield.db).',
    },
    {
      name: 'APP_URL',
      configured: Boolean(appUrl),
      isSecret: false,
      requiredFor: 'Public application base URL',
      status: appUrl ? 'configured' : 'optional_unset',
      detail: appUrl ? `Configured (${appUrl}).` : 'Not set (defaults to request host).',
    },
    {
      name: 'SESSION_SECRET',
      configured: Boolean(readCleanEnv('SESSION_SECRET')),
      isSecret: true,
      requiredFor: 'HMAC-SHA256 session signing (mandatory >= 32 chars in production)',
      status: readCleanEnv('SESSION_SECRET')
        ? 'configured'
        : (nodeEnv || '').toLowerCase() === 'production'
          ? 'missing_required'
          : 'optional_unset',
      detail: readCleanEnv('SESSION_SECRET')
        ? 'Configured on server (value redacted; never exposed to browser).'
        : 'Not set (ephemeral random secret used in non-production; mandatory in production).',
    },
    {
      name: 'ADMIN_BOOTSTRAP_EMAIL',
      configured: Boolean(readCleanEnv('ADMIN_BOOTSTRAP_EMAIL')),
      isSecret: false,
      requiredFor: 'First-run production Administrator bootstrap',
      status: readCleanEnv('ADMIN_BOOTSTRAP_EMAIL') ? 'configured' : 'optional_unset',
      detail: readCleanEnv('ADMIN_BOOTSTRAP_EMAIL')
        ? 'Configured for server-side initial Administrator creation.'
        : 'Not set (optional once an Administrator account exists).',
    },
    {
      name: 'ADMIN_BOOTSTRAP_PASSWORD',
      configured: Boolean(readCleanEnv('ADMIN_BOOTSTRAP_PASSWORD')),
      isSecret: true,
      requiredFor: 'First-run production Administrator bootstrap',
      status: readCleanEnv('ADMIN_BOOTSTRAP_PASSWORD') ? 'configured' : 'optional_unset',
      detail: readCleanEnv('ADMIN_BOOTSTRAP_PASSWORD')
        ? 'Configured on server (value redacted; never overwrites an existing Administrator).'
        : 'Not set (required on fresh production containers when no live Administrator exists).',
    },
  ];
}

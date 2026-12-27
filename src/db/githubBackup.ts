import * as SecureStore from 'expo-secure-store';
import {
  buildBackupPayload,
  parseAndValidateBackup,
  recordLastBackupAt,
  type BackupSummary,
  type VoltBackupPayload,
} from './backup';

export const GITHUB_GIST_FILENAME = 'volt-precision-backup.json' as const;
export const GITHUB_API_BASE = 'https://api.github.com' as const;
export const GITHUB_REQUEST_TIMEOUT_MS = 15_000;

const SECURE_KEY_TOKEN = 'volt_github_backup_token';
const SECURE_KEY_GIST_ID = 'volt_github_backup_gist_id';
const SECURE_KEY_AUTO_BACKUP = 'volt_github_auto_backup';
const SECURE_KEY_LAST_ERROR = 'volt_github_last_backup_error';

let inFlightUpload: Promise<UploadGistResult> | null = null;

export interface GitHubBackupConfig {
  token: string;
  gistId: string;
  autoBackupEnabled: boolean;
  lastBackupError: string | null;
}

export interface UploadGistResult {
  gistId: string;
  exportedAt: number;
  created: boolean;
}

export interface FetchGistResult {
  gistId: string;
  payload: VoltBackupPayload;
  summary: BackupSummary;
}

interface GitHubGistFile {
  filename?: string;
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

interface GitHubGistResponse {
  id?: string;
  files?: Record<string, GitHubGistFile | undefined>;
}

/**
 * Carrega Token, Gist ID e preferência de backup automático salvos no dispositivo.
 */
export async function loadGitHubBackupConfig(): Promise<GitHubBackupConfig> {
  const [token, gistId, autoBackupRaw, lastErrorRaw] = await Promise.all([
    SecureStore.getItemAsync(SECURE_KEY_TOKEN),
    SecureStore.getItemAsync(SECURE_KEY_GIST_ID),
    SecureStore.getItemAsync(SECURE_KEY_AUTO_BACKUP),
    SecureStore.getItemAsync(SECURE_KEY_LAST_ERROR),
  ]);
  return {
    token: token ?? '',
    gistId: gistId ?? '',
    autoBackupEnabled: autoBackupRaw !== '0',
    lastBackupError: lastErrorRaw || null,
  };
}

/**
 * Salva ou limpa o último erro de backup automático.
 */
export async function setLastGitHubBackupError(error: string | null): Promise<void> {
  const trimmed = error?.trim();
  if (trimmed) {
    await SecureStore.setItemAsync(SECURE_KEY_LAST_ERROR, trimmed);
  } else {
    await SecureStore.deleteItemAsync(SECURE_KEY_LAST_ERROR);
  }
}

/**
 * Salva ou remove Token, Gist ID e preferência de backup automático no SecureStore.
 */
export async function saveGitHubBackupConfig(
  config: Partial<GitHubBackupConfig>
): Promise<void> {
  if (config.token !== undefined) {
    const trimmed = config.token.trim();
    if (trimmed) {
      await SecureStore.setItemAsync(SECURE_KEY_TOKEN, trimmed);
    } else {
      await SecureStore.deleteItemAsync(SECURE_KEY_TOKEN);
    }
  }

  if (config.gistId !== undefined) {
    const trimmed = config.gistId.trim();
    if (trimmed) {
      await SecureStore.setItemAsync(SECURE_KEY_GIST_ID, trimmed);
    } else {
      await SecureStore.deleteItemAsync(SECURE_KEY_GIST_ID);
    }
  }

  if (config.autoBackupEnabled !== undefined) {
    await SecureStore.setItemAsync(
      SECURE_KEY_AUTO_BACKUP,
      config.autoBackupEnabled ? '1' : '0'
    );
  }
}

/**
 * Indica se o banco local está vazio (sem treinos e sem sessões registradas).
 * Usado para evitar sobrescrita acidental de um backup remoto ao trocar de aparelho.
 */
export function isBackupPayloadEmpty(payload: VoltBackupPayload): boolean {
  return payload.data.workouts.length === 0 && payload.data.sessions.length === 0;
}

/**
 * Executa fetch com timeout via AbortController para evitar travamentos em rede móvel.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = GITHUB_REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      const timeoutSeconds = Math.max(1, Math.round(timeoutMs / 1000));
      throw new Error(
        `Tempo limite excedido (${timeoutSeconds}s). Verifique sua conexão e tente novamente.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function buildGitHubHeaders(token: string, hasJsonBody: boolean = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function assertGitHubResponseOk(res: Response): void {
  if (res.ok) return;
  if (res.status === 401) {
    throw new Error('Token do GitHub inválido ou expirado.');
  }
  if (res.status === 429) {
    throw new Error(
      'Limite de requisições do GitHub excedido. Aguarde alguns instantes e tente novamente.'
    );
  }
  if (res.status === 403) {
    const remaining = res.headers?.get('x-ratelimit-remaining');
    const retryAfter = res.headers?.get('retry-after');
    if (remaining === '0' || Boolean(retryAfter)) {
      throw new Error(
        'Limite de requisições do GitHub excedido. Aguarde alguns instantes e tente novamente.'
      );
    }
    throw new Error(
      'Sem permissão para acessar Gists. Gere um Token Classic com o escopo "gist".'
    );
  }
  if (res.status === 404) {
    throw new Error('Gist de backup não encontrado no GitHub.');
  }
  throw new Error(`Erro ao comunicar com o GitHub (HTTP ${res.status}).`);
}

function normalizeTokenOrThrow(token: string): string {
  const clean = token.trim();
  if (!clean) {
    throw new Error('Informe o Personal Access Token (Classic) do GitHub.');
  }
  if (!/^[\x21-\x7E]+$/.test(clean)) {
    throw new Error(
      'Token inválido: cole apenas o token do GitHub (ex.: ghp_...), sem espaços ou acentos.'
    );
  }
  return clean;
}

/**
 * Procura automaticamente nos Gists do usuário o backup do Volt Precision.
 */
export async function findExistingBackupGistId(
  token: string,
  timeoutMs: number = GITHUB_REQUEST_TIMEOUT_MS
): Promise<string | null> {
  const cleanToken = normalizeTokenOrThrow(token);
  const perPage = 100;

  for (let page = 1; ; page++) {
    const res = await fetchWithTimeout(
      `${GITHUB_API_BASE}/gists?per_page=${perPage}&page=${page}`,
      {
        method: 'GET',
        headers: buildGitHubHeaders(cleanToken),
      },
      timeoutMs
    );
    assertGitHubResponseOk(res);

    const gists = (await res.json()) as GitHubGistResponse[];
    if (!Array.isArray(gists) || gists.length === 0) return null;

    const match = gists.find((g) => Boolean(g?.files?.[GITHUB_GIST_FILENAME]));
    if (match?.id) return match.id;

    if (gists.length < perPage) return null;
  }
}

/**
 * Envia o backup para um Gist privado do GitHub (sobrescrevendo o arquivo existente).
 * Usa single-flight lock para evitar dois uploads simultâneos.
 */
export async function uploadBackupToGist(options: {
  token: string;
  gistId?: string | null;
  payload?: VoltBackupPayload;
  timeoutMs?: number;
}): Promise<UploadGistResult> {
  if (inFlightUpload) {
    return inFlightUpload;
  }

  const run = async (): Promise<UploadGistResult> => {
    const cleanToken = normalizeTokenOrThrow(options.token);
    const timeoutMs = options.timeoutMs ?? GITHUB_REQUEST_TIMEOUT_MS;
    const payload = options.payload ?? buildBackupPayload();

    let targetGistId = options.gistId?.trim() || null;
    if (!targetGistId) {
      targetGistId = await findExistingBackupGistId(cleanToken, timeoutMs);
    }

    const isUpdate = Boolean(targetGistId);
    const url = isUpdate
      ? `${GITHUB_API_BASE}/gists/${targetGistId}`
      : `${GITHUB_API_BASE}/gists`;

    const body = isUpdate
      ? {
          files: {
            [GITHUB_GIST_FILENAME]: {
              content: JSON.stringify(payload, null, 2),
            },
          },
        }
      : {
          description: 'Volt Precision — Backup de treinos',
          public: false,
          files: {
            [GITHUB_GIST_FILENAME]: {
              content: JSON.stringify(payload, null, 2),
            },
          },
        };

    const res = await fetchWithTimeout(
      url,
      {
        method: isUpdate ? 'PATCH' : 'POST',
        headers: buildGitHubHeaders(cleanToken, true),
        body: JSON.stringify(body),
      },
      timeoutMs
    );
    assertGitHubResponseOk(res);

    const data = (await res.json()) as GitHubGistResponse;
    const finalGistId = data?.id || targetGistId;
    if (!finalGistId) {
      throw new Error('O GitHub não retornou o identificador do Gist criado.');
    }

    await saveGitHubBackupConfig({ token: cleanToken, gistId: finalGistId });
    await setLastGitHubBackupError(null);
    await recordLastBackupAt(payload.exportedAt);

    return {
      gistId: finalGistId,
      exportedAt: payload.exportedAt,
      created: !isUpdate,
    };
  };

  inFlightUpload = run();
  try {
    return await inFlightUpload;
  } finally {
    inFlightUpload = null;
  }
}

/**
 * Baixa e valida o backup salvo no Gist privado do GitHub.
 */
export async function fetchBackupFromGist(options: {
  token: string;
  gistId?: string | null;
  timeoutMs?: number;
}): Promise<FetchGistResult> {
  const cleanToken = normalizeTokenOrThrow(options.token);
  const timeoutMs = options.timeoutMs ?? GITHUB_REQUEST_TIMEOUT_MS;

  let targetGistId = options.gistId?.trim() || null;
  if (!targetGistId) {
    targetGistId = await findExistingBackupGistId(cleanToken, timeoutMs);
  }

  if (!targetGistId) {
    throw new Error(
      'Nenhum backup encontrado neste GitHub. Salve um backup primeiro ou informe o Gist ID.'
    );
  }

  const res = await fetchWithTimeout(
    `${GITHUB_API_BASE}/gists/${targetGistId}`,
    {
      method: 'GET',
      headers: buildGitHubHeaders(cleanToken),
    },
    timeoutMs
  );
  assertGitHubResponseOk(res);

  const data = (await res.json()) as GitHubGistResponse;
  const file = data?.files?.[GITHUB_GIST_FILENAME];
  if (!file) {
    throw new Error(
      `O Gist selecionado não contém o arquivo ${GITHUB_GIST_FILENAME}.`
    );
  }

  let rawJson = file.content ?? '';
  if (file.truncated && file.raw_url) {
    const rawRes = await fetchWithTimeout(
      file.raw_url,
      {
        method: 'GET',
        headers: buildGitHubHeaders(cleanToken),
      },
      timeoutMs
    );
    assertGitHubResponseOk(rawRes);
    rawJson = await rawRes.text();
  }

  const validation = parseAndValidateBackup(rawJson);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  await saveGitHubBackupConfig({ token: cleanToken, gistId: targetGistId });

  return {
    gistId: targetGistId,
    payload: validation.payload,
    summary: validation.summary,
  };
}

/**
 * Dispara backup automático silencioso em segundo plano (ex.: ao concluir um treino).
 * Nunca lança exceção para não interromper o fluxo offline-first do usuário.
 */
export async function tryAutoBackupToGist(): Promise<boolean> {
  try {
    const { token, gistId, autoBackupEnabled } = await loadGitHubBackupConfig();
    if (!autoBackupEnabled || !token.trim()) {
      return false;
    }

    const payload = buildBackupPayload();
    if (isBackupPayloadEmpty(payload)) {
      return false;
    }

    await uploadBackupToGist({ token, gistId, payload });
    return true;
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : String(err);
    const message = rawMessage || 'Falha ao enviar o backup automático.';
    await setLastGitHubBackupError(message).catch(() => undefined);
    console.warn('Auto-backup GitHub falhou (offline ou erro de rede):', rawMessage);
    return false;
  }
}

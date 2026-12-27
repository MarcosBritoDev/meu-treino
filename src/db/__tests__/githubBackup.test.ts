import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { VoltBackupPayload } from '../backup';

const secureMemory = new Map<string, string>();
const mockRunSync = vi.fn();
const mockGetAllSync = vi.fn((_sql: string) => [] as any[]);
const mockSetLastBackupAt = vi.fn(async () => undefined);
const mockFetch = vi.fn();

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (key: string) => secureMemory.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    secureMemory.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    secureMemory.delete(key);
  }),
}));

vi.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  EncodingType: { UTF8: 'utf8' },
  writeAsStringAsync: vi.fn(async () => undefined),
}));

vi.mock('expo-sharing', () => ({
  isAvailableAsync: vi.fn(async () => true),
  shareAsync: vi.fn(async () => undefined),
}));

vi.mock('../client', () => ({
  getExpoDb: () => ({
    runSync: mockRunSync,
    getAllSync: (sql: string) => mockGetAllSync(sql),
    execSync: () => undefined,
  }),
  runInTransaction: (_db: unknown, fn: () => unknown) => fn(),
}));

vi.mock('../../store/useSettingsStore', () => ({
  useSettingsStore: {
    getState: () => ({
      setLastBackupAt: mockSetLastBackupAt,
      loadSettings: vi.fn(async () => undefined),
    }),
  },
}));

import {
  GITHUB_GIST_FILENAME,
  fetchBackupFromGist,
  fetchWithTimeout,
  findExistingBackupGistId,
  isBackupPayloadEmpty,
  loadGitHubBackupConfig,
  saveGitHubBackupConfig,
  tryAutoBackupToGist,
  uploadBackupToGist,
} from '../githubBackup';

function makePayload(overrides?: Partial<VoltBackupPayload['data']>): VoltBackupPayload {
  return {
    app: 'volt-precision',
    formatVersion: 1,
    exportedAt: 1_700_000_000_000,
    data: {
      settings: [{ id: 1, unit: 'kg' }],
      exercises: [{ id: 'ex-1', name: 'Supino Reto' }],
      groups: [],
      workouts: [{ id: 'wk-1', name: 'Treino A' }],
      workout_exercises: [],
      workout_exercise_sets: [],
      sessions: [{ id: 'ses-1', started_at: 1_700_000_000_000, status: 'completed' }],
      session_exercises: [],
      sets: [],
      cardio_logs: [],
      ...overrides,
    },
  };
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

describe('githubBackup', () => {
  beforeEach(() => {
    secureMemory.clear();
    mockRunSync.mockClear();
    mockGetAllSync.mockReset();
    mockGetAllSync.mockImplementation(() => []);
    mockSetLastBackupAt.mockClear();
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe('isBackupPayloadEmpty', () => {
    it('retorna true quando não há treinos nem sessões', () => {
      const empty = makePayload({ workouts: [], sessions: [] });
      expect(isBackupPayloadEmpty(empty)).toBe(true);
    });

    it('retorna false quando há ao menos um treino ou sessão', () => {
      expect(isBackupPayloadEmpty(makePayload({ sessions: [] }))).toBe(false);
      expect(isBackupPayloadEmpty(makePayload({ workouts: [] }))).toBe(false);
    });
  });

  describe('findExistingBackupGistId', () => {
    it('encontra o gist que contém volt-precision-backup.json', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse([
          { id: 'other-gist', files: { 'notes.txt': { filename: 'notes.txt' } } },
          {
            id: 'backup-gist-123',
            files: { [GITHUB_GIST_FILENAME]: { filename: GITHUB_GIST_FILENAME } },
          },
        ])
      );

      const id = await findExistingBackupGistId('ghp_testtoken');
      expect(id).toBe('backup-gist-123');
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('retorna null quando nenhum gist contém o arquivo de backup', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse([{ id: 'other', files: {} }]));
      const id = await findExistingBackupGistId('ghp_testtoken');
      expect(id).toBeNull();
    });

    it('pagina com per_page=100 e para assim que encontra o gist na página seguinte', async () => {
      const page1 = Array.from({ length: 100 }, (_, i) => ({
        id: `gist-${i}`,
        files: { 'notes.txt': { filename: 'notes.txt' } },
      }));
      const page2 = [
        { id: 'gist-100', files: {} },
        {
          id: 'backup-gist-page2',
          files: { [GITHUB_GIST_FILENAME]: { filename: GITHUB_GIST_FILENAME } },
        },
      ];

      mockFetch
        .mockResolvedValueOnce(jsonResponse(page1))
        .mockResolvedValueOnce(jsonResponse(page2));

      const id = await findExistingBackupGistId('ghp_testtoken');
      expect(id).toBe('backup-gist-page2');
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(mockFetch.mock.calls[0][0]).toContain('per_page=100');
      expect(mockFetch.mock.calls[0][0]).toContain('page=1');
      expect(mockFetch.mock.calls[1][0]).toContain('per_page=100');
      expect(mockFetch.mock.calls[1][0]).toContain('page=2');
    });

    it('para a paginação ao receber página vazia ou incompleta', async () => {
      const fullPage = Array.from({ length: 100 }, (_, i) => ({
        id: `gist-${i}`,
        files: {},
      }));

      mockFetch
        .mockResolvedValueOnce(jsonResponse(fullPage))
        .mockResolvedValueOnce(jsonResponse([]));

      const idEmpty = await findExistingBackupGistId('ghp_testtoken');
      expect(idEmpty).toBeNull();
      expect(mockFetch).toHaveBeenCalledTimes(2);

      mockFetch.mockReset();
      mockFetch
        .mockResolvedValueOnce(jsonResponse(fullPage))
        .mockResolvedValueOnce(jsonResponse([{ id: 'only-one', files: {} }]));

      const idIncomplete = await findExistingBackupGistId('ghp_testtoken');
      expect(idIncomplete).toBeNull();
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('uploadBackupToGist', () => {
    it('cria um novo gist privado (POST) quando não existe backup prévio', async () => {
      const payload = makePayload();
      mockFetch
        .mockResolvedValueOnce(jsonResponse([]))
        .mockResolvedValueOnce(jsonResponse({ id: 'new-gist-1' }, 201));

      const result = await uploadBackupToGist({
        token: 'ghp_abc',
        payload,
      });

      expect(result).toEqual({
        gistId: 'new-gist-1',
        exportedAt: payload.exportedAt,
        created: true,
      });

      const [, postInit] = mockFetch.mock.calls[1];
      expect(postInit.method).toBe('POST');
      const sentBody = JSON.parse(postInit.body as string);
      expect(sentBody.public).toBe(false);
      expect(sentBody.files[GITHUB_GIST_FILENAME].content).toContain('"volt-precision"');

      const cfg = await loadGitHubBackupConfig();
      expect(cfg).toEqual({
        token: 'ghp_abc',
        gistId: 'new-gist-1',
        autoBackupEnabled: true,
        lastBackupError: null,
      });
      expect(mockSetLastBackupAt).toHaveBeenCalledWith(payload.exportedAt);
    });

    it('atualiza o gist existente (PATCH) quando gistId já é conhecido', async () => {
      const payload = makePayload();
      mockFetch.mockResolvedValueOnce(jsonResponse({ id: 'existing-gist' }, 200));

      const result = await uploadBackupToGist({
        token: 'ghp_abc',
        gistId: 'existing-gist',
        payload,
      });

      expect(result.created).toBe(false);
      expect(result.gistId).toBe('existing-gist');
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][1].method).toBe('PATCH');
      expect(mockFetch.mock.calls[0][0]).toContain('/gists/existing-gist');
    });

    it('lança erro amigável para token inválido (401) e sem escopo gist (403)', async () => {
      const payload = makePayload();

      mockFetch.mockResolvedValueOnce(jsonResponse({ message: 'Bad credentials' }, 401));
      await expect(
        uploadBackupToGist({ token: 'ghp_bad', gistId: 'g1', payload })
      ).rejects.toThrow('Token do GitHub inválido ou expirado.');

      mockFetch.mockResolvedValueOnce(jsonResponse({ message: 'Forbidden' }, 403));
      await expect(
        uploadBackupToGist({ token: 'ghp_noscope', gistId: 'g1', payload })
      ).rejects.toThrow('Token Classic com o escopo "gist"');
    });

    it('distingue 403 por rate limit e 429 Too Many Requests de falta de escopo gist', async () => {
      const payload = makePayload();

      mockFetch.mockResolvedValueOnce(
        jsonResponse({ message: 'API rate limit exceeded' }, 403, {
          'X-RateLimit-Remaining': '0',
        })
      );
      await expect(
        uploadBackupToGist({ token: 'ghp_ok', gistId: 'g1', payload })
      ).rejects.toThrow(/limite de requisições/i);

      mockFetch.mockResolvedValueOnce(
        jsonResponse({ message: 'Secondary rate limit' }, 403, {
          'Retry-After': '60',
        })
      );
      await expect(
        uploadBackupToGist({ token: 'ghp_ok', gistId: 'g1', payload })
      ).rejects.toThrow(/limite de requisições/i);

      mockFetch.mockResolvedValueOnce(
        jsonResponse({ message: 'Too Many Requests' }, 429, {
          'Retry-After': '30',
        })
      );
      await expect(
        uploadBackupToGist({ token: 'ghp_ok', gistId: 'g1', payload })
      ).rejects.toThrow(/limite de requisições/i);
    });

    it('rejeita token com acentos ou espaços antes de chamar o fetch', async () => {
      const payload = makePayload();
      await expect(
        uploadBackupToGist({ token: 'token com acento é', gistId: 'g1', payload })
      ).rejects.toThrow('Token inválido');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('impede dois uploads simultâneos com single-flight lock', async () => {
      const payload = makePayload();
      let resolveFetch!: (res: Response) => void;
      mockFetch.mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          })
      );

      const p1 = uploadBackupToGist({ token: 'ghp_abc', gistId: 'g1', payload });
      const p2 = uploadBackupToGist({ token: 'ghp_abc', gistId: 'g1', payload });

      resolveFetch(jsonResponse({ id: 'g1' }, 200));
      const [r1, r2] = await Promise.all([p1, p2]);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(r1).toEqual(r2);
    });
  });

  describe('fetchBackupFromGist', () => {
    it('auto-descobre o gistId quando vazio e valida o payload baixado', async () => {
      const payload = makePayload();
      mockFetch
        .mockResolvedValueOnce(
          jsonResponse([
            {
              id: 'discovered-gist',
              files: { [GITHUB_GIST_FILENAME]: { filename: GITHUB_GIST_FILENAME } },
            },
          ])
        )
        .mockResolvedValueOnce(
          jsonResponse({
            id: 'discovered-gist',
            files: {
              [GITHUB_GIST_FILENAME]: {
                content: JSON.stringify(payload),
                truncated: false,
              },
            },
          })
        );

      const res = await fetchBackupFromGist({ token: 'ghp_abc' });

      expect(res.gistId).toBe('discovered-gist');
      expect(res.summary).toEqual({
        sessionsCount: 1,
        workoutsCount: 1,
        exercisesCount: 1,
        cardioLogsCount: 0,
      });

      const cfg = await loadGitHubBackupConfig();
      expect(cfg.gistId).toBe('discovered-gist');
    });

    it('busca raw_url quando o arquivo no gist vier truncado', async () => {
      const payload = makePayload();
      mockFetch
        .mockResolvedValueOnce(
          jsonResponse({
            id: 'big-gist',
            files: {
              [GITHUB_GIST_FILENAME]: {
                content: '',
                truncated: true,
                raw_url: 'https://gist.githubusercontent.com/raw/backup.json',
              },
            },
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify(payload), { status: 200 })
        );

      const res = await fetchBackupFromGist({
        token: 'ghp_abc',
        gistId: 'big-gist',
      });

      expect(res.gistId).toBe('big-gist');
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(mockFetch.mock.calls[1][0]).toBe(
        'https://gist.githubusercontent.com/raw/backup.json'
      );
    });
  });

  describe('fetchWithTimeout', () => {
    it('aborta e lança erro de timeout usando o valor real de timeoutMs', async () => {
      vi.useFakeTimers();

      mockFetch.mockImplementationOnce(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const err = new Error('The operation was aborted.');
              err.name = 'AbortError';
              reject(err);
            });
          })
      );

      const promise = fetchWithTimeout('https://api.github.com/gists', {}, 5_000);
      const assertion = expect(promise).rejects.toThrow('Tempo limite excedido (5s)');
      await vi.advanceTimersByTimeAsync(5_000);
      await assertion;
    });
  });

  describe('tryAutoBackupToGist', () => {
    it('retorna false sem chamar fetch quando não há token configurado', async () => {
      const ok = await tryAutoBackupToGist();
      expect(ok).toBe(false);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('retorna false quando autoBackupEnabled está desativado', async () => {
      await saveGitHubBackupConfig({
        token: 'ghp_abc',
        gistId: 'g1',
        autoBackupEnabled: false,
      });
      mockGetAllSync.mockImplementation((sql: string) =>
        sql.includes('FROM workouts') ? [{ id: 'wk-1', name: 'Treino A' }] : []
      );

      const ok = await tryAutoBackupToGist();
      expect(ok).toBe(false);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('envia backup em segundo plano quando habilitado e banco não vazio', async () => {
      await saveGitHubBackupConfig({
        token: 'ghp_abc',
        gistId: 'g1',
        autoBackupEnabled: true,
      });
      mockGetAllSync.mockImplementation((sql: string) =>
        sql.includes('FROM sessions') ? [{ id: 's-1', started_at: 1000 }] : []
      );
      mockFetch.mockResolvedValueOnce(jsonResponse({ id: 'g1' }, 200));

      const ok = await tryAutoBackupToGist();
      expect(ok).toBe(true);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][1].method).toBe('PATCH');
    });

    it('não lança exceção se falhar por falta de rede', async () => {
      await saveGitHubBackupConfig({
        token: 'ghp_abc',
        gistId: 'g1',
        autoBackupEnabled: true,
      });
      mockGetAllSync.mockImplementation((sql: string) =>
        sql.includes('FROM sessions') ? [{ id: 's-1', started_at: 1000 }] : []
      );
      const networkErr = new Error('Network request failed');
      mockFetch.mockRejectedValueOnce(networkErr);

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const ok = await tryAutoBackupToGist();
      expect(ok).toBe(false);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0][1]).toBe('Network request failed');
      expect(warnSpy.mock.calls[0][1]).not.toBe(networkErr);
      warnSpy.mockRestore();

      const cfgAfterFail = await loadGitHubBackupConfig();
      expect(cfgAfterFail.lastBackupError).toBe('Network request failed');

      mockFetch.mockResolvedValueOnce(jsonResponse({ id: 'g1' }, 200));
      const okRetry = await tryAutoBackupToGist();
      expect(okRetry).toBe(true);

      const cfgAfterSuccess = await loadGitHubBackupConfig();
      expect(cfgAfterSuccess.lastBackupError).toBeNull();
    });
  });
});

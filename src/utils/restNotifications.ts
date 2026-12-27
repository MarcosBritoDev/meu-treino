import { Platform } from 'react-native';
import notifee, {
  AndroidImportance,
  AndroidVisibility,
  AuthorizationStatus,
  EventType,
  TriggerType,
  type Event,
  type TimestampTrigger,
} from '@notifee/react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { useRestTimerStore } from '../store/useRestTimerStore';
import { getActiveInProgressSession } from '../db/sessions';

export const ONGOING_CHANNEL_ID = 'volt_rest_ongoing';
export const ALERT_CHANNEL_ID = 'volt_rest_alert';

export const ONGOING_NOTIFICATION_ID = 'volt_rest_ongoing';
export const ALERT_NOTIFICATION_ID = 'volt_rest_alert';

export const ACTION_ADD_30S = 'REST_ADD_30S';
export const ACTION_SKIP = 'REST_SKIP';

export interface RestNotificationContext {
  exerciseName?: string | null;
  nextSetNumber?: number | null;
  label?: string;
  sessionId?: string | null;
}

export interface RestLiveActivityAdapter {
  startOrUpdate: (restEndsAt: number, context?: RestNotificationContext) => Promise<void>;
  stop: () => Promise<void>;
}

let isInitialized = false;
let initPromise: Promise<void> | null = null;
let scheduleGeneration = 0;
let unsubscribeForeground: (() => void) | null = null;
let liveActivityAdapter: RestLiveActivityAdapter | null = null;

export function setRestLiveActivityAdapter(adapter: RestLiveActivityAdapter | null): void {
  liveActivityAdapter = adapter;
}

function resolveAlertPreferences(mode: string): { wantsSound: boolean; wantsVibrate: boolean } {
  return {
    wantsSound: mode === 'both' || mode === 'sound',
    wantsVibrate: mode === 'both' || mode === 'vibrate',
  };
}

function normalizeContext(
  contextOrLabel?: RestNotificationContext | string
): RestNotificationContext {
  if (typeof contextOrLabel === 'string') {
    return { label: contextOrLabel };
  }
  return contextOrLabel ?? {};
}

function buildOngoingContent(context: RestNotificationContext): { title: string; body: string } {
  const exerciseName = context.exerciseName?.trim();
  const title = exerciseName
    ? `Descanso • ${exerciseName}`
    : context.label?.trim() || 'Descanso';

  const body =
    typeof context.nextSetNumber === 'number' && Number.isFinite(context.nextSetNumber)
      ? `Próxima: Série ${context.nextSetNumber}`
      : 'Cronômetro de descanso em andamento';

  return { title, body };
}

function buildAlertContent(context: RestNotificationContext): { title: string; body: string } {
  const exerciseName = context.exerciseName?.trim();
  const hasNextSet =
    typeof context.nextSetNumber === 'number' && Number.isFinite(context.nextSetNumber);

  if (exerciseName && hasNextSet) {
    return {
      title: 'Descanso finalizado',
      body: `${exerciseName} • Próxima: Série ${context.nextSetNumber}`,
    };
  }
  if (exerciseName) {
    return {
      title: 'Descanso finalizado',
      body: `Hora da próxima série: ${exerciseName}`,
    };
  }
  return {
    title: 'Descanso finalizado',
    body: 'Hora da próxima série!',
  };
}

/**
 * Processa eventos de notificação em foreground e background:
 * - DELIVERED da notificação de término limpa a notificação persistente.
 * - +30s soma 30s ao restEndsAt e reenvia notificação + trigger.
 * - Pular cancela o descanso e limpa as notificações.
 */
export async function handleRestNotificationEvent(event: Event): Promise<void> {
  try {
    const { type, detail } = event;

    if (type === EventType.DELIVERED && detail.notification?.id === ALERT_NOTIFICATION_ID) {
      await notifee.cancelNotification(ONGOING_NOTIFICATION_ID);
      const currentEndsAt = useRestTimerStore.getState().restEndsAt;
      if (currentEndsAt !== null && currentEndsAt <= Date.now()) {
        useRestTimerStore.getState().clearRest();
      }
      return;
    }

    if (type === EventType.ACTION_PRESS) {
      const actionId = detail.pressAction?.id;

      if (actionId === ACTION_SKIP) {
        useRestTimerStore.getState().clearRest();
        await cancelRestNotification();
        return;
      }

      if (actionId === ACTION_ADD_30S) {
        const store = useRestTimerStore.getState();
        const data = detail.notification?.data as Record<string, string> | undefined;
        const now = Date.now();

        let nextEndsAt: number | null = null;
        let recoveredSessionId: string | null = store.sessionId;
        const parsedNextSet = data?.nextSetNumber ? Number(data.nextSetNumber) : NaN;
        const resolvedNextSet =
          store.nextSetNumber ?? (Number.isFinite(parsedNextSet) ? parsedNextSet : null);
        const resolvedExerciseName = store.exerciseName ?? (data?.exerciseName || null);
        const resolvedLabel = store.label || data?.label || 'Descanso';

        if (store.restEndsAt !== null) {
          nextEndsAt = store.adjustRest(30, now);
        } else {
          const fallbackRaw = data?.restEndsAt ? Number(data.restEndsAt) : NaN;
          const base = Number.isFinite(fallbackRaw) && fallbackRaw > now ? fallbackRaw : now;
          nextEndsAt = base + 30_000;
          recoveredSessionId =
            store.sessionId ??
            data?.sessionId ??
            getActiveInProgressSession()?.sessionId ??
            null;

          useRestTimerStore.getState().startRest({
            sessionId: recoveredSessionId,
            durationSeconds: Math.max(1, Math.ceil((nextEndsAt - now) / 1000)),
            label: resolvedLabel,
            exerciseName: resolvedExerciseName,
            nextSetNumber: resolvedNextSet,
            now,
          });
        }

        if (nextEndsAt !== null && nextEndsAt > now) {
          const context: RestNotificationContext = {
            exerciseName: resolvedExerciseName,
            nextSetNumber: resolvedNextSet,
            label: resolvedLabel,
            sessionId: recoveredSessionId,
          };
          await scheduleRestNotification(nextEndsAt, context);
        }
      }
    }
  } catch {
    // Nunca interrompe execução em background/foreground
  }
}

/**
 * Registra o listener de background no ponto de entrada do app (index.ts).
 */
export function registerRestNotificationBackgroundHandler(): void {
  try {
    notifee.onBackgroundEvent(handleRestNotificationEvent);
  } catch {
    // Silencia em ambientes sem módulo nativo (ex.: web/testes)
  }
}

/**
 * Cria os canais Android (`volt_rest_ongoing` e `volt_rest_alert`) e
 * registra o listener de foreground do Notifee.
 */
export async function initRestNotifications(): Promise<void> {
  if (isInitialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      if (Platform.OS === 'android') {
        const mode = useSettingsStore.getState().restAlert;
        const { wantsSound, wantsVibrate } = resolveAlertPreferences(mode);

        await Promise.all([
          notifee.createChannel({
            id: ONGOING_CHANNEL_ID,
            name: 'Descanso em andamento',
            importance: AndroidImportance.LOW,
            visibility: AndroidVisibility.PUBLIC,
            vibration: false,
          }),
          notifee.createChannel({
            id: ALERT_CHANNEL_ID,
            name: 'Fim do descanso',
            importance: AndroidImportance.HIGH,
            visibility: AndroidVisibility.PUBLIC,
            sound: wantsSound ? 'default' : undefined,
            vibration: wantsVibrate,
            ...(wantsVibrate ? { vibrationPattern: [250, 150, 250, 150] } : {}),
          }),
        ]);
      }

      if (!unsubscribeForeground) {
        unsubscribeForeground = notifee.onForegroundEvent((event) => {
          void handleRestNotificationEvent(event);
        });
      }

      isInitialized = true;
    } catch {
      // Não marca isInitialized em caso de erro para permitir retry posterior
      isInitialized = false;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

/**
 * Solicita permissão de notificação de forma lazy quando um descanso inicia.
 */
export async function ensureRestNotificationPermission(): Promise<boolean> {
  try {
    const settings = await notifee.requestPermission();
    return (
      settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
      settings.authorizationStatus === AuthorizationStatus.PROVISIONAL
    );
  } catch {
    return false;
  }
}

/**
 * Cancela tanto a notificação persistente quanto o alerta agendado de término.
 */
export async function cancelRestNotification(): Promise<void> {
  scheduleGeneration += 1;
  try {
    await Promise.all([
      notifee.cancelNotification(ONGOING_NOTIFICATION_ID),
      notifee.cancelNotification(ALERT_NOTIFICATION_ID),
      liveActivityAdapter?.stop() ?? Promise.resolve(),
    ]);
  } catch {
    // Silencia falhas em dispositivos/ambientes sem suporte
  }
}

/**
 * Exibe a notificação persistente com cronômetro regressivo nativo no Android
 * e agenda o trigger exato de fim de descanso para `restEndsAt`.
 */
export async function scheduleRestNotification(
  restEndsAt: number,
  contextOrLabel?: RestNotificationContext | string,
  alertMode?: string
): Promise<void> {
  const myGeneration = ++scheduleGeneration;
  try {
    if (!Number.isFinite(restEndsAt) || restEndsAt <= Date.now()) {
      await cancelRestNotification();
      return;
    }

    await initRestNotifications();
    if (myGeneration !== scheduleGeneration) return;

    const granted = await ensureRestNotificationPermission();
    if (!granted || myGeneration !== scheduleGeneration) return;

    const context = normalizeContext(contextOrLabel);
    const mode = alertMode ?? useSettingsStore.getState().restAlert;
    const { wantsSound } = resolveAlertPreferences(mode);

    const ongoingContent = buildOngoingContent(context);
    const data: Record<string, string> = {
      restEndsAt: String(restEndsAt),
      ...(context.sessionId ? { sessionId: context.sessionId } : {}),
      ...(context.exerciseName ? { exerciseName: context.exerciseName } : {}),
      ...(context.nextSetNumber != null ? { nextSetNumber: String(context.nextSetNumber) } : {}),
      ...(context.label ? { label: context.label } : {}),
    };

    const tasks: Promise<unknown>[] = [
      notifee.displayNotification({
        id: ONGOING_NOTIFICATION_ID,
        title: ongoingContent.title,
        body: ongoingContent.body,
        data,
        android: {
          channelId: ONGOING_CHANNEL_ID,
          ongoing: true,
          autoCancel: false,
          onlyAlertOnce: true,
          showChronometer: true,
          chronometerDirection: 'down',
          timestamp: restEndsAt,
          timeoutAfter: Math.max(1000, restEndsAt - Date.now()),
          visibility: AndroidVisibility.PUBLIC,
          importance: AndroidImportance.LOW,
          pressAction: { id: 'default', launchActivity: 'default' },
          actions: [
            {
              title: '+30s',
              pressAction: { id: ACTION_ADD_30S },
            },
            {
              title: 'Pular',
              pressAction: { id: ACTION_SKIP },
            },
          ],
        },
      }),
    ];

    if (mode === 'none') {
      tasks.push(notifee.cancelNotification(ALERT_NOTIFICATION_ID));
    } else {
      const alertContent = buildAlertContent(context);
      const trigger: TimestampTrigger = {
        type: TriggerType.TIMESTAMP,
        timestamp: restEndsAt,
        alarmManager: {
          allowWhileIdle: true,
        },
      };

      tasks.push(
        notifee.createTriggerNotification(
          {
            id: ALERT_NOTIFICATION_ID,
            title: alertContent.title,
            body: alertContent.body,
            android: {
              channelId: ALERT_CHANNEL_ID,
              visibility: AndroidVisibility.PUBLIC,
              importance: AndroidImportance.HIGH,
              autoCancel: true,
              pressAction: { id: 'default', launchActivity: 'default' },
              ...(wantsSound ? { sound: 'default' } : {}),
            },
            ios: {
              interruptionLevel: 'timeSensitive',
              ...(wantsSound ? { sound: 'default' } : {}),
            },
          },
          trigger
        )
      );
    }

    if (liveActivityAdapter) {
      tasks.push(liveActivityAdapter.startOrUpdate(restEndsAt, context));
    }

    await Promise.all(tasks);

    // Se um cancelamento ou novo agendamento ocorreu enquanto este estava em voo,
    // limpa imediatamente as notificações recém-postadas para evitar órfãs.
    if (myGeneration !== scheduleGeneration) {
      await Promise.all([
        notifee.cancelNotification(ONGOING_NOTIFICATION_ID),
        notifee.cancelNotification(ALERT_NOTIFICATION_ID),
        liveActivityAdapter?.stop() ?? Promise.resolve(),
      ]);
    }
  } catch {
    // Nunca quebra a sessão de treino caso o agendamento falhe
  }
}

export function __resetRestNotificationsForTests(): void {
  isInitialized = false;
  initPromise = null;
  scheduleGeneration = 0;
  unsubscribeForeground = null;
  liveActivityAdapter = null;
}

import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  createChannelMock,
  requestPermissionMock,
  displayNotificationMock,
  createTriggerNotificationMock,
  cancelNotificationMock,
  onForegroundEventMock,
  onBackgroundEventMock,
  runSyncMock,
} = vi.hoisted(() => ({
  createChannelMock: vi.fn().mockResolvedValue('channel-id'),
  requestPermissionMock: vi.fn().mockResolvedValue({ authorizationStatus: 1 }),
  displayNotificationMock: vi.fn().mockResolvedValue('ongoing-id'),
  createTriggerNotificationMock: vi.fn().mockResolvedValue('alert-id'),
  cancelNotificationMock: vi.fn().mockResolvedValue(undefined),
  onForegroundEventMock: vi.fn().mockReturnValue(() => {}),
  onBackgroundEventMock: vi.fn(),
  runSyncMock: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('@notifee/react-native', () => ({
  default: {
    createChannel: createChannelMock,
    requestPermission: requestPermissionMock,
    displayNotification: displayNotificationMock,
    createTriggerNotification: createTriggerNotificationMock,
    cancelNotification: cancelNotificationMock,
    onForegroundEvent: onForegroundEventMock,
    onBackgroundEvent: onBackgroundEventMock,
  },
  AndroidImportance: {
    LOW: 2,
    HIGH: 4,
  },
  AndroidVisibility: {
    PUBLIC: 1,
  },
  AuthorizationStatus: {
    DENIED: 0,
    AUTHORIZED: 1,
    PROVISIONAL: 2,
  },
  EventType: {
    ACTION_PRESS: 2,
    DELIVERED: 3,
  },
  TriggerType: {
    TIMESTAMP: 0,
  },
}));

vi.mock('../../db/client', () => ({
  getExpoDb: () => ({
    runSync: runSyncMock,
    getAllSync: vi.fn(() => []),
  }),
}));

vi.mock('../../store/useSettingsStore', () => ({
  useSettingsStore: {
    getState: () => ({
      restAlert: 'both',
    }),
  },
}));

import {
  ACTION_ADD_30S,
  ACTION_SKIP,
  ALERT_CHANNEL_ID,
  ALERT_NOTIFICATION_ID,
  ONGOING_CHANNEL_ID,
  ONGOING_NOTIFICATION_ID,
  __resetRestNotificationsForTests,
  cancelRestNotification,
  handleRestNotificationEvent,
  initRestNotifications,
  scheduleRestNotification,
} from '../restNotifications';
import { useRestTimerStore } from '../../store/useRestTimerStore';

describe('restNotifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetRestNotificationsForTests();
    useRestTimerStore.setState({
      sessionId: null,
      restEndsAt: null,
      totalSeconds: 90,
      label: 'Descanso',
      exerciseName: null,
      nextSetNumber: null,
      triggeredBySetId: null,
    });
  });

  it('cria os dois canais Android na inicialização e registra listener de foreground', async () => {
    await initRestNotifications();

    expect(createChannelMock).toHaveBeenCalledTimes(2);
    expect(createChannelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ONGOING_CHANNEL_ID,
        importance: 2,
        visibility: 1,
        vibration: false,
      })
    );
    expect(createChannelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ALERT_CHANNEL_ID,
        importance: 4,
        visibility: 1,
        sound: 'default',
        vibration: true,
      })
    );
    expect(onForegroundEventMock).toHaveBeenCalledTimes(1);
  });

  it('exibe notificação persistente com cronômetro regressivo e agenda TimestampTrigger exato', async () => {
    const restEndsAt = Date.now() + 90_000;

    await scheduleRestNotification(restEndsAt, {
      exerciseName: 'Supino Reto',
      nextSetNumber: 3,
    });

    expect(displayNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ONGOING_NOTIFICATION_ID,
        title: 'Descanso • Supino Reto',
        body: 'Próxima: Série 3',
        android: expect.objectContaining({
          channelId: ONGOING_CHANNEL_ID,
          ongoing: true,
          autoCancel: false,
          onlyAlertOnce: true,
          showChronometer: true,
          chronometerDirection: 'down',
          timestamp: restEndsAt,
          timeoutAfter: expect.any(Number),
          actions: [
            expect.objectContaining({
              title: '+30s',
              pressAction: { id: ACTION_ADD_30S },
            }),
            expect.objectContaining({
              title: 'Pular',
              pressAction: { id: ACTION_SKIP },
            }),
          ],
        }),
      })
    );

    expect(createTriggerNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ALERT_NOTIFICATION_ID,
        title: 'Descanso finalizado',
        android: expect.objectContaining({
          channelId: ALERT_CHANNEL_ID,
          sound: 'default',
        }),
        ios: expect.objectContaining({
          interruptionLevel: 'timeSensitive',
          sound: 'default',
        }),
      }),
      {
        type: 0,
        timestamp: restEndsAt,
        alarmManager: { allowWhileIdle: true },
      }
    );
  });

  it('protege contra restEndsAt no passado ou inválido cancelando notificações', async () => {
    const pastTimestamp = Date.now() - 5_000;

    await scheduleRestNotification(pastTimestamp, {
      exerciseName: 'Agachamento',
      nextSetNumber: 2,
    });
    await scheduleRestNotification(Number.NaN);

    expect(displayNotificationMock).not.toHaveBeenCalled();
    expect(createTriggerNotificationMock).not.toHaveBeenCalled();
    expect(cancelNotificationMock).toHaveBeenCalledWith(ONGOING_NOTIFICATION_ID);
    expect(cancelNotificationMock).toHaveBeenCalledWith(ALERT_NOTIFICATION_ID);
  });

  it('cancela ambas as notificações ao chamar cancelRestNotification', async () => {
    await cancelRestNotification();

    expect(cancelNotificationMock).toHaveBeenCalledWith(ONGOING_NOTIFICATION_ID);
    expect(cancelNotificationMock).toHaveBeenCalledWith(ALERT_NOTIFICATION_ID);
  });

  it('ação +30s soma 30s ao restEndsAt no store e reenvia notificação + trigger', async () => {
    const now = Date.now();
    const initialEndsAt = useRestTimerStore.getState().startRest({
      sessionId: 'sess-1',
      durationSeconds: 60,
      exerciseName: 'Remada Curvada',
      nextSetNumber: 4,
      now,
    });

    await handleRestNotificationEvent({
      type: 2,
      detail: {
        pressAction: { id: ACTION_ADD_30S },
      },
    } as any);

    const updatedState = useRestTimerStore.getState();
    expect(updatedState.restEndsAt).toBe(initialEndsAt + 30_000);
    expect(updatedState.totalSeconds).toBe(90);

    expect(displayNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ONGOING_NOTIFICATION_ID,
        title: 'Descanso • Remada Curvada',
        body: 'Próxima: Série 4',
        android: expect.objectContaining({
          timestamp: initialEndsAt + 30_000,
        }),
      })
    );
    expect(createTriggerNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: ALERT_NOTIFICATION_ID }),
      expect.objectContaining({
        timestamp: initialEndsAt + 30_000,
      })
    );
  });

  it('ação Pular limpa o descanso no store e cancela ambas as notificações', async () => {
    useRestTimerStore.getState().startRest({
      sessionId: 'sess-1',
      durationSeconds: 90,
      exerciseName: 'Supino Reto',
      nextSetNumber: 2,
    });

    await handleRestNotificationEvent({
      type: 2,
      detail: {
        pressAction: { id: ACTION_SKIP },
      },
    } as any);

    expect(useRestTimerStore.getState().restEndsAt).toBeNull();
    expect(cancelNotificationMock).toHaveBeenCalledWith(ONGOING_NOTIFICATION_ID);
    expect(cancelNotificationMock).toHaveBeenCalledWith(ALERT_NOTIFICATION_ID);
  });

  it('limpa automaticamente a notificação persistente no evento DELIVERED do alerta final', async () => {
    useRestTimerStore.setState({
      sessionId: 'sess-1',
      restEndsAt: Date.now() - 100,
      totalSeconds: 60,
    });

    await handleRestNotificationEvent({
      type: 3,
      detail: {
        notification: { id: ALERT_NOTIFICATION_ID },
      },
    } as any);

    expect(cancelNotificationMock).toHaveBeenCalledWith(ONGOING_NOTIFICATION_ID);
    expect(useRestTimerStore.getState().restEndsAt).toBeNull();
  });
});

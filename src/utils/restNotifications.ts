import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useSettingsStore } from '../store/useSettingsStore';

const REST_NOTIFICATION_ID = 'volt_rest_timer';

const CHANNEL_SOUND_VIBRATE = 'volt-rest-sound-vibrate';
const CHANNEL_VIBRATE_ONLY = 'volt-rest-vibrate-only';
const CHANNEL_SOUND_ONLY = 'volt-rest-sound-only';

let isInitialized = false;

/**
 * Configura o handler de primeiro plano (silencioso, pois o RestFooter
 * já alerta o usuário quando o app está aberto) e cria os canais Android.
 */
export async function initRestNotifications(): Promise<void> {
  if (isInitialized) return;
  isInitialized = true;

  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });

    if (Platform.OS === 'android') {
      await Promise.all([
        Notifications.setNotificationChannelAsync(CHANNEL_SOUND_VIBRATE, {
          name: 'Descanso (som e vibração)',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 250, 150, 250],
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }),
        Notifications.setNotificationChannelAsync(CHANNEL_VIBRATE_ONLY, {
          name: 'Descanso (apenas vibração)',
          importance: Notifications.AndroidImportance.HIGH,
          sound: null,
          enableVibrate: true,
          vibrationPattern: [0, 250, 150, 250],
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }),
        Notifications.setNotificationChannelAsync(CHANNEL_SOUND_ONLY, {
          name: 'Descanso (apenas som)',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          enableVibrate: false,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }),
      ]);
    }
  } catch {
    // Nunca interrompe o app caso o dispositivo/ambiente não suporte notificações
  }
}

/**
 * Solicita permissão de notificação de forma lazy na primeira vez que um descanso inicia.
 */
export async function ensureRestNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;

    const requested = await Notifications.requestPermissionsAsync();
    return Boolean(requested.granted);
  } catch {
    return false;
  }
}

function resolveChannelId(alertMode: string): string {
  if (alertMode === 'vibrate') return CHANNEL_VIBRATE_ONLY;
  if (alertMode === 'sound') return CHANNEL_SOUND_ONLY;
  return CHANNEL_SOUND_VIBRATE;
}

/**
 * Cancela qualquer notificação de descanso pendente.
 */
export async function cancelRestNotification(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(REST_NOTIFICATION_ID);
  } catch {
    // silencia falhas em dispositivos/ambientes sem suporte
  }
}

/**
 * Agenda uma notificação local para quando o tempo de descanso encerrar.
 * Cancela qualquer agendamento anterior com o mesmo identificador fixo.
 */
export async function scheduleRestNotification(
  endTimestamp: number,
  exerciseLabel?: string,
  alertMode?: string
): Promise<void> {
  try {
    const mode = alertMode ?? useSettingsStore.getState().restAlert;
    if (mode === 'none') {
      await cancelRestNotification();
      return;
    }

    if (!Number.isFinite(endTimestamp) || endTimestamp <= Date.now()) {
      return;
    }

    await initRestNotifications();
    const granted = await ensureRestNotificationPermission();
    if (!granted) return;

    await cancelRestNotification();

    const channelId = resolveChannelId(mode);
    const wantsSound = mode === 'both' || mode === 'sound';

    await Notifications.scheduleNotificationAsync({
      identifier: REST_NOTIFICATION_ID,
      content: {
        title: 'Descanso finalizado',
        body: exerciseLabel
          ? `Hora da próxima série: ${exerciseLabel}`
          : 'Hora da próxima série!',
        sound: wantsSound ? 'default' : false,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(endTimestamp),
        channelId,
      },
    });
  } catch {
    // Nunca quebra a sessão de treino caso o agendamento falhe
  }
}

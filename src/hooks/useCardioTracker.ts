import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import {
  Accelerometer,
  Pedometer,
} from 'expo-sensors';
import type { CardioSource, CardioType } from '../db/schema';
import {
  createInitialDetectorState,
  processPedalSample,
  resetDetectorFilter,
  type PedalDetectorState,
} from '../domain/cardioDetector';

export type CardioTrackerStatus = 'idle' | 'running' | 'paused' | 'finished';

export type CardioSensorErrorCode =
  | 'sensor_unavailable'
  | 'permission_denied'
  | 'sensor_error';

export interface CardioSensorError {
  code: CardioSensorErrorCode;
  message: string;
}

export interface UseCardioTrackerResult {
  modality: CardioType;
  status: CardioTrackerStatus;
  durationSeconds: number;
  count: number;
  ratePerMin: number;
  source: Exclude<CardioSource, 'manual'>;
  error: CardioSensorError | null;
  isBusy: boolean;
  setModality: (next: CardioType) => void;
  start: () => Promise<void>;
  pause: () => void;
  resume: () => Promise<void>;
  finish: () => void;
  reset: () => void;
  clearError: () => void;
}

interface SensorSubscription {
  remove: () => void;
}

const TIMER_TICK_MS = 250;
const ACCELEROMETER_INTERVAL_MS = 50; // 20 Hz

function getSensorSourceForModality(
  modality: CardioType
): Exclude<CardioSource, 'manual'> {
  return modality === 'bike' ? 'accelerometer' : 'pedometer';
}

export function useCardioTracker(
  initialModality: CardioType = 'treadmill'
): UseCardioTrackerResult {
  const [modality, setModalityState] = useState<CardioType>(initialModality);
  const [status, setStatus] = useState<CardioTrackerStatus>('idle');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<CardioSensorError | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const sensorSubRef = useRef<SensorSubscription | null>(null);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef(true);
  const runIdRef = useRef(0);
  const appStateRef = useRef<AppStateStatus>(
    AppState.currentState === 'background' ||
      AppState.currentState === 'inactive'
      ? AppState.currentState
      : 'active'
  );

  // Refs para manter tempo exato mesmo com travamentos ou ida rápida para background
  const accumulatedMsRef = useRef(0);
  const segmentStartedAtMsRef = useRef<number | null>(null);

  // Refs de contagem para preservar passos/pedaladas entre pausa e retomada
  const accumulatedCountRef = useRef(0);
  const sessionStepsOffsetRef = useRef(0);
  const detectorRef = useRef<PedalDetectorState>(createInitialDetectorState());

  const cleanupSensorSubscription = useCallback(() => {
    if (sensorSubRef.current) {
      sensorSubRef.current.remove();
      sensorSubRef.current = null;
    }
  }, []);

  const cleanupTimerInterval = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const syncElapsedTime = useCallback(() => {
    const runningMs =
      segmentStartedAtMsRef.current !== null
        ? Math.max(0, Date.now() - segmentStartedAtMsRef.current)
        : 0;
    const totalSeconds = Math.floor((accumulatedMsRef.current + runningMs) / 1000);
    setDurationSeconds(totalSeconds);
  }, []);

  const startTimerClock = useCallback(() => {
    cleanupTimerInterval();
    segmentStartedAtMsRef.current = Date.now();
    syncElapsedTime();
    timerIntervalRef.current = setInterval(syncElapsedTime, TIMER_TICK_MS);
  }, [cleanupTimerInterval, syncElapsedTime]);

  const stopTimerClock = useCallback(() => {
    if (segmentStartedAtMsRef.current !== null) {
      accumulatedMsRef.current += Math.max(
        0,
        Date.now() - segmentStartedAtMsRef.current
      );
      segmentStartedAtMsRef.current = null;
    }
    cleanupTimerInterval();
    setDurationSeconds(Math.floor(accumulatedMsRef.current / 1000));
  }, [cleanupTimerInterval]);

  const attachSensorForModality = useCallback(
    async (
      targetModality: CardioType,
      runId: number
    ): Promise<CardioSensorError | null> => {
      cleanupSensorSubscription();

      const isStale = () => !isMountedRef.current || runIdRef.current !== runId;

      try {
        if (targetModality === 'bike') {
          const isAvailable = await Accelerometer.isAvailableAsync();
          if (isStale()) return null;
          if (!isAvailable) {
            return {
              code: 'sensor_unavailable',
              message:
                'Acelerômetro indisponível neste dispositivo. Você ainda pode registrar as pedaladas manualmente ao finalizar.',
            };
          }

          const permission = await Accelerometer.requestPermissionsAsync();
          if (isStale()) return null;
          if (!permission.granted) {
            return {
              code: 'permission_denied',
              message:
                'Permissão de movimento negada. Ative o acesso nas configurações do sistema para estimar as pedaladas.',
            };
          }

          Accelerometer.setUpdateInterval(ACCELEROMETER_INTERVAL_MS);
          detectorRef.current = createInitialDetectorState();

          const sub = Accelerometer.addListener((measurement) => {
            if (isStale()) return;
            const nowMs = Date.now();
            if (processPedalSample(measurement, detectorRef.current, nowMs)) {
              accumulatedCountRef.current += 1;
              setCount(accumulatedCountRef.current);
            }
          });

          if (isStale()) {
            sub.remove();
            return null;
          }

          sensorSubRef.current = sub;
          return null;
        }

        // Modalidades treadmill e stairs utilizam o Pedometer
        const isAvailable = await Pedometer.isAvailableAsync();
        if (isStale()) return null;
        if (!isAvailable) {
          return {
            code: 'sensor_unavailable',
            message:
              'Sensor de passos indisponível neste dispositivo. Você pode finalizar e informar o total manualmente.',
          };
        }

        const permission = await Pedometer.requestPermissionsAsync();
        if (isStale()) return null;
        if (!permission.granted) {
          return {
            code: 'permission_denied',
            message:
              'Permissão de atividade física negada. Habilite "Atividade física" nos ajustes para contar passos automaticamente.',
          };
        }

        sessionStepsOffsetRef.current = accumulatedCountRef.current;

        const sub = Pedometer.watchStepCount((result) => {
          if (isStale()) return;
          const nextTotal = sessionStepsOffsetRef.current + Math.max(0, result.steps);
          accumulatedCountRef.current = nextTotal;
          setCount(nextTotal);
        });

        if (isStale()) {
          sub.remove();
          return null;
        }

        sensorSubRef.current = sub;
        return null;
      } catch {
        if (isStale()) return null;
        return {
          code: 'sensor_error',
          message:
            'Não foi possível iniciar o sensor agora. Verifique as permissões do dispositivo e tente novamente.',
        };
      }
    },
    [cleanupSensorSubscription]
  );

  const start = useCallback(async () => {
    if (status === 'running' || isBusy) return;

    const runId = ++runIdRef.current;
    setIsBusy(true);
    setError(null);

    accumulatedMsRef.current = 0;
    segmentStartedAtMsRef.current = null;
    accumulatedCountRef.current = 0;
    sessionStepsOffsetRef.current = 0;
    detectorRef.current = createInitialDetectorState();
    setDurationSeconds(0);
    setCount(0);

    const sensorError = await attachSensorForModality(modality, runId);

    if (!isMountedRef.current || runIdRef.current !== runId) {
      cleanupSensorSubscription();
      return;
    }

    setIsBusy(false);

    if (sensorError) {
      setError(sensorError);
      return;
    }

    startTimerClock();
    setStatus('running');
  }, [
    attachSensorForModality,
    cleanupSensorSubscription,
    isBusy,
    modality,
    startTimerClock,
    status,
  ]);

  const pause = useCallback(() => {
    if (status !== 'running') return;
    runIdRef.current += 1;
    setIsBusy(false);
    cleanupSensorSubscription();
    stopTimerClock();
    setStatus('paused');
  }, [cleanupSensorSubscription, status, stopTimerClock]);

  const resume = useCallback(async () => {
    if (status !== 'paused' || isBusy) return;

    const runId = ++runIdRef.current;
    setIsBusy(true);
    setError(null);

    const sensorError = await attachSensorForModality(modality, runId);

    if (!isMountedRef.current || runIdRef.current !== runId) {
      cleanupSensorSubscription();
      return;
    }

    setIsBusy(false);

    if (sensorError) {
      setError(sensorError);
      return;
    }

    startTimerClock();
    setStatus('running');
  }, [
    attachSensorForModality,
    cleanupSensorSubscription,
    isBusy,
    modality,
    startTimerClock,
    status,
  ]);

  const finish = useCallback(() => {
    if (status !== 'running' && status !== 'paused') return;
    runIdRef.current += 1;
    setIsBusy(false);
    cleanupSensorSubscription();
    stopTimerClock();
    setStatus('finished');
  }, [cleanupSensorSubscription, status, stopTimerClock]);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    cleanupSensorSubscription();
    cleanupTimerInterval();
    accumulatedMsRef.current = 0;
    segmentStartedAtMsRef.current = null;
    accumulatedCountRef.current = 0;
    sessionStepsOffsetRef.current = 0;
    detectorRef.current = createInitialDetectorState();
    setDurationSeconds(0);
    setCount(0);
    setError(null);
    setIsBusy(false);
    setStatus('idle');
  }, [cleanupSensorSubscription, cleanupTimerInterval]);

  const setModality = useCallback(
    (next: CardioType) => {
      if (status !== 'idle' && status !== 'finished') return;
      if (next === modality) return;
      setModalityState(next);
      setError(null);
      if (status === 'finished') {
        reset();
      }
    },
    [modality, reset, status]
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Ressincroniza o cronômetro e reseta o filtro do acelerômetro ao voltar de segundo plano
  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        const previousState = appStateRef.current;
        appStateRef.current = nextState;

        if (nextState === 'active') {
          if (segmentStartedAtMsRef.current !== null) {
            syncElapsedTime();
          }
          if (previousState === 'background' || previousState === 'inactive') {
            resetDetectorFilter(detectorRef.current);
          }
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [syncElapsedTime]);

  // Cleanup garantido ao desmontar o componente
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      runIdRef.current += 1;
      cleanupSensorSubscription();
      cleanupTimerInterval();
    };
  }, [cleanupSensorSubscription, cleanupTimerInterval]);

  const ratePerMin =
    durationSeconds >= 3 ? Math.round((count / durationSeconds) * 60) : 0;

  return {
    modality,
    status,
    durationSeconds,
    count,
    ratePerMin,
    source: getSensorSourceForModality(modality),
    error,
    isBusy,
    setModality,
    start,
    pause,
    resume,
    finish,
    reset,
    clearError,
  };
}

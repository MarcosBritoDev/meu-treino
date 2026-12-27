import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowLeft,
  Clock,
  Minus,
  Plus,
  StickyNote,
} from 'lucide-react-native';
import { RootStackParamList } from '../navigation/types';
import { radii, fontFamilies, spacing, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from '../ui/Text';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { BottomSheet } from '../ui/BottomSheet';
import { TextField } from '../ui/TextField';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Toast } from '../ui/Toast';
import { ExerciseCard } from '../ui/ExerciseCard';
import { SetTypeSheet, type SetTypeOptionKey } from '../ui/SetTypeSheet';
import { ActiveExerciseActionSheet } from '../ui/ActiveExerciseActionSheet';
import { EditSessionExerciseSheet } from '../ui/EditSessionExerciseSheet';
import { QuickNumberPadSheet } from '../ui/QuickNumberPadSheet';
import { type SetMenuAction, type SetVM } from '../ui/session/SetTable';
import { triggerHaptic } from '../ui/haptics';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  getCompletedSessionForEdit,
  updateCompletedSession,
  type CompletedSessionEditExercise,
  type CompletedSessionEditSet,
} from '../db/sessions';
import {
  Unit,
  SetType,
  RepsMode,
  EffortMode,
  displayToKg,
  kgToDisplay,
  parseNumber,
  cycleRest,
  defaultRestFor,
  suggestDropWeightKg,
  recalculateDropCascade,
  formatWeight,
} from '../domain/sessionMath';
import {
  isMicroPauseTechnique,
  parseTechniqueConfig,
  parseSubReps,
  sumSubReps,
  DEFAULT_CLUSTER_CONFIG,
  DEFAULT_MUSCLE_ROUND_CONFIG,
  DEFAULT_MYO_REPS_CONFIG,
  DEFAULT_REST_PAUSE_CONFIG,
} from '../domain/techniqueMath';

type RouteParams = RouteProp<RootStackParamList, 'EditSession'>;
type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

function createTempId(prefix: string): string {
  return `tmp_${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

function buildDefaultDraftSet(
  sessionExerciseId: string,
  index: number,
  repMin: number,
  repMax: number,
  completedAt: number | null,
  overrides?: Partial<CompletedSessionEditSet>
): CompletedSessionEditSet {
  return {
    id: createTempId('set'),
    sessionExerciseId,
    index,
    weight: 20,
    reps: repMin || 10,
    rpe: null,
    isWarmup: false,
    completedAt,
    isPrWeight: false,
    isPrVolume: false,
    type: 'normal',
    repsMode: 'reps_range',
    minReps: repMin || 8,
    maxReps: repMax || 12,
    effortMode: 'none',
    effortValue: null,
    effortValueMax: null,
    effortRefExerciseId: null,
    restS: null,
    dropPercent: null,
    techniqueConfig: null,
    subReps: null,
    ...overrides,
  };
}

export const EditSessionScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteParams>();
  const insets = useSafeAreaInsets();
  const sessionId = route.params?.sessionId;
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const defaultIncrement = useSettingsStore((s) => s.defaultIncrement || 2.5);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sessionName, setSessionName] = useState('');
  const [sessionStartedAt, setSessionStartedAt] = useState(0);
  const [sessionEndedAt, setSessionEndedAt] = useState<number>(0);
  const [unit, setUnit] = useState<Unit>('kg');

  // Estado em rascunho (100% em memória)
  const [durationInput, setDurationInput] = useState('1');
  const [noteInput, setNoteInput] = useState('');
  const [draftExercises, setDraftExercises] = useState<CompletedSessionEditExercise[]>([]);
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const [isDirty, setIsDirty] = useState(false);

  // Refs para evitar modal de descarte ao salvar com sucesso ou confirmar descarte
  const allowExitRef = useRef(false);
  const pendingNavActionRef = useRef<any>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const originalWeightBySetIdRef = useRef<Map<string, number>>(new Map());
  const editedWeightSetIdsRef = useRef<Set<string>>(new Set());

  // Modais e sheets
  const [discardModalVisible, setDiscardModalVisible] = useState(false);
  const [addSetExerciseId, setAddSetExerciseId] = useState<string | null>(null);
  const [actionSheetExerciseId, setActionSheetExerciseId] = useState<string | null>(null);
  const [editExerciseTargetId, setEditExerciseTargetId] = useState<string | null>(null);
  const [removeExerciseTargetId, setRemoveExerciseTargetId] = useState<string | null>(null);
  const [noteSheetExerciseId, setNoteSheetExerciseId] = useState<string | null>(null);
  const [exerciseNoteText, setExerciseNoteText] = useState('');
  const [quickPadState, setQuickPadState] = useState<{
    visible: boolean;
    exerciseId: string;
    setId: string;
    field: 'weight' | 'reps';
    title: string;
    initialValue: string;
  } | null>(null);

  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  // Carrega snapshot inicial para edição
  useEffect(() => {
    if (!sessionId) {
      setLoadError(true);
      setLoading(false);
      return;
    }
    try {
      const data = getCompletedSessionForEdit(sessionId);
      if (!data) {
        setLoadError(true);
        setLoading(false);
        return;
      }
      setSessionName(data.name);
      setSessionStartedAt(data.startedAt);
      setSessionEndedAt(data.endedAt ?? data.startedAt + data.durationMin * 60 * 1000);
      setUnit(data.unit);
      setDurationInput(String(Math.max(1, data.durationMin)));
      setNoteInput(data.note ?? '');
      setDraftExercises(data.exercises);
      const originalWeights = new Map<string, number>();
      const initialExpanded: Record<string, boolean> = {};
      for (const ex of data.exercises) {
        initialExpanded[ex.id] = true;
        for (const st of ex.sets) {
          originalWeights.set(st.id, st.weight);
        }
      }
      originalWeightBySetIdRef.current = originalWeights;
      editedWeightSetIdsRef.current = new Set();
      setExpandedMap(initialExpanded);
      setIsDirty(false);
      setLoadError(false);
    } catch (err) {
      console.warn('Erro ao carregar sessão para edição:', err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  // Intercepta saída com alterações não salvas
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (allowExitRef.current || !isDirty) {
        return;
      }
      e.preventDefault();
      pendingNavActionRef.current = e.data.action;
      setDiscardModalVisible(true);
    });
    return unsubscribe;
  }, [navigation, isDirty]);

  // Recebe retorno de AddExercises (adição ou substituição) apenas no draft em memória
  useEffect(() => {
    const added = route.params?.addedExercises;
    const replaced = route.params?.replacedExercise;

    if (added && added.length > 0) {
      const refTimestamp = sessionEndedAt || Date.now();
      setDraftExercises((prev) => {
        const newItems: CompletedSessionEditExercise[] = added.map((item, idx) => {
          const tempSeId = createTempId(`se_${idx}`);
          const defaultSets: CompletedSessionEditSet[] = [1, 2, 3].map((sIdx) =>
            buildDefaultDraftSet(tempSeId, sIdx, 8, 12, refTimestamp)
          );
          return {
            id: tempSeId,
            exerciseId: item.exerciseId,
            name: item.name,
            muscleGroup: item.muscleGroup,
            equipment: item.equipment,
            position: prev.length + idx,
            targetSets: 3,
            repMin: 8,
            repMax: 12,
            restS: item.defaultRestS || 90,
            note: null,
            supersetId: null,
            supersetType: null,
            sets: defaultSets,
          };
        });
        return [...prev, ...newItems];
      });
      setIsDirty(true);
      navigation.setParams({ addedExercises: undefined });
    }

    if (replaced) {
      const { targetSessionExerciseId, newExercise } = replaced;
      // Mantém as séries existentes na posição para não perder pesos/reps caso seja apenas correção de variação
      setDraftExercises((prev) =>
        prev.map((ex) =>
          ex.id === targetSessionExerciseId
            ? {
                ...ex,
                exerciseId: newExercise.exerciseId,
                name: newExercise.name,
                muscleGroup: newExercise.muscleGroup,
                equipment: newExercise.equipment,
                restS: newExercise.defaultRestS || ex.restS,
              }
            : ex
        )
      );
      setIsDirty(true);
      navigation.setParams({ replacedExercise: undefined });
    }
  }, [route.params?.addedExercises, route.params?.replacedExercise, navigation, sessionEndedAt]);

  const effectiveCompletedTimestamp = useMemo(() => {
    const parsedDur = Number.parseInt(durationInput.trim(), 10);
    if (Number.isFinite(parsedDur) && parsedDur >= 1 && sessionStartedAt > 0) {
      return sessionStartedAt + parsedDur * 60 * 1000;
    }
    return sessionEndedAt || sessionStartedAt || Date.now();
  }, [durationInput, sessionStartedAt, sessionEndedAt]);

  const handleStepDuration = useCallback((delta: number) => {
    triggerHaptic('light');
    setDurationInput((prev) => {
      const parsed = Number.parseInt(prev.replace(/\D/g, ''), 10);
      const current = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
      return String(Math.max(1, current + delta));
    });
    setIsDirty(true);
  }, []);

  const handleCancelPress = useCallback(() => {
    triggerHaptic('light');
    if (isDirty) {
      pendingNavActionRef.current = null;
      setDiscardModalVisible(true);
    } else {
      allowExitRef.current = true;
      navigation.goBack();
    }
  }, [isDirty, navigation]);

  const handleConfirmDiscard = useCallback(() => {
    triggerHaptic('medium');
    setDiscardModalVisible(false);
    allowExitRef.current = true;
    if (pendingNavActionRef.current) {
      navigation.dispatch(pendingNavActionRef.current);
      pendingNavActionRef.current = null;
    } else {
      navigation.goBack();
    }
  }, [navigation]);

  const handleSave = useCallback(() => {
    if (!sessionId || isSavingRef.current) return;

    const trimmedDur = durationInput.trim();
    const parsedDur = Number(trimmedDur);
    if (!trimmedDur || !Number.isFinite(parsedDur) || parsedDur < 1) {
      triggerHaptic('error');
      setToastMessage('Informe uma duração válida (mínimo de 1 minuto).');
      setToastVisible(true);
      return;
    }

    const durationMin = Math.max(1, Math.round(parsedDur));
    const finalSessionEndedAt = sessionStartedAt + durationMin * 60 * 1000;

    isSavingRef.current = true;
    setIsSaving(true);

    try {
      updateCompletedSession(sessionId, {
        durationMin,
        note: noteInput,
        unit,
        exercises: draftExercises.map((ex) => ({
          id: ex.id,
          exerciseId: ex.exerciseId,
          targetSets: ex.targetSets,
          repMin: ex.repMin,
          repMax: ex.repMax,
          restS: ex.restS,
          note: ex.note,
          supersetId: ex.supersetId,
          supersetType: ex.supersetType,
          sets: ex.sets.map((st) => {
            const isUneditedOriginal =
              !editedWeightSetIdsRef.current.has(st.id) &&
              originalWeightBySetIdRef.current.has(st.id);
            const exactWeightKg = isUneditedOriginal
              ? originalWeightBySetIdRef.current.get(st.id)!
              : st.weight;
            return {
              id: st.id,
              weight: unit === 'kg' ? exactWeightKg : kgToDisplay(exactWeightKg, unit),
              weightKg: exactWeightKg,
              reps: st.reps,
              rpe: st.rpe,
              isWarmup: st.isWarmup || st.type === 'warmup',
              isCompleted: st.completedAt !== null,
              completedAt: st.completedAt !== null ? (st.completedAt ?? finalSessionEndedAt) : null,
              type: st.type,
              repsMode: st.repsMode,
              minReps: st.minReps,
              maxReps: st.maxReps,
              effortMode: st.effortMode,
              effortValue: st.effortValue,
              effortValueMax: st.effortValueMax,
              effortRefExerciseId: st.effortRefExerciseId,
              restS: st.restS,
              dropPercent: st.dropPercent,
              techniqueConfig: st.techniqueConfig,
              subReps: st.subReps,
            };
          }),
        })),
      });

      triggerHaptic('success');
      allowExitRef.current = true;
      navigation.goBack();
    } catch (err) {
      isSavingRef.current = false;
      setIsSaving(false);
      console.warn('Erro ao salvar alterações da sessão:', err);
      triggerHaptic('error');
      setToastMessage('Não foi possível salvar as alterações.');
      setToastVisible(true);
    }
  }, [sessionId, durationInput, sessionStartedAt, noteInput, unit, draftExercises, navigation]);

  // === Handlers de ExerciseCard / SetTable ===

  const handleToggleExpand = useCallback((exerciseId: string) => {
    setExpandedMap((prev) => ({
      ...prev,
      [exerciseId]: prev[exerciseId] === false ? true : false,
    }));
  }, []);

  const handleCycleRest = useCallback((exerciseId: string) => {
    setDraftExercises((prev) =>
      prev.map((ex) =>
        ex.id === exerciseId ? { ...ex, restS: cycleRest(ex.restS) } : ex
      )
    );
    setIsDirty(true);
  }, []);

  const handleUpdateExerciseNote = useCallback((exerciseId: string, note: string) => {
    setDraftExercises((prev) =>
      prev.map((ex) =>
        ex.id === exerciseId ? { ...ex, note: note.trim() ? note : null } : ex
      )
    );
    setIsDirty(true);
  }, []);

  const handleToggleComplete = useCallback(
    (exerciseId: string, setItem: SetVM) => {
      setDraftExercises((prev) =>
        prev.map((ex) => {
          if (ex.id !== exerciseId) return ex;
          return {
            ...ex,
            sets: ex.sets.map((st) => {
              if (st.id !== setItem.id) return st;
              const isCurrentlyCompleted = st.completedAt !== null;
              return {
                ...st,
                completedAt: isCurrentlyCompleted ? null : effectiveCompletedTimestamp,
              };
            }),
          };
        })
      );
      setIsDirty(true);
    },
    [effectiveCompletedTimestamp]
  );

  const handleToggleAllComplete = useCallback(
    (exerciseId: string) => {
      setDraftExercises((prev) =>
        prev.map((ex) => {
          if (ex.id !== exerciseId) return ex;
          const allDone = ex.sets.length > 0 && ex.sets.every((s) => s.completedAt !== null);
          return {
            ...ex,
            sets: ex.sets.map((st) => ({
              ...st,
              completedAt: allDone ? null : (st.completedAt ?? effectiveCompletedTimestamp),
            })),
          };
        })
      );
      setIsDirty(true);
    },
    [effectiveCompletedTimestamp]
  );

  const handleActiveChange = useCallback(
    (exerciseId: string, setId: string, field: string, value: any) => {
      let weightActuallyChanged = false;

      setDraftExercises((prev) =>
        prev.map((ex) => {
          if (ex.id !== exerciseId) return ex;

          let nextSets = ex.sets.map((st) => {
            if (st.id !== setId) return st;
            if (field === 'weight') {
              if (value === '' || value === null || (typeof value === 'string' && value.trim() === '')) {
                weightActuallyChanged = true;
                editedWeightSetIdsRef.current.add(st.id);
                return { ...st, weight: 0 };
              }
              const parsed = typeof value === 'number' ? value : parseNumber(String(value));
              if (parsed === null) return st;
              const clamped = Math.min(2000, Math.max(0, parsed));

              // Se o texto/valor exibido coincide exatamente com o valor original formatado na unidade ativa,
              // não sobrescreve weightKg para evitar deriva kg -> lb -> kg.
              const originalKg = originalWeightBySetIdRef.current.get(st.id);
              if (
                originalKg !== undefined &&
                !editedWeightSetIdsRef.current.has(st.id) &&
                unit === 'lb'
              ) {
                const formattedOriginal = formatWeight(originalKg, unit);
                const formattedIncoming = String(Math.round(clamped * 10) / 10).replace('.', ',');
                if (formattedIncoming === formattedOriginal) {
                  return st;
                }
              }

              const kg = unit === 'kg' ? clamped : displayToKg(clamped, unit);
              const nextWeight = Math.min(2000, kg);
              if (nextWeight !== st.weight) {
                weightActuallyChanged = true;
                editedWeightSetIdsRef.current.add(st.id);
              }
              return { ...st, weight: nextWeight };
            }
            if (field === 'reps') {
              const parsed = typeof value === 'number' ? value : parseInt(String(value), 10);
              if (Number.isNaN(parsed) || parsed < 0) return st;
              return { ...st, reps: Math.min(9999, Math.max(0, Math.round(parsed))) };
            }
            if (field === 'rpe') {
              if (value === '' || value === null) return { ...st, rpe: null };
              const parsed = typeof value === 'number' ? value : parseNumber(String(value));
              if (parsed === null) return st;
              return { ...st, rpe: Math.min(10, Math.max(1, parsed)) };
            }
            return st;
          });

          if (field === 'weight' && weightActuallyChanged) {
            const beforeById = new Map(nextSets.map((s) => [s.id, s.weight]));
            nextSets = recalculateDropCascade(nextSets as any, defaultIncrement) as CompletedSessionEditSet[];
            for (const s of nextSets) {
              const prevW = beforeById.get(s.id);
              if (prevW !== undefined && s.weight !== prevW) {
                editedWeightSetIdsRef.current.add(s.id);
              }
            }
          }

          return { ...ex, sets: nextSets };
        })
      );
      if (field !== 'weight' || weightActuallyChanged) {
        setIsDirty(true);
      }
    },
    [unit, defaultIncrement]
  );

  const handleUpdateSubReps = useCallback(
    (exerciseId: string, setId: string, subReps: number[], isCompleteAll: boolean) => {
      setDraftExercises((prev) =>
        prev.map((ex) => {
          if (ex.id !== exerciseId) return ex;
          return {
            ...ex,
            sets: ex.sets.map((st) => {
              if (st.id !== setId) return st;
              return {
                ...st,
                subReps: JSON.stringify(subReps),
                reps: sumSubReps(subReps),
                completedAt: isCompleteAll ? (st.completedAt ?? effectiveCompletedTimestamp) : st.completedAt,
              };
            }),
          };
        })
      );
      setIsDirty(true);
    },
    [effectiveCompletedTimestamp]
  );

  const handleAddSetFromOption = useCallback(
    (optionKey: SetTypeOptionKey) => {
      const targetExId = addSetExerciseId;
      if (!targetExId) return;

      setDraftExercises((prev) =>
        prev.map((ex) => {
          if (ex.id !== targetExId) return ex;
          const lastSet = ex.sets[ex.sets.length - 1];
          const baseWeight = lastSet ? lastSet.weight : 20;
          const baseReps = lastSet ? lastSet.reps : ex.repMin || 10;

          let type: SetType = 'normal';
          let isWarmup = false;
          let repsMode: RepsMode = 'reps_range';
          let minReps: number | null = ex.repMin || 8;
          let maxReps: number | null = ex.repMax || 12;
          let effortMode: EffortMode = 'none';
          let effortValue: number | null = null;
          let dropPercent: number | null = null;
          let techniqueConfig: string | null = null;
          let weight = baseWeight;

          switch (optionKey) {
            case 'warmup':
              type = 'warmup';
              isWarmup = true;
              weight = Math.max(0, Math.round((baseWeight * 0.5) / defaultIncrement) * defaultIncrement);
              break;
            case 'rpe':
              type = 'normal';
              effortMode = 'rpe';
              effortValue = 8;
              break;
            case 'rir':
              type = 'normal';
              effortMode = 'rir';
              effortValue = 2;
              break;
            case 'failure':
              type = 'failure';
              repsMode = 'amrap';
              minReps = null;
              maxReps = null;
              break;
            case 'drop':
              type = 'drop';
              repsMode = 'amrap';
              minReps = null;
              maxReps = null;
              dropPercent = 20;
              weight = suggestDropWeightKg(ex.sets, defaultIncrement) ?? baseWeight;
              break;
            case 'cluster':
              type = 'cluster';
              techniqueConfig = JSON.stringify(DEFAULT_CLUSTER_CONFIG);
              break;
            case 'muscle_round':
              type = 'muscle_round';
              techniqueConfig = JSON.stringify(DEFAULT_MUSCLE_ROUND_CONFIG);
              break;
            case 'myo_reps':
              type = 'myo_reps';
              techniqueConfig = JSON.stringify(DEFAULT_MYO_REPS_CONFIG);
              break;
            case 'rest_pause':
              type = 'rest_pause';
              techniqueConfig = JSON.stringify(DEFAULT_REST_PAUSE_CONFIG);
              break;
            default:
              type = 'normal';
          }

          const newSet = buildDefaultDraftSet(
            ex.id,
            ex.sets.length + 1,
            ex.repMin,
            ex.repMax,
            effectiveCompletedTimestamp,
            {
              weight,
              reps: baseReps,
              isWarmup,
              type,
              repsMode,
              minReps,
              maxReps,
              effortMode,
              effortValue,
              dropPercent,
              techniqueConfig,
              restS: defaultRestFor(type),
            }
          );

          return {
            ...ex,
            sets: [...ex.sets, newSet],
          };
        })
      );

      setAddSetExerciseId(null);
      setIsDirty(true);
    },
    [addSetExerciseId, defaultIncrement, effectiveCompletedTimestamp]
  );

  const handleMenuAction = useCallback(
    (exerciseId: string, action: SetMenuAction, setId: string) => {
      triggerHaptic('light');
      setDraftExercises((prev) =>
        prev.map((ex) => {
          if (ex.id !== exerciseId) return ex;
          const idx = ex.sets.findIndex((s) => s.id === setId);
          if (idx === -1) return ex;

          if (action === 'duplicate') {
            const source = ex.sets[idx];
            const copy: CompletedSessionEditSet = {
              ...source,
              id: createTempId('set'),
              isPrWeight: false,
              isPrVolume: false,
            };
            const nextSets = [...ex.sets];
            nextSets.splice(idx + 1, 0, copy);
            return {
              ...ex,
              sets: nextSets.map((s, i) => ({ ...s, index: i + 1 })),
            };
          }

          if (action === 'up' && idx > 0) {
            const nextSets = [...ex.sets];
            const [item] = nextSets.splice(idx, 1);
            nextSets.splice(idx - 1, 0, item);
            return {
              ...ex,
              sets: nextSets.map((s, i) => ({ ...s, index: i + 1 })),
            };
          }

          if (action === 'down' && idx < ex.sets.length - 1) {
            const nextSets = [...ex.sets];
            const [item] = nextSets.splice(idx, 1);
            nextSets.splice(idx + 1, 0, item);
            return {
              ...ex,
              sets: nextSets.map((s, i) => ({ ...s, index: i + 1 })),
            };
          }

          if (action === 'remove') {
            const nextSets = ex.sets
              .filter((s) => s.id !== setId)
              .map((s, i) => ({ ...s, index: i + 1 }));
            return {
              ...ex,
              sets: nextSets,
            };
          }

          return ex;
        })
      );
      setIsDirty(true);
    },
    []
  );

  const handleMoveExercise = useCallback((exerciseId: string, direction: 'up' | 'down') => {
    triggerHaptic('light');
    setDraftExercises((prev) => {
      const idx = prev.findIndex((e) => e.id === exerciseId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy.map((ex, i) => ({ ...ex, position: i }));
    });
    setIsDirty(true);
  }, []);

  const handleConfirmRemoveExercise = useCallback(() => {
    if (!removeExerciseTargetId) return;
    triggerHaptic('medium');
    setDraftExercises((prev) => {
      const removedEx = prev.find((e) => e.id === removeExerciseTargetId);
      const filtered = prev.filter((e) => e.id !== removeExerciseTargetId);
      // Limpa superset órfão também no rascunho em memória
      if (removedEx?.supersetId) {
        const remainingInGroup = filtered.filter((e) => e.supersetId === removedEx.supersetId);
        if (remainingInGroup.length <= 1) {
          return filtered.map((e, i) =>
            e.supersetId === removedEx.supersetId
              ? { ...e, supersetId: null, supersetType: null, position: i }
              : { ...e, position: i }
          );
        }
      }
      return filtered.map((e, i) => ({ ...e, position: i }));
    });
    setRemoveExerciseTargetId(null);
    setIsDirty(true);
  }, [removeExerciseTargetId]);

  const handleOpenAddExercises = useCallback(() => {
    if (!sessionId) return;
    triggerHaptic('light');
    navigation.navigate('AddExercises', {
      sessionId,
      existingExerciseIds: draftExercises.map((e) => e.exerciseId),
      fromScreen: 'EditSession',
    });
  }, [sessionId, draftExercises, navigation]);

  const handleReplaceExercise = useCallback(
    (targetSeId: string) => {
      if (!sessionId) return;
      triggerHaptic('light');
      navigation.navigate('AddExercises', {
        sessionId,
        existingExerciseIds: draftExercises.map((e) => e.exerciseId),
        fromScreen: 'EditSession',
        replaceTargetSessionExerciseId: targetSeId,
      });
    },
    [sessionId, draftExercises, navigation]
  );

  const getRefExerciseName = useCallback(
    (refExId: string) => draftExercises.find((e) => e.exerciseId === refExId)?.name,
    [draftExercises]
  );

  // Exercícios alvo de sheets
  const addSetTargetEx = useMemo(
    () => draftExercises.find((e) => e.id === addSetExerciseId) ?? null,
    [draftExercises, addSetExerciseId]
  );

  const actionSheetEx = useMemo(
    () => draftExercises.find((e) => e.id === actionSheetExerciseId) ?? null,
    [draftExercises, actionSheetExerciseId]
  );

  const editTargetEx = useMemo(
    () => draftExercises.find((e) => e.id === editExerciseTargetId) ?? null,
    [draftExercises, editExerciseTargetId]
  );

  const noteTargetEx = useMemo(
    () => draftExercises.find((e) => e.id === noteSheetExerciseId) ?? null,
    [draftExercises, noteSheetExerciseId]
  );

  const suggestedDropKg = useMemo(() => {
    if (!addSetTargetEx || addSetTargetEx.sets.length === 0) return null;
    return suggestDropWeightKg(addSetTargetEx.sets, defaultIncrement);
  }, [addSetTargetEx, defaultIncrement]);

  const getExerciseItemType = useCallback(
    (item: CompletedSessionEditExercise) => {
      if (expandedMap[item.id] === false) return 'collapsed';
      const count = item.sets.length;
      if (count === 0) return 'empty';
      if (count <= 4) return 'expanded_xs';
      if (count <= 10) return 'expanded_sm';
      if (count <= 40) return 'expanded_md';
      return 'expanded_lg';
    },
    [expandedMap]
  );

  const renderExerciseItem = useCallback(
    ({ item: ex, index: exIndex }: { item: CompletedSessionEditExercise; index: number }) => {
      const cardExercise = {
        id: ex.id,
        exerciseId: ex.exerciseId,
        name: ex.name,
        restS: ex.restS,
        note: ex.note,
        supersetId: ex.supersetId,
        supersetType: ex.supersetType,
        sets: ex.sets.map((st) => ({
          id: st.id,
          weightKg: st.weight,
          weight: st.weight,
          reps: st.reps,
          rpe: st.rpe,
          isWarmup: st.isWarmup,
          completedAt: st.completedAt,
          completed: st.completedAt !== null,
          isPr: st.isPrWeight || st.isPrVolume,
          type: st.type,
          repsMode: st.repsMode,
          minReps: st.minReps,
          maxReps: st.maxReps,
          effortMode: st.effortMode,
          effortValue: st.effortValue,
          effortValueMax: st.effortValueMax,
          effortRefExerciseId: st.effortRefExerciseId,
          rest: st.restS,
          dropPercent: st.dropPercent,
          techniqueConfig: st.techniqueConfig,
          subReps: st.subReps,
        })),
      };

      const prevEx = exIndex > 0 ? draftExercises[exIndex - 1] : null;
      const nextEx = exIndex < draftExercises.length - 1 ? draftExercises[exIndex + 1] : null;
      const isPaired = Boolean(ex.supersetId);
      const pairPosition: 'first' | 'second' | 'none' = !isPaired
        ? 'none'
        : prevEx?.supersetId === ex.supersetId
          ? 'second'
          : nextEx?.supersetId === ex.supersetId
            ? 'first'
            : 'none';

      return (
        <View style={styles.exerciseBlock}>
          <ExerciseCard
            index={exIndex}
            exercise={cardExercise}
            mode="active"
            logMode="table"
            unit={unit}
            isExpanded={expandedMap[ex.id] !== false}
            onToggleExpand={handleToggleExpand}
            canMoveUp={exIndex > 0}
            canMoveDown={exIndex < draftExercises.length - 1}
            onCycleRest={handleCycleRest}
            onUpdateNote={handleUpdateExerciseNote}
            onEditNote={(id) => {
              const target = draftExercises.find((e) => e.id === id);
              setExerciseNoteText(target?.note ?? '');
              setNoteSheetExerciseId(id);
            }}
            onOpenAddSet={(id) => setAddSetExerciseId(id)}
            onSwapExercise={handleReplaceExercise}
            onRemoveExercise={(id) => setRemoveExerciseTargetId(id)}
            onMoveUp={(id) => handleMoveExercise(id, 'up')}
            onMoveDown={(id) => handleMoveExercise(id, 'down')}
            onToggleComplete={handleToggleComplete}
            onToggleAllComplete={handleToggleAllComplete}
            onActiveChange={handleActiveChange}
            onUpdateSubReps={handleUpdateSubReps}
            onMenuAction={handleMenuAction}
            onOpenExerciseOptions={(id) => setActionSheetExerciseId(id)}
            onRowClick={(exerciseObj, setObj, badgeLabel) => {
              const rawWeightKg = Number((setObj as any).weightKg ?? (setObj as any).weight ?? 0);
              setQuickPadState({
                visible: true,
                exerciseId: exerciseObj.id,
                setId: setObj.id,
                field: 'weight',
                title: `${exerciseObj.name} · Série ${badgeLabel}`,
                initialValue: formatWeight(rawWeightKg, unit),
              });
            }}
            refExerciseName={getRefExerciseName}
            isPaired={isPaired}
            pairPosition={pairPosition}
            pairType={ex.supersetType}
          />
        </View>
      );
    },
    [
      draftExercises,
      unit,
      expandedMap,
      styles.exerciseBlock,
      handleToggleExpand,
      handleCycleRest,
      handleUpdateExerciseNote,
      handleReplaceExercise,
      handleMoveExercise,
      handleToggleComplete,
      handleToggleAllComplete,
      handleActiveChange,
      handleUpdateSubReps,
      handleMenuAction,
      getRefExerciseName,
    ]
  );

  const listHeader = useMemo(
    () => (
      <Card style={styles.metaCard}>
        <View style={styles.metaHeader}>
          <View style={styles.metaTitleRow}>
            <Clock size={16} color={colors.primaryText} strokeWidth={2.2} />
            <Text variant="bodyLarge" style={styles.metaTitle}>
              Duração e anotações
            </Text>
          </View>
          {sessionName ? (
            <Text variant="bodySmall" color="secondary" numberOfLines={1}>
              {sessionName}
            </Text>
          ) : null}
        </View>

        <View style={styles.durationRow}>
          <Text variant="bodyMedium" color="secondary">
            Duração (min)
          </Text>
          <View style={styles.durationStepper}>
            <Pressable
              onPress={() => handleStepDuration(-5)}
              style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressedOpacity]}
              accessibilityRole="button"
              accessibilityLabel="Diminuir 5 minutos"
            >
              <Minus size={15} color={colors.onSurface} strokeWidth={2.2} />
            </Pressable>
            <TextInput
              value={durationInput}
              onChangeText={(val) => {
                setDurationInput(val.replace(/[^0-9]/g, ''));
                setIsDirty(true);
              }}
              keyboardType="number-pad"
              returnKeyType="done"
              selectTextOnFocus
              style={styles.durationInput}
              accessibilityLabel="Duração da sessão em minutos"
            />
            <Pressable
              onPress={() => handleStepDuration(5)}
              style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressedOpacity]}
              accessibilityRole="button"
              accessibilityLabel="Aumentar 5 minutos"
            >
              <Plus size={15} color={colors.onSurface} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>

        <TextField
          label="Nota da sessão"
          value={noteInput}
          onChangeText={(val) => {
            setNoteInput(val);
            setIsDirty(true);
          }}
          placeholder="Como foi o treino? (opcional)"
          multiline
          numberOfLines={3}
          maxLength={400}
        />
      </Card>
    ),
    [colors, styles, sessionName, durationInput, noteInput, handleStepDuration]
  );

  const listFooter = useMemo(
    () => (
      <View style={styles.listFooter}>
        <Button
          title="Adicionar exercício"
          variant="secondary"
          icon={<Plus size={18} color={colors.onSurface} strokeWidth={2.2} />}
          onPress={handleOpenAddExercises}
        />
      </View>
    ),
    [colors.onSurface, styles.listFooter, handleOpenAddExercises]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.centerFallback}>
          <Text variant="bodyMedium" color="secondary">
            Carregando sessão...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Voltar"
          >
            <ArrowLeft size={22} color={colors.onSurface} strokeWidth={2.2} />
          </Pressable>
          <Text variant="headline" style={styles.headerTitle}>
            Editar sessão
          </Text>
          <View style={styles.headerRightSpacer} />
        </View>
        <View style={styles.centerFallback}>
          <Text variant="bodyMedium" color="secondary">
            Não foi possível carregar esta sessão para edição.
          </Text>
          <Button
            title="Voltar"
            variant="secondary"
            onPress={() => navigation.goBack()}
            style={{ marginTop: spacing.md }}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* HEADER */}
        <View style={styles.header}>
          <Pressable
            onPress={handleCancelPress}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressedOpacity]}
            accessibilityRole="button"
            accessibilityLabel="Cancelar edição"
          >
            <ArrowLeft size={22} color={colors.onSurface} strokeWidth={2.2} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text variant="headline" style={styles.headerTitle}>
              Editar sessão
            </Text>
            {isDirty && (
              <Text variant="labelSmall" style={styles.dirtyBadgeText}>
                Alterações não salvas
              </Text>
            )}
          </View>
          <View style={styles.headerRightSpacer} />
        </View>

        {/* LISTA DE EXERCÍCIOS */}
        <FlashList
          data={draftExercises}
          keyExtractor={(item) => item.id}
          getItemType={getExerciseItemType}
          extraData={expandedMap}
          renderItem={renderExerciseItem}
          ListHeaderComponent={listHeader}
          ListFooterComponent={listFooter}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(24, insets.bottom + 96) },
          ]}
        />

        {/* RODAPÉ FIXO DE EDIÇÃO */}
        <View
          style={[
            styles.editFooter,
            { paddingBottom: Math.max(16, insets.bottom + 8) },
          ]}
        >
          <Button
            title="Cancelar"
            variant="secondary"
            disabled={isSaving}
            onPress={handleCancelPress}
            style={styles.footerBtn}
          />
          <Button
            title="Salvar alterações"
            variant="primary"
            disabled={isSaving}
            loading={isSaving}
            onPress={handleSave}
            style={styles.footerBtnPrimary}
          />
        </View>
      </KeyboardAvoidingView>

      {/* SHEET: ADICIONAR SÉRIE */}
      <SetTypeSheet
        visible={addSetExerciseId !== null}
        mode="active"
        onClose={() => setAddSetExerciseId(null)}
        onSelect={handleAddSetFromOption}
        suggestedDropKg={suggestedDropKg}
        unit={unit}
        sets={addSetTargetEx?.sets}
      />

      {/* SHEET: OPÇÕES DO EXERCÍCIO */}
      <ActiveExerciseActionSheet
        visible={actionSheetExerciseId !== null}
        onClose={() => setActionSheetExerciseId(null)}
        exerciseName={actionSheetEx?.name}
        hasNote={Boolean(actionSheetEx?.note?.trim())}
        onEditNote={() => {
          if (!actionSheetEx) return;
          setExerciseNoteText(actionSheetEx.note ?? '');
          setNoteSheetExerciseId(actionSheetEx.id);
        }}
        onEditThisSession={() => {
          if (!actionSheetEx) return;
          setEditExerciseTargetId(actionSheetEx.id);
        }}
        onSkipExercise={() => {
          if (!actionSheetEx) return;
          setDraftExercises((prev) =>
            prev.map((ex) =>
              ex.id === actionSheetEx.id
                ? {
                    ...ex,
                    sets: ex.sets.map((s) => ({ ...s, completedAt: null })),
                  }
                : ex
            )
          );
          setIsDirty(true);
        }}
        onReplaceExercise={() => {
          if (!actionSheetEx) return;
          handleReplaceExercise(actionSheetEx.id);
        }}
        onRemoveExercise={() => {
          if (!actionSheetEx) return;
          setRemoveExerciseTargetId(actionSheetEx.id);
        }}
      />

      {/* SHEET: EDITAR METAS DESTE EXERCÍCIO NA SESSÃO */}
      <EditSessionExerciseSheet
        visible={editExerciseTargetId !== null}
        onClose={() => setEditExerciseTargetId(null)}
        exerciseName={editTargetEx?.name}
        initialTargetSets={editTargetEx?.targetSets ?? 3}
        initialRepMin={editTargetEx?.repMin ?? 8}
        initialRepMax={editTargetEx?.repMax ?? 12}
        initialRestS={editTargetEx?.restS ?? 90}
        initialIncrement={defaultIncrement}
        completedSetsCount={
          editTargetEx?.sets.filter((s) => s.completedAt !== null).length ?? 0
        }
        onSave={(data) => {
          if (!editTargetEx) return;
          setDraftExercises((prev) =>
            prev.map((ex) => {
              if (ex.id !== editTargetEx.id) return ex;
              let nextSets = [...ex.sets];
              if (data.targetSets > nextSets.length) {
                const last = nextSets[nextSets.length - 1];
                while (nextSets.length < data.targetSets) {
                  nextSets.push(
                    buildDefaultDraftSet(
                      ex.id,
                      nextSets.length + 1,
                      data.repMin,
                      data.repMax,
                      effectiveCompletedTimestamp,
                      {
                        weight: last?.weight ?? 20,
                        reps: data.repMin,
                      }
                    )
                  );
                }
              }
              return {
                ...ex,
                targetSets: data.targetSets,
                repMin: data.repMin,
                repMax: data.repMax,
                restS: data.restS,
                sets: nextSets,
              };
            })
          );
          setEditExerciseTargetId(null);
          setIsDirty(true);
        }}
        onRemove={() => {
          if (!editTargetEx) return;
          setEditExerciseTargetId(null);
          setRemoveExerciseTargetId(editTargetEx.id);
        }}
      />

      {/* SHEET: NOTA DO EXERCÍCIO (APENAS session_exercises.note) */}
      <BottomSheet
        visible={noteSheetExerciseId !== null}
        onClose={() => setNoteSheetExerciseId(null)}
      >
        <View style={styles.noteSheetContent}>
          <View style={styles.noteSheetHeader}>
            <StickyNote size={18} color={colors.primaryText} strokeWidth={2.2} />
            <Text variant="bodyLarge" style={styles.noteSheetTitle}>
              Nota de {noteTargetEx?.name ?? 'exercício'}
            </Text>
          </View>
          <Text variant="bodySmall" color="secondary" style={{ marginBottom: spacing.sm }}>
            Salva apenas nesta sessão (não altera o template do treino).
          </Text>
          <TextField
            value={exerciseNoteText}
            onChangeText={setExerciseNoteText}
            placeholder="Ex.: banco no furo 3, pegada neutra..."
            multiline
            numberOfLines={3}
            maxLength={300}
          />
          <View style={styles.noteSheetActions}>
            <Button
              title="Cancelar"
              variant="secondary"
              onPress={() => setNoteSheetExerciseId(null)}
              style={styles.footerBtn}
            />
            <Button
              title="Aplicar"
              variant="primary"
              onPress={() => {
                if (noteSheetExerciseId) {
                  handleUpdateExerciseNote(noteSheetExerciseId, exerciseNoteText);
                }
                setNoteSheetExerciseId(null);
              }}
              style={styles.footerBtnPrimary}
            />
          </View>
        </View>
      </BottomSheet>

      {/* QUICK NUMBER PAD SHEET */}
      {quickPadState && (
        <QuickNumberPadSheet
          visible={quickPadState.visible}
          onClose={() => setQuickPadState(null)}
          title={quickPadState.title}
          initialValue={quickPadState.initialValue}
          type={quickPadState.field}
          unit={unit}
          onConfirm={(num) => {
            handleActiveChange(
              quickPadState.exerciseId,
              quickPadState.setId,
              quickPadState.field,
              num
            );
            setQuickPadState(null);
          }}
        />
      )}

      {/* MODAL: DESCARTAR ALTERAÇÕES */}
      <ConfirmModal
        visible={discardModalVisible}
        title="Descartar alterações?"
        description="Você tem alterações não salvas nesta sessão. Se sair agora, elas serão perdidas."
        confirmLabel="Descartar"
        cancelLabel="Continuar editando"
        isDanger
        onConfirm={handleConfirmDiscard}
        onCancel={() => {
          pendingNavActionRef.current = null;
          setDiscardModalVisible(false);
        }}
      />

      {/* MODAL: REMOVER EXERCÍCIO */}
      <ConfirmModal
        visible={removeExerciseTargetId !== null}
        title="Remover exercício?"
        description="Todas as séries deste exercício nesta sessão serão removidas ao salvar."
        confirmLabel="Remover"
        cancelLabel="Cancelar"
        isDanger
        onConfirm={handleConfirmRemoveExercise}
        onCancel={() => setRemoveExerciseTargetId(null)}
      />

      <Toast
        visible={toastVisible}
        message={toastMessage}
        onDismiss={() => setToastVisible(false)}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flexOne: {
      flex: 1,
    },
    centerFallback: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outlineVariant,
      backgroundColor: colors.background,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerCenter: {
      flex: 1,
      alignItems: 'center',
    },
    headerTitle: {
      fontFamily: fontFamilies.outfitBold,
      color: colors.onSurface,
    },
    dirtyBadgeText: {
      color: colors.primaryText,
      marginTop: 2,
    },
    headerRightSpacer: {
      width: 40,
    },
    pressedOpacity: {
      opacity: 0.7,
    },
    listContent: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.md,
    },
    metaCard: {
      padding: spacing.md,
      marginBottom: spacing.md,
      gap: spacing.md,
    },
    metaHeader: {
      gap: 2,
    },
    metaTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    metaTitle: {
      fontFamily: fontFamilies.outfitSemiBold,
      color: colors.onSurface,
    },
    durationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    durationStepper: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    stepperBtn: {
      width: 38,
      height: 38,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    durationInput: {
      minWidth: 60,
      height: 38,
      paddingHorizontal: spacing.sm,
      paddingVertical: 0,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.outline,
      backgroundColor: colors.surfaceContainerLowest,
      color: colors.onSurface,
      fontFamily: fontFamilies.outfitSemiBold,
      fontSize: 16,
      lineHeight: 20,
      textAlign: 'center',
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    exerciseBlock: {
      marginBottom: spacing.md,
    },
    listFooter: {
      marginTop: spacing.xs,
      marginBottom: spacing.lg,
    },
    editFooter: {
      flexDirection: 'row',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.outlineVariant,
      backgroundColor: withAlpha(colors.surfaceContainer, 0.98),
    },
    footerBtn: {
      flex: 1,
    },
    footerBtnPrimary: {
      flex: 1.4,
    },
    noteSheetContent: {
      padding: spacing.md,
    },
    noteSheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginBottom: spacing.xs,
    },
    noteSheetTitle: {
      fontFamily: fontFamilies.outfitSemiBold,
      color: colors.onSurface,
    },
    noteSheetActions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.md,
    },
  });

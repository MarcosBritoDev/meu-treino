import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Modal,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X,
  Radio,
  Play,
  Pause,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Undo2,
  Check,
  AlertTriangle,
} from 'lucide-react-native';
import { triggerHaptic } from '../haptics';
import { Unit, formatWeight } from '../../domain/sessionMath';
import {
  parseTechniqueConfig,
  parseSubReps,
  sumSubReps,
  ClusterConfig,
  MuscleRoundConfig,
  MyoRepsConfig,
  RestPauseConfig,
  DEFAULT_CLUSTER_CONFIG,
  DEFAULT_MUSCLE_ROUND_CONFIG,
  DEFAULT_MYO_REPS_CONFIG,
  DEFAULT_REST_PAUSE_CONFIG,
} from '../../domain/techniqueMath';
import { F } from './tokens';

export interface TechniqueDockSetProps {
  id: string;
  type: string;
  weight?: number;
  weightKg?: number;
  reps?: number;
  technique_config?: string | null;
  techniqueConfig?: string | null;
  sub_reps?: string | null;
  subReps?: string | null;
}

export interface TechniqueDockProps {
  set: TechniqueDockSetProps;
  exerciseName?: string;
  unit: Unit;
  onClose: () => void;
  onFinishSet: (subReps: number[], stoppedByMin: boolean) => void;
  onUpdateSubReps?: (subReps: number[]) => void;
}

type HandsFreePhase = 'prep' | 'work' | 'rest' | 'review';

export const TechniqueDock = React.memo(function TechniqueDock({
  set,
  exerciseName,
  unit,
  onClose,
  onFinishSet,
  onUpdateSubReps,
}: TechniqueDockProps) {
  const insets = useSafeAreaInsets();
  const setType = set.type || 'cluster';
  const rawCfg = set.technique_config ?? set.techniqueConfig;

  // 1. Configurações da técnica
  const clusterCfg = useMemo(
    () =>
      setType === 'cluster'
        ? parseTechniqueConfig<ClusterConfig>('cluster', rawCfg) || DEFAULT_CLUSTER_CONFIG
        : null,
    [setType, rawCfg]
  );
  const muscleRoundCfg = useMemo(
    () =>
      setType === 'muscle_round'
        ? parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg) ||
        DEFAULT_MUSCLE_ROUND_CONFIG
        : null,
    [setType, rawCfg]
  );
  const myoRepsCfg = useMemo(
    () =>
      setType === 'myo_reps'
        ? parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg) || DEFAULT_MYO_REPS_CONFIG
        : null,
    [setType, rawCfg]
  );
  const restPauseCfg = useMemo(
    () =>
      setType === 'rest_pause'
        ? parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg) || DEFAULT_REST_PAUSE_CONFIG
        : null,
    [setType, rawCfg]
  );

  const totalBlocks = useMemo(() => {
    if (setType === 'cluster') return clusterCfg?.blocks || 4;
    if (setType === 'muscle_round') return muscleRoundCfg?.blocks || 6;
    if (setType === 'myo_reps') return 1 + (myoRepsCfg?.max_mini_sets || 5);
    if (setType === 'rest_pause') return 1 + (restPauseCfg?.pauses || 2);
    return 4;
  }, [setType, clusterCfg, muscleRoundCfg, myoRepsCfg, restPauseCfg]);

  const intraRestS = useMemo(() => {
    if (setType === 'cluster') return clusterCfg?.intra_rest_s || 15;
    if (setType === 'muscle_round') return muscleRoundCfg?.intra_rest_s || 10;
    if (setType === 'myo_reps') return myoRepsCfg?.intra_rest_s || 15;
    if (setType === 'rest_pause') return restPauseCfg?.intra_rest_s || 15;
    return 15;
  }, [setType, clusterCfg, muscleRoundCfg, myoRepsCfg, restPauseCfg]);

  const targetBlockReps = useMemo(() => {
    if (setType === 'cluster') return clusterCfg?.block_reps || 2;
    if (setType === 'muscle_round') return muscleRoundCfg?.block_reps || 4;
    return 4;
  }, [setType, clusterCfg, muscleRoundCfg]);

  const canHandsFree = setType === 'cluster' || setType === 'muscle_round';

  // 2. Estado de blocos realizados
  const initialSubReps = useMemo(
    () => parseSubReps(set.sub_reps ?? set.subReps),
    [set.sub_reps, set.subReps]
  );
  const [subReps, setSubReps] = useState<number[]>(initialSubReps);

  const subRepsRef = useRef<number[]>(initialSubReps);
  const onUpdateSubRepsRef = useRef(onUpdateSubReps);
  useEffect(() => {
    onUpdateSubRepsRef.current = onUpdateSubReps;
  }, [onUpdateSubReps]);

  useEffect(() => {
    const parsed = parseSubReps(set.sub_reps ?? set.subReps);
    subRepsRef.current = parsed;
    setSubReps(parsed);
  }, [set.id, set.sub_reps, set.subReps]);

  const currentBlockIdx = subReps.length;

  // 3. Valor padrão para o próximo bloco no stepper
  // 3. Valor padrão para o próximo bloco no stepper (sempre baseado na meta da técnica, nunca no total set.reps)
  const getDefaultRepsForBlock = (idx: number): number => {
    if (setType === 'cluster') return clusterCfg?.block_reps || 2;
    if (setType === 'muscle_round') return muscleRoundCfg?.block_reps || 4;
    if (setType === 'myo_reps') {
      if (idx === 0) {
        const minA = myoRepsCfg?.activation_min || 12;
        const maxA = myoRepsCfg?.activation_max || 20;
        if (minA === 12 && maxA === 20) return 15;
        return Math.round((minA + maxA) / 2) || 15;
      }
      return myoRepsCfg?.mini_target_reps || 4;
    }
    if (setType === 'rest_pause') {
      if (idx === 0) return 8;
      return 3;
    }
    return 4;
  };

  const [stepperValue, setStepperValue] = useState<number>(() =>
    getDefaultRepsForBlock(initialSubReps.length)
  );
  const restoreValRef = useRef<number | null>(null);

  useEffect(() => {
    setStepperValue(restoreValRef.current ?? getDefaultRepsForBlock(subReps.length));
    restoreValRef.current = null;
  }, [set.id, subReps.length, setType]);

  // 4. Modo Manual: Pausa intra-série baseada em timestamp real (zero drift)
  const [isManualResting, setIsManualResting] = useState<boolean>(false);
  const [manualRestRemaining, setManualRestRemaining] = useState<number>(0);
  const manualEndAtRef = useRef<number>(0);
  const manualLastSecRef = useRef<number>(0);

  const stopManualRest = () => {
    manualEndAtRef.current = 0;
    manualLastSecRef.current = 0;
    setIsManualResting(false);
    setManualRestRemaining(0);
  };

  useEffect(() => {
    if (!isManualResting) return;

    const timer = setInterval(() => {
      const msLeft = manualEndAtRef.current - Date.now();
      const secLeft = Math.max(0, Math.ceil(msLeft / 1000));

      if (secLeft !== manualLastSecRef.current) {
        manualLastSecRef.current = secLeft;
        setManualRestRemaining(secLeft);

        if (secLeft === 3 || secLeft === 2 || secLeft === 1) {
          triggerHaptic('light');
        }
        if (secLeft <= 0) {
          triggerHaptic('success');
          setIsManualResting(false);
        }
      }
    }, 50);

    return () => clearInterval(timer);
  }, [isManualResting]);

  // 5. Modo Mãos Livres (Piloto Automático baseado em timestamp real)
  const [handsFree, setHandsFree] = useState<boolean>(false);
  const [hfPhase, setHfPhase] = useState<HandsFreePhase>('prep');
  const [hfPaused, setHfPaused] = useState<boolean>(false);
  const [hfRemaining, setHfRemaining] = useState<number>(3);
  const [fullScreenVisible, setFullScreenVisible] = useState<boolean>(false);

  const hfPhaseRef = useRef<HandsFreePhase>('prep');
  const hfEndAtRef = useRef<number>(0);
  const hfPausedMsRef = useRef<number>(0);
  const hfLastSecRef = useRef<number>(3);

  const [adjustBlockModal, setAdjustBlockModal] = useState<{ index: number; val: number } | null>(
    null
  );

  // Duração ágil de execução (~2.5s por rep: 6s para Cluster de 2 reps, 10s para Muscle-Round de 4 reps)
  const workDuration = useMemo(() => {
    return Math.min(16, Math.max(6, Math.round(targetBlockReps * 2.5)));
  }, [targetBlockReps]);

  const startHfPhase = (nextPhase: HandsFreePhase, durationSec: number) => {
    setHfPaused(false); // toda fase nova começa rodando
    hfPausedMsRef.current = 0;
    hfPhaseRef.current = nextPhase;
    setHfPhase(nextPhase);
    if (nextPhase === 'review') {
      hfEndAtRef.current = 0;
      hfLastSecRef.current = 0;
      setHfRemaining(0);
      setFullScreenVisible(false);
      return;
    }
    hfEndAtRef.current = Date.now() + durationSec * 1000;
    hfLastSecRef.current = durationSec;
    setHfRemaining(durationSec);
  };

  // Conclui o bloco atual do Mãos Livres (seja por timer ou pelo botão "Terminei")
  const completeCurrentHfWorkBlock = () => {
    if (hfPhaseRef.current !== 'work') return;
    const nextSubReps = [...subRepsRef.current, targetBlockReps];
    subRepsRef.current = nextSubReps;
    setSubReps(nextSubReps);
    onUpdateSubRepsRef.current?.(nextSubReps);

    if (nextSubReps.length >= totalBlocks) {
      triggerHaptic('success');
      startHfPhase('review', 0);
    } else {
      triggerHaptic('medium');
      startHfPhase('rest', intraRestS);
    }
  };

  const toggleHandsFree = () => {
    triggerHaptic('light');
    if (!handsFree) {
      stopManualRest();
      setHandsFree(true);
      setHfPaused(false);
      if (subRepsRef.current.length >= totalBlocks) {
        startHfPhase('review', 0);
      } else {
        startHfPhase('prep', 3);
      }
    } else {
      setHandsFree(false);
      setHfPaused(false);
      setFullScreenVisible(false);
      stopManualRest();
    }
  };

  const handleToggleHfPause = () => {
    triggerHaptic('light');
    if (!hfPaused) {
      // Retoma com o segundo mostrado na tela por inteiro
      hfPausedMsRef.current = hfLastSecRef.current * 1000;
      setHfPaused(true);
    } else {
      hfEndAtRef.current = Date.now() + hfPausedMsRef.current;
      setHfPaused(false);
    }
  };

  const handleResumeFromReview = () => {
    triggerHaptic('light');
    setHfPaused(false);
    startHfPhase('prep', 3);
  };

  // Reseta timers e modais caso o usuário troque de série com o dock aberto
  useEffect(() => {
    stopManualRest();
    setHandsFree(false);
    setHfPaused(false);
    setFullScreenVisible(false);
    setAdjustBlockModal(null);
  }, [set.id]);

  // Timer do Mãos Livres: 1 único interval leve (50ms), renderizando só na virada do segundo
  useEffect(() => {
    if (!handsFree || hfPaused || hfPhase === 'review') return;

    const timer = setInterval(() => {
      const msLeft = hfEndAtRef.current - Date.now();
      const secLeft = Math.max(0, Math.ceil(msLeft / 1000));

      if (secLeft === hfLastSecRef.current) return;
      hfLastSecRef.current = secLeft;

      if (secLeft > 0) {
        setHfRemaining(secLeft);
        if (
          (hfPhaseRef.current === 'prep' || hfPhaseRef.current === 'rest') &&
          secLeft <= 3
        ) {
          triggerHaptic('light');
        }
        return;
      }

      const phase = hfPhaseRef.current;
      if (phase === 'prep' || phase === 'rest') {
        triggerHaptic('medium');
        startHfPhase('work', workDuration);
      } else if (phase === 'work') {
        completeCurrentHfWorkBlock();
      }
    }, 50);

    return () => clearInterval(timer);
  }, [handsFree, hfPaused, hfPhase, totalBlocks, workDuration, intraRestS, targetBlockReps]);

  // 6. Desfazer último bloco (modo manual)
  const handleUndoLastBlock = () => {
    if (subReps.length === 0) return;
    triggerHaptic('light');
    stopManualRest();
    const removedVal = subReps[subReps.length - 1];
    const nextSubs = subReps.slice(0, -1);
    subRepsRef.current = nextSubs;
    setSubReps(nextSubs);
    onUpdateSubReps?.(nextSubs);
    restoreValRef.current = removedVal;
  };

  // 7. Dados visuais do cabeçalho
  let techBadge = 'CL';
  let techName = 'Cluster';
  let badgeBg = 'rgba(255, 122, 89, 0.15)';
  let badgeTextColor = '#FF7A59';

  if (setType === 'muscle_round') {
    techBadge = 'MR';
    techName = 'Muscle-Round';
    badgeBg = 'rgba(255, 122, 89, 0.15)';
    badgeTextColor = '#FF7A59';
  } else if (setType === 'myo_reps') {
    techBadge = 'MYO';
    techName = 'Myo-Reps';
    badgeBg = 'rgba(123, 201, 143, 0.15)';
    badgeTextColor = '#7BC98F';
  } else if (setType === 'rest_pause') {
    techBadge = 'RP';
    techName = 'Rest-Pause';
    badgeBg = 'rgba(255, 107, 107, 0.15)';
    badgeTextColor = '#FF6B6B';
  }

  const rawWeight = set.weightKg ?? set.weight;
  const weightText =
    rawWeight !== undefined && rawWeight !== null
      ? `${formatWeight(rawWeight, unit)} ${unit}`
      : `0 ${unit}`;

  // 8. Lógica do botão principal do modo Manual
  const myoMinTarget = myoRepsCfg?.mini_target_reps || 4;
  const isMyoRepsBelowMin =
    setType === 'myo_reps' &&
    currentBlockIdx >= 1 &&
    myoRepsCfg !== null &&
    stepperValue < myoMinTarget;

  const isLastBlock = currentBlockIdx >= totalBlocks - 1;
  const totalRepsWithCurrent = sumSubReps([...subReps, stepperValue]);

  const handleManualMainPress = () => {
    if (isMyoRepsBelowMin) {
      triggerHaptic('warning');
      const finalSubs = [...subReps, stepperValue];
      onFinishSet(finalSubs, true);
    } else if (isLastBlock) {
      triggerHaptic('success');
      const finalSubs = [...subReps, stepperValue];
      onFinishSet(finalSubs, false);
    } else {
      triggerHaptic('medium');
      const nextSubs = [...subReps, stepperValue];
      subRepsRef.current = nextSubs;
      setSubReps(nextSubs);
      onUpdateSubReps?.(nextSubs);

      manualEndAtRef.current = Date.now() + intraRestS * 1000;
      manualLastSecRef.current = intraRestS;
      setManualRestRemaining(intraRestS);
      setIsManualResting(true);
    }
  };

  // 9. Texto de status com meta clara e legível
  const displayBlockNumber = Math.min(subReps.length + 1, totalBlocks);
  let progressStatusText = '';
  if (handsFree) {
    if (hfPhase === 'prep') {
      progressStatusText = `Prepare-se · bloco ${displayBlockNumber} de ${totalBlocks}`;
    } else if (hfPhase === 'work') {
      progressStatusText = `Bloco ${displayBlockNumber} de ${totalBlocks} · meta ${targetBlockReps} reps`;
    } else if (hfPhase === 'rest') {
      progressStatusText = `Pausa curta · próximo bloco ${displayBlockNumber} de ${totalBlocks}`;
    } else if (hfPhase === 'review') {
      progressStatusText =
        subReps.length > 0
          ? `Revisão · ${subReps.length} de ${totalBlocks} blocos`
          : 'Nenhum bloco registrado ainda';
    }
  } else if (isManualResting) {
    progressStatusText = `Pausa curta · próximo bloco ${displayBlockNumber} de ${totalBlocks}`;
  } else {
    if (setType === 'myo_reps') {
      const minA = myoRepsCfg?.activation_min || 12;
      const maxA = myoRepsCfg?.activation_max || 20;
      progressStatusText =
        currentBlockIdx === 0
          ? `Ativação · meta ${minA}–${maxA} reps`
          : `Mini-série ${currentBlockIdx} de ${myoRepsCfg?.max_mini_sets || 5} · mín. ${myoMinTarget} reps`;
    } else if (setType === 'rest_pause') {
      progressStatusText =
        currentBlockIdx === 0
          ? 'Série base · até a falha'
          : `Rest-Pause ${currentBlockIdx} de ${restPauseCfg?.pauses || 2} · até a falha`;
    } else {
      progressStatusText = `Bloco ${displayBlockNumber} de ${totalBlocks} · meta ${targetBlockReps} reps`;
    }
  }

  return (
    <View style={[s.container, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {/* 1. CABEÇALHO COMPACTO DO DOCK */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          <View style={[s.techBadge, { backgroundColor: badgeBg }]}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[s.techBadgeText, { color: badgeTextColor }]}
            >
              {techBadge}
            </Text>
          </View>
          <Text style={s.techNameText} numberOfLines={1}>
            {techName}
          </Text>
          <Text style={s.weightText} numberOfLines={1}>
            {weightText}
          </Text>
        </View>

        <View style={s.headerRight}>
          {canHandsFree && (
            <Pressable
              onPress={toggleHandsFree}
              style={[s.handsFreeChip, handsFree && s.handsFreeChipActive]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={
                handsFree ? 'Voltar ao modo manual' : 'Ativar modo mãos livres'
              }
            >
              <Radio size={13} color={handsFree ? '#1A1715' : '#B7ADA3'} />
              <Text style={[s.handsFreeChipText, handsFree && s.handsFreeChipTextActive]}>
                Mãos livres
              </Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              triggerHaptic('light');
              stopManualRest();
              onClose();
            }}
            style={s.closeBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Fechar dock da técnica"
          >
            <X size={20} color="#B7ADA3" />
          </Pressable>
        </View>
      </View>

      {/* 2. BARRA DE PROGRESSO SEGMENTADA (SEGMENTOS CONCLUÍDOS SÃO EDITÁVEIS) */}
      <View style={s.progressSection}>
        <View style={s.segmentTrack}>
          {Array.from({ length: totalBlocks }).map((_, idx) => {
            const isDone = idx < subReps.length;
            const isCurrent = idx === subReps.length;
            if (isDone) {
              return (
                <Pressable
                  key={idx}
                  onPress={() => {
                    triggerHaptic('selection');
                    setAdjustBlockModal({ index: idx, val: subReps[idx] });
                  }}
                  hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
                  style={[s.segmentBar, s.segmentBarDone]}
                  accessibilityRole="button"
                  accessibilityLabel={`Editar bloco ${idx + 1}, ${subReps[idx]} repetições`}
                />
              );
            }
            return (
              <View
                key={idx}
                style={[
                  s.segmentBar,
                  isCurrent ? s.segmentBarCurrent : s.segmentBarPending,
                ]}
              />
            );
          })}
        </View>

        <View style={s.progressLabelsRow}>
          <Text style={s.progressStatusText} numberOfLines={1}>
            {progressStatusText}
          </Text>

          <View style={s.progressRightMeta}>
            {subReps.length > 0 && (
              <Pressable
                onPress={() => {
                  triggerHaptic('selection');
                  const lastIdx = subReps.length - 1;
                  setAdjustBlockModal({ index: lastIdx, val: subReps[lastIdx] });
                }}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`Blocos concluídos: ${subReps.join(' mais ')}. Toque para editar`}
              >
                <Text style={s.progressSummaryText} numberOfLines={1}>
                  {subReps.join('+')}
                </Text>
              </Pressable>
            )}

            {!handsFree && subReps.length > 0 && (
              <Pressable
                onPress={handleUndoLastBlock}
                style={({ pressed }) => [s.undoChip, pressed && { opacity: 0.7 }]}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Desfazer último bloco"
              >
                <Undo2 size={12} color="#B7ADA3" />
                <Text style={s.undoChipText}>Desfazer</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>

      {/* AVISO CLARO DE ENCERRAMENTO NO MYO-REPS (SEM USAR ÂMBAR DE PR) */}
      {!handsFree && !isManualResting && isMyoRepsBelowMin && (
        <View style={s.myoWarningBanner}>
          <AlertTriangle size={14} color="#FF6B6B" />
          <Text style={s.myoWarningText} numberOfLines={1}>
            {`Abaixo do mínimo (${myoMinTarget} reps) · encerrará a série`}
          </Text>
        </View>
      )}

      {/* 3. CONTEÚDO PRINCIPAL (MODO MANUAL VS MODO MÃOS LIVRES) */}
      {!handsFree ? (
        <View style={s.actionRow}>
          {isManualResting ? (
            <View style={s.restActiveWrap}>
              <View style={s.restTimerCol}>
                <Text style={s.restCountdownDigits}>
                  {`${String(manualRestRemaining).padStart(2, '0')}s`}
                </Text>
                <Text style={s.restSubText}>Pausa curta</Text>
              </View>
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  stopManualRest();
                }}
                style={({ pressed }) => [s.skipRestBtn, pressed && { opacity: 0.8 }]}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Pular pausa intra-série"
              >
                <Text style={s.skipRestBtnText}>Pular</Text>
              </Pressable>
            </View>
          ) : (
            <View style={s.manualControlsRow}>
              <View style={s.stepperBox}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setStepperValue((v) => Math.max(0, v - 1));
                  }}
                  style={({ pressed }) => [s.stepperBtn, pressed && s.stepperBtnPressed]}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir repetições"
                >
                  <Minus size={18} color="#F5EFE8" strokeWidth={2.4} />
                </Pressable>

                <View style={s.stepperValCol}>
                  <Text style={s.stepperValText}>{stepperValue}</Text>
                  <Text style={s.stepperUnitText}>
                    {stepperValue === 1 ? 'rep' : 'reps'}
                  </Text>
                </View>

                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setStepperValue((v) => v + 1);
                  }}
                  style={({ pressed }) => [s.stepperBtn, pressed && s.stepperBtnPressed]}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar repetições"
                >
                  <Plus size={18} color="#F5EFE8" strokeWidth={2.4} />
                </Pressable>
              </View>

              <Pressable
                onPress={handleManualMainPress}
                style={({ pressed }) => [
                  s.mainActionBtn,
                  isMyoRepsBelowMin
                    ? s.mainActionBtnAlert
                    : isLastBlock
                      ? s.mainActionBtnGreen
                      : s.mainActionBtnCoral,
                  pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  isMyoRepsBelowMin
                    ? 'Abaixo do mínimo, encerrar e salvar série'
                    : isLastBlock
                      ? `Finalizar série com ${totalRepsWithCurrent} repetições`
                      : `Concluir bloco e pausar ${intraRestS} segundos`
                }
              >
                <Text style={s.mainActionBtnText} numberOfLines={1}>
                  {isMyoRepsBelowMin
                    ? 'Encerrar série'
                    : isLastBlock
                      ? `Finalizar (${totalRepsWithCurrent})`
                      : `Feito · Pausar ${intraRestS}s`}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : (
        <View style={s.actionRow}>
          {hfPhase === 'review' ? (
            <View style={s.reviewContainer}>
              {subReps.length > 0 && (
                <View style={s.reviewPillsRow}>
                  {subReps.map((reps, idx) => (
                    <Pressable
                      key={idx}
                      onPress={() => {
                        triggerHaptic('selection');
                        setAdjustBlockModal({ index: idx, val: reps });
                      }}
                      style={s.reviewPill}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Bloco ${idx + 1}: ${reps} reps. Toque para ajustar.`}
                    >
                      <Text style={s.reviewPillText}>{reps}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <View style={s.reviewActionsRow}>
                {subReps.length < totalBlocks && (
                  <Pressable
                    onPress={handleResumeFromReview}
                    style={({ pressed }) => [
                      s.reviewResumeBtn,
                      pressed && { opacity: 0.8 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Continuar blocos restantes"
                  >
                    <Text style={s.reviewResumeBtnText}>Continuar</Text>
                  </Pressable>
                )}

                <Pressable
                  disabled={subReps.length === 0}
                  onPress={() => {
                    triggerHaptic('success');
                    onFinishSet(subReps, false);
                  }}
                  style={({ pressed }) => [
                    s.mainActionBtn,
                    s.mainActionBtnGreen,
                    subReps.length === 0 && s.mainActionBtnDisabled,
                    pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={
                    subReps.length === 0
                      ? 'Conclua ao menos um bloco para salvar'
                      : `Salvar série com ${sumSubReps(subReps)} repetições`
                  }
                >
                  <Text style={s.mainActionBtnText} numberOfLines={1}>
                    {subReps.length === 0
                      ? 'Nenhum bloco feito'
                      : `Salvar (${sumSubReps(subReps)} reps)`}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={s.hfActiveRow}>
              <View style={s.hfTimerGroup}>
                <Text style={s.hfTimerText}>
                  {`${String(hfRemaining).padStart(2, '0')}s`}
                </Text>
                <View
                  style={[
                    s.hfPhaseBadge,
                    hfPhase === 'work' ? s.hfPhaseWork : s.hfPhaseRest,
                  ]}
                >
                  <Text
                    style={[
                      s.hfPhaseBadgeText,
                      hfPhase === 'work' ? s.hfPhaseWorkText : s.hfPhaseRestText,
                    ]}
                  >
                    {hfPhase === 'prep'
                      ? 'Início'
                      : hfPhase === 'work'
                        ? `Faça ${targetBlockReps}`
                        : 'Pausa'}
                  </Text>
                </View>
              </View>

              <View style={s.hfControlsGroup}>
                {hfPhase === 'work' && (
                  <Pressable
                    onPress={completeCurrentHfWorkBlock}
                    style={({ pressed }) => [
                      s.hfDoneNowBtn,
                      pressed && { opacity: 0.85 },
                    ]}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel="Terminei o bloco, iniciar pausa agora"
                  >
                    <Check size={15} color="#1A1715" strokeWidth={2.8} />
                    <Text style={s.hfDoneNowBtnText}>Terminei</Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={handleToggleHfPause}
                  style={({ pressed }) => [s.hfIconBtn, pressed && { opacity: 0.7 }]}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={hfPaused ? 'Retomar mãos livres' : 'Pausar mãos livres'}
                >
                  {hfPaused ? (
                    <Play size={18} color="#F5EFE8" fill="#F5EFE8" />
                  ) : (
                    <Pause size={18} color="#F5EFE8" fill="#F5EFE8" />
                  )}
                </Pressable>

                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    setFullScreenVisible(true);
                  }}
                  style={({ pressed }) => [s.hfScreenBtn, pressed && { opacity: 0.7 }]}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Abrir modo tela cheia de alto contraste"
                >
                  <Maximize2 size={16} color="#F5EFE8" />
                  {hfPhase !== 'work' && <Text style={s.hfScreenBtnText}>Tela</Text>}
                </Pressable>
              </View>
            </View>
          )}
        </View>
      )}

      {/* 4. MODAL TELA CHEIA DE ALTO CONTRASTE */}
      <Modal
        visible={fullScreenVisible}
        animationType="fade"
        onRequestClose={() => setFullScreenVisible(false)}
      >
        <View
          style={[
            s.fullScreenContainer,
            {
              paddingTop: Math.max(insets.top, 24),
              paddingBottom: Math.max(insets.bottom, 24),
            },
          ]}
        >
          <View style={s.fullScreenHeader}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={s.fullScreenExerciseName} numberOfLines={1}>
                {exerciseName || 'Exercício'}
              </Text>
              <Text style={s.fullScreenTechSubtitle}>{`${techName} · ${weightText}`}</Text>
            </View>

            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setFullScreenVisible(false);
              }}
              style={s.fullScreenMinimizeBtn}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Minimizar tela cheia"
            >
              <Minimize2 size={24} color="#F5EFE8" />
            </Pressable>
          </View>

          <View style={s.fullScreenCenter}>
            <View
              style={[
                s.fullScreenPhasePill,
                hfPhase === 'work' ? s.hfPhaseWork : s.hfPhaseRest,
              ]}
            >
              <Text
                style={[
                  s.fullScreenPhasePillText,
                  hfPhase === 'work' ? s.hfPhaseWorkText : s.hfPhaseRestText,
                ]}
              >
                {hfPhase === 'prep'
                  ? 'Prepare-se'
                  : hfPhase === 'work'
                    ? `Execute ${targetBlockReps} reps`
                    : 'Pausa curta'}
              </Text>
            </View>

            <Text
              style={[
                s.fullScreenGiantTimer,
                hfPhase === 'work' ? s.fullScreenTimerWork : s.fullScreenTimerRest,
              ]}
            >
              {String(hfRemaining).padStart(2, '0')}
            </Text>

            <Text style={s.fullScreenBlockInfo}>
              {`Bloco ${displayBlockNumber} de ${totalBlocks}`}
            </Text>
          </View>

          <View style={s.fullScreenBottomStack}>
            {hfPhase === 'work' && (
              <Pressable
                onPress={completeCurrentHfWorkBlock}
                style={({ pressed }) => [
                  s.fullScreenDoneNowBtn,
                  pressed && { opacity: 0.85 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Terminei o bloco, iniciar pausa agora"
              >
                <Check size={20} color="#1A1715" strokeWidth={2.8} />
                <Text style={s.fullScreenDoneNowBtnText}>Terminei o bloco</Text>
              </Pressable>
            )}

            <View style={s.fullScreenActionsRow}>
              <Pressable
                onPress={handleToggleHfPause}
                style={({ pressed }) => [
                  s.fullScreenSecondaryBtn,
                  pressed && { opacity: 0.8 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={hfPaused ? 'Retomar' : 'Pausar'}
              >
                <Text style={s.fullScreenSecondaryBtnText}>
                  {hfPaused ? 'Retomar' : 'Pausar'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  startHfPhase('review', 0);
                }}
                style={({ pressed }) => [s.fullScreenPrimaryBtn, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                accessibilityLabel="Revisar blocos concluídos"
              >
                <Text style={s.fullScreenPrimaryBtnText}>Revisar blocos</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 5. MODAL DE AJUSTE RÁPIDO DE REPS (FUNCIONA NO MANUAL E NA REVISÃO) */}
      {adjustBlockModal !== null && (
        <Modal
          transparent
          visible={adjustBlockModal !== null}
          animationType="fade"
          onRequestClose={() => setAdjustBlockModal(null)}
        >
          <Pressable style={s.modalOverlay} onPress={() => setAdjustBlockModal(null)}>
            <Pressable style={s.adjustCard} onPress={(e) => e.stopPropagation()}>
              <Text style={s.adjustCardTitle}>
                {`Ajustar bloco ${adjustBlockModal.index + 1}`}
              </Text>

              <View style={s.adjustStepperRow}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setAdjustBlockModal((prev) =>
                      prev ? { ...prev, val: Math.max(0, prev.val - 1) } : null
                    );
                  }}
                  style={s.stepperBtn}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir repetições"
                >
                  <Minus size={20} color="#F5EFE8" />
                </Pressable>

                <View style={s.stepperValCol}>
                  <Text style={s.adjustValText}>{adjustBlockModal.val}</Text>
                  <Text style={s.stepperUnitText}>
                    {adjustBlockModal.val === 1 ? 'rep' : 'reps'}
                  </Text>
                </View>

                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setAdjustBlockModal((prev) =>
                      prev ? { ...prev, val: prev.val + 1 } : null
                    );
                  }}
                  style={s.stepperBtn}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar repetições"
                >
                  <Plus size={20} color="#F5EFE8" />
                </Pressable>
              </View>

              <View style={s.adjustActionsRow}>
                <Pressable
                  onPress={() => setAdjustBlockModal(null)}
                  style={s.adjustCancelBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Cancelar ajuste"
                >
                  <Text style={s.adjustCancelBtnText}>Cancelar</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    if (adjustBlockModal) {
                      const updated = [...subReps];
                      updated[adjustBlockModal.index] = adjustBlockModal.val;
                      subRepsRef.current = updated;
                      setSubReps(updated);
                      onUpdateSubReps?.(updated);
                    }
                    setAdjustBlockModal(null);
                  }}
                  style={s.adjustConfirmBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Confirmar ajuste"
                >
                  <Text style={s.adjustConfirmBtnText}>Salvar</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
});

const s = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#23201D',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 122, 89, 0.4)',
    paddingTop: 10,
    paddingHorizontal: 16,
    zIndex: 999,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 34,
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  techBadge: {
    minWidth: 32,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  techBadgeText: {
    fontFamily: F.numberBold,
    fontSize: 10,
    fontWeight: '700',
  },
  techNameText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: '#F5EFE8',
    fontWeight: '600',
  },
  weightText: {
    fontFamily: F.numberBold,
    fontSize: 13,
    color: '#B7ADA3',
    fontVariant: ['tabular-nums'],
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  handsFreeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 9999,
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: '#3A3531',
  },
  handsFreeChipActive: {
    backgroundColor: '#FF7A59',
    borderColor: '#FF7A59',
  },
  handsFreeChipText: {
    fontFamily: F.bodyMedium,
    fontSize: 12,
    color: '#B7ADA3',
    fontWeight: '500',
  },
  handsFreeChipTextActive: {
    color: '#1A1715',
    fontWeight: '700',
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },

  progressSection: {
    marginBottom: 10,
  },
  segmentTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 6,
    marginBottom: 7,
  },
  segmentBar: {
    flex: 1,
    height: 5,
    borderRadius: 3,
  },
  segmentBarDone: {
    backgroundColor: '#7BC98F',
  },
  segmentBarCurrent: {
    backgroundColor: '#FF7A59',
  },
  segmentBarPending: {
    backgroundColor: '#38332F',
  },
  progressLabelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressStatusText: {
    flex: 1,
    minWidth: 0,
    fontFamily: F.bodyMedium,
    fontSize: 13,
    fontWeight: '600',
    color: '#F5EFE8',
  },
  progressRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  progressSummaryText: {
    fontFamily: F.numberBold,
    fontSize: 12,
    color: '#7BC98F',
    fontVariant: ['tabular-nums'],
  },
  undoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
    backgroundColor: '#2D2925',
  },
  undoChipText: {
    fontFamily: F.bodyMedium,
    fontSize: 11,
    color: '#B7ADA3',
    fontWeight: '600',
  },

  myoWarningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 107, 107, 0.14)',
    marginBottom: 8,
  },
  myoWarningText: {
    flex: 1,
    fontFamily: F.bodyMedium,
    fontSize: 12,
    color: '#FF8A80',
    fontWeight: '600',
  },

  actionRow: {
    minHeight: 52,
    justifyContent: 'center',
  },

  manualControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: '#3A3531',
    borderRadius: 9999,
    paddingHorizontal: 4,
    height: 50,
  },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  stepperValCol: {
    minWidth: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValText: {
    textAlign: 'center',
    fontFamily: F.numberBold,
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '700',
    color: '#F5EFE8',
    fontVariant: ['tabular-nums'],
  },
  stepperUnitText: {
    fontFamily: F.body,
    fontSize: 10,
    lineHeight: 12,
    color: '#B7ADA3',
  },
  mainActionBtn: {
    flex: 1,
    height: 50,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  mainActionBtnCoral: {
    backgroundColor: '#FF7A59',
  },
  mainActionBtnGreen: {
    backgroundColor: '#7BC98F',
  },
  mainActionBtnAlert: {
    backgroundColor: '#FF6B6B',
  },
  mainActionBtnDisabled: {
    opacity: 0.4,
  },
  mainActionBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    fontWeight: '700',
    color: '#1A1715',
  },

  restActiveWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#2D2925',
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: '#3A3531',
    paddingLeft: 18,
    paddingRight: 6,
    height: 50,
  },
  restTimerCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  restCountdownDigits: {
    fontFamily: F.numberBold,
    fontSize: 22,
    fontWeight: '700',
    color: '#FF7A59',
    fontVariant: ['tabular-nums'],
  },
  restSubText: {
    fontFamily: F.body,
    fontSize: 12,
    color: '#B7ADA3',
  },
  skipRestBtn: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 19,
    backgroundColor: '#38332F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipRestBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: '#F5EFE8',
    fontWeight: '600',
  },

  hfActiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 50,
  },
  hfTimerGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hfTimerText: {
    fontFamily: F.numberBold,
    fontSize: 26,
    fontWeight: '700',
    color: '#F5EFE8',
    fontVariant: ['tabular-nums'],
  },
  hfPhaseBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  hfPhaseWork: {
    backgroundColor: 'rgba(255, 122, 89, 0.15)',
  },
  hfPhaseWorkText: {
    color: '#FF7A59',
  },
  hfPhaseRest: {
    backgroundColor: 'rgba(123, 201, 143, 0.15)',
  },
  hfPhaseRestText: {
    color: '#7BC98F',
  },
  hfPhaseBadgeText: {
    fontFamily: F.numberBold,
    fontSize: 12,
    fontWeight: '700',
  },
  hfControlsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hfDoneNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: '#FF7A59',
  },
  hfDoneNowBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    fontWeight: '700',
    color: '#1A1715',
  },
  hfIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: '#3A3531',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hfScreenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: '#3A3531',
  },
  hfScreenBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: '#F5EFE8',
    fontWeight: '600',
  },

  reviewContainer: {
    gap: 10,
  },
  reviewPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  reviewPill: {
    minWidth: 44,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#7BC98F',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  reviewPillText: {
    fontFamily: F.numberBold,
    fontSize: 15,
    fontWeight: '700',
    color: '#1A1715',
    fontVariant: ['tabular-nums'],
  },
  reviewActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reviewResumeBtn: {
    height: 50,
    paddingHorizontal: 18,
    borderRadius: 9999,
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: '#3A3531',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewResumeBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    fontWeight: '600',
    color: '#F5EFE8',
  },

  fullScreenContainer: {
    flex: 1,
    backgroundColor: '#141210',
    paddingHorizontal: 20,
    justifyContent: 'space-between',
  },
  fullScreenHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  fullScreenExerciseName: {
    fontFamily: F.numberBold,
    fontSize: 22,
    fontWeight: '700',
    color: '#F5EFE8',
  },
  fullScreenTechSubtitle: {
    fontFamily: F.body,
    fontSize: 14,
    color: '#B7ADA3',
    marginTop: 2,
  },
  fullScreenMinimizeBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#23201D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 32,
  },
  fullScreenPhasePill: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 9999,
    marginBottom: 24,
  },
  fullScreenPhasePillText: {
    fontFamily: F.numberBold,
    fontSize: 18,
    fontWeight: '700',
  },
  fullScreenGiantTimer: {
    fontFamily: F.numberBold,
    fontSize: 96,
    lineHeight: 104,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  fullScreenTimerWork: {
    color: '#FF7A59',
  },
  fullScreenTimerRest: {
    color: '#7BC98F',
  },
  fullScreenBlockInfo: {
    fontFamily: F.bodyMedium,
    fontSize: 18,
    color: '#B7ADA3',
    marginTop: 20,
    textAlign: 'center',
  },
  fullScreenBottomStack: {
    gap: 12,
  },
  fullScreenDoneNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: 9999,
    backgroundColor: '#FF7A59',
  },
  fullScreenDoneNowBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 16,
    fontWeight: '700',
    color: '#1A1715',
  },
  fullScreenActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  fullScreenSecondaryBtn: {
    flex: 1,
    height: 56,
    borderRadius: 9999,
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: '#3A3531',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenSecondaryBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 16,
    fontWeight: '600',
    color: '#F5EFE8',
  },
  fullScreenPrimaryBtn: {
    flex: 1.2,
    height: 56,
    borderRadius: 9999,
    backgroundColor: '#7BC98F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenPrimaryBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 16,
    fontWeight: '700',
    color: '#1A1715',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  adjustCard: {
    width: 260,
    backgroundColor: '#23201D',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#3A3531',
    padding: 20,
    alignItems: 'center',
  },
  adjustCardTitle: {
    fontFamily: F.bodyMedium,
    fontSize: 15,
    color: '#F5EFE8',
    marginBottom: 16,
    textAlign: 'center',
  },
  adjustStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 20,
  },
  adjustValText: {
    minWidth: 44,
    textAlign: 'center',
    fontFamily: F.numberBold,
    fontSize: 26,
    lineHeight: 28,
    fontWeight: '700',
    color: '#FF7A59',
    fontVariant: ['tabular-nums'],
  },
  adjustActionsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  adjustCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2D2925',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustCancelBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: '#B7ADA3',
  },
  adjustConfirmBtn: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FF7A59',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustConfirmBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: '#1A1715',
    fontWeight: '700',
  },
});
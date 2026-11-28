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
  Check,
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

export function TechniqueDock({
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
    () => (setType === 'cluster' ? parseTechniqueConfig<ClusterConfig>('cluster', rawCfg) || DEFAULT_CLUSTER_CONFIG : null),
    [setType, rawCfg]
  );
  const muscleRoundCfg = useMemo(
    () => (setType === 'muscle_round' ? parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg) || DEFAULT_MUSCLE_ROUND_CONFIG : null),
    [setType, rawCfg]
  );
  const myoRepsCfg = useMemo(
    () => (setType === 'myo_reps' ? parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg) || DEFAULT_MYO_REPS_CONFIG : null),
    [setType, rawCfg]
  );
  const restPauseCfg = useMemo(
    () => (setType === 'rest_pause' ? parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg) || DEFAULT_REST_PAUSE_CONFIG : null),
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

  const canHandsFree = setType === 'cluster' || setType === 'muscle_round';

  // 2. Estado de blocos realizados
  const initialSubReps = useMemo(() => parseSubReps(set.sub_reps ?? set.subReps), [set.sub_reps, set.subReps]);
  const [subReps, setSubReps] = useState<number[]>(initialSubReps);

  // Sincroniza se a prop mudar externamente
  useEffect(() => {
    setSubReps(parseSubReps(set.sub_reps ?? set.subReps));
  }, [set.id, set.sub_reps, set.subReps]);

  const currentBlockIdx = subReps.length;

  // 3. Valor padrão para o próximo bloco no stepper
  const getDefaultRepsForBlock = (idx: number): number => {
    if (setType === 'cluster') return clusterCfg?.block_reps || 2;
    if (setType === 'muscle_round') return muscleRoundCfg?.block_reps || 4;
    if (setType === 'myo_reps') {
      if (idx === 0) {
        if (set.reps && set.reps > 0) return set.reps;
        const minA = myoRepsCfg?.activation_min || 12;
        const maxA = myoRepsCfg?.activation_max || 20;
        if (minA === 12 && maxA === 20) return 15;
        return Math.round((minA + maxA) / 2) || 15;
      }
      return myoRepsCfg?.mini_target_reps || 4;
    }
    if (setType === 'rest_pause') {
      if (idx === 0) return set.reps && set.reps > 0 ? set.reps : 8;
      return 3;
    }
    return 4;
  };

  const [stepperValue, setStepperValue] = useState<number>(() => getDefaultRepsForBlock(initialSubReps.length));

  // Atualiza stepper ao avançar de bloco
  useEffect(() => {
    setStepperValue(getDefaultRepsForBlock(subReps.length));
  }, [subReps.length, setType]);

  // 4. Modo Manual: Pausa intra-série
  const [isManualResting, setIsManualResting] = useState<boolean>(false);
  const [manualRestRemaining, setManualRestRemaining] = useState<number>(0);

  useEffect(() => {
    let timer: any = null;
    if (isManualResting && manualRestRemaining > 0) {
      timer = setInterval(() => {
        setManualRestRemaining((prev) => {
          if (prev === 4 || prev === 3 || prev === 2) {
            triggerHaptic('light');
          }
          if (prev <= 1) {
            triggerHaptic('success');
            setIsManualResting(false);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isManualResting, manualRestRemaining]);

  // 5. Modo Mãos Livres (Piloto Automático)
  const [handsFree, setHandsFree] = useState<boolean>(false);
  const [hfPhase, setHfPhase] = useState<HandsFreePhase>('prep');
  const [hfPaused, setHfPaused] = useState<boolean>(false);
  const [hfRemaining, setHfRemaining] = useState<number>(3);
  const [fullScreenVisible, setFullScreenVisible] = useState<boolean>(false);

  // Modal para ajuste de repetições na revisão
  const [adjustBlockModal, setAdjustBlockModal] = useState<{ index: number; val: number } | null>(null);

  const workDuration = useMemo(() => {
    const reps = setType === 'cluster' ? (clusterCfg?.block_reps || 2) : (muscleRoundCfg?.block_reps || 4);
    return Math.min(20, Math.max(8, reps * 3));
  }, [setType, clusterCfg, muscleRoundCfg]);

  const toggleHandsFree = () => {
    triggerHaptic('light');
    if (!handsFree) {
      // Ativando Mãos livres
      setHandsFree(true);
      setHfPaused(false);
      if (subReps.length >= totalBlocks) {
        setHfPhase('review');
      } else {
        setHfPhase('prep');
        setHfRemaining(3);
      }
    } else {
      // Desativando Mãos livres -> volta ao manual preservando subReps
      setHandsFree(false);
      setFullScreenVisible(false);
      setIsManualResting(false);
    }
  };

  // Timer do Mãos Livres
  useEffect(() => {
    let timer: any = null;
    if (handsFree && !hfPaused && hfPhase !== 'review') {
      timer = setInterval(() => {
        setHfRemaining((prev) => {
          if (hfPhase === 'prep' || hfPhase === 'rest') {
            if (prev === 4 || prev === 3 || prev === 2) {
              triggerHaptic('light');
            }
          }

          if (prev <= 1) {
            // Transição de fase
            if (hfPhase === 'prep') {
              triggerHaptic('medium');
              setHfPhase('work');
              return workDuration;
            } else if (hfPhase === 'work') {
              const targetReps = setType === 'cluster' ? (clusterCfg?.block_reps || 2) : (muscleRoundCfg?.block_reps || 4);
              const nextSubReps = [...subReps, targetReps];
              setSubReps(nextSubReps);
              onUpdateSubReps?.(nextSubReps);

              if (nextSubReps.length >= totalBlocks) {
                triggerHaptic('success');
                setHfPhase('review');
                return 0;
              } else {
                triggerHaptic('medium');
                setHfPhase('rest');
                return intraRestS;
              }
            } else if (hfPhase === 'rest') {
              triggerHaptic('medium');
              setHfPhase('work');
              return workDuration;
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [handsFree, hfPaused, hfPhase, hfRemaining, subReps, totalBlocks, workDuration, intraRestS, setType, clusterCfg, muscleRoundCfg, onUpdateSubReps]);

  // 6. Dados visuais do cabeçalho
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
  const weightText = rawWeight !== undefined && rawWeight !== null ? `${formatWeight(rawWeight, unit)} ${unit}` : `0 ${unit}`;

  // 7. Lógica do botão principal do modo Manual
  const isMyoRepsBelowMin =
    setType === 'myo_reps' &&
    currentBlockIdx >= 1 &&
    myoRepsCfg !== null &&
    stepperValue < (myoRepsCfg?.mini_target_reps || 4);

  const isLastBlock = currentBlockIdx >= totalBlocks - 1;
  const totalRepsWithCurrent = sumSubReps([...subReps, stepperValue]);

  const handleManualMainPress = () => {
    if (isMyoRepsBelowMin) {
      // Myo-Reps abaixo do mínimo: finaliza a série com stoppedByMin = true
      triggerHaptic('warning');
      const finalSubs = [...subReps, stepperValue];
      onFinishSet(finalSubs, true);
    } else if (isLastBlock) {
      // Último bloco da técnica: finaliza
      triggerHaptic('success');
      const finalSubs = [...subReps, stepperValue];
      onFinishSet(finalSubs, false);
    } else {
      // Bloco intermediário: adiciona e inicia pausa intra-série
      triggerHaptic('medium');
      const nextSubs = [...subReps, stepperValue];
      setSubReps(nextSubs);
      onUpdateSubReps?.(nextSubs);
      setIsManualResting(true);
      setManualRestRemaining(intraRestS);
    }
  };

  const handleSkipManualRest = () => {
    triggerHaptic('light');
    setIsManualResting(false);
    setManualRestRemaining(0);
  };

  // Texto de status do progresso
  let progressStatusText = '';
  if (handsFree) {
    if (hfPhase === 'prep') progressStatusText = 'Prepare-se...';
    else if (hfPhase === 'work') progressStatusText = `Executando bloco ${subReps.length + 1} de ${totalBlocks}`;
    else if (hfPhase === 'rest') progressStatusText = 'Pausa curta · respire fundo';
    else if (hfPhase === 'review') progressStatusText = 'Revisão final dos blocos';
  } else if (isManualResting) {
    progressStatusText = 'Pausa intra-série';
  } else {
    if (setType === 'myo_reps') {
      progressStatusText = currentBlockIdx === 0 ? 'Série de ativação' : `Mini-série ${currentBlockIdx} de ${myoRepsCfg?.max_mini_sets || 5}`;
    } else if (setType === 'rest_pause') {
      progressStatusText = currentBlockIdx === 0 ? 'Série base até a falha' : `Pausa ${currentBlockIdx} de ${restPauseCfg?.pauses || 2}`;
    } else {
      progressStatusText = `Bloco ${currentBlockIdx + 1} de ${totalBlocks}`;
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
          {canHandsFree && (!handsFree || hfPhase !== 'review') && (
            <Pressable
              onPress={toggleHandsFree}
              style={[s.handsFreeChip, handsFree && s.handsFreeChipActive]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={handsFree ? 'Desativar modo mãos livres' : 'Ativar modo mãos livres'}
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

      {/* 2. BARRA DE PROGRESSO SEGMENTADA */}
      <View style={s.progressSection}>
        <View style={s.segmentTrack}>
          {Array.from({ length: totalBlocks }).map((_, idx) => {
            const isDone = idx < subReps.length;
            const isCurrent = idx === subReps.length;
            return (
              <View
                key={idx}
                style={[
                  s.segmentBar,
                  isDone && s.segmentBarDone,
                  isCurrent && s.segmentBarCurrent,
                  !isDone && !isCurrent && s.segmentBarPending,
                ]}
              />
            );
          })}
        </View>

        <View style={s.progressLabelsRow}>
          <Text style={s.progressStatusText} numberOfLines={1}>
            {progressStatusText}
          </Text>
          {subReps.length > 0 && (
            <Text style={s.progressSummaryText} numberOfLines={1}>
              {subReps.join('+')}
            </Text>
          )}
        </View>
      </View>

      {/* 3. CONTEÚDO PRINCIPAL (MODO MANUAL VS MODO MÃOS LIVRES) */}
      {!handsFree ? (
        // ====================================================================
        // MODO A — MANUAL (PADRÃO)
        // ====================================================================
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
                onPress={handleSkipManualRest}
                style={({ pressed }) => [
                  s.skipRestBtn,
                  pressed && { opacity: 0.8 },
                ]}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Pular pausa intra-série"
              >
                <Text style={s.skipRestBtnText}>Pular</Text>
              </Pressable>
            </View>
          ) : (
            <View style={s.manualControlsRow}>
              {/* Stepper ergonômico no polegar */}
              <View style={s.stepperBox}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setStepperValue((v) => Math.max(1, v - 1));
                  }}
                  style={({ pressed }) => [
                    s.stepperBtn,
                    pressed && s.stepperBtnPressed,
                  ]}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir repetições"
                >
                  <Minus size={18} color="#F5EFE8" strokeWidth={2.4} />
                </Pressable>

                <Text style={s.stepperValText}>{stepperValue}</Text>

                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setStepperValue((v) => v + 1);
                  }}
                  style={({ pressed }) => [
                    s.stepperBtn,
                    pressed && s.stepperBtnPressed,
                  ]}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar repetições"
                >
                  <Plus size={18} color="#F5EFE8" strokeWidth={2.4} />
                </Pressable>
              </View>

              {/* Botão principal de ação */}
              <Pressable
                onPress={handleManualMainPress}
                style={({ pressed }) => [
                  s.mainActionBtn,
                  (isLastBlock || isMyoRepsBelowMin) ? s.mainActionBtnGreen : s.mainActionBtnCoral,
                  pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  isMyoRepsBelowMin
                    ? 'Abaixo do mínimo, salvar e encerrar série'
                    : isLastBlock
                    ? `Finalizar série com ${totalRepsWithCurrent} repetições`
                    : `Concluir bloco e iniciar pausa de ${intraRestS} segundos`
                }
              >
                <Text style={s.mainActionBtnText}>
                  {isMyoRepsBelowMin
                    ? 'Abaixo do mín. · Salvar'
                    : isLastBlock
                    ? `Finalizar (${totalRepsWithCurrent})`
                    : `Feito · ${intraRestS}s`}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : (
        // ====================================================================
        // MODO B — MÃOS LIVRES (PILOTO AUTOMÁTICO)
        // ====================================================================
        <View style={s.actionRow}>
          {hfPhase === 'review' ? (
            // Etapa de revisão de blocos ao terminar o ciclo
            <View style={s.reviewContainer}>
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

              <Pressable
                onPress={() => {
                  triggerHaptic('success');
                  onFinishSet(subReps, false);
                }}
                style={({ pressed }) => [
                  s.mainActionBtn,
                  s.mainActionBtnGreen,
                  pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Salvar série com ${sumSubReps(subReps)} repetições`}
              >
                <Text style={s.mainActionBtnText}>
                  {`Salvar série (${sumSubReps(subReps)} reps)`}
                </Text>
              </Pressable>
            </View>
          ) : (
            // Ciclo ativo (prep / work / rest)
            <View style={s.hfActiveRow}>
              {/* Cronômetro e Fase */}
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
                      ? `Faça ${setType === 'cluster' ? (clusterCfg?.block_reps || 2) : (muscleRoundCfg?.block_reps || 4)}`
                      : 'Pausa'}
                  </Text>
                </View>
              </View>

              {/* Botões de controle inline */}
              <View style={s.hfControlsGroup}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    setHfPaused((p) => !p);
                  }}
                  style={({ pressed }) => [
                    s.hfIconBtn,
                    pressed && { opacity: 0.7 },
                  ]}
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
                  style={({ pressed }) => [
                    s.hfScreenBtn,
                    pressed && { opacity: 0.7 },
                  ]}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Abrir modo tela cheia de alto contraste"
                >
                  <Maximize2 size={16} color="#F5EFE8" />
                  <Text style={s.hfScreenBtnText}>Tela</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      )}

      {/* 4. MODAL TELA CHEIA DE ALTO CONTRASTE (PARA APOIAR NO BANCO/CHÃO) */}
      <Modal
        visible={fullScreenVisible}
        animationType="fade"
        onRequestClose={() => setFullScreenVisible(false)}
      >
        <View style={[s.fullScreenContainer, { paddingTop: Math.max(insets.top, 24), paddingBottom: Math.max(insets.bottom, 24) }]}>
          {/* Topo do Fullscreen */}
          <View style={s.fullScreenHeader}>
            <View>
              <Text style={s.fullScreenExerciseName} numberOfLines={1}>
                {exerciseName || 'Exercício'}
              </Text>
              <Text style={s.fullScreenTechSubtitle}>
                {`${techName} · ${weightText}`}
              </Text>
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

          {/* Centro com números gigantes de 96sp */}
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
                  ? `Execute ${setType === 'cluster' ? (clusterCfg?.block_reps || 2) : (muscleRoundCfg?.block_reps || 4)} reps`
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
              {`Bloco ${subReps.length + 1} de ${totalBlocks}`}
            </Text>
          </View>

          {/* Ações inferiores do Fullscreen */}
          <View style={s.fullScreenActionsRow}>
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setHfPaused((p) => !p);
              }}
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
                setFullScreenVisible(false);
                setHfPhase('review');
              }}
              style={({ pressed }) => [
                s.fullScreenPrimaryBtn,
                pressed && { opacity: 0.8 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Concluir e revisar blocos"
            >
              <Text style={s.fullScreenPrimaryBtnText}>Concluir e revisar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 5. MODAL DE AJUSTE RÁPIDO DE REPS NA REVISÃO */}
      {adjustBlockModal !== null && (
        <Modal
          transparent
          visible={adjustBlockModal !== null}
          animationType="fade"
          onRequestClose={() => setAdjustBlockModal(null)}
        >
          <Pressable
            style={s.modalOverlay}
            onPress={() => setAdjustBlockModal(null)}
          >
            <Pressable
              style={s.adjustCard}
              onPress={(e) => e.stopPropagation()}
            >
              <Text style={s.adjustCardTitle}>
                {`Ajustar reps do bloco ${adjustBlockModal.index + 1}`}
              </Text>

              <View style={s.adjustStepperRow}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setAdjustBlockModal((prev) =>
                      prev ? { ...prev, val: Math.max(1, prev.val - 1) } : null
                    );
                  }}
                  style={s.stepperBtn}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir"
                >
                  <Minus size={20} color="#F5EFE8" />
                </Pressable>

                <Text style={s.adjustValText}>{adjustBlockModal.val}</Text>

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
                  accessibilityLabel="Aumentar"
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
}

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

  // 1. Cabeçalho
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

  // 2. Progresso segmentado
  progressSection: {
    marginBottom: 10,
  },
  segmentTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 5,
    marginBottom: 5,
  },
  segmentBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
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
  },
  progressStatusText: {
    fontFamily: F.body,
    fontSize: 12,
    color: '#B7ADA3',
  },
  progressSummaryText: {
    fontFamily: F.numberBold,
    fontSize: 12,
    color: '#7BC98F',
    fontVariant: ['tabular-nums'],
  },

  // 3. Área de ação
  actionRow: {
    minHeight: 52,
    justifyContent: 'center',
  },

  // Manual Controls
  manualControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: '#3A3531',
    borderRadius: 9999,
    paddingHorizontal: 4,
    height: 48,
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
  stepperValText: {
    minWidth: 36,
    textAlign: 'center',
    fontFamily: F.numberBold,
    fontSize: 22,
    fontWeight: '700',
    color: '#F5EFE8',
    fontVariant: ['tabular-nums'],
  },
  mainActionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  mainActionBtnCoral: {
    backgroundColor: '#FF7A59',
  },
  mainActionBtnGreen: {
    backgroundColor: '#7BC98F',
  },
  mainActionBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 15,
    fontWeight: '700',
    color: '#1A1715',
  },

  // Rest no modo Manual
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
    height: 48,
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
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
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

  // Mãos Livres Controls
  hfActiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 48,
  },
  hfTimerGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
    paddingHorizontal: 14,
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

  // Revisão do Mãos Livres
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

  // Modal FullScreen Alto Contraste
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
    marginVertical: 40,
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

  // Modal de Ajuste na Revisão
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

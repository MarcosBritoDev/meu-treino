/**
 * Barrel fino de `sessionMath` — reexporta a API pública completa dos submódulos
 * coesos em `src/domain/session/` para manter compatibilidade total com telas e testes.
 */

export type {
  PlannedSet,
  SetType,
  RepsMode,
  EffortMode,
  SupersetType,
  SkipRestResult,
  PRResult,
  NormalizedPlannedSet,
  PlannedSetInput,
} from './types';

export * from './techniqueMath';

export {
  type Unit,
  KG_TO_LB,
  round1,
  round2,
  RPE_OPTIONS,
  RIR_OPTIONS,
  DROP_PERCENT_PRESETS,
  REPS_MODE_OPTIONS,
  EFFORT_MODE_OPTIONS,
  REST_PRESETS,
  SET_REST_OPTIONS,
  getEffortModeOptions,
} from './session/constants';

export {
  normalizePlannedSet,
  readTechniqueConfig,
  readSetWeight,
  writeSetWeight,
  writeDualKey,
  writeDropPercent,
  type SetWithWeightFields,
  type TechniqueConfigReadable,
} from './session/setNormalization';

export {
  kgToDisplay,
  displayToKg,
  formatWeight,
  formatNumberBR,
  formatWeightDisplay,
  formatDecimalBR,
  parseNumber,
  formatClock,
  formatRpe,
  getTypeLabel,
  formatRestShort,
  formatRepsTarget,
  formatRepsShort,
  formatEffort,
  formatTarget,
  getSetDisplayLabel,
  computeSetDisplayLabels,
  setLabels,
  type SetTargetLike,
  type SetEffortLike,
} from './session/setFormatting';

export {
  suggestDropWeightKg,
  suggest1RmWeightKg,
  calcDropFromWeightKg,
  recalculateDropCascade,
  calcWarmupLoad,
  recalculateWarmupLoads,
  canAddDropAtEnd,
  canSetBeDrop,
  areSetsDropValid,
  canPerformSetAction,
} from './session/dropAndWarmup';

export {
  createPlannedSetFromOption,
  sanitizePlannedSet,
} from './session/setSanitization';

export {
  isSetInVolume,
  canGeneratePR,
  calcularVolume,
  detectarPR,
  rowStates,
  previousForSet,
  cycleRest,
  adjustRest,
  defaultRestFor,
  serializeExercisesForDirtyCheck,
  type SetLike,
  type RowState,
  type DirtyCheckSetLike,
} from './session/sessionHelpers';

export {
  suggestPairType,
  shouldSkipRestForPair,
  type ExercisePairItemLike,
} from './session/supersetHelpers';

export {
  isSetCompletedLike,
  resolveQuickActiveSetIndex,
  resolveQuickBarInitialValues,
  formatQuickBarIndicator,
  type QuickSetLike,
} from './session/quickMode';

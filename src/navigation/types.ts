import { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  Inicio: undefined;
  Treinos: { importedCount?: number } | undefined;
  Biblioteca: undefined;
  Progresso: { groupId?: string; workoutId?: string; exerciseId?: string } | undefined;
};

export type RootStackParamList = {
  Onboarding: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Ajustes: undefined;
  Backup: undefined;
  DevGallery: undefined;
  NewExercise: { initialName?: string; fromScreen?: 'Biblioteca' | 'AddExercises'; exerciseId?: string } | undefined;
  ExerciseDetail: { exerciseId: string };
  GroupDetail: { groupId: string } | undefined;
  EditWorkout: {
    workoutId: string;
    addedExercises?: {
      exerciseId: string;
      name: string;
      muscleGroup: string;
      equipment: string;
      defaultRestS: number;
    }[];
    replacedExercise?: {
      targetWorkoutExerciseId: string;
      newExercise: {
        exerciseId: string;
        name: string;
        muscleGroup: string;
        equipment: string;
        defaultRestS: number;
      };
    };
  } | undefined;
  AddExercises: {
    workoutId?: string;
    sessionId?: string;
    existingExerciseIds: string[];
    fromScreen?: 'EditWorkout' | 'ActiveSession' | 'EditSession';
    replaceTargetWorkoutExerciseId?: string;
    replaceTargetSessionExerciseId?: string;
  } | undefined;
  ActiveSession: { sessionId: string; workoutId?: string } | undefined;
  SessionDetail: { sessionId: string };
  EditSession: {
    sessionId: string;
    addedExercises?: {
      exerciseId: string;
      name: string;
      muscleGroup: string;
      equipment: string;
      defaultRestS: number;
    }[];
    replacedExercise?: {
      targetSessionExerciseId: string;
      newExercise: {
        exerciseId: string;
        name: string;
        muscleGroup: string;
        equipment: string;
        defaultRestS: number;
      };
    };
  };
  WorkoutSummary: { sessionId: string };
  ImportWorkout: undefined;
  CardioTracker: { workoutSessionId?: string } | undefined;
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}

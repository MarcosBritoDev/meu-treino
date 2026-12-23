import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MainTabParamList, RootStackParamList } from './types';
import { TabBar } from '../ui/TabBar';
import { HomeScreen } from '../screens/HomeScreen';
import { WorkoutsScreen } from '../screens/WorkoutsScreen';
import { LibraryScreen } from '../screens/LibraryScreen';
import { ProgressScreen } from '../screens/ProgressScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { NewExerciseScreen } from '../screens/NewExerciseScreen';
import { ExerciseDetailScreen } from '../screens/ExerciseDetailScreen';
import { GroupDetailScreen } from '../screens/GroupDetailScreen';
import { EditWorkoutScreen } from '../screens/EditWorkoutScreen';
import { AddExercisesScreen } from '../screens/AddExercisesScreen';
import { ActiveSessionScreen } from '../screens/ActiveSessionScreen';
import { SessionDetailScreen } from '../screens/SessionDetailScreen';
import { EditSessionScreen } from '../screens/EditSessionScreen';
import { WorkoutSummaryScreen } from '../screens/WorkoutSummaryScreen';
import { CardioTrackerScreen } from '../screens/CardioTrackerScreen';
import { ImportWorkoutScreen } from '../ui/transfer/ImportWorkoutScreen';
import { useTheme } from '../theme/ThemeContext';
import { useSettingsStore } from '../store/useSettingsStore';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();
const DevGalleryScreen = __DEV__
  ? (require('../screens/DevGalleryScreen') as typeof import('../screens/DevGalleryScreen')).DevGalleryScreen
  : null;

function MainTabNavigator() {
  const { colors } = useTheme();

  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        freezeOnBlur: true,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tab.Screen name="Inicio" component={HomeScreen} options={{ title: 'Início' }} />
      <Tab.Screen name="Treinos" component={WorkoutsScreen} options={{ title: 'Treinos' }} />
      <Tab.Screen name="Biblioteca" component={LibraryScreen} options={{ title: 'Biblioteca' }} />
      <Tab.Screen name="Progresso" component={ProgressScreen} options={{ title: 'Progresso' }} />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const { onboarded } = useSettingsStore();
  const { colors } = useTheme();

  return (
    <Stack.Navigator
      initialRouteName={onboarded ? 'MainTabs' : 'Onboarding'}
      screenOptions={{
        headerShown: false,
        freezeOnBlur: true,
        contentStyle: { backgroundColor: colors.background },
        animation: 'none',
      }}
    >
      <Stack.Screen
        name="Onboarding"
        component={OnboardingScreen}
        options={{
          gestureEnabled: false,
        }}
      />
      <Stack.Screen name="MainTabs" component={MainTabNavigator} />
      <Stack.Screen
        name="Ajustes"
        component={SettingsScreen}
        options={{
          presentation: 'card',
        }}
      />
      <Stack.Screen
        name="Backup"
        component={BackupScreen}
        options={{
          presentation: 'card',
        }}
      />
      {__DEV__ && DevGalleryScreen && (
        <Stack.Screen
          name="DevGallery"
          component={DevGalleryScreen}
          options={{
            presentation: 'card',
          }}
        />
      )}
      <Stack.Screen
        name="NewExercise"
        component={NewExerciseScreen}
        options={{
          presentation: 'card',
        }}
      />
      <Stack.Screen
        name="ExerciseDetail"
        component={ExerciseDetailScreen}
        options={{
          presentation: 'card',
        }}
      />
      <Stack.Screen
        name="GroupDetail"
        component={GroupDetailScreen}
        options={{
          presentation: 'card',
        }}
      />
      <Stack.Screen
        name="EditWorkout"
        component={EditWorkoutScreen}
        options={{
          presentation: 'card',
        }}
      />
      <Stack.Screen
        name="AddExercises"
        component={AddExercisesScreen}
        options={{
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="ActiveSession"
        component={ActiveSessionScreen}
        options={{
          presentation: 'card',
        }}
      />
      <Stack.Screen
        name="SessionDetail"
        component={SessionDetailScreen}
        options={{
          presentation: 'card',
        }}
      />
      <Stack.Screen
        name="EditSession"
        component={EditSessionScreen}
        options={{
          presentation: 'card',
        }}
      />
      <Stack.Screen
        name="WorkoutSummary"
        component={WorkoutSummaryScreen}
        options={{
          presentation: 'card',
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="ImportWorkout"
        component={ImportWorkoutScreen}
        options={{
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="CardioTracker"
        component={CardioTrackerScreen}
        options={{
          presentation: 'modal',
        }}
      />
    </Stack.Navigator>
  );
}

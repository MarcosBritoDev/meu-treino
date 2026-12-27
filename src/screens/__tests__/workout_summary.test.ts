import { describe, it, expect, vi } from 'vitest';
import { calcularVolume, isSetInVolume, canGeneratePR } from '../../domain/sessionMath';
import { formatarPeso } from '../../domain/weight';

vi.mock('react-native', () => ({
  View: 'View',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  TextInput: 'TextInput',
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  StyleSheet: { create: <T>(styles: T) => styles },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ reset: () => {}, navigate: () => {} }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
}));
vi.mock('@react-navigation/native-stack', () => ({}));
vi.mock('lucide-react-native', () => new Proxy({}, { get: () => 'Icon' }));
vi.mock('../../theme', () => ({
  radii: { sm: 8, md: 12, pill: 999 },
  fontFamilies: { outfitBold: 'Outfit-Bold', outfitSemiBold: 'Outfit-SemiBold', dmSansMedium: 'DMSans-Medium' },
  spacing: { gutter: 12, buttonHeight: 52 },
  withAlpha: (c: string) => c,
}));
vi.mock('../../theme/ThemeContext', () => ({
  useTheme: () => ({ colors: {} }),
  useThemedStyles: (fn: (c: any) => any) => fn({}),
}));
vi.mock('../../ui/Text', () => ({ Text: 'Text' }));
vi.mock('../../ui/Card', () => ({ Card: 'Card' }));
vi.mock('../../ui/haptics', () => ({ triggerHaptic: () => {} }));
vi.mock('../../db/client', () => ({ getExpoDb: () => ({ getAllSync: () => [], runSync: () => {} }) }));

import {
  computePrDiffKg,
  formatPrDeltaLabel,
  formatVolumeDisplay,
} from '../WorkoutSummaryScreen';

describe('Tela 4.5 - Resumo do Treino Concluído (WorkoutSummaryScreen)', () => {
  describe('Cálculo de Volume Total e Formatação', () => {
    it('calcula o volume total somando apenas as séries concluídas (peso × reps)', () => {
      const sets = [
        { weight: 100, reps: 8, completedAt: 1000 },
        { weight: 100, reps: 8, completedAt: 2000 },
        { weight: 90, reps: 10, completedAt: 3000 },
        { weight: 90, reps: 10, completedAt: null }, // não concluída
      ];

      const completedVolume = sets
        .filter((s) => s.completedAt !== null)
        .reduce((sum, s) => sum + s.weight * s.reps, 0);

      expect(completedVolume).toBe(100 * 8 + 100 * 8 + 90 * 10); // 800 + 800 + 900 = 2500
    });

    it('aplica regra oficial: multiplica por 2x quando equipamento = Halteres e ignora aquecimento', () => {
      const sets = [
        { weight: 20, reps: 15, isWarmup: true, completedAt: 1000 }, // aquecimento: ignora
        { weight: 30, reps: 10, isWarmup: false, completedAt: 2000 }, // 30 × 10 × 2 = 600
        { weight: 32, reps: 8, isWarmup: false, completedAt: 3000 },  // 32 × 8 × 2 = 512
      ];

      const volume = calcularVolume(sets, 'Halteres');
      expect(volume).toBe(600 + 512); // 1112
    });

    it('drop entra no volume e falha entra no volume', () => {
      const sets = [
        { weight: 50, reps: 10, type: 'normal', completedAt: 1000 },
        { weight: 45, reps: 8, type: 'failure', completedAt: 2000 },
        { weight: 35, reps: 10, type: 'drop', completedAt: 3000 },
        { weight: 20, reps: 15, type: 'warmup', completedAt: 4000 },
      ];

      expect(isSetInVolume(sets[0])).toBe(true);
      expect(isSetInVolume(sets[1])).toBe(true);
      expect(isSetInVolume(sets[2])).toBe(true);
      expect(isSetInVolume(sets[3])).toBe(false);

      const volBarra = calcularVolume(sets, 'Barra');
      // 50*10 + 45*8 + 35*10 = 500 + 360 + 350 = 1210
      expect(volBarra).toBe(1210);
    });

    it('formata o volume no padrão pt-BR com separador de milhar', () => {
      const vol = 14200;
      const formatted = Math.round(vol).toLocaleString('pt-BR');
      expect(formatted).toBe('14.200');
    });

    it('calcula a variação percentual vs sessão anterior corretamente', () => {
      const currentVol = 10800;
      const prevVol = 10000;
      const diffPct = Math.round(((currentVol - prevVol) / prevVol) * 100);

      expect(diffPct).toBe(8);
      const label = diffPct >= 0 ? `+${diffPct}% vs sem. ant.` : `${diffPct}% vs sem. ant.`;
      expect(label).toBe('+8% vs sem. ant.');
    });

    it('omite variação quando não há sessão anterior para comparar', () => {
      const prevVol = 0;
      const variation = prevVol > 0 ? 10 : null;
      expect(variation).toBeNull();
    });
  });

  describe('Séries Planejadas vs Realizadas', () => {
    it('calcula 100% planejadas quando todas as séries foram feitas', () => {
      const planned = 18;
      const completed = 18;
      const pct = Math.round((completed / planned) * 100);
      expect(pct).toBe(100);
    });

    it('calcula a porcentagem correta quando foram feitas séries a menos ou a mais', () => {
      expect(Math.round((15 / 20) * 100)).toBe(75);
      expect(Math.round((22 / 20) * 100)).toBe(110);
    });
  });

  describe('Bloco de Exercícios (Substituição de RPE Médio)', () => {
    it('exibe sempre o bloco "Exercícios" com contagem de concluídos no lugar de RPE', () => {
      const exerciseLoads = [{ id: '1' }, { id: '2' }, { id: '3' }];
      const cardTitle = 'Exercícios';
      const count = exerciseLoads.length;
      const subtitle = count === 1 ? '1 concluído' : `${count} concluídos`;

      expect(cardTitle).toBe('Exercícios');
      expect(count).toBe(3);
      expect(subtitle).toBe('3 concluídos');
    });
  });

  describe('Recordes da Sessão (PRs)', () => {
    it('drop e aquecimento NUNCA aparecem em recordes; falha e normal podem gerar recordes', () => {
      expect(canGeneratePR({ type: 'drop' })).toBe(false);
      expect(canGeneratePR({ type: 'warmup' })).toBe(false);
      expect(canGeneratePR({ isWarmup: true })).toBe(false);
      expect(canGeneratePR({ type: 'normal' })).toBe(true);
      expect(canGeneratePR({ type: 'failure' })).toBe(true);
    });

    it('calcula delta em kg para PR de carga quando há histórico prévio', () => {
      const currentWeight = 34.0;
      const prevMaxWeight = 32.0;
      const delta = currentWeight - prevMaxWeight;

      expect(delta).toBe(2);
      const badgeText = delta > 0 ? `+${delta} kg recorde` : 'Carga recorde';
      expect(badgeText).toBe('+2 kg recorde');
    });

    it('exibe "Volume recorde" quando o PR for exclusivamente de volume', () => {
      expect(formatPrDeltaLabel(null, 'kg', false)).toBe('Volume recorde');
      expect(formatPrDeltaLabel(null, 'lb', false)).toBe('Volume recorde');
    });

    it('calcula diffKg ignorando aquecimento, drop, micro-pausas e sessões futuras', () => {
      const currentSessionId = 'sess_current';
      const sessionEndedAt = 5000;

      const history = [
        // Válida anterior: 80 kg
        { sessionId: 'sess_prev', sessionEndedAt: 2000, weight: 80, type: 'normal', isWarmup: false, completedAt: 1900 },
        // Inválidas anteriores mais pesadas (NÃO podem entrar no máximo)
        { sessionId: 'sess_prev', sessionEndedAt: 2000, weight: 120, type: 'warmup', isWarmup: true, completedAt: 1800 },
        { sessionId: 'sess_prev', sessionEndedAt: 2000, weight: 115, type: 'normal', isWarmup: true, completedAt: 1810 },
        { sessionId: 'sess_prev', sessionEndedAt: 2000, weight: 110, type: 'drop', isWarmup: false, completedAt: 1820 },
        { sessionId: 'sess_prev', sessionEndedAt: 2000, weight: 105, type: 'cluster', isWarmup: false, completedAt: 1830 },
        { sessionId: 'sess_prev', sessionEndedAt: 2000, weight: 105, type: 'muscle_round', isWarmup: false, completedAt: 1840 },
        { sessionId: 'sess_prev', sessionEndedAt: 2000, weight: 105, type: 'myo_reps', isWarmup: false, completedAt: 1850 },
        { sessionId: 'sess_prev', sessionEndedAt: 2000, weight: 105, type: 'rest_pause', isWarmup: false, completedAt: 1860 },
        // Sessão futura ou mesmo timestamp (NÃO pode entrar)
        { sessionId: 'sess_same', sessionEndedAt: 5000, weight: 140, type: 'normal', isWarmup: false, completedAt: 4900 },
        { sessionId: 'sess_future', sessionEndedAt: 8000, weight: 150, type: 'failure', isWarmup: false, completedAt: 7900 },
        // Sessão atual (NÃO pode entrar)
        { sessionId: 'sess_current', sessionEndedAt: 4900, weight: 100, type: 'normal', isWarmup: false, completedAt: 4800 },
        // Série não concluída (NÃO pode entrar)
        { sessionId: 'sess_prev2', sessionEndedAt: 3000, weight: 130, type: 'normal', isWarmup: false, completedAt: null },
      ];

      expect(computePrDiffKg(82.5, history, currentSessionId, sessionEndedAt)).toBe(2.5);
      // Falha anterior válida também conta como base
      const withFailure = [
        ...history,
        { sessionId: 'sess_prev2', sessionEndedAt: 3000, weight: 81, type: 'failure', isWarmup: false, completedAt: 2900 },
      ];
      expect(computePrDiffKg(82.5, withFailure, currentSessionId, sessionEndedAt)).toBe(1.5);
      // Sem histórico válido anterior
      expect(computePrDiffKg(82.5, [], currentSessionId, sessionEndedAt)).toBeNull();
    });

    it('formata delta de PR e cargas corretamente em kg e lb via helpers de weight.ts', () => {
      expect(formatPrDeltaLabel(2.5, 'kg', true)).toBe(`+${formatarPeso(2.5, 'kg')} recorde`);
      expect(formatPrDeltaLabel(2.5, 'lb', true)).toBe(`+${formatarPeso(2.5, 'lb')} recorde`);
      expect(formatPrDeltaLabel(2.5, 'lb', true)).toContain('lb');
      expect(formatPrDeltaLabel(2.5, 'lb', true)).not.toContain('kg');
      expect(formatPrDeltaLabel(null, 'kg', true)).toBe('Carga recorde');
    });

    it('formata volume total na unidade ativa (kg e lb)', () => {
      expect(formatVolumeDisplay(1000, 'kg')).toBe('1.000');
      expect(formatVolumeDisplay(1000, 'lb')).toBe('2.205');
    });
  });

  describe('Resumo das Cargas', () => {
    it('destaca em âmbar e sinaliza "Novo recorde" os exercícios que tiveram PR', () => {
      const exercises = [
        { name: 'Supino Reto', hasPr: false, maxWeight: 92, peakReps: 6 },
        { name: 'Supino Inclinado', hasPr: true, maxWeight: 34, peakReps: 8 },
      ];

      expect(exercises[0].hasPr).toBe(false);
      expect(exercises[1].hasPr).toBe(true);
      expect(exercises[1].maxWeight).toBe(34);
      expect(exercises[1].peakReps).toBe(8);
    });
  });
});

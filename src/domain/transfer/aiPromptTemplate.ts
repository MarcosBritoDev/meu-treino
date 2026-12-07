/**
 * Gera um prompt pronto em português Brasil para o usuário colar em qualquer IA
 * (ChatGPT, Claude, Gemini) e obter um JSON válido para importação no Volt Precision.
 */
export function buildAiWorkoutPrompt(): string {
  return `Gere um treino ou programa de musculação no formato JSON exato do aplicativo Volt Precision.

REGRAS OBRIGATÓRIAS:
1. Responda APENAS com o JSON válido (sem explicações antes ou depois).
2. NÃO inclua IDs internos (como "id", "workoutId" ou "exerciseId").
3. Use exatamente:
   - "schemaVersion": 1
   - "app": "volt_precision"
   - "type": "workout" (treino único) ou "program" (programa com múltiplos treinos)
   - "programName": obrigatório quando "type" for "program"
   - "workouts": lista com pelo menos 1 treino ({ "name": string, "exercises": [...] })

4. Em cada exercício:
   - "name": nome do exercício em português (ex.: "Supino reto com barra")
   - "muscleGroup" (opcional): ex. "Peito", "Dorsais", "Quadríceps", "Ombro anterior", "Bíceps", "Tríceps"
   - "equipment" (opcional): "Barra", "Halteres", "Máquina", "Cabo / Polia", "Peso corporal", "Smith", "Kettlebell", "Cardio", "Outro"
   - "kind" (opcional): "composto" ou "isolamento"
   - "restS" (opcional): descanso padrão em segundos (ex.: 90)
   - "sets": lista com pelo menos 1 série

5. Em cada série ("sets"):
   - "type": um dos 8 tipos aceitos:
     "warmup" | "normal" | "failure" | "drop" | "cluster" | "muscle_round" | "myo_reps" | "rest_pause"
   - "targetReps":
     { "mode": "reps" | "reps_range" | "reps_max" | "amrap" | "time" | "time_range", "min": number, "max": number }
     (para "reps", "reps_max" ou "time", use min = max; para "amrap", omita min/max)
   - "effortMode" (opcional):
     "none" | "rpe" | "rpe_range" | "rir" | "percent_1rm" | "percent_1rm_exercise" | "last_week_plus" | "last_session_plus"
   - "effortValue" (opcional): número (ex.: 8 para RPE 8 ou 2 para RIR 2)
   - "effortValueMax" (opcional): usado em "rpe_range"
   - "technique" (quando aplicável ao "type"):
     - "drop": { "dropPercent": 20 }
     - "cluster": { "blocks": 4, "block_reps": 2, "intra_rest_s": 15 }
     - "muscle_round": { "blocks": 6, "block_reps": 4, "intra_rest_s": 10 }
     - "myo_reps": { "activation_min": 12, "activation_max": 20, "mini_target_reps": 4, "max_mini_sets": 5, "intra_rest_s": 15 }
     - "rest_pause": { "pauses": 2, "intra_rest_s": 15 }

EXEMPLO VÁLIDO:
{
  "schemaVersion": 1,
  "app": "volt_precision",
  "type": "workout",
  "workouts": [
    {
      "name": "Treino A — Empurrar",
      "exercises": [
        {
          "name": "Supino reto com barra",
          "muscleGroup": "Peito",
          "equipment": "Barra",
          "kind": "composto",
          "restS": 120,
          "sets": [
            {
              "type": "warmup",
              "targetReps": { "mode": "reps", "min": 12, "max": 12 }
            },
            {
              "type": "normal",
              "targetReps": { "mode": "reps_range", "min": 6, "max": 8 },
              "effortMode": "rir",
              "effortValue": 2
            }
          ]
        },
        {
          "name": "Elevação lateral com halteres",
          "muscleGroup": "Ombro lateral",
          "equipment": "Halteres",
          "kind": "isolamento",
          "restS": 60,
          "sets": [
            {
              "type": "drop",
              "targetReps": { "mode": "reps_range", "min": 10, "max": 12 },
              "effortMode": "rpe",
              "effortValue": 9,
              "technique": { "dropPercent": 20 }
            }
          ]
        }
      ]
    }
  ]
}

Agora crie o treino/programa conforme o meu objetivo abaixo:
[Descreva aqui seu objetivo, dias por semana, nível e restrições]`;
}

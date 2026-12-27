import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { migrations } from '../migrations';
import { workoutExercises, sessionExercises } from '../schema';

let memoryDb: InstanceType<typeof DatabaseSync>;

const mockDbAdapter = {
  runSync: (sql: string, params: any[] = []) => {
    return memoryDb.prepare(sql).run(...params);
  },
  getAllSync: <T = any>(sql: string, params: any[] = []): T[] => {
    return memoryDb.prepare(sql).all(...params) as T[];
  },
  execSync: (sql: string) => {
    memoryDb.exec(sql);
  },
};

const txDepthByDb = new WeakMap<object, number>();

vi.mock('../client', () => ({
  getExpoDb: () => mockDbAdapter,
  runInTransaction: <T>(rawDb: { execSync: (sql: string) => void }, fn: () => T): T => {
    const depth = txDepthByDb.get(rawDb) ?? 0;
    txDepthByDb.set(rawDb, depth + 1);

    if (depth === 0) {
      rawDb.execSync('BEGIN IMMEDIATE;');
      try {
        const result = fn();
        rawDb.execSync('COMMIT;');
        return result;
      } catch (error) {
        try {
          rawDb.execSync('ROLLBACK;');
        } catch {
          // ignora erro secundário de rollback
        }
        throw error;
      } finally {
        txDepthByDb.set(rawDb, 0);
      }
    }

    const savepoint = `sp_tx_${depth}`;
    rawDb.execSync(`SAVEPOINT ${savepoint};`);
    try {
      const result = fn();
      rawDb.execSync(`RELEASE ${savepoint};`);
      return result;
    } catch (error) {
      try {
        rawDb.execSync(`ROLLBACK TO ${savepoint}; RELEASE ${savepoint};`);
      } catch {
        // ignora erro secundário de rollback
      }
      throw error;
    } finally {
      txDepthByDb.set(rawDb, depth);
    }
  },
}));

import {
  linkExercisesPair,
  unlinkExercisePair,
  cleanOrphanSupersets,
  deleteWorkoutExercise,
  reorderWorkoutExercises,
  saveWorkout,
  getWorkoutForEdit,
  startWorkoutSession,
} from '../workouts';

describe('ETAPA 1 — Banco SQLite, repositórios e regras de Bi-set e SuperSet', () => {
  beforeEach(() => {
    memoryDb = new DatabaseSync(':memory:');
    memoryDb.exec('PRAGMA foreign_keys = ON;');

    // Executa todas as migrações (1 a 8)
    for (const m of migrations) {
      for (const statement of m.sql) {
        memoryDb.exec(statement);
      }
    }

    // Insere dados básicos de suporte
    memoryDb.exec(`INSERT INTO groups (id, name) VALUES ('g1', 'Grupo 1');`);
    memoryDb.exec(`INSERT INTO workouts (id, group_id, name) VALUES ('w1', 'g1', 'Treino A');`);
    memoryDb.exec(`
      INSERT INTO exercises (id, name, muscle_group, equipment, kind) VALUES 
      ('ex1', 'Supino Reto', 'Peito', 'Barra', 'composto'),
      ('ex2', 'Crucifixo Reto', 'Peito', 'Halteres', 'isolamento'),
      ('ex3', 'Tríceps Testa', 'Braços', 'Barra', 'isolamento'),
      ('ex4', 'Rosca Direta', 'Braços', 'Barra', 'isolamento');
    `);
  });

  describe('1. Migração 0006 e Retrocompatibilidade', () => {
    it('deve conter a migração 0006_biset_superset na lista de migrações (versão 8)', () => {
      const m8 = migrations.find((m) => m.name.includes('0006') || m.name.includes('biset_superset'));
      expect(m8).toBeDefined();
      expect(m8?.version).toBe(8);
    });

    it('deve adicionar superset_id e superset_type com CHECK constraint nas tabelas', () => {
      const m8 = migrations.find((m) => m.name.includes('0006') || m.name.includes('biset_superset'))!;
      const sqlFull = m8.sql.join('\n');

      expect(sqlFull).toContain('ALTER TABLE workout_exercises ADD COLUMN superset_id TEXT NULL');
      expect(sqlFull).toContain(
        "ALTER TABLE workout_exercises ADD COLUMN superset_type TEXT NULL CHECK (superset_type IN ('biset', 'superset'))"
      );
      expect(sqlFull).toContain('ALTER TABLE session_exercises ADD COLUMN superset_id TEXT NULL');
      expect(sqlFull).toContain(
        "ALTER TABLE session_exercises ADD COLUMN superset_type TEXT NULL CHECK (superset_type IN ('biset', 'superset'))"
      );
    });

    it('deve validar a restrição CHECK permitindo apenas "biset" ou "superset" no SQLite', () => {
      // Sucesso com 'biset'
      memoryDb.exec(`
        INSERT INTO workout_exercises (id, workout_id, exercise_id, position, superset_id, superset_type)
        VALUES ('we_test_1', 'w1', 'ex1', 0, 'uuid-1', 'biset');
      `);

      // Sucesso com 'superset'
      memoryDb.exec(`
        INSERT INTO workout_exercises (id, workout_id, exercise_id, position, superset_id, superset_type)
        VALUES ('we_test_2', 'w1', 'ex2', 1, 'uuid-1', 'superset');
      `);

      // Falha ao inserir valor inválido no CHECK
      expect(() => {
        memoryDb.exec(`
          INSERT INTO workout_exercises (id, workout_id, exercise_id, position, superset_id, superset_type)
          VALUES ('we_invalid', 'w1', 'ex3', 2, 'uuid-x', 'invalid_type');
        `);
      }).toThrow();
    });
  });

  describe('2. Repositório — linkExercisesPair e unlinkExercisePair', () => {
    beforeEach(() => {
      // Configura 4 exercícios com posições 0, 1, 2, 3 no Treino A
      memoryDb.exec(`
        INSERT INTO workout_exercises (id, workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_s)
        VALUES 
        ('we1', 'w1', 'ex1', 0, 3, 8, 12, 90),
        ('we2', 'w1', 'ex2', 1, 3, 8, 12, 90),
        ('we3', 'w1', 'ex3', 2, 3, 8, 12, 90),
        ('we4', 'w1', 'ex4', 3, 3, 8, 12, 90);
      `);
    });

    it('deve vincular dois exercícios gerando um UUID compartilhado e aplicando o tipo', () => {
      const supersetId = linkExercisesPair('we1', 'we2', 'biset');
      expect(supersetId).toBeDefined();
      expect(typeof supersetId).toBe('string');
      expect(supersetId.length).toBeGreaterThan(10);

      const rows = memoryDb.prepare(`
        SELECT id, superset_id, superset_type, position 
        FROM workout_exercises 
        WHERE workout_id = 'w1' 
        ORDER BY position ASC
      `).all() as any[];

      const rowA = rows.find((r) => r.id === 'we1');
      const rowB = rows.find((r) => r.id === 'we2');

      expect(rowA.superset_id).toBe(supersetId);
      expect(rowA.superset_type).toBe('biset');
      expect(rowB.superset_id).toBe(supersetId);
      expect(rowB.superset_type).toBe('biset');
    });

    it('deve garantir adjacência na ordem movendo o Exercício B logo após o Exercício A', () => {
      // we1 estava na pos 0, we4 estava na pos 3
      // Ao linkar we1 e we4: we4 deve ser movido para logo após we1 (pos 1)
      const supersetId = linkExercisesPair('we1', 'we4', 'superset');

      const rows = memoryDb.prepare(`
        SELECT id, position, superset_id 
        FROM workout_exercises 
        WHERE workout_id = 'w1' 
        ORDER BY position ASC
      `).all() as any[];

      expect(rows[0].id).toBe('we1');
      expect(rows[0].position).toBe(0);
      expect(rows[0].superset_id).toBe(supersetId);

      expect(rows[1].id).toBe('we4');
      expect(rows[1].position).toBe(1);
      expect(rows[1].superset_id).toBe(supersetId);

      // Os demais devem ser deslocados de forma contígua
      expect(rows[2].id).toBe('we2');
      expect(rows[2].position).toBe(2);

      expect(rows[3].id).toBe('we3');
      expect(rows[3].position).toBe(3);
    });

    it('deve desvincular um par com unlinkExercisePair limpando superset_id e superset_type para NULL', () => {
      const supersetId = linkExercisesPair('we1', 'we2', 'biset');

      unlinkExercisePair(supersetId);

      const rows = memoryDb.prepare(`
        SELECT id, superset_id, superset_type 
        FROM workout_exercises 
        WHERE workout_id = 'w1'
      `).all() as any[];

      const rowA = rows.find((r) => r.id === 'we1');
      const rowB = rows.find((r) => r.id === 'we2');

      expect(rowA.superset_id).toBeNull();
      expect(rowA.superset_type).toBeNull();
      expect(rowB.superset_id).toBeNull();
      expect(rowB.superset_type).toBeNull();
    });
  });

  describe('3. Limpeza de superset_id órfão', () => {
    beforeEach(() => {
      memoryDb.exec(`
        INSERT INTO workout_exercises (id, workout_id, exercise_id, position, target_sets, superset_id, superset_type)
        VALUES 
        ('we1', 'w1', 'ex1', 0, 3, 'pair-alpha', 'biset'),
        ('we2', 'w1', 'ex2', 1, 3, 'pair-alpha', 'biset'),
        ('we3', 'w1', 'ex3', 2, 3, NULL, NULL);
      `);
    });

    it('deve limpar automaticamente superset_id órfão quando um exercício do par é removido via deleteWorkoutExercise', () => {
      // Remove we2 (o 2º do par)
      deleteWorkoutExercise('we2');

      // we1 ficou sozinho com 'pair-alpha'
      const row1 = memoryDb.prepare(`SELECT superset_id, superset_type FROM workout_exercises WHERE id = 'we1'`).get() as any;
      expect(row1.superset_id).toBeNull();
      expect(row1.superset_type).toBeNull();
    });

    it('deve limpar automaticamente superset_id órfão quando cleanOrphanSupersets é chamado', () => {
      // Simula exclusão manual de um dos exercícios
      memoryDb.exec(`DELETE FROM workout_exercises WHERE id = 'we1'`);

      // we2 está órfão com 'pair-alpha'
      cleanOrphanSupersets('w1');

      const row2 = memoryDb.prepare(`SELECT superset_id, superset_type FROM workout_exercises WHERE id = 'we2'`).get() as any;
      expect(row2.superset_id).toBeNull();
      expect(row2.superset_type).toBeNull();
    });

    it('deve limpar superset quando reordenar os exercícios deixando o par não adjacente', () => {
      // Insere outro exercício
      memoryDb.exec(`
        INSERT INTO workout_exercises (id, workout_id, exercise_id, position, target_sets)
        VALUES ('we4', 'w1', 'ex4', 3, 3);
      `);

      // Reordena de forma a separar we1 e we2: we1, we3, we2, we4
      reorderWorkoutExercises('w1', ['we1', 'we3', 'we2', 'we4']);

      const rows = memoryDb.prepare(`SELECT id, position, superset_id FROM workout_exercises WHERE workout_id = 'w1' ORDER BY position ASC`).all() as any[];
      const r1 = rows.find((r) => r.id === 'we1');
      const r2 = rows.find((r) => r.id === 'we2');

      // Como deixaram de ser adjacentes, o agrupamento deve ser desfeito
      expect(r1.superset_id).toBeNull();
      expect(r2.superset_id).toBeNull();
    });

    it('deve limpar órfãos durante o saveWorkout se um exercício do par for descartado', () => {
      // saveWorkout passando apenas we1 e we3 (we2 foi removido)
      saveWorkout('w1', {
        name: 'Treino A',
        exercises: [
          {
            id: 'we1',
            exerciseId: 'ex1',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            position: 0,
            targetSets: 3,
            repMin: 8,
            repMax: 12,
            restS: 90,
            supersetId: 'pair-alpha',
            supersetType: 'biset',
          },
          {
            id: 'we3',
            exerciseId: 'ex3',
            name: 'Tríceps Testa',
            muscleGroup: 'Braços',
            equipment: 'Barra',
            position: 1,
            targetSets: 3,
            repMin: 8,
            repMax: 12,
            restS: 90,
          },
        ],
      });

      const workout = getWorkoutForEdit('w1')!;
      const savedEx1 = workout.exercises.find((e) => e.id === 'we1')!;

      // supersetId de we1 deve ter sido limpo para null porque ficou sozinho
      expect(savedEx1.supersetId).toBeNull();
      expect(savedEx1.supersetType).toBeNull();
    });
  });

  describe('4. startWorkoutSession — Clonagem de superset_id e superset_type', () => {
    beforeEach(() => {
      memoryDb.exec(`
        INSERT INTO workout_exercises (id, workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_s, superset_id, superset_type)
        VALUES 
        ('we1', 'w1', 'ex1', 0, 3, 8, 12, 90, 'pair-uuid-clone', 'biset'),
        ('we2', 'w1', 'ex2', 1, 3, 8, 12, 90, 'pair-uuid-clone', 'biset'),
        ('we3', 'w1', 'ex3', 2, 3, 8, 12, 90, NULL, NULL);
      `);
    });

    it('deve clonar perfeitamente superset_id e superset_type para session_exercises ao iniciar sessão', () => {
      const sessionId = startWorkoutSession('w1', 'Treino A');
      expect(sessionId).toBeDefined();

      const seRows = memoryDb.prepare(`
        SELECT exercise_id, position, superset_id, superset_type 
        FROM session_exercises 
        WHERE session_id = ? 
        ORDER BY position ASC
      `).all(sessionId) as any[];

      expect(seRows).toHaveLength(3);

      expect(seRows[0].exercise_id).toBe('ex1');
      expect(seRows[0].superset_id).toBe('pair-uuid-clone');
      expect(seRows[0].superset_type).toBe('biset');

      expect(seRows[1].exercise_id).toBe('ex2');
      expect(seRows[1].superset_id).toBe('pair-uuid-clone');
      expect(seRows[1].superset_type).toBe('biset');

      expect(seRows[2].exercise_id).toBe('ex3');
      expect(seRows[2].superset_id).toBeNull();
      expect(seRows[2].superset_type).toBeNull();
    });
  });
});

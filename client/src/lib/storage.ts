import type { Workout, InsertWorkout, UserPreferences, Exercise, AbsExercise } from "@shared/schema";
import { exerciseSchema, absExerciseSchema, cardioSchema } from "@shared/schema";
import { z } from "zod";
import { toast } from '@/hooks/use-toast';
import { presetCycleNames } from '@/lib/workout-cycle';
import type { PersonalBestReset } from '@/lib/personal-best';
import { requestPersistentStorage } from '@/lib/durability';

export interface CustomWorkoutTemplate {
  id: number;
  name: string;
  exercises: Exercise[];
  abs?: AbsExercise[];
  includeInAutoSchedule?: boolean;
}

const STORAGE_KEYS = {
  WORKOUTS: 'ironpath_workouts',
  PREFERENCES: 'ironpath_preferences',
  CURRENT_ID: 'ironpath_current_id',
  EXERCISE_HISTORY: 'ironpath_exercise_history',
  CUSTOM_TEMPLATES: 'ironpath_custom_templates',
  AUTO_SCHEDULE_WORKOUTS: 'ironpath_auto_schedule_workouts',
  HIDDEN_PRESETS: 'ironpath_hidden_presets',
  PRESET_PROMPTS: 'ironpath_preset_prompts',
  STREAK_DAYS: 'ironpath_streak_days',
  QUARANTINE: 'ironpath_quarantined_workouts',
  CUSTOM_EXERCISES: 'ironpath_custom_exercises',
  PERSONAL_BEST_RESETS: 'ironpath_personal_best_resets',
  EXERCISE_NOTES: 'ironpath_exercise_notes'
} as const;

/**
 * Switches kept as plain strings by other modules (`workout-prefs.ts` and the
 * theme). Listed so a backup really does hold "every setting", as Settings
 * says it does; they used to be left out.
 */
const SETTING_KEYS = [
  'theme',
  'ironpath_rest_timer',
  'ironpath_rest_timer_sound',
  'ironpath_keep_screen_on',
] as const;

/**
 * An exercise the user added themselves.
 *
 * `block` decides which half of a workout it belongs to, and therefore how it
 * is logged. A main exercise is sets x weight x reps like everything in the
 * built-in library. A warm-up entry joins the core block, which records reps
 * *or* a duration and has no weight at all — the right home for a bear crawl
 * or a carry, which the weighted model only fits by pretending the load is 0.
 */
export interface CustomExercise {
  id: number;
  name: string;
  block: 'main' | 'warmup';
  equipment?: 'machine' | 'freeweight' | 'both';
  region?: string;
  defaultWeight?: number;
  defaultReps?: number;
  defaultRest?: string;
  defaultTime?: string;
  /** Chosen from the bundled photos; absent means no image, which is the default. */
  imageSlug?: string | null;
  createdAt?: string;
}

/** A stored record that could not be parsed, kept so it is not simply lost. */
export interface QuarantinedWorkout {
  quarantinedAt: string;
  reason: string;
  record: unknown;
}

/** Long enough for "seat 4, pin 7, feet high", short enough to stay one line. */
export const EXERCISE_NOTE_MAX = 80;

// Enough to recover from a bad release without letting a pathological store
// grow without bound.
const QUARANTINE_LIMIT = 50;


interface ExerciseHistoryEntry {
  sets: { weight: number; reps: number; rest?: string }[];
  date: string;
}


const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const storedWorkoutSchema = z.object({
  id: z.number().int().positive(),
  date: dateStringSchema,
  type: z.string().min(1),
  exercises: z.array(exerciseSchema),
  abs: z.array(absExerciseSchema),
  cardio: cardioSchema.optional().nullable(),
  completed: z.boolean().nullable().optional(),
  duration: z.number().int().nullable().optional(),
  startedAt: z.coerce.date().nullable().optional(),
  createdAt: z.coerce.date().optional(),
  updatedAt: z.coerce.date().optional(),
});

const storedPreferencesSchema = z.object({
  id: z.number().int().positive().optional(),
  darkMode: z.boolean().optional(),
  autoIncrement: z.boolean().optional(),
  notifications: z.boolean().optional(),
  updatedAt: z.coerce.date().optional(),
});

const customTemplateSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  exercises: z.array(exerciseSchema),
  abs: z.array(absExerciseSchema).optional(),
  includeInAutoSchedule: z.boolean().optional(),
});

const customExerciseSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  block: z.enum(['main', 'warmup']),
  equipment: z.enum(['machine', 'freeweight', 'both']).optional(),
  region: z.string().optional(),
  defaultWeight: z.number().optional(),
  defaultReps: z.number().optional(),
  defaultRest: z.string().optional(),
  defaultTime: z.string().optional(),
  imageSlug: z.string().nullable().optional(),
  createdAt: z.string().optional(),
});

const exerciseHistorySchema = z.record(
  z.string(),
  z.object({
    sets: z.array(
      z.object({
        weight: z.number(),
        reps: z.number(),
        rest: z.string().optional(),
      })
    ),
    date: z.string(),
  })
);

/**
 * Shape of an exported backup file.
 *
 * Only `workouts` and `preferences` are required, so a file written by an
 * earlier build still restores — anything it omits is left untouched rather
 * than reset.
 */
const backupSchema = z.object({
  version: z.number().optional(),
  exportedAt: z.string().optional(),
  // Checked one at a time in `importData`, the way the read path does it, so
  // one unreadable workout cannot veto restoring all the others.
  workouts: z.array(z.unknown()),
  preferences: storedPreferencesSchema,
  customTemplates: z.array(customTemplateSchema).optional(),
  exerciseHistory: exerciseHistorySchema.optional(),
  exerciseNotes: z.record(z.string(), z.string()).optional(),
  autoScheduleWorkouts: z.array(z.string()).optional(),
  hiddenPresets: z.record(z.string(), z.boolean()).optional(),
  presetPrompts: z.record(z.string(), z.boolean()).optional(),
  streakDays: z.array(z.number().int().min(0).max(6)).optional(),
  customExercises: z.array(customExerciseSchema).optional(),
  personalBestResets: z
    .array(
      z.object({
        machine: z.string(),
        resetOn: z.string(),
        manual: z.object({ weight: z.number(), reps: z.number() }).optional(),
      })
    )
    .optional(),
  settings: z.record(z.string(), z.string()).optional(),
  quarantined: z
    .array(
      z.object({
        quarantinedAt: z.string(),
        reason: z.string(),
        record: z.unknown(),
      })
    )
    .optional(),
});

const BACKUP_VERSION = 1;

export interface IronPathBackup {
  version: number;
  exportedAt: string;
  workouts: Workout[];
  preferences: UserPreferences;
  customTemplates: CustomWorkoutTemplate[];
  exerciseHistory: Record<string, ExerciseHistoryEntry>;
  exerciseNotes?: Record<string, string>;
  autoScheduleWorkouts: string[];
  hiddenPresets: Record<string, boolean>;
  presetPrompts: Record<string, boolean>;
  streakDays: number[];
  quarantined: QuarantinedWorkout[];
  customExercises: CustomExercise[];
  personalBestResets: PersonalBestReset[];
  settings: Record<string, string>;
}

/**
 * Thrown when an edit could not be written to this device.
 *
 * A distinct type so a caller can tell "your data is not durable" apart from a
 * programming error, and so the message shown to a user is not a raw browser
 * exception.
 */
export class StorageWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageWriteError';
  }
}

/**
 * Thrown when the stored workout has moved on since this tab last saw it.
 *
 * Every save serialises the whole workout — including the exercises array this
 * tab loaded. Two tabs open on the same workout each wrote their own complete
 * copy, so the later write erased the earlier one's sets, and both screens
 * carried on showing numbers that were no longer on disk. The loss was
 * invisible until a reload.
 *
 * An installed PWA plus the site open in a browser tab is an ordinary state.
 */
export class ConcurrentEditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConcurrentEditError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Drop null fields: for the optional fields of a set, null and absent mean the same. */
function withoutNulls(value: unknown): unknown {
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== null));
}

export class LocalWorkoutStorage {
  private storageLimit = 5 * 1024 * 1024; // 5MB approximate
  private warningThreshold = 0.8;
  private warned = false;
  /**
   * Values the browser refused to store, by key.
   *
   * Only those. One refused write used to switch *every* read over to memory,
   * where nothing else had been put: failing to save a one-line note emptied
   * the calendar, the history and the custom workouts until the app was
   * reloaded, and whatever was logged meanwhile was written over nothing and
   * then lost. Now each key falls back on its own, and goes back to disk on
   * its next successful write.
   */
  private memoryStore: Record<string, string> = {};
  private failureReported = false;
  private cleaningUp = false;

  /** Whether anything is being held in memory because it could not be stored. */
  private get storageFailed(): boolean {
    return Object.keys(this.memoryStore).length > 0;
  }

  private safeGetItem(key: string): string | null {
    if (key in this.memoryStore) return this.memoryStore[key];
    try {
      return localStorage.getItem(key);
    } catch (err) {
      // "Block all cookies" makes even touching `localStorage` throw.
      console.error('localStorage getItem failed', err);
      return null;
    }
  }

  /**
   * Write a key, falling back to memory when the browser refuses.
   *
   * Returns whether the value actually reached localStorage. That return value
   * is the whole point: this used to swallow the failure and return normally,
   * so a caller's `catch` never fired and the success path ran. A workout could
   * be reported as "Auto-saved" with nothing whatsoever persisted — Safari
   * private mode, "block all cookies", and an exhausted quota all throw here.
   *
   * Falling back to memory is still right: the session keeps working. What was
   * wrong was not saying so.
   */
  private safeSetItem(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
    } catch (err) {
      console.error('localStorage setItem failed', err);
      this.memoryStore[key] = value;
      this.handleStorageError(err);
      // Making room may have let it through after all.
      return !(key in this.memoryStore);
    }
    delete this.memoryStore[key];
    if (!this.storageFailed) this.failureReported = false;
    this.checkQuota();
    return true;
  }

  private safeRemoveItem(key: string): void {
    delete this.memoryStore[key];
    try {
      localStorage.removeItem(key);
    } catch (err) {
      console.error('localStorage removeItem failed', err);
      this.handleStorageError(err);
    }
  }

  private computeUsage(): number {
    let keys: string[] = [];
    try {
      keys = Object.keys(localStorage);
    } catch {
      // No storage at all: only what is in memory counts.
    }
    let total = 0;
    for (const key of Array.from(new Set([...keys, ...Object.keys(this.memoryStore)]))) {
      total += key.length + (this.safeGetItem(key)?.length ?? 0);
    }
    return total;
  }

  private checkQuota() {
    const usage = this.computeUsage();
    if (usage >= this.storageLimit * this.warningThreshold && !this.warned) {
      toast({
        title: 'Storage nearly full',
        description: 'Old workouts will be removed automatically soon.',
      });
      this.warned = true;
    }
    if (usage > this.storageLimit) {
      this.cleanupOldWorkouts();
    }
  }

  private handleStorageError(err: unknown) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    if (isQuota) {
      const removed = this.cleanupOldWorkouts();
      if (removed > 0) this.retryHeldWrites();
      if (removed === 0 && this.failureReported) return;
      this.failureReported = true;
      toast({
        title: 'Storage full',
        description:
          removed > 0
            ? 'Older workout data was removed to free space.'
            : 'Your latest changes are only kept until the app closes. Nothing was deleted. ' +
              'Export a backup from Settings now.',
        variant: 'destructive',
      });
    } else {
      // Once is enough: autosave would otherwise repeat this every two seconds.
      if (this.failureReported) return;
      this.failureReported = true;
      toast({
        title: 'Storage error',
        description: 'Unable to access browser storage. Working in memory only.',
        variant: 'destructive',
      });
    }
  }

  /** Store what is being held in memory, now that there is room for it. */
  private retryHeldWrites(): void {
    for (const [key, value] of Object.entries(this.memoryStore)) {
      try {
        localStorage.setItem(key, value);
        delete this.memoryStore[key];
      } catch {
        // Still no room. It stays in memory, and the next save tries again.
      }
    }
  }

  getStorageUsage() {
    const used = this.computeUsage();
    return { used, limit: this.storageLimit, percent: used / this.storageLimit };
  }

  /**
   * Drop the oldest workouts until storage is back under the threshold.
   *
   * Returns how many were removed, so callers can describe what actually
   * happened instead of assuming.
   */
  private cleanupOldWorkouts(): number {
    // This writes through safeSetItem, which re-runs checkQuota, which calls
    // back here. When the overage is not the workout list that loop has no
    // base case: it empties the history, keeps recursing on an empty array,
    // and blows the stack. safeSetItem's own try/catch then swallows the
    // RangeError and flips the store into memory-only mode — so the app looks
    // completely normal and silently stops persisting until the next reload.
    if (this.cleaningUp) return 0;
    this.cleaningUp = true;

    try {
      const stored = this.safeGetItem(STORAGE_KEYS.WORKOUTS);
      if (!stored) return 0;

      let workouts: Workout[] = [];
      try {
        workouts = JSON.parse(stored);
      } catch {
        return 0;
      }
      if (!Array.isArray(workouts)) return 0;

      workouts = workouts.filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
      const originalCount = workouts.length;
      const targetUsage = this.storageLimit * this.warningThreshold;
      const usageElsewhere = this.computeUsage() - stored.length;

      // If everything else on this origin already exceeds the target, no
      // amount of trimming helps. Throwing away someone's training history to
      // achieve nothing is worse than being over budget.
      if (usageElsewhere > targetUsage) {
        console.warn(
          'IronPath: storage is over budget, but workout history is not the cause. Leaving it intact.'
        );
        return 0;
      }

      while (workouts.length > 0) {
        if (usageElsewhere + JSON.stringify(workouts).length <= targetUsage) break;
        workouts.shift();
      }

      const removed = originalCount - workouts.length;
      if (removed > 0) {
        this.safeSetItem(STORAGE_KEYS.WORKOUTS, JSON.stringify(workouts));
      }
      return removed;
    } finally {
      this.cleaningUp = false;
    }
  }
  private getCurrentId(): number {
    const stored = this.safeGetItem(STORAGE_KEYS.CURRENT_ID);
    return stored ? parseInt(stored, 10) : 1;
  }

  private setCurrentId(id: number): void {
    this.safeSetItem(STORAGE_KEYS.CURRENT_ID, id.toString());
  }

  /**
   * Make a stored record readable where the fix is certain, so a workout is
   * not set aside over something that does not matter.
   *
   * - `equipment` became required after some records were saved. Nothing reads
   *   it back off a stored workout, so the neutral value invents nothing.
   * - A number typed as "." became NaN, which JSON stores as null, and null is
   *   not a number. One stray dot in a core exercise's reps took the whole
   *   workout off the calendar. Null here means the field was left empty.
   * - Ticking cardio on a workout saved without any stored a tick and no type.
   */
  private repairStoredWorkout(candidate: unknown): unknown {
    if (!isRecord(candidate) || !Array.isArray(candidate.exercises)) return candidate;

    const { cardio } = candidate;
    return {
      ...candidate,
      abs: Array.isArray(candidate.abs) ? candidate.abs.map(withoutNulls) : [],
      cardio: isRecord(cardio) && !cardio.type ? { ...cardio, type: 'Treadmill' } : cardio,
      exercises: candidate.exercises.map((exercise: unknown) => {
        if (!isRecord(exercise)) return exercise;
        return {
          ...exercise,
          equipment: exercise.equipment || 'both',
          sets: Array.isArray(exercise.sets) ? exercise.sets.map(withoutNulls) : exercise.sets,
        };
      }),
    };
  }

  /**
   * Put back workouts that were set aside but can be read now.
   *
   * A record is set aside when this version cannot read it, and a later
   * version may. Without this, the fix for whatever set it aside would help
   * new workouts only, and the ones already lost would stay lost.
   *
   * A day holds one workout, so a day that has another by now keeps it, and
   * the older record stays set aside.
   */
  recoverSetAsideWorkouts(): number {
    const setAside = this.getQuarantinedWorkouts();
    if (setAside.length === 0) return 0;

    const workouts = this.getWorkouts();
    const recovered: Workout[] = [];
    const remaining = setAside.filter(entry => {
      const result = this.readWorkout(entry.record);
      if (!('workout' in result)) return true;
      const { workout } = result;
      const known = [...workouts, ...recovered];
      // Repaired on the way in already, so this copy is no longer needed.
      if (known.some(w => w.id === workout.id && w.date === workout.date)) return false;
      if (known.some(w => w.id === workout.id || w.date === workout.date)) return true;
      recovered.push(workout);
      return false;
    });

    if (remaining.length === setAside.length) return 0;
    if (recovered.length > 0 && !this.saveWorkouts([...workouts, ...recovered])) return 0;
    this.safeSetItem(STORAGE_KEYS.QUARANTINE, JSON.stringify(remaining));
    return recovered.length;
  }

  getQuarantinedWorkouts(): QuarantinedWorkout[] {
    try {
      const stored = this.safeGetItem(STORAGE_KEYS.QUARANTINE);
      const parsed = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  /** Append newly-rejected records, ignoring ones already set aside. Returns how many were new. */
  private quarantineWorkouts(records: QuarantinedWorkout[]): number {
    const existing = this.getQuarantinedWorkouts();
    const seen = new Set(existing.map(entry => JSON.stringify(entry.record)));
    const additions = records.filter(entry => !seen.has(JSON.stringify(entry.record)));

    // Reads happen constantly; only write when something is actually new.
    if (additions.length === 0) return 0;

    const merged = [...existing, ...additions].slice(-QUARANTINE_LIMIT);
    this.safeSetItem(STORAGE_KEYS.QUARANTINE, JSON.stringify(merged));
    return additions.length;
  }

  /**
   * Parse a stored value, setting it aside if it is not JSON at all.
   *
   * Returning an empty list for damaged text is only safe if nothing writes
   * afterwards, and something always does: the next workout saved replaced the
   * whole unreadable history with itself. The text is now kept in the
   * quarantine, which every backup carries, so it can still be recovered.
   */
  private parseStored(key: string): unknown {
    const stored = this.safeGetItem(key);
    if (!stored) return undefined;
    try {
      return JSON.parse(stored);
    } catch (err) {
      console.error(`Failed to parse ${key}`, err);
      const added = this.quarantineWorkouts([
        { quarantinedAt: new Date().toISOString(), reason: `${key} is not readable`, record: stored },
      ]);
      if (added > 0) {
        toast({
          title: 'Some saved data could not be read',
          description: 'It was set aside, not deleted. Export a backup from Settings to keep a copy.',
          variant: 'destructive',
        });
      }
      return undefined;
    }
  }

  /**
   * Check one stored or imported workout, repairing what can be repaired.
   *
   * Shared by the read path and restore. Restore used to skip the repair, so
   * the app could read an old workout off the phone but not out of its own
   * backup file.
   */
  private readWorkout(candidate: unknown): { workout: Workout } | { rejected: QuarantinedWorkout } {
    const validated = storedWorkoutSchema.safeParse(this.repairStoredWorkout(candidate));
    if (!validated.success) {
      return {
        rejected: {
          quarantinedAt: new Date().toISOString(),
          reason: validated.error.issues
            .map(issue => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
            .join('; '),
          record: candidate,
        },
      };
    }

    const workout = validated.data;
    return {
      workout: {
        ...workout,
        completed: Boolean(workout.completed),
        duration: workout.duration ?? null,
        cardio: workout.cardio ?? undefined,
        createdAt: workout.createdAt ?? new Date(),
        /*
         * Null, not `new Date()`. A record written before `updatedAt` existed
         * has none stored, and inventing one here invents a *different* one on
         * every read — so the stamp a screen loads is always older than the one
         * the next save reads back, and the conflict check fires every time. A
         * legacy workout could never be saved again: every autosave failed with
         * "changed in another tab" with a single tab open, permanently.
         *
         * Null means "no basis to detect a conflict", which is the truth, and
         * `updateWorkout` skips the check and stamps a real value — so the
         * record heals on its first write and is protected from then on.
         */
        updatedAt: workout.updatedAt ?? null,
      } as Workout,
    };
  }

  /**
   * Read the stored workouts.
   *
   * Anything that fails validation is set aside rather than dropped. This used
   * to `continue` past a bad record, and since the next write persists
   * whatever this returned, the record was then gone for good — no error, no
   * trace. One required field added to the schema was enough to erase history.
   */
  private getWorkouts(): Workout[] {
    const parsed = this.parseStored(STORAGE_KEYS.WORKOUTS);
    if (!Array.isArray(parsed)) return [];

    const workouts: Workout[] = [];
    const rejected: QuarantinedWorkout[] = [];
    for (const candidate of parsed) {
      const result = this.readWorkout(candidate);
      if ('workout' in result) workouts.push(result.workout);
      else rejected.push(result.rejected);
    }

    if (rejected.length > 0) {
      this.quarantineWorkouts(rejected);
    }

    return workouts;
  }

  /** Returns whether the workouts actually reached localStorage. */
  private saveWorkouts(workouts: Workout[]): boolean {
    return this.safeSetItem(STORAGE_KEYS.WORKOUTS, JSON.stringify(workouts));
  }

  private getExerciseHistory(): Record<string, ExerciseHistoryEntry> {
    const parsed = this.parseStored(STORAGE_KEYS.EXERCISE_HISTORY);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, ExerciseHistoryEntry>)
      : {};
  }

  private saveExerciseHistory(history: Record<string, ExerciseHistoryEntry>): void {
    this.safeSetItem(STORAGE_KEYS.EXERCISE_HISTORY, JSON.stringify(history));
  }

  private getCustomTemplatesInternal(): CustomWorkoutTemplate[] {
    const parsed = this.parseStored(STORAGE_KEYS.CUSTOM_TEMPLATES);
    const templates = Array.isArray(parsed) ? parsed.filter(Boolean) : [];
    return templates.map((t: CustomWorkoutTemplate) => ({
      includeInAutoSchedule: false,
      abs: [],
      ...t,
    }));
  }

  private saveCustomTemplates(templates: CustomWorkoutTemplate[]): void {
    this.safeSetItem(STORAGE_KEYS.CUSTOM_TEMPLATES, JSON.stringify(templates));
  }

  getCustomTemplatesSync(): CustomWorkoutTemplate[] {
    try {
      return this.getCustomTemplatesInternal();
    } catch {
      return [];
    }
  }

  getAutoScheduleWorkouts(): string[] {
    try {
      const stored = this.safeGetItem(STORAGE_KEYS.AUTO_SCHEDULE_WORKOUTS);
      const parsed = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  getHiddenPresets(): Record<string, boolean> {
    try {
      const stored = this.safeGetItem(STORAGE_KEYS.HIDDEN_PRESETS);
      const parsed = stored ? JSON.parse(stored) : {};
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }

  saveHiddenPresets(presets: Record<string, boolean>): void {
    this.safeSetItem(STORAGE_KEYS.HIDDEN_PRESETS, JSON.stringify(presets));
  }

  /**
   * Answers to "also hide it?" with "Don't show again" ticked. Auto-Schedule
   * no longer asks (hiding moved to the workout list), so nothing reads this;
   * it is kept so backups that carry it still restore, and are written whole.
   */
  getPresetPromptPrefs(): Record<string, boolean> {
    try {
      const stored = this.safeGetItem(STORAGE_KEYS.PRESET_PROMPTS);
      const parsed = stored ? JSON.parse(stored) : {};
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }

  savePresetPromptPrefs(prefs: Record<string, boolean>): void {
    this.safeSetItem(STORAGE_KEYS.PRESET_PROMPTS, JSON.stringify(prefs));
  }

  saveAutoScheduleWorkouts(names: string[]): void {
    this.safeSetItem(
      STORAGE_KEYS.AUTO_SCHEDULE_WORKOUTS,
      JSON.stringify(names)
    );
  }

  /**
   * A standing note per exercise: seat height, pin position, which grip.
   *
   * Keyed by exercise name, like personal bests and history, so it follows the
   * exercise into every workout that contains it rather than living on one
   * session's record.
   */
  getExerciseNotes(): Record<string, string> {
    try {
      const stored = this.safeGetItem(STORAGE_KEYS.EXERCISE_NOTES);
      const parsed: unknown = stored ? JSON.parse(stored) : null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const notes: Record<string, string> = {};
      for (const [name, note] of Object.entries(parsed)) {
        if (typeof note === 'string' && note.trim() !== '') notes[name] = note;
      }
      return notes;
    } catch {
      return {};
    }
  }

  /** An empty note removes the entry, so cleared notes do not accumulate. */
  saveExerciseNote(exercise: string, note: string): void {
    const notes = this.getExerciseNotes();
    const trimmed = note.trim().slice(0, EXERCISE_NOTE_MAX);
    if (trimmed === '') delete notes[exercise];
    else notes[exercise] = trimmed;
    this.safeSetItem(STORAGE_KEYS.EXERCISE_NOTES, JSON.stringify(notes));
  }

  getStreakDays(): number[] {
    try {
      const stored = this.safeGetItem(STORAGE_KEYS.STREAK_DAYS);
      const parsed = stored ? JSON.parse(stored) : null;
      const defaultDays = [0, 1, 2, 3, 4, 5, 6];
      return Array.isArray(parsed)
        ? parsed.filter(d => typeof d === 'number')
        : defaultDays;
    } catch {
      return [0, 1, 2, 3, 4, 5, 6];
    }
  }

  saveStreakDays(days: number[]): void {
    this.safeSetItem(STORAGE_KEYS.STREAK_DAYS, JSON.stringify(days));
  }

  async getLastExerciseSets(machine: string): Promise<{ weight: number; reps: number; rest?: string }[] | undefined> {
    const history = this.getExerciseHistory();
    return history[machine]?.sets;
  }

  private updateExerciseHistory(exercises: Exercise[], date: string) {
    const history = this.getExerciseHistory();
    for (const e of exercises) {
      // only record history when all sets have numeric values
      if (
        e.sets.some(
          s =>
            s.weight === undefined ||
            s.reps === undefined ||
            (s.rest ?? '').trim() === ''
        )
      ) {
        continue;
      }
      const key = e.machine; // use machine name to avoid duplicate codes

      // Only move history forward. This used to overwrite unconditionally, so
      // editing an old session rewrote "last used" with that session's older
      // numbers and every future workout pre-filled from them.
      //
      // Seen in real data: a user's Seated Leg Press history read 130 dated
      // 2026-07-07 while she had 140s logged on the 9th, 14th and 21st —
      // because the July 7th workout was edited on the 26th, after all three.
      const existing = history[key];
      if (existing && existing.date > date) continue;

      history[key] = {
        sets: e.sets.map(s => ({ weight: s.weight!, reps: s.reps!, rest: s.rest })),
        date,
      };
    }
    this.saveExerciseHistory(history);
  }


  async getWorkout(id: number): Promise<Workout | undefined> {
    const workouts = this.getWorkouts();
    return workouts.find(w => w.id === id);
  }

  async getWorkoutByDate(date: string): Promise<Workout | undefined> {
    const workouts = this.getWorkouts();
    return workouts.find(w => w.date === date);
  }

  async getAllWorkouts(): Promise<Workout[]> {
    return this.getWorkouts().sort((a, b) => a.date.localeCompare(b.date));
  }

  async getWorkoutsByDateRange(startDate: string, endDate: string): Promise<Workout[]> {
    const workouts = this.getWorkouts();
    return workouts
      .filter(w => w.date >= startDate && w.date <= endDate)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  /**
   * `replaceId` is the workout this one takes the place of. Both changes go in
   * one write: deleting the old one first and then saving the new one left a
   * moment where a refused write, or the app being closed, lost both.
   */
  async createWorkout(
    workout: InsertWorkout,
    { replaceId }: { replaceId?: number } = {},
  ): Promise<Workout> {
    const workouts = this.getWorkouts().filter(w => w.id !== replaceId);
    const id = this.getCurrentId();
    const now = new Date();
    
    const newWorkout = {
      ...workout,
      id,
      duration: workout.duration ?? null,
      createdAt: now,
      updatedAt: now,
    } as Workout;
    
    workouts.push(newWorkout);
    this.saveWorkouts(workouts);
    this.setCurrentId(id + 1);

    // There is now something worth keeping, and this runs from a tap.
    void requestPersistentStorage();

    return newWorkout;
  }

  /**
   * `expectedUpdatedAt` is what the caller last saw on this record. If the
   * stored copy is newer, another tab has written since, and overwriting would
   * erase whatever it saved — so this refuses instead. Omit it and the check is
   * skipped, which keeps every other caller behaving as before.
   *
   * Passing it as `null` is not the same as omitting it. Null means the caller
   * read a record that had no stamp — true of anything logged before
   * `updatedAt` existed. If one is stored now, it was added after that read, so
   * the record has moved on and this refuses exactly as it would for any other
   * stale expectation. Without that distinction a legacy workout kept the
   * original silent-overwrite bug this check exists to prevent.
   */
  async updateWorkout(
    id: number,
    updates: Partial<InsertWorkout>,
    options: { expectedUpdatedAt?: Date | null } = {},
  ): Promise<Workout | undefined> {
    const workouts = this.getWorkouts();
    const index = workouts.findIndex(w => w.id === id);

    if (index === -1) return undefined;

    const { expectedUpdatedAt } = options;
    const storedUpdatedAt = workouts[index].updatedAt;
    if (
      'expectedUpdatedAt' in options &&
      storedUpdatedAt != null &&
      (expectedUpdatedAt == null || storedUpdatedAt.getTime() > expectedUpdatedAt.getTime())
    ) {
      throw new ConcurrentEditError(
        'This workout was changed somewhere else — another tab or window. ' +
          'Reload to pick up those changes before editing further.',
      );
    }
    
    /*
     * `updatedAt` must strictly increase, because the conflict check above
     * compares against it. `new Date()` has millisecond resolution, so two
     * writes inside the same millisecond — a create followed straight away by
     * the first autosave, say — would carry identical stamps and a genuine
     * conflict would slip through. Found by a test that failed about half the
     * time, not by reading this.
     */
    const now = new Date();
    const nextUpdatedAt =
      storedUpdatedAt != null && now.getTime() <= storedUpdatedAt.getTime()
        ? new Date(storedUpdatedAt.getTime() + 1)
        : now;

    const updatedWorkout = {
      ...workouts[index],
      ...updates,
      duration: updates.duration ?? workouts[index].duration ?? null,
      updatedAt: nextUpdatedAt,
    } as Workout;
    
    workouts[index] = updatedWorkout;

    // Throwing here is what stops the caller reporting a save that did not
    // happen. The edit is still in the in-memory store, so the session keeps
    // working — the user is simply told the truth about durability.
    if (!this.saveWorkouts(workouts)) {
      throw new StorageWriteError(
        'Workout could not be saved to this device. It is kept in memory for ' +
          'this session only.',
      );
    }

    if (updates.exercises) {
      this.updateExerciseHistory(updatedWorkout.exercises, updatedWorkout.date);
    }

    return updatedWorkout;
  }

  async deleteWorkout(id: number): Promise<boolean> {
    const workouts = this.getWorkouts();
    const filteredWorkouts = workouts.filter(w => w.id !== id);
    
    if (filteredWorkouts.length === workouts.length) return false;
    
    this.saveWorkouts(filteredWorkouts);
    return true;
  }

  async getCustomTemplates(): Promise<CustomWorkoutTemplate[]> {
    return this.getCustomTemplatesInternal();
  }

  async addCustomTemplate(template: Omit<CustomWorkoutTemplate, 'id'>): Promise<CustomWorkoutTemplate> {
    const templates = this.getCustomTemplatesInternal();
    const id = templates.length > 0 ? Math.max(...templates.map(t => t.id)) + 1 : 1;
    const newTemplate: CustomWorkoutTemplate = {
      id,
      includeInAutoSchedule: template.includeInAutoSchedule ?? false,
      abs: template.abs ?? [],
      ...template,
    };
    templates.push(newTemplate);
    this.saveCustomTemplates(templates);
    return newTemplate;
  }

  /**
   * Keep the stored auto-schedule rotation in step with a template rename or
   * deletion.
   *
   * The rotation persists workout *names*, so without this a rename silently
   * drops the template from the schedule (the old name no longer resolves) and
   * a deletion leaves behind a name that resolves to nothing — which, if it was
   * the only selection, produced an empty cycle and stamped `type: undefined`
   * across the calendar.
   *
   * Pass `null` as `nextName` for a deletion.
   *
   * Must be called *after* the template list has been written, so that the
   * "is this name still claimed" check sees the new state.
   */
  private syncAutoScheduleName(previousName: string, nextName: string | null): void {
    const selected = this.getAutoScheduleWorkouts();
    if (!selected.includes(previousName)) return;

    // A built-in preset, or another custom template, may still answer to this
    // name. Rewriting the entry would silently deselect that one instead.
    const stillClaimed =
      presetCycleNames.has(previousName) ||
      this.getCustomTemplatesInternal().some(t => t.name === previousName);
    if (stillClaimed) return;

    const updated =
      nextName === null
        ? selected.filter(name => name !== previousName)
        : selected.map(name => (name === previousName ? nextName : name));

    this.saveAutoScheduleWorkouts(updated);
  }

  async deleteCustomTemplate(id: number): Promise<boolean> {
    const templates = this.getCustomTemplatesInternal();
    const removed = templates.find(t => t.id === id);
    const filtered = templates.filter(t => t.id !== id);
    if (filtered.length === templates.length) return false;
    this.saveCustomTemplates(filtered);
    if (removed) {
      this.syncAutoScheduleName(removed.name, null);
    }
    return true;
  }

  async updateCustomTemplate(
    id: number,
    updates: Omit<CustomWorkoutTemplate, 'id'>,
  ): Promise<CustomWorkoutTemplate | undefined> {
    const templates = this.getCustomTemplatesInternal();
    const index = templates.findIndex(t => t.id === id);
    if (index === -1) return undefined;
    const previousName = templates[index].name;
    const updated = {
      ...templates[index],
      ...updates,
      abs: updates.abs ?? templates[index].abs ?? [],
    };
    templates[index] = updated;
    this.saveCustomTemplates(templates);
    if (updated.name !== previousName) {
      this.syncAutoScheduleName(previousName, updated.name);
    }
    return updated;
  }

  /**
   * Exercises whose personal best the user has chosen to start over.
   *
   * The reason is theirs — an injury, time away, or simply wanting a target
   * that reflects where they are now. Nothing here treats a reset as a
   * correction: it is a normal thing to want, and it is reversible by resetting
   * again or by logging something heavier.
   */
  getPersonalBestResets(): PersonalBestReset[] {
    try {
      const stored = this.safeGetItem(STORAGE_KEYS.PERSONAL_BEST_RESETS);
      const parsed = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (r): r is PersonalBestReset =>
          typeof r?.machine === 'string' && typeof r?.resetOn === 'string',
      );
    } catch {
      return [];
    }
  }

  /** Replaces any previous reset for the same exercise. */
  savePersonalBestReset(reset: PersonalBestReset): void {
    const others = this.getPersonalBestResets().filter(r => r.machine !== reset.machine);
    this.safeSetItem(
      STORAGE_KEYS.PERSONAL_BEST_RESETS,
      JSON.stringify([...others, reset]),
    );
  }

  /** Undo a reset, so the full logged history counts again. */
  clearPersonalBestReset(machine: string): void {
    const remaining = this.getPersonalBestResets().filter(r => r.machine !== machine);
    this.safeSetItem(STORAGE_KEYS.PERSONAL_BEST_RESETS, JSON.stringify(remaining));
  }

  getCustomExercises(): CustomExercise[] {
    try {
      const stored = this.safeGetItem(STORAGE_KEYS.CUSTOM_EXERCISES);
      const parsed = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(parsed)) return [];
      // Skip anything unreadable rather than losing the whole list to one bad
      // entry; these are cheap to recreate, unlike logged workouts.
      return parsed.flatMap(candidate => {
        const validated = customExerciseSchema.safeParse(candidate);
        return validated.success ? [validated.data as CustomExercise] : [];
      });
    } catch {
      return [];
    }
  }

  private saveCustomExercises(exercises: CustomExercise[]): void {
    this.safeSetItem(STORAGE_KEYS.CUSTOM_EXERCISES, JSON.stringify(exercises));
  }

  addCustomExercise(exercise: Omit<CustomExercise, 'id' | 'createdAt'>): CustomExercise {
    const existing = this.getCustomExercises();
    const created: CustomExercise = {
      ...exercise,
      id: existing.length > 0 ? Math.max(...existing.map(e => e.id)) + 1 : 1,
      createdAt: new Date().toISOString(),
    };
    this.saveCustomExercises([...existing, created]);
    return created;
  }

  updateCustomExercise(
    id: number,
    updates: Omit<CustomExercise, 'id' | 'createdAt'>,
  ): CustomExercise | undefined {
    const existing = this.getCustomExercises();
    const index = existing.findIndex(e => e.id === id);
    if (index === -1) return undefined;
    const updated = { ...existing[index], ...updates };
    existing[index] = updated;
    this.saveCustomExercises(existing);
    return updated;
  }

  deleteCustomExercise(id: number): boolean {
    const existing = this.getCustomExercises();
    const remaining = existing.filter(e => e.id !== id);
    if (remaining.length === existing.length) return false;
    this.saveCustomExercises(remaining);
    return true;
  }

  async getUserPreferences(): Promise<UserPreferences> {
    const stored = this.safeGetItem(STORAGE_KEYS.PREFERENCES);
    const defaultPrefs: UserPreferences = {
      id: 1,
      darkMode: false,
      autoIncrement: false,
      notifications: true,
      updatedAt: new Date()
    };

    try {
      return stored ? { ...defaultPrefs, ...JSON.parse(stored) } : defaultPrefs;
    } catch (err) {
      console.error('Failed to parse preferences', err);
      return defaultPrefs;
    }
  }

  async updateUserPreferences(updates: Partial<UserPreferences>): Promise<UserPreferences> {
    const current = await this.getUserPreferences();
    const updated = {
      ...current,
      ...updates,
      updatedAt: new Date()
    };
    
    this.safeSetItem(STORAGE_KEYS.PREFERENCES, JSON.stringify(updated));
    return updated;
  }

  /**
   * Everything needed to reconstruct this install elsewhere.
   *
   * "Backup" previously meant workouts, preferences and templates — which left
   * out exercise history (what prefills every set), the auto-schedule
   * rotation, hidden presets and the streak configuration. Restoring from that
   * would have silently reset half the app.
   */
  async exportData(): Promise<IronPathBackup> {
    // `getWorkouts()` runs first so anything unparseable is set aside before
    // the quarantine is read — otherwise an export could miss a record that
    // this very call just rejected. Quarantined records ride along so a
    // recovery is possible from the exported file alone.
    const workouts = this.getWorkouts();
    return {
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      workouts,
      preferences: await this.getUserPreferences(),
      customTemplates: this.getCustomTemplatesInternal(),
      exerciseHistory: this.getExerciseHistory(),
      exerciseNotes: this.getExerciseNotes(),
      autoScheduleWorkouts: this.getAutoScheduleWorkouts(),
      hiddenPresets: this.getHiddenPresets(),
      presetPrompts: this.getPresetPromptPrefs(),
      streakDays: this.getStreakDays(),
      quarantined: this.getQuarantinedWorkouts(),
      customExercises: this.getCustomExercises(),
      personalBestResets: this.getPersonalBestResets(),
      settings: Object.fromEntries(
        SETTING_KEYS.flatMap(key => {
          const value = this.safeGetItem(key);
          return value === null ? [] : [[key, value]];
        }),
      ),
    };
  }

  /**
   * Replace this install's data with the contents of a backup.
   *
   * Three promises, each of which this used to break:
   *
   * - An old file still restores. Workouts get the same repair as on the read
   *   path, and every field beyond workouts and preferences is optional.
   *   Anything a file omits is left as it is.
   * - One bad record does not veto the rest. It is set aside, and everything
   *   else restores.
   * - A restore that cannot be stored changes nothing, and says so. It used to
   *   land in memory: "Backup restored", a reload, and an empty app.
   */
  async importData(data: unknown): Promise<{ restored: number; setAside: number }> {
    const backup = backupSchema.parse(data);

    const workouts: Workout[] = [];
    const rejected: QuarantinedWorkout[] = [];
    for (const candidate of backup.workouts) {
      const result = this.readWorkout(candidate);
      if ('workout' in result) {
        workouts.push({ ...result.workout, updatedAt: result.workout.updatedAt ?? new Date() });
      } else {
        rejected.push(result.rejected);
      }
    }

    // Workouts in the file and not one of them readable: that is the wrong
    // file, not a backup with a few bad records.
    if (backup.workouts.length > 0 && workouts.length === 0) {
      throw new Error('No workout in this file could be read.');
    }

    const preferences: UserPreferences = {
      id: backup.preferences.id ?? 1,
      darkMode: backup.preferences.darkMode ?? false,
      autoIncrement: backup.preferences.autoIncrement ?? false,
      notifications: backup.preferences.notifications ?? true,
      updatedAt: backup.preferences.updatedAt ?? new Date(),
    };

    const next = new Map<string, string>();
    const put = (key: string, value: unknown) => {
      if (value !== undefined) next.set(key, JSON.stringify(value));
    };
    put(STORAGE_KEYS.WORKOUTS, workouts);
    put(STORAGE_KEYS.PREFERENCES, preferences);
    put(
      STORAGE_KEYS.CUSTOM_TEMPLATES,
      backup.customTemplates?.map(template => ({
        ...template,
        abs: template.abs ?? [],
        includeInAutoSchedule: template.includeInAutoSchedule ?? false,
      })),
    );
    put(STORAGE_KEYS.EXERCISE_HISTORY, backup.exerciseHistory);
    put(STORAGE_KEYS.EXERCISE_NOTES, backup.exerciseNotes);
    put(STORAGE_KEYS.AUTO_SCHEDULE_WORKOUTS, backup.autoScheduleWorkouts);
    put(STORAGE_KEYS.HIDDEN_PRESETS, backup.hiddenPresets);
    put(STORAGE_KEYS.PRESET_PROMPTS, backup.presetPrompts);
    put(STORAGE_KEYS.STREAK_DAYS, backup.streakDays);
    put(STORAGE_KEYS.CUSTOM_EXERCISES, backup.customExercises);
    put(STORAGE_KEYS.PERSONAL_BEST_RESETS, backup.personalBestResets);
    // Carried across so a record set aside on the old device is still
    // recoverable on the new one rather than quietly disappearing in transit.
    if (backup.quarantined || rejected.length > 0) {
      put(
        STORAGE_KEYS.QUARANTINE,
        [...(backup.quarantined ?? []), ...rejected].slice(-QUARANTINE_LIMIT),
      );
    }
    // Only the switches this app knows: a file does not get to write any key
    // it likes.
    for (const key of SETTING_KEYS) {
      const value = backup.settings?.[key];
      if (value !== undefined) next.set(key, value);
    }
    // Past every id in the file, so the next workout cannot collide with one.
    next.set(STORAGE_KEYS.CURRENT_ID, String(Math.max(...workouts.map(w => w.id), 0) + 1));

    this.writeAll(next);
    return { restored: workouts.length, setAside: rejected.length };
  }

  /**
   * Store every value, or none of them.
   *
   * Values that shrink go first, to make room for the ones that grow. On a
   * refusal the writes already made are undone in reverse, so storage passes
   * back only through states that have already fitted.
   */
  private writeAll(next: Map<string, string>): void {
    const done: [key: string, previous: string | null][] = [];
    try {
      const changes = Array.from(next, ([key, value]) => {
        const previous = localStorage.getItem(key);
        return { key, value, previous, growth: value.length - (previous?.length ?? 0) };
      }).sort((a, b) => a.growth - b.growth);

      for (const { key, value, previous } of changes) {
        localStorage.setItem(key, value);
        done.push([key, previous]);
      }
    } catch (err) {
      console.error('Restore could not be stored', err);
      for (const [key, previous] of done.reverse()) {
        if (previous === null) localStorage.removeItem(key);
        else localStorage.setItem(key, previous);
      }
      throw new StorageWriteError(
        'This browser would not store the backup. Nothing was changed.',
      );
    }
    this.memoryStore = {};
  }

  async clearAllData(): Promise<void> {
    Object.values(STORAGE_KEYS).forEach(key => {
      this.safeRemoveItem(key);
    });
  }
}

export const localWorkoutStorage = new LocalWorkoutStorage();

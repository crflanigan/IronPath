import { useState, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import type { Exercise, AbsExercise } from '@shared/schema';
import { CustomWorkoutTemplate, localWorkoutStorage, type CustomExercise } from '@/lib/storage';
import { exerciseLibrary } from '@/lib/exercise-library';
import { ExerciseOption } from '@/lib/exercise-library';
import { absLibrary, type AbsExerciseOption } from '@/lib/abs-library';
import { hasExerciseImage } from '@/lib/exercise-images';
import { NewExerciseForm } from './NewExerciseForm';
import { useViewStack } from './view-stack-provider';
import { ExerciseImageDialog } from './ExerciseImageDialog';
import { ModalTour, BUILDER_STEPS } from './ModalTour';
import { hasSeenBuilderTour, markBuilderTourSeen } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import { ErrorBoundary } from './ErrorBoundary';
import { WorkoutOrder } from './WorkoutOrder';
import {
  addExercise,
  blocksFrom,
  removeExercise,
  supersetNumbers,
  type Blocks,
} from '@/lib/supersets';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';

interface CustomWorkoutBuilderModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (
    name: string,
    exercises: Exercise[],
    abs: AbsExercise[],
    includeInAutoSchedule: boolean,
  ) => void;
  onUpdate?: (
    id: number,
    name: string,
    exercises: Exercise[],
    abs: AbsExercise[],
    includeInAutoSchedule: boolean,
  ) => void;
  refreshCustomTemplates?: () => void;
  template?: CustomWorkoutTemplate | null;
  prefill?: {
    name: string;
    exercises: Exercise[];
    abs: AbsExercise[];
  } | null;
  existingNames: string[];
  /**
   * Names the built-in workouts already answer to.
   *
   * Templates are looked up by name, and `workoutTemplates[name]` is checked
   * first — so a custom workout sharing a preset's name is unreachable: choose
   * it and you silently get the built-in one instead. Cheaper to refuse the
   * name than to let someone build a workout they can never open.
   */
  reservedNames?: string[];
}

export function CustomWorkoutBuilderModal({
  open,
  onClose,
  onCreate,
  onUpdate,
  refreshCustomTemplates,
  template,
  prefill,
  existingNames,
  reservedNames = [],
}: CustomWorkoutBuilderModalProps) {
  const { popView } = useViewStack();
  // The workout in order, as blocks: one exercise, or a superset of several.
  const [blocks, setBlocks] = useState<Blocks>([]);
  const selected = useMemo(() => new Set(blocks.flat()), [blocks]);
  const [selectedAbs, setSelectedAbs] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  const [includeInSchedule, setIncludeInSchedule] = useState(false);
  const [previewExercise, setPreviewExercise] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [equipmentFilter, setEquipmentFilter] = useState<'freeweight' | 'machine' | 'both'>('both');
  // Read once per mount. Finishing the tour writes the flag, and re-reading it
  // would tear the overlay down mid-transition.
  const [showTour, setShowTour] = useState(() => !hasSeenBuilderTour());
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  const [addingExercise, setAddingExercise] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<CustomExercise | null>(null);


  const cycleFilter = () => {
    setEquipmentFilter(prev =>
      prev === 'freeweight' ? 'machine' : prev === 'machine' ? 'both' : 'freeweight'
    );
  };

  const filterLabel: Record<'freeweight' | 'machine' | 'both', { icon: string; label: string }> = {
    freeweight: { icon: '🏋️‍♂️', label: 'Weights' },
    machine: { icon: '⚙️', label: 'Machines' },
    both: { icon: '⚖️', label: 'Both' },
  };

  const regionAliases: Record<string, string> = {
    'Chest': 'Chest',
    'Chest Pecs': 'Chest',
    'Outer Pecs': 'Chest',
    'Quads': 'Legs',
    'Quads / Hams': 'Legs',
    'Legs': 'Legs',
    'Legs (Warm Up)': 'Legs',
    'Inner Thighs': 'Thighs',
    'Outer Thighs': 'Thighs',
    'Outer Triceps': 'Triceps',
  };

  const regionOrder = [
    'Chest',
    'Back',
    'Shoulders',
    'Traps',
    'Biceps',
    'Triceps',
    'Forearms',
    'Core',
    'Legs',
    'Thighs',
    'Hamstrings',
    'Glutes',
    'Calves',
  ];

  useEffect(() => {
    if (open) {
      setCustomExercises(localWorkoutStorage.getCustomExercises());
      setAddingExercise(false);
      if (template) {
        setName(template.name);
        setBlocks(blocksFrom(template.exercises));
        setSelectedAbs(new Set((template.abs ?? []).map(a => a.name)));
        setIncludeInSchedule(template.includeInAutoSchedule ?? false);
      } else if (prefill) {
        setName(prefill.name);
        setBlocks(blocksFrom(prefill.exercises));
        setSelectedAbs(new Set((prefill.abs ?? []).map(a => a.name)));
        setIncludeInSchedule(false);
      } else {
        setName('');
        setBlocks([]);
        setSelectedAbs(new Set());
        setIncludeInSchedule(false);
      }
    }
  }, [open, template, prefill]);

  const toggle = (machine: string) => {
    setBlocks(prev => {
      if (prev.some(block => block.includes(machine))) return removeExercise(prev, machine);
      return prev.flat().length < 15 ? addExercise(prev, machine) : prev;
    });
  };

  const toggleAbs = (name: string) => {
    setSelectedAbs(prev => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  /**
   * What the builder can offer, and what it must not lose.
   *
   * Built-in library, plus the user's own exercises, plus anything the
   * template being edited already references. That last part matters: the
   * save path looks each selected exercise up here, and previously dropped
   * whatever it could not find — so editing a template after an exercise was
   * renamed or deleted silently removed it from the workout.
   */
  const availableExercises: ExerciseOption[] = useMemo(() => {
    const merged = new Map<string, ExerciseOption>();
    exerciseLibrary.forEach(e => merged.set(e.machine, e));
    customExercises
      .filter(e => e.block === 'main')
      .forEach(e =>
        merged.set(e.name, {
          machine: e.name,
          region: e.region ?? 'Other',
          equipment: e.equipment ?? 'both',
        }),
      );
    (template?.exercises ?? []).forEach(e => {
      if (!merged.has(e.machine)) {
        merged.set(e.machine, { machine: e.machine, region: e.region, equipment: e.equipment });
      }
    });
    return Array.from(merged.values());
  }, [customExercises, template]);

  const availableAbs: AbsExerciseOption[] = useMemo(() => {
    const merged = new Map<string, AbsExerciseOption>();
    absLibrary.forEach(a => merged.set(a.name, a));
    customExercises
      .filter(e => e.block === 'warmup')
      .forEach(e => merged.set(e.name, { name: e.name, reps: e.defaultReps, time: e.defaultTime }));
    (template?.abs ?? []).forEach(a => {
      if (!merged.has(a.name)) merged.set(a.name, { name: a.name, reps: a.reps, time: a.time });
    });
    return Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [customExercises, template]);

  const customByName = useMemo(
    () => new Map(customExercises.map(e => [e.name, e])),
    [customExercises],
  );

  /** Only offer a preview when there is actually a photo behind it. */
  const previewable = (exerciseName: string) =>
    hasExerciseImage(exerciseName, customByName.get(exerciseName)?.imageSlug);

  const trimmedName = name.trim().toLowerCase();
  const clashesWithTemplate = existingNames
    .filter(n => !template || n.toLowerCase() !== template.name.toLowerCase())
    .some(n => n.toLowerCase() === trimmedName);
  const clashesWithPreset = reservedNames.some(n => n.toLowerCase() === trimmedName);
  const isDuplicate = clashesWithTemplate || clashesWithPreset;

  const handleSave = () => {
    // No exercise requirement: a workout can legitimately be cardio only —
    // an hour of walking or running is a session. Every workout gets a cardio
    // block attached regardless, so an empty selection still produces
    // something to complete.
    if (name.trim() === '' || isDuplicate) return;
    const exercises: Exercise[] = [];
    const supersets = supersetNumbers(blocks);
    blocks.flat().forEach(m => {
      const info = availableExercises.find(e => e.machine === m);
      if (!info) {
        console.warn(`Unknown exercise machine: ${m}`);
        return;
      }
      exercises.push({
        machine: info.machine,
        region: info.region,
        equipment: info.equipment,
        feel: 'Medium',
        completed: false,
        ...(supersets.has(m) && { superset: supersets.get(m) }),
        sets: [
          { weight: undefined, reps: undefined, rest: '', completed: false },
          { weight: undefined, reps: undefined, rest: '', completed: false },
          { weight: undefined, reps: undefined, rest: '', completed: false },
        ],
      } as Exercise);
    });

    const abs: AbsExercise[] = [];
    Array.from(selectedAbs).forEach(n => {
      const info = availableAbs.find(a => a.name === n);
      if (!info) {
        console.warn(`Unknown abs exercise: ${n}`);
        return;
      }
      abs.push({
        name: info.name,
        reps: info.reps,
        time: info.time,
        completed: false,
      } as AbsExercise);
    });
    if (template && onUpdate) {
      onUpdate(template.id, name, exercises, abs, includeInSchedule);
    } else {
      onCreate(name, exercises, abs, includeInSchedule);
      refreshCustomTemplates?.();
    }
    popView();
    onClose();
  };

  const handlePreview = (exerciseName: string) => {
    if (!previewable(exerciseName)) return;
    setPreviewExercise(exerciseName);
    setShowPreview(true);
  };

  const warning12 = selected.size >= 12 && selected.size < 15;
  const warning15 = selected.size === 15;

  const filteredExercises = availableExercises.filter(e => {
    if (equipmentFilter === 'both') return true;
    if (equipmentFilter === 'machine') return e.equipment !== 'freeweight';
    return e.equipment !== 'machine';
  });

  const grouped: Record<string, ExerciseOption[]> = {};
  filteredExercises.forEach(e => {
    const region = regionAliases[e.region] ?? e.region;
    if (!grouped[region]) grouped[region] = [];
    grouped[region].push(e);
  });

  const orderedGroups = Object.entries(grouped).sort((a, b) => {
    const idxA = regionOrder.indexOf(a[0]);
    const idxB = regionOrder.indexOf(b[0]);
    if (idxA === -1 && idxB === -1) return a[0].localeCompare(b[0]);
    if (idxA === -1) return 1;
    if (idxB === -1) return -1;
    return idxA - idxB;
  });

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      popView();
      onClose();
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        {/*
          * The scroll lives on the inner div, not on DialogContent.
          *
          * DialogContent is `position: fixed` with a `translate(-50%, -50%)`,
          * and an `overflow-y-auto` element in that configuration is where iOS
          * Safari's touch scrolling has long been unreliable — Radix's
          * scroll-locking has to decide whether a touchmove belongs to an
          * allowed scroller, and the dialog being both the boundary and the
          * scroller is the ambiguous case. Reported as "the builder does not
          * scroll at all" on a phone, while a wheel and a synthetic touch drag
          * both scroll it fine in Chromium — so this removes the structure
          * rather than chasing a reproduction that does not happen here.
          *
          * `overflow-hidden` on the parent keeps the child clipped to the
          * dialog's rounded corners; `overscroll-contain` stops a flick at the
          * end of the list from scrolling the page behind it.
          */}
        <DialogContent className="max-w-2xl overflow-hidden p-0" data-testid="custom-workout-builder">
          {/* `grid gap-4` reproduces the spacing DialogContent used to apply
              to these children directly; several of them carry negative top
              margins that assume it, and without it the header and the filter
              row overlap. */}
          <div className="grid max-h-[90vh] gap-4 overflow-y-auto overscroll-contain p-6">
          <ErrorBoundary>
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-xl font-bold">{template ? 'Edit Custom Workout' : 'Create Custom Workout'}</DialogTitle>
          <DialogDescription className="text-left">Name your workout and pick up to 15 exercises — or none, for a cardio-only session.</DialogDescription>
          <p className="text-sm text-muted-foreground text-left">Tap an exercise name to preview it.</p>
        </DialogHeader>
        
        <div className="flex items-center justify-between gap-2 -mt-3">
          {/* Placed first so the filter toggle stays flush right exactly where
              it was; it keeps its fixed width and this button does the
              shrinking if space runs short. The label stays put when the form
              is open — a second button reading "Cancel" beside the form's own
              would be ambiguous to read and to announce. */}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-w-0 shrink"
            onClick={() => setAddingExercise(v => !v)}
            data-builder-tour="new-exercise"
          >
            <span className="truncate">+ New exercise</span>
          </Button>
          {/* Named for what it is as well as how it is set; the visible word
              stays in the name, so "tap Both" still works by voice. */}
          <button
            type="button"
            onClick={cycleFilter}
            aria-label={`Filter by equipment: ${filterLabel[equipmentFilter].label}`}
            className="flex w-20 cursor-pointer select-none flex-col items-center gap-0.5 rounded-xl bg-gray-100 p-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-200 dark:hover:bg-white/10"
          >
            <span className="text-2xl leading-none" aria-hidden="true">{filterLabel[equipmentFilter].icon}</span>
            <span className="leading-none">{filterLabel[equipmentFilter].label}</span>
          </button>
        </div>

        {addingExercise && (
          <NewExerciseForm
            regions={regionOrder}
            takenNames={[
              ...availableExercises.map(e => e.machine),
              ...availableAbs.map(a => a.name),
            ]}
            onCancel={() => setAddingExercise(false)}
            onCreate={created => {
              const saved = localWorkoutStorage.addCustomExercise(created);
              setCustomExercises(localWorkoutStorage.getCustomExercises());
              setAddingExercise(false);
              // Otherwise adding a machine while the filter reads "Weights"
              // files it away out of sight and it looks like it failed to save.
              setEquipmentFilter('both');
              // Tick it straight away — you added it because you want it.
              if (saved.block === 'main') {
                setBlocks(prev => (prev.flat().length < 15 ? addExercise(prev, saved.name) : prev));
              } else {
                setSelectedAbs(prev => new Set(prev).add(saved.name));
              }
            }}
          />
        )}
        
        <div className="space-y-4 -mt-2">
          {orderedGroups.map(([region, exercises], groupIndex) => (
            <div key={region} className="rounded-2xl bg-gray-50 p-2 dark:bg-white/[0.04]">
              {/* How many are picked from each group, on the group — so the
                  shape of the workout is readable without scrolling the whole
                  list hunting for ticks. */}
              <div className="flex items-center justify-between px-2 pb-1 pt-1.5">
                <div className="eyebrow">{region}</div>
                {exercises.some(ex => selected.has(ex.machine)) && (
                  <span className="nums rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                    {exercises.filter(ex => selected.has(ex.machine)).length}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-x-2 gap-y-0.5 sm:grid-cols-2">
                {exercises.map((ex, exerciseIndex) => {
                  const isLong = ex.machine.length > 30;
                  return (
                    <div
                      key={ex.machine}
                      className={cn(
                        'rounded-xl px-2 py-2 transition-colors',
                        selected.has(ex.machine) && 'bg-primary/10',
                        isLong && 'sm:col-span-2',
                      )}
                      // One stable target for the builder tour to point at.
                      data-builder-tour={
                        groupIndex === 0 && exerciseIndex === 0 ? 'exercise-row' : undefined
                      }
                    >
                      <div className="flex items-center gap-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <Checkbox
                            aria-label={ex.machine}
                            checked={selected.has(ex.machine)}
                            onCheckedChange={() => toggle(ex.machine)}
                          />
                          {previewable(ex.machine) ? (
                            <button
                              type="button"
                              onClick={() => handlePreview(ex.machine)}
                              className={cn(
                                'truncate text-left text-sm hover:text-primary',
                                selected.has(ex.machine) && 'font-semibold text-gray-900 dark:text-white',
                              )}
                              title={ex.machine}
                            >
                              {ex.machine}
                            </button>
                          ) : (
                            <span
                              className={cn(
                                'truncate text-left text-sm',
                                selected.has(ex.machine) && 'font-semibold text-gray-900 dark:text-white',
                              )}
                              title={ex.machine}
                            >
                              {ex.machine}
                            </span>
                          )}
                        </div>
                        {customByName.has(ex.machine) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${ex.machine}`}
                            className="ml-auto h-6 px-2 text-xs text-muted-foreground"
                            onClick={() => setPendingRemoval(customByName.get(ex.machine)!)}
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="rounded-2xl bg-gray-50 p-2 dark:bg-white/[0.04]">
          <div className="flex items-center justify-between px-2 pb-1 pt-1.5">
            <div className="eyebrow">Add Warm-up Exercises (Optional)</div>
            {selectedAbs.size > 0 && (
              <span className="nums rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                {selectedAbs.size}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-x-2 gap-y-0.5 sm:grid-cols-2">
            {availableAbs.map(abs => {
              const isLong = abs.name.length > 30;
              return (
                <div
                  key={abs.name}
                  className={cn(
                    'rounded-xl px-2 py-2 transition-colors',
                    selectedAbs.has(abs.name) && 'bg-primary/10',
                    isLong && 'sm:col-span-2',
                  )}
                >
                  <div className="flex items-center gap-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <Checkbox
                        aria-label={abs.name}
                        checked={selectedAbs.has(abs.name)}
                        onCheckedChange={() => toggleAbs(abs.name)}
                      />
                      {previewable(abs.name) ? (
                        <button
                          type="button"
                          onClick={() => handlePreview(abs.name)}
                          className={cn(
                            'truncate text-left text-sm hover:text-primary',
                            selectedAbs.has(abs.name) && 'font-semibold text-gray-900 dark:text-white',
                          )}
                          title={abs.name}
                        >
                          {abs.name}
                        </button>
                      ) : (
                        <span
                          className={cn(
                            'truncate text-left text-sm',
                            selectedAbs.has(abs.name) && 'font-semibold text-gray-900 dark:text-white',
                          )}
                          title={abs.name}
                        >
                          {abs.name}
                        </span>
                      )}
                    </div>
                    {customByName.has(abs.name) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${abs.name}`}
                        className="ml-auto h-6 px-2 text-xs text-muted-foreground"
                        onClick={() => setPendingRemoval(customByName.get(abs.name)!)}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        
        <div
          className="space-y-3 rounded-2xl border border-gray-200/80 bg-card p-4 shadow-card dark:border-white/[0.08]"
          data-builder-tour="name-and-save"
        >
          {/* The running total, where the decision to save is made. */}
          <div className="flex items-center justify-between">
            <div className="eyebrow">Your workout</div>
            <div className="nums text-xs font-semibold text-gray-600 dark:text-gray-300" data-testid="builder-count">
              {selected.size} {selected.size === 1 ? 'exercise' : 'exercises'}
              {selectedAbs.size > 0 && ` · ${selectedAbs.size} warm-up`}
            </div>
          </div>
          {warning12 && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">⚠️ That's a big session — are you training or moving in?</p>
          )}
          {warning15 && (
            <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">🚨 Danger: Too many exercises in one session isn't effective. Consider splitting it up.</p>
          )}
          {(blocks.length > 0 || selectedAbs.size > 0) && (
            <WorkoutOrder
              warmup={Array.from(selectedAbs)}
              // The set's order is the saved order, so a new set in the new order.
              onWarmupChange={next => setSelectedAbs(new Set(next))}
              blocks={blocks}
              onChange={setBlocks}
            />
          )}
          {selected.size === 0 && selectedAbs.size === 0 && (
            <p className="text-sm text-muted-foreground">
              Nothing selected — this saves as a cardio-only workout.
            </p>
          )}
          <Input aria-label="Workout name" placeholder="Workout name" value={name} onChange={e => setName(e.target.value)} />
          <label className="flex items-center space-x-2 text-sm">
            <Checkbox
              aria-label="Include in auto-schedule"
              checked={includeInSchedule}
              onCheckedChange={v => setIncludeInSchedule(!!v)}
            />
            <span>Include in auto-schedule</span>
          </label>
          {clashesWithPreset && (
            <p className="text-red-600 text-sm">
              “{name.trim()}” is a built-in workout. Choose a different name.
            </p>
          )}
          {clashesWithTemplate && (
            <p className="text-red-600 text-sm">Workout name must be unique</p>
          )}
          <Button size="lg" className="w-full" onClick={handleSave} disabled={name.trim() === '' || isDuplicate}>
            {template ? 'Update Workout' : 'Save Workout'}
          </Button>
        </div>
          {showTour && (
            <ModalTour
              steps={BUILDER_STEPS}
              onDone={() => {
                markBuilderTourSeen();
                setShowTour(false);
              }}
            />
          )}
          </ErrorBoundary>
          </div>
      </DialogContent>
    </Dialog>
    <ExerciseImageDialog
      exerciseName={previewExercise || ''}
      imageSlug={previewExercise ? customByName.get(previewExercise)?.imageSlug : undefined}
      open={showPreview}
      onOpenChange={setShowPreview}
    />
    <AlertDialog
      open={pendingRemoval !== null}
      onOpenChange={isOpen => !isOpen && setPendingRemoval(null)}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove “{pendingRemoval?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            It stops appearing in this list. Workouts and templates that already
            include it are unaffected — they keep their own copy.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-red-600 bg-none text-white shadow-none hover:bg-red-700"
            onClick={() => {
              if (!pendingRemoval) return;
              localWorkoutStorage.deleteCustomExercise(pendingRemoval.id);
              setCustomExercises(localWorkoutStorage.getCustomExercises());
              setPendingRemoval(null);
            }}
          >
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}

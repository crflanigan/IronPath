import { useState, useEffect, useRef } from 'react';
import { useViewStack } from '@/components/view-stack-provider';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CalendarGrid } from '@/components/calendar-grid';
import { WorkoutCard } from '@/components/workout-card';
import { useWorkoutStorage } from '@/hooks/use-workout-storage';
import { SUPERSET_EXAMPLE, getTrainingDays, scheduleForDate, workoutTemplates } from '@/lib/workout-data';
import { startsSuperset, supersetLabels } from '@/lib/supersets';
import { SupersetGuide } from '@/components/SupersetGuide';
import { parseISODate, formatLocalDate } from '@/lib/utils';
import { localDay, readCalendarPosition, writeCalendarPosition } from '@/lib/calendar-position';
import { calculateDayStreak, calculateTopDayStreak } from '@/lib/streak';
import { WorkoutTemplateSelectorModal } from '@/components/WorkoutTemplateSelectorModal';
import { CustomWorkoutBuilderModal } from '@/components/CustomWorkoutBuilderModal';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AutoScheduleModal } from '@/components/AutoScheduleModal';
import { CustomizeStreakModal } from '@/components/CustomizeStreakModal';
import type { Workout, Exercise, AbsExercise } from '@shared/schema';
import { CustomWorkoutTemplate, localWorkoutStorage } from '@/lib/storage';
import { AppTour } from '@/components/AppTour';
import { CalendarCheck, CheckCircle2, ChevronDown, Coffee, Flame, PencilRuler, Play, Repeat, Trophy } from 'lucide-react';
import { describeTrainingDays } from '@/components/TrainingDayPicker';
import { InstallPrompt } from '@/components/InstallPrompt';
import { hasSeenTour, recordVisit } from '@/lib/onboarding';
import { completedSetCount, workoutBegun, workoutLogged } from '@/lib/workout-summary';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/** "Monday, December 21", for a YYYY-MM-DD date. */
function dayLabel(date: string): string {
  return parseISODate(date).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

/** What picking another workout for this day would throw away. */
function describeReplace(logged: Workout, templateName: string): string {
  const sets = completedSetCount(logged);
  const what = sets > 0 ? `${sets} ${sets === 1 ? 'set' : 'sets'} of ${logged.type}` : logged.type;
  return `You logged ${what} on ${dayLabel(logged.date)}. Choosing ${templateName} deletes that for good.`;
}

/** One visit per page load, not per mount. See the effect that reads it. */
let visitRecorded = false;

export function CalendarPage() {
  /*
   * Restored from the visit, not reset to today.
   *
   * This page unmounts whenever a workout is opened, so `useState(new Date())`
   * ran again on the way back and threw away however far you had browsed. Six
   * months back to check something meant six taps to return.
   *
   * Reading here rather than hooking navigation covers every route back at
   * once — the in-app arrow, the browser back button, and a swipe on an
   * installed PWA all simply remount this.
   */
  const restored = readCalendarPosition();
  const [currentDate, setCurrentDate] = useState(
    () => (restored ? parseISODate(restored.month) : new Date()),
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(
    () => restored?.selectedDate ?? formatLocalDate(new Date()),
  );

  useEffect(() => {
    if (!selectedDate) return;
    writeCalendarPosition({
      month: formatLocalDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), 1)),
      selectedDate,
    });
  }, [currentDate, selectedDate]);
  /*
   * The app left open overnight. A phone suspends an installed app rather than
   * closing it, so the next morning nothing remounts and nothing reloads: the
   * calendar would still be on yesterday, with yesterday marked as today. When
   * the app comes back to the front on a different day than it last drew, it
   * goes to today, the same as a fresh open.
   */
  const drawnOn = useRef(localDay());
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      const today = localDay();
      if (today === drawnOn.current) return;
      drawnOn.current = today;
      setCurrentDate(new Date());
      setSelectedDate(today);
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  const { currentView, pushView, popView } = useViewStack();
  const [, setLocation] = useLocation();
  const [selectedWorkout, setSelectedWorkout] = useState<Workout | null>(null);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [streakModalOpen, setStreakModalOpen] = useState(false);
  const [templateToEdit, setTemplateToEdit] = useState<CustomWorkoutTemplate | null>(null);
  const [prefillTemplate, setPrefillTemplate] = useState<{ name: string; exercises: Exercise[]; abs: AbsExercise[] } | null>(null);
  const [dateForCreation, setDateForCreation] = useState<string | null>(null);
  /** A workout picked for a day that already has one logged, while asking. */
  const [pendingReplace, setPendingReplace] = useState<{ templateName: string; logged: Workout } | null>(null);
  const { toast } = useToast();
  // Read once at mount rather than on every render: finishing the tour writes
  // the flag, and re-reading it would tear the overlay down mid-transition.
  const [showTour, setShowTour] = useState(() => !hasSeenTour());
  // Bumped when the tour changes training days, so the calendar underneath
  // redraws from storage while the tour is still open.
  const [, setScheduleVersion] = useState(0);
  const {
    workouts,
    getWorkoutByDate,
    createWorkout,
    createWorkoutForDate,
    deleteWorkout,
    addCustomTemplate,
    deleteCustomTemplate,
    updateCustomTemplate,
    refreshCustomTemplates,
    customTemplates,
    loading
  } = useWorkoutStorage();

  // Counts this page load, which is what gates the install prompt to a second
  // visit. Module-scoped so React's development double-invoke of effects does
  // not count one load twice.
  useEffect(() => {
    if (!visitRecorded) {
      visitRecorded = true;
      recordVisit();
    }
  }, []);

  useEffect(() => {
    if (selectedDate) {
      loadWorkoutForDate(selectedDate);
    }
  }, [selectedDate]);

  const loadWorkoutForDate = async (date: string) => {
    const workout = await getWorkoutByDate(date);
    setSelectedWorkout(workout || null);
  };

  const navigateToWorkout = (workout: Workout) => {
    setLocation(`/workout/${workout.id}`);
  };

  const handleDeleteSelectedWorkout = async () => {
    if (!selectedWorkout) return;
    await deleteWorkout(selectedWorkout.id);
    setSelectedWorkout(null);
  };

  const openTemplateSelector = (date: string) => {
    setDateForCreation(date);
    pushView('templateSelector');
  };

  const handleCreateCustom = () => {
    setTemplateToEdit(null);
    setPrefillTemplate(null);
  };

  /**
   * "Build my first workout", from the end of the welcome tour.
   *
   * The same path as Custom Workout, then Create Custom Workout: the picker
   * goes underneath, so saving lands on it with the new workout already on
   * the day, exactly as it does the usual way.
   */
  const buildFirstWorkout = () => {
    openTemplateSelector(selectedDate ?? formatLocalDate(new Date()));
    handleCreateCustom();
    pushView('customWorkoutBuilder');
  };

  const handleClonePreset = (presetName: string) => {
    const builtIn = workoutTemplates[presetName as keyof typeof workoutTemplates];
    if (!builtIn) return;
    setTemplateToEdit(null);
    setPrefillTemplate({
      name: `Custom - ${presetName}`,
      exercises: builtIn.exercises.map(ex => ({
        ...ex,
        completed: false,
        sets: ex.sets.map(s => ({ ...s, completed: false })),
      })),
      abs: builtIn.abs.map(a => ({ ...a, completed: false })),
    });
    // view transition handled in modal
  };

  const handleTemplateSelect = async (templateName: string, replaceLogged = false) => {
    if (!dateForCreation) return;
    const existing = await getWorkoutByDate(dateForCreation);
    if (existing && workoutLogged(existing) && !replaceLogged) {
      setPendingReplace({ templateName, logged: existing });
      return;
    }
    const builtIn = workoutTemplates[templateName as keyof typeof workoutTemplates];
    if (builtIn) {
      await createWorkoutForDate(dateForCreation, templateName, { replaceLogged });
    } else {
      const custom = customTemplates.find(t => t.name === templateName);
      if (!custom) return;
      await createWorkout({
        date: dateForCreation,
        type: templateName,
        completed: false,
        cardio: { type: 'Treadmill', duration: '', distance: '', completed: false },
        abs: (custom.abs ?? []).map(a => ({ ...a, completed: false })),
        exercises: custom.exercises.map(e => ({
          ...e,
          completed: false,
          sets: e.sets.map(s => ({ ...s, completed: false }))
        }))
      }, { replaceLogged });
    }
    await loadWorkoutForDate(dateForCreation);
    popView();
    setDateForCreation(null);
  };

  const handleCustomWorkoutCreate = async (
    name: string,
    exercises: Exercise[],
    abs: AbsExercise[],
    include: boolean,
  ) => {
    if (!dateForCreation) return;
    await addCustomTemplate({
      name,
      exercises,
      abs,
      includeInAutoSchedule: include,
    });
    setPrefillTemplate(null);
    // Building a workout is not a request to throw one away. If the day
    // already has a session logged, the new one is saved to the list only.
    const existing = await getWorkoutByDate(dateForCreation);
    if (existing && workoutLogged(existing)) {
      toast({
        title: `${name} saved`,
        description: `It's in your list. ${dayLabel(dateForCreation)} keeps the workout you logged.`,
      });
      return;
    }
    await createWorkout({
      date: dateForCreation,
      type: name,
      completed: false,
      cardio: { type: 'Treadmill', duration: '', distance: '', completed: false },
      abs: abs.map(a => ({ ...a, completed: false })),
      exercises: exercises.map(e => ({
        ...e,
        completed: false,
        sets: e.sets.map(s => ({ ...s, completed: false }))
      }))
    });
    await loadWorkoutForDate(dateForCreation);
    // Keep dateForCreation so newly created templates can be immediately selected
  };

  const handleCustomWorkoutUpdate = async (
    id: number,
    name: string,
    exercises: Exercise[],
    abs: AbsExercise[],
    include: boolean,
  ) => {
    await updateCustomTemplate(id, {
      name,
      exercises,
      abs,
      includeInAutoSchedule: include,
    });
    setTemplateToEdit(null);
  };

  const handleEditCustomTemplate = (template: CustomWorkoutTemplate) => {
    setTemplateToEdit(template);
  };

  const handleDeleteCustomTemplate = async (id: number) => {
    await deleteCustomTemplate(id);
  };


  const handleSelectDate = (date: string | Date) => {
    setSelectedWorkout(null);

    let normalized: string;

    if (typeof date === "string") {
      normalized = date; // assume already in YYYY-MM-DD format
    } else {
      normalized = formatLocalDate(date);
    }

    setSelectedDate(normalized);
  };

  /**
   * Start (or open) the workout for the day the panel is showing.
   *
   * This used to always act on `new Date()` while sitting inside a panel headed
   * with the selected date, directly under a line reading "Selected Day's
   * Workout: Legs". So tapping a day and pressing the button created a workout
   * for today, of today's type — not the one named a few pixels above.
   */
  const handleStartSelectedWorkout = async () => {
    const date = selectedDate ?? formatLocalDate(new Date());
    const existingWorkout = await getWorkoutByDate(date);

    if (existingWorkout) {
      navigateToWorkout(existingWorkout);
    } else {
      // The type the panel is advertising for this day, which is the scheduled
      // one — not today's.
      const workoutType = selectedWorkoutType;
      if (!workoutType) return;
      const builtIn = workoutTemplates[workoutType as keyof typeof workoutTemplates];
      let newWorkout: Workout | undefined;
      if (builtIn) {
        const template = builtIn;
        newWorkout = await createWorkout({
          date,
          type: workoutType,
          exercises: template.exercises.map(e => ({
            ...e,
            completed: false,
            sets: e.sets.map(s => ({ ...s, completed: false }))
          })),
          abs: template.abs.map(a => ({ ...a, completed: false })),
          cardio: {
            type: 'Treadmill',
            duration: '',
            distance: '',
            completed: false
          },
          completed: false
        });
      } else {
        const custom = customTemplates.find(t => t.name === workoutType);
        if (!custom) return;
        newWorkout = await createWorkout({
          date,
          type: workoutType,
          exercises: custom.exercises.map(e => ({
            ...e,
            completed: false,
            sets: e.sets.map(s => ({ ...s, completed: false }))
          })),
          abs: (custom.abs ?? []).map(a => ({ ...a, completed: false })),
          cardio: {
            type: 'Treadmill',
            duration: '',
            distance: '',
            completed: false
          },
          completed: false
        });
      }
      if (newWorkout) {
        navigateToWorkout(newWorkout);
      }
    }
  };


  const getWorkoutStats = () => {
    const completedWorkouts = workouts.filter(w => w.completed).length;
    const streakDays = localWorkoutStorage.getStreakDays();
    const currentStreak = calculateDayStreak(workouts, streakDays);
    const topStreak = calculateTopDayStreak(workouts, streakDays);

    return { completedWorkouts, currentStreak, topStreak };
  };

  if (loading) {
    return (
      <div className="max-w-md mx-auto p-4">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded"></div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 35 }).map((_, i) => (
              <div key={i} className="aspect-square bg-gray-200 dark:bg-gray-700 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const stats = getWorkoutStats();

  const trainingDays = getTrainingDays();
  const scheduled = selectedDate ? scheduleForDate(parseISODate(selectedDate)) : null;
  const selectedWorkoutType = selectedWorkout?.type || scheduled?.type || null;
  // A rest day is only a rest day until something is logged on it.
  const isRestDay = !selectedWorkout && Boolean(scheduled?.rest);
  /*
   * Whether the day's workout is still to do: nothing saved yet, or saved
   * with nothing ticked. Both get the same panel.
   *
   * They did not. A built-in workout is saved when you tap Start, but a custom
   * one is saved the moment it is picked, so a picked custom workout showed a
   * progress card (an empty bar, "0/1 exercises", Pending) where a built-in
   * one showed its contents and the big Start button. The difference was only
   * whether a record existed yet, which is nothing the person chose.
   */
  const notStarted =
    !selectedWorkout || (!selectedWorkout.completed && !workoutBegun(selectedWorkout));

  /*
   * What the day's workout contains, before it is started.
   *
   * Starting a workout creates the record, so until now the only way to find
   * out what "Chest & Shoulders" meant was to commit to it. The name alone is
   * enough for whoever wrote the template and nobody else.
   */
  const contents = (() => {
    if (selectedWorkout) {
      return {
        exercises: selectedWorkout.exercises.map(e => e.machine),
        supersets: supersetLabels(selectedWorkout.exercises),
        core: selectedWorkout.abs.length,
        cardio: Boolean(selectedWorkout.cardio),
      };
    }
    if (!selectedWorkoutType) return null;
    const builtIn = workoutTemplates[selectedWorkoutType as keyof typeof workoutTemplates];
    const custom = customTemplates.find(t => t.name === selectedWorkoutType);
    const source = builtIn ?? custom;
    if (!source) return null;
    return {
      exercises: source.exercises.map(e => e.machine),
      supersets: supersetLabels(source.exercises),
      core: (source.abs ?? []).length,
      cardio: true,
    };
  })();
  const dayType = selectedWorkout?.type ?? selectedWorkoutType ?? '';
  const isSupersetExample = dayType === SUPERSET_EXAMPLE;
  const supersetTotal = contents ? Math.max(0, ...contents.supersets.map(n => n ?? 0)) : 0;
  const contentsSummary = contents
    ? [
        supersetTotal > 0 && `${supersetTotal} ${supersetTotal === 1 ? 'superset' : 'supersets'}`,
        contents.exercises.length > 0 &&
          `${contents.exercises.length} ${contents.exercises.length === 1 ? 'exercise' : 'exercises'}`,
        contents.core > 0 && `${contents.core} core`,
        contents.cardio && 'cardio',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <div className="max-w-md mx-auto p-4 space-y-4">
      {showTour && (
        <AppTour
          onClose={() => setShowTour(false)}
          onTrainingDaysChange={() => setScheduleVersion(v => v + 1)}
          onBuildWorkout={buildFirstWorkout}
        />
      )}
      <InstallPrompt />

      {/* Stats: one strip, three figures. They were three separate bordered
          boxes, which gave a row of numbers the visual weight of three
          cards. Each is still its own button. */}
      <div className="grid animate-rise-in grid-cols-3 divide-x divide-gray-100 rounded-2xl border border-gray-200/80 bg-card shadow-card dark:divide-white/[0.06] dark:border-white/[0.06]">
        {[
          {
            label: 'Completed',
            aria: `Completed: ${stats.completedWorkouts} workouts`,
            value: stats.completedWorkouts,
            icon: CheckCircle2,
            tone: 'text-primary',
            onClick: () => setLocation('/history'),
          },
          {
            label: 'Day Streak',
            aria: `Day Streak: ${stats.currentStreak}`,
            value: stats.currentStreak,
            icon: Flame,
            tone: 'text-orange-500',
            onClick: () => setStreakModalOpen(true),
          },
          {
            label: 'Top Streak',
            aria: `Top Streak: ${stats.topStreak}`,
            value: stats.topStreak,
            icon: Trophy,
            tone: 'text-amber-500',
            onClick: () => setLocation('/history'),
          },
        ].map(({ label, aria, value, icon: Icon, tone, onClick }) => (
          <button
            key={label}
            type="button"
            aria-label={aria}
            onClick={onClick}
            className="group flex flex-col items-center gap-1 px-2 py-4 text-center transition-colors first:rounded-l-2xl last:rounded-r-2xl hover:bg-gray-50 active:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-white/[0.03] dark:active:bg-white/[0.06]"
          >
            <div className="flex items-center gap-1.5">
              <Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
              <span className="nums text-2xl font-bold leading-none text-gray-900 dark:text-white">{value}</span>
            </div>
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</div>
          </button>
        ))}
      </div>

      {/* Calendar */}
      <CalendarGrid
        currentDate={currentDate}
        onDateChange={setCurrentDate}
        onSelectDate={handleSelectDate}
        workouts={workouts}
        selectedDate={selectedDate}
        trainingDays={trainingDays}
      />


      {/* Selected day: the one thing this screen is for, so it is the one
          place the brand colour is spent freely. */}
      {selectedDate && (
        <Card className="animate-rise-in overflow-hidden">
          <CardContent className="space-y-4 p-5">
            <div>
              <h3 className="eyebrow !text-primary">
                {dayLabel(selectedDate)}
              </h3>
              <p
                className="mt-1 text-2xl font-bold leading-tight tracking-tight text-gray-900 dark:text-white"
                data-testid="selected-workout-type"
              >
                <span className="sr-only">Selected Day's Workout: </span>
                {/* Once something is logged, the day is what you did, not what
                    the rotation had pencilled in. */}
                {selectedWorkout ? (
                  selectedWorkout.type
                ) : isRestDay ? (
                  <span className="inline-flex items-center gap-2">
                    <Coffee className="h-5 w-5 text-gray-400" aria-hidden="true" />
                    Rest day
                  </span>
                ) : (
                  selectedWorkoutType ?? 'None'
                )}
              </p>
              {!selectedWorkout && isRestDay && selectedWorkoutType && (
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400" data-testid="rest-day-next">
                  Next up: <span className="font-semibold text-gray-700 dark:text-gray-200">{selectedWorkoutType}</span>
                </p>
              )}
            </div>

            {/* Shown until the day's workout is under way. Hiding it as soon as a
                record existed hid it from every custom workout, which gets its
                record the moment it is picked, before anyone has looked inside. */}
            {notStarted && isSupersetExample && <SupersetGuide />}

            {notStarted && contents && contents.exercises.length + contents.core > 0 && (
              <details className="group rounded-xl bg-gray-50 dark:bg-white/[0.04]" data-testid="workout-contents">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-200 [&::-webkit-details-marker]:hidden">
                  <span className="nums">{contentsSummary}</span>
                  <span className="flex items-center gap-1 text-xs font-semibold text-primary">
                    <span className="group-open:hidden">What's in it</span>
                    <span className="hidden group-open:inline">Hide</span>
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
                  </span>
                </summary>
                <ol className="space-y-1 px-3.5 pb-3 text-sm text-gray-600 dark:text-gray-300">
                  {contents.exercises.map((name, i) => (
                    <li key={`${name}-${i}`}>
                      {/* Supersets, labelled the way the workout labels them. */}
                      {startsSuperset(contents.supersets, i) && (
                        <span className="eyebrow block pb-1 pt-2 !text-primary">
                          Superset {contents.supersets[i]}
                        </span>
                      )}
                      <span className="flex gap-2">
                        <span className="nums w-5 shrink-0 text-right text-gray-400">{i + 1}</span>
                        <span>{name}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </details>
            )}

            {/* Only until the workout is under way. It used to stay, reading
                "Start Today's Workout", above a card for the workout already
                started or already finished. For a workout already saved to the
                day it opens that one; it never makes a second. */}
            {notStarted && (
              <Button
                onClick={handleStartSelectedWorkout}
                size="lg"
                variant={isRestDay ? 'outline' : 'default'}
                className="w-full"
              >
                <Play className="!size-4 fill-current" aria-hidden="true" />
                {isRestDay
                  ? 'Train anyway'
                  : selectedDate === formatLocalDate(new Date())
                    ? "Start Today's Workout"
                    : 'Start This Workout'}
              </Button>
            )}

            {selectedWorkout && !notStarted && (
              <WorkoutCard
                workout={selectedWorkout}
                onStart={() => navigateToWorkout(selectedWorkout)}
                onView={() => navigateToWorkout(selectedWorkout)}
                onDelete={handleDeleteSelectedWorkout}
              />
            )}

            {/*
              * `selectedWorkout` is the stored *record*, so this state has
              * nothing to do with custom templates, and the day is scheduled —
              * the rotation named it. What is absent is anything logged.
              */}
            {!selectedWorkout && !isRestDay && (
              <p className="text-center text-sm text-gray-500 dark:text-gray-400">
                Nothing logged for this day yet
              </p>
            )}

            {/* The way back from picking the wrong workout, which the progress
                card's bin used to be. Nothing has been ticked, so there is
                nothing to lose and nothing to confirm. */}
            {selectedWorkout && notStarted && (
              <button
                type="button"
                onClick={handleDeleteSelectedWorkout}
                className="mx-auto -mt-1 flex min-h-[44px] items-center px-3 text-sm font-medium text-gray-500 underline decoration-gray-300 underline-offset-4 hover:text-gray-800 dark:text-gray-400 dark:decoration-gray-600 dark:hover:text-gray-200"
              >
                Remove from this day
              </button>
            )}

            {/* The two occasional actions, side by side and quiet. They were
                two more full-width slabs under the primary one, so the card
                read as a stack of four equal buttons. */}
            <div className="grid grid-cols-3 gap-2 border-t border-gray-100 pt-4 dark:border-white/[0.06]">
              <Button
                data-tour="custom-workout"
                aria-label="Create or Edit Custom Workout"
                className="h-auto flex-col gap-1.5 whitespace-normal rounded-xl bg-gray-50 px-2 py-3 text-xs font-semibold leading-tight text-gray-700 hover:bg-gray-100 dark:bg-white/[0.04] dark:text-gray-200 dark:hover:bg-white/[0.08]"
                variant="ghost"
                onClick={() => openTemplateSelector(selectedDate)}
              >
                <PencilRuler className="!size-[18px] text-primary" aria-hidden="true" />
                Custom Workout
              </Button>

              <Button
                aria-label="Customize Auto-Schedule"
                className="h-auto flex-col gap-1.5 whitespace-normal rounded-xl bg-gray-50 px-2 py-3 text-xs font-semibold leading-tight text-gray-700 hover:bg-gray-100 dark:bg-white/[0.04] dark:text-gray-200 dark:hover:bg-white/[0.08]"
                variant="ghost"
                onClick={() => setScheduleModalOpen(true)}
              >
                <Repeat className="!size-[18px] text-primary" aria-hidden="true" />
                Auto-Schedule
              </Button>

              {/* Lived only behind the streak number, where nobody looking
                  for "I don't train on weekends" would think to tap. */}
              <Button
                data-tour="training-days"
                aria-label={`Training days: ${describeTrainingDays(trainingDays)}`}
                className="h-auto flex-col gap-1.5 whitespace-normal rounded-xl bg-gray-50 px-2 py-3 text-xs font-semibold leading-tight text-gray-700 hover:bg-gray-100 dark:bg-white/[0.04] dark:text-gray-200 dark:hover:bg-white/[0.08]"
                variant="ghost"
                onClick={() => setStreakModalOpen(true)}
              >
                <CalendarCheck className="!size-[18px] text-primary" aria-hidden="true" />
                Training Days
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      <WorkoutTemplateSelectorModal
        open={currentView === 'templateSelector'}
        customTemplates={customTemplates}
        onClose={() => {
          popView();
          setDateForCreation(null);
        }}
        onSelectTemplate={handleTemplateSelect}
        onCreateCustom={handleCreateCustom}
        onClonePreset={handleClonePreset}
        onDeleteTemplate={handleDeleteCustomTemplate}
        onEditTemplate={handleEditCustomTemplate}
      />
      <AlertDialog
        open={pendingReplace !== null}
        onOpenChange={isOpen => !isOpen && setPendingReplace(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the workout you logged?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingReplace && describeReplace(pendingReplace.logged, pendingReplace.templateName)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 bg-none text-white shadow-none hover:bg-red-700"
              onClick={() => {
                if (pendingReplace) void handleTemplateSelect(pendingReplace.templateName, true);
                setPendingReplace(null);
              }}
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
        <ErrorBoundary>
          <CustomWorkoutBuilderModal
            open={currentView === 'customWorkoutBuilder'}
            onClose={() => { setTemplateToEdit(null); setPrefillTemplate(null); }}
            onCreate={handleCustomWorkoutCreate}
            onUpdate={handleCustomWorkoutUpdate}
            refreshCustomTemplates={refreshCustomTemplates}
            template={templateToEdit ?? undefined}
            prefill={prefillTemplate ?? undefined}
            existingNames={customTemplates.map(t => t.name)}
            reservedNames={Object.keys(workoutTemplates)}
          />
        </ErrorBoundary>
        <AutoScheduleModal
          open={scheduleModalOpen}
          onClose={() => setScheduleModalOpen(false)}
          customTemplates={customTemplates}
        />
        <CustomizeStreakModal
          open={streakModalOpen}
          onClose={() => setStreakModalOpen(false)}
        />
      </div>
    );
  }

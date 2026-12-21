import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useWorkoutStorage } from '@/hooks/use-workout-storage';
import type { Workout } from '@shared/schema';
import { BarChart, Calendar, Check, ChevronRight, Download, Dumbbell, FileText, Flame, Target, Timer, TrendingUp } from 'lucide-react';
import { parseISODate } from '@/lib/utils';
import { calculateDayStreak } from '@/lib/streak';
import { localWorkoutStorage } from '@/lib/storage';
import { useToast } from '@/hooks/use-toast';
import { describeProgress, heaviestCompletedSet, liftProgress, type LiftProgress } from '@/lib/progression';
import { weightDifference } from '@/lib/number-entry';
import { Sparkline } from '@/components/Sparkline';
import { LiftProgressDialog } from '@/components/LiftProgressDialog';

export function HistoryPage() {
  const [selectedPeriod, setSelectedPeriod] = useState<'week' | 'month' | 'year'>('month');
  const { workouts, exportData, exportCSV, loading } = useWorkoutStorage();
  const { toast } = useToast();
  const [openLift, setOpenLift] = useState<LiftProgress | null>(null);

  /* Scans every stored workout, and this page re-renders on filter changes. */
  const lifts = useMemo(
    () => liftProgress(workouts, localWorkoutStorage.getPersonalBestResets()),
    [workouts],
  );


  const calculateWeightProgress = (completedWorkouts: Workout[]) => {
    const exerciseProgress: { [key: string]: number[] } = {};

    completedWorkouts.forEach(workout => {
      workout.exercises.forEach(exercise => {
        // Ticked sets only. A workout can be finished with exercises skipped,
        // and those still carry the weights they were filled in with.
        const best = heaviestCompletedSet(workout, exercise.machine);
        if (!best) return;
        if (!exerciseProgress[exercise.machine]) {
          exerciseProgress[exercise.machine] = [];
        }

        exerciseProgress[exercise.machine].push(best.weight);
      });
    });

    const improvements = Object.entries(exerciseProgress)
      .map(([machine, weights]) => {
        const first = weights[0];
        const last = weights[weights.length - 1];
        const improvement = weightDifference(last, first);
        return {
          machine,
          improvement,
          percentage: first > 0 ? Math.round((improvement / first) * 100) : 0
        };
      })
      .filter(item => item.improvement > 0)
      .sort((a, b) => b.improvement - a.improvement);

    return improvements.slice(0, 5);
  };

  const filteredWorkouts = useMemo(() => {
    const now = new Date();
    const startDate = new Date();

    switch (selectedPeriod) {
      case 'week':
        startDate.setDate(now.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(now.getMonth() - 1);
        break;
      case 'year':
        startDate.setFullYear(now.getFullYear() - 1);
        break;
    }

    return workouts.filter(workout => parseISODate(workout.date) >= startDate);
  }, [workouts, selectedPeriod]);

  const stats = useMemo(() => {
    const completed = filteredWorkouts.filter(w => w.completed);
    const totalWorkouts = completed.length;
    // Only workouts that were actually timed. Before durations were measured
    // they were computed as `exercises * 5 + abs * 2 + cardio` — always 82
    // minutes for the default workout — and averaging those together with real
    // ones would produce a number that is neither. `startedAt` is what marks a
    // duration as measured.
    const timed = completed.filter(w => w.startedAt && typeof w.duration === 'number');
    const totalDuration = timed.reduce((sum, w) => sum + (w.duration ?? 0), 0);
    const avgDuration = timed.length > 0 ? Math.round(totalDuration / timed.length) : null;

    const streakDays = localWorkoutStorage.getStreakDays();
    const currentStreak = calculateDayStreak(workouts, streakDays);

    const weightProgress = calculateWeightProgress(completed);

    return {
      totalWorkouts,
      avgDuration,
      currentStreak,
      weightProgress,
      // Both sides of this must respect the Week/Month/Year filter. It used
      // to divide the windowed count by *every workout ever stored*, so the
      // number fell the longer you had been training: 50 workouts, all of them
      // completed, reported 20%.
      completionRate:
        filteredWorkouts.length > 0
          ? Math.round((completed.length / filteredWorkouts.length) * 100)
          : 0,
    };
  }, [filteredWorkouts, workouts]);

  const getWorkoutsByType = () => {
    const types: { [key: string]: number } = {};
    // Completed only, to match the headline count above. Counting every
    // workout here let History report "0 Workouts" and, on the same screen,
    // "Back, Biceps & Legs — 1 workouts".
    filteredWorkouts.filter(w => w.completed).forEach(workout => {
      types[workout.type] = (types[workout.type] || 0) + 1;
    });
    return Object.entries(types).sort((a, b) => b[1] - a[1]);
  };

  const formatDate = (dateString: string) => {
    return parseISODate(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const handleExport = async (format: 'json' | 'csv') => {
    try {
      if (format === 'json') {
        await exportData();
      } else {
        // A CSV of nothing is a 31-byte file containing a header row, which
        // downloaded silently and looked like the export had failed.
        if (workouts.filter(w => w.completed).length === 0) {
          toast({
            title: 'Nothing to export yet',
            description: 'Finish a workout and it will be in the CSV.',
          });
          return;
        }
        await exportCSV();
      }
    } catch (error) {
      console.error('Export failed:', error);
      toast({
        title: 'Export failed',
        description: 'Your workouts could not be exported.',
        variant: 'destructive',
      });
    }
  };

  if (loading) {
    return (
      <div className="max-w-md mx-auto p-4">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded"></div>
          <div className="grid grid-cols-2 gap-4">
            <div className="h-20 bg-gray-200 dark:bg-gray-700 rounded"></div>
            <div className="h-20 bg-gray-200 dark:bg-gray-700 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto p-4 space-y-4">
      <div className="flex animate-rise-in items-end justify-between gap-3">
        <div>
          <p className="eyebrow !text-primary">Your training</p>
          <h2 className="whitespace-nowrap text-xl font-bold leading-tight text-gray-900 dark:text-white">Progress History</h2>
        </div>
        {/* One segmented control instead of three separate buttons: it is one
            choice with three values, and now it looks like one. */}
        <div className="flex rounded-full bg-gray-200/70 p-1 dark:bg-white/[0.07]">
          {(['week', 'month', 'year'] as const).map(period => (
            <Button
              key={period}
              variant="ghost"
              size="sm"
              aria-pressed={selectedPeriod === period}
              onClick={() => setSelectedPeriod(period)}
              className={`h-8 rounded-full px-3 text-xs capitalize hover:bg-transparent ${
                selectedPeriod === period
                  ? 'bg-card text-gray-900 shadow-sm hover:bg-card dark:bg-white/15 dark:text-white dark:hover:bg-white/15'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              {period}
            </Button>
          ))}
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid animate-rise-in grid-cols-2 gap-3">
        {[
          { label: 'Workouts', value: String(stats.totalWorkouts), icon: Dumbbell, tone: 'bg-primary/10 text-primary' },
          { label: 'Day Streak', value: String(stats.currentStreak), icon: Flame, tone: 'bg-orange-500/10 text-orange-500' },
          { label: 'Avg Duration', value: stats.avgDuration === null ? '–' : `${stats.avgDuration}m`, icon: Timer, tone: 'bg-sky-500/10 text-sky-500' },
          { label: 'Completion', value: `${stats.completionRate}%`, icon: Target, tone: 'bg-violet-500/10 text-violet-500' },
        ].map(({ label, value, icon: Icon, tone }) => (
          <Card key={label}>
            <CardContent className="flex items-center gap-3 p-4">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="nums text-2xl font-bold leading-none text-gray-900 dark:text-white">{value}</div>
                <div className="mt-1 text-xs font-medium text-gray-500 dark:text-gray-400">{label}</div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Weight Progress */}
      {stats.weightProgress.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <span className="mr-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><TrendingUp className="h-4 w-4" /></span>
              Weight Progress
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-gray-100 dark:divide-white/[0.06]">
              {stats.weightProgress.map((progress, index) => (
                <div key={index} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="min-w-0 truncate text-sm font-medium text-gray-800 dark:text-gray-200">
                    {progress.machine}
                  </span>
                  <div className="flex items-center space-x-2">
                    <span className="nums text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                      +{progress.improvement} lbs
                    </span>
                    <Badge variant="secondary" className="nums border-transparent bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400">{progress.percentage}%</Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Workout Types */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <span className="mr-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><BarChart className="h-4 w-4" /></span>
            Workout Types
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/*
            * On a fresh install both this card and Recent Workouts rendered as
            * a heading over roughly 110px of nothing. That reads as something
            * failing to load rather than as "you have not trained yet", and it
            * is the first screen a new user is likely to reach.
            */}
          {getWorkoutsByType().length === 0 && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Nothing here yet. Finish a workout and the types you train will
              show up, with a count for each.
            </p>
          )}
          {/* Each count drawn as a share of the most-trained type, so the
              balance of a split is visible without reading the numbers. */}
          <div className="space-y-3.5">
            {getWorkoutsByType().map(([type, count], _i, all) => {
              const most = Math.max(...all.map(([, c]) => c), 1);
              return (
                <div key={type}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-medium text-gray-800 dark:text-gray-200">
                      {type}
                    </span>
                    <span className="nums shrink-0 text-xs font-semibold text-gray-500 dark:text-gray-400">{count} {count === 1 ? 'workout' : 'workouts'}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.07]">
                    <div className="bg-brand h-full rounded-full" style={{ width: `${(count / most) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/*
        * Your lifts.
        *
        * The insight is the sentence — "125 lbs, up 45 since Jul 2025" — and
        * the shape beside it is decoration on top of that, not the other way
        * round. Most recently trained first, so what you are working on now is
        * what you see.
        */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <span className="mr-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><TrendingUp className="h-4 w-4" /></span>
            Your lifts
          </CardTitle>
        </CardHeader>
        <CardContent>
          {lifts.length === 0 && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              No lifts logged yet. Tick a set as done and the weights you
              lift will show up here, with how they have moved.
            </p>
          )}
          <div className="space-y-1">
            {lifts.map(lift => (
              <button
                key={lift.machine}
                type="button"
                onClick={() => setOpenLift(lift)}
                className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between rounded-xl p-2 text-left transition-colors hover:bg-gray-50 active:bg-gray-100 dark:hover:bg-white/[0.04] dark:active:bg-white/[0.07]"
              >
                <span className="min-w-0 flex-1 pr-3">
                  <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">
                    {lift.machine}
                  </span>
                  <span className="nums block text-xs text-gray-500 dark:text-gray-400">
                    {describeProgress(lift)}
                  </span>
                </span>
                <Sparkline
                  values={lift.points.map(p => p.weight)}
                  width={84}
                  height={28}
                  className="shrink-0 text-primary"
                />
                <ChevronRight className="ml-1 h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" aria-hidden="true" />
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Recent Workouts */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <span className="mr-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Calendar className="h-4 w-4" /></span>
            Recent Workouts
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filteredWorkouts.filter(w => w.completed).length === 0 && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              No completed workouts yet. Finish one and it will appear here.
            </p>
          )}
          <div className="divide-y divide-gray-100 dark:divide-white/[0.06]">
            {filteredWorkouts
              .filter(w => w.completed)
              // Newest first. Without the sort this sliced an ascending list
              // and showed the five *oldest* — so the session you just
              // finished was the one entry guaranteed not to appear in a card
              // called Recent.
              .sort((a, b) => b.date.localeCompare(a.date))
              .slice(0, 5)
              .map(workout => (
                <div
                  key={workout.id}
                  className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div data-testid="recent-type" className="truncate text-sm font-semibold text-gray-900 dark:text-white">{workout.type}</div>
                    <div data-testid="recent-date" className="text-xs text-gray-500 dark:text-gray-400">{formatDate(workout.date)}</div>
                  </div>
                  {/* Untimed workouts have no duration; the pill used to read "m". */}
                  {typeof workout.duration === 'number' && (
                    <div className="nums shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600 dark:bg-white/[0.07] dark:text-gray-300">{workout.duration}m</div>
                  )}
                </div>
              ))}
          </div>
        </CardContent>
      </Card>

      {/* Export Options */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <span className="mr-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Download className="h-4 w-4" /></span>
            Export Data
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => handleExport('csv')} aria-label="Export to CSV" className="w-full">
              <FileText className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" onClick={() => handleExport('json')} aria-label="Export to JSON" className="w-full">
              <Download className="h-4 w-4" />
              JSON
            </Button>
          </div>
        </CardContent>
      </Card>

      <LiftProgressDialog lift={openLift} onClose={() => setOpenLift(null)} />
    </div>
  );
}

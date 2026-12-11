import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PencilRuler } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isStandalone, markTourSeen } from '@/lib/onboarding';
import { InstallGuide } from '@/components/InstallGuide';
import { TourPanel } from '@/components/TourPanel';
import { TrainingDayPicker, describeTrainingDays } from '@/components/TrainingDayPicker';
import { getTrainingDays } from '@/lib/workout-data';
import { localWorkoutStorage } from '@/lib/storage';
import { appScroller } from '@/lib/app-scroll';

/**
 * The first-run tour: four steps, plus an install step for anyone not
 * already running from a home screen. It ends on a question: the built-in
 * plan, or your own?
 *
 * Two decisions worth knowing before changing this:
 *
 * 1. **The explanation sits at the bottom, not next to the target.** An
 *    anchored tooltip on a 375px screen covers the thing it is pointing at —
 *    highlight a calendar cell and the tooltip eats half the calendar. A fixed
 *    bottom panel can never overlap the element above it.
 *
 * 2. **It highlights the live element rather than showing a screenshot.**
 *    Screenshots of your own UI rot; the calendar changed the week this was
 *    written. Pointing at the real button cannot go stale and weighs nothing.
 *
 * See INSTALL_STEP below for why installing ended up here rather than in a
 * separately timed prompt.
 */

interface Step {
  /** Matches a `data-tour` attribute. Absent dims the whole screen. */
  target?: string;
  title: string;
  body: string;
  /** Renders the platform-specific install instructions under the body. */
  install?: boolean;
  /** Renders the weekday toggles under the body. */
  days?: boolean;
  /** Ends the tour with a choice between the built-in plan and your own. */
  choice?: boolean;
}

const BASE_STEPS: Step[] = [
  {
    target: 'calendar',
    title: 'Your month at a glance',
    body: 'It starts on a built-in plan. Tap any day to see what is scheduled and start it. Days you finish fill in, so a glance tells you how the month went.',
  },
  /*
   * The one question the tour asks rather than tells.
   *
   * The schedule put a workout on all seven days, and the setting that said
   * otherwise was hidden behind the streak number. A newcomer who trains three
   * days a week met a calendar that expected seven and a streak that broke on
   * day two. Asking here means the first calendar they see is already theirs.
   */
  {
    target: 'calendar',
    title: 'Which days do you train?',
    body: 'Turn off the days you rest. Nothing is scheduled on them and they never break your streak. You can change this any time.',
    days: true,
  },
  {
    target: 'settings',
    title: 'Keep a backup',
    body: 'IronPath has no account and no server, so your history lives only on this device. Export a backup from Settings — if you clear your browser or change phones, it is the only way back.',
  },
];

/**
 * Installing is the last step rather than a separate well-timed prompt.
 *
 * The original design split it out, on the reasoning that install asks
 * convert better once someone has got value from the app. That optimised the
 * wrong thing: the actual problem is not conversion, it is that people see no
 * app store listing, assume the app is not real, and have to be *told* this
 * can live on a home screen. That is explanation, and explanation belongs
 * where people are already looking.
 *
 * Skipped entirely for anyone already running standalone.
 */
const INSTALL_STEP: Step = {
  title: 'Keep it on your home screen',
  body: 'IronPath is not in an app store — it installs straight from the browser, which is why there is nothing to download and nothing to update.',
  install: true,
};

/**
 * The last step, and the one the app is built around.
 *
 * It used to be step three of four, "Build your own", worded as an extra. But
 * the calendar a newcomer lands on is already filled with the built-in plan,
 * made of one gym's machines, and theirs may not have them. Custom workouts
 * are how most people should use IronPath, so the tour now ends by asking,
 * and "Build my first workout" opens the builder (with its own walkthrough)
 * there and then.
 *
 * Last rather than third so that choosing to build skips nothing: the backup
 * step in particular is not one to miss.
 */
const CHOICE_STEP: Step = {
  target: 'custom-workout',
  title: 'Built-in plan, or your own?',
  body: 'The built-in plan is a rotation of machine workouts, and your gym may not have the same machines. Build your own from the exercise library, add anything it is missing, then put it on any day or in your rotation. Custom Workout is always here to do this later.',
  choice: true,
};

function buildSteps(): Step[] {
  return isStandalone()
    ? [...BASE_STEPS, CHOICE_STEP]
    : [...BASE_STEPS, INSTALL_STEP, CHOICE_STEP];
}

/** Padding around the highlighted element, in px. */
const HALO = 6;

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function AppTour({
  onClose,
  onTrainingDaysChange,
  onBuildWorkout,
}: {
  onClose: () => void;
  /** Lets the calendar behind the tour redraw as days are toggled. */
  onTrainingDaysChange?: () => void;
  /** Opens the workout builder, after the tour has closed. */
  onBuildWorkout?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [trainingDays, setTrainingDays] = useState(getTrainingDays);
  const [rect, setRect] = useState<Rect | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Fixed at mount: the step list must not change length underneath an index.
  const [steps] = useState(buildSteps);

  const step = steps[index];
  const isLast = index === steps.length - 1;

  const finish = useCallback(() => {
    markTourSeen();
    onClose();
  }, [onClose]);

  // Measure the target. A missing target is not an error: the step simply
  // renders as a centred card rather than throwing on a page that does not
  // contain it.
  const measure = useCallback(() => {
    if (!step.target) {
      setRect(null);
      return;
    }
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [step.target]);

  /*
   * Where the page was before the tour touched it.
   *
   * Captured in a layout effect declared *ahead* of the one that scrolls,
   * because effects run in declaration order and a plain `useEffect` would
   * read the position after the first step had already moved it.
   */
  const scrollOnOpen = useRef(0);
  useLayoutEffect(() => {
    scrollOnOpen.current = appScroller().scrollTop;
  }, []);

  // Bring the target into the part of the screen the panel is not covering.
  //
  // `scrollIntoView({ block: 'center' })` is the obvious approach and it is
  // wrong here: it centres within the *viewport*, and the bottom third of the
  // viewport is this component's own panel. The second step scrolled its
  // button to a position underneath the panel, so the halo was drawn but
  // invisible — the step looked like it had simply failed.
  //
  // Padding the scroll area by the panel height guarantees there is always
  // enough scroll room to lift a target clear, even one at the very bottom of
  // the page. Restored on unmount.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const panelHeight = panel?.offsetHeight ?? 0;
    const scroller = appScroller();

    const previousPadding = scroller.style.paddingBottom;
    scroller.style.paddingBottom = `${panelHeight}px`;

    const el = step.target
      ? document.querySelector(`[data-tour="${step.target}"]`)
      : null;

    if (el) {
      const visibleHeight = Math.max(window.innerHeight - panelHeight, 120);
      const box = el.getBoundingClientRect();
      const delta = box.top + box.height / 2 - visibleHeight / 2;
      // Instant, not smooth. A smooth scroll is an animation still in flight
      // when someone taps Skip a moment later, and it lands *after* the
      // restore below has run — so a quick dismissal stranded the page
      // part-scrolled with the header off the top. Instant also makes the
      // halo measurement deterministic instead of racing a settle timer.
      scroller.scrollBy({ top: delta });
    }

    // The scroll is instant, so the target is already in place; one frame is
    // enough for layout to settle before measuring.
    const frame = window.requestAnimationFrame(measure);

    return () => {
      window.cancelAnimationFrame(frame);
      scroller.style.paddingBottom = previousPadding;
    };
  }, [step.target, measure]);

  /*
   * Put the page back where it was found.
   *
   * The tour scrolls to bring each target clear of its panel and used to
   * abandon the page wherever the last step dragged it. Dismissing part-way
   * through left the header scrolled off the top, while the body padding
   * lifting on unmount shrank the content underneath — dead space below.
   *
   * A `useEffect` on purpose: its cleanup runs after every layout-effect
   * cleanup, so the padding is already gone and the page is back to its real
   * height before the scroll position is set.
   */
  useEffect(() => {
    return () => {
      appScroller().scrollTo({ top: scrollOnOpen.current, behavior: 'auto' });
    };
  }, []);

  useEffect(() => {
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [measure]);

  // Escape closes, and focus moves to the panel so the controls are reachable
  // by keyboard without hunting.
  useEffect(() => {
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome tour"
      data-testid="app-tour"
    >
      {/*
        The dimming and the hole in it are the same element. An enormous spread
        on the box-shadow paints everything outside the halo, which avoids
        stacking four separate overlay panels and keeps the cutout exactly
        aligned with the target while it scrolls.
      */}
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-2xl transition-all duration-300 ease-out"
          style={{
            top: rect.top - HALO,
            left: rect.left - HALO,
            width: rect.width + HALO * 2,
            height: rect.height + HALO * 2,
            // Both the outline and the dimming, in one shadow. Tailwind's
            // `ring-2` is itself a box-shadow, so an inline boxShadow silently
            // replaces it — the ring never rendered at all until this was
            // written out longhand. It matters most in dark mode, where
            // dimming an already-dark page barely reads.
            boxShadow:
              '0 0 0 2px var(--primary), 0 0 28px 4px color-mix(in srgb, var(--primary) 55%, transparent), 0 0 0 9999px rgba(5, 7, 10, 0.72)',
          }}
        />
      ) : (
        <div className="absolute inset-0 bg-gray-950/70 backdrop-blur-sm" />
      )}

      <TourPanel
        ref={panelRef}
        stepIndex={index}
        stepCount={steps.length}
        title={step.title}
        body={step.body}
        onSkip={step.choice ? undefined : finish}
        onBack={index > 0 ? () => setIndex(i => i - 1) : undefined}
        onNext={step.choice ? undefined : () => (isLast ? finish() : setIndex(i => i + 1))}
        isLast={isLast}
      >
        {step.choice && (
          <div className="grid gap-2 pt-1">
            <Button
              size="lg"
              className="w-full"
              onClick={() => {
                finish();
                onBuildWorkout?.();
              }}
            >
              <PencilRuler className="!size-4" aria-hidden="true" />
              Build my first workout
            </Button>
            <Button size="lg" variant="outline" className="w-full" onClick={finish}>
              Use the built-in plan
            </Button>
          </div>
        )}
        {step.install && <InstallGuide />}
        {step.days && (
          <div className="space-y-2 pt-1">
            <TrainingDayPicker
              value={trainingDays}
              onChange={days => {
                // Saved on every tap, so Skip and Next both keep the answer.
                setTrainingDays(days);
                localWorkoutStorage.saveStreakDays(days);
                onTrainingDaysChange?.();
              }}
            />
            <p className="text-center text-sm font-semibold text-primary" data-testid="training-days-summary">
              {describeTrainingDays(trainingDays)}
            </p>
          </div>
        )}
      </TourPanel>
    </div>
  );
}

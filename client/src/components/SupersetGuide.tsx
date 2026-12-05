import { ChevronDown, Repeat2 } from 'lucide-react';

/**
 * How a superset works, shown with the Superset Example.
 *
 * Supersets needed no new machinery: a custom workout keeps its exercises in
 * the order they were ticked, and the workout screen lets you go back and
 * forth between two cards. What was missing was anyone saying so. This says
 * it twice: on the calendar before the example is started, with how to build
 * your own, and at the top of the workout while doing it, where it folds away.
 */

const steps = [
  'One set of the first exercise.',
  'Straight into one set of the second. No rest in between.',
  'Rest, then repeat until every set of both is done. Then the next pair.',
];

function Steps() {
  return (
    <>
      <ol className="mt-2 space-y-1.5">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-2.5">
            <span className="nums flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-gray-500 dark:text-gray-400">
        Biceps rest while triceps work, so the same sets take less time.
      </p>
    </>
  );
}

const shell =
  'rounded-2xl border border-primary/25 bg-primary/[0.06] text-sm leading-relaxed text-gray-700 dark:text-gray-200';

const heading = (
  <span className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
    <Repeat2 className="h-4 w-4 text-primary" aria-hidden="true" />
    How a superset works
  </span>
);

/** Before starting: the steps, and how to make your own. */
export function SupersetGuide() {
  return (
    <div className={`${shell} p-4`} data-testid="superset-guide">
      {heading}
      <Steps />
      <p className="mt-3 border-t border-primary/15 pt-3">
        <span className="font-semibold text-gray-900 dark:text-white">Make your own: </span>
        tap Custom Workout below, then Create Custom Workout, and tick the two exercises of each pair
        one after the other. They stay in the order you tick them.
      </p>
    </div>
  );
}

/** During the workout: the steps only, open until folded away. */
export function SupersetGuideInWorkout() {
  return (
    <details open className={`group ${shell}`} data-testid="superset-guide">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        {heading}
        <ChevronDown className="h-4 w-4 text-primary transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="px-4 pb-4">
        <Steps />
      </div>
    </details>
  );
}

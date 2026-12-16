import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { CustomWorkoutTemplate, localWorkoutStorage } from '@/lib/storage';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { ChevronDown, Dumbbell, HeartPulse, MoreVertical, Plus } from 'lucide-react';
import { SUPERSET_EXAMPLE, hidingEmptiesRotation, workoutTemplates } from '@/lib/workout-data';
import { supersetCount } from '@/lib/supersets';
import type { Exercise } from '@shared/schema';
import { useViewStack } from './view-stack-provider';
import { ModalTour, TEMPLATE_STEPS } from './ModalTour';
import { hasSeenTemplateTour, markTemplateTourSeen } from '@/lib/onboarding';

/**
 * The gear beside a template row, and the menu it opens.
 *
 * Radix's DropdownMenu opens on `pointerdown`, and it does that for a finger as
 * well as a mouse. In a list that scrolls, that is the wrong moment: a swipe
 * that happens to start on a gear opened the menu as soon as the finger landed,
 * and the menu's scroll lock then cancelled the swipe. The gears run down the
 * right-hand side of the screen, which is where a right thumb scrolls, so this
 * happened a lot. The only reliable place to scroll was the strip of padding at
 * the edge.
 *
 * So for touch and pen the menu opens on `click`, which the browser fires for a
 * tap and never for a scroll. A mouse keeps Radix's open-on-press and the
 * keyboard is untouched. Radix's Select, the only other menu in the app, already
 * works this way, which is why this one felt different.
 */
function RowOptions({ name, children }: { name: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pointerType = useRef('');

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        asChild
        onPointerDown={e => {
          pointerType.current = e.pointerType;
          // Radix skips its own handler when this one has prevented default.
          if (e.pointerType !== 'mouse') e.preventDefault();
        }}
        onClick={() => {
          // Cleared on use, so a click the keyboard synthesises later is not
          // mistaken for a tap.
          const type = pointerType.current;
          pointerType.current = '';
          if (type === 'touch' || type === 'pen') setOpen(true);
        }}
      >
        <Button aria-label={`Options for ${name}`} variant="ghost" size="icon" className="rounded-full text-gray-400 dark:text-gray-500">
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * One template, as something you can recognise rather than just read.
 *
 * Every row used to be an outlined button holding a name and nothing else, so
 * "Chest & Shoulders" and "Chest, Shoulders & Legs" differed by two words in
 * a column of seven near-identical boxes. What tells them apart is what is in
 * them, so that is now on the row.
 *
 * `aria-label` keeps the button's name exactly the template's name; the
 * second line is description, not identity.
 */
function TemplateRow({
  name,
  exercises,
  onSelect,
}: {
  name: string;
  exercises: Pick<Exercise, 'superset'>[];
  onSelect: () => void;
}) {
  const cardioOnly = exercises.length === 0;
  const Icon = cardioOnly ? HeartPulse : Dumbbell;
  // Just the count. It also listed the muscle groups, which ran off the end
  // of the row on a phone — and a truncated list tells you less than no list.
  const count = `${exercises.length} ${exercises.length === 1 ? 'exercise' : 'exercises'}`;
  const supersets = supersetCount(exercises);
  const detail = cardioOnly
    ? 'Cardio only'
    : supersets > 0
      ? `${supersets} ${supersets === 1 ? 'superset' : 'supersets'} · ${count}`
      : count;

  return (
    <Button
      variant="outline"
      aria-label={name}
      className="h-auto min-w-0 flex-1 justify-start gap-3 rounded-xl border-gray-200/80 px-3 py-2.5 text-left dark:border-white/[0.08]"
      onClick={onSelect}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-gray-900 dark:text-white">{name}</span>
        <span className="block truncate text-xs font-normal text-gray-500 dark:text-gray-400">{detail}</span>
      </span>
    </Button>
  );
}

interface WorkoutTemplateSelectorModalProps {
  open: boolean;
  customTemplates: CustomWorkoutTemplate[];
  onClose: () => void;
  onSelectTemplate: (template: string) => void;
  onCreateCustom: () => void;
  onClonePreset: (preset: string) => void;
  onDeleteTemplate: (id: number) => void;
  onEditTemplate: (template: CustomWorkoutTemplate) => void;
}

export function WorkoutTemplateSelectorModal({ open, customTemplates, onClose, onSelectTemplate, onCreateCustom, onClonePreset, onDeleteTemplate, onEditTemplate }: WorkoutTemplateSelectorModalProps) {
  const { pushView } = useViewStack();
  const [hiddenPresets, setHiddenPresets] = useState<Record<string, boolean>>({});
  const [showHidden, setShowHidden] = useState(false);
  /**
   * What the last Hide did, said inside this dialog rather than as a toast:
   * a modal dialog makes everything outside it inert, so a toast's Undo could
   * be seen but not tapped, and was hidden from screen readers.
   */
  const [notice, setNotice] = useState<
    { name: string; undo: Record<string, boolean> } | { name: string; blocked: true } | null
  >(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  // Read once per mount; finishing writes the flag and re-reading would tear
  // the panel down mid-transition.
  const [showTour, setShowTour] = useState(() => !hasSeenTemplateTour());

  useEffect(() => {
    if (open) {
      setHiddenPresets(localWorkoutStorage.getHiddenPresets());
      setShowHidden(false);
      setNotice(null);
    }
  }, [open]);

  const saveHidden = (next: Record<string, boolean>) => {
    localWorkoutStorage.saveHiddenPresets(next);
    setHiddenPresets(next);
  };

  /**
   * Hiding a built-in workout you don't use.
   *
   * This used to be reachable only by unticking it in Auto-Schedule and
   * answering a second question on Save. It is here now, beside Clone, where
   * the workout is. Hidden also means never scheduled (see getWorkoutCycle),
   * which the notice says, with an Undo.
   */
  const hide = (name: string) => {
    if (hidingEmptiesRotation(name)) {
      setNotice({ name, blocked: true });
      return;
    }
    const before = localWorkoutStorage.getHiddenPresets();
    saveHidden({ ...before, [name]: true });
    setNotice({ name, undo: before });
  };

  const show = (name: string) => {
    const next = { ...localWorkoutStorage.getHiddenPresets() };
    delete next[name];
    saveHidden(next);
    setNotice(null);
  };
  // Chest Day was retired in December 2026: it was nearly Chest & Triceps.
  // The superset example comes last. It is here to be picked or cloned, and
  // is never put on a day by the rotation.
  const presetList = [
    'Legs',
    'Back & Biceps',
    'Back, Biceps & Legs',
    'Chest & Triceps',
    'Chest & Shoulders',
    'Chest, Shoulders & Legs',
    SUPERSET_EXAMPLE,
  ];
  const visiblePresets = presetList.filter(name => !hiddenPresets[name]);
  const hiddenList = presetList.filter(name => hiddenPresets[name]);
  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/*
        * Scrolls on an inner element, like the builder.
        *
        * This dialog had no height cap and no overflow at all: with eight
        * custom workouts it measured 1122px in an 839px viewport, hanging
        * 143px off both the top and the bottom with nothing to scroll —
        * which is why the fix was to delete workouts until the list fit.
        * Adding a tour panel at the bottom then put "Got it" off screen.
        *
        * The scroll is on the inner div rather than DialogContent because
        * DialogContent is `position: fixed` with a transform, which is the
        * configuration iOS Safari handles worst.
        */}
      <DialogContent className="overflow-hidden p-0">
        <div className="max-h-[85vh] space-y-4 overflow-y-auto overscroll-contain p-6">
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl font-bold">Select Workout Template</DialogTitle>
          <DialogDescription>
            Choose a template to pre-fill your workout details.
          </DialogDescription>
        </DialogHeader>
        {notice && (
          <div
            role="status"
            data-testid="hide-notice"
            // Pinned to the top of the scrolling list, so it is in view
            // wherever the list is scrolled to. -top-6 cancels the padding.
            className="sticky -top-6 z-10 -mx-2 flex items-center gap-3 rounded-xl border border-gray-200/80 bg-white/95 px-3 py-2.5 shadow-float backdrop-blur-xl dark:border-white/10 dark:bg-gray-800/95"
          >
            <p className="min-w-0 flex-1 text-sm leading-snug text-gray-600 dark:text-gray-300">
              {'blocked' in notice ? (
                <>
                  <span className="font-semibold text-gray-900 dark:text-white">{notice.name} can't be hidden.</span>{' '}
                  It's the only workout left in your rotation. Add another in Auto-Schedule first.
                </>
              ) : (
                <>
                  <span className="font-semibold text-gray-900 dark:text-white">{notice.name} hidden.</span>{' '}
                  It won't be scheduled. Find it under Hidden, below.
                </>
              )}
            </p>
            {'undo' in notice && (
              <Button
                variant="outline"
                size="sm"
                className="tap-target h-9 shrink-0 rounded-full px-4"
                onClick={() => {
                  saveHidden(notice.undo);
                  setNotice(null);
                }}
              >
                Undo
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-col space-y-2">
          {visiblePresets.length > 0 && <div className="eyebrow px-1">Built-in</div>}
          {visiblePresets.map(name => (
            <div key={name} className="flex items-center space-x-1">
              <TemplateRow
                name={name}
                exercises={workoutTemplates[name as keyof typeof workoutTemplates]?.exercises ?? []}
                onSelect={() => onSelectTemplate(name)}
              />
              <RowOptions name={name}>
                <DropdownMenuItem
                  onClick={() => {
                    onClonePreset(name);
                    pushView('customWorkoutBuilder');
                  }}
                >
                  Clone as custom
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => hide(name)}>
                  Hide workout
                </DropdownMenuItem>
              </RowOptions>
            </div>
          ))}

          {/*
            * This is an action, not a template, and it used to be impossible to
            * tell: same outlined card as Chest Day or Legs, with a gear beside
            * it. A verb among nouns, and a gear implying "configure the
            * create-new action", which is not a thing.
            *
            * It stays in the list rather than moving below a divider. Pulling
            * it out cost a separator plus a full-width row, and that space is
            * worth most exactly when it is scarcest — a picker holding a lot of
            * custom workouts already scrolls.
            *
            * So the difference is carried by colour instead: the primary teal
            * on the border, text and icon, against the neutral grey of every
            * template around it. Same footprint, unmistakably not a template.
            *
            * The gear is gone regardless. It called the same handler as the
            * button beside it, so the row held two controls doing one job and a
            * screen reader found two buttons with the same name.
            */}
          <div className="flex items-center space-x-1">
            <Button
              variant="outline"
              className="h-auto flex-1 justify-start gap-3 rounded-xl border-dashed border-primary/60 bg-primary/[0.04] px-3 py-2.5 text-primary hover:bg-primary/10 hover:text-primary"
              data-builder-tour="create-custom"
              onClick={() => {
                onCreateCustom();
                pushView('customWorkoutBuilder');
              }}
            >
              <span className="bg-brand flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-primary-foreground">
                <Plus className="!size-[18px]" aria-hidden="true" />
              </span>
              Create Custom Workout
            </Button>
            {/*
              * Holds the space a template's gear occupies, so this row ends
              * where every row above it ends. Without it the button was
              * `w-full` and ran 44px past them, which read as a mistake rather
              * than as emphasis.
              */}
            <div className="h-10 w-10 shrink-0" aria-hidden="true" />
          </div>

          {customTemplates.length > 0 && (
            <div className="space-y-2 pt-4">
              <div className="eyebrow px-1">Custom Workouts</div>
              {customTemplates.map(t => (
                <div key={t.id} className="flex items-center space-x-1">
                  <TemplateRow
                    name={t.name}
                    exercises={t.exercises}
                    onSelect={() => onSelectTemplate(t.name)}
                  />
                  <RowOptions name={t.name}>
                    <DropdownMenuItem
                      onClick={() => {
                        onEditTemplate(t);
                        pushView('customWorkoutBuilder');
                      }}
                    >
                      Edit workout
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        setPendingDeleteId(t.id);
                      }}
                    >
                      Delete workout
                    </DropdownMenuItem>
                  </RowOptions>
                </div>
              ))}
            </div>
          )}

          {/*
            * Hidden built-in workouts, out of the way but not out of reach:
            * folded to one line until wanted, and each brought back on its own.
            * This replaced a Settings row that showed every one of them again
            * at a single tap, with no confirmation.
            */}
          {hiddenList.length > 0 && (
            <section aria-label="Hidden workouts" className="pt-4">
              <button
                type="button"
                aria-expanded={showHidden}
                onClick={() => setShowHidden(v => !v)}
                className="eyebrow flex min-h-11 w-full items-center gap-1.5 px-1 text-left"
              >
                Hidden · {hiddenList.length}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${showHidden ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {showHidden && (
                <ul className="space-y-1">
                  {hiddenList.map(name => (
                    <li key={name} className="flex min-h-11 items-center gap-3 px-1">
                      <span className="min-w-0 flex-1 truncate text-sm text-gray-500 dark:text-gray-400">{name}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Show ${name}`}
                        className="tap-target h-9 rounded-full px-4"
                        onClick={() => show(name)}
                      >
                        Show
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

        </div>
        {showTour && (
          <ModalTour
            steps={TEMPLATE_STEPS}
            onDone={() => {
              markTemplateTourSeen();
              setShowTour(false);
            }}
          />
        )}
        </div>
      </DialogContent>
      <AlertDialog
        open={pendingDeleteId !== null}
        onOpenChange={o => !o && setPendingDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Workout</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this workout?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 bg-none text-white shadow-none hover:bg-red-700"
              onClick={() => {
                if (pendingDeleteId !== null) {
                  onDeleteTemplate(pendingDeleteId);
                  setPendingDeleteId(null);
                }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

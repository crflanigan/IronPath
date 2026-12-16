import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { localWorkoutStorage, CustomWorkoutTemplate } from '@/lib/storage';
import { defaultWorkoutCycle } from '@/lib/workout-data';

interface AutoScheduleModalProps {
  open: boolean;
  onClose: () => void;
  customTemplates?: CustomWorkoutTemplate[];
}

/** "A", "A and B", "A, B and C". */
function listNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Which workouts the calendar rotates through. That, and only that.
 *
 * Unticking a built-in workout used to end in a second question: "would you
 * also like to hide it from the Create/Edit Custom Workout menu?", with a
 * "Don't show again" box and three buttons. That was the only way to hide one,
 * so hiding was found by accident or not at all. Hiding now lives where the
 * workouts do, on the ⋮ beside each one in the workout list, and this dialog
 * just saves what is ticked.
 *
 * A hidden workout is never scheduled, so it is not offered here; a line says
 * which are hidden and where to bring them back. Its tick is kept as it was,
 * so showing it again restores its place in the rotation.
 */
export function AutoScheduleModal({ open, onClose, customTemplates }: AutoScheduleModalProps) {
  const presetNames = useMemo(
    () => Array.from(new Set(defaultWorkoutCycle)),
    []
  );
  const [templates, setTemplates] = useState<CustomWorkoutTemplate[]>(
    customTemplates ?? []
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<string[]>([]);
  const [warning, setWarning] = useState(false);
  /** Hidden workouts that were in the rotation, kept there on save. */
  const keptWhileHidden = useRef<string[]>([]);

  useEffect(() => {
    if (customTemplates) {
      setTemplates(customTemplates);
    }
  }, [customTemplates]);

  useEffect(() => {
    if (open && !customTemplates) {
      localWorkoutStorage.getCustomTemplates().then(setTemplates);
    }
  }, [open, customTemplates]);

  useEffect(() => {
    if (open) {
      const stored = localWorkoutStorage.getAutoScheduleWorkouts();
      // Nothing stored means never customised: every built-in workout, and
      // the custom ones marked for the rotation when they were made.
      const initial =
        stored.length === 0
          ? [...presetNames, ...templates.filter(t => t.includeInAutoSchedule).map(t => t.name)]
          : stored;

      const hiddenMap = localWorkoutStorage.getHiddenPresets();
      const hiddenNames = presetNames.filter(name => hiddenMap[name]);
      keptWhileHidden.current = initial.filter(name => hiddenMap[name]);
      setHidden(hiddenNames);
      setSelected(new Set(initial.filter(name => !hiddenMap[name])));
      setWarning(false);
    }
  }, [open, templates, presetNames]);

  const toggle = (name: string) => {
    const next = new Set(selected);
    if (next.has(name)) {
      if (next.size === 1) {
        setWarning(true);
        return;
      }
      next.delete(name);
    } else {
      next.add(name);
      setWarning(false);
    }
    setSelected(next);
  };

  const handleSave = () => {
    if (selected.size === 0) return;
    localWorkoutStorage.saveAutoScheduleWorkouts([...Array.from(selected), ...keptWhileHidden.current]);
    onClose();
  };

  const shownPresets = presetNames.filter(name => !hidden.includes(name));

  const row = (key: string | number, name: string) => (
    <label
      key={key}
      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-1 text-sm font-medium text-gray-900 dark:text-gray-100"
    >
      <Checkbox aria-label={name} checked={selected.has(name)} onCheckedChange={() => toggle(name)} />
      <span>{name}</span>
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={isOpen => !isOpen && onClose()}>
      <DialogContent className="space-y-4">
        <DialogHeader className="text-left">
          <DialogTitle>Customize Auto-Schedule</DialogTitle>
          <DialogDescription>
            Tick the workouts the calendar rotates through.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-4 overflow-y-auto">
          {shownPresets.length > 0 && (
            <section aria-label="Built-in workouts">
              <div className="eyebrow mb-1 px-1">Built-in</div>
              {shownPresets.map(name => row(name, name))}
            </section>
          )}
          {templates.length > 0 && (
            <section aria-label="Custom workouts">
              <div className="eyebrow mb-1 px-1">Custom</div>
              {templates.map(t => row(t.id, t.name))}
            </section>
          )}
          {hidden.length > 0 && (
            <p data-testid="hidden-note" className="px-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              {listNames(hidden)} {hidden.length === 1 ? 'is' : 'are'} hidden, so not scheduled.
              Show {hidden.length === 1 ? 'it' : 'them'} again from Custom Workout, under Hidden.
            </p>
          )}
        </div>
        {warning && (
          <p className="text-sm text-red-600 dark:text-red-400">Keep at least one workout in the rotation.</p>
        )}
        <Button onClick={handleSave} disabled={selected.size === 0} className="w-full">
          Save
        </Button>
      </DialogContent>
    </Dialog>
  );
}

import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { exerciseImageSlug, hasLoop, photoSrc } from '@/lib/exercise-images';
import { ExerciseLoop } from './ExerciseLoop';

interface ExerciseImageDialogProps {
  exerciseName: string;
  /** Set for a user-added exercise that borrowed one of the bundled pictures. */
  imageSlug?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ExerciseImageDialog({
  exerciseName,
  imageSlug,
  open,
  onOpenChange
}: ExerciseImageDialogProps) {
  const [failedToLoad, setFailedToLoad] = useState(false);

  useEffect(() => {
    setFailedToLoad(false);
  }, [exerciseName, imageSlug]);

  // Callers only offer the preview when a picture exists, so this is a
  // belt-and-braces fallback rather than the common case it used to be.
  const slug = exerciseImageSlug(exerciseName, imageSlug);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0 max-w-md">
        {/* Same inset as every other dialog's title, so it sits level with
            the close button and starts where their titles start. */}
        <DialogHeader className="px-6 pb-0 pt-6 text-left">
          <DialogTitle>{exerciseName}</DialogTitle>
        </DialogHeader>
        {failedToLoad || slug === null ? (
          <img
            src="/exercise-images/placeholder.svg"
            alt=""
            className="w-full h-auto object-contain p-6"
          />
        ) : hasLoop(slug) ? (
          <ExerciseLoop
            slug={slug}
            exerciseName={exerciseName}
            onError={() => setFailedToLoad(true)}
          />
        ) : (
          <img
            src={photoSrc(slug)}
            alt={`Reference photo for ${exerciseName}`}
            onError={() => setFailedToLoad(true)}
            className="h-auto w-full rounded-b-2xl object-contain"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

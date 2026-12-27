import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { loopSrc, stillSrc } from '@/lib/exercise-images';
import { useThemeContext } from './theme-provider';

interface ExerciseLoopProps {
  slug: string;
  exerciseName: string;
  onError: () => void;
}

/**
 * A figure doing the exercise, over and over. Tap to stop it, tap to start it.
 *
 * The still is always there underneath, and the video only covers it once it
 * is really playing. An iPhone in Low Power Mode refuses to start a video by
 * itself, and a phone may be asked for one it does not have; either way there
 * is a picture, not an empty box. The two match: the loop starts on the pose
 * the still shows.
 */
export function ExerciseLoop({ slug, exerciseName, onError }: ExerciseLoopProps) {
  const { theme } = useThemeContext();
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // Someone who has asked their phone for less motion starts it themselves.
  const [calm] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const file = loopSrc(slug, theme);

  /*
   * Fetched whole, then played from memory. An iPhone asks for a video in
   * pieces and expects pieces back, and the service worker answers from its
   * cache with the whole file. Given a plain `src`, a loop could work online
   * and show nothing in a gym with no signal.
   */
  useEffect(() => {
    const request = new AbortController();
    let url: string | null = null;
    fetch(file, { signal: request.signal })
      .then(response => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
      .then(blob => {
        if (request.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => {
        // The still is showing, which is all there is to fall back to.
      });
    return () => {
      request.abort();
      if (url) URL.revokeObjectURL(url);
      setSrc(null);
      setStarted(false);
      setPlaying(false);
      setBlocked(false);
    };
  }, [file]);

  const play = () => {
    video.current?.play().catch((error: unknown) => {
      // Closing the dialog interrupts play() as well; only a refusal counts.
      if (error instanceof DOMException && error.name === 'NotAllowedError') setBlocked(true);
    });
  };

  useEffect(() => {
    if (src && !calm) play();
  }, [src, calm]);

  const waiting = src !== null && !playing && (started || blocked || calm);

  return (
    <button
      type="button"
      disabled={src === null}
      onClick={() => (playing ? video.current?.pause() : play())}
      aria-label={playing ? `Pause ${exerciseName}` : `Play ${exerciseName}`}
      className="relative block w-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring rounded-b-2xl"
    >
      <img
        src={stillSrc(slug, theme)}
        alt={`How to do ${exerciseName}`}
        onError={onError}
        className="h-auto w-full"
      />
      {src && (
        <video
          ref={video}
          src={src}
          muted
          loop
          playsInline
          disablePictureInPicture
          disableRemotePlayback
          tabIndex={-1}
          aria-hidden="true"
          onPlaying={() => {
            setStarted(true);
            setPlaying(true);
            setBlocked(false);
          }}
          onPause={() => setPlaying(false)}
          className={cn('absolute inset-0 h-full w-full', !started && 'opacity-0')}
        />
      )}
      {waiting && (
        <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-900/70 text-white">
            <Play className="ml-1 h-6 w-6" fill="currentColor" />
          </span>
        </span>
      )}
    </button>
  );
}

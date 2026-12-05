import { ChevronDown, ChevronUp, Link2, Unlink } from 'lucide-react';
import { cn } from '@/lib/utils';
import { joinWithNext, moveBlock, splitBlock, type Blocks } from '@/lib/supersets';

/**
 * The workout being built, in order, and where supersets are made.
 *
 * The builder lists exercises by muscle, but a workout is done in an order,
 * and that order used to be invisible: it was whatever order things were
 * ticked in, and the only way to move one was to untick it and tick it again,
 * which sent it to the end.
 *
 * Each row moves up and down. Between any two, "Superset" joins them, so
 * they are done back and forth; joining a third makes a tri-set. A superset
 * moves as one and splits back into single exercises where it stands. See
 * `lib/supersets` for why it is blocks rather than links between rows.
 */
export function WorkoutOrder({ blocks, onChange }: { blocks: Blocks; onChange: (next: Blocks) => void }) {
  const hasSuperset = blocks.some(block => block.length > 1);
  const places = layout(blocks);

  return (
    <div className="space-y-1.5" data-testid="workout-order">
      {!hasSuperset && blocks.length > 1 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          In order. To do two back to back, tap Superset between them.
        </p>
      )}
      <ol aria-label="Exercises in order">
        {blocks.map((block, index) => {
          const { first, label } = places[index];
          const move = (direction: -1 | 1) => onChange(moveBlock(blocks, index, direction));
          const what = label ? `superset ${label}` : block[0];

          return (
            <li key={block.join('\u0000')}>
              {index > 0 && (
                <JoinButton
                  before={blocks[index - 1][blocks[index - 1].length - 1]}
                  after={block[0]}
                  onJoin={() => onChange(joinWithNext(blocks, index - 1))}
                />
              )}
              <div
                className={cn(
                  'rounded-xl',
                  label
                    ? 'border border-primary/30 bg-primary/[0.06] py-1'
                    : 'bg-gray-50 dark:bg-white/[0.04]',
                )}
                data-testid={label ? 'order-superset' : 'order-single'}
              >
                {label ? (
                  <>
                    <div className="flex items-center gap-1 pl-3 pr-1">
                      <span className="eyebrow flex-1 !text-primary">Superset {label}</span>
                      <button
                        type="button"
                        onClick={() => onChange(splitBlock(blocks, index))}
                        aria-label={`Split superset ${label}`}
                        className="flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-primary active:scale-95 hover:bg-primary/10"
                      >
                        <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                        Split
                      </button>
                      <MoveButtons what={what} index={index} count={blocks.length} onMove={move} />
                    </div>
                    <ol>
                      {block.map((name, k) => (
                        <li key={name} className="flex items-center gap-2 px-3 py-1.5">
                          <Position n={first + k} />
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">
                            {name}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <div className="flex items-center gap-2 py-1 pl-3 pr-1">
                    <Position n={first} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">
                      {block[0]}
                    </span>
                    <MoveButtons what={what} index={index} count={blocks.length} onMove={move} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Each block's first position in the workout, and its superset number if it is one. */
function layout(blocks: Blocks): { first: number; label?: number }[] {
  const places: { first: number; label?: number }[] = [];
  let first = 1;
  let supersets = 0;
  for (const block of blocks) {
    places.push({ first, label: block.length > 1 ? ++supersets : undefined });
    first += block.length;
  }
  return places;
}

function Position({ n }: { n: number }) {
  return <span className="nums w-5 shrink-0 text-right text-xs font-semibold text-gray-400">{n}</span>;
}

function MoveButtons({
  what,
  index,
  count,
  onMove,
}: {
  what: string;
  index: number;
  count: number;
  onMove: (direction: -1 | 1) => void;
}) {
  const base =
    'flex h-8 w-8 items-center justify-center rounded-full text-gray-500 active:scale-90 hover:bg-gray-200/70 disabled:pointer-events-none disabled:opacity-25 dark:text-gray-400 dark:hover:bg-white/10';
  return (
    <span className="flex shrink-0">
      <button type="button" className={base} aria-label={`Move ${what} up`} disabled={index === 0} onClick={() => onMove(-1)}>
        <ChevronUp className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={base}
        aria-label={`Move ${what} down`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </button>
    </span>
  );
}

/**
 * Sits in the gap between two rows. Quiet, so a list of single exercises
 * still reads as a list, and the hit area reaches into the gap above and
 * below so it is easy to tap without being big.
 */
function JoinButton({ before, after, onJoin }: { before: string; after: string; onJoin: () => void }) {
  return (
    <div className="flex justify-center py-0.5">
      <button
        type="button"
        onClick={onJoin}
        aria-label={`Superset ${before} with ${after}`}
        className="relative flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-semibold text-gray-500 after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] hover:bg-primary/10 hover:text-primary active:scale-95 dark:text-gray-400"
      >
        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        Superset
      </button>
    </div>
  );
}

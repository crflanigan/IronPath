let asked = false;

/**
 * Ask the browser not to clear IronPath's storage when the device runs low.
 *
 * Storage is "best effort" by default: the browser may evict it without
 * telling anyone, and here it is the only copy of someone's training. Safari
 * and Chromium decide silently. Firefox asks the person, so this is called
 * from a tap, and once per visit.
 */
export async function requestPersistentStorage(): Promise<void> {
  if (asked) return;
  asked = true;
  try {
    if (await navigator.storage?.persisted?.()) return;
    await navigator.storage?.persist?.();
  } catch {
    // Not offered here. Nothing else depends on it.
  }
}

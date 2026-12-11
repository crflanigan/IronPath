/**
 * The element the app scrolls in.
 *
 * The document itself never scrolls. Every page scrolls inside this element,
 * and the header, the tab bar and the rest timer sit in a frame around it that
 * does not move, instead of being pinned to the screen with `position: fixed`.
 *
 * Why: in an iPhone home-screen app (iOS 26 on), once the keyboard has opened
 * and closed, WebKit positions fixed elements against a viewport that is no
 * longer where the screen is (WebKit bug 297779). The tab bar floated halfway
 * up the workout page and drifted as it scrolled, and the sticky header went
 * off the top. It lasts until the app is closed and reopened, so one weight
 * typed in a workout broke every page after it. A frame that never scrolls
 * gives the bug nothing to act on.
 */
export const APP_SCROLL_ID = 'app-scroll';

/** The app's shell: the non-scrolling frame the bars are positioned in. */
export const APP_SHELL_ID = 'app-shell';

/** The scrolling element, or the document's when the shell is not mounted. */
export function appScroller(): HTMLElement {
  return (
    document.getElementById(APP_SCROLL_ID) ??
    (document.scrollingElement as HTMLElement | null) ??
    document.documentElement
  );
}

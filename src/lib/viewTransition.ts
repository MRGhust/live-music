'use client';

type RouterLike = {
  push: (href: string) => void;
};

/**
 * Navigates between Lobby and Room using the View Transitions API when available
 * and reduced-motion is off, letting room album covers morph smoothly into the stage.
 */
export function pushWithTransition(router: RouterLike, href: string): void {
  if (typeof document === 'undefined') {
    router.push(href);
    return;
  }

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };

  if (reduced || typeof doc.startViewTransition !== 'function') {
    router.push(href);
    return;
  }

  try {
    doc.startViewTransition(() => {
      router.push(href);
    });
  } catch {
    router.push(href);
  }
}

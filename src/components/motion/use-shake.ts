"use client";

import * as React from "react";

const SHAKE_CLASS = "vn-shake-run";

/**
 * Imperative micro-shake (`vn-shake`, 320ms, transform-only) for failed
 * sign-in / OTP / 2FA attempts. Toggling a class (with a forced reflow to
 * restart) avoids remounting the form, so typed values and focus survive.
 * The keyframe only runs under `prefers-reduced-motion: no-preference`.
 */
export function useShake<T extends HTMLElement>() {
  const ref = React.useRef<T>(null);

  const shake = React.useCallback(() => {
    const node = ref.current;
    if (!node) {
      return;
    }
    node.classList.remove(SHAKE_CLASS);
    void node.offsetWidth;
    node.classList.add(SHAKE_CLASS);
  }, []);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) {
      return;
    }
    const handleAnimationEnd = (event: AnimationEvent) => {
      if (event.target === node && event.animationName === "vn-shake") {
        node.classList.remove(SHAKE_CLASS);
      }
    };
    node.addEventListener("animationend", handleAnimationEnd);
    return () => node.removeEventListener("animationend", handleAnimationEnd);
  }, []);

  return [ref, shake] as const;
}

import * as React from "react";

/**
 * Re-mounts on every navigation, so `vn-page-enter` replays per route.
 * The animation only exists inside `prefers-reduced-motion: no-preference`
 * and uses `backwards` fill: the resting state is always fully visible,
 * so the page can never get stuck at opacity 0.
 */
export default function Template({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="vn-page-enter">{children}</div>;
}

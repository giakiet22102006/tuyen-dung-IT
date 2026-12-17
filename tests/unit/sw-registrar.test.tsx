import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServiceWorkerRegistrar } from "@/components/pwa/sw-registrar";

describe("ServiceWorkerRegistrar", () => {
  const originalServiceWorker = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalServiceWorker) {
      Object.defineProperty(navigator, "serviceWorker", originalServiceWorker);
    } else {
      Reflect.deleteProperty(navigator, "serviceWorker");
    }
  });

  it("registers /sw.js with root scope and updateViaCache none when supported", () => {
    const registerMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register: registerMock },
    });

    const { container } = render(<ServiceWorkerRegistrar />);

    expect(container.firstChild).toBeNull();
    expect(registerMock).toHaveBeenCalledTimes(1);
    expect(registerMock).toHaveBeenCalledWith("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
  });

  it("silently ignores registration rejections (e.g. non-HTTPS local dev)", async () => {
    const registerMock = vi.fn().mockRejectedValue(new Error("Insecure context"));
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register: registerMock },
    });

    expect(() => render(<ServiceWorkerRegistrar />)).not.toThrow();
    await Promise.resolve();
    expect(registerMock).toHaveBeenCalledTimes(1);
  });
});

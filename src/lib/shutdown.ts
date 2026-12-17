const SHUTDOWN_POOL_TIMEOUT_MS = 5_000;

interface GlobalDbContainer {
  __vnItjobsDb?: {
    pgPool?: {
      end: () => Promise<void>;
    };
  };
}

let shutdownHooksRegistered = false;

async function closePoolWithTimeout(pool: { end: () => Promise<void> }): Promise<void> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const endPromise = pool.end();
  endPromise.catch(() => undefined);

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`PostgreSQL pool close timed out after ${SHUTDOWN_POOL_TIMEOUT_MS}ms`));
    }, SHUTDOWN_POOL_TIMEOUT_MS);
  });

  try {
    await Promise.race([endPromise, timeoutPromise]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

export function registerGracefulShutdown(): void {
  if (shutdownHooksRegistered) {
    return;
  }
  shutdownHooksRegistered = true;

  const gracefulShutdown = async (): Promise<void> => {
    const pgPool = (globalThis as typeof globalThis & GlobalDbContainer).__vnItjobsDb?.pgPool;
    if (pgPool) {
      await closePoolWithTimeout(pgPool).catch((error: unknown) => {
        console.warn("[shutdown] Failed to close PostgreSQL pool cleanly:", error);
      });
    }
    process.exit(0);
  };

  process.once("SIGTERM", () => {
    void gracefulShutdown();
  });
  process.once("SIGINT", () => {
    void gracefulShutdown();
  });
}

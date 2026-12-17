interface GlobalDbContainer {
  __vnItjobsDb?: {
    pgClient?: {
      end: (options?: { timeout?: number }) => Promise<void>;
    };
  };
}

let shutdownHooksRegistered = false;

export function registerGracefulShutdown(): void {
  if (shutdownHooksRegistered) {
    return;
  }
  shutdownHooksRegistered = true;

  const gracefulShutdown = async (): Promise<void> => {
    const pgClient = (globalThis as typeof globalThis & GlobalDbContainer).__vnItjobsDb?.pgClient;
    if (pgClient) {
      await pgClient.end({ timeout: 5 }).catch((error: unknown) => {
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

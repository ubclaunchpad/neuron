type Handler = (event: PopStateEvent) => void;

let activeGuard: Handler | undefined;

export function handleGuardedPopState(event: PopStateEvent) {
  activeGuard?.(event);
}

export function registerNavigationGuard(handler: Handler) {
  activeGuard = handler;
  return () => {
    if (activeGuard === handler) activeGuard = undefined;
  };
}

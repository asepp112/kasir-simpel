export function isViteWebSocketRejection(
  reason: unknown,
  filename?: string,
): boolean {
  let message = '';
  let stack = '';

  if (typeof reason === 'string') {
    message = reason;
  } else if (reason && typeof reason === 'object') {
    const record = reason as {
      message?: unknown;
      type?: unknown;
      stack?: unknown;
    };
    if (typeof record.message === 'string') {
      message = record.message;
    } else if (typeof record.type === 'string') {
      message = record.type;
    }
    if (typeof record.stack === 'string') {
      stack = record.stack;
    }
  }

  const combined = `${message} ${stack} ${filename || ''}`.toLowerCase();
  const isKnownViteWsMessage =
    combined.includes('websocket closed without opened') ||
    combined.includes('failed to connect to websocket');

  const isFromViteClient =
    combined.includes('@vite/client') ||
    combined.includes('vite-hmr') ||
    combined.includes('setupwebsocket');

  return (
    isKnownViteWsMessage ||
    (isFromViteClient && combined.includes('websocket'))
  );
}

let guardInstalled = false;

export function installVitePreviewErrorGuard(
  targetWindow: Window | undefined = typeof window !== 'undefined'
    ? window
    : undefined,
): () => void {
  const flaggedWindow = targetWindow as
    | (Window & { __kasirSimpelViteGuard?: boolean })
    | undefined;
  if (!flaggedWindow || guardInstalled || flaggedWindow.__kasirSimpelViteGuard) {
    return () => undefined;
  }
  guardInstalled = true;
  flaggedWindow.__kasirSimpelViteGuard = true;

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (isViteWebSocketRejection(event.reason)) {
      event.preventDefault();
    }
  };

  const onWindowError = (event: ErrorEvent) => {
    if (
      isViteWebSocketRejection(event.error ?? event.message, event.filename)
    ) {
      event.preventDefault();
    }
  };

  flaggedWindow.addEventListener('unhandledrejection', onUnhandledRejection);
  flaggedWindow.addEventListener('error', onWindowError);

  return () => {
    guardInstalled = false;
    flaggedWindow.removeEventListener('unhandledrejection', onUnhandledRejection);
    flaggedWindow.removeEventListener('error', onWindowError);
  };
}

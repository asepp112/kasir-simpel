export function isViteWebSocketRejection(
  reason: unknown,
  filename?: string,
): boolean {
  let message = '';
  let stack = '';
  let targetUrl = '';
  let isWebSocketTarget = false;

  if (typeof reason === 'string') {
    message = reason;
  } else if (reason && typeof reason === 'object') {
    const record = reason as {
      message?: unknown;
      type?: unknown;
      stack?: unknown;
      cause?: unknown;
      target?: unknown;
      currentTarget?: unknown;
    };
    if (typeof record.message === 'string') {
      message = record.message;
    } else if (typeof record.type === 'string') {
      message = record.type;
    }
    if (typeof record.stack === 'string') {
      stack = record.stack;
    }
    if (record.cause && typeof record.cause === 'object') {
      const causeRecord = record.cause as { message?: unknown; stack?: unknown };
      if (typeof causeRecord.message === 'string') {
        message += ` ${causeRecord.message}`;
      }
      if (typeof causeRecord.stack === 'string') {
        stack += ` ${causeRecord.stack}`;
      }
    }
    const target = (record.target ?? record.currentTarget) as
      | { url?: unknown; constructor?: { name?: string } }
      | undefined;
    if (target && typeof target === 'object') {
      if (typeof target.url === 'string') {
        targetUrl = target.url;
      }
      if (target.constructor?.name === 'WebSocket') {
        isWebSocketTarget = true;
      }
    }
  }

  const combined =
    `${message} ${stack} ${filename || ''} ${targetUrl}`.toLowerCase();

  const isKnownViteWsMessage =
    combined.includes('websocket closed without opened') ||
    combined.includes('failed to connect to websocket') ||
    combined.includes('[vite] server connection lost') ||
    combined.includes('server connection lost. polling for restart') ||
    combined.includes('vite-hmr');

  const isFromViteClient =
    combined.includes('@vite/client') ||
    combined.includes('vite/dist/client') ||
    combined.includes('vite-hmr') ||
    combined.includes('setupwebsocket');

  if (isKnownViteWsMessage) {
    return true;
  }

  if (
    isFromViteClient &&
    (combined.includes('websocket') ||
      combined.includes('connection') ||
      combined.includes('failed to fetch') ||
      combined.includes('networkerror') ||
      combined.includes('ping'))
  ) {
    return true;
  }

  if (
    isWebSocketTarget &&
    (combined.includes('vite') ||
      combined.includes('hmr') ||
      combined.includes('token='))
  ) {
    return true;
  }

  return false;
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
  if (
    !flaggedWindow ||
    guardInstalled ||
    flaggedWindow.__kasirSimpelViteGuard
  ) {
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
    flaggedWindow.__kasirSimpelViteGuard = false;
    flaggedWindow.removeEventListener(
      'unhandledrejection',
      onUnhandledRejection,
    );
    flaggedWindow.removeEventListener('error', onWindowError);
  };
}

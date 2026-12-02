export type PrintTarget = 'receipt' | 'kitchen' | 'omzet';

export function triggerPrintTarget(target: PrintTarget): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  document.body.dataset.printTarget = target;
  const cleanup = () => {
    delete document.body.dataset.printTarget;
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  window.setTimeout(cleanup, 1500);
}

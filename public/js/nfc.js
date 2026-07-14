// Thin wrapper around the Web NFC API (Chrome on Android only, must be served
// over HTTPS). Everything else in the app falls back to a manual "hold to
// unlock" ritual when this isn't available, so the app stays usable on
// desktop and iOS Safari too.

export function isWebNfcSupported() {
  return typeof window !== 'undefined' && 'NDEFReader' in window;
}

// Resolves with { serialNumber } on the first tag read, or rejects on error
// / abort. Pass an AbortController's signal to let the caller cancel a scan.
export function scanForTag({ signal } = {}) {
  if (!isWebNfcSupported()) {
    return Promise.reject(new Error('Web NFC is not supported in this browser'));
  }
  const reader = new window.NDEFReader();
  return reader.scan({ signal }).then(
    () =>
      new Promise((resolve, reject) => {
        reader.onreading = (event) => resolve({ serialNumber: event.serialNumber });
        reader.onreadingerror = () => reject(new Error('Failed to read the NFC tag. Try again.'));
        if (signal) {
          signal.addEventListener('abort', () =>
            reject(new DOMException('Scan cancelled', 'AbortError'))
          );
        }
      })
  );
}

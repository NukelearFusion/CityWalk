// Leaflet 1.9.4 stylesheet and images are served locally from public/leaflet.
// This also works when Metro drops a dependency's CSS side-effect import.
let pending: Promise<void> | undefined;
export function ensureLeafletStyles(): Promise<void> {
  if (pending) return pending;
  pending = new Promise<void>((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/leaflet/leaflet.css';
    link.onload = () => resolve();
    link.onerror = () => {
      pending = undefined;
      link.remove();
      reject(new Error('Map stylesheet failed to load'));
    };
    document.head.appendChild(link);
  });
  return pending;
}

import React, { useEffect, useState } from 'react';

/**
 * Shows a non-blocking banner when a new service worker version is available.
 * Dispatched by sw.js via window.dispatchEvent(new CustomEvent('sw-update-available')).
 */
const UpdateBanner = () => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const handler = () => setShow(true);
    window.addEventListener('sw-update-available', handler);
    return () => window.removeEventListener('sw-update-available', handler);
  }, []);

  if (!show) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-3 bg-[#030504] border border-[#25d958]/40 text-white text-sm font-semibold px-5 py-3 rounded-xl shadow-2xl shadow-black/50 backdrop-blur-sm"
    >
      <span>🎉 New version available</span>
      <button
        onClick={() => window.location.reload()}
        className="bg-[#25d958] text-black text-xs font-black px-3 py-1 rounded-lg hover:bg-[#20c24f] transition-colors"
      >
        Refresh
      </button>
      <button
        onClick={() => setShow(false)}
        aria-label="Dismiss update notification"
        className="text-slate-400 hover:text-white transition-colors ml-1 text-lg leading-none"
      >
        ×
      </button>
    </div>
  );
};

export default UpdateBanner;

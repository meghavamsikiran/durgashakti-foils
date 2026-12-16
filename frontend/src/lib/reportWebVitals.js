/**
 * Web Vitals reporting — Phase 14
 *
 * Collects CLS, LCP, FCP, INP, TTFB.
 *   Dev:  logs a colour-coded table to the console.
 *   Prod: beacons each metric to REACT_APP_ANALYTICS_ENDPOINT (if set),
 *         then also logs (useful for Lighthouse / DevTools audits).
 *
 * To plug in a real sink (e.g. PostHog, GA4, your own /api/metrics):
 *   REACT_APP_ANALYTICS_ENDPOINT=https://your-host/api/metrics/web-vitals
 */

const ENDPOINT = process.env.REACT_APP_ANALYTICS_ENDPOINT;
const IS_DEV   = process.env.NODE_ENV !== 'production';

// Thresholds from https://web.dev/vitals/ (green / amber / red)
const THRESHOLDS = {
  CLS:  { good: 0.1,   poor: 0.25  },
  LCP:  { good: 2500,  poor: 4000  },
  FCP:  { good: 1800,  poor: 3000  },
  INP:  { good: 200,   poor: 500   },
  TTFB: { good: 800,   poor: 1800  },
};

function rating(name, value) {
  const t = THRESHOLDS[name];
  if (!t) return 'unknown';
  if (value <= t.good) return 'good';
  if (value <= t.poor) return 'needs-improvement';
  return 'poor';
}

function formatValue(name, value) {
  // CLS is unit-less (layout shift score); others are in milliseconds
  return name === 'CLS' ? value.toFixed(4) : `${Math.round(value)} ms`;
}

function consoleReport(metric) {
  const r = rating(metric.name, metric.value);
  const emoji = r === 'good' ? '✅' : r === 'needs-improvement' ? '⚠️' : '❌';
  const style = r === 'good'
    ? 'color:#22c55e;font-weight:bold'
    : r === 'needs-improvement'
      ? 'color:#f59e0b;font-weight:bold'
      : 'color:#ef4444;font-weight:bold';
  // eslint-disable-next-line no-console
  console.log(
    `%c${emoji} Web Vital | ${metric.name.padEnd(4)} | ${formatValue(metric.name, metric.value).padStart(10)} | ${r}`,
    style,
  );
}

function beaconReport(metric) {
  if (!ENDPOINT) return;
  const payload = JSON.stringify({
    name:    metric.name,
    value:   metric.value,
    rating:  rating(metric.name, metric.value),
    id:      metric.id,
    delta:   metric.delta,
    navigationType: metric.navigationType,
    url:     window.location.pathname,
    ts:      Date.now(),
  });

  // sendBeacon is fire-and-forget and survives page unload
  if (navigator.sendBeacon) {
    navigator.sendBeacon(ENDPOINT, new Blob([payload], { type: 'application/json' }));
  } else {
    fetch(ENDPOINT, {
      method: 'POST',
      body: payload,
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
    }).catch(() => {});
  }
}

function handleMetric(metric) {
  if (IS_DEV || !ENDPOINT) consoleReport(metric);
  if (!IS_DEV) beaconReport(metric);
}

export async function reportWebVitals() {
  try {
    const { onCLS, onLCP, onFCP, onINP, onTTFB } = await import('web-vitals');
    onCLS(handleMetric);
    onLCP(handleMetric);
    onFCP(handleMetric);
    onINP(handleMetric);
    onTTFB(handleMetric);
  } catch {
    // web-vitals unavailable (very old browser) — silent no-op
  }
}

'use client';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';

// Invite links carry a secret token in the query string (?invite=…), and other
// pages carry notices or one-time codes there. Report only the path, never the query.
const stripQuery = <T extends { url: string }>(event: T): T => {
  const url = new URL(event.url);
  url.search = '';
  url.hash = '';
  return { ...event, url: url.toString() };
};

/** Vercel Web Analytics + Speed Insights. No cookies; both no-op outside Vercel. */
export function VercelInsights() {
  return (
    <>
      <Analytics beforeSend={stripQuery} />
      <SpeedInsights beforeSend={stripQuery} />
    </>
  );
}

#!/usr/bin/env node
/**
 * What time is it in Makrana?
 *
 * Every deadline in this repo is written in IST — the 22:00–07:00 quiet window
 * (190), the 08:10 seller-settlement cron (031), the UTR window, "aaj" on a
 * customer's screen — but the machine that edits it usually runs in UTC. That
 * mismatch has already produced one wrong weekday in a review. This prints the
 * same instant three ways, so a date in a doc, a migration or a commit message
 * can be checked against one command instead of mental arithmetic.
 *
 *   npm run now            → one line, human
 *   npm run now -- --json  → { utc, ist, istDate, istTime, weekday, offset }
 *
 * No dependency and no network: Node ships full ICU, `Asia/Kolkata` is UTC+5:30
 * with no DST, and the container already carries tzdata. If Intl ever loses the
 * zone (a slim image with no tzdata), the failure names the fix instead of
 * silently printing UTC and calling it IST.
 */
import { fileURLToPath } from 'node:url';

const ZONE = 'Asia/Kolkata';

/** Raised when the runtime cannot resolve Asia/Kolkata, so "IST" would be a lie. */
export class MissingTimezoneError extends Error {}

/**
 * The same instant in UTC and in IST, with the parts a human actually reads.
 *
 * `weekday` and `istDate` are built from `Intl.DateTimeFormat` rather than by
 * adding 5h30m to a Date: an offset is arithmetic, a time zone is a rule, and
 * the rule is what the cron jobs in this repo are written against.
 */
export function istNow(now = new Date()) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      weekday: 'long',
    }).formatToParts(now);
  } catch (err) {
    throw new MissingTimezoneError(
      `this runtime cannot resolve ${ZONE} (${err.message}) — install tzdata (Debian/Ubuntu: apt-get install -y tzdata)`,
    );
  }
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  const istDate = `${get('year')}-${get('month')}-${get('day')}`;
  /* 24:00 is what some ICU builds print for midnight under hour12:false. */
  const hour = get('hour') === '24' ? '00' : get('hour');
  const istTime = `${hour}:${get('minute')}:${get('second')}`;
  return {
    utc: now.toISOString(),
    ist: `${istDate} ${istTime} IST`,
    istDate,
    istTime,
    weekday: get('weekday'),
    offset: '+05:30',
  };
}

/** One line for a terminal: `2026-12-20 10:12:22 IST · Sunday · 04:42:22Z`. */
export function istLine(now = new Date()) {
  const t = istNow(now);
  return `${t.ist} · ${t.weekday} · ${t.utc.slice(11, 19)}Z`;
}

const invokedDirectly =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/^file:\/\//, '');

if (invokedDirectly) {
  try {
    const now = new Date();
    if (process.argv.includes('--json')) {
      console.log(JSON.stringify(istNow(now), null, 2));
    } else {
      console.log(istLine(now));
    }
  } catch (err) {
    console.error(`now: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

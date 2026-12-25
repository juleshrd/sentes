import { addDays } from '#lib/dates.js';
import { sleepHistory } from '#lib/server/history.js';
import { runnerDay } from '#lib/server/runner-day.js';
import { wakeTarget } from '#lib/server/wake.js';

export const load = ({ url }) => ({ ...sleepHistory(url.searchParams), tomorrow: wakeTarget(addDays(runnerDay().date, 1)) });

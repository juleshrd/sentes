import { addDays, today } from '#lib/dates.js';
import { sleepHistory } from '#lib/server/history.js';
import { wakeTarget } from '#lib/server/wake.js';

export const load = ({ url }) => ({ ...sleepHistory(url.searchParams), tomorrow: wakeTarget(addDays(today(), 1)) });

const HOURS_BEHIND_UTC = 3;

/** The day it is for our customers at that moment, as 2027-01-17. */
export function storeDay(moment: Date): string {
  const shifted = new Date(moment.getTime() - HOURS_BEHIND_UTC * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export const SLOT_MINUTES = 30;
export const SLOTS_PER_DAY = (24 * 60) / SLOT_MINUTES;
export const DAYS_PER_WEEK = 7;
export const AVAILABILITY_SLOTS = DAYS_PER_WEEK * SLOTS_PER_DAY;
export const EMPTY_AVAILABILITY = "0".repeat(AVAILABILITY_SLOTS);

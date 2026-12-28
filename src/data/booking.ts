import { defaultHours } from './serviceHours';

/** Four seats per table is an editable initial allocation of the confirmed 48 seats. */
export const bookingConfig = {
  enabled: false,
  timezone: 'Atlantic/Azores',
  terraceBookable: false,
  tables: Array.from({ length: 12 }, (_, index) => ({
    id: `interior-${index + 1}`, name: `Mesa ${index + 1}`, seats: 4,
    active: true, area: 'interior' as const,
  })),
  serviceHours: {
    closedWeekdays: defaultHours.closedDays,
    periods: [
      { start: defaultHours.lunchStart, end: defaultHours.lunchEnd },
      { start: defaultHours.dinnerStart, end: defaultHours.dinnerEnd },
    ],
  },
  durationMinutes: defaultHours.duration,
  confirmationMode: 'manual' as const,
};

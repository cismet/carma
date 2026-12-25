import type { ZonedYearDayTime } from "./calendar";
import { getTemporal } from "./temporal";

// Native Temporal where the browser has it, otherwise the polyfill that
// `ensureTemporal()` loaded (see ./temporal).

const toPlainDate = ({ year, dayOfYear }: ZonedYearDayTime) =>
  getTemporal().PlainDate.from({ year, month: 1, day: 1 }).add({
    days: dayOfYear - 1,
  });

const toZonedDateTime = (value: ZonedYearDayTime) => {
  const date = toPlainDate(value);
  const minutes = Math.round(value.minutes);

  return getTemporal().ZonedDateTime.from(
    {
      timeZone: value.timeZone,
      year: date.year,
      month: date.month,
      day: date.day,
      hour: Math.floor(minutes / 60),
      minute: minutes % 60,
    },
    { disambiguation: "compatible" }
  );
};

export const instantToZonedYearDayTime = (
  instant: Date,
  timeZone: string
): ZonedYearDayTime => {
  const zonedDateTime = getTemporal().Instant.fromEpochMilliseconds(
    instant.getTime()
  ).toZonedDateTimeISO(timeZone);

  return {
    year: zonedDateTime.year,
    dayOfYear: zonedDateTime.dayOfYear,
    minutes: zonedDateTime.hour * 60 + zonedDateTime.minute,
    timeZone: zonedDateTime.timeZoneId,
  };
};

export const zonedYearDayTimeToInstant = (
  value: ZonedYearDayTime
): Date => new Date(toZonedDateTime(value).epochMilliseconds);

export const getZonedUtcOffsetMinutes = (
  value: ZonedYearDayTime
): number => toZonedDateTime(value).offsetNanoseconds / 60_000_000_000;

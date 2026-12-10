'use strict';
/*
 * The sale screen sends its date as the shop's wall clock with no zone:
 * "2026/12/09 10:43 PM". new Date() reads that in the SERVER's zone - UTC on
 * the host - so a 10:43 PM sale in Mexico City was stored as 10:43 PM UTC
 * and then shown six hours early once converted back to the shop's zone.
 *
 * A zoneless string is read in the branch's zone instead. Dates, numbers and
 * strings that carry their own offset (ISO with Z or +hh:mm) are absolute
 * already and pass through unchanged.
 */
const moment = require('moment-timezone');

const FORMATS = [
  'YYYY/MM/DD hh:mm A',
  'YYYY/MM/DD h:mm A',
  'YYYY/MM/DD HH:mm',
  'YYYY/MM/DD',
  'YYYY-MM-DD HH:mm:ss',
  'YYYY-MM-DD HH:mm',
  'YYYY-MM-DDTHH:mm:ss.SSS',
  'YYYY-MM-DDTHH:mm:ss',
  'YYYY-MM-DDTHH:mm',
  'YYYY-MM-DD',
];

module.exports = function shopLocalDate(input, timeZone) {
  if (input == null || input === '') return new Date();
  if (input instanceof Date || typeof input === 'number') return new Date(input);
  const text = String(input).trim();
  const zone = timeZone && moment.tz.zone(timeZone) ? timeZone : null;
  if (!zone || /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) return new Date(text);
  const local = moment.tz(text, FORMATS, true, zone);
  return local.isValid() ? local.toDate() : new Date(text);
};

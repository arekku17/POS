'use strict';

/*
 * How this shop shows money in a PDF, an email or a message: whole, with a
 * comma every three digits. 148630.00 is written 148,630. For text people
 * read only; amounts that are stored or calculated keep their cents.
 * The screens use frontend/static/script/js/core/whole-numbers.js.
 */
const money = (value) => {
  const amount = Number(typeof value === 'string' ? value.replace(/,/g, '') : value) || 0;
  const rounded = Math.sign(amount) * Math.round(Number(Math.abs(amount).toPrecision(12)));
  return (rounded || 0).toLocaleString('en-US');
};

module.exports = { money };

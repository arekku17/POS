'use strict';

/**
 * How many pieces are on a sale: the sum of the line quantities, so two of the
 * same product count as two.
 *
 * The stored number_of_items cannot answer this. The till saves the number of
 * lines there and other flows save the quantity, so it is only the fallback
 * for a sale that carries no lines.
 */
function salePieces(sale) {
  if (!sale || !Array.isArray(sale.items)) return Number(sale?.number_of_items) || 0;
  const pieces = sale.items.reduce(
    (sum, line) => sum + (Number(line?.item_quantity ?? line?.quantity) || 0),
    0
  );
  // Scales report three decimals; drop the floating point noise beyond that.
  return Math.round(pieces * 1000) / 1000;
}

module.exports = { salePieces };

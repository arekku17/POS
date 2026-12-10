'use strict';
/*
 * Who took a sale, and who charged it.
 *
 * A sale already records both. created_by_id is written once, when the sale
 * is first saved - for an order taken on a phone that is the person who took
 * it - and is never touched again. user_id / user_name are rewritten on every
 * save, so on a held order charged at the till they end up naming the
 * cashier. The SELLER is therefore the creator; the CASHIER is the last
 * saver. Sales from before created_by_id existed fall back to user_id.
 *
 * The stored names are login names (username or e-mail). This resolves both
 * ids to the person's display name in one query per batch, scoped to the
 * shop's licence, and falls back to the stored login name for a user who has
 * since been removed.
 */
const { ObjectId } = require('mongodb');

const str = (v) => (v == null ? '' : String(v));
const isId = (v) => /^[a-f0-9]{24}$/i.test(str(v));

function displayName(user) {
  if (!user) return '';
  return (
    str(user.name).trim() ||
    [user.firstname, user.lastname].map(str).filter(Boolean).join(' ').trim() ||
    str(user.username).trim() ||
    str(user.email).trim()
  );
}

/* The seller and cashier ids and stored login names of one sale document. */
function staffOf(doc) {
  const creatorId = str(doc.created_by_id);
  const cashierId = str(doc.user_id);
  return {
    sellerId: isId(creatorId) ? creatorId : isId(cashierId) ? cashierId : '',
    sellerLogin: isId(creatorId) ? str(doc.created_by) : str(doc.user_name || doc.created_by),
    cashierId: isId(cashierId) ? cashierId : '',
    cashierLogin: str(doc.user_name),
  };
}

async function namesById(db, licenseId, ids) {
  const unique = [...new Set(ids.filter(isId))];
  if (!unique.length) return new Map();
  const filter = { _id: { $in: unique.map((id) => new ObjectId(id)) } };
  if (isId(licenseId)) filter.license = new ObjectId(str(licenseId));
  const users = await db
    .collection('users')
    .find(filter, { projection: { name: 1, firstname: 1, lastname: 1, username: 1, email: 1 } })
    .toArray();
  return new Map(users.map((u) => [String(u._id), displayName(u)]));
}

/*
 * Adds seller_id, seller_name and cashier_name to each row. `source` reads the
 * raw sale fields off a row when the row is not the sale document itself.
 * Never throws: a failed lookup leaves the stored login names.
 */
async function attach(db, licenseId, rows, source = (row) => row) {
  const list = (Array.isArray(rows) ? rows : [rows]).filter(Boolean);
  if (!list.length) return rows;
  const staff = list.map((row) => staffOf(source(row) || {}));
  let names = new Map();
  try {
    names = await namesById(
      db,
      licenseId,
      staff.flatMap((s) => [s.sellerId, s.cashierId])
    );
  } catch (error) {
    console.error('sale-staff: could not resolve names:', error.message);
  }
  list.forEach((row, i) => {
    const s = staff[i];
    row.seller_id = s.sellerId;
    row.seller_name = names.get(s.sellerId) || s.sellerLogin || '';
    row.cashier_name = names.get(s.cashierId) || s.cashierLogin || '';
  });
  return rows;
}

module.exports = { attach, staffOf, displayName, namesById };

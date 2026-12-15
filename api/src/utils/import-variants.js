'use strict';

/*
 * VARIANTS FROM THE IMPORT FILE.
 *
 * Owner: "Poder agregar variantes en el Excel, ahorita no se agregan los
 * productos como variantes."
 *
 * A variant is its own item, linked to its family by variant_group_id (the
 * same shape createItemFamily and addFamilyVariants write). The file says so
 * with three optional columns:
 *
 *   variant_parent_name  the product the variant belongs to ("Playera")
 *   variant_axis         what varies ("Talla"); defaults to "Variante"
 *   variant_value        this row's value ("M")
 *
 * The shortest file only needs variant_value: rows that share a name and
 * carry different values become one family named after that name, and each
 * row is saved as "Playera / M", the name the variant screens give it.
 *
 * Rows of one family in the file share one variant_group_id. A family that
 * already exists in the shop (same parent name) is joined rather than
 * duplicated, so a second file can add sizes to the first.
 */

const SEP = ' / ';
const DEFAULT_AXIS = 'Variante';
const MAX_FAMILY = 50;

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());
const key = (v) => clean(v).toLowerCase();

/**
 * Normalise one raw row in place, before the import's duplicate check.
 * A row with none of the three columns is left exactly as it was.
 */
function shapeRow(item) {
  const value = clean(item.variant_value);
  const axis = clean(item.variant_axis);
  let parent = clean(item.variant_parent_name);

  if (!value && !parent && !axis) {
    delete item.variant_value;
    delete item.variant_axis;
    delete item.variant_parent_name;
    return item;
  }

  const name = clean(item.name);
  if (!parent) parent = name;
  item.variant_value = value;
  item.variant_axis = axis;
  item.variant_parent_name = parent;
  if (value && parent && (!name || key(name) === key(parent))) {
    item.name = parent + SEP + value;
  }
  return item;
}

const isVariantRow = (item) =>
  item && (clean(item.variant_value) || clean(item.variant_parent_name)) !== '';

/** Field-level problems with one shaped row, in the shop's words. */
function rowErrors(item) {
  if (!isVariantRow(item)) return [];
  const errors = [];
  if (!clean(item.variant_value)) {
    errors.push('variant_value: falta el valor de la variante (ej. M, Rojo, 500 ml)');
  }
  return errors;
}

/**
 * Work out each variant row's family, against the file and the database.
 *
 * @returns {{errors: Array, byRow: Map}} byRow maps a row to the fields to
 *   write: variant_group_id, variant_axis, variant_value, variant_parent_name.
 */
async function resolveFamilies(rows, ctx) {
  const {
    collection,
    existingByRow,
    rowNumbers,
    branchObjectId,
    licenseObjectId,
    newGroupId,
    searchPattern,
  } = ctx;
  const errors = [];
  const byRow = new Map();

  const groups = new Map();
  for (const item of rows) {
    if (!isVariantRow(item) || !clean(item.variant_value)) continue;
    const k = key(item.variant_parent_name);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(item);
  }

  for (const members of groups.values()) {
    const fail = (item, status) =>
      errors.push({ row: rowNumbers.get(item), name: item.name, status });

    // Values must differ inside the file's own family.
    const seen = new Map();
    let duplicate = false;
    for (const item of members) {
      const v = key(item.variant_value);
      if (seen.has(v)) {
        fail(
          item,
          `La variante "${clean(item.variant_value)}" de "${clean(item.variant_parent_name)}" ` +
            `está repetida (filas ${rowNumbers.get(seen.get(v))} y ${rowNumbers.get(item)}).`
        );
        duplicate = true;
      } else seen.set(v, item);
    }
    if (duplicate) continue;

    // The family this file is talking about, if the shop already has it:
    // first through a row that re-imports a member, then by parent name.
    let groupId = null;
    let family = null;
    for (const item of members) {
      const matched = existingByRow.get(item);
      if (matched && matched.variant_group_id) {
        groupId = matched.variant_group_id;
        family = matched;
        break;
      }
    }
    const parentName = clean(members[0].variant_parent_name);
    if (!groupId && collection && typeof collection.findOne === 'function') {
      family = await collection.findOne({
        variant_parent_name: new RegExp('^' + searchPattern(parentName) + '$', 'i'),
        variant_group_id: { $exists: true, $ne: null },
        license: licenseObjectId,
        $or: [{ 'branch_access.branch_id': branchObjectId }, { branch_id: branchObjectId }],
        is_deleted: { $ne: true },
      });
      if (family && family.variant_group_id) groupId = family.variant_group_id;
      else family = null;
    }

    let existing = [];
    if (groupId && collection && typeof collection.find === 'function') {
      existing =
        (await collection
          .find(
            { variant_group_id: groupId, license: licenseObjectId, is_deleted: { $ne: true } },
            { projection: { _id: 1, variant_value: 1 } }
          )
          .toArray()) || [];
    }
    const mine = new Set(
      members
        .map((item) => existingByRow.get(item))
        .filter(Boolean)
        .map((d) => String(d._id))
    );
    const taken = new Map();
    for (const doc of existing) {
      if (mine.has(String(doc._id))) continue;
      const v = key(doc.variant_value);
      if (v) taken.set(v, doc);
    }
    let clash = false;
    for (const item of members) {
      if (taken.has(key(item.variant_value))) {
        fail(
          item,
          `"${clean(item.variant_parent_name)}" ya tiene la variante "${clean(item.variant_value)}".`
        );
        clash = true;
      }
    }
    if (clash) continue;

    const newcomers = members.filter((item) => !existingByRow.get(item)).length;
    if (existing.length + newcomers > MAX_FAMILY) {
      fail(members[0], `Una familia admite máximo ${MAX_FAMILY} variantes.`);
      continue;
    }

    const axis =
      members.map((item) => clean(item.variant_axis)).find(Boolean) ||
      '' ||
      clean(family && family.variant_axis) ||
      DEFAULT_AXIS;
    const parent = clean(family && family.variant_parent_name) || parentName;
    if (!groupId) groupId = newGroupId();

    for (const item of members) {
      byRow.set(item, {
        variant_group_id: groupId,
        variant_axis: axis,
        variant_value: clean(item.variant_value),
        variant_parent_name: parent,
      });
    }
  }

  return { errors, byRow };
}

module.exports = { shapeRow, rowErrors, resolveFamilies, SEP, DEFAULT_AXIS, MAX_FAMILY };

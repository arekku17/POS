'use strict';

const crypto = require('node:crypto');
const { ObjectId } = require('mongodb');
const Money = require('../utils/currency');
const { quote } = require('./shelf-label-pricing');
const printJobs = require('../repositories/print-job.repository');

const MAX_ENTRY_COPIES = 999;
const MAX_BATCH_LABELS = 2000;
const MAX_MULTIPLIER = 20;

const ALLOWED_PAPERS = new Set(['roll', 'a4']);
const ALLOWED_CODE_KINDS = new Set(['barcode', 'qr', 'none']);
const ALLOWED_QR_SOURCES = new Set(['product', 'custom']);
const ALLOWED_PHOTO_SIDES = new Set(['left', 'right']);
const ALLOWED_ALIGNS = new Set(['left', 'center', 'right']);
const ALLOWED_CODE_POSITIONS = new Set(['inline', 'left', 'right']);
const LOGO_DATA = /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i;
const MAX_LOGO_CHARS = 400000;
const ALLOWED_PRINT_METHODS = new Set(['driver', 'thermal']);
const ALLOWED_CUT_MODES = new Set(['each', 'batch', 'none']);
const ALLOWED_BARCODE_FORMATS = new Set([
  'CODE128',
  'CODE128A',
  'CODE128B',
  'CODE128C',
  'EAN13',
  'EAN8',
  'UPC',
  'CODE39',
  'ITF14',
  'ITF',
  'MSI',
  'MSI10',
  'MSI11',
  'MSI1010',
  'MSI1110',
  'pharmacode',
]);

function fail(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

function asObjectId(value) {
  if (value instanceof ObjectId) return value;
  const s = String(value || '').trim();
  if (!ObjectId.isValid(s)) return null;
  return new ObjectId(s);
}

function numIn(value, fallback, min, max, { integer = false } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    fail(`Value must be between ${min} and ${max}.`);
  }
  return integer ? Math.round(n) : n;
}

function sanitizeFontOptions(raw) {
  if (typeof raw !== 'string') return '';
  const parts = raw
    .split(/\s+/)
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p === 'bold' || p === 'italic');
  return [...new Set(parts)].join(' ');
}

function validateAndNormalizeLayout(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    fail('Invalid shelf label layout.');
  }
  const paper = ALLOWED_PAPERS.has(raw.paper) ? raw.paper : 'roll';
  const width = numIn(raw.width, paper === 'a4' ? 63 : 72, 15, 210);
  const height = numIn(raw.height, 33, 15, 297);
  const margin = numIn(raw.margin, 5, 0, 50);
  const gap = numIn(raw.gap, 2, 0, 50);
  const start = numIn(raw.start, 1, 1, 500, { integer: true });
  const codeKind = ALLOWED_CODE_KINDS.has(raw.codeKind)
    ? raw.codeKind
    : raw.barcode === false
      ? 'none'
      : 'barcode';
  const qrSource = ALLOWED_QR_SOURCES.has(raw.qrSource) ? raw.qrSource : 'product';
  const qrCustom = typeof raw.qrCustom === 'string' ? raw.qrCustom.slice(0, 1000) : '';
  const qrSize = numIn(raw.qrSize, 12, 10, 60);
  const photoSide = ALLOWED_PHOTO_SIDES.has(raw.photoSide) ? raw.photoSide : 'left';
  const photoWidth = numIn(raw.photoWidth, 30, 15, 50);
  const codePosition = ALLOWED_CODE_POSITIONS.has(raw.codePosition) ? raw.codePosition : 'inline';
  const logoData =
    typeof raw.logoData === 'string' &&
    raw.logoData.length <= MAX_LOGO_CHARS &&
    LOGO_DATA.test(raw.logoData)
      ? raw.logoData
      : '';
  const logoSize = numIn(raw.logoSize, 8, 3, 40);
  const address = typeof raw.address === 'string' ? raw.address.slice(0, 500) : '';
  const printMethod = ALLOWED_PRINT_METHODS.has(raw.printMethod) ? raw.printMethod : 'driver';
  const cutMode = ALLOWED_CUT_MODES.has(raw.cutMode) ? raw.cutMode : 'each';

  const d = raw.design && typeof raw.design === 'object' ? raw.design : {};
  const font =
    typeof d.font === 'string' && /^[a-zA-Z ,\-]{1,80}$/.test(d.font.trim())
      ? d.font.trim()
      : 'monospace';
  const align = ALLOWED_ALIGNS.has(d.align) ? d.align : 'center';
  const ink = typeof d.ink === 'string' && /^#[a-f\d]{6}$/i.test(d.ink) ? d.ink : '#000000';
  const background =
    typeof d.background === 'string' && /^#[a-f\d]{6}$/i.test(d.background)
      ? d.background
      : '#ffffff';
  const format = ALLOWED_BARCODE_FORMATS.has(d.format) ? d.format : 'CODE128';
  const fontSize = numIn(d.fontSize, 12, 3, 36);

  return {
    paper,
    width,
    height,
    margin,
    gap,
    start,
    guides: raw.guides === true,
    codeKind,
    qrSource,
    qrCustom,
    qrSize,
    photo: raw.photo === true,
    photoSide,
    photoWidth,
    codePosition,
    showName: raw.showName !== false,
    showPrice: raw.showPrice !== false,
    codeText: raw.codeText === true,
    logo: raw.logo === true && !!logoData,
    logoData,
    logoSize,
    logoPlace: raw.logoPlace === 'code' ? 'code' : 'info',
    barcode: codeKind === 'barcode' && raw.barcode !== false,
    barText: raw.barText !== false,
    shop: raw.shop !== false,
    address,
    date: raw.date === true,
    mrp: raw.mrp === true,
    mfg: raw.mfg === true,
    exp: raw.exp === true,
    printMethod,
    cutMode,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
    design: {
      nameSize: numIn(d.nameSize, Math.round(fontSize * 1.35 * 10) / 10, 3, 96),
      priceSize: numIn(d.priceSize, Math.round(fontSize * 2.6 * 10) / 10, 3, 96),
      shopSize: numIn(d.shopSize, Math.round(fontSize * 0.75 * 10) / 10, 3, 96),
      footSize: numIn(d.footSize, Math.round(fontSize * 0.75 * 10) / 10, 3, 96),
      nameBold: d.nameBold !== false,
      priceBold: d.priceBold !== false,
      shopBold: d.shopBold === true,
      footBold: d.footBold === true,
      font,
      fontSize,
      align,
      ink,
      background,
      format,
      barWidth: numIn(d.barWidth, 1, 0.5, 5),
      barHeight: numIn(d.barHeight, 30, 5, 150),
      barMargin: numIn(d.barMargin, 0, 0, 50),
      textMargin: numIn(d.textMargin, 2, 0, 30),
      top: numIn(d.top, 0, 0, 100),
      bottom: numIn(d.bottom, 0, 0, 100),
      left: numIn(d.left, 0, 0, 100),
      right: numIn(d.right, 0, 0, 100),
      fontOptions: sanitizeFontOptions(d.fontOptions),
    },
  };
}

function buildLabelItem(row, branch, currencyDigits = 2) {
  const quoted = quote(row, branch);
  return {
    _id: String(row._id),
    name: String(row.name || ''),
    barcode_id: String(row.barcode_id || ''),
    sku: String(row.sku || row.itemid || ''),
    item_code: String(row.item_code || ''),
    label_price: quoted.label_price,
    label_currency_digits: quoted.label_currency_digits ?? currencyDigits,
    label_price_error: quoted.label_price_error || null,
    mrp_price: Number(row.mrp_price) || 0,
    items_mfg_date: row.items_mfg_date || '',
    items_expiry_date: row.items_expiry_date || '',
    image: String(row.image || ''),
  };
}

function normalizeMultiplier(value) {
  if (value === undefined || value === null || value === '') return 1;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_MULTIPLIER) return 1;
  return n;
}

function computeCopies(row, { labelsPerUnit = 1, printUntracked = false } = {}) {
  const mult = normalizeMultiplier(labelsPerUnit);
  const tracked = row.track_inventory === true || row.track_inventory === 'true' || row.inventory === true;
  if (tracked) {
    const qty = Number(row.available_quantity ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) return 0;
    return Math.max(1, Math.round(qty * mult));
  }
  return printUntracked ? mult : 0;
}

function splitIntoBatches(entries) {
  const expanded = [];
  for (const entry of entries) {
    let remaining = Math.round(Number(entry.copies) || 0);
    while (remaining > 0) {
      const chunk = Math.min(MAX_ENTRY_COPIES, remaining);
      expanded.push({ item: entry.item, copies: chunk });
      remaining -= chunk;
    }
  }
  const batches = [];
  let current = [];
  let count = 0;
  for (const entry of expanded) {
    if (count + entry.copies > MAX_BATCH_LABELS && current.length > 0) {
      batches.push({ entries: current, totalLabels: count });
      current = [];
      count = 0;
    }
    current.push(entry);
    count += entry.copies;
  }
  if (current.length > 0) batches.push({ entries: current, totalLabels: count });
  return batches;
}

async function getConfig({ db, branchId, licenseId, user }) {
  const bId = asObjectId(branchId);
  const lId = asObjectId(licenseId);
  if (!bId || !lId) fail('Choose a branch first.', 403);
  const branch = await db.collection('branches').findOne({ _id: bId, license: lId });
  if (!branch) fail('Branch not found.', 403);
  const money = Money.policy(branch);
  const canManagePolicy = ['owner', 'admin', 'super_admin'].includes(
    String(user?.usertype || user?.role || '').toLowerCase()
  );
  return {
    branchId: String(branch._id),
    branchName: String(branch.branch_name || ''),
    currencySign: money.currencySymbol || '',
    currencyDigits: money.currencyDigits ?? 2,
    autoPrintLabels: branch.inventory_policy?.autoPrintLabels === true,
    canManagePolicy,
    layout: branch.shelf_label_layout || null,
  };
}

async function saveLayout({ db, branchId, licenseId, layout }) {
  const bId = asObjectId(branchId);
  const lId = asObjectId(licenseId);
  if (!bId || !lId) fail('Choose a branch first.', 403);
  const normalized = validateAndNormalizeLayout(layout);
  await db.collection('branches').updateOne(
    { _id: bId, license: lId },
    {
      $set: {
        shelf_label_layout: normalized,
        updated_date: new Date(),
      },
    }
  );
  return { layout: normalized };
}

async function savePolicy({ db, branchId, licenseId, autoPrintLabels }) {
  const bId = asObjectId(branchId);
  const lId = asObjectId(licenseId);
  if (!bId || !lId) fail('Choose a branch first.', 403);
  if (typeof autoPrintLabels !== 'boolean') fail('autoPrintLabels must be a boolean.', 400);
  await db.collection('branches').updateOne(
    { _id: bId, license: lId },
    {
      $set: {
        'inventory_policy.autoPrintLabels': autoPrintLabels,
        updated_date: new Date(),
      },
    }
  );
  return { autoPrintLabels };
}

async function queueLabelsForItems(
  {
    db,
    branch,
    branchId,
    licenseId,
    items,
    labelsPerUnit = 1,
    actor = '',
    source = 'stock.html',
    ticketKey = '',
    printUntracked = false,
  },
  deps = {}
) {
  const bId = asObjectId(branchId);
  if (!bId || !Array.isArray(items) || !items.length) {
    return { queued: false, totalLabels: 0, jobIds: [] };
  }
  let resolvedBranch = branch;
  if (!resolvedBranch && db) {
    const lId = asObjectId(licenseId);
    resolvedBranch = await db
      .collection('branches')
      .findOne({ _id: bId, ...(lId ? { license: lId } : {}) });
  }
  resolvedBranch = resolvedBranch || {};
  const money = Money.policy(resolvedBranch);
  const digits = money.currencyDigits ?? 2;

  const rawEntries = [];
  for (const row of items) {
    if (!row || !row._id) continue;
    const copies = computeCopies(row, { labelsPerUnit, printUntracked });
    if (copies <= 0) continue;
    const item = buildLabelItem(row, resolvedBranch, digits);
    if (!Number.isFinite(item.label_price)) continue;
    rawEntries.push({ item, copies });
  }
  if (!rawEntries.length) {
    return { queued: false, totalLabels: 0, jobIds: [] };
  }

  const batches = splitIntoBatches(rawEntries);
  const queueFn = deps.queueFn || printJobs.queuePrintJob;
  const Model = deps.Model;
  const dbName = db?.databaseName || '';
  const jobIds = [];
  let totalLabels = 0;

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    const firstName = batch.entries[0]?.item?.name || 'Product';
    const labelSuffix =
      batch.entries.length > 1
        ? ` (+${batch.entries.length - 1})`
        : '';
    const batchTicket = ticketKey
      ? batches.length === 1
        ? ticketKey
        : `${ticketKey}:${i}`
      : '';
    const res = await queueFn(
      {
        branchId: String(bId),
        tillId: null,
        kind: 'shelf_label',
        dbName,
        ticketKey: batchTicket,
        label: `${firstName}${labelSuffix} (${batch.totalLabels})`,
        payload: {
          source,
          createdBy: String(actor || ''),
          branchName: String(resolvedBranch.branch_name || ''),
          currencySign: money.currencySymbol || '',
          currencyDigits: digits,
          entries: batch.entries,
          totalLabels: batch.totalLabels,
          createdAt: new Date().toISOString(),
        },
      },
      Model ? { Model } : undefined
    );
    if (res && res.status && res.data?.id) {
      jobIds.push(res.data.id);
      totalLabels += batch.totalLabels;
    }
  }

  return { queued: jobIds.length > 0, totalLabels, jobIds };
}

function summarizeJob(job) {
  const payload = job?.payload || {};
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  return {
    id: String(job._id),
    label: String(job.label || ''),
    status: String(job.status || ''),
    createdAt: job.created_at || null,
    printedAt: job.printed_at || null,
    claimedBy: String(job.claimed_by || ''),
    attempts: Number(job.attempts) || 0,
    lastError: String(job.last_error || ''),
    totalLabels:
      Number(payload.totalLabels) ||
      entries.reduce((sum, e) => sum + (Number(e.copies) || 0), 0),
    productCount: entries.length,
    source: String(payload.source || ''),
    createdBy: String(payload.createdBy || ''),
  };
}

async function claimJobs({ branchId, stationId = '', limit = 5 }, deps = {}) {
  const bId = asObjectId(branchId);
  if (!bId) return { jobs: [] };
  const claimFn = deps.claimFn || printJobs.claimPrintJobs;
  const out = await claimFn(
    {
      branchId: String(bId),
      tillId: String(stationId || 'label-station').slice(0, 80),
      kind: 'shelf_label',
      limit: Math.max(1, Math.min(10, Number(limit) || 5)),
    },
    deps.Model ? { Model: deps.Model } : undefined
  );
  if (!out || out.status !== true) fail(out?.message || 'Could not read label queue.', 500);
  const jobs = (out.data || []).map((job) => ({
    id: String(job._id),
    label: String(job.label || ''),
    status: String(job.status || ''),
    createdAt: job.created_at || null,
    payload: job.payload || {},
  }));
  return { jobs };
}

async function finishJob({ branchId, jobId, ok = true, error = '' }, deps = {}) {
  const bId = asObjectId(branchId);
  const jId = asObjectId(jobId);
  if (!bId || !jId) fail('Invalid print job.', 400);
  const Model = deps.Model || require('../models/print-job.model');
  const existing = await Model.findOne({ _id: jId, branch_id: bId, kind: 'shelf_label' }).lean();
  if (!existing) fail('Print job not found for this branch.', 404);
  const finishFn = deps.finishFn || printJobs.finishPrintJob;
  const out = await finishFn(String(jId), { ok: ok !== false, error: String(error || '') }, { Model });
  if (!out || out.status !== true) fail(out?.message || 'Could not update print job.', 400);
  return out.data;
}

async function recentJobs({ branchId, limit = 20 }, deps = {}) {
  const bId = asObjectId(branchId);
  if (!bId) return { jobs: [] };
  const Model = deps.Model || require('../models/print-job.model');
  const rows = await Model.find({ branch_id: bId, kind: 'shelf_label' })
    .sort({ created_at: -1 })
    .limit(Math.max(1, Math.min(50, Number(limit) || 20)))
    .lean();
  return { jobs: rows.map(summarizeJob) };
}

async function reprintJob({ db, branchId, jobId, actor = '' }, deps = {}) {
  const bId = asObjectId(branchId);
  const jId = asObjectId(jobId);
  if (!bId || !jId) fail('Invalid print job.', 400);
  const Model = deps.Model || require('../models/print-job.model');
  const existing = await Model.findOne({ _id: jId, branch_id: bId, kind: 'shelf_label' }).lean();
  if (!existing) fail('Print job not found for this branch.', 404);
  const queueFn = deps.queueFn || printJobs.queuePrintJob;
  const res = await queueFn(
    {
      branchId: String(bId),
      tillId: null,
      kind: 'shelf_label',
      dbName: db?.databaseName || '',
      ticketKey: `reprint:${jId}:${crypto.randomUUID()}`,
      label: existing.label || 'Reprint labels',
      payload: {
        ...(existing.payload || {}),
        reprintedBy: String(actor || ''),
        reprintedAt: new Date().toISOString(),
      },
    },
    { Model }
  );
  if (!res || res.status !== true) fail(res?.message || 'Could not requeue print job.', 500);
  return { id: res.data?.id };
}

async function dismissJob({ branchId, jobId }, deps = {}) {
  const bId = asObjectId(branchId);
  const jId = asObjectId(jobId);
  if (!bId || !jId) fail('Invalid print job.', 400);
  const Model = deps.Model || require('../models/print-job.model');
  const existing = await Model.findOne({ _id: jId, branch_id: bId, kind: 'shelf_label' }).lean();
  if (!existing) fail('Print job not found for this branch.', 404);
  await Model.updateOne(
    { _id: jId, branch_id: bId, kind: 'shelf_label' },
    {
      $set: {
        status: 'done',
        printed_at: new Date(),
        last_error: 'Dismissed by operator',
      },
    }
  );
  return { id: String(jId), dismissed: true };
}

module.exports = {
  validateAndNormalizeLayout,
  buildLabelItem,
  computeCopies,
  normalizeMultiplier,
  splitIntoBatches,
  getConfig,
  saveLayout,
  savePolicy,
  queueLabelsForItems,
  claimJobs,
  finishJob,
  recentJobs,
  reprintJob,
  dismissJob,
};

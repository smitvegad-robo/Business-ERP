import type { Bill, BillLineItem, Complaint, ComplaintPartUsed, InventoryItem } from '../types/erp';
import { roundCurrency, SCHEMA_LIMITS } from './billingLogic';

export const MAX_INVENTORY_QUANTITY = 1_000_000;
export const MAX_INVENTORY_PRICE = 1_000_000_000;

export function roundQuantity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Matches a bill line item or part reference to an inventory item by explicit ID first,
 * then exact case-insensitive SKU, then exact case-insensitive item name.
 */
export function matchInventoryItem(
  inventory: InventoryItem[],
  ref: { inventoryItemId?: string; sku?: string; description?: string; itemName?: string }
): InventoryItem | null {
  const byId = ref.inventoryItemId?.trim();
  if (byId) {
    const match = inventory.find((item) => item.id === byId);
    if (match) return match;
  }

  const cleanSku = ref.sku?.trim().toLowerCase();
  if (cleanSku) {
    const skuMatch = inventory.find((item) => item.sku.trim().toLowerCase() === cleanSku);
    if (skuMatch) return skuMatch;
  }

  const cleanName = (ref.itemName || ref.description || '').trim().toLowerCase();
  if (cleanName) {
    const nameMatch = inventory.find((item) => item.name.trim().toLowerCase() === cleanName);
    if (nameMatch) return nameMatch;
  }

  return null;
}

function billConsumesInventory(bill: Pick<Bill, 'status'> | null | undefined): boolean {
  if (!bill) return false;
  return bill.status === 'issued' || bill.status === 'partially_paid' || bill.status === 'paid';
}

function collectBillConsumption(
  bill: Pick<Bill, 'status' | 'items'> | null | undefined,
  inventory: InventoryItem[]
): Map<string, number> {
  const consumed = new Map<string, number>();
  if (!bill || !billConsumesInventory(bill)) return consumed;

  for (const line of bill.items) {
    const qty = Number(line.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const matched = matchInventoryItem(inventory, {
      inventoryItemId: line.inventoryItemId,
      sku: line.sku,
      description: line.description,
    });
    if (!matched) continue;
    consumed.set(matched.id, roundQuantity((consumed.get(matched.id) || 0) + qty));
  }
  return consumed;
}

/**
 * Computes exact inventory stock deltas (newQty - oldQty) when a bill is created, edited,
 * issued from draft, voided, or deleted.
 * Negative delta = deduct from stock; positive delta = restore to stock.
 */
export function computeBillInventoryDeltas(
  prevBill: Pick<Bill, 'status' | 'items'> | null | undefined,
  nextBill: Pick<Bill, 'status' | 'items'> | null | undefined,
  inventory: InventoryItem[]
): Map<string, number> {
  const prevConsumed = collectBillConsumption(prevBill, inventory);
  const nextConsumed = collectBillConsumption(nextBill, inventory);
  const allIds = new Set<string>([...prevConsumed.keys(), ...nextConsumed.keys()]);
  const deltas = new Map<string, number>();

  for (const id of allIds) {
    const oldQty = prevConsumed.get(id) || 0;
    const newQty = nextConsumed.get(id) || 0;
    const delta = roundQuantity(oldQty - newQty);
    if (Math.abs(delta) > 0.0001) {
      deltas.set(id, delta);
    }
  }
  return deltas;
}

function collectComplaintConsumption(
  complaint: Pick<Complaint, 'status' | 'partsUsed'> | null | undefined
): Map<string, number> {
  const consumed = new Map<string, number>();
  if (!complaint || complaint.status !== 'closed' || !Array.isArray(complaint.partsUsed)) {
    return consumed;
  }
  for (const part of complaint.partsUsed) {
    const qty = Number(part.quantity);
    if (!part.itemId || !Number.isFinite(qty) || qty <= 0) continue;
    consumed.set(part.itemId, roundQuantity((consumed.get(part.itemId) || 0) + qty));
  }
  return consumed;
}

/**
 * Computes exact inventory stock deltas when a complaint is closed, updated while closed,
 * reopened, or deleted.
 * Negative delta = deduct from stock; positive delta = restore to stock.
 */
export function computeComplaintInventoryDeltas(
  prevComplaint: Pick<Complaint, 'status' | 'partsUsed'> | null | undefined,
  nextComplaint: Pick<Complaint, 'status' | 'partsUsed'> | null | undefined
): Map<string, number> {
  const prevConsumed = collectComplaintConsumption(prevComplaint);
  const nextConsumed = collectComplaintConsumption(nextComplaint);
  const allIds = new Set<string>([...prevConsumed.keys(), ...nextConsumed.keys()]);
  const deltas = new Map<string, number>();

  for (const id of allIds) {
    const oldQty = prevConsumed.get(id) || 0;
    const newQty = nextConsumed.get(id) || 0;
    const delta = roundQuantity(oldQty - newQty);
    if (Math.abs(delta) > 0.0001) {
      deltas.set(id, delta);
    }
  }
  return deltas;
}

export interface InventoryUpdateResult {
  nextInventory: InventoryItem[];
  changedItems: Array<{
    item: InventoryItem;
    previousQuantity: number;
    nextQuantity: number;
    delta: number;
  }>;
}

/**
 * Applies a map of stock deltas to an inventory array, clamping quantities to [0, MAX_INVENTORY_QUANTITY].
 */
export function applyInventoryDeltas(
  inventory: InventoryItem[],
  deltas: Map<string, number>,
  updatedAtIso: string = new Date().toISOString()
): InventoryUpdateResult {
  if (deltas.size === 0) {
    return { nextInventory: inventory, changedItems: [] };
  }

  const changedItems: InventoryUpdateResult['changedItems'] = [];
  const nextInventory = inventory.map((item) => {
    const delta = deltas.get(item.id);
    if (delta === undefined || Math.abs(delta) <= 0.0001) {
      return item;
    }
    const previousQuantity = roundQuantity(Math.max(0, Number(item.quantity) || 0));
    const nextQuantity = roundQuantity(
      Math.min(MAX_INVENTORY_QUANTITY, Math.max(0, previousQuantity + delta))
    );
    const updatedItem: InventoryItem = {
      ...item,
      quantity: nextQuantity,
      updatedAt: updatedAtIso,
    };
    changedItems.push({
      item: updatedItem,
      previousQuantity,
      nextQuantity,
      delta: roundQuantity(nextQuantity - previousQuantity),
    });
    return updatedItem;
  });

  return { nextInventory, changedItems };
}

/**
 * Scans technician resolution notes (e.g. "Replaced Booster Pump and RO Membrane") to suggest
 * matching inventory items that have not yet been added to partsUsed.
 */
export function detectMentionedInventoryItems(
  workDoneText: string,
  inventory: InventoryItem[],
  alreadySelectedIds: string[] = []
): InventoryItem[] {
  const normalizedText = (workDoneText || '').toLowerCase();
  if (normalizedText.trim().length < 3 || inventory.length === 0) return [];

  const selectedSet = new Set(alreadySelectedIds);
  const stopWords = new Set(['with', 'from', 'unit', 'part', 'pack', 'piece', 'pieces', 'meter', 'pipe', 'filter', 'kit', 'set']);

  const matches: InventoryItem[] = [];
  for (const item of inventory) {
    if (selectedSet.has(item.id)) continue;

    const cleanName = item.name.trim().toLowerCase();
    const cleanSku = item.sku.trim().toLowerCase();

    // Direct full name or SKU mention
    if (cleanName.length >= 3 && normalizedText.includes(cleanName)) {
      matches.push(item);
      continue;
    }
    if (cleanSku.length >= 3 && normalizedText.includes(cleanSku)) {
      matches.push(item);
      continue;
    }

    // Multi-word phrase check: match if at least 2 significant words (or 1 distinctive >=5-char word) appear
    const tokens = cleanName
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !stopWords.has(t));

    if (tokens.length >= 2) {
      const matchedTokens = tokens.filter((token) => normalizedText.includes(token));
      if (matchedTokens.length >= 2) {
        matches.push(item);
      }
    }
  }

  return matches.slice(0, 5);
}

export function normalizeComplaintParts(
  parts: ComplaintPartUsed[],
  inventory: InventoryItem[]
): ComplaintPartUsed[] {
  const merged = new Map<string, ComplaintPartUsed>();

  for (const raw of parts.slice(0, SCHEMA_LIMITS.maxComplaintParts)) {
    const qty = roundQuantity(Math.max(0, Number(raw.quantity) || 0));
    if (qty <= 0 || !raw.itemId) continue;
    const inv = inventory.find((i) => i.id === raw.itemId);
    const existing = merged.get(raw.itemId);
    if (existing) {
      existing.quantity = roundQuantity(existing.quantity + qty);
    } else {
      merged.set(raw.itemId, {
        itemId: raw.itemId.slice(0, 128),
        itemName: (inv?.name || raw.itemName || 'Part').trim().slice(0, SCHEMA_LIMITS.inventoryNameMax),
        sku: (inv?.sku || raw.sku || '').trim().slice(0, SCHEMA_LIMITS.inventorySkuMax),
        quantity: qty,
        unitPrice: roundCurrency(Math.max(0, Number(raw.unitPrice ?? inv?.unitPrice ?? 0) || 0)),
      });
    }
  }

  return Array.from(merged.values());
}

export function computePartsSubtotal(parts: Pick<ComplaintPartUsed, 'quantity' | 'unitPrice'>[]): number {
  return roundCurrency(
    parts.reduce((sum, part) => sum + Math.max(0, Number(part.quantity) || 0) * Math.max(0, Number(part.unitPrice) || 0), 0)
  );
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export function getInventoryStockStatus(
  item: Pick<InventoryItem, 'quantity' | 'lowStockThreshold'>
): StockStatus {
  const qty = Number(item.quantity) || 0;
  const threshold = Math.max(0, Number(item.lowStockThreshold) || 0);
  if (qty <= 0) return 'out_of_stock';
  if (qty <= threshold) return 'low_stock';
  return 'in_stock';
}

export function computeInventorySummary(
  inventory: Pick<InventoryItem, 'quantity' | 'unitPrice' | 'lowStockThreshold'>[]
) {
  let totalUnits = 0;
  let totalValue = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const item of inventory) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    totalUnits = roundQuantity(totalUnits + qty);
    totalValue = roundCurrency(totalValue + qty * price);
    const st = getInventoryStockStatus(item);
    if (st === 'out_of_stock') {
      outOfStockCount += 1;
    } else if (st === 'low_stock') {
      lowStockCount += 1;
    }
  }

  return {
    totalItems: inventory.length,
    totalUnits,
    totalValue,
    lowStockCount,
    outOfStockCount,
    alertCount: lowStockCount + outOfStockCount,
  };
}

export function validateInventoryItemInput(input: {
  name: string;
  sku: string;
  category: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  lowStockThreshold: number;
  notes: string;
}): string | null {
  if (!input.name.trim()) return 'Item name is required.';
  if (input.name.trim().length > SCHEMA_LIMITS.inventoryNameMax) {
    return `Item name must be ${SCHEMA_LIMITS.inventoryNameMax} characters or fewer.`;
  }
  if (input.sku.trim().length > SCHEMA_LIMITS.inventorySkuMax) {
    return `SKU must be ${SCHEMA_LIMITS.inventorySkuMax} characters or fewer.`;
  }
  if (input.category.trim().length > SCHEMA_LIMITS.inventoryCategoryMax) {
    return `Category must be ${SCHEMA_LIMITS.inventoryCategoryMax} characters or fewer.`;
  }
  if (input.unit.trim().length > SCHEMA_LIMITS.inventoryUnitMax) {
    return `Unit must be ${SCHEMA_LIMITS.inventoryUnitMax} characters or fewer.`;
  }
  if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0 || input.unitPrice > MAX_INVENTORY_PRICE) {
    return 'Enter a valid unit price of 0 or greater.';
  }
  if (!Number.isFinite(input.quantity) || input.quantity < 0 || input.quantity > MAX_INVENTORY_QUANTITY) {
    return 'Enter a valid stock quantity of 0 or greater.';
  }
  if (
    !Number.isFinite(input.lowStockThreshold) ||
    input.lowStockThreshold < 0 ||
    input.lowStockThreshold > MAX_INVENTORY_QUANTITY
  ) {
    return 'Low stock alert level must be 0 or greater.';
  }
  if (input.notes.length > SCHEMA_LIMITS.inventoryNotesMax) {
    return `Notes must be ${SCHEMA_LIMITS.inventoryNotesMax} characters or fewer.`;
  }
  return null;
}

/**
 * Ensures bill line items carry inventoryItemId whenever they match an existing catalog item.
 */
export function attachInventoryIdsToBillItems(
  items: BillLineItem[],
  inventory: InventoryItem[]
): BillLineItem[] {
  return items.map((line) => {
    const matched = matchInventoryItem(inventory, {
      inventoryItemId: line.inventoryItemId,
      sku: line.sku,
      description: line.description,
    });
    if (!matched) {
      const { inventoryItemId: _removed, ...rest } = line;
      return rest;
    }
    return {
      ...line,
      inventoryItemId: matched.id,
    };
  });
}

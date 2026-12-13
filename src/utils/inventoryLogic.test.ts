import test from 'node:test';
import assert from 'node:assert/strict';
import type { Bill, Complaint, InventoryItem } from '../types/erp';
import {
  applyInventoryDeltas,
  computeBillInventoryDeltas,
  computeComplaintInventoryDeltas,
  computeInventorySummary,
  computePartsSubtotal,
  detectMentionedInventoryItems,
  matchInventoryItem,
  validateInventoryItemInput,
} from './inventoryLogic';

function makeItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'inv_pump',
    orgId: 'org_1',
    name: 'Booster Pump 75 GPD',
    sku: 'RO-PUMP-75',
    category: 'R.O Division',
    unit: 'pcs',
    unitPrice: 1450,
    quantity: 10,
    lowStockThreshold: 3,
    currency: 'INR',
    notes: '',
    createdBy: 'u1',
    ...overrides,
  };
}

test('matchInventoryItem matches by id, sku, or case-insensitive name', () => {
  const inv = [
    makeItem({ id: 'inv_pump', name: 'Booster Pump 75 GPD', sku: 'RO-PUMP-75' }),
    makeItem({ id: 'inv_mem', name: 'RO Membrane 80 GPD', sku: 'MEM-80G' }),
  ];

  assert.equal(matchInventoryItem(inv, { inventoryItemId: 'inv_mem' })?.id, 'inv_mem');
  assert.equal(matchInventoryItem(inv, { sku: 'ro-pump-75' })?.id, 'inv_pump');
  assert.equal(matchInventoryItem(inv, { description: '  ro membrane 80 gpd ' })?.id, 'inv_mem');
  assert.equal(matchInventoryItem(inv, { description: 'Unlisted service charge' }), null);
});

test('computeBillInventoryDeltas handles draft, issued, edit, void, and delete transitions accurately', () => {
  const inv = [
    makeItem({ id: 'inv_pump', quantity: 10 }),
    makeItem({ id: 'inv_mem', name: 'RO Membrane 80 GPD', sku: 'MEM-80G', quantity: 8 }),
  ];

  const draftBill: Pick<Bill, 'status' | 'items'> = {
    status: 'draft',
    items: [{ id: 'li_1', inventoryItemId: 'inv_pump', sku: 'RO-PUMP-75', description: 'Booster Pump 75 GPD', quantity: 2, unitPrice: 1450, lineTotal: 2900 }],
  };

  // Creating a draft bill should not deduct stock
  assert.equal(computeBillInventoryDeltas(null, draftBill, inv).size, 0);

  // Issuing the draft bill deducts 2 units
  const issuedBill: Pick<Bill, 'status' | 'items'> = { ...draftBill, status: 'issued' };
  const issueDelta = computeBillInventoryDeltas(draftBill, issuedBill, inv);
  assert.equal(issueDelta.get('inv_pump'), -2);

  // Editing an issued bill from qty 2 to qty 5 deducts only the extra 3 units (no double-deduction)
  const editedBill: Pick<Bill, 'status' | 'items'> = {
    status: 'issued',
    items: [
      { id: 'li_1', inventoryItemId: 'inv_pump', sku: 'RO-PUMP-75', description: 'Booster Pump 75 GPD', quantity: 5, unitPrice: 1450, lineTotal: 7250 },
      { id: 'li_2', sku: 'MEM-80G', description: 'RO Membrane 80 GPD', quantity: 1, unitPrice: 1250, lineTotal: 1250 },
    ],
  };
  const editDelta = computeBillInventoryDeltas(issuedBill, editedBill, inv);
  assert.equal(editDelta.get('inv_pump'), -3);
  assert.equal(editDelta.get('inv_mem'), -1);

  // Voiding the edited bill restores all 5 pumps and 1 membrane
  const voidDelta = computeBillInventoryDeltas(editedBill, { ...editedBill, status: 'void' }, inv);
  assert.equal(voidDelta.get('inv_pump'), 5);
  assert.equal(voidDelta.get('inv_mem'), 1);

  // Deleting an issued bill restores its quantities
  const deleteDelta = computeBillInventoryDeltas(issuedBill, null, inv);
  assert.equal(deleteDelta.get('inv_pump'), 2);
});

test('computeComplaintInventoryDeltas deducts on close and restores on reopen or delete', () => {
  const openCmp: Pick<Complaint, 'status' | 'partsUsed'> = {
    status: 'open',
    partsUsed: [],
  };
  const closedCmp: Pick<Complaint, 'status' | 'partsUsed'> = {
    status: 'closed',
    partsUsed: [
      { itemId: 'inv_pump', itemName: 'Booster Pump 75 GPD', sku: 'RO-PUMP-75', quantity: 1, unitPrice: 1450 },
    ],
  };

  // Closing complaint deducts 1 pump
  const closeDelta = computeComplaintInventoryDeltas(openCmp, closedCmp);
  assert.equal(closeDelta.get('inv_pump'), -1);

  // Editing closed complaint to quantity 2 deducts 1 more pump
  const updatedClosed: Pick<Complaint, 'status' | 'partsUsed'> = {
    status: 'closed',
    partsUsed: [
      { itemId: 'inv_pump', itemName: 'Booster Pump 75 GPD', sku: 'RO-PUMP-75', quantity: 2, unitPrice: 1450 },
    ],
  };
  assert.equal(computeComplaintInventoryDeltas(closedCmp, updatedClosed).get('inv_pump'), -1);

  // Reopening complaint restores 2 pumps
  const reopenDelta = computeComplaintInventoryDeltas(updatedClosed, { status: 'in_progress', partsUsed: [] });
  assert.equal(reopenDelta.get('inv_pump'), 2);

  // Deleting closed complaint restores 1 pump
  assert.equal(computeComplaintInventoryDeltas(closedCmp, null).get('inv_pump'), 1);
});

test('applyInventoryDeltas clamps stock at zero and returns changed item summaries', () => {
  const inv = [makeItem({ id: 'inv_pump', quantity: 2 })];
  const result = applyInventoryDeltas(inv, new Map([['inv_pump', -5]]));
  assert.equal(result.nextInventory[0].quantity, 0);
  assert.equal(result.changedItems.length, 1);
  assert.equal(result.changedItems[0].previousQuantity, 2);
  assert.equal(result.changedItems[0].nextQuantity, 0);
});

test('detectMentionedInventoryItems suggests parts referenced in technician workDone text', () => {
  const inv = [
    makeItem({ id: 'inv_pump', name: 'Booster Pump 75 GPD', sku: 'RO-PUMP-75' }),
    makeItem({ id: 'inv_mem', name: 'RO Membrane 80 GPD', sku: 'MEM-80G' }),
    makeItem({ id: 'inv_mcb', name: 'Havells 63A Isolator', sku: 'MCB-63A' }),
  ];

  const suggestions = detectMentionedInventoryItems(
    'Visited site and replaced booster pump plus checked MEM-80G pressure.',
    inv,
    []
  );
  const ids = suggestions.map((s) => s.id);
  assert.ok(ids.includes('inv_pump'));
  assert.ok(ids.includes('inv_mem'));
  assert.ok(!ids.includes('inv_mcb'));

  // Excludes already selected items
  const filtered = detectMentionedInventoryItems(
    'Replaced booster pump',
    inv,
    ['inv_pump']
  );
  assert.equal(filtered.length, 0);
});

test('computeInventorySummary, computePartsSubtotal, and validateInventoryItemInput work accurately', () => {
  const inv = [
    makeItem({ id: '1', quantity: 10, unitPrice: 100, lowStockThreshold: 3 }), // in stock: 1000
    makeItem({ id: '2', quantity: 2, unitPrice: 500, lowStockThreshold: 3 }), // low stock: 1000
    makeItem({ id: '3', quantity: 0, unitPrice: 250, lowStockThreshold: 2 }), // out of stock: 0
  ];
  const summary = computeInventorySummary(inv);
  assert.equal(summary.totalItems, 3);
  assert.equal(summary.totalUnits, 12);
  assert.equal(summary.totalValue, 2000);
  assert.equal(summary.lowStockCount, 1);
  assert.equal(summary.outOfStockCount, 1);
  assert.equal(summary.alertCount, 2);

  assert.equal(
    computePartsSubtotal([
      { quantity: 2, unitPrice: 450 },
      { quantity: 1, unitPrice: 1200 },
    ]),
    2100
  );

  assert.ok(
    validateInventoryItemInput({
      name: '',
      sku: '',
      category: '',
      unit: 'pcs',
      unitPrice: 100,
      quantity: 5,
      lowStockThreshold: 2,
      notes: '',
    })
  );
  assert.equal(
    validateInventoryItemInput({
      name: 'Copper Wire',
      sku: 'CW-1',
      category: 'Electrical',
      unit: 'roll',
      unitPrice: 850,
      quantity: 10,
      lowStockThreshold: 3,
      notes: '',
    }),
    null
  );
});

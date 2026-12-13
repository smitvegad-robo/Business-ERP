import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { InventoryItem } from '../types/erp';
import { CURRENCY_META, formatCurrency, SCHEMA_LIMITS } from '../utils/billingLogic';
import {
  getDivisionLabel,
  getDivisionOptionsForValue,
  resolveDefaultDivision,
} from '../utils/divisions';
import {
  computeInventorySummary,
  getInventoryStockStatus,
  validateInventoryItemInput,
} from '../utils/inventoryLogic';
import { TText } from './TText';

import type { TranslationKey } from '../utils/i18n';

type StockFilterKey = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';

const FILTER_TABS: Array<{ id: StockFilterKey; labelKey: TranslationKey }> = [
  { id: 'all', labelKey: 'common.all' },
  { id: 'in_stock', labelKey: 'inventory.inStock' },
  { id: 'low_stock', labelKey: 'inventory.lowStock' },
  { id: 'out_of_stock', labelKey: 'inventory.outOfStock' },
];

const UNIT_SUGGESTIONS = ['pcs', 'set', 'roll', 'mtr', 'box', 'kg', 'ltr'];

export function InventoryView() {
  const {
    organization,
    inventory,
    language,
    t,
    currentUserRole,
    createInventoryItem,
    updateInventoryItem,
    adjustInventoryStock,
    deleteInventoryItem,
  } = useErp();

  const currency = organization?.currency || 'INR';
  const currencySymbol = CURRENCY_META[currency]?.symbol || '₹';

  const [filter, setFilter] = useState<StockFilterKey>('all');
  const [search, setSearch] = useState('');

  // Add / Edit Item modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [unitPriceInput, setUnitPriceInput] = useState('');
  const [quantityInput, setQuantityInput] = useState('0');
  const [lowStockInput, setLowStockInput] = useState('3');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Quick Stock Adjust modal state
  const [adjustTarget, setAdjustTarget] = useState<InventoryItem | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'remove'>('add');
  const [adjustQtyInput, setAdjustQtyInput] = useState('1');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const summary = useMemo(() => computeInventorySummary(inventory), [inventory]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      const st = getInventoryStockStatus(item);
      if (filter !== 'all' && st !== filter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [inventory, filter, search]);

  const openAddModal = () => {
    setEditingItem(null);
    setName('');
    setSku('');
    setCategory(resolveDefaultDivision(organization?.defaultDivision));
    setUnit('pcs');
    setUnitPriceInput('');
    setQuantityInput('1');
    setLowStockInput('3');
    setNotes('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setName(item.name);
    setSku(item.sku);
    setCategory(item.category || resolveDefaultDivision(organization?.defaultDivision));
    setUnit(item.unit || 'pcs');
    setUnitPriceInput(String(item.unitPrice));
    setQuantityInput(String(item.quantity));
    setLowStockInput(String(item.lowStockThreshold));
    setNotes(item.notes || '');
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name,
      sku,
      category,
      unit: unit.trim() || 'pcs',
      unitPrice: unitPriceInput.trim() === '' ? 0 : Number(unitPriceInput),
      quantity: quantityInput.trim() === '' ? 0 : Number(quantityInput),
      lowStockThreshold: lowStockInput.trim() === '' ? 0 : Number(lowStockInput),
      notes,
    };

    const validationErr = validateInventoryItemInput(payload);
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setFormError(null);
    setSavingForm(true);
    try {
      if (editingItem) {
        await updateInventoryItem(editingItem, payload);
      } else {
        await createInventoryItem(payload);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save inventory item.');
    } finally {
      setSavingForm(false);
    }
  };

  const openAdjustModal = (item: InventoryItem, mode: 'add' | 'remove' = 'add') => {
    setAdjustTarget(item);
    setAdjustMode(mode);
    setAdjustQtyInput('1');
    setAdjustError(null);
  };

  const handleConfirmAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const rawQty = Number(adjustQtyInput);
    if (!Number.isFinite(rawQty) || rawQty <= 0) {
      setAdjustError('Enter a quantity greater than zero.');
      return;
    }
    const delta = adjustMode === 'add' ? rawQty : -rawQty;
    setAdjustError(null);
    setSavingAdjust(true);
    try {
      await adjustInventoryStock(adjustTarget, delta);
      setAdjustTarget(null);
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Unable to update stock.');
    } finally {
      setSavingAdjust(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteInventoryItem(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const stockMeta = (item: InventoryItem) => {
    const st = getInventoryStockStatus(item);
    if (st === 'out_of_stock') return { status: st, label: t('inventory.outOfStock'), textClass: 'text-red-700' };
    if (st === 'low_stock') return { status: st, label: t('inventory.lowStockBadge'), textClass: 'text-amber-700' };
    return { status: st, label: t('inventory.inStock'), textClass: 'text-green-700' };
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">{t('inventory.totalItems')}</p>
          <p
            data-testid="kpi-inventory-items"
            className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-slate-900"
          >
            {summary.totalItems}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {summary.totalUnits} {t('inventory.totalUnits')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">{t('inventory.stockValue')}</p>
          <p
            data-testid="kpi-inventory-value"
            className="mt-1.5 font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-900 truncate"
          >
            {formatCurrency(summary.totalValue, currency)}
          </p>
          <p className="text-xs text-slate-400 mt-1">{t('inventory.kpiValueSub')}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">{t('inventory.lowStock')}</p>
          <p
            data-testid="kpi-inventory-low"
            className={`mt-1.5 font-mono tabular-nums text-2xl font-bold ${
              summary.lowStockCount > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {summary.lowStockCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">{t('inventory.kpiLowSub')}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">{t('inventory.outOfStock')}</p>
          <p
            data-testid="kpi-inventory-out"
            className={`mt-1.5 font-mono tabular-nums text-2xl font-bold ${
              summary.outOfStockCount > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {summary.outOfStockCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">{t('inventory.kpiLowSub')}</p>
        </div>
      </div>

      {/* Filter, Search, and Add Item Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(tab.labelKey)}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search inventory by item name, SKU, or category"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('inventory.searchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <button
            type="button"
            onClick={openAddModal}
            data-testid="add-inventory-item-btn"
            className="px-3.5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{t('inventory.addItem')}</span>
          </button>
        </div>
      </div>

      {/* Inventory Table & Mobile Cards */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Package className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">
              {t('inventory.emptyTitle')}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {t('inventory.emptySub')}
            </p>
            {inventory.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                {t('inventory.addItem')}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile & Tablet Stacked Cards */}
            <ul className="divide-y divide-slate-200 lg:hidden" data-testid="mobile-inventory-list">
              {filteredItems.map((item) => {
                const st = stockMeta(item);
                const itemValue = item.quantity * item.unitPrice;
                return (
                  <li key={item.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {item.sku && (
                            <span className="font-mono text-xs font-semibold text-blue-700">
                              {item.sku}
                            </span>
                          )}
                          <span className={`text-xs font-semibold ${st.textClass}`}>{st.label}</span>
                          {item.category && (
                            <span className="text-xs text-slate-400">
                              · {getDivisionLabel(item.category, language)}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900 mt-0.5">
                          <TText text={item.name} />
                        </p>
                        {item.notes && (
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                            <TText text={item.notes} />
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                          {formatCurrency(item.unitPrice, item.currency)}
                        </p>
                        <p className="text-xs text-slate-500">/ {item.unit || 'pcs'}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="text-slate-500">
                          {t('inventory.stockQty')}:{' '}
                          <strong className={`font-mono tabular-nums ${st.textClass}`}>
                            {item.quantity} {item.unit || 'pcs'}
                          </strong>
                        </span>
                        <span className="text-slate-500">
                          {t('inventory.value')}:{' '}
                          <strong className="font-mono tabular-nums text-slate-900">
                            {formatCurrency(itemValue, item.currency)}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openAdjustModal(item, 'add')}
                        className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors inline-flex items-center gap-1"
                      >
                        <ArrowDownUp className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('inventory.adjustStock')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('common.edit')}</span>
                      </button>
                      {currentUserRole === 'admin' && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          aria-label={`Delete ${item.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse" data-testid="desktop-inventory-table">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">{t('inventory.itemSku')}</th>
                    <th className="py-3 px-3">{t('common.division')}</th>
                    <th className="py-3 px-3 text-right">{t('inventory.unitPrice')}</th>
                    <th className="py-3 px-3 text-right">{t('inventory.stockQty')}</th>
                    <th className="py-3 px-3 text-right">{t('inventory.stockValue')}</th>
                    <th className="py-3 px-3">{t('common.status')}</th>
                    <th className="py-3 px-5 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredItems.map((item) => {
                    const st = stockMeta(item);
                    const itemValue = item.quantity * item.unitPrice;
                    return (
                      <tr
                        key={item.id}
                        data-testid={`inventory-row-${item.id}`}
                        className="hover:bg-slate-50 transition-colors"
                      >
                        <td className="py-3.5 px-5 max-w-[300px]">
                          <p className="font-medium text-slate-900 truncate">
                            <TText text={item.name} />
                          </p>
                          <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                            {item.sku && <span className="font-mono text-blue-700 whitespace-nowrap shrink-0">{item.sku}</span>}
                            {item.notes && (
                              <span className="truncate">
                                <TText text={item.notes} />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {item.category ? getDivisionLabel(item.category, language) : '—'}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatCurrency(item.unitPrice, item.currency)}
                          <span className="text-xs text-slate-400 font-sans"> / {item.unit || 'pcs'}</span>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            data-testid={`inventory-qty-${item.id}`}
                            className={`font-semibold ${st.textClass}`}
                          >
                            {item.quantity}
                          </span>{' '}
                          <span className="text-xs text-slate-500 font-sans">{item.unit || 'pcs'}</span>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatCurrency(itemValue, item.currency)}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className={`text-xs font-semibold inline-flex items-center gap-1 ${st.textClass}`}>
                            {st.status !== 'in_stock' && <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />}
                            <span>{st.label}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openAdjustModal(item, 'add')}
                              aria-label={`Adjust stock for ${item.name}`}
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors inline-flex items-center gap-1"
                            >
                              <ArrowDownUp className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('inventory.adjustStock')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              aria-label={`Edit ${item.name}`}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md transition-colors inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('common.edit')}</span>
                            </button>
                            {currentUserRole === 'admin' && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                aria-label={`Delete ${item.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Item Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventory-form-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg my-auto overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 id="inventory-form-title" className="font-display text-base font-semibold text-slate-900">
                  {editingItem ? (
                    <>
                      {t('common.edit')} · <TText text={editingItem.name} />
                    </>
                  ) : (
                    t('inventory.addItem')
                  )}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  <TText text="Stock automatically updates when sold on bills or replaced during complaints." />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveItem(e)} className="p-5 space-y-4">
              {formError && (
                <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="inv-name" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Item Name" /> *
                </label>
                <input
                  id="inv-name"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.inventoryNameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Booster Pump 75 GPD"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="inv-sku" className="block text-xs font-medium text-slate-700 mb-1">
                    <TText text="SKU / Part Code" />
                  </label>
                  <input
                    id="inv-sku"
                    type="text"
                    maxLength={SCHEMA_LIMITS.inventorySkuMax}
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="e.g. RO-PUMP-75"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="inv-category" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('inventory.divisionLabel')}
                  </label>
                  <select
                    id="inv-category"
                    data-testid="inv-division-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {getDivisionOptionsForValue(category).map((opt) => (
                      <option key={opt} value={opt}>
                        {getDivisionLabel(opt, language)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="col-span-2 sm:col-span-2">
                  <label htmlFor="inv-price" className="block text-xs font-medium text-slate-700 mb-1">
                    <TText text="Unit Price / Amount" /> ({currencySymbol}) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono text-slate-500">
                      {currencySymbol}
                    </span>
                    <input
                      id="inv-price"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={unitPriceInput}
                      onChange={(e) => setUnitPriceInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-8 pr-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="inv-qty" className="block text-xs font-medium text-slate-700 mb-1">
                    <TText text="Stock Qty" /> *
                  </label>
                  <input
                    id="inv-qty"
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="inv-unit" className="block text-xs font-medium text-slate-700 mb-1">
                    <TText text="Unit" />
                  </label>
                  <input
                    id="inv-unit"
                    type="text"
                    list="inv-unit-suggestions"
                    maxLength={SCHEMA_LIMITS.inventoryUnitMax}
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="pcs"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <datalist id="inv-unit-suggestions">
                    {UNIT_SUGGESTIONS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label htmlFor="inv-low-stock" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Low Stock Alert Threshold" />
                </label>
                <input
                  id="inv-low-stock"
                  type="number"
                  min="0"
                  step="any"
                  value={lowStockInput}
                  onChange={(e) => setLowStockInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="inv-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Notes (Optional)" />
                </label>
                <textarea
                  id="inv-notes"
                  rows={2}
                  maxLength={SCHEMA_LIMITS.inventoryNotesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Supplier, compatibility, or rack location..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  data-testid="save-inventory-item-btn"
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {savingForm ? t('common.saving') : t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Stock Adjustment Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-stock-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 id="adjust-stock-title" className="font-display text-base font-semibold text-slate-900 truncate">
                <TText text="Adjust Stock" />
              </h2>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={(e) => void handleConfirmAdjust(e)} className="p-5 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="text-sm font-semibold text-slate-900">
                  <TText text={adjustTarget.name} />
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  <TText text="Current stock:" />{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {adjustTarget.quantity} <TText text={adjustTarget.unit || 'pcs'} />
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAdjustMode('add')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    adjustMode === 'add' ? 'bg-white text-green-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <TText text="+ Add Stock" />
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustMode('remove')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    adjustMode === 'remove' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <TText text="− Deduct Stock" />
                </button>
              </div>

              <div>
                <label htmlFor="adjust-stock-qty" className="block text-xs font-medium text-slate-700 mb-1">
                  <TText text="Quantity" /> (<TText text={adjustTarget.unit || 'pcs'} />)
                </label>
                <input
                  id="adjust-stock-qty"
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={adjustQtyInput}
                  onChange={(e) => setAdjustQtyInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {adjustError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {adjustError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingAdjust}
                  data-testid="confirm-adjust-stock-btn"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
                >
                  <TText text={savingAdjust ? 'Updating...' : 'Apply Stock Update'} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-inventory-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4">
            <div>
              <h2 id="delete-inventory-title" className="font-display text-base font-semibold text-slate-900">
                {t('common.delete')} <TText text={deleteTarget.name} />?
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                <TText text="This will permanently remove this item from your inventory catalog. Existing bills and complaints will remain intact." />
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-lg"
              >
                {deleting ? t('common.saving') : t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

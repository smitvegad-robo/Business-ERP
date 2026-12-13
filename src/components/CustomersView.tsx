import React, { useMemo, useState } from 'react';
import { FilePlus2, Pencil, Search, UserPlus, X } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import type { Customer } from '../types/erp';
import { formatCurrency, getCarriedForwardBillMap, validateCustomerInput } from '../utils/billingLogic';
import { TText } from './TText';

interface CustomersViewProps {
  onCreateBillForCustomer: (customerId: string) => void;
}

export function CustomersView({ onCreateBillForCustomer }: CustomersViewProps) {
  const { organization, customers, bills, createCustomer, updateCustomer, t } = useErp();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const currency = organization?.currency || 'USD';

  const openAddModal = () => {
    setEditingCustomer(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setBillingAddress('');
    setTaxId('');
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setName(c.name);
    setCompany(c.company);
    setEmail(c.email);
    setPhone(c.phone);
    setBillingAddress(c.billingAddress);
    setTaxId(c.taxId);
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = { name, company, email, phone, billingAddress, taxId };
    const validationErr = validateCustomerInput(payload);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setSaving(true);
    try {
      if (editingCustomer) {
        await updateCustomer(editingCustomer.id, payload);
      } else {
        await createCustomer(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const customerStats = useMemo(() => {
    const map = new Map<string, { openBalance: number; billCount: number }>();
    const carriedMap = getCarriedForwardBillMap(bills);
    for (const bill of bills) {
      if (bill.status === 'void') continue;
      const cur = map.get(bill.customerId) || { openBalance: 0, billCount: 0 };
      cur.billCount += 1;
      if ((bill.status === 'issued' || bill.status === 'partially_paid') && !carriedMap.has(bill.id)) {
        cur.openBalance += bill.balanceDue;
      }
      map.set(bill.customerId, cur);
    }
    return map;
  }, [bills]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search customers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('customers.searchPlaceholder')}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" aria-hidden="true" />
          <span>{t('customers.addCustomer')}</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredCustomers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              {t('customers.noCustomers')}
            </p>
            {customers.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                {t('customers.addCustomer')}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">{t('common.customer')}</th>
                  <th className="py-3 px-3">{t('common.phone')}</th>
                  <th className="py-3 px-3 text-right">{t('customers.billsCount')}</th>
                  <th className="py-3 px-3 text-right">{t('customers.outstanding')}</th>
                  <th className="py-3 px-5 text-right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCustomers.map((c) => {
                  const stats = customerStats.get(c.id) || { openBalance: 0, billCount: 0 };
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="font-medium text-slate-900">
                          <TText text={c.name} />
                        </p>
                        <p className="text-xs text-slate-500">
                          {c.company ? <TText text={c.company} /> : '—'}
                          {c.taxId ? ` · ${c.taxId}` : ''}
                        </p>
                        {c.billingAddress && (
                          <p className="text-xs text-slate-400 truncate max-w-[260px]">
                            <TText text={c.billingAddress} />
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600">
                        <p>{c.email || '—'}</p>
                        <p className="text-slate-400 font-mono">{c.phone || '—'}</p>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {stats.billCount}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(stats.openBalance, currency)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            aria-label={`Edit customer ${c.name}`}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('common.edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onCreateBillForCustomer(c.id)}
                            aria-label={`Create bill for ${c.name}`}
                            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors inline-flex items-center gap-1"
                          >
                            <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('customers.newBill')}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Customer Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="customer-modal-title" className="font-display text-base font-semibold text-slate-900">
                {editingCustomer ? t('customers.editCustomer') : t('customers.addCustomer')}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close customer modal"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cust-name" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('customers.contactName')} *
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="cust-company" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('customers.companyName')}
                  </label>
                  <input
                    id="cust-company"
                    type="text"
                    maxLength={120}
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="cust-email" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('auth.email')}
                  </label>
                  <input
                    id="cust-email"
                    type="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('common.phone')}
                  </label>
                  <input
                    id="cust-phone"
                    type="text"
                    maxLength={120}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cust-address" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('common.address')}
                  </label>
                  <input
                    id="cust-address"
                    type="text"
                    maxLength={300}
                    value={billingAddress}
                    onChange={(e) => setBillingAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cust-taxid" className="block text-xs font-medium text-slate-700 mb-1">
                    {t('customers.taxId')}
                  </label>
                  <input
                    id="cust-taxid"
                    type="text"
                    maxLength={64}
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {error}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {saving ? t('common.saving') : t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

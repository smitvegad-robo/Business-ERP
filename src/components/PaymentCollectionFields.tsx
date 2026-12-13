import { useEffect, useRef, useState } from 'react';
import { useErp } from '../context/ErpContext';
import type { PaymentMethod } from '../types/erp';
import {
  formatPaymentMethodLabel,
  formatPaymentReceiverPresetLabel,
  MANUAL_RECEIVER_OPTION,
  matchPresetPaymentReceiver,
  normalizePaymentMethod,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_RECEIVER_PRESETS,
  resolveReceiverSelectValue,
  SCHEMA_LIMITS,
} from '../utils/billingLogic';

interface PaymentCollectionFieldsProps {
  idPrefix: string;
  resetKey?: string;
  receivedBy: string;
  paymentMethod: PaymentMethod;
  onReceivedByChange: (next: string) => void;
  onPaymentMethodChange: (next: PaymentMethod) => void;
}

export function PaymentCollectionFields({
  idPrefix,
  resetKey,
  receivedBy,
  paymentMethod,
  onReceivedByChange,
  onPaymentMethodChange,
}: PaymentCollectionFieldsProps) {
  const { language, t } = useErp();
  const [isManualMode, setIsManualMode] = useState<boolean>(
    () => resolveReceiverSelectValue(receivedBy) === MANUAL_RECEIVER_OPTION
  );
  const manualInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setIsManualMode(resolveReceiverSelectValue(receivedBy) === MANUAL_RECEIVER_OPTION);
    // Re-sync manual mode when switching records (e.g. different bill in modal or editor)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const selectValue = isManualMode ? MANUAL_RECEIVER_OPTION : resolveReceiverSelectValue(receivedBy);

  const handleReceiverSelectChange = (selected: string) => {
    if (selected === MANUAL_RECEIVER_OPTION) {
      setIsManualMode(true);
      if (matchPresetPaymentReceiver(receivedBy)) {
        onReceivedByChange('');
      }
      window.setTimeout(() => {
        manualInputRef.current?.focus();
      }, 0);
      return;
    }

    setIsManualMode(false);
    onReceivedByChange(selected);
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="space-y-2">
        <label htmlFor={`${idPrefix}-received-by`} className="block text-xs font-medium text-slate-700">
          {t('bills.moneyReceivedBy')}
        </label>
        <select
          id={`${idPrefix}-received-by`}
          data-testid={`${idPrefix}-received-by-select`}
          value={selectValue}
          onChange={(e) => handleReceiverSelectChange(e.target.value)}
          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="">{t('bills.selectReceiver')}</option>
          {PAYMENT_RECEIVER_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {formatPaymentReceiverPresetLabel(preset, language)}
            </option>
          ))}
          <option value={MANUAL_RECEIVER_OPTION}>{t('bills.otherEnterManually')}</option>
        </select>

        {isManualMode && (
          <div>
            <label htmlFor={`${idPrefix}-received-by-manual`} className="sr-only">
              {t('bills.enterReceiverPlaceholder')}
            </label>
            <input
              ref={manualInputRef}
              id={`${idPrefix}-received-by-manual`}
              data-testid={`${idPrefix}-received-by-manual`}
              type="text"
              maxLength={SCHEMA_LIMITS.paymentReceivedByMax}
              value={receivedBy}
              onChange={(e) => onReceivedByChange(e.target.value)}
              placeholder={t('bills.enterReceiverPlaceholder')}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        )}
      </div>

      <div>
        <label htmlFor={`${idPrefix}-payment-method`} className="block text-xs font-medium text-slate-700 mb-2">
          {t('bills.paymentMethod')}
        </label>
        <select
          id={`${idPrefix}-payment-method`}
          data-testid={`${idPrefix}-payment-method-select`}
          value={normalizePaymentMethod(paymentMethod)}
          onChange={(e) => onPaymentMethodChange(normalizePaymentMethod(e.target.value))}
          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="">{t('bills.selectPaymentMethod')}</option>
          {PAYMENT_METHOD_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {formatPaymentMethodLabel(opt.value, language)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

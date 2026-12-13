import React, { useCallback, useEffect, useState } from 'react';
import { useErp } from '../context/ErpContext';
import {
  getCachedTranslation,
  requestDynamicTranslation,
  shouldSkipTranslation,
  subscribeTranslationUpdates,
} from '../utils/dynamicTranslator';

export function useTranslatedText(text: string | null | undefined): string {
  const { language } = useErp();
  const safeText = text ?? '';
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (language === 'en' || !safeText.trim() || shouldSkipTranslation(safeText)) {
      return;
    }

    const unsubscribe = subscribeTranslationUpdates(() => {
      setVersion((v) => v + 1);
    });

    if (getCachedTranslation(language, safeText) === null) {
      requestDynamicTranslation(language, safeText);
    }

    return unsubscribe;
  }, [language, safeText]);

  if (!safeText) return '';
  if (language === 'en' || shouldSkipTranslation(safeText)) {
    return safeText;
  }

  return getCachedTranslation(language, safeText) ?? safeText;
}

/**
 * Returns a lookup function `tr(text)` suitable for plain-string contexts such as
 * `<option>` labels, `placeholder` attributes, and dynamic lists.
 */
export function useDynamicTranslator(): (text: string | null | undefined) => string {
  const { language } = useErp();
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (language === 'en') return;
    return subscribeTranslationUpdates(() => {
      setVersion((v) => v + 1);
    });
  }, [language]);

  return useCallback(
    (rawText: string | null | undefined): string => {
      const safeText = rawText ?? '';
      if (!safeText) return '';
      if (language === 'en' || shouldSkipTranslation(safeText)) {
        return safeText;
      }
      const cached = getCachedTranslation(language, safeText);
      if (cached !== null) {
        return cached;
      }
      requestDynamicTranslation(language, safeText);
      return safeText;
    },
    [language]
  );
}

interface TTextProps {
  text: string | null | undefined;
  className?: string;
}

/**
 * Safely renders dynamic user-entered text (customer names, addresses,
 * complaint descriptions, technician names, item descriptions) translated
 * into the active app language without modifying canonical stored records.
 */
export const TText: React.FC<TTextProps> = ({ text, className }) => {
  const translated = useTranslatedText(text);
  if (className) {
    return <span className={className}>{translated}</span>;
  }
  return <>{translated}</>;
};

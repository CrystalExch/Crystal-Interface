import React, { createContext, useContext, useEffect, useState } from 'react';
import en from '../i18n/en';

// english ships in the entry bundle as the default and fallback; every other
// locale is a lazy chunk fetched when the user actually selects it
const LOCALE_LOADERS: Record<string, () => Promise<{ default: Record<string, string> }>> = {
  EN: () => Promise.resolve({ default: en }),
  CN: () => import('../i18n/cn'),
  JP: () => import('../i18n/jp'),
  KR: () => import('../i18n/kr'),
  ES: () => import('../i18n/es'),
  ID: () => import('../i18n/id'),
  RU: () => import('../i18n/ru'),
  VN: () => import('../i18n/vn'),
  PH: () => import('../i18n/ph'),
};

const AVAILABLE_LANGUAGES = Object.keys(LOCALE_LOADERS);

type LanguageContextType = {
  language: string;
  availablelanguages: any;
  setLanguage: (lang: string) => void;
  t: (key: string) => string;
};

const LanguageContext = createContext<LanguageContextType>({
  language: 'EN',
  availablelanguages: AVAILABLE_LANGUAGES,
  setLanguage: () => { },
  t: (key: string) => key,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [language, setLanguage] = useState(() => {
    const savedLanguage = localStorage.getItem('crystal_language');
    return savedLanguage && AVAILABLE_LANGUAGES.includes(savedLanguage) ? savedLanguage : 'EN';
  });
  const [dict, setDict] = useState<Record<string, string>>(en);

  useEffect(() => {
    let stale = false;
    const loader = LOCALE_LOADERS[language] ?? LOCALE_LOADERS.EN;
    loader()
      .then((mod) => {
        if (!stale) setDict(mod.default);
      })
      .catch(() => {
        // a failed locale chunk falls back to english instead of raw keys
        if (!stale) setDict(en);
      });
    return () => {
      stale = true;
    };
  }, [language]);

  const t = (key: string): string => {
    return dict[key] || en[key] || key;
  };

  return (
    <LanguageContext.Provider
      value={{ language, availablelanguages: AVAILABLE_LANGUAGES, setLanguage, t }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);

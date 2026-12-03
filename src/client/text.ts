import { catalogs } from '../shared/i18n';
import type { Language } from '../shared/protocol';

export type Copy = typeof catalogs.en.ui;
type Params = Record<string, number | string>;

const integers = { en: new Intl.NumberFormat('en'), hu: new Intl.NumberFormat('hu') };
const twoDigits = { en: new Intl.NumberFormat('en', { minimumIntegerDigits: 2 }),
  hu: new Intl.NumberFormat('hu', { minimumIntegerDigits: 2 }) };

export function localize(language: Language) {
  const catalog = catalogs[language];
  const number = (value: number) => integers[language].format(value);
  return {
    ...catalog,
    number,
    seconds: (value: number) => twoDigits[language].format(value),
    text: (key: keyof Copy, params: Params) => catalog.ui[key].replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = params[name];
      return typeof value === 'number' ? number(value) : value ?? match;
    }),
  };
}

export type Strings = ReturnType<typeof localize>;

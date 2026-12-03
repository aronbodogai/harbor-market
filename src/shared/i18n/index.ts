import en from './en.json';
import hu from './hu.json';
import type { ErrorCode, Language } from '../protocol';

type BaseCatalog = { rules: string[]; errors: Record<ErrorCode, string> };
const completeness: Record<Language, BaseCatalog & typeof en> = { en, hu };
export const catalogs = completeness;

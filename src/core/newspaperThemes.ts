import type { NewspaperEditionTheme } from './types';

export interface NewspaperEditionMeta {
  id: NewspaperEditionTheme;
  name: string;
  shortName: string;
  editionBadge: string;
  tagline: string;
  swatchPrimary: string;
  swatchAccent: string;
  swatchPaper: string;
}

export const NEWSPAPER_EDITION_THEMES: readonly NewspaperEditionMeta[] = [
  {
    id: 'classic',
    name: 'คลาสสิก',
    shortName: 'คลาสสิก',
    editionBadge: 'ฉบับสากล',
    tagline: 'กระดาษครีม · แดงไวน์ Editorial',
    swatchPrimary: '#8b1e1e',
    swatchAccent: '#1a1714',
    swatchPaper: '#f4efe4',
  },
  {
    id: 'thairath',
    name: 'เขียวไทยรัฐ',
    shortName: 'เขียวไทย',
    editionBadge: 'ฉบับข่าวใหญ่',
    tagline: 'หัวเขียวมรกต · พาดหัวใหญ่ทรงพลัง',
    swatchPrimary: '#00843d',
    swatchAccent: '#facc15',
    swatchPaper: '#f6faf7',
  },
  {
    id: 'matichon',
    name: 'แดงมติชน',
    shortName: 'แดง-ทอง',
    editionBadge: 'ฉบับวิเคราะห์',
    tagline: 'แดงชาด-ทองหม่น · สุภาพ ภูมิฐาน',
    swatchPrimary: '#a6192e',
    swatchAccent: '#b8862d',
    swatchPaper: '#faf6ee',
  },
  {
    id: 'khaosod',
    name: 'น้ำเงินข่าวสด',
    shortName: 'น้ำเงิน-ทอง',
    editionBadge: 'ฉบับข่าวด่วน',
    tagline: 'น้ำเงินกรมท่า · แถบทอง-แดงสดชัด',
    swatchPrimary: '#123e82',
    swatchAccent: '#f59e0b',
    swatchPaper: '#f6f8fc',
  },
  {
    id: 'dailynews',
    name: 'บานเย็นเดลินิวส์',
    shortName: 'บานเย็น',
    editionBadge: 'ฉบับยอดนิยม',
    tagline: 'ชมพูบานเย็นสด · พาดหัวคมอ่านสบาย',
    swatchPrimary: '#c2185b',
    swatchAccent: '#1f2937',
    swatchPaper: '#fdf7fa',
  },
] as const;

export function getNewspaperEditionMeta(id: NewspaperEditionTheme): NewspaperEditionMeta {
  return NEWSPAPER_EDITION_THEMES.find((t) => t.id === id) ?? NEWSPAPER_EDITION_THEMES[0];
}

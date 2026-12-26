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
    name: 'คลาสสิกครีม',
    shortName: 'คลาสสิก',
    editionBadge: 'ฉบับสากล',
    tagline: 'กระดาษครีม · แดงไวน์ Editorial',
    swatchPrimary: '#8b1e1e',
    swatchAccent: '#1a1714',
    swatchPaper: '#f4efe4',
  },
  {
    id: 'emerald',
    name: 'เขียวมรกต',
    shortName: 'เขียว',
    editionBadge: 'ฉบับข่าวใหญ่',
    tagline: 'หัวเขียวมรกต · เส้นทอง · พาดหัวทรงพลัง',
    swatchPrimary: '#00843d',
    swatchAccent: '#facc15',
    swatchPaper: '#f6faf7',
  },
  {
    id: 'crimson',
    name: 'แดงชาด-ทอง',
    shortName: 'แดงชาด',
    editionBadge: 'ฉบับวิเคราะห์',
    tagline: 'แดงเลือดหมู · เส้นทองหม่น · สุภาพภูมิฐาน',
    swatchPrimary: '#a6192e',
    swatchAccent: '#b8862d',
    swatchPaper: '#faf6ee',
  },
  {
    id: 'navy',
    name: 'น้ำเงิน-ทอง',
    shortName: 'น้ำเงิน',
    editionBadge: 'ฉบับข่าวด่วน',
    tagline: 'น้ำเงินกรมท่า · แถบทอง · ป้ายแดงสดชัด',
    swatchPrimary: '#123e82',
    swatchAccent: '#f59e0b',
    swatchPaper: '#f6f8fc',
  },
  {
    id: 'magenta',
    name: 'ชมพูบานเย็น',
    shortName: 'บานเย็น',
    editionBadge: 'ฉบับยอดนิยม',
    tagline: 'ชมพูบานเย็นสด · พาดหัวคมอ่านสบาย',
    swatchPrimary: '#c2185b',
    swatchAccent: '#1f2937',
    swatchPaper: '#fdf7fa',
  },
  {
    id: 'orange',
    name: 'ส้มประชามติ',
    shortName: 'ส้ม',
    editionBadge: 'ฉบับก้าวหน้า',
    tagline: 'หัวส้มสด · เส้นกรมท่าเข้ม · ทันสมัยคมชัด',
    swatchPrimary: '#f47521',
    swatchAccent: '#16243e',
    swatchPaper: '#fffaf5',
  },
] as const;

export function getNewspaperEditionMeta(id: NewspaperEditionTheme): NewspaperEditionMeta {
  return NEWSPAPER_EDITION_THEMES.find((t) => t.id === id) ?? NEWSPAPER_EDITION_THEMES[0];
}

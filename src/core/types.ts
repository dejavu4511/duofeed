export type FeedCategory =
  | 'ข่าวไทย'
  | 'เทคโนโลยี & AI'
  | 'Apple & มือถือ'
  | 'Dev & Web'
  | 'ทั่วไป';

export interface FeedSource {
  id: string;
  title: string;
  feedUrl: string;
  siteUrl: string;
  folder: string;
  favicon?: string;
  description?: string;
  addedAt: string;
}

export interface Article {
  id: string;
  feedId: string;
  feedTitle: string;
  feedFavicon?: string;
  folder: string;
  title: string;
  link: string;
  author: string;
  publishedAt: string;
  summary: string;
  contentHtml: string;
  imageUrl?: string;
  categories: string[];
}

export interface NormalizedFeedResponse {
  feedUrl: string;
  siteUrl: string;
  title: string;
  description: string;
  favicon: string;
  items: Array<{
    id: string;
    title: string;
    link: string;
    author: string;
    publishedAt: string;
    summary: string;
    contentHtml: string;
    imageUrl?: string;
    categories: string[];
  }>;
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type AppThemeStyle = 'editorial' | 'newspaper';
export type AppLayoutMode = 'feedly' | 'newspaper';
export type PhotoStyle = 'color' | 'halftone';
export type ReaderPaper = 'default' | 'sepia';
export type ReaderFont = 'sans' | 'serif';
export type FeedDensity = 'magazine' | 'compact';
export type SmartFilter = 'all' | 'unread' | 'saved';

export interface ReaderSettings {
  fontSize: number; // 15..22
  fontFamily: ReaderFont;
  paper: ReaderPaper;
  density: FeedDensity;
  themeStyle: AppThemeStyle;
  layoutMode: AppLayoutMode;
  photoStyle: PhotoStyle;
  autoMarkReadOnScroll: boolean;
}

export type DuoSimulationMode =
  | 'auto'
  | 'duo-outer' // 382x618 portrait outer display (5.4")
  | 'duo-inner-landscape' // 951x620 unfolded book split (7.6" with hinge)
  | 'duo-inner-portrait' // 669x902 unfolded portrait (7.6")
  | 'duo-split-view'; // 385x609 iOS Split View half window

export interface DuoEnvironment {
  mode: 'compact' | 'dual-pane' | 'desktop';
  posture: 'continuous' | 'folded';
  horizontalSegments: number;
  verticalSegments: number;
  hingeGapPx: number;
  simulation: DuoSimulationMode;
}

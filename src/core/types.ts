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
export type NewspaperEditionTheme =
  | 'classic'
  | 'emerald'
  | 'crimson'
  | 'navy'
  | 'magenta'
  | 'orange';
export type AppLayoutMode = 'feedly' | 'newspaper';
export type PhotoStyle = 'color' | 'halftone';
export type MenuSidePreference = 'auto' | 'right' | 'left';
export type TranslationDisplayMode = 'thai' | 'bilingual';
export type AppIconId = 'editorial' | 'modern' | 'newsprint';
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
  newspaperTheme: NewspaperEditionTheme;
  layoutMode: AppLayoutMode;
  photoStyle: PhotoStyle;
  autoMarkReadOnScroll: boolean;
  menuSide: MenuSidePreference;
  sideRail: boolean;
  autoTranslateHeadlines: boolean;
  translationStyle: TranslationDisplayMode;
  appIcon: AppIconId;
}

export interface DuoEnvironment {
  mode: 'compact' | 'dual-pane' | 'desktop';
  posture: 'continuous' | 'folded';
  horizontalSegments: number;
  verticalSegments: number;
  hingeGapPx: number;
  /** Active iPhone Duo 84pt status-bar side column (when env(safe-area-inset-right/left) >= 56px) */
  sideRailEdge: 'left' | 'right' | null;
  sideRailWidth: number;
  /** Clearance from top of screen below camera + clock + Wi-Fi + signal cluster */
  sideRailTopInset: number;
}

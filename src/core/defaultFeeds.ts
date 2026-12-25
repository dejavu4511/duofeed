import type { FeedSource } from './types';

export const RECOMMENDED_FOLDERS = [
  'ข่าวไทย & โลก',
  'ธุรกิจ & การตลาด',
  'ไอที & แกดเจ็ต',
  'Apple & iPhone Duo',
  'Dev, AI & วิทย์',
] as const;

export interface DiscoverFeedItem extends Omit<FeedSource, 'id' | 'addedAt'> {
  lang: 'TH' | 'EN';
  popular?: boolean;
}

export const STARTER_FEEDS: FeedSource[] = [
  // ข่าวไทย & โลก
  {
    id: 'bbcthai',
    title: 'BBC News ไทย',
    feedUrl: 'https://feeds.bbci.co.uk/thai/rss.xml',
    siteUrl: 'https://www.bbc.com/thai',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=bbc.com&sz=64',
    description: 'ข่าวไทยและข่าวต่างประเทศเจาะลึกจาก BBC',
    addedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'thematter',
    title: 'The MATTER',
    feedUrl: 'https://thematter.co/feed',
    siteUrl: 'https://thematter.co',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=thematter.co&sz=64',
    description: 'ข่าวสังคม กระแสวัฒนธรรม และบทวิเคราะห์อ่านง่าย',
    addedAt: '2026-12-01T00:00:00.000Z',
  },

  // ธุรกิจ & การตลาด
  {
    id: 'brandinside',
    title: 'Brand Inside',
    feedUrl: 'https://brandinside.asia/feed/',
    siteUrl: 'https://brandinside.asia',
    folder: 'ธุรกิจ & การตลาด',
    favicon: 'https://www.google.com/s2/favicons?domain=brandinside.asia&sz=64',
    description: 'ข่าวธุรกิจ การตลาด และเศรษฐกิจยุคใหม่',
    addedAt: '2026-12-01T00:00:00.000Z',
  },

  // ไอที & แกดเจ็ต
  {
    id: 'blognone',
    title: 'Blognone',
    feedUrl: 'https://www.blognone.com/node/feed',
    siteUrl: 'https://www.blognone.com',
    folder: 'ไอที & แกดเจ็ต',
    favicon: 'https://www.google.com/s2/favicons?domain=blognone.com&sz=64',
    description: 'ข่าวไอที เทคโนโลยี และสตาร์ทอัพภาษาไทยอันดับหนึ่ง',
    addedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'theverge',
    title: 'The Verge',
    feedUrl: 'https://www.theverge.com/rss/index.xml',
    siteUrl: 'https://www.theverge.com',
    folder: 'ไอที & แกดเจ็ต',
    favicon: 'https://www.google.com/s2/favicons?domain=theverge.com&sz=64',
    description: 'เทคโนโลยี แกดเจ็ต และวัฒนธรรมดิจิทัลระดับโลก',
    addedAt: '2026-12-01T00:00:00.000Z',
  },

  // Apple & iPhone Duo
  {
    id: 'macrumors',
    title: 'MacRumors',
    feedUrl: 'https://www.macrumors.com/macrumors.xml',
    siteUrl: 'https://www.macrumors.com',
    folder: 'Apple & iPhone Duo',
    favicon: 'https://www.google.com/s2/favicons?domain=macrumors.com&sz=64',
    description: 'อัปเดตข่าว iPhone Duo, iOS 27, Mac และ Apple',
    addedAt: '2026-12-01T00:00:00.000Z',
  },

  // Dev, AI & วิทย์
  {
    id: 'webkit',
    title: 'WebKit Blog',
    feedUrl: 'https://webkit.org/feed/',
    siteUrl: 'https://webkit.org',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=webkit.org&sz=64',
    description: 'ข่าวสาร Safari, CSS และเทคโนโลยีเว็บยุคใหม่',
    addedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'openai-news',
    title: 'OpenAI News',
    feedUrl: 'https://openai.com/news/rss.xml',
    siteUrl: 'https://openai.com/news',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=openai.com&sz=64',
    description: 'ประกาศวิจัย โมเดล และอัปเดตล่าสุดจาก OpenAI',
    addedAt: '2026-12-01T00:00:00.000Z',
  },
];

export const DISCOVER_CATALOG: DiscoverFeedItem[] = [
  // ข่าวไทย & โลก
  {
    title: 'Workpoint TODAY',
    feedUrl: 'https://workpointtoday.com/feed/',
    siteUrl: 'https://workpointtoday.com',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=workpointtoday.com&sz=64',
    description: 'ข่าวทันกระแส สังคม การเมือง และเศรษฐกิจไทย',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'THE MOMENTUM',
    feedUrl: 'https://themomentum.co/feed/',
    siteUrl: 'https://themomentum.co',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=themomentum.co&sz=64',
    description: 'บทความเจาะลึก สังคม วัฒนธรรม และประเด็นร่วมสมัย',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'มติชนออนไลน์',
    feedUrl: 'https://www.matichon.co.th/feed',
    siteUrl: 'https://www.matichon.co.th',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=matichon.co.th&sz=64',
    description: 'ข่าวรายวัน การเมือง เศรษฐกิจ และสังคมไทยครบถ้วน',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'The MATTER',
    feedUrl: 'https://thematter.co/feed',
    siteUrl: 'https://thematter.co',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=thematter.co&sz=64',
    description: 'ข่าวสังคม กระแสวัฒนธรรม และบทวิเคราะห์อ่านง่าย',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'BBC World News',
    feedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    siteUrl: 'https://www.bbc.com/news/world',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=bbc.com&sz=64',
    description: 'ข่าวต่างประเทศและเหตุการณ์สำคัญทั่วโลกจาก BBC',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'The New York Times',
    feedUrl: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml',
    siteUrl: 'https://www.nytimes.com',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=nytimes.com&sz=64',
    description: 'พาดหัวข่าวหน้าหนึ่งและรายงานข่าวระดับโลกจาก NYT',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'The Guardian World',
    feedUrl: 'https://www.theguardian.com/world/rss',
    siteUrl: 'https://www.theguardian.com/world',
    folder: 'ข่าวไทย & โลก',
    favicon: 'https://www.google.com/s2/favicons?domain=theguardian.com&sz=64',
    description: 'ข่าวโลก บทวิเคราะห์ และสืบสวนสอบสวนจากอังกฤษ',
    lang: 'EN',
  },

  // ธุรกิจ & การตลาด
  {
    title: 'ประชาชาติธุรกิจ',
    feedUrl: 'https://www.prachachat.net/feed',
    siteUrl: 'https://www.prachachat.net',
    folder: 'ธุรกิจ & การตลาด',
    favicon: 'https://www.google.com/s2/favicons?domain=prachachat.net&sz=64',
    description: 'ข่าวเศรษฐกิจ การเงิน อสังหาฯ และธุรกิจไทยระดับแนวหน้า',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'Marketing Oops!',
    feedUrl: 'https://www.marketingoops.com/feed/',
    siteUrl: 'https://www.marketingoops.com',
    folder: 'ธุรกิจ & การตลาด',
    favicon: 'https://www.google.com/s2/favicons?domain=marketingoops.com&sz=64',
    description: 'ข่าวการตลาดดิจิทัล แบรนด์ โฆษณา และเทรนด์ผู้บริโภค',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'Techsauce',
    feedUrl: 'https://techsauce.co/feed',
    siteUrl: 'https://techsauce.co',
    folder: 'ธุรกิจ & การตลาด',
    favicon: 'https://www.google.com/s2/favicons?domain=techsauce.co&sz=64',
    description: 'ข่าวสตาร์ทอัพ Tech Business และนวัตกรรมเอเชียตะวันออกเฉียงใต้',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'TechCrunch',
    feedUrl: 'https://techcrunch.com/feed/',
    siteUrl: 'https://techcrunch.com',
    folder: 'ธุรกิจ & การตลาด',
    favicon: 'https://www.google.com/s2/favicons?domain=techcrunch.com&sz=64',
    description: 'ข่าวสตาร์ทอัพ VC และธุรกิจเทคโนโลยีระดับโลก',
    lang: 'EN',
    popular: true,
  },

  // ไอที & แกดเจ็ต
  {
    title: 'BT beartai',
    feedUrl: 'https://www.beartai.com/feed',
    siteUrl: 'https://www.beartai.com',
    folder: 'ไอที & แกดเจ็ต',
    favicon: 'https://www.google.com/s2/favicons?domain=beartai.com&sz=64',
    description: 'รีวิวแกดเจ็ต ข่าวไอที รถยนต์ไฟฟ้า และเทคโนโลยีไทย',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'Ars Technica',
    feedUrl: 'https://feeds.arstechnica.com/arstechnica/index',
    siteUrl: 'https://arstechnica.com',
    folder: 'ไอที & แกดเจ็ต',
    favicon: 'https://www.google.com/s2/favicons?domain=arstechnica.com&sz=64',
    description: 'ข่าวและบทวิเคราะห์เทคโนโลยี วิทยาศาสตร์ และนโยบายไอทีเชิงลึก',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'WIRED',
    feedUrl: 'https://www.wired.com/feed/rss',
    siteUrl: 'https://www.wired.com',
    folder: 'ไอที & แกดเจ็ต',
    favicon: 'https://www.google.com/s2/favicons?domain=wired.com&sz=64',
    description: 'บทความเจาะลึกเทคโนโลยี ความปลอดภัยไซเบอร์ และวัฒนธรรมอนาคต',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'MIT Technology Review',
    feedUrl: 'https://www.technologyreview.com/feed/',
    siteUrl: 'https://www.technologyreview.com',
    folder: 'ไอที & แกดเจ็ต',
    favicon: 'https://www.google.com/s2/favicons?domain=technologyreview.com&sz=64',
    description: 'นิตยสารวิเคราะห์ AI และนวัตกรรมระดับโลกจาก MIT',
    lang: 'EN',
    popular: true,
  },

  // Apple & iPhone Duo
  {
    title: 'iMoD',
    feedUrl: 'https://www.iphonemod.net/feed',
    siteUrl: 'https://www.iphonemod.net',
    folder: 'Apple & iPhone Duo',
    favicon: 'https://www.google.com/s2/favicons?domain=iphonemod.net&sz=64',
    description: 'ข่าว iPhone, iPad, Mac, ทิปส์ใช้งาน iOS และรีวิวภาษาไทย',
    lang: 'TH',
    popular: true,
  },
  {
    title: 'MacThai',
    feedUrl: 'https://www.macthai.com/feed/',
    siteUrl: 'https://www.macthai.com',
    folder: 'Apple & iPhone Duo',
    favicon: 'https://www.google.com/s2/favicons?domain=macthai.com&sz=64',
    description: 'ข่าวสาวก Apple ภาษาไทย ครบทั้ง iPhone, Mac และสินค้าใหม่',
    lang: 'TH',
    popular: true,
  },
  {
    title: '9to5Mac',
    feedUrl: 'https://9to5mac.com/feed/',
    siteUrl: 'https://9to5mac.com',
    folder: 'Apple & iPhone Duo',
    favicon: 'https://www.google.com/s2/favicons?domain=9to5mac.com&sz=64',
    description: 'ข่าวด่วน Apple, iOS 27, iPhone Duo และรีวิวอุปกรณ์เสริม',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'Daring Fireball',
    feedUrl: 'https://daringfireball.net/feeds/main',
    siteUrl: 'https://daringfireball.net',
    folder: 'Apple & iPhone Duo',
    favicon: 'https://www.google.com/s2/favicons?domain=daringfireball.net&sz=64',
    description: 'บล็อกวิเคราะห์วงการ Apple และเทคโนโลยีระดับตำนานโดย John Gruber',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'MacStories',
    feedUrl: 'https://www.macstories.net/feed/',
    siteUrl: 'https://www.macstories.net',
    folder: 'Apple & iPhone Duo',
    favicon: 'https://www.google.com/s2/favicons?domain=macstories.net&sz=64',
    description: 'รีวิวแอป iOS/iPadOS/iPhone Duo และ Shortcuts แบบเจาะลึก',
    lang: 'EN',
  },

  // Dev, AI & วิทย์
  {
    title: 'Hacker News',
    feedUrl: 'https://hnrss.org/frontpage',
    siteUrl: 'https://news.ycombinator.com',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=news.ycombinator.com&sz=64',
    description: 'บทความวิศวกรรมซอฟต์แวร์ AI และสตาร์ทอัพยอดนิยมอันดับหนึ่งของ Dev',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'OpenAI News',
    feedUrl: 'https://openai.com/news/rss.xml',
    siteUrl: 'https://openai.com/news',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=openai.com&sz=64',
    description: 'ประกาศวิจัย โมเดล และอัปเดตล่าสุดจาก OpenAI',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'Google Blog',
    feedUrl: 'https://blog.google/rss/',
    siteUrl: 'https://blog.google',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=blog.google&sz=64',
    description: 'ข่าวสาร Gemini, Android, Search และ AI จาก Google โดยตรง',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'The GitHub Blog',
    feedUrl: 'https://github.blog/feed/',
    siteUrl: 'https://github.blog',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=github.blog&sz=64',
    description: 'อัปเดตเครื่องมือนักพัฒนา Open Source และวิศวกรรมซอฟต์แวร์',
    lang: 'EN',
    popular: true,
  },
  {
    title: 'Cloudflare Blog',
    feedUrl: 'https://blog.cloudflare.com/rss/',
    siteUrl: 'https://blog.cloudflare.com',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=blog.cloudflare.com&sz=64',
    description: 'บทความเจาะลึกอินเทอร์เน็ต Workers, Edge และความปลอดภัยไซเบอร์',
    lang: 'EN',
  },
  {
    title: 'Smashing Magazine',
    feedUrl: 'https://www.smashingmagazine.com/feed/',
    siteUrl: 'https://www.smashingmagazine.com',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=smashingmagazine.com&sz=64',
    description: 'บทความ UI/UX, CSS และ Frontend ระดับมืออาชีพ',
    lang: 'EN',
  },
  {
    title: 'Quanta Magazine',
    feedUrl: 'https://api.quantamagazine.org/feed/',
    siteUrl: 'https://www.quantamagazine.org',
    folder: 'Dev, AI & วิทย์',
    favicon: 'https://www.google.com/s2/favicons?domain=quantamagazine.org&sz=64',
    description: 'บทความวิทยาศาสตร์ คณิตศาสตร์ ฟิสิกส์ และ AI คุณภาพสูง',
    lang: 'EN',
    popular: true,
  },
];

const KNOWN_FOLDER_BY_URL = new Map<string, string>(
  [...STARTER_FEEDS, ...DISCOVER_CATALOG].map((f) => [
    f.feedUrl.toLowerCase().replace(/\/+$/, ''),
    f.folder,
  ]),
);

/**
 * Reorganize any user feed list into the 5 clean editorial categories.
 * Matches known feeds first, then uses lightweight domain/title heuristics for imported OPML feeds.
 */
export function suggestFolderForFeed(feed: FeedSource): string {
  const normalizedUrl = feed.feedUrl.toLowerCase().replace(/\/+$/, '');
  const exact = KNOWN_FOLDER_BY_URL.get(normalizedUrl);
  if (exact) return exact;

  const hay = `${feed.title} ${feed.feedUrl} ${feed.siteUrl} ${feed.description ?? ''}`.toLowerCase();

  if (/\b(apple|iphone|ipad|mac|ios|9to5mac|macrumors|macthai|iphonemod|daringfireball|macstories)\b/.test(hay)) {
    return 'Apple & iPhone Duo';
  }
  if (
    /\b(github|webkit|cloudflare|openai|anthropic|deepmind|hacker news|hnrss|dev|code|css|smashing|javascript|typescript|react|swift|rust|python|engineering|quanta|science|arxiv|ai)\b/.test(
      hay,
    )
  ) {
    return 'Dev, AI & วิทย์';
  }
  if (
    /\b(brandinside|prachachat|marketing|business|finance|invest|stock|econ|startup|techcrunch|techsauce|forbes|bloomberg|longtunman|money)\b/.test(
      hay,
    )
  ) {
    return 'ธุรกิจ & การตลาด';
  }
  if (
    /\b(blognone|beartai|verge|arstechnica|wired|droidsans|engadget|gizmodo|gadget|tech|technology|notebookspec|extremeit)\b/.test(
      hay,
    )
  ) {
    return 'ไอที & แกดเจ็ต';
  }
  if (
    /\b(bbc|nytimes|guardian|reuters|matter|momentum|matichon|workpoint|thairath|thaipbs|standard|prachatai|world|news)\b/.test(
      hay,
    )
  ) {
    return 'ข่าวไทย & โลก';
  }

  return feed.folder || 'ข่าวไทย & โลก';
}

export function reorganizeFeeds(feeds: FeedSource[]): {
  feeds: FeedSource[];
  movedCount: number;
} {
  let movedCount = 0;
  const next = feeds.map((feed) => {
    const suggested = suggestFolderForFeed(feed);
    if (suggested !== feed.folder) {
      movedCount += 1;
      return { ...feed, folder: suggested };
    }
    return feed;
  });
  return { feeds: next, movedCount };
}

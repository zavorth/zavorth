/**
 * The design connection card's locale catalog — the card's own copy in the
 * house's 37 languages, plus the contract every surface renders from.
 *
 * A surface resolves the operator's locale here first (fail-closed: an
 * unknown tag resolves to the EN entry, strings are never null); a locale
 * beyond the 37 rides the governed AI translation path on the workspace
 * route, which derives from the same EN canonical entries. The domain
 * carries the contract and the data, dependency-free — the canvas locale
 * system's own discipline.
 */

export interface DesignConnectionCardStrings {
  readonly connect: string;
  readonly connecting: string;
  readonly connected: string;
  readonly disconnect: string;
  readonly tokenPlaceholder: string;
  readonly tokenHelp: string;
}

export const ZAVORTH_DESIGN_CONNECTION_CARD_CATALOG_VERSION = '2026-10-26.card-locales-v1' as const;

const CATALOG: Readonly<Record<string, DesignConnectionCardStrings>> = {
  en: {
    connect: 'Connect',
    connecting: 'Connecting…',
    connected: 'Connected',
    disconnect: 'Disconnect',
    tokenPlaceholder: 'Paste your access token',
    tokenHelp: 'The token goes straight to the runtime - it never enters the conversation.',
  },
  pt: {
    connect: 'Conectar',
    connecting: 'Conectando…',
    connected: 'Conectado',
    disconnect: 'Desconectar',
    tokenPlaceholder: 'Cole seu token de acesso',
    tokenHelp: 'O token vai direto para o runtime - ele nunca entra na conversa.',
  },
  es: {
    connect: 'Conectar',
    connecting: 'Conectando…',
    connected: 'Conectado',
    disconnect: 'Desconectar',
    tokenPlaceholder: 'Pega tu token de acceso',
    tokenHelp: 'El token va directo al runtime - nunca entra en la conversación.',
  },
  fr: {
    connect: 'Connecter',
    connecting: 'Connexion…',
    connected: 'Connecté',
    disconnect: 'Déconnecter',
    tokenPlaceholder: "Collez votre jeton d'accès",
    tokenHelp: "Le jeton va directement au runtime - il n'entre jamais dans la conversation.",
  },
  de: {
    connect: 'Verbinden',
    connecting: 'Verbinden…',
    connected: 'Verbunden',
    disconnect: 'Trennen',
    tokenPlaceholder: 'Füge dein Zugriffstoken ein',
    tokenHelp: 'Das Token geht direkt an die Runtime - es kommt nie in das Gespräch.',
  },
  zh: {
    connect: '连接',
    connecting: '连接中…',
    connected: '已连接',
    disconnect: '断开连接',
    tokenPlaceholder: '粘贴你的访问令牌',
    tokenHelp: '令牌直达运行时——绝不会进入对话。',
  },
  'zh-hant': {
    connect: '連結',
    connecting: '連結中…',
    connected: '已連結',
    disconnect: '中斷連結',
    tokenPlaceholder: '貼上你的存取權杖',
    tokenHelp: '權杖直達執行環境——絕不會進入對話。',
  },
  ja: {
    connect: '接続',
    connecting: '接続中…',
    connected: '接続済み',
    disconnect: '切断',
    tokenPlaceholder: 'アクセストークンを貼り付けてください',
    tokenHelp: 'トークンはランタイムに直接送られ、会話に入ることはありません。',
  },
  ko: {
    connect: '연결',
    connecting: '연결 중…',
    connected: '연결됨',
    disconnect: '연결 해제',
    tokenPlaceholder: '액세스 토큰을 붙여넣으세요',
    tokenHelp: '토큰은 런타임으로 직접 전송되며 대화에는 절대 들어가지 않습니다.',
  },
  ru: {
    connect: 'Подключить',
    connecting: 'Подключение…',
    connected: 'Подключено',
    disconnect: 'Отключить',
    tokenPlaceholder: 'Вставьте ваш токен доступа',
    tokenHelp: 'Токен идёт прямо в среду выполнения - он никогда не попадает в диалог.',
  },
  it: {
    connect: 'Connetti',
    connecting: 'Connessione…',
    connected: 'Connesso',
    disconnect: 'Disconnetti',
    tokenPlaceholder: 'Incolla il tuo token di accesso',
    tokenHelp: 'Il token va direttamente al runtime - non entra mai nella conversazione.',
  },
  nl: {
    connect: 'Verbinden',
    connecting: 'Verbinden…',
    connected: 'Verbonden',
    disconnect: 'Verbreken',
    tokenPlaceholder: 'Plak je toegangstoken',
    tokenHelp: 'Het token gaat direct naar de runtime - het komt nooit in het gesprek.',
  },
  pl: {
    connect: 'Połącz',
    connecting: 'Łączenie…',
    connected: 'Połączono',
    disconnect: 'Rozłącz',
    tokenPlaceholder: 'Wklej swój token dostępu',
    tokenHelp: 'Token trafia bezpośrednio do środowiska uruchomieniowego - nigdy nie trafia do rozmowy.',
  },
  tr: {
    connect: 'Bağlan',
    connecting: 'Bağlanıyor…',
    connected: 'Bağlandı',
    disconnect: 'Bağlantıyı kes',
    tokenPlaceholder: 'Erişim belirtecini yapıştırın',
    tokenHelp: 'Belirteç doğrudan çalışma zamanına gider - asla konuşmaya girmez.',
  },
  sv: {
    connect: 'Anslut',
    connecting: 'Ansluter…',
    connected: 'Ansluten',
    disconnect: 'Koppla ifrån',
    tokenPlaceholder: 'Klistra in din åtkomsttoken',
    tokenHelp: 'Token går direkt till körningen - den hamnar aldrig i konversationen.',
  },
  da: {
    connect: 'Tilslut',
    connecting: 'Tilslutter…',
    connected: 'Tilsluttet',
    disconnect: 'Frakobl',
    tokenPlaceholder: 'Indsæt din adgangstoken',
    tokenHelp: 'Token går direkte til kørselsmiljøet - det kommer aldrig ind i samtalen.',
  },
  no: {
    connect: 'Koble til',
    connecting: 'Kobler til…',
    connected: 'Tilkoblet',
    disconnect: 'Koble fra',
    tokenPlaceholder: 'Lim inn tilgangstokenen din',
    tokenHelp: 'Tokenen går rett til kjøretidsmiljøet - den kommer aldri inn i samtalen.',
  },
  fi: {
    connect: 'Yhdistä',
    connecting: 'Yhdistetään…',
    connected: 'Yhdistetty',
    disconnect: 'Katkaise',
    tokenPlaceholder: 'Liitä pääsytunnuksesi',
    tokenHelp: 'Tunnus menee suoraan suoritusympäristöön - se ei koskaan päädy keskusteluun.',
  },
  cs: {
    connect: 'Připojit',
    connecting: 'Připojuje se…',
    connected: 'Připojeno',
    disconnect: 'Odpojit',
    tokenPlaceholder: 'Vložte svůj přístupový token',
    tokenHelp: 'Token jde přímo do běhového prostředí - nikdy se nedostane do konverzace.',
  },
  el: {
    connect: 'Σύνδεση',
    connecting: 'Σύνδεση…',
    connected: 'Συνδεδεμένο',
    disconnect: 'Αποσύνδεση',
    tokenPlaceholder: 'Επικολλήστε το token πρόσβασής σας',
    tokenHelp: 'Το token πηγαίνει απευθείας στο runtime - δεν μπαίνει ποτέ στη συνομιλία.',
  },
  he: {
    connect: 'חבר',
    connecting: 'מתחבר…',
    connected: 'מחובר',
    disconnect: 'התנתק',
    tokenPlaceholder: 'הדבק את אסימון הגישה שלך',
    tokenHelp: 'האסימון נשלח ישירות לסביבת הריצה - הוא לעולם לא נכנס לשיחה.',
  },
  hi: {
    connect: 'कनेक्ट करें',
    connecting: 'कनेक्ट हो रहा है…',
    connected: 'कनेक्टेड',
    disconnect: 'डिस्कनेक्ट करें',
    tokenPlaceholder: 'अपना ऐक्सेस टोकन पेस्ट करें',
    tokenHelp: 'टोकन सीधे रनटाइम तक जाता है - यह कभी बातचीत में नहीं आता।',
  },
  bn: {
    connect: 'সংযুক্ত করুন',
    connecting: 'সংযুক্ত হচ্ছে…',
    connected: 'সংযুক্ত',
    disconnect: 'সংযোগ বিচ্ছিন্ন করুন',
    tokenPlaceholder: 'আপনার অ্যাক্সেস টোকেন পেস্ট করুন',
    tokenHelp: 'টোকেন সরাসরি রানটাইমে যায় - এটি কখনও কথোপকথনে প্রবেশ করে না।',
  },
  id: {
    connect: 'Hubungkan',
    connecting: 'Menghubungkan…',
    connected: 'Terhubung',
    disconnect: 'Putuskan',
    tokenPlaceholder: 'Tempel token akses Anda',
    tokenHelp: 'Token langsung dikirim ke runtime - tidak pernah masuk ke percakapan.',
  },
  ms: {
    connect: 'Sambung',
    connecting: 'Menyambung…',
    connected: 'Disambungkan',
    disconnect: 'Putuskan',
    tokenPlaceholder: 'Tampal token akses anda',
    tokenHelp: 'Token dihantar terus ke runtime - ia tidak pernah masuk ke dalam perbualan.',
  },
  vi: {
    connect: 'Kết nối',
    connecting: 'Đang kết nối…',
    connected: 'Đã kết nối',
    disconnect: 'Ngắt kết nối',
    tokenPlaceholder: 'Dán mã truy cập của bạn',
    tokenHelp: 'Mã được gửi thẳng tới môi trường chạy - không bao giờ lọt vào cuộc trò chuyện.',
  },
  th: {
    connect: 'เชื่อมต่อ',
    connecting: 'กำลังเชื่อมต่อ…',
    connected: 'เชื่อมต่อแล้ว',
    disconnect: 'ยกเลิกการเชื่อมต่อ',
    tokenPlaceholder: 'วางโทเคนการเข้าถึงของคุณ',
    tokenHelp: 'โทเคนถูกส่งตรงไปที่รันไทม์ และไม่เข้าสู่การสนทนาเด็ดขาด',
  },
  uk: {
    connect: 'Підключити',
    connecting: 'Підключення…',
    connected: 'Підключено',
    disconnect: 'Відключити',
    tokenPlaceholder: 'Вставте ваш токен доступу',
    tokenHelp: 'Токен іде прямо до середовища виконання - він ніколи не потрапляє до розмови.',
  },
  ro: {
    connect: 'Conectează',
    connecting: 'Se conectează…',
    connected: 'Conectat',
    disconnect: 'Deconectează',
    tokenPlaceholder: 'Lipește jetonul tău de acces',
    tokenHelp: 'Jetonul merge direct la runtime - nu intră niciodată în conversație.',
  },
  hu: {
    connect: 'Csatlakozás',
    connecting: 'Csatlakozás…',
    connected: 'Csatlakoztatva',
    disconnect: 'Leválasztás',
    tokenPlaceholder: 'Illeszd be a hozzáférési tokenedet',
    tokenHelp: 'A token közvetlenül a futtatókörnyezethez megy - soha nem kerül a beszélgetésbe.',
  },
  sk: {
    connect: 'Pripojiť',
    connecting: 'Pripája sa…',
    connected: 'Pripojené',
    disconnect: 'Odpojiť',
    tokenPlaceholder: 'Prilepte svoj prístupový token',
    tokenHelp: 'Token ide priamo do behového prostredia - nikdy sa nedostane do konverzácie.',
  },
  bg: {
    connect: 'Свързване',
    connecting: 'Свързва се…',
    connected: 'Свързано',
    disconnect: 'Прекъсване',
    tokenPlaceholder: 'Поставете вашия код за достъп',
    tokenHelp: 'Кодът отива директно към средата за изпълнение - никога не влиза в разговора.',
  },
  ar: {
    connect: 'اربط',
    connecting: 'جارٍ الربط…',
    connected: 'مرتبط',
    disconnect: 'افصل',
    tokenPlaceholder: 'الصق رمز الوصول الخاص بك',
    tokenHelp: 'يذهب الرمز مباشرة إلى بيئة التشغيل - ولا يدخل المحادثة أبدًا.',
  },
  fa: {
    connect: 'متصل کنید',
    connecting: 'در حال اتصال…',
    connected: 'متصل',
    disconnect: 'قطع اتصال',
    tokenPlaceholder: 'توکن دسترسی خود را جای‌گذاری کنید',
    tokenHelp: 'توکن مستقیماً به محیط اجرا می‌رود - هرگز وارد گفتگو نمی‌شود.',
  },
  af: {
    connect: 'Koppel',
    connecting: 'Koppel tans…',
    connected: 'Gekoppel',
    disconnect: 'Ontkoppel',
    tokenPlaceholder: 'Plak jou toegangstoken',
    tokenHelp: 'Die token gaan direk na die uitvoeringsomgewing - dit kom nooit in die gesprek nie.',
  },
  ga: {
    connect: 'Ceangail',
    connecting: 'Ag ceangal…',
    connected: 'Ceangailte',
    disconnect: 'Dícheangail',
    tokenPlaceholder: 'Greamaigh do chomhartha rochtana',
    tokenHelp: 'Téann an comhartha díreach go dtí an runtime - ní théann sé riamh isteach sa chomhrá.',
  },
  phi: {
    connect: 'Iugnay',
    connecting: 'Nag-uugnay…',
    connected: 'Nakaugnay',
    disconnect: 'Ihihiwalay',
    tokenPlaceholder: 'I-paste ang iyong token ng pag-access',
    tokenHelp: 'Ang token ay direktang pumapasok sa runtime - hindi ito kailanman pumapasok sa usapan.',
  },
};

/** Every locale the static catalog carries — the house's 37, no privileges. */
export const DESIGN_CONNECTION_CARD_LOCALES: readonly string[] = Object.keys(CATALOG).sort();

/** Canonicalizes a BCP-47-ish tag: 'pt-BR' / 'PT-BR' -> 'pt-BR', 'TR' -> 'tr'. */
export function normalizeDesignConnectionCardLocaleTag(tag: string): string {
  const trimmed = tag.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  const separatorIndex = trimmed.indexOf('-');
  if (separatorIndex === -1) {
    return trimmed.toLowerCase();
  }
  return `${trimmed.slice(0, separatorIndex).toLowerCase()}-${trimmed.slice(separatorIndex + 1).toUpperCase()}`;
}

/** True when the tag (or its language subtag) is covered by the static catalog. */
export function isDesignConnectionCardLocale(tag: string): boolean {
  const normalized = normalizeDesignConnectionCardLocaleTag(tag);
  if (normalized.length === 0) {
    return false;
  }
  if (normalized in CATALOG || normalized.toLowerCase() in CATALOG) {
    return true;
  }
  return normalized.slice(0, normalized.indexOf('-')) in CATALOG;
}

/**
 * The card's strings for the operator's locale. Fail-closed: an unknown tag
 * resolves to the EN entry — strings are never null, never partial. Script
 * subtags match case-insensitively so the browser's 'zh-Hant' finds the
 * catalog's 'zh-hant'.
 */
export function resolveDesignConnectionCardStrings(tag: string): DesignConnectionCardStrings {
  const normalized = normalizeDesignConnectionCardLocaleTag(tag);
  if (normalized in CATALOG) {
    return CATALOG[normalized];
  }
  const folded = normalized.toLowerCase();
  if (folded in CATALOG) {
    return CATALOG[folded];
  }
  const language = normalized.slice(0, normalized.indexOf('-'));
  if (language in CATALOG) {
    return CATALOG[language];
  }
  return CATALOG.en;
}

/** The EN canonical as translatable entries — what the AI path derives from. */
export const DESIGN_CONNECTION_CARD_TRANSLATABLE_ENTRIES: ReadonlyArray<{ key: string; value: string }> = (
  Object.entries(CATALOG.en) as Array<[string, string]>
).map(([key, value]) => ({ key, value }));

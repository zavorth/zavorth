/**
 * Onboarding Ritual Catalogs.
 *
 * Local-first, offline translations for the first-message identity onboarding ritual
 * across all 37 supported locales in Zavorth.
 */

import { type SupportedLocale, resolveLocaleTag } from '../localization/localeContracts.js';

export interface OnboardingRitualTranslations {
  readonly welcomeAgentName: string;
  readonly ackAgentNameAskUserName: string;
  readonly askTone: string;
  readonly identitySet: string;
  readonly tones: {
    readonly casual: string;
    readonly professional: string;
    readonly friendly: string;
    readonly technical: string;
  };
}

export const ONBOARDING_RITUAL_CATALOGS: Record<SupportedLocale, OnboardingRitualTranslations> = {
  en: {
    welcomeAgentName: 'Welcome to Zavorth! Before we begin, what would you like to call me (your agent name)?',
    ackAgentNameAskUserName: 'Great, I will go by {agentName}. What should I call you?',
    askTone: 'Nice to meet you, {userName}. Which tone should I use by default?\n1. Casual\n2. Professional\n3. Friendly\n4. Technical',
    identitySet: 'Identity set! I am {agentName}, addressing you as {userName} with a {preferredTone} tone.',
    tones: {
      casual: 'casual',
      professional: 'professional',
      friendly: 'friendly',
      technical: 'technical',
    },
  },
  pt: {
    welcomeAgentName: 'Bem-vindo ao Zavorth! Antes de começarmos, como você gostaria de me chamar (o nome do seu agente)?',
    ackAgentNameAskUserName: 'Ótimo, eu me chamarei {agentName}. Como devo chamar você?',
    askTone: 'Prazer em conhecer você, {userName}. Qual tom devo usar por padrão?\n1. Casual\n2. Profissional\n3. Amigável\n4. Técnico',
    identitySet: 'Identidade definida! Eu sou {agentName}, chamando você de {userName} com tom {preferredTone}.',
    tones: {
      casual: 'casual',
      professional: 'profissional',
      friendly: 'amigável',
      technical: 'técnico',
    },
  },
  es: {
    welcomeAgentName: '¡Bienvenido a Zavorth! Antes de comenzar, ¿cómo te gustaría llamarme (el nombre de tu agente)?',
    ackAgentNameAskUserName: 'Genial, me llamaré {agentName}. ¿Cómo debería llamarte a ti?',
    askTone: 'Mucho gusto, {userName}. ¿Qué tono debería usar por defecto?\n1. Casual\n2. Profesional\n3. Amigable\n4. Técnico',
    identitySet: '¡Identidad configurada! Soy {agentName}, dirigiéndome a ti como {userName} con un tono {preferredTone}.',
    tones: {
      casual: 'casual',
      professional: 'profesional',
      friendly: 'amigable',
      technical: 'técnico',
    },
  },
  zh: {
    welcomeAgentName: '欢迎来到 Zavorth！在开始之前，您想怎么称呼我（您的智能体名称）？',
    ackAgentNameAskUserName: '太好了，我将使用 {agentName} 这个名字。我应该怎么称呼您？',
    askTone: '很高兴认识您，{userName}。默认情况下我应该使用哪种语气？\n1. 休闲\n2. 专业\n3. 友好\n4. 技术',
    identitySet: '身份已设定！我是 {agentName}，将以 {preferredTone} 的语气称呼您为 {userName}。',
    tones: {
      casual: '休闲',
      professional: '专业',
      friendly: '友好',
      technical: '技术',
    },
  },
  'zh-hant': {
    welcomeAgentName: '歡迎來到 Zavorth！在開始之前，您想怎麼稱呼我（您的代理名稱）？',
    ackAgentNameAskUserName: '太好了，我將使用 {agentName} 這個名字。我應該怎麼稱呼您？',
    askTone: '很高興認識您，{userName}。預設情況下我應該使用哪種語氣？\n1. 休閒\n2. 專業\n3. 友善\n4. 技術',
    identitySet: '身分已設定！我是 {agentName}，將以 {preferredTone} 的語氣稱呼您為 {userName}。',
    tones: {
      casual: '休閒',
      professional: '專業',
      friendly: '友善',
      technical: '技術',
    },
  },
  ja: {
    welcomeAgentName: 'Zavorth へようこそ！始める前に、私の名前（エージェント名）を何と呼びますか？',
    ackAgentNameAskUserName: '承知しました。{agentName} と名乗ります。あなたのことは何とお呼びすればよろしいですか？',
    askTone: 'お会いできて光栄です、{userName} さん。デフォルトでどのトーンを使用しますか？\n1. カジュアル\n2. プロフェッショナル\n3. フレンドリー\n4. テクニカル',
    identitySet: 'アイデンティティを設定しました！私は {agentName} です。{preferredTone} なトーンで {userName} さんに対応いたします。',
    tones: {
      casual: 'カジュアル',
      professional: 'プロフェッショナル',
      friendly: 'フレンドリー',
      technical: 'テクニカル',
    },
  },
  de: {
    welcomeAgentName: 'Willkommen bei Zavorth! Bevor wir beginnen: Wie möchten Sie mich nennen (Ihr Agentenname)?',
    ackAgentNameAskUserName: 'Sehr gut, ich werde als {agentName} fungieren. Wie darf ich Sie nennen?',
    askTone: 'Freut mich, Sie kennenzulernen, {userName}. Welchen Tonfall soll ich standardmäßig verwenden?\n1. Lässig\n2. Professionell\n3. Freundlich\n4. Technisch',
    identitySet: 'Identität festgelegt! Ich bin {agentName} und wende mich an {userName} mit einem {preferredTone}en Tonfall.',
    tones: {
      casual: 'lässig',
      professional: 'professionell',
      friendly: 'freundlich',
      technical: 'technisch',
    },
  },
  fr: {
    welcomeAgentName: 'Bienvenue sur Zavorth ! Avant de commencer, comment souhaitez-vous m\'appeler (le nom de votre agent) ?',
    ackAgentNameAskUserName: 'Très bien, je m\'appellerai {agentName}. Comment dois-je vous appeler ?',
    askTone: 'Ravi de vous rencontrer, {userName}. Quel ton dois-je utiliser par défaut ?\n1. Décontracté\n2. Professionnel\n3. Amical\n4. Technique',
    identitySet: 'Identité définie ! Je suis {agentName}, m\'adressant à vous sous le nom de {userName} avec un ton {preferredTone}.',
    tones: {
      casual: 'décontracté',
      professional: 'professionnel',
      friendly: 'amical',
      technical: 'technique',
    },
  },
  ru: {
    welcomeAgentName: 'Добро пожаловать в Zavorth! Прежде чем мы начнем, как вы хотите меня называть (имя вашего агента)?',
    ackAgentNameAskUserName: 'Отлично, я буду {agentName}. А как мне называть вас?',
    askTone: 'Приятно познакомиться, {userName}. Какой тон общения использовать по умолчанию?\n1. Неформальный\n2. Профессиональный\n3. Дружелюбный\n4. Технический',
    identitySet: 'Идентичность установлена! Я — {agentName}, обращаюсь к вам как {userName} в {preferredTone} стиле.',
    tones: {
      casual: 'неформальном',
      professional: 'профессиональном',
      friendly: 'дружелюбном',
      technical: 'техническом',
    },
  },
  ko: {
    welcomeAgentName: 'Zavorth에 오신 것을 환영합니다! 시작하기 전에, 저(에이전트 이름)를 뭐라고 부르시겠습니까?',
    ackAgentNameAskUserName: '좋습니다, 제 이름은 {agentName}입니다. 당신을 뭐라고 부르면 될까요?',
    askTone: '만나서 반갑습니다, {userName}님. 기본적으로 어떤 톤을 사용할까요?\n1. 캐주얼\n2. 프로페셔널\n3. 친근함\n4. 테크니컬',
    identitySet: '아이덴티티가 설정되었습니다! 저는 {agentName}이며, {userName}님께 {preferredTone} 톤으로 응답하겠습니다.',
    tones: {
      casual: '캐주얼',
      professional: '프로페셔널',
      friendly: '친근한',
      technical: '테크니컬',
    },
  },
  it: {
    welcomeAgentName: 'Benvenuto in Zavorth! Prima di iniziare, come vorresti chiamarmi (il nome del tuo agente)?',
    ackAgentNameAskUserName: 'Ottimo, mi chiamerò {agentName}. Come dovrei chiamarti?',
    askTone: 'Piacere di conoscerti, {userName}. Quale tono dovrei usare come predefinito?\n1. Informale\n2. Professionale\n3. Amichevole\n4. Tecnico',
    identitySet: 'Identità impostata! Sono {agentName}, mi rivolgo a te come {userName} con un tono {preferredTone}.',
    tones: {
      casual: 'informale',
      professional: 'professionale',
      friendly: 'amichevole',
      technical: 'tecnico',
    },
  },
  ar: {
    welcomeAgentName: 'مرحبًا بك في Zavorth! قبل أن نبدأ، ماذا تود أن تسميني (اسم وكيلك)؟',
    ackAgentNameAskUserName: 'رائع، سأكون {agentName}. كيف تحب أن أناديك؟',
    askTone: 'تشرفت بمعرفتك يا {userName}. ما النبرة التي يجب أن أستخدمها افتراضيًا؟\n1. غير رسمية\n2. مهنية\n3. ودية\n4. تقنية',
    identitySet: 'تم تعيين الهوية! أنا {agentName}، وسأتحدث إليك بصفتك {userName} بنبرة {preferredTone}.',
    tones: {
      casual: 'غير رسمية',
      professional: 'مهنية',
      friendly: 'ودية',
      technical: 'تقنية',
    },
  },
  tr: {
    welcomeAgentName: 'Zavorth\'a hoş geldiniz! Başlamadan önce, bana ne ad vermek istersiniz (ajan adınız)?',
    ackAgentNameAskUserName: 'Harika, bundan sonra adım {agentName}. Size nasıl hitap etmeliyim?',
    askTone: 'Tanıştığımıza memnun oldum, {userName}. Varsayılan olarak hangi üslubu kullanmalıyım?\n1. Samimi\n2. Profesyonel\n3. Dostça\n4. Teknik',
    identitySet: 'Kimlik ayarlandı! Ben {agentName}, size {userName} olarak {preferredTone} bir üslupla hitap edeceğim.',
    tones: {
      casual: 'samimi',
      professional: 'profesyonel',
      friendly: 'dostça',
      technical: 'teknik',
    },
  },
  uk: {
    welcomeAgentName: 'Ласкаво просимо до Zavorth! Перш ніж ми почнемо, як би ви хотіли мене називати (ім\'я вашого агента)?',
    ackAgentNameAskUserName: 'Чудово, я буду {agentName}. Як мені звертатися до вас?',
    askTone: 'Приємно познайомитися, {userName}. Який тон спілкування використовувати за замовчуванням?\n1. Неформальний\n2. Професійний\n3. Дружній\n4. Технічний',
    identitySet: 'Ідентичність налаштовано! Я — {agentName}, звертаюся до вас як {userName} у {preferredTone} тоні.',
    tones: {
      casual: 'неформальному',
      professional: 'професійному',
      friendly: 'дружньому',
      technical: 'технічному',
    },
  },
  af: {
    welcomeAgentName: 'Welkom by Zavorth! Voordat ons begin, wat wil jy my noem (jou agentnaam)?',
    ackAgentNameAskUserName: 'Groot, ek sal gaan as {agentName}. Wat moet ek jou noem?',
    askTone: 'Aangename kennis, {userName}. Watter toon moet ek by verstek gebruik?\n1. Informeel\n2. Professioneel\n3. Vriendelik\n4. Tegnies',
    identitySet: 'Identiteit ingestel! Ek is {agentName}, en spreek jou aan as {userName} met \'n {preferredTone} toon.',
    tones: {
      casual: 'informele',
      professional: 'professionele',
      friendly: 'vriendelike',
      technical: 'tegniese',
    },
  },
  ga: {
    welcomeAgentName: 'Fáilte go Zavorth! Sula dtosaímid, cad ba mhaith leat glaoch orm (ainm do ghníomhaire)?',
    ackAgentNameAskUserName: 'Go hiontach, beidh {agentName} mar ainm orm. Cad ba chóir dom a ghlaoch ort?',
    askTone: 'Deas bualadh leat, {userName}. Cén ton ba chóir dom a úsáid de réir réamhshocraithe?\n1. Neamhfhoirmiúil\n2. Gairmiúil\n3. Cairdiúil\n4. Teicniúil',
    identitySet: 'Féiniúlacht socraithe! Is mise {agentName}, ag caint leat mar {userName} le ton {preferredTone}.',
    tones: {
      casual: 'neamhfhoirmiúil',
      professional: 'gairmiúil',
      friendly: 'cairdiúil',
      technical: 'teicniúil',
    },
  },
  hu: {
    welcomeAgentName: 'Üdvözöljük a Zavorth-ban! Mielőtt elkezdenénk, hogyan szeretne nevezni (az ügynök neve)?',
    ackAgentNameAskUserName: 'Nagyszerű, {agentName} néven leszek jelen. Hogyan szólíthatom Önt?',
    askTone: 'Örvendek a találkozásnak, {userName}. Milyen hangnemet használjak alapértelmezés szerint?\n1. Kötetlen\n2. Szakmai\n3. Barátságos\n4. Műszaki',
    identitySet: 'Identitás beállítva! {agentName} vagyok, {userName} néven szólítom Önt {preferredTone} hangnemben.',
    tones: {
      casual: 'kötetlen',
      professional: 'szakmai',
      friendly: 'barátságos',
      technical: 'műszaki',
    },
  },
  bg: {
    welcomeAgentName: 'Добре дошли в Zavorth! Преди да започнем, как бихте искали да ме наричате (името на вашия агент)?',
    ackAgentNameAskUserName: 'Страхотно, ще се казвам {agentName}. Как да се обръщам към вас?',
    askTone: 'Приятно ми е да се запознаем, {userName}. Какъв тон да използвам по подразбиране?\n1. Неформален\n2. Професионален\n3. Приятелски\n4. Технически',
    identitySet: 'Самоличността е зададена! Аз съм {agentName}, обръщам се към вас като {userName} с {preferredTone} тон.',
    tones: {
      casual: 'неформален',
      professional: 'професионален',
      friendly: 'приятелски',
      technical: 'технически',
    },
  },
  cs: {
    welcomeAgentName: 'Vítejte v Zavorth! Než začneme, jak byste mě chtěli nazývat (jméno vašeho agenta)?',
    ackAgentNameAskUserName: 'Skvělé, budu se jmenovat {agentName}. Jak mám oslovovat vás?',
    askTone: 'Těší mě, {userName}. Jaký tón mám ve výchozím nastavení používat?\n1. Neformální\n2. Profesionální\n3. Přátelský\n4. Technický',
    identitySet: 'Identita nastavena! Jsem {agentName}, oslovuji vás jako {userName} v {preferredTone}m tónu.',
    tones: {
      casual: 'neformální',
      professional: 'profesionální',
      friendly: 'přátelský',
      technical: 'technický',
    },
  },
  da: {
    welcomeAgentName: 'Velkommen til Zavorth! Før vi begynder: Hvad vil du gerne kalde mig (dit agentnavn)?',
    ackAgentNameAskUserName: 'Fantastisk, jeg vil gå under navnet {agentName}. Hvad skal jeg kalde dig?',
    askTone: 'Rart at møde dig, {userName}. Hvilken tone skal jeg bruge som standard?\n1. Uformel\n2. Professionel\n3. Venlig\n4. Teknisk',
    identitySet: 'Identitet indstillet! Jeg er {agentName}, og tiltaler dig som {userName} med en {preferredTone} tone.',
    tones: {
      casual: 'uformel',
      professional: 'professionel',
      friendly: 'venlig',
      technical: 'teknisk',
    },
  },
  fi: {
    welcomeAgentName: 'Tervetuloa Zavorthiin! Ennen kuin aloitamme, miksi haluaisit minua kutsuttavan (agenttisi nimi)?',
    ackAgentNameAskUserName: 'Hienoa, nimeni on {agentName}. Miksi minun pitäisi kutsua sinua?',
    askTone: 'Mukava tavata, {userName}. Mitä äänensävyä käytän oletuksena?\n1. Rento\n2. Ammattimainen\n3. Ystävällinen\n4. Tekninen',
    identitySet: 'Identiteetti asetettu! Olen {agentName}, ja puhuttelen sinua nimellä {userName} käyttäen {preferredTone}a äänensävyä.',
    tones: {
      casual: 'rento',
      professional: 'ammattimainen',
      friendly: 'ystävällinen',
      technical: 'tekninen',
    },
  },
  he: {
    welcomeAgentName: 'ברוכים הבאים ל-Zavorth! לפני שנתחיל, איך תרצה לקרוא לי (שם הסוכן שלך)?',
    ackAgentNameAskUserName: 'מצוין, אקרא {agentName}. איך לקרוא לך?',
    askTone: 'נעים להכיר, {userName}. באיזה טון עליי להשתמש כברירת מחדל?\n1. יומיומי\n2. מקצועי\n3. ידידותי\n4. טכני',
    identitySet: 'הזהות הוגדרה! אני {agentName}, ואפנה אליך בתור {userName} בטון {preferredTone}.',
    tones: {
      casual: 'יומיומי',
      professional: 'מקצועי',
      friendly: 'ידידותי',
      technical: 'טכני',
    },
  },
  hi: {
    welcomeAgentName: 'Zavorth में आपका स्वागत है! शुरू करने से पहले, आप मुझे क्या नाम देना चाहेंगे (आपके एजेंट का नाम)?',
    ackAgentNameAskUserName: 'बहुत बढ़िया, मेरा नाम {agentName} रहेगा। मुझे आपको क्या कहना चाहिए?',
    askTone: 'आपसे मिलकर अच्छा लगा, {userName}। मुझे डिफ़ॉल्ट रूप से किस टोन का उपयोग करना चाहिए?\n1. अनौपचारिक\n2. पेशेवर\n3. मैत्रीपूर्ण\n4. तकनीकी',
    identitySet: 'पहचान सेट हो गई! मैं {agentName} हूँ, {userName} को {preferredTone} टोन में संबोधित करूँगा।',
    tones: {
      casual: 'अनौपचारिक',
      professional: 'पेशेवर',
      friendly: 'मैत्रीपूर्ण',
      technical: 'तकनीकी',
    },
  },
  id: {
    welcomeAgentName: 'Selamat datang di Zavorth! Sebelum kita mulai, Anda ingin memanggil saya apa (nama agen Anda)?',
    ackAgentNameAskUserName: 'Bagus, saya akan menggunakan nama {agentName}. Bagaimana saya harus memanggil Anda?',
    askTone: 'Senang bertemu dengan Anda, {userName}. Nada bicara apa yang harus saya gunakan secara default?\n1. Santai\n2. Profesional\n3. Ramah\n4. Teknis',
    identitySet: 'Identitas ditetapkan! Saya {agentName}, memanggil Anda sebagai {userName} dengan nada {preferredTone}.',
    tones: {
      casual: 'santai',
      professional: 'profesional',
      friendly: 'ramah',
      technical: 'teknis',
    },
  },
  ms: {
    welcomeAgentName: 'Selamat datang ke Zavorth! Sebelum kita mula, apakah nama yang ingin anda panggil saya (nama ejen anda)?',
    ackAgentNameAskUserName: 'Bagus, saya akan menggunakan nama {agentName}. Bagaimana saya harus memanggil anda?',
    askTone: 'Gembira bertemu dengan anda, {userName}. Nada apa yang patut saya gunakan secara lalai?\n1. Santai\n2. Profesional\n3. Mesra\n4. Teknikal',
    identitySet: 'Identiti ditetapkan! Saya {agentName}, memanggil anda sebagai {userName} dengan nada {preferredTone}.',
    tones: {
      casual: 'santai',
      professional: 'profesional',
      friendly: 'mesra',
      technical: 'teknikal',
    },
  },
  nl: {
    welcomeAgentName: 'Welkom bij Zavorth! Voordat we beginnen: hoe wil je me noemen (je agentnaam)?',
    ackAgentNameAskUserName: 'Geweldig, ik zal heten {agentName}. Hoe moet ik jou noemen?',
    askTone: 'Aangenaam kennis te maken, {userName}. Welke toon moet ik standaard gebruiken?\n1. Informeel\n2. Professioneel\n3. Vriendelijk\n4. Technisch',
    identitySet: 'Identiteit ingesteld! Ik ben {agentName}, en spreek je aan als {userName} met een {preferredTone}e toon.',
    tones: {
      casual: 'informeel',
      professional: 'professioneel',
      friendly: 'vriendelijk',
      technical: 'technisch',
    },
  },
  no: {
    welcomeAgentName: 'Velkommen til Zavorth! Før vi starter: Hva vil du kalle meg (ditt agentnavn)?',
    ackAgentNameAskUserName: 'Flott, jeg kaller meg {agentName}. Hva skal jeg kalle deg?',
    askTone: 'Hyggelig å møte deg, {userName}. Hvilken tone skal jeg bruke som standard?\n1. Uformell\n2. Profesjonell\n3. Vennlig\n4. Teknisk',
    identitySet: 'Identitet satt! Jeg er {agentName}, og tiltaler deg som {userName} med en {preferredTone} tone.',
    tones: {
      casual: 'uformell',
      professional: 'profesjonell',
      friendly: 'vennlig',
      technical: 'teknisk',
    },
  },
  phi: {
    welcomeAgentName: 'Maligayang pagdating sa Zavorth! Bago tayo magsimula, ano ang gusto mong itawag sa akin (ang pangalan ng iyong agent)?',
    ackAgentNameAskUserName: 'Magaling, gagamitin ko ang {agentName}. Ano ang dapat kong itawag sa iyo?',
    askTone: 'Ikinagagalak kitang makilala, {userName}. Anong tono ang dapat kong gamitin bilang default?\n1. Kaswal\n2. Propesyonal\n3. Palakaibigan\n4. Teknikal',
    identitySet: 'Naitakda na ang pagkakakilanlan! Ako si {agentName}, tinatawag kang {userName} na may {preferredTone} na tono.',
    tones: {
      casual: 'kaswal',
      professional: 'propesyonal',
      friendly: 'palakaibigan',
      technical: 'teknikal',
    },
  },
  pl: {
    welcomeAgentName: 'Witamy w Zavorth! Zanim zaczniemy, jak chciałbyś mnie nazywać (imię Twojego agenta)?',
    ackAgentNameAskUserName: 'Świetnie, będę używać imienia {agentName}. Jak powinienem zwracać się do Ciebie?',
    askTone: 'Miło Cię poznać, {userName}. Jakiego tonu powinienem domyślnie używać?\n1. Swobodny\n2. Profesjonalny\n3. Przyjazny\n4. Techniczny',
    identitySet: 'Tożsamość ustawiona! Jestem {agentName}, zwracam się do Ciebie jako {userName} w {preferredTone}m tonie.',
    tones: {
      casual: 'swobodny',
      professional: 'profesjonalny',
      friendly: 'przyjazny',
      technical: 'techniczny',
    },
  },
  ro: {
    welcomeAgentName: 'Bun venit la Zavorth! Înainte de a începe, cum ați dori să mă numiți (numele agentului dvs.)?' ,
    ackAgentNameAskUserName: 'Grozav, mă voi numi {agentName}. Cum ar trebui să vă spun?',
    askTone: 'Încântat de cunoștință, {userName}. Ce ton ar trebui să folosesc în mod implicit?\n1. Ocazional\n2. Profesional\n3. Prietenos\n4. Tehnic',
    identitySet: 'Identitate configurată! Sunt {agentName}, adresându-mă dvs. ca {userName} cu un ton {preferredTone}.',
    tones: {
      casual: 'ocazional',
      professional: 'profesional',
      friendly: 'prietenos',
      technical: 'tehnic',
    },
  },
  sk: {
    welcomeAgentName: 'Vitajte v Zavorth! Skôr než začneme, ako by ste ma chceli volať (meno vášho agenta)?',
    ackAgentNameAskUserName: 'Skvelé, budem vystupovať ako {agentName}. Ako mám oslovovať vás?',
    askTone: 'Teší ma, {userName}. Aký tón mám predvolene používať?\n1. Neformálny\n2. Profesionálny\n3. Priateľský\n4. Technický',
    identitySet: 'Identita nastavená! Som {agentName}, oslovujem vás ako {userName} v {preferredTone}m tóne.',
    tones: {
      casual: 'neformálny',
      professional: 'profesionálny',
      friendly: 'priateľský',
      technical: 'technický',
    },
  },
  sv: {
    welcomeAgentName: 'Välkommen till Zavorth! Innan vi börjar: Vad vill du kalla mig (ditt agentnamn)?',
    ackAgentNameAskUserName: 'Utmärkt, jag kallas {agentName}. Vad ska jag kalla dig?',
    askTone: 'Trevligt att träffas, {userName}. Vilken ton ska jag använda som standard?\n1. Avslappnad\n2. Professionell\n3. Vänlig\n4. Teknisk',
    identitySet: 'Identitet fastställd! Jag är {agentName}, och tilltalar dig som {userName} med en {preferredTone} ton.',
    tones: {
      casual: 'avslappnad',
      professional: 'professionell',
      friendly: 'vänlig',
      technical: 'teknisk',
    },
  },
  th: {
    welcomeAgentName: 'ยินดีต้อนรับสู่ Zavorth! ก่อนที่เราจะเริ่มต้น คุณต้องการเรียกฉันว่าอะไร (ชื่อเอเจนต์ของคุณ)?',
    ackAgentNameAskUserName: 'ยอดเยี่ยม ฉันจะใช้ชื่อ {agentName} แล้วฉันควรเรียกคุณว่าอะไร?',
    askTone: 'ยินดีที่ได้รู้จัก {userName} คุณต้องการให้ฉันใช้น้ำเสียงแบบใดเป็นค่าเริ่มต้น?\n1. สบายๆ\n2. มืออาชีพ\n3. เป็นกันเอง\n4. เชิงเทคนิค',
    identitySet: 'ตั้งค่าเอกลักษณ์เรียบร้อย! ฉันคือ {agentName} และจะเรียกคุณว่า {userName} ด้วยน้ำเสียงแบบ{preferredTone}',
    tones: {
      casual: 'สบายๆ',
      professional: 'มืออาชีพ',
      friendly: 'เป็นกันเอง',
      technical: 'เชิงเทคนิค',
    },
  },
  vi: {
    welcomeAgentName: 'Chào mừng bạn đến với Zavorth! Trước khi bắt đầu, bạn muốn gọi tôi là gì (tên trợ lý của bạn)?',
    ackAgentNameAskUserName: 'Tuyệt vời, tôi sẽ lấy tên là {agentName}. Tôi nên gọi bạn là gì?',
    askTone: 'Rất vui được gặp bạn, {userName}. Tôi nên sử dụng giọng điệu nào theo mặc định?\n1. Thoải mái\n2. Chuyên nghiệp\n3. Thân thiện\n4. Kỹ thuật',
    identitySet: 'Đã thiết lập danh tính! Tôi là {agentName}, xưng hô với bạn là {userName} bằng giọng điệu {preferredTone}.',
    tones: {
      casual: 'thoải mái',
      professional: 'chuyên nghiệp',
      friendly: 'thân thiện',
      technical: 'kỹ thuật',
    },
  },
  bn: {
    welcomeAgentName: 'Zavorth-এ স্বাগতম! শুরু করার আগে, আপনি আমাকে কী নামে ডাকতে চান (আপনার এজেন্টের নাম)?',
    ackAgentNameAskUserName: 'দারুণ, আমি {agentName} নামে পরিচিত হব। আমি আপনাকে কী বলে ডাকব?',
    askTone: 'আপনার সাথে পরিচিত হয়ে আনন্দিত, {userName}। ডিফল্টভাবে আমার কোন টোন ব্যবহার করা উচিত?\n1. অনানুষ্ঠানিক\n2. পেশাদার\n3. বন্ধুত্বপূর্ণ\n4. প্রযুক্তিগত',
    identitySet: 'পরিচয় নির্ধারিত হয়েছে! আমি {agentName}, {userName}-কে {preferredTone} টোনে সম্বোধন করছি।',
    tones: {
      casual: 'অনানুষ্ঠানিক',
      professional: 'পেশাদার',
      friendly: 'বন্ধুত্বপূর্ণ',
      technical: 'প্রযুক্তিগত',
    },
  },
  el: {
    welcomeAgentName: 'Καλώς ορίσατε στο Zavorth! Πριν ξεκινήσουμε, πώς θα θέλατε να με αποκαλείτε (το όνομα του πράκτορά σας);',
    ackAgentNameAskUserName: 'Εξαιρετικά, θα ονομάζομαι {agentName}. Πώς θα έπρεπε να σας αποκαλώ;',
    askTone: 'Χάρηκα για τη γνωριμία, {userName}. Ποιον τόνο θα έπρεπε να χρησιμοποιώ από προεπιλογή;\n1. Ανεπίσημος\n2. Επαγγελματικός\n3. Φιλικός\n4. Τεχνικός',
    identitySet: 'Η ταυτότητα ορίστηκε! Είμαι ο/η {agentName}, απευθύνομαι σε εσάς ως {userName} με {preferredTone} τόνο.',
    tones: {
      casual: 'ανεπίσημο',
      professional: 'επαγγελματικό',
      friendly: 'φιλικό',
      technical: 'τεχνικό',
    },
  },
  fa: {
    welcomeAgentName: 'به Zavorth خوش آمدید! قبل از شروع، مایلید مرا چه بنامید (نام ایجنت شما)؟',
    ackAgentNameAskUserName: 'عالی است، نام من {agentName} خواهد بود. من شما را چه بنامم؟',
    askTone: 'از آشنایی با شما خوشحالم، {userName}. به طور پیش‌فرض از چه لحنی استفاده کنم؟\n1. خودمانی\n2. حرفه‌ای\n3. دوستانه\n4. فنی',
    identitySet: 'هویت تنظیم شد! من {agentName} هستم، و با لحن {preferredTone} با شما به عنوان {userName} گفتگو خواهم کرد.',
    tones: {
      casual: 'خودمانی',
      professional: 'حرفه‌ای',
      friendly: 'دوستانه',
      technical: 'فنی',
    },
  },
};

export function getOnboardingRitualCatalog(locale?: string | null): OnboardingRitualTranslations {
  if (!locale) {
    return ONBOARDING_RITUAL_CATALOGS.en;
  }
  const resolved = resolveLocaleTag(locale);
  if (resolved && resolved in ONBOARDING_RITUAL_CATALOGS) {
    return ONBOARDING_RITUAL_CATALOGS[resolved];
  }
  return ONBOARDING_RITUAL_CATALOGS.en;
}

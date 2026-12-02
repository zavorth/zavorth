/**
 * Generated builtin catalog for "uk" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const uk: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Канали Zavorth",
    "envReadiness": "Готовність середовища (токени наявні, значення приховані):",
    "nextSteps": "Наступні кроки:",
    "tokenEnvSet": "токен середовища встановлено",
    "notSet": "не встановлено",
    "channelManifests": "Маніфести можливостей (з тегом каналу):",
    "noChannelManifests": "Маніфестів можливостей з тегом каналу не знайдено.",
    "tagline": "Локально орієнтоване кероване середовище ШІ-агента",
    "usage": "Використання:",
    "usageHome": "головна сторінка продукту (офлайн)",
    "usageCapability": "запустити можливість",
    "usageCode": "відкрити Code TUI",
    "usageHelp": "цей екран",
    "usageVersion": "вивести версію",
    "quickStart": "Швидкий старт:",
    "qsDoctor": "діагностика готовності термінала",
    "qsSetup": "налаштувати провайдерів і довіру",
    "qsStart": "запустити кероване середовище",
    "qsProviders": "статус провайдера",
    "qsHome": "короткий статус і наступний крок",
    "qsCapabilities": "повний список команд",
    "codeTui": "TUI коду:",
    "codeShell": "оболонка для кодингу (інтерактивна)",
    "codeVersion": "версія Code TUI",
    "commands": "Команди:",
    "moreCount": "+{count} ще",
    "more": "Ще: zavorth capabilities",
    "panelHelp": "Довідка Zavorth"
  },
  "common": {
    "save": "Зберегти",
    "saving": "Збереження...",
    "cancel": "Скасувати",
    "close": "Закрити",
    "confirm": "Підтвердити",
    "delete": "Видалити",
    "refresh": "Оновити",
    "retry": "Повторити",
    "search": "Пошук...",
    "loading": "Завантаження...",
    "create": "Створити",
    "creating": "Створення...",
    "clear": "Очистити",
    "enabled": "Увімкнено",
    "disabled": "Вимкнено",
    "active": "Активний",
    "inactive": "Неактивний",
    "status": "Статус",
    "actions": "Дії",
    "details": "Деталі",
    "error": "Помилка",
    "success": "Успіх",
    "none": "Немає"
  },
  "app": {
    "title": "Настільний застосунок Zavorth",
    "tagline": "Автономний пакет розробки зі ШІ",
    "chat": "Чат",
    "files": "Файли",
    "approvals": "Погодження",
    "memory": "Пам’ять Mnemos",
    "plugins": "Плагіни",
    "channels": "Канали",
    "settings": "Налаштування",
    "workboard": "Канбан-матриця",
    "automations": "Автоматизації",
    "analytics": "Аналітика"
  },
  "chat": {
    "placeholder": "Запитайте Zavorth про будь-що або доручіть місію з кодування...",
    "send": "Надіслати",
    "stop": "Зупинити",
    "clearHistory": "Очистити історію",
    "emptyState": "Повідомлень ще немає. Надішліть запит, щоб почати.",
    "tokens": "токени",
    "thinking": "Думаю...",
    "errorOccurred": "Під час генерування відповіді сталася помилка."
  },
  "channels": {
    "title": "Багатоканальний шлюз",
    "description": "Налаштовуйте та контролюйте мости зовнішніх платформ обміну повідомленнями.",
    "primaryChannel": "Основний канал",
    "telegram": "Шлюз Telegram",
    "discord": "Шлюз Discord",
    "slack": "Шлюз Slack",
    "whatsapp": "Шлюз WhatsApp",
    "web": "Вебконсоль",
    "notConfigured": "Не налаштовано",
    "connected": "Підключено",
    "disconnected": "Відключено"
  },
  "providers": {
    "title": "Маршрутизатор моделей LLM",
    "description": "Налаштуйте основних постачальників ШІ, облікові дані API та резервну маршрутизацію.",
    "primaryProvider": "Основний постачальник",
    "primaryModel": "Основна модель",
    "fallbackModel": "Резервна модель",
    "apiKey": "Ключ API",
    "saveRoute": "Зберегти маршрут",
    "savedSuccessfully": "Маршрут ШІ успішно збережено.",
    "saveFailed": "Не вдалося зберегти конфігурацію маршруту ШІ.",
    "interview": {
      "choices": {
        "title": "Доступні дії:"
      },
      "unreachable": {
        "title": "Кінцева точка постачальника недоступна",
        "desc": "Не вдалося підключитися до вказаного базового URL через мережу. Перевірте хост, порт або мережеве з'єднання.",
        "choice": {
          "fix_base_url": "Оновити базовий URL або hostname/port",
          "retry_reachability": "Повторити спробу підключення",
          "delegate_agent_reachability": "Доручити агенту Zavorth діагностувати та налаштувати"
        }
      },
      "tlsFailure": {
        "title": "Помилка рукостискання TLS / SSL",
        "desc": "Перевірка сертифіката SSL/TLS не вдалася, або кінцева точка обслуговує звичайний HTTP на HTTPS URL.",
        "choice": {
          "switch_to_http": "Переключити протокол на звичайний HTTP",
          "allow_self_signed": "Приймати сертифікати self-signed TLS для цього постачальника",
          "delegate_agent_tls": "Доручити агенту Zavorth налаштувати параметри TLS"
        }
      },
      "authRejected": {
        "title": "Автентифікацію відхилено (HTTP 401)",
        "desc": "Постачальник відхилив облікові дані запиту. Ключ API відсутній, недійсний або потребує спеціального формату заголовка авторизації.",
        "choice": {
          "update_api_key": "Надати або оновити ключ API",
          "custom_auth_header": "Змінити формат заголовка авторизації",
          "disable_auth": "Використовувати режим без автентифікації (локальний / без ключа API)"
        }
      },
      "forbidden": {
        "title": "Доступ заборонено (HTTP 403)",
        "desc": "Сервер отримав запит, але відмовив в авторизації. Це може свідчити про недостатньо кредитів API, відсутність заголовків організації або обмеження за IP.",
        "choice": {
          "set_org_header": "Додати заголовок організації або проєкту",
          "update_api_key_forbidden": "Використати інший ключ API з підвищеними правами",
          "delegate_agent_forbidden": "Доручити агенту Zavorth перевірити дозволи API"
        }
      },
      "nonJson": {
        "title": "Отримано відповідь не у форматі JSON",
        "desc": "Кінцева точка повернула HTML або звичайний текст замість JSON. Базовий URL може вказувати на вебпанель замість кореня API.",
        "choice": {
          "adjust_base_path": "Скоригувати базовий шлях URL API",
          "switch_to_stdio": "Перемкнутися на протокол процесу command-line stdio",
          "delegate_agent_nonjson": "Попросити Zavorth Agent створити власний адаптер"
        }
      },
      "noModelListing": {
        "title": "Не вдалося виявити моделі (моделі не перелічено)",
        "desc": "Кінцева точка не надає стандартний endpoint /v1/models або повернула порожній список моделей.",
        "choice": {
          "custom_models_endpoint": "Вказати альтернативний шлях endpoint для виявлення моделей",
          "manual_model_ids": "Ввести ідентифікатор(и) моделі вручну",
          "test_direct_chat_model": "Перевірити прямий чат із конкретним ідентифікатором моделі",
          "delegate_agent_models": "Попросити Zavorth Agent дослідити доступні моделі"
        }
      },
      "unexpectedEnvelope": {
        "title": "Неочікувана обгортка запиту/відповіді",
        "desc": "Кінцева точка відповіла JSON, але схема відповіді не відповідає стандартному форматі дротової передачі, сумісному з OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Налаштувати декларативне зіставлення полів (Wire Schema Compiler)",
          "switch_known_protocol": "Перемкнутися на відомий рідний протокольний адаптер",
          "delegate_agent_envelope": "Попросити Zavorth Agent створити власний адаптер (Двері 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Постійна пам’ять Mnemos",
    "description": "Контекстні факти, семантичне векторне пригадування та сховище знань cross-session.",
    "searchFacts": "Пошук запам’ятаних фактів...",
    "recall": "Пригадати знання",
    "forget": "Забути факт",
    "totalFacts": "Усього фактів",
    "noFactsRecorded": "Ще не зафіксовано жодного факту в пам’яті."
  },
  "kanban": {
    "title": "Матриця Kanban рою",
    "description": "Просування завдань DAG у реальному часі, призначення виконавців і стани ремонту.",
    "backlog": "Беклог",
    "inProgress": "У роботі",
    "review": "На перевірці",
    "autoRepairLane": "Авторемонт",
    "done": "Виконано",
    "createTask": "Нове завдання",
    "taskTitle": "Назва завдання",
    "priority": "Пріоритет"
  },
  "autoRepair": {
    "title": "Автоматичне відновлення із замкненим циклом",
    "description": "Автономна діагностика, генерація патчів, перевірка тестами та відновлення після відкату.",
    "resolvingFailure": "Усунення збою інциденту...",
    "patchApplied": "Точковий патч застосовано.",
    "testsPassing": "Перевірочні тести проходять успішно.",
    "rollbackRecovered": "Точковий відкат безпечно відновлено.",
    "incidentHistory": "Історія інцидентів"
  },
  "codeGraph": {
    "title": "Граф кодової бази AST",
    "description": "Визначення символів, залежності викликів cross-file та аналіз впливу.",
    "symbolsIndexed": "Індексовані символи",
    "callGraph": "Граф викликів",
    "impactAnalysis": "Аналіз впливу",
    "callerDependencies": "Залежності викликів"
  },
  "diffReview": {
    "title": "Спекулятивний перегляд змін",
    "description": "Оцінювання ризиків перед комітом, захист контрактів та аудит безпеки.",
    "riskRating": "Рейтинг ризику",
    "securityAudit": "Аудит безпеки",
    "secretCheck": "Перевірка на витік секретів",
    "breakingChanges": "Перевірка на порушення контрактів",
    "approved": "Схвалено",
    "rejected": "Відхилено"
  },
  "approvals": {
    "title": "Шлюз безпеки виконання",
    "description": "Переглядайте та затверджуйте конфіденційні виклики інструментів, запис файлів і виконання команд оболонки.",
    "pendingApprovals": "Затвердження, що очікують",
    "approve": "Затвердити",
    "reject": "Відхилити",
    "riskLevel": "Рівень ризику",
    "commandPreview": "Попередній перегляд команди",
    "noPendingApprovals": "Немає затверджень, що очікують."
  },
  "settings": {
    "title": "Налаштування системи",
    "language": "Мова",
    "theme": "Тема",
    "logLevel": "Рівень журналювання",
    "resetDefaults": "Скинути до типових"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — посилання {ref}",
      "hint": "Скористайтеся інтерактивними елементами керування, відповідайте номером варіанта або опишіть своє рішення власними словами.",
      "clarificationNeeded": "Мені не вдалося точно визначити ваше рішення. Будь ласка, оберіть номер варіанта або натисніть одну з кнопок."
    },
    "choices": {
      "header": "Оберіть, як обробити цю дію:",
      "once": "Виконати один раз",
      "session": "Цей сеанс",
      "always": "Завжди дозволяти",
      "defer": "Відкласти / Призупинити",
      "deny": "Відмовити",
      "other": "Налаштувати / Власний варіант",
      "descriptions": {
        "once": "Дозволити лише це виконання",
        "session": "Запам'ятати для поточного сеансу",
        "always": "Запам'ятати назавжди для цього tool/pattern",
        "defer": "Призупинити виконання без блокування чи скасування",
        "deny": "Негайно заблокувати виконання",
        "other": "Надати керівні вказівки або змінені параметри"
      }
    },
    "receipt": {
      "approved": "Схвалено {ref} ({choice}).",
      "denied": "Відхилено схвалення {ref}.",
      "notFound": "Не знайдено очікуваного схвалення для {ref}.",
      "resolvedApprovedElsewhere": "Вирішено в іншому місці: схвалення {ref} було схвалено на іншій поверхні. Тут жодних дій не потрібно.",
      "resolvedDeniedElsewhere": "Вирішено в іншому місці: схвалення {ref} було відхилено на іншій поверхні. Тут жодних дій не потрібно."
    },
    "bulk": {
      "approvedAll": "Схвалено всі {count} схвалень ({choice}).",
      "deniedAll": "Відхилено {count} схвалень.",
      "approvedPartial": "Схвалено {resolved} з {total} схвалень ({choice}).",
      "deniedPartial": "Відхилено {resolved} з {total} схвалень.",
      "notFound": "Очікуваних схвалень для всіх не знайдено."
    },
    "other": {
      "armed": "Опишіть свою відповідь для {count} очікуваних схвалень; ваше наступне повідомлення буде зафіксовано як контекст рішення.",
      "deniedWithReason": "Відхилено {count} схвалень. Ваша відповідь була передана агенту.",
      "referencedNotFound": "Не знайдено очікуваного схвалення для зазначених схвалень."
    }
  },
  "connections": {
    "title": "Універсальна підсистема підключень",
    "connectedSuccess": "Успішно підключено до **{target}**!",
    "disconnectedSuccess": "Відключено від **{target}**. Локальні секрети очищено.",
    "alreadyConnected": "Ціль **{target}** уже підключена (статус: `connected`).",
    "notConnected": "Немає підключення до '{target}'.",
    "unrecognizedTarget": "Ціль '{target}' не розпізнана.",
    "rateLimitExceeded": "Перевищено ліміт запитів: ви можете виконувати щонайбільше 10 команд підключення за хвилину. Будь ласка, зачекайте.",
    "apiKeyPrompt": "Щоб підключити **{target}**, вкажіть ваш {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Щоб підключити **{target}**, вкажіть шлях до локальної директорії:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Щоб завершити авторизацію пристрою для **{target}**:\n1. Відкрийте: {url}\n2. Введіть код сполучення: `{code}`",
    "catalogTitle": "Каталог доступних підключень",
    "noActiveConnections": "Активних підключень не знайдено.\n\n• Підключити інтеграцію: `/connect <target>`\n• Переглянути доступний каталог: `/connections catalog`",
    "usageConnect": "**Використання команди підключення:**\n`/connect <target> [credential]`\n\n**Приклади:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nВикористайте `/connections catalog`, щоб переглянути всі доступні цілі.",
    "usageDisconnect": "Використання: `/disconnect <target>`\nПриклад: `/disconnect stripe`",
    "handshakeInProgress": "Рукостискання з'єднання для цієї цілі вже триває.",
    "pathVerificationFailed": "❌ Не вдалося перевірити шлях для **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Не вдалося виконати перевірочний запит для **{target}**: {details}",
    "oauthClickLink": "🔗 **Підключити {target}:**\nНатисніть на посилання нижче, щоб авторизувати Zavorth:\n[Авторизувати {target}]({url})",
    "oauthEnded": "⚠️ Авторизацію OAuth завершено для **{target}**: {details}",
    "activeConnectionsHeader": "**Ваші активні підключення ({count}):**",
    "catalogEmpty": "Наразі в каталозі підключень немає доступних цілей.",
    "statusHeader": "**Статус справності підключень:**",
    "statusEmpty": "Немає активних підключень, щоб повідомити про статус.",
    "guidanceLabel": "💡 **Порада:**",
    "reconnectHint": "• Щоб повторно підключитися або оновити облікові дані: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Щоб відключитися: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Локальну директорію перевірено за адресою: `{path}`",
    "credentialsVaultSuffix": "Облікові дані зашифровано та безпечно збережено у сховищі.",
    "secretStoreFailed": "❌ Не вдалося зберегти зашифровані облікові дані для **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Підключити {target} (потік коду пристрою):**\n1. Відкрийте посилання для авторизації: {url}\n2. Підтвердьте авторизацію у вашому браузері.\n3. Zavorth автоматично завершить рукостискання.",
    "missingDeviceVerificationUrl": "Відсутня URL-адреса верифікації пристрою URL",
    "oauthConnectedSuccess": "✅ Успішно підключено до **{target}** через OAuth2!",
    "oauthExchangeFailed": "❌ Не вдалося обміняти токен OAuth для **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Не вдалося запустити слухача зворотного виклику OAuth: {details}",
    "oauthConfigActive": "Конфігурація OAuth для **{target}** активна.",
    "catalogConnectHint": "Щоб підключити будь-яку ціль, введіть: `/connect <target>`",
    "statusLabel": "Статус",
    "healthLabel": "Стан",
    "authLabel": "Автентифікація",
    "connectedAtLabel": "Час підключення",
    "disconnectServiceHint": "• Відключити сервіс: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Позицію персони оновлено для {id}.",
    "memoryInspected": "Граф пам’яті для {id}: {count} записів.",
    "memoryCleared": "Пам’ять очищено для {id}.",
    "pipelineStarted": "Конвеєр активовано: {chain}.",
    "invalidSyntax": "Неправильний синтаксис. Очікуваний формат: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Персону {id} не знайдено в реєстрі."
  },
  "commands": {
    "redeem": {
      "title": "Погашення купона",
      "missing_summary": "Відсутній код купона.",
      "missing_code": "Будь ласка, вкажіть код купона: /redeem <CODE>",
      "failed_title": "Погашення не вдалося",
      "success_title": "Купон успішно погашено!",
      "permissions_granted": "Надано дозволи",
      "view_menu": "Переглянути нове меню",
      "usage_title": "Інструкції з використання",
      "success": "Купон \"{label}\" успішно погашено. Дозволи оновлено.",
      "failed": "Погашення не вдалося: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Потрібне погодження: {subject}",
      "item": "Елемент #{ordinal} · {subject}",
      "ref": "Референс: {shortId}",
      "useButtons": "Скористайтеся кнопками нижче або відповідьте, вказавши {approve} · {reject}.",
      "noButtons": "Ця поверхня не має клікабельних кнопок. Відповідьте, вказавши:",
      "listPending": "/perm — список погоджень, які очікують розгляду",
      "actions": {
        "approve": {
          "once": "✓ Погодити",
          "session": "✓ Погодити для цієї сесії",
          "workspace": "✓ Погодити для цього робочого простору",
          "persistent": "✓ Погодити назавжди"
        },
        "reject": "✗ Відхилити"
      },
      "queueTitle": "Очікують підтвердження ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Не вдалося застосувати зміну до {path}. Файли, які вже було записано, відновлено до попереднього вмісту.",
        "change_id_not_found": "Ідентифікатор зміни не знайдено. Відкат не виконано.",
        "change_id_other_user": "Цю зміну створено іншим авторизованим користувачем, тому її неможливо відкотити тут.",
        "changeset_applied": "Набір змін застосовано до {count} файл(ів).",
        "changeset_failed": "Не вдалося завершити застосування набору змін.",
        "file_changed": "Файл {path} змінився з моменту створення попереднього перегляду. Створіть новий попередній перегляд, щоб уникнути застосування застарілого патчу.",
        "rollback_completed": "Відкат завершено: {count} файл(ів) відновлено.",
        "rollback_interrupted": "Відкат перервано на {path}: {reason}. Файли, які вже було оброблено, залишаються відновленими.",
        "validation_failed_again": "Валідація для {path} знову завершилася невдало. Зміну не було застосовано."
      },
      "preview": {
        "build_failed": "Глибока валідація збірки не пройшла: {reason}",
        "change_blocked": "Зміну заблоковано для {path}: {reason}",
        "changeset_validation_failed": "Валідація не пройшла для {path}; попередній перегляд не було створено.",
        "deep_validation_blocked": "Глибока валідація заблокувала зміну для {path}.",
        "inform_goal": "Опишіть мету, яку має досягти selfmod.",
        "no_safe_files": "Для цієї мети не знайдено безпечних файлів для внесення змін.",
        "no_registry": "Попередній перегляд зафіксовано. У цьому середовищі виконання немає центрального реєстру погоджень, тому тут нічого вирішувати."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Резервна копія",
      "reset": "Скинути стан"
    },
    "channels": {
      "description": "Підключені канали",
      "doctor": "Діагностика каналів",
      "gateway": "Шлюз каналу",
      "message": "Надіслати повідомлення в канал",
      "pair": "Звʼязати канал",
      "status": "Статус каналів",
      "webhooks": "Вебхуки каналу"
    },
    "chat": {
      "description": "Чат з агентом"
    },
    "config": {
      "description": "Конфігурація",
      "locale": "Мовні налаштування",
      "rules": "Правила",
      "setup": "Майстер налаштування",
      "skin": "Зовнішній вигляд"
    },
    "daemon": {
      "deploy": "Розгорнути демона",
      "description": "Життєвий цикл демона",
      "start": "Запустити демона",
      "status": "Статус демона",
      "stop": "Зупинити демона"
    },
    "docs": {
      "description": "Документація"
    },
    "doctor": {
      "description": "Діагностика системи",
      "dns": "Перевірка DNS",
      "explain": "Пояснити перевірку",
      "proxy": "Перевірка прокси"
    },
    "help": {
      "description": "Довідка по командах"
    },
    "home": {
      "description": "Короткий статус і наступний крок"
    },
    "install": {
      "browse": "Перегляд додатків",
      "description": "Встановити додатки",
      "packages": "Керування пакетами",
      "plugins": "Керування плагінами",
      "skills": "Керування навичками"
    },
    "memory": {
      "description": "Шар памʼяті",
      "search": "Пошук в памʼяті"
    },
    "network": {
      "description": "Мережа",
      "nodes": "Вузли мережі",
      "satellite": "Супутник"
    },
    "security": {
      "description": "Безпека",
      "pairing": "Звʼязування",
      "qr": "QR-коди",
      "sandbox": "Пісочниця",
      "secrets": "Секрети"
    },
    "tasks": {
      "board": "Дошка завдань",
      "cron": "Заплановані завдання",
      "description": "Завдання та автоматизація",
      "goals": "Цілі",
      "swarm": "Паралельна робота",
      "workflows": "Робочі процеси"
    },
    "version": {
      "description": "Версія продукту"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Знайти дію",
          "preview": "Попередній перегляд дії"
        },
        "approvals": {
          "open": "Перевірити схвалення"
        },
        "diff": {
          "open": "Відкрити різницї"
        },
        "ide": {
          "open": "Відкрити в редакторі"
        },
        "providers": {
          "pick": "Вибрати модель"
        },
        "sandbox": {
          "status": "Статус пісочниці"
        },
        "satellite": {
          "foundation": "Перевірити основу пристроїв"
        },
        "swarm": {
          "cloud-pool": "Перевірити хмарний пул рою",
          "configure": "Налаштувати запуск рою",
          "plan": "Спланувати паралельну роботу"
        },
        "voice": {
          "toggle": "Перемкнути голосове пробудження"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Канали",
        "config": "Конфігурація",
        "core": "Основні",
        "operations": "Операції",
        "plugins": "Плагіни",
        "runtime": "Виконання",
        "security": "Безпека",
        "system": "Система"
      }
    },
    "panel": {
      "backupHint": "Виконайте `zavorth backup create`, щоб створити знімок.",
      "channelsHint": "Виконайте `zavorth channels <name> pair`, щоб звʼязати канал.",
      "channelsStatus": "Список каналів надається власним шляхом `zavorth channels`.",
      "chatHint": "Виконайте `zavorth chat`, щоб запустити термінальний чат.",
      "chatStatus": "Інтерактивний сеанс чату запускається середовищем агента.",
      "configHint": "Виконайте `zavorth config setup` для майстра налаштування.",
      "daemonHint": "Виконайте `zavorth daemon start`, щоб запустити режим 24/7.",
      "daemonStatus": "Життєвий цикл демона надається власним шляхом `zavorth daemon`.",
      "docsHint": "Генерацію документації виконує служба docs.",
      "doctorHint": "Виконайте `zavorth doctor` для перевірок здоровʼя, мережі та бази даних.",
      "doctorStatus": "Повна діагностика системи надається власним шляхом `zavorth doctor`.",
      "helpHint": "Виконайте `zavorth <command>` або натисніть / у чаті.",
      "installHint": "Виконайте `zavorth install plugins` або `zavorth install skills` для керування додатками.",
      "memoryHint": "Пошук і огляд памʼяті виконує служба mnemos.",
      "networkHint": "Вузли мережі, супутники та DNS перевіряються тут.",
      "securityHint": "Виконайте `zavorth secrets` або `zavorth sandbox` для поточного статусу.",
      "securityStatus": "Статус сховища та пісочниці надається власними шляхами безпеки.",
      "tasksHint": "Дошки завдань, робочі процеси, цілі та cron керуються тут.",
      "versionHint": "Виконайте `zavorth doctor` для повної діагностики системи.",
      "versionStatus": "Версія продукту повідомляється власним шляхом `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter надсилає. Shift+Enter додає рядок. / відкриває команди. v перемикає голос.",
      "multilineHint": "Shift+Enter для нового рядка",
      "opsHint": "Tab перемикає розділи. a схвалює. r відхиляє. d відкладає. Ctrl+C безпечно перериває.",
      "placeholder": "Запитайте Zavorth",
      "section": {
        "approvals": "Схвалення",
        "channels": "Канали",
        "chat": "Чат",
        "diffs": "Різниці",
        "logs": "Журнали",
        "memory": "Памʼять",
        "providers": "Провайдери",
        "sandbox": "Пісочниця",
        "tasks": "Завдання",
        "voice": "Голос"
      }
    }
  }
});

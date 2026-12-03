/**
 * Generated builtin catalog for "bg" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const bg: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Канали на Zavorth",
    "envReadiness": "Готовност на средата (токени налице, стойностите скрити):",
    "nextSteps": "Следващи стъпки:",
    "tokenEnvSet": "токен зададен",
    "notSet": "не е зададен",
    "channelManifests": "Манифести на възможности (с етикет на канал):",
    "noChannelManifests": "Не са намерени манифести с етикет на канал.",
    "tagline": "Локално ориентирана управлявана среда за AI агент",
    "usage": "Използване:",
    "usageHome": "начална страница (офлайн)",
    "usageCapability": "изпълнение на възможност",
    "usageCode": "отваряне на Code TUI",
    "usageHelp": "този екран",
    "usageVersion": "показване на версията",
    "quickStart": "Бързо начало:",
    "qsDoctor": "диагностика на готовността на терминала",
    "qsSetup": "настройка на доставчици и доверие",
    "qsStart": "стартиране на управляваната среда",
    "qsProviders": "състояние на доставчика",
    "qsHome": "кратко състояние и следваща стъпка",
    "qsCapabilities": "пълен списък с команди",
    "codeTui": "TUI за код:",
    "codeShell": "кодова обвивка (интерактивна)",
    "codeVersion": "версия на Code TUI",
    "commands": "Команди:",
    "moreCount": "+{count} още",
    "more": "Още: zavorth capabilities",
    "panelHelp": "Помощ за Zavorth"
  },
  "common": {
    "save": "Запази",
    "saving": "Запазване...",
    "cancel": "Отказ",
    "close": "Затвори",
    "confirm": "Потвърди",
    "delete": "Изтрий",
    "refresh": "Обнови",
    "retry": "Опитай отново",
    "search": "Търсене...",
    "loading": "Зареждане...",
    "create": "Създай",
    "creating": "Създаване...",
    "clear": "Изчисти",
    "enabled": "Активирано",
    "disabled": "Деактивирано",
    "active": "Активен",
    "inactive": "Неактивен",
    "status": "Статус",
    "actions": "Действия",
    "details": "Детайли",
    "error": "Грешка",
    "success": "Успех",
    "none": "Няма"
  },
  "app": {
    "title": "Zavorth Десктоп",
    "tagline": "Автономен ИИ пакет за разработка",
    "chat": "Чат",
    "files": "Файлове",
    "approvals": "Одобрения",
    "memory": "Mnemos Памет",
    "plugins": "Приставки",
    "channels": "Канали",
    "settings": "Настройки",
    "workboard": "Kanban матрица",
    "automations": "Автоматизации",
    "analytics": "Аналитика"
  },
  "chat": {
    "placeholder": "Попитайте Zavorth каквото и да е или възложете кодираща мисия...",
    "send": "Изпрати",
    "stop": "Стоп",
    "clearHistory": "Изчисти историята",
    "emptyState": "Все още няма съобщения. Изпратете подкана, за да започнете.",
    "tokens": "токена",
    "thinking": "Мислене...",
    "errorOccurred": "Възникна грешка при генериране на отговора."
  },
  "channels": {
    "title": "Многоканален шлюз",
    "description": "Конфигурирайте и наблюдавайте мостове към външни платформи за съобщения.",
    "primaryChannel": "Основен канал",
    "telegram": "Telegram шлюз",
    "discord": "Discord шлюз",
    "slack": "Slack шлюз",
    "whatsapp": "WhatsApp шлюз",
    "web": "Уеб конзола",
    "notConfigured": "Не е конфигуриран",
    "connected": "Свързан",
    "disconnected": "Прекъснат"
  },
  "providers": {
    "title": "LLM маршрутизатор на модели",
    "description": "Конфигуриране на основни ИИ доставчици, API идентификационни данни и резервно маршрутизиране.",
    "primaryProvider": "Основен доставчик",
    "primaryModel": "Основен модел",
    "fallbackModel": "Резервен модел",
    "apiKey": "API ключ",
    "saveRoute": "Запазване на маршрута",
    "savedSuccessfully": "ИИ маршрутът е запазен успешно.",
    "saveFailed": "Неуспешно запазване на конфигурацията на ИИ маршрута.",
    "interview": {
      "choices": {
        "title": "Налични действия:"
      },
      "unreachable": {
        "title": "Крайната точка на доставчика е недостъпна",
        "desc": "Посоченият базов URL не можа да бъде достигнат през мрежата. Моля, проверете хоста, порта или мрежовата свързаност.",
        "choice": {
          "fix_base_url": "Актуализиране на базовия URL или hostname/port",
          "retry_reachability": "Повторен опит за връзка",
          "delegate_agent_reachability": "Помолете Zavorth Агент да диагностицира и конфигурира"
        }
      },
      "tlsFailure": {
        "title": "Неуспешно рукостискане TLS / SSL",
        "desc": "Проверката на сертификата SSL/TLS се провали или крайната точка сервира обикновен HTTP на HTTPS URL.",
        "choice": {
          "switch_to_http": "Превключване на протокола към обикновен HTTP",
          "allow_self_signed": "Приемане на сертификати self-signed TLS за този доставчик",
          "delegate_agent_tls": "Помолете Zavorth Агент да конфигурира параметрите на TLS"
        }
      },
      "authRejected": {
        "title": "Удостоверяването е отхвърлено (HTTP 401)",
        "desc": "Доставчикът отхвърли идентификационните данни на заявката. API ключът липсва, е невалиден или изисква персонализиран формат на заглавката за оторизация.",
        "choice": {
          "update_api_key": "Предоставяне или актуализиране на API ключ",
          "custom_auth_header": "Промяна на формата на заглавката за оторизация",
          "disable_auth": "Използване на режим без удостоверяване (Локален / Без API ключ)"
        }
      },
      "forbidden": {
        "title": "Достъпът е забранен (HTTP 403)",
        "desc": "Сървърът получи заявката, но отказа оторизация. Това може да означава недостатъчни API кредити, липсващи организационни заглавки или IP ограничения.",
        "choice": {
          "set_org_header": "Добавяне на заглавка за организация или проект",
          "update_api_key_forbidden": "Използване на различен API ключ с повишени права",
          "delegate_agent_forbidden": "Помолете Zavorth Агент да проучи правата за API"
        }
      },
      "nonJson": {
        "title": "Получен е отговор, който не е JSON",
        "desc": "Крайната точка върна HTML или обикновен текст вместо JSON. Базовият URL може да сочи към уеб табло вместо към корена на API.",
        "choice": {
          "adjust_base_path": "Коригирай базовия път на URL API",
          "switch_to_stdio": "Премини към command-line stdio протокол за процеси",
          "delegate_agent_nonjson": "Помоли Zavorth Agent да създаде персонализиран адаптер"
        }
      },
      "noModelListing": {
        "title": "Откриването на модели се провали (няма изброени модели)",
        "desc": "Крайната точка не предоставя стандартна крайна точка /v1/models или върна празен списък с модели.",
        "choice": {
          "custom_models_endpoint": "Посочи алтернативен път до крайна точка за откриване на модели",
          "manual_model_ids": "Въведете ръчно ID(та) на модел(и)",
          "test_direct_chat_model": "Тествай директен чат с конкретен ID на модел",
          "delegate_agent_models": "Помоли Zavorth Agent да проучи наличните модели"
        }
      },
      "unexpectedEnvelope": {
        "title": "Неочаквана обвивка на заявка/отговор",
        "desc": "Крайната точка отговори с JSON, но схемата на отговора не съответства на стандартния OpenAI-съвместим формат на предаване.",
        "choice": {
          "declarative_wire_mapping": "Конфигурирай декларативно съпоставяне на полета (Wire Schema Compiler)",
          "switch_known_protocol": "Премини към известен нативен адаптер за протокол",
          "delegate_agent_envelope": "Помоли Zavorth Agent да създаде персонализиран адаптер (Врата 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Постоянна памет",
    "description": "Контекстни факти, семантично векторно извличане и съхранение на знания в cross-session.",
    "searchFacts": "Търсене на запомнени факти...",
    "recall": "Извличане на знания",
    "forget": "Забрави факта",
    "totalFacts": "Общо факти",
    "noFactsRecorded": "Все още няма записани факти от паметта."
  },
  "kanban": {
    "title": "Канбан матрица на роя",
    "description": "Напредък на задачите DAG в реално време, разпределение на работниците и състояния на поправка.",
    "backlog": "Опашка",
    "inProgress": "В изпълнение",
    "review": "Преглед",
    "autoRepairLane": "Авто-ремонт",
    "done": "Готово",
    "createTask": "Нова задача",
    "taskTitle": "Заглавие на задачата",
    "priority": "Приоритет"
  },
  "autoRepair": {
    "title": "Автоматичен ремонт в затворен цикъл",
    "description": "Автономна диагностика, генериране на кръпки, валидиране чрез тестове и възстановяване чрез връщане назад.",
    "resolvingFailure": "Отстраняване на неизправност при инцидент...",
    "patchApplied": "Приложена е прецизна кръпка.",
    "testsPassing": "Тестовете за проверка преминават успешно.",
    "rollbackRecovered": "Прецизното връщане назад безопасно възстанови системата.",
    "incidentHistory": "История на инцидентите"
  },
  "codeGraph": {
    "title": "Граф на кодовата база на AST",
    "description": "Дефиниции на символи, зависимости от извикващи за cross-file и анализ на въздействието.",
    "symbolsIndexed": "Индексирани символи",
    "callGraph": "Граф на извикванията",
    "impactAnalysis": "Анализ на въздействието",
    "callerDependencies": "Зависимости от извикващи"
  },
  "diffReview": {
    "title": "Спекулативен преглед на разлики",
    "description": "Оценка на риска преди подаване, защита на контракти и одит за сигурност.",
    "riskRating": "Оценка на риска",
    "securityAudit": "Одит за сигурност",
    "secretCheck": "Проверка за изтичане на секрети",
    "breakingChanges": "Проверка за чупещи промени в контракта",
    "approved": "Одобрено",
    "rejected": "Отхвърлено"
  },
  "approvals": {
    "title": "Врата за безопасност на изпълнението",
    "description": "Прегледайте и одобрете чувствителни извиквания на инструменти, записвания във файлове и изпълнение на команди в shell.",
    "pendingApprovals": "Чакащи одобрения",
    "approve": "Одобри",
    "reject": "Отхвърли",
    "riskLevel": "Ниво на риск",
    "commandPreview": "Преглед на командата",
    "noPendingApprovals": "Няма чакащи одобрения."
  },
  "settings": {
    "title": "Системни настройки",
    "language": "Език",
    "theme": "Тема",
    "logLevel": "Ниво на логване",
    "resetDefaults": "Възстановяване на стандартните настройки"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — реф. {ref}",
      "hint": "Използвайте интерактивните контроли, отговорете с номера на опция или опишете решението си със свои думи.",
      "clarificationNeeded": "Не можах да определя решението ви със сигурност. Моля, изберете номер на опция или щракнете върху един от бутоните."
    },
    "choices": {
      "header": "Изберете как да обработим това действие:",
      "once": "Само веднъж",
      "session": "Тази сесия",
      "always": "Винаги разрешавай",
      "defer": "Отложи / Пауза",
      "deny": "Откажи",
      "other": "Коригирай / По избор",
      "descriptions": {
        "once": "Разреши само това изпълнение",
        "session": "Запомни за текущата сесия",
        "always": "Запомни постоянно за този tool/pattern",
        "defer": "Паузирай изпълнението без блокиране или отмяна",
        "deny": "Блокирай изпълнението веднага",
        "other": "Предостави указания за насочване или променени параметри"
      }
    },
    "receipt": {
      "approved": "Одобрен {ref} ({choice}).",
      "denied": "Отказано одобрение {ref}.",
      "notFound": "Няма чакащо одобрение за {ref}.",
      "resolvedApprovedElsewhere": "Разрешено другаде: одобрението {ref} беше одобрено на друга повърхност. Тук не е необходимо действие.",
      "resolvedDeniedElsewhere": "Разрешено другаде: одобрението {ref} беше отказано на друга повърхност. Тук не е необходимо действие."
    },
    "bulk": {
      "approvedAll": "Одобрени всички {count} одобрения ({choice}).",
      "deniedAll": "Отказани {count} одобрения.",
      "approvedPartial": "Одобрени {resolved} от {total} одобрения ({choice}).",
      "deniedPartial": "Отказани {resolved} от {total} одобрения.",
      "notFound": "Няма чакащо одобрение за всички."
    },
    "other": {
      "armed": "Опишете отговора си за {count} чакащи одобрения; следващото ви съобщение ще бъде записано като контекст на решението.",
      "deniedWithReason": "Отказани {count} одобрения. Отговорът ви беше предаден на агента.",
      "referencedNotFound": "Няма чакащо одобрение за посочените одобрения."
    }
  },
  "connections": {
    "title": "Универсална подсистема за свързване",
    "connectedSuccess": "Успешно свързване с **{target}**!",
    "disconnectedSuccess": "Връзката с **{target}** е прекъсната. Локалните тайни са изтрити.",
    "alreadyConnected": "Целта **{target}** вече е свързана (статус: `connected`).",
    "notConnected": "Няма връзка с '{target}'.",
    "unrecognizedTarget": "Целта '{target}' не е разпозната.",
    "rateLimitExceeded": "Превишен лимит: можете да изпълните най-много 10 команди за свързване в минута. Моля, изчакайте.",
    "apiKeyPrompt": "За да се свържете с **{target}**, предоставете своя {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "За да се свържете с **{target}**, посочете пътя до локалната директория:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "За да завършите удостоверяването на устройство за **{target}**:\n1. Отворете: {url}\n2. Въведете кода за сдвояване: `{code}`",
    "catalogTitle": "Каталог с налични връзки",
    "noActiveConnections": "Няма намерени активни връзки.\n\n• Свържете интеграция: `/connect <target>`\n• Прегледайте наличния каталог: `/connections catalog`",
    "usageConnect": "**Употреба на командата за свързване:**\n`/connect <target> [credential]`\n\n**Примери:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nИзползвайте `/connections catalog`, за да видите всички налични цели.",
    "usageDisconnect": "Употреба: `/disconnect <target>`\nПример: `/disconnect stripe`",
    "handshakeInProgress": "Ръкостискане за връзка вече е в ход за тази цел.",
    "pathVerificationFailed": "❌ Проверката на пътя за **{target}** не бе успешна: {details}",
    "apiKeyVerificationFailed": "❌ Проверката (ping) за **{target}** не бе успешна: {details}",
    "oauthClickLink": "🔗 **Свързване с {target}:**\nКликнете върху връзката по-долу, за да упълномощите Zavorth:\n[Упълномощаване на {target}]({url})",
    "oauthEnded": "⚠️ Удостоверяването OAuth приключи за **{target}**: {details}",
    "activeConnectionsHeader": "**Вашите активни връзки ({count}):**",
    "catalogEmpty": "В момента няма налични цели в каталога с връзки.",
    "statusHeader": "**Състояние на връзките:**",
    "statusEmpty": "Няма активни връзки, за които да се докладва статус.",
    "guidanceLabel": "💡 **Насоки:**",
    "reconnectHint": "• За повторно свързване или надграждане на идентификационни данни: `/connect {target} <new_credentials>`",
    "disconnectHint": "• За прекъсване на връзката: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Локалната директория е проверена на: `{path}`",
    "credentialsVaultSuffix": "Идентификационните данни са шифровани и съхранени сигурно в трезора.",
    "secretStoreFailed": "❌ Неуспешно съхранение на шифровани идентификационни данни за **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Свързване с {target} (поток с код за устройство):**\n1. Отворете връзката за упълномощаване: {url}\n2. Потвърдете упълномощаването в браузъра си.\n3. Zavorth ще завърши ръкостискането автоматично.",
    "missingDeviceVerificationUrl": "Липсва URL за проверка на устройство URL",
    "oauthConnectedSuccess": "✅ Успешно свързване с **{target}** чрез OAuth2!",
    "oauthExchangeFailed": "❌ Размяната на токен за OAuth се провали за **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Неуспешно стартиране на слушател за обратно извикване на OAuth: {details}",
    "oauthConfigActive": "Конфигурацията OAuth за **{target}** е активна.",
    "catalogConnectHint": "За да свържете произволна цел, въведете: `/connect <target>`",
    "statusLabel": "Статус",
    "healthLabel": "Състояние",
    "authLabel": "Удостоверяване",
    "connectedAtLabel": "Свързано на",
    "disconnectServiceHint": "• Прекратяване на връзка със услуга: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Позата на персоната е обновена за {id}.",
    "memoryInspected": "Граф на паметта за {id}: {count} записа.",
    "memoryCleared": "Паметта е изчистена за {id}.",
    "pipelineStarted": "Трубопроводът е активиран: {chain}.",
    "invalidSyntax": "Невалиден синтаксис. Очакван формат: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Персоната {id} не е намерена в регистъра."
  },
  "commands": {
    "redeem": {
      "title": "Осребряване на купон",
      "missing_summary": "Липсва код на купон.",
      "missing_code": "Моля, предоставете кода на купона: /redeem <CODE>",
      "failed_title": "Неуспешно изкупуване",
      "success_title": "Купонът е успешно осребрен!",
      "permissions_granted": "Предоставени разрешения",
      "view_menu": "Преглед на ново меню",
      "usage_title": "Инструкции за употреба",
      "success": "Купонът „{label}“ е изкупен успешно. Разрешенията са актуализирани.",
      "failed": "Неуспешно изкупуване: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Нужно е одобрение: {subject}",
      "item": "Елемент #{ordinal} · {subject}",
      "ref": "Реф: {shortId}",
      "useButtons": "Използвайте бутоните по-долу или отговорете с {approve} · {reject}.",
      "noButtons": "Този интерфейс няма кликаеми бутони. Отговорете с:",
      "listPending": "/perm — списък с чакащи одобрения",
      "actions": {
        "approve": {
          "once": "✓ Одобри",
          "session": "✓ Одобри за тази сесия",
          "workspace": "✓ Одобри за това работно пространство",
          "persistent": "✓ Одобри за постоянно"
        },
        "reject": "✗ Отхвърли"
      },
      "queueTitle": "Чакащи одобрения ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Промяната не можа да бъде приложена към {path}. Вече записаните файлове бяха възстановени до предишното им съдържание.",
        "change_id_not_found": "Идентификаторът на промяната не е намерен. Нищо не беше отменено.",
        "change_id_other_user": "Тази промяна е създадена от друг упълномощен потребител и не може да бъде отменена тук.",
        "changeset_applied": "Наборът от промени беше приложен върху {count} файл(а).",
        "changeset_failed": "Прилагането на набора от промени не можа да бъде завършено.",
        "file_changed": "Файлът {path} е променен, откакто беше генериран прегледът. Генерирайте нов преглед, за да избегнете прилагането на остарял пач.",
        "rollback_completed": "Отмяната е завършена: възстановени са {count} файл(а).",
        "rollback_interrupted": "Отмяната беше прекъсната при {path}: {reason}. Вече обработените файлове остават възстановени.",
        "validation_failed_again": "Валидацията за {path} се провали отново. Промяната не беше приложена."
      },
      "preview": {
        "build_failed": "Дълбоката валидация на билда се провали: {reason}",
        "change_blocked": "Промяната е блокирана за {path}: {reason}",
        "changeset_validation_failed": "Валидацията се провали за {path}; прегледът не беше генериран.",
        "deep_validation_blocked": "Дълбоката валидация блокира промяната за {path}.",
        "inform_goal": "Опишете целта, която искате selfmod да постигне.",
        "no_safe_files": "Не бяха намерени безопасни файлове за промяна за тази цел.",
        "no_registry": "Прегледът е записан. Тази среда няма централен регистър за одобрения, така че тук няма какво да се решава."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Архив",
      "reset": "Нулиране на състоянието"
    },
    "channels": {
      "description": "Свързани канали",
      "doctor": "Диагностика на канали",
      "gateway": "Канална врата",
      "message": "Изпращане на съобщение в канал",
      "pair": "Сдвояване на канал",
      "status": "Състояние на каналите",
      "webhooks": "Канални уебкуки"
    },
    "chat": {
      "description": "Разговор с агента"
    },
    "config": {
      "description": "Конфигурация",
      "locale": "Езикови настройки",
      "rules": "Правила",
      "setup": "Направлявана настройка",
      "skin": "Външен вид"
    },
    "daemon": {
      "deploy": "Внедряване на демона",
      "description": "Жизнен цикъл на демона",
      "start": "Стартиране на демона",
      "status": "Състояние на демона",
      "stop": "Спиране на демона"
    },
    "docs": {
      "description": "Документация"
    },
    "doctor": {
      "description": "Диагностика на системата",
      "dns": "DNS проверка",
      "explain": "Обяснение на проверка",
      "proxy": "Проверка на прокси"
    },
    "help": {
      "description": "Помощ за командите"
    },
    "home": {
      "description": "Кратко състояние и следваща стъпка"
    },
    "install": {
      "browse": "Разглеждане на добавки",
      "description": "Инсталиране на добавки",
      "packages": "Управление на пакети",
      "plugins": "Управление на приставки",
      "skills": "Управление на умения"
    },
    "memory": {
      "description": "Слой на паметта",
      "search": "Търсене в паметта"
    },
    "network": {
      "description": "Мрежа",
      "nodes": "Мрежови възли",
      "satellite": "Сателит"
    },
    "security": {
      "description": "Сигурност",
      "pairing": "Сдвояване",
      "qr": "QR кодове",
      "sandbox": "Пясъчник",
      "secrets": "Тайни"
    },
    "tasks": {
      "board": "Табло със задачи",
      "cron": "Планирани задачи",
      "description": "Задачи и автоматизация",
      "goals": "Цели",
      "swarm": "Паралелна работа",
      "workflows": "Работни потоци"
    },
    "version": {
      "description": "Версия на продукта"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Търсене на действие",
          "preview": "Преглед на действие"
        },
        "approvals": {
          "open": "Преглед на одобрения"
        },
        "diff": {
          "open": "Отваряне на различия"
        },
        "ide": {
          "open": "Отваряне в редактор"
        },
        "providers": {
          "pick": "Избор на модел"
        },
        "sandbox": {
          "status": "Състояние на пясъчника"
        },
        "satellite": {
          "foundation": "Проверка на базата на устройства"
        },
        "swarm": {
          "cloud-pool": "Проверка на облачния пул на роя",
          "configure": "Конфигуриране на изпълнението на роя",
          "plan": "Планиране на паралелна работа"
        },
        "voice": {
          "toggle": "Превключване на гласовото събуждане"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Канали",
        "config": "Конфигурация",
        "core": "Основни",
        "operations": "Операции",
        "plugins": "Приставки",
        "runtime": "Изпълнение",
        "security": "Сигурност",
        "system": "Система"
      }
    },
    "panel": {
      "backupHint": "Изпълнете `zavorth backup create`, за да създадете снимка.",
      "channelsHint": "Изпълнете `zavorth channels <name> pair`, за да сдвоите канал.",
      "channelsStatus": "Списъкът с канали се предоставя от вградения път `zavorth channels`.",
      "chatHint": "Изпълнете `zavorth chat`, за да стартирате терминалния разговор.",
      "chatStatus": "Интерактивният разговор се стартира от средата на агента.",
      "configHint": "Изпълнете `zavorth config setup` за направляваната настройка.",
      "daemonHint": "Изпълнете `zavorth daemon start`, за да стартирате 24/7 среда.",
      "daemonStatus": "Жизненият цикъл на демона се предоставя от вградения път `zavorth daemon`.",
      "docsHint": "Генерирането на документация се извършва от услугата docs.",
      "doctorHint": "Изпълнете `zavorth doctor` за проверки на здравето, мрежата и базата данни.",
      "doctorStatus": "Пълната диагностика на системата се предоставя от вградения път `zavorth doctor`.",
      "helpHint": "Изпълнете `zavorth <command>` или натиснете / в разговора.",
      "installHint": "Изпълнете `zavorth install plugins` или `zavorth install skills` за управление на добавки.",
      "memoryHint": "Търсенето и прегледът на паметта се извършват от услугата mnemos.",
      "networkHint": "Мрежови възли, сателити и DNS се проверяват тук.",
      "securityHint": "Изпълнете `zavorth secrets` или `zavorth sandbox` за текущо състояние.",
      "securityStatus": "Състоянието на трезора и пясъчника се предоставя от вградените пътища за сигурност.",
      "tasksHint": "Таблите със задачи, работните потоци, целите и cron се управляват тук.",
      "versionHint": "Изпълнете `zavorth doctor` за пълна диагностика на системата.",
      "versionStatus": "Версията на продукта се съобщава от вградения път `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter изпраща. Shift+Enter добавя ред. / отваря командите. v превключва гласа.",
      "multilineHint": "Shift+Enter за нов ред",
      "opsHint": "Tab сменя секциите. a одобрява. r отхвърля. d отлага. Ctrl+C прекъсва безопасно.",
      "placeholder": "Питайте Zavorth",
      "section": {
        "approvals": "Одобрения",
        "channels": "Канали",
        "chat": "Разговор",
        "diffs": "Различия",
        "logs": "Дневници",
        "memory": "Памет",
        "providers": "Доставчици",
        "sandbox": "Пясъчник",
        "tasks": "Задачи",
        "voice": "Глас"
      }
    }
  }
});

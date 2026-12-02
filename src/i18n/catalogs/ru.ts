/**
 * Generated builtin catalog for "ru" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const ru: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Каналы Zavorth",
    "envReadiness": "Готовность окружения (токены присутствуют, значения скрыты):",
    "nextSteps": "Дальнейшие шаги:",
    "tokenEnvSet": "токен окружения задан",
    "notSet": "не задан",
    "channelManifests": "Манифесты возможностей (с тегом канала):",
    "noChannelManifests": "Манифесты возможностей с тегом канала не найдены.",
    "tagline": "Локально-ориентированная управляемая среда ИИ-агента",
    "usage": "Использование:",
    "usageHome": "главная страница продукта (офлайн)",
    "usageCapability": "запустить возможность",
    "usageCode": "открыть Code TUI",
    "usageHelp": "этот экран",
    "usageVersion": "вывести версию",
    "quickStart": "Быстрый старт:",
    "qsDoctor": "диагностика готовности терминала",
    "qsSetup": "настроить провайдеров и доверие",
    "qsStart": "запустить управляемую среду",
    "qsProviders": "статус провайдера",
    "qsHome": "краткий статус и следующий шаг",
    "qsCapabilities": "полный список команд",
    "codeTui": "TUI кода:",
    "codeShell": "оболочка для кодинга (интерактивная)",
    "codeVersion": "версия Code TUI",
    "commands": "Команды:",
    "moreCount": "+{count} ещё",
    "more": "Ещё: zavorth capabilities",
    "panelHelp": "Справка Zavorth"
  },
  "common": {
    "save": "Сохранить",
    "saving": "Сохранение...",
    "cancel": "Отмена",
    "close": "Закрыть",
    "confirm": "Подтвердить",
    "delete": "Удалить",
    "refresh": "Обновить",
    "retry": "Повторить",
    "search": "Поиск...",
    "loading": "Загрузка...",
    "create": "Создать",
    "creating": "Создание...",
    "clear": "Очистить",
    "enabled": "Включено",
    "disabled": "Отключено",
    "active": "Активно",
    "inactive": "Неактивно",
    "status": "Статус",
    "actions": "Действия",
    "details": "Подробности",
    "error": "Ошибка",
    "success": "Успех",
    "none": "Нет"
  },
  "app": {
    "title": "Zavorth Рабочий стол",
    "tagline": "Автономный комплект разработки ИИ",
    "chat": "Чат",
    "files": "Файлы",
    "approvals": "Согласования",
    "memory": "Память Mnemos",
    "plugins": "Плагины",
    "channels": "Каналы",
    "settings": "Настройки",
    "workboard": "Канбан-матрица",
    "automations": "Автоматизации",
    "analytics": "Аналитика"
  },
  "chat": {
    "placeholder": "Спросите Zavorth о чём угодно или поручите задачу по программированию...",
    "send": "Отправить",
    "stop": "Остановить",
    "clearHistory": "Очистить историю",
    "emptyState": "Сообщений пока нет. Отправьте запрос, чтобы начать.",
    "tokens": "токены",
    "thinking": "Думаю...",
    "errorOccurred": "Произошла ошибка при генерации ответа."
  },
  "channels": {
    "title": "Мультиканальный шлюз",
    "description": "Настройка и мониторинг мостов к внешним платформам обмена сообщениями.",
    "primaryChannel": "Основной канал",
    "telegram": "Шлюз Telegram",
    "discord": "Шлюз Discord",
    "slack": "Шлюз Slack",
    "whatsapp": "Шлюз WhatsApp",
    "web": "Веб-консоль",
    "notConfigured": "Не настроено",
    "connected": "Подключено",
    "disconnected": "Отключено"
  },
  "providers": {
    "title": "LLM Маршрутизатор моделей",
    "description": "Настройте основных ИИ-провайдеров, учётные данные API и резервную маршрутизацию.",
    "primaryProvider": "Основной провайдер",
    "primaryModel": "Основная модель",
    "fallbackModel": "Резервная модель",
    "apiKey": "Ключ API",
    "saveRoute": "Сохранить маршрут",
    "savedSuccessfully": "Маршрут ИИ успешно сохранён.",
    "saveFailed": "Не удалось сохранить конфигурацию маршрута ИИ.",
    "interview": {
      "choices": {
        "title": "Доступные действия:"
      },
      "unreachable": {
        "title": "Конечная точка провайдера недоступна",
        "desc": "Указанный базовый URL недоступен по сети. Проверьте хост, порт или сетевое подключение.",
        "choice": {
          "fix_base_url": "Обновить базовый URL или hostname/port",
          "retry_reachability": "Повторить попытку подключения",
          "delegate_agent_reachability": "Попросить агента Zavorth провести диагностику и настройку"
        }
      },
      "tlsFailure": {
        "title": "Ошибка рукопожатия TLS / SSL",
        "desc": "Проверка сертификата SSL/TLS не удалась, либо конечная точка обслуживает обычный HTTP на HTTPS URL.",
        "choice": {
          "switch_to_http": "Переключить протокол на обычный HTTP",
          "allow_self_signed": "Принимать сертификаты self-signed TLS для этого провайдера",
          "delegate_agent_tls": "Попросить агента Zavorth настроить параметры TLS"
        }
      },
      "authRejected": {
        "title": "Аутентификация отклонена (HTTP 401)",
        "desc": "Провайдер отклонил учётные данные запроса. Ключ API отсутствует, недействителен или требует настраиваемого формата заголовка авторизации.",
        "choice": {
          "update_api_key": "Указать или обновить ключ API",
          "custom_auth_header": "Изменить формат заголовка авторизации",
          "disable_auth": "Использовать режим без аутентификации (Локальный / Без ключа API)"
        }
      },
      "forbidden": {
        "title": "Доступ запрещён (HTTP 403)",
        "desc": "Сервер получил запрос, но отказал в авторизации. Это может указывать на недостаток кредитов API, отсутствие организационных заголовков или ограничения по IP.",
        "choice": {
          "set_org_header": "Добавить заголовок организации или проекта",
          "update_api_key_forbidden": "Использовать другой ключ API с повышенными правами",
          "delegate_agent_forbidden": "Попросить агента Zavorth проверить разрешения API"
        }
      },
      "nonJson": {
        "title": "Получен ответ не в формате JSON",
        "desc": "Конечная точка вернула HTML или обычный текст вместо JSON. Базовый URL может указывать на веб-панель вместо корня API.",
        "choice": {
          "adjust_base_path": "Скорректировать базовый путь URL API",
          "switch_to_stdio": "Переключиться на протокол процесса command-line stdio",
          "delegate_agent_nonjson": "Попросить Zavorth Agent создать пользовательский адаптер"
        }
      },
      "noModelListing": {
        "title": "Обнаружение моделей не удалось (модели не перечислены)",
        "desc": "Конечная точка не предоставляет стандартный endpoint /v1/models или вернула пустой список моделей.",
        "choice": {
          "custom_models_endpoint": "Указать альтернативный путь endpoint для обнаружения моделей",
          "manual_model_ids": "Ввести ID модели(ей) вручную",
          "test_direct_chat_model": "Протестировать прямой чат с конкретным ID модели",
          "delegate_agent_models": "Попросить Zavorth Agent исследовать доступные модели"
        }
      },
      "unexpectedEnvelope": {
        "title": "Неожиданная обёртка запроса/ответа",
        "desc": "Конечная точка ответила JSON, но схема ответа не соответствует стандартному формату, совместимому с OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Настроить декларативное сопоставление полей (компилятор схемы Wire)",
          "switch_known_protocol": "Переключиться на известный нативный протокольный адаптер",
          "delegate_agent_envelope": "Попросить Zavorth Agent создать пользовательский адаптер (Дверь 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Постоянная память Mnemos",
    "description": "Контекстные факты, семантический векторный поиск и хранилище знаний cross-session.",
    "searchFacts": "Поиск запомненных фактов...",
    "recall": "Извлечь знания",
    "forget": "Забыть факт",
    "totalFacts": "Всего фактов",
    "noFactsRecorded": "Факты в памяти пока не записаны."
  },
  "kanban": {
    "title": "Матрица канбан роя",
    "description": "Продвижение задач DAG в реальном времени, назначения исполнителей и состояния ремонта.",
    "backlog": "Бэклог",
    "inProgress": "В работе",
    "review": "Проверка",
    "autoRepairLane": "Авторемонт",
    "done": "Готово",
    "createTask": "Новая задача",
    "taskTitle": "Название задачи",
    "priority": "Приоритет"
  },
  "autoRepair": {
    "title": "Автоматическое восстановление с замкнутым циклом",
    "description": "Автономная диагностика, генерация патчей, проверка тестами и восстановление после отката.",
    "resolvingFailure": "Устранение сбоя инцидента...",
    "patchApplied": "Точечный патч применён.",
    "testsPassing": "Проверочные тесты проходят успешно.",
    "rollbackRecovered": "Точечный откат безопасно восстановлен.",
    "incidentHistory": "История инцидентов"
  },
  "codeGraph": {
    "title": "Граф кодовой базы AST",
    "description": "Определения символов, зависимости вызывающих сторон cross-file и анализ влияния.",
    "symbolsIndexed": "Проиндексировано символов",
    "callGraph": "Граф вызовов",
    "impactAnalysis": "Анализ влияния",
    "callerDependencies": "Зависимости вызывающих сторон"
  },
  "diffReview": {
    "title": "Расширенный анализ различий (Speculative Diff Review)",
    "description": "Предварительная оценка рисков перед коммитом, защита контрактов и аудит безопасности.",
    "riskRating": "Оценка риска",
    "securityAudit": "Аудит безопасности",
    "secretCheck": "Проверка утечки секретов",
    "breakingChanges": "Проверка ломающих изменений контрактов",
    "approved": "Одобрено",
    "rejected": "Отклонено"
  },
  "approvals": {
    "title": "Шлюз безопасности выполнения",
    "description": "Проверяйте и утверждайте чувствительные вызовы инструментов, запись файлов и выполнение команд оболочки.",
    "pendingApprovals": "Ожидающие утверждения",
    "approve": "Утвердить",
    "reject": "Отклонить",
    "riskLevel": "Уровень риска",
    "commandPreview": "Предпросмотр команды",
    "noPendingApprovals": "Ожидающих утверждений нет."
  },
  "settings": {
    "title": "Системные настройки",
    "language": "Язык",
    "theme": "Тема",
    "logLevel": "Уровень журналирования",
    "resetDefaults": "Сбросить до значений по умолчанию"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — ссылка {ref}",
      "hint": "Используйте интерактивные элементы управления, ответьте номером варианта или опишите своё решение своими словами.",
      "clarificationNeeded": "Не удалось с уверенностью определить ваше решение. Пожалуйста, выберите номер варианта или нажмите одну из кнопок."
    },
    "choices": {
      "header": "Выберите, как поступить с этим действием:",
      "once": "Выполнить один раз",
      "session": "На эту сессию",
      "always": "Всегда разрешать",
      "defer": "Отложить / Приостановить",
      "deny": "Запретить",
      "other": "Настроить / Свой вариант",
      "descriptions": {
        "once": "Разрешить только это выполнение",
        "session": "Запомнить на текущую сессию",
        "always": "Запомнить навсегда для этого tool/pattern",
        "defer": "Приостановить выполнение без блокировки или отмены",
        "deny": "Немедленно заблокировать выполнение",
        "other": "Предоставить управляющие указания или изменённые параметры"
      }
    },
    "receipt": {
      "approved": "Одобрено {ref} ({choice}).",
      "denied": "Отклонено одобрение {ref}.",
      "notFound": "Ожидающее одобрение для {ref} не найдено.",
      "resolvedApprovedElsewhere": "Решено в другом месте: одобрение {ref} было разрешено на другой поверхности. Здесь действий не требуется.",
      "resolvedDeniedElsewhere": "Решено в другом месте: одобрение {ref} было отклонено на другой поверхности. Здесь действий не требуется."
    },
    "bulk": {
      "approvedAll": "Одобрены все {count} одобрение(я) ({choice}).",
      "deniedAll": "Отклонены {count} одобрение(я).",
      "approvedPartial": "Одобрено {resolved} из {total} одобрение(й) ({choice}).",
      "deniedPartial": "Отклонено {resolved} из {total} одобрение(й).",
      "notFound": "Ожидающее одобрение для всех не найдено."
    },
    "other": {
      "armed": "Опишите ваш ответ для {count} ожидающих одобрение(й); ваше следующее сообщение будет зафиксировано как контекст решения.",
      "deniedWithReason": "Отклонены {count} одобрение(я). Ваш ответ был передан агенту.",
      "referencedNotFound": "Ожидающее одобрение для указанных одобрений не найдено."
    }
  },
  "connections": {
    "title": "Универсальная подсистема подключений",
    "connectedSuccess": "Подключено к **{target}** успешно!",
    "disconnectedSuccess": "Отключено от **{target}**. Локальные секреты удалены.",
    "alreadyConnected": "Целевой объект **{target}** уже подключён (статус: `connected`).",
    "notConnected": "Нет подключения к '{target}'.",
    "unrecognizedTarget": "Целевой объект '{target}' не распознан.",
    "rateLimitExceeded": "Превышен лимит запросов: вы можете выполнять не более 10 команд подключения в минуту. Пожалуйста, подождите.",
    "apiKeyPrompt": "Чтобы подключить **{target}**, укажите ваш {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Чтобы подключить **{target}**, укажите путь к локальному каталогу:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Чтобы завершить авторизацию устройства для **{target}**:\n1. Откройте: {url}\n2. Введите код сопряжения: `{code}`",
    "catalogTitle": "Каталог доступных подключений",
    "noActiveConnections": "Активных подключений не найдено.\n\n• Подключить интеграцию: `/connect <target>`\n• Посмотреть доступный каталог: `/connections catalog`",
    "usageConnect": "**Использование команды подключения:**\n`/connect <target> [credential]`\n\n**Примеры:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nИспользуйте `/connections catalog`, чтобы увидеть все доступные цели.",
    "usageDisconnect": "Использование: `/disconnect <target>`\nПример: `/disconnect stripe`",
    "handshakeInProgress": "Установка соединения с этой целью уже выполняется.",
    "pathVerificationFailed": "❌ Проверка пути для **{target}** не удалась: {details}",
    "apiKeyVerificationFailed": "❌ Проверочный запрос для **{target}** не удался: {details}",
    "oauthClickLink": "🔗 **Подключить {target}:**\nНажмите на ссылку ниже, чтобы авторизовать Zavorth:\n[Авторизовать {target}]({url})",
    "oauthEnded": "⚠️ Авторизация OAuth завершилась для **{target}**: {details}",
    "activeConnectionsHeader": "**Ваши активные подключения ({count}):**",
    "catalogEmpty": "В каталоге подключений сейчас нет доступных целей.",
    "statusHeader": "**Состояние подключений:**",
    "statusEmpty": "Нет активных подключений для отчёта о состоянии.",
    "guidanceLabel": "💡 **Подсказка:**",
    "reconnectHint": "• Чтобы переподключиться или обновить учётные данные: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Чтобы отключиться: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Локальный каталог проверен по адресу: `{path}`",
    "credentialsVaultSuffix": "Учётные данные зашифрованы и надёжно сохранены в хранилище.",
    "secretStoreFailed": "❌ Не удалось сохранить зашифрованные учётные данные для **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Подключить {target} (Device Code Flow):**\n1. Откройте ссылку для авторизации: {url}\n2. Подтвердите авторизацию в браузере.\n3. Zavorth автоматически завершит установку соединения.",
    "missingDeviceVerificationUrl": "Отсутствует URL верификации устройства URL",
    "oauthConnectedSuccess": "✅ Успешное подключение к **{target}** через OAuth2!",
    "oauthExchangeFailed": "❌ Ошибка обмена токенами OAuth для **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Не удалось запустить прослушиватель обратного вызова OAuth: {details}",
    "oauthConfigActive": "Конфигурация OAuth для **{target}** активна.",
    "catalogConnectHint": "Чтобы подключить любую цель, введите: `/connect <target>`",
    "statusLabel": "Статус",
    "healthLabel": "Состояние",
    "authLabel": "Аутентификация",
    "connectedAtLabel": "Время подключения",
    "disconnectServiceHint": "• Отключить сервис: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Стиль персоны обновлён для {id}.",
    "memoryInspected": "Граф памяти для {id}: {count} записей.",
    "memoryCleared": "Память очищена для {id}.",
    "pipelineStarted": "Конвейер запущен: {chain}.",
    "invalidSyntax": "Неверный синтаксис. Ожидаемый формат: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Персона {id} не найдена в реестре."
  },
  "commands": {
    "redeem": {
      "title": "Погашение купона",
      "missing_summary": "Отсутствует код купона.",
      "missing_code": "Пожалуйста, укажите код купона: /redeem <CODE>",
      "failed_title": "Ошибка погашения",
      "success_title": "Купон успешно погашен!",
      "permissions_granted": "Разрешения предоставлены",
      "view_menu": "Открыть новое меню",
      "usage_title": "Инструкции по использованию",
      "success": "Купон «{label}» успешно погашен. Разрешения обновлены.",
      "failed": "Ошибка погашения: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Требуется одобрение: {subject}",
      "item": "Пункт #{ordinal} · {subject}",
      "ref": "Ссылка: {shortId}",
      "useButtons": "Используйте кнопки ниже или ответьте, указав {approve} · {reject}.",
      "noButtons": "На этой поверхности нет интерактивных кнопок. Ответьте, указав:",
      "listPending": "/perm — показать ожидающие одобрения",
      "actions": {
        "approve": {
          "once": "✓ Одобрить",
          "session": "✓ Одобрить на эту сессию",
          "workspace": "✓ Одобрить для этого рабочего пространства",
          "persistent": "✓ Одобрить навсегда"
        },
        "reject": "✗ Отклонить"
      },
      "queueTitle": "Ожидающие подтверждения ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Не удалось применить изменение к {path}. Уже записанные файлы были восстановлены до прежнего содержимого.",
        "change_id_not_found": "Идентификатор изменения не найден. Откат не выполнялся.",
        "change_id_other_user": "Это изменение создано другим авторизованным пользователем и не может быть отменено здесь.",
        "changeset_applied": "Набор изменений применён к {count} файл(ам).",
        "changeset_failed": "Не удалось завершить применение набора изменений.",
        "file_changed": "Файл {path} изменился с момента создания предпросмотра. Создайте новый предпросмотр, чтобы не применить устаревший патч.",
        "rollback_completed": "Откат завершён: восстановлено {count} файл(ов).",
        "rollback_interrupted": "Откат прерван на {path}: {reason}. Уже обработанные файлы остаются восстановленными.",
        "validation_failed_again": "Проверка снова не пройдена для {path}. Изменение не было применено."
      },
      "preview": {
        "build_failed": "Глубокая проверка сборки не пройдена: {reason}",
        "change_blocked": "Изменение заблокировано для {path}: {reason}",
        "changeset_validation_failed": "Проверка не пройдена для {path}; предпросмотр не был создан.",
        "deep_validation_blocked": "Глубокая проверка заблокировала изменение для {path}.",
        "inform_goal": "Опишите цель, которую должен достичь selfmod.",
        "no_safe_files": "Для этой цели не найдено безопасных файлов для изменения.",
        "no_registry": "Предпросмотр записан. В этой среде исполнения нет центрального реестра согласований, поэтому здесь нечего утверждать."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Резервная копия",
      "reset": "Сбросить состояние"
    },
    "channels": {
      "description": "Подключённые каналы",
      "doctor": "Диагностика каналов",
      "gateway": "Шлюз канала",
      "message": "Отправить сообщение в канал",
      "pair": "Связать канал",
      "status": "Статус каналов",
      "webhooks": "Вебхуки канала"
    },
    "chat": {
      "description": "Чат с агентом"
    },
    "config": {
      "description": "Конфигурация",
      "locale": "Языковые настройки",
      "rules": "Правила",
      "setup": "Мастер настройки",
      "skin": "Внешний вид"
    },
    "daemon": {
      "deploy": "Развернуть демон",
      "description": "Жизненный цикл демона",
      "start": "Запустить демон",
      "status": "Статус демона",
      "stop": "Остановить демон"
    },
    "docs": {
      "description": "Документация"
    },
    "doctor": {
      "description": "Диагностика системы",
      "dns": "Проверка DNS",
      "explain": "Объяснить проверку",
      "proxy": "Проверка прокси"
    },
    "help": {
      "description": "Справка по командам"
    },
    "home": {
      "description": "Краткий статус и следующий шаг"
    },
    "install": {
      "browse": "Обзор дополнений",
      "description": "Установить дополнения",
      "packages": "Управление пакетами",
      "plugins": "Управление плагинами",
      "skills": "Управление навыками"
    },
    "memory": {
      "description": "Слой памяти",
      "search": "Поиск в памяти"
    },
    "network": {
      "description": "Сеть",
      "nodes": "Узлы сети",
      "satellite": "Спутник"
    },
    "security": {
      "description": "Безопасность",
      "pairing": "Сопряжение",
      "qr": "QR-коды",
      "sandbox": "Песочница",
      "secrets": "Секреты"
    },
    "tasks": {
      "board": "Доска задач",
      "cron": "Запланированные задачи",
      "description": "Задачи и автоматизация",
      "goals": "Цели",
      "swarm": "Параллельная работа",
      "workflows": "Рабочие процессы"
    },
    "version": {
      "description": "Версия продукта"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Найти действие",
          "preview": "Предпросмотр действия"
        },
        "approvals": {
          "open": "Проверить одобрения"
        },
        "diff": {
          "open": "Открыть различия"
        },
        "ide": {
          "open": "Открыть в редакторе"
        },
        "providers": {
          "pick": "Выбрать модель"
        },
        "sandbox": {
          "status": "Статус песочницы"
        },
        "satellite": {
          "foundation": "Проверить основу устройств"
        },
        "swarm": {
          "cloud-pool": "Проверить облачный пул роя",
          "configure": "Настроить запуск роя",
          "plan": "Спланировать параллельную работу"
        },
        "voice": {
          "toggle": "Переключить голосовое пробуждение"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Каналы",
        "config": "Конфигурация",
        "core": "Основные",
        "operations": "Операции",
        "plugins": "Плагины",
        "runtime": "Выполнение",
        "security": "Безопасность",
        "system": "Система"
      }
    },
    "panel": {
      "backupHint": "Выполните `zavorth backup create`, чтобы создать снимок.",
      "channelsHint": "Выполните `zavorth channels <name> pair`, чтобы связать канал.",
      "channelsStatus": "Список каналов предоставляется собственным путём `zavorth channels`.",
      "chatHint": "Выполните `zavorth chat`, чтобы запустить терминальный чат.",
      "chatStatus": "Интерактивный сеанс чата запускается средой агента.",
      "configHint": "Выполните `zavorth config setup` для мастера настройки.",
      "daemonHint": "Выполните `zavorth daemon start`, чтобы запустить режим 24/7.",
      "daemonStatus": "Жизненный цикл демона предоставляется собственным путём `zavorth daemon`.",
      "docsHint": "Генерация документации выполняется службой docs.",
      "doctorHint": "Выполните `zavorth doctor` для проверок здоровья, сети и базы данных.",
      "doctorStatus": "Полная диагностика системы предоставляется собственным путём `zavorth doctor`.",
      "helpHint": "Выполните `zavorth <command>` или нажмите / в чате.",
      "installHint": "Выполните `zavorth install plugins` или `zavorth install skills` для управления дополнениями.",
      "memoryHint": "Поиск и осмотр памяти выполняются службой mnemos.",
      "networkHint": "Узлы сети, спутники и DNS проверяются здесь.",
      "securityHint": "Выполните `zavorth secrets` или `zavorth sandbox` для текущего статуса.",
      "securityStatus": "Статус хранилища и песочницы предоставляется собственными путями безопасности.",
      "tasksHint": "Доски задач, рабочие процессы, цели и cron управляются здесь.",
      "versionHint": "Выполните `zavorth doctor` для полной диагностики системы.",
      "versionStatus": "Версия продукта сообщается собственным путём `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter отправляет. Shift+Enter добавляет строку. / открывает команды. v переключает голос.",
      "multilineHint": "Shift+Enter для новой строки",
      "opsHint": "Tab переключает разделы. a одобряет. r отклоняет. d откладывает. Ctrl+C безопасно прерывает.",
      "placeholder": "Спросите Zavorth",
      "section": {
        "approvals": "Одобрения",
        "channels": "Каналы",
        "chat": "Чат",
        "diffs": "Изменения",
        "logs": "Журналы",
        "memory": "Память",
        "providers": "Провайдеры",
        "sandbox": "Песочница",
        "tasks": "Задачи",
        "voice": "Голос"
      }
    }
  }
});

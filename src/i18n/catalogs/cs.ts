/**
 * Generated builtin catalog for "cs" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const cs: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Kanály Zavorth",
    "envReadiness": "Připravenost prostředí (tokeny přítomny, hodnoty skryty):",
    "nextSteps": "Další kroky:",
    "tokenEnvSet": "token nastaven",
    "notSet": "nenastaven",
    "channelManifests": "Manifesty schopností (s tagem kanálu):",
    "noChannelManifests": "Nenalezeny žádné manifesty schopností s tagem kanálu.",
    "tagline": "Lokálně orientovaný řízený runtime AI agenta",
    "usage": "Použití:",
    "usageHome": "domovská stránka produktu (offline)",
    "usageCapability": "spustit schopnost",
    "usageCode": "otevřít Code TUI",
    "usageHelp": "tato obrazovka",
    "usageVersion": "vypsat verzi",
    "quickStart": "Rychlý start:",
    "qsDoctor": "diagnostika připravenosti terminálu",
    "qsSetup": "nastavit poskytovatele a důvěru",
    "qsStart": "spustit řízený runtime",
    "qsProviders": "stav poskytovatele",
    "qsHome": "stručný stav a další krok",
    "qsCapabilities": "úplný seznam příkazů",
    "codeTui": "Kódové TUI:",
    "codeShell": "kódovací shell (interaktivní)",
    "codeVersion": "verze Code TUI",
    "commands": "Příkazy:",
    "moreCount": "+{count} další",
    "more": "Více: zavorth capabilities",
    "panelHelp": "Nápověda Zavorth"
  },
  "common": {
    "save": "Uložit",
    "saving": "Ukládání...",
    "cancel": "Zrušit",
    "close": "Zavřít",
    "confirm": "Potvrdit",
    "delete": "Smazat",
    "refresh": "Obnovit",
    "retry": "Zkusit znovu",
    "search": "Hledat...",
    "loading": "Načítání...",
    "create": "Vytvořit",
    "creating": "Vytváření...",
    "clear": "Vymazat",
    "enabled": "Povoleno",
    "disabled": "Zakázáno",
    "active": "Aktivní",
    "inactive": "Neaktivní",
    "status": "Stav",
    "actions": "Akce",
    "details": "Detaily",
    "error": "Chyba",
    "success": "Úspěch",
    "none": "Žádné"
  },
  "app": {
    "tagline": "Autonomní AI vývojová sada",
    "files": "Soubory",
    "approvals": "Schválení",
    "memory": "Paměť Mnemos",
    "plugins": "Pluginy",
    "channels": "Kanály",
    "settings": "Nastavení",
    "workboard": "Kanban matice",
    "automations": "Automatizace",
    "analytics": "Analytika",
    "title": "Zavorth pro počítač",
    "chat": "Konverzace"
  },
  "chat": {
    "placeholder": "Zeptejte se Zavorth na cokoli nebo přidělte kódovací misi...",
    "send": "Odeslat",
    "stop": "Zastavit",
    "clearHistory": "Vymazat historii",
    "emptyState": "Zatím žádné zprávy. Začněte odesláním dotazu.",
    "tokens": "tokeny",
    "thinking": "Přemýšlím...",
    "errorOccurred": "Při generování odpovědi došlo k chybě."
  },
  "channels": {
    "title": "Vícekanálová brána",
    "description": "Konfigurujte a monitorujte mosty externích messagingových platforem.",
    "primaryChannel": "Hlavní kanál",
    "telegram": "Telegram brána",
    "discord": "Discord brána",
    "slack": "Slack brána",
    "whatsapp": "WhatsApp brána",
    "web": "Webová konzole",
    "notConfigured": "Nenakonfigurováno",
    "connected": "Připojeno",
    "disconnected": "Odpojeno"
  },
  "providers": {
    "description": "Nakonfigurujte primární poskytovatele AI, přihlašovací údaje API a záložní směrování.",
    "primaryProvider": "Primární poskytovatel",
    "primaryModel": "Primární model",
    "fallbackModel": "Záložní model",
    "apiKey": "Klíč API",
    "saveRoute": "Uložit směrování",
    "savedSuccessfully": "Směrování AI bylo úspěšně uloženo.",
    "saveFailed": "Nepodařilo se uložit konfiguraci směrování AI.",
    "interview": {
      "choices": {
        "title": "Dostupné akce:"
      },
      "unreachable": {
        "title": "Koncový bod poskytovatele je nedostupný",
        "desc": "Zadaný base URL nebylo možné dosáhnout přes síť. Zkontrolujte prosím hostitele, port nebo síťové připojení.",
        "choice": {
          "fix_base_url": "Aktualizovat base URL nebo hostname/port",
          "retry_reachability": "Zkusit připojení znovu",
          "delegate_agent_reachability": "Požádat agenta Zavorth o diagnostiku a konfiguraci"
        }
      },
      "tlsFailure": {
        "title": "Selhání handshake TLS / SSL",
        "desc": "Ověření certifikátu SSL/TLS selhalo nebo koncový bod obsluhuje plain HTTP na HTTPS URL.",
        "choice": {
          "switch_to_http": "Přepnout protokol na plain HTTP",
          "allow_self_signed": "Přijmout certifikáty self-signed TLS pro tohoto poskytovatele",
          "delegate_agent_tls": "Požádat agenta Zavorth o konfiguraci parametrů TLS"
        }
      },
      "authRejected": {
        "title": "Ověření zamítnuto (HTTP 401)",
        "desc": "Poskytovatel zamítl přihlašovací údaje požadavku. Klíč API chybí, je neplatný, nebo vyžaduje vlastní formát autorizační hlavičky.",
        "choice": {
          "update_api_key": "Zadat nebo aktualizovat klíč API",
          "custom_auth_header": "Změnit formát autorizační hlavičky",
          "disable_auth": "Použít neověřený režim (Local / Bez klíče API)"
        }
      },
      "forbidden": {
        "title": "Přístup odepřen (HTTP 403)",
        "desc": "Server požadavek přijal, ale odmítl autorizaci. To může znamenat nedostatečné kredity API, chybějící hlavičky organizace nebo omezení IP adres.",
        "choice": {
          "set_org_header": "Přidat hlavičku organizace nebo projektu",
          "update_api_key_forbidden": "Použít jiný klíč API se zvýšenými oprávněními",
          "delegate_agent_forbidden": "Požádat agenta Zavorth o prošetření oprávnění API"
        }
      },
      "nonJson": {
        "title": "Obdržena odpověď, která není JSON",
        "desc": "Endpoint vrátil HTML nebo prostý text místo JSON. Základní URL může místo kořene API ukazovat na webový dashboard.",
        "choice": {
          "adjust_base_path": "Upravit cestu základního URL API",
          "switch_to_stdio": "Přepnout na protokol stdio procesu command-line",
          "delegate_agent_nonjson": "Požádat agenta Zavorth o vytvoření vlastního adaptéru"
        }
      },
      "noModelListing": {
        "title": "Zjišťování modelů selhalo (žádné modely nejsou uvedeny)",
        "desc": "Endpoint nezpřístupňuje standardní endpoint /v1/models nebo vrátil prázdný seznam modelů.",
        "choice": {
          "custom_models_endpoint": "Zadat alternativní cestu endpointu pro zjišťování modelů",
          "manual_model_ids": "Zadat ID modelů ručně",
          "test_direct_chat_model": "Otestovat přímý chat s konkrétním ID modelu",
          "delegate_agent_models": "Požádat agenta Zavorth o prozkoumání dostupných modelů"
        }
      },
      "unexpectedEnvelope": {
        "title": "Neočekávaná obálka požadavku/odpovědi",
        "desc": "Endpoint odpověděl s JSON, ale schéma odpovědi neodpovídá standardnímu formátu kompatibilnímu s OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Nastavit deklarativní mapování polí (Wire Schema Compiler)",
          "switch_known_protocol": "Přepnout na známý nativní protokolový adaptér",
          "delegate_agent_envelope": "Požádat agenta Zavorth o vytvoření vlastního adaptéru (Door 3)"
        }
      }
    },
    "title": "Směrovač modelů LLM"
  },
  "mnemos": {
    "title": "Mnemos Trvalá paměť",
    "description": "Kontextová fakta, sémantické vektorové vyhledávání a úložiště znalostí cross-session.",
    "searchFacts": "Hledat zapamatovaná fakta...",
    "recall": "Vyvolat znalosti",
    "forget": "Zapomenout fakt",
    "totalFacts": "Celkem faktů",
    "noFactsRecorded": "Zatím nebyla zaznamenána žádná paměťová fakta."
  },
  "kanban": {
    "title": "Kanban matice hejna",
    "description": "Průběh úloh DAG v reálném čase, přiřazení pracovníků a stavy oprav.",
    "backlog": "Zásobník",
    "inProgress": "Probíhá",
    "review": "Kontrola",
    "autoRepairLane": "Automatická oprava",
    "done": "Hotovo",
    "createTask": "Nová úloha",
    "taskTitle": "Název úlohy",
    "priority": "Priorita"
  },
  "autoRepair": {
    "title": "Uzavřená smyčka automatické opravy",
    "description": "Autonomní diagnostika, generování záplat, ověření testy a obnova vrácením změn.",
    "resolvingFailure": "Řešení selhání incidentu...",
    "patchApplied": "Cílená záplatována.",
    "testsPassing": "Ověřovací testy procházejí.",
    "rollbackRecovered": "Cílený rollback bezpečně obnoven.",
    "incidentHistory": "Historie incidentů"
  },
  "codeGraph": {
    "title": "Graf kódové základny AST",
    "description": "Definice symbolů, závislosti volajících cross-file a analýza dopadu.",
    "symbolsIndexed": "Indexované symboly",
    "callGraph": "Graf volání",
    "impactAnalysis": "Analýza dopadu",
    "callerDependencies": "Závislosti volajících"
  },
  "diffReview": {
    "title": "Spekulativní kontrola diffu",
    "description": "Skórování rizik před commitnutím, ochrana kontraktů a bezpečnostní audit.",
    "riskRating": "Hodnocení rizika",
    "securityAudit": "Bezpečnostní audit",
    "secretCheck": "Kontrola úniku tajných údajů",
    "breakingChanges": "Kontrola narušení kontraktů",
    "approved": "Schváleno",
    "rejected": "Zamítnuto"
  },
  "approvals": {
    "title": "Brána bezpečnosti provádění",
    "description": "Kontrolujte a schvalujte citlivá volání nástrojů, zápisy do souborů a spouštění shellu.",
    "pendingApprovals": "Čekající schválení",
    "approve": "Schválit",
    "reject": "Zamítnout",
    "riskLevel": "Úroveň rizika",
    "commandPreview": "Náhled příkazu",
    "noPendingApprovals": "Nejsou vyžadována žádná čekající schválení."
  },
  "settings": {
    "title": "Nastavení systému",
    "language": "Jazyk",
    "theme": "Motiv",
    "logLevel": "Úroveň protokolování",
    "resetDefaults": "Obnovit výchozí hodnoty"
  },
  "approval": {
    "prompt": {
      "hint": "Použijte interaktivní ovládací prvky, odpovězte číslem volby, nebo popište své rozhodnutí vlastními slovy.",
      "clarificationNeeded": "Nepodařilo se mi s jistotou určit vaše rozhodnutí. Vyberte prosím číslo volby nebo klikněte na jedno z tlačítek.",
      "entry": "{ordinal}[{risk}] {label} — ref. {ref}"
    },
    "choices": {
      "header": "Zvolte, jak s touto akcí naložit:",
      "once": "Spustit jednou",
      "session": "Toto sezení",
      "always": "Vždy povolit",
      "defer": "Odložit / Pozastavit",
      "deny": "Zamítnout",
      "other": "Upravit / Vlastní",
      "descriptions": {
        "once": "Povolit pouze toto spuštění",
        "session": "Zapamatovat pro aktuální sezení",
        "always": "Zapamatovat trvale pro tento tool/pattern",
        "defer": "Pozastavit spuštění bez blokování nebo zrušení",
        "deny": "Okamžitě zablokovat spuštění",
        "other": "Poskytnout řídicí pokyny nebo změněné parametry"
      }
    },
    "receipt": {
      "approved": "Schváleno {ref} ({choice}).",
      "denied": "Zamítnuto schválení {ref}.",
      "notFound": "Nebylo nalezeno žádné čekající schválení pro {ref}.",
      "resolvedApprovedElsewhere": "Vyřešeno jinde: schválení {ref} bylo schváleno na jiném povrchu. Zde není nutná žádná akce.",
      "resolvedDeniedElsewhere": "Vyřešeno jinde: schválení {ref} bylo zamítnuto na jiném povrchu. Zde není nutná žádná akce."
    },
    "bulk": {
      "approvedAll": "Schváleny všechny {count} schválení ({choice}).",
      "deniedAll": "Zamítnuta schválení {count}.",
      "approvedPartial": "Schváleno {resolved} z {total} schválení ({choice}).",
      "deniedPartial": "Zamítnuto {resolved} z {total} schválení.",
      "notFound": "Nebylo nalezeno žádné čekající schválení pro všechny."
    },
    "other": {
      "armed": "Popište svou odpověď pro {count} čekajících schválení; vaše další zpráva bude zachycena jako kontext rozhodnutí.",
      "deniedWithReason": "Zamítnuta schválení {count}. Vaše odpověď byla předána agentovi.",
      "referencedNotFound": "Pro odkazovaná schválení nebylo nalezeno žádné čekající schválení."
    }
  },
  "connections": {
    "title": "Univerzální subsystém připojení",
    "connectedSuccess": "Úspěšně připojeno k **{target}**!",
    "disconnectedSuccess": "Odpojeno od **{target}**. Místní tajné údaje byly vymazány.",
    "alreadyConnected": "Cíl **{target}** je již připojen (stav: `connected`).",
    "notConnected": "Není připojeno k '{target}'.",
    "unrecognizedTarget": "Cíl '{target}' není rozpoznán.",
    "rateLimitExceeded": "Překročen limit: Za minutu můžete provést nejvýše 10 příkazů pro připojení. Počkejte prosím.",
    "apiKeyPrompt": "Pro připojení k **{target}** zadejte svůj {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Pro připojení k **{target}** zadejte cestu k místnímu adresáři:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Pro dokončení autorizace zařízení pro **{target}**:\n1. Otevřete: {url}\n2. Zadejte párovací kód: `{code}`",
    "catalogTitle": "Katalog dostupných připojení",
    "noActiveConnections": "Nebyla nalezena žádná aktivní připojení.\n\n• Připojit integraci: `/connect <target>`\n• Zobrazit dostupný katalog: `/connections catalog`",
    "usageConnect": "**Použití příkazu pro připojení:**\n`/connect <target> [credential]`\n\n**Příklady:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nPomocí `/connections catalog` zobrazíte všechny dostupné cíle.",
    "usageDisconnect": "Použití: `/disconnect <target>`\nPříklad: `/disconnect stripe`",
    "handshakeInProgress": "Pro tento cíl již probíhá navazování spojení.",
    "pathVerificationFailed": "❌ Ověření cesty se nezdařilo pro **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Ověřovací ping se nezdařil pro **{target}**: {details}",
    "oauthClickLink": "🔗 **Připojit {target}:**\nKlikněte na níže uvedený odkaz a autorizujte Zavorth:\n[Autorizovat {target}]({url})",
    "oauthEnded": "⚠️ Autorizace OAuth ukončena pro **{target}**: {details}",
    "activeConnectionsHeader": "**Vaše aktivní připojení ({count}):**",
    "catalogEmpty": "V katalogu připojení nejsou aktuálně dostupné žádné cíle.",
    "statusHeader": "**Stav připojení:**",
    "statusEmpty": "Žádná aktivní připojení k hlášení stavu.",
    "guidanceLabel": "💡 **Pokyny:**",
    "reconnectHint": "• Pro opětovné připojení nebo upgrade přihlašovacích údajů: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Pro odpojení: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Místní adresář ověřen na: `{path}`",
    "credentialsVaultSuffix": "Přihlašovací údaje byly zašifrovány a bezpečně uloženy do trezoru.",
    "secretStoreFailed": "❌ Uložení zašifrovaných přihlašovacích údajů se nezdařilo pro **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Připojit {target} (tok kódu zařízení):**\n1. Otevřete autorizační odkaz: {url}\n2. Potvrďte autorizaci ve svém prohlížeči.\n3. Zavorth dokončí navazování spojení automaticky.",
    "missingDeviceVerificationUrl": "Chybí ověření zařízení URL",
    "oauthConnectedSuccess": "✅ Úspěšně připojeno k **{target}** přes OAuth2!",
    "oauthExchangeFailed": "❌ Výměna tokenu OAuth selhala pro **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Nepodařilo se spustit posluchač zpětného volání OAuth: {details}",
    "oauthConfigActive": "Konfigurace OAuth pro **{target}** je aktivní.",
    "catalogConnectHint": "Pro připojení jakéhokoli cíle zadejte: `/connect <target>`",
    "statusLabel": "Stav",
    "healthLabel": "Zdraví",
    "authLabel": "Ověření",
    "connectedAtLabel": "Připojeno dne",
    "disconnectServiceHint": "• Odpojit službu: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Postoj persony aktualizován pro {id}.",
    "memoryInspected": "Graf paměti pro {id}: {count} záznamů.",
    "memoryCleared": "Paměť vymazána pro {id}.",
    "pipelineStarted": "Pipeline spuštěna: {chain}.",
    "invalidSyntax": "Neplatná syntaxe. Očekávaný formát: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} nenalezena v registru."
  },
  "commands": {
    "redeem": {
      "title": "Uplatnění kuponu",
      "missing_summary": "Chybí kód kupónu.",
      "missing_code": "Zadejte prosím kód kupónu: /redeem <CODE>",
      "failed_title": "Uplatnění se nezdařilo",
      "success_title": "Kupon byl úspěšně uplatněn!",
      "permissions_granted": "Oprávnění uděleno",
      "view_menu": "Zobrazit nové menu",
      "usage_title": "Návod k použití",
      "success": "Kupon \"{label}\" byl úspěšně uplatněn. Oprávnění aktualizována.",
      "failed": "Uplatnění se nezdařilo: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Vyžadováno schválení: {subject}",
      "item": "Položka #{ordinal} · {subject}",
      "ref": "Odkaz: {shortId}",
      "useButtons": "Použijte tlačítka níže nebo odpovězte pomocí {approve} · {reject}.",
      "noButtons": "Toto rozhraní nemá žádná klikací tlačítka. Odpovězte pomocí:",
      "listPending": "/perm — zobrazit seznam čekajících schválení",
      "actions": {
        "approve": {
          "once": "✓ Schválit",
          "session": "✓ Schválit pro tuto relaci",
          "workspace": "✓ Schválit pro tento pracovní prostor",
          "persistent": "✓ Schválit trvale"
        },
        "reject": "✗ Zamítnout"
      },
      "queueTitle": "Čekající schválení ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Změnu na {path} nebylo možné aplikovat. Již zapsané soubory byly obnoveny do původního obsahu.",
        "change_id_not_found": "ID změny nebylo nalezeno. Nic nebylo vráceno zpět.",
        "change_id_other_user": "Tuto změnu vytvořil jiný autorizovaný uživatel a zde ji nelze vrátit zpět.",
        "changeset_applied": "Sada změn byla aplikována v {count} soubor(ech).",
        "changeset_failed": "Aplikaci sady změn nebylo možné dokončit.",
        "file_changed": "Soubor {path} se od vygenerování náhledu změnil. Vygenerujte nový náhled, abyste se vyhnuli aplikování zastaralé záplaty.",
        "rollback_completed": "Vrácení zpět dokončeno: obnoveno {count} soubor(y/ů).",
        "rollback_interrupted": "Vrácení zpět bylo přerušeno u {path}: {reason}. Již zpracované soubory zůstávají obnovené.",
        "validation_failed_again": "Validace pro {path} znovu selhala. Změna nebyla aplikována."
      },
      "preview": {
        "build_failed": "Hluboká validace sestavení selhala: {reason}",
        "change_blocked": "Změna zablokována pro {path}: {reason}",
        "changeset_validation_failed": "Validace pro {path} selhala; náhled nebyl vygenerován.",
        "deep_validation_blocked": "Hluboká validace zablokovala změnu pro {path}.",
        "inform_goal": "Popište cíl, kterého chcete pomocí selfmod dosáhnout.",
        "no_safe_files": "Pro tento cíl nebyly nalezeny žádné bezpečné soubory k úpravě.",
        "no_registry": "Náhled byl zaznamenán. Toto runtime nemá centrální registr schvalování, takže zde není co rozhodovat."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Záloha",
      "reset": "Resetovat stav"
    },
    "channels": {
      "description": "Připojené kanály",
      "doctor": "Diagnostika kanálů",
      "gateway": "Brána kanálu",
      "message": "Odeslat zprávu na kanál",
      "pair": "Spárovat kanál",
      "status": "Stav kanálů",
      "webhooks": "Webhooky kanálu"
    },
    "chat": {
      "description": "Chat s agentem"
    },
    "config": {
      "description": "Konfigurace",
      "locale": "Nastavení jazyka",
      "rules": "Pravidla",
      "setup": "Vodítko nastavení",
      "skin": "Vzhled"
    },
    "daemon": {
      "deploy": "Naslat démona",
      "description": "Životní cyklus démona",
      "start": "Spustit démona",
      "status": "Stav démona",
      "stop": "Zastavit démona"
    },
    "docs": {
      "description": "Dokumentace"
    },
    "doctor": {
      "description": "Diagnostika systému",
      "dns": "Kontrola DNS",
      "explain": "Vysvětlit kontrolu",
      "proxy": "Kontrola proxy"
    },
    "help": {
      "description": "Nápověda příkazů"
    },
    "home": {
      "description": "Stručný stav a další krok"
    },
    "install": {
      "browse": "Procházet doplňky",
      "description": "Instalovat doplňky",
      "packages": "Spravovat balíčky",
      "plugins": "Spravovat pluginy",
      "skills": "Spravovat dovednosti"
    },
    "memory": {
      "description": "Vrstva paměti",
      "search": "Hledat v paměti"
    },
    "network": {
      "description": "Síť",
      "nodes": "Uzly sítě",
      "satellite": "Satelit"
    },
    "security": {
      "description": "Bezpečnost",
      "pairing": "Párování",
      "qr": "QR kódy",
      "sandbox": "Pískoviště",
      "secrets": "Tajemství"
    },
    "tasks": {
      "board": "Tabule úkolů",
      "cron": "Naplánované úlohy",
      "description": "Úkoly a automatizace",
      "goals": "Cíle",
      "swarm": "Paralelní práce",
      "workflows": "Pracovní postupy"
    },
    "version": {
      "description": "Verze produktu"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Najít akci",
          "preview": "Náhled akce"
        },
        "approvals": {
          "open": "Zkontrolovat schválení"
        },
        "diff": {
          "open": "Otevřít diffy"
        },
        "ide": {
          "open": "Otevřít v editoru"
        },
        "providers": {
          "pick": "Vybrat model"
        },
        "sandbox": {
          "status": "Stav sandboxu"
        },
        "satellite": {
          "foundation": "Zkontrolovat základ zařízení"
        },
        "swarm": {
          "cloud-pool": "Zkontrolovat cloud pool roje",
          "configure": "Nastavit běh roje",
          "plan": "Naplánovat paralelní práci"
        },
        "voice": {
          "toggle": "Přepnout hlasové buzení"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanály",
        "config": "Konfigurace",
        "core": "Základní",
        "operations": "Provoz",
        "plugins": "Pluginy",
        "runtime": "Běh",
        "security": "Bezpečnost",
        "system": "Systém"
      }
    },
    "panel": {
      "backupHint": "Spusťte `zavorth backup create` pro vytvoření zálohy.",
      "channelsHint": "Spusťte `zavorth channels <name> pair` pro spárování kanálu.",
      "channelsStatus": "Přehled kanálů je poskytován nativní cestou `zavorth channels`.",
      "chatHint": "Spusťte `zavorth chat` pro spuštění terminálového chatu.",
      "chatStatus": "Interaktivní sezení chatu spouští runtime agenta.",
      "configHint": "Spusťte `zavorth config setup` pro vodítko nastavení.",
      "daemonHint": "Spusťte `zavorth daemon start` pro spuštění runtime 24/7.",
      "daemonStatus": "Životní cyklus démona je poskytován nativní cestou `zavorth daemon`.",
      "docsHint": "Generování dokumentace zajišťuje služba docs.",
      "doctorHint": "Spusťte `zavorth doctor` pro kontroly zdraví, sítě a databáze.",
      "doctorStatus": "Úplná diagnostika systému je poskytována nativní cestou `zavorth doctor`.",
      "helpHint": "Spusťte `zavorth <command>` nebo stiskněte / v chatu.",
      "installHint": "Spusťte `zavorth install plugins` nebo `zavorth install skills` pro správu doplňků.",
      "memoryHint": "Vyhledávání a inspekce paměti zajišťuje služba mnemos.",
      "networkHint": "Uzly sítě, satelity a DNS jsou zde kontrolovány.",
      "securityHint": "Spusťte `zavorth secrets` nebo `zavorth sandbox` pro živý stav.",
      "securityStatus": "Stav trezoru a sandboxu je poskytován nativními bezpečnostními cestami.",
      "tasksHint": "Tablice úkolů, postupy, cíle a cron jsou zde spravovány.",
      "versionHint": "Spusťte `zavorth doctor` pro úplnou diagnostiku systému.",
      "versionStatus": "Verze produktu je uváděna nativní cestou `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter odešle. Shift+Enter přidá řádek. / otevře příkazy. v přepne hlas.",
      "multilineHint": "Shift+Enter pro nový řádek",
      "opsHint": "Tab přepíná sekce. a schválí. r zamítne. d odloží. Ctrl+C bezpečně přeruší.",
      "placeholder": "Zeptejte se Zavorth",
      "section": {
        "approvals": "Schválení",
        "channels": "Kanály",
        "chat": "Konverzace",
        "diffs": "Diffy",
        "logs": "Logy",
        "memory": "Paměť",
        "providers": "Poskytovatelé",
        "sandbox": "Pískoviště",
        "tasks": "Úkoly",
        "voice": "Hlas"
      }
    }
  }
});

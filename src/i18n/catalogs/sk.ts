/**
 * Generated builtin catalog for "sk" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const sk: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Kanály Zavorth",
    "envReadiness": "Pripravenosť prostredia (tokeny prítomné, hodnoty skryté):",
    "nextSteps": "Ďalšie kroky:",
    "tokenEnvSet": "token prostredia nastavený",
    "notSet": "nenastavený",
    "channelManifests": "Manifesty schopností (s tagom kanála):",
    "noChannelManifests": "Nenájdené žiadne manifesty schopností s tagom kanála.",
    "tagline": "Lokálne orientovaný riadený runtime AI agenta",
    "usage": "Použitie:",
    "usageHome": "domovská stránka produktu (offline)",
    "usageCapability": "spustiť schopnosť",
    "usageCode": "otvoriť Code TUI",
    "usageHelp": "táto obrazovka",
    "usageVersion": "vypísať verziu",
    "quickStart": "Rýchly štart:",
    "qsDoctor": "diagnostika pripravenosti terminálu",
    "qsSetup": "nastaviť poskytovateľov a dôveru",
    "qsStart": "spustiť riadený runtime",
    "qsProviders": "stav poskytovateľa",
    "qsHome": "stručný stav a ďalší krok",
    "qsCapabilities": "úplný zoznam príkazov",
    "codeTui": "Kódové TUI:",
    "codeShell": "kódovací shell (interaktívny)",
    "codeVersion": "verzia Code TUI",
    "commands": "Príkazy:",
    "moreCount": "+{count} ďalšie",
    "more": "Viac: zavorth capabilities",
    "panelHelp": "Pomocník Zavorth"
  },
  "common": {
    "save": "Uložiť",
    "saving": "Ukladá sa...",
    "cancel": "Zrušiť",
    "close": "Zavrieť",
    "confirm": "Potvrdiť",
    "delete": "Odstrániť",
    "refresh": "Obnoviť",
    "retry": "Skúsiť znova",
    "search": "Hľadať...",
    "loading": "Načítava sa...",
    "create": "Vytvoriť",
    "creating": "Vytvára sa...",
    "clear": "Vymazať",
    "enabled": "Povolené",
    "disabled": "Zakázané",
    "active": "Aktívne",
    "inactive": "Neaktívne",
    "status": "Stav",
    "actions": "Akcie",
    "details": "Podrobnosti",
    "error": "Chyba",
    "success": "Úspech",
    "none": "Žiadne"
  },
  "app": {
    "tagline": "Autonómny balík pre vývoj s AI",
    "files": "Súbory",
    "approvals": "Schválenia",
    "memory": "Pamäť Mnemos",
    "plugins": "Pluginy",
    "channels": "Kanály",
    "settings": "Nastavenia",
    "workboard": "Kanban matica",
    "automations": "Automatizácie",
    "analytics": "Analytika",
    "title": "Zavorth pre počítač",
    "chat": "Konverzácia"
  },
  "chat": {
    "placeholder": "Spýtaj sa Zavorth na čokoľvek alebo priraď kódovaciu misiu...",
    "send": "Odoslať",
    "stop": "Zastaviť",
    "clearHistory": "Vymazať históriu",
    "emptyState": "Zatiaľ žiadne správy. Odošli výzvu a začni.",
    "tokens": "tokeny",
    "thinking": "Premýšľam...",
    "errorOccurred": "Pri generovaní odpovede došlo k chybe."
  },
  "channels": {
    "title": "Viacoknová brána",
    "description": "Konfigurujte a monitorujte mosty externých platformiek na odosielanie správ.",
    "primaryChannel": "Primárny kanál",
    "telegram": "Telegram brána",
    "discord": "Discord brána",
    "slack": "Slack brána",
    "whatsapp": "WhatsApp brána",
    "web": "Webová konzola",
    "notConfigured": "Nenakonfigurované",
    "connected": "Pripojené",
    "disconnected": "Odpojené"
  },
  "providers": {
    "description": "Nakonfigurujte primárnych poskytovateľov AI, prihlasovacie údaje API a záložné smerovanie.",
    "primaryProvider": "Primárny poskytovateľ",
    "primaryModel": "Primárny model",
    "fallbackModel": "Záložný model",
    "apiKey": "Kľúč API",
    "saveRoute": "Uložiť smerovanie",
    "savedSuccessfully": "Smerovanie AI bolo úspešne uložené.",
    "saveFailed": "Nepodarilo sa uložiť konfiguráciu smerovania AI.",
    "interview": {
      "choices": {
        "title": "Dostupné akcie:"
      },
      "unreachable": {
        "title": "Koncový bod poskytovateľa je nedostupný",
        "desc": "Zadaný základný URL sa nepodarilo dosiahnuť cez sieť. Skontrolujte hostiteľa, port alebo sieťové pripojenie.",
        "choice": {
          "fix_base_url": "Aktualizovať základný URL alebo hostname/port",
          "retry_reachability": "Skúsiť pripojenie znova",
          "delegate_agent_reachability": "Požiadať agenta Zavorth o diagnostiku a konfiguráciu"
        }
      },
      "tlsFailure": {
        "title": "Zlyhanie handshake TLS / SSL",
        "desc": "Overenie certifikátu SSL/TLS zlyhalo alebo koncový bod poskytuje obyčajný HTTP na HTTPS URL.",
        "choice": {
          "switch_to_http": "Prepnúť protokol na obyčajný HTTP",
          "allow_self_signed": "Prijať certifikáty self-signed TLS podpísané samým sebou pre tohto poskytovateľa",
          "delegate_agent_tls": "Požiadať agenta Zavorth o konfiguráciu parametrov TLS"
        }
      },
      "authRejected": {
        "title": "Overenie zamietnuté (HTTP 401)",
        "desc": "Poskytovateľ zamietol prihlasovacie údaje požiadavky. Kľúč API chýba, je neplatný, alebo vyžaduje vlastný formát hlavičky autorizácie.",
        "choice": {
          "update_api_key": "Zadať alebo aktualizovať kľúč API",
          "custom_auth_header": "Zmeniť formát hlavičky autorizácie",
          "disable_auth": "Použiť neoverený režim (lokálne / bez kľúča API)"
        }
      },
      "forbidden": {
        "title": "Prístup zamietnutý (HTTP 403)",
        "desc": "Server prijal požiadavku, ale odmietol autorizáciu. Môže to znamenať nedostatočné kredity API, chýbajúce hlavičky organizácie alebo obmedzenia IP.",
        "choice": {
          "set_org_header": "Pridať hlavičku organizácie alebo projektu",
          "update_api_key_forbidden": "Použiť iný kľúč API so zvýšenými oprávneniami",
          "delegate_agent_forbidden": "Požiadať agenta Zavorth o preskúmanie oprávnení API"
        }
      },
      "nonJson": {
        "title": "Prijatá ne-JSON odpoveď",
        "desc": "Endpoint vrátil HTML alebo obyčajný text namiesto JSON. Základný URL môže smerovať na webový dashboard namiesto koreňa API.",
        "choice": {
          "adjust_base_path": "Upraviť základnú cestu URL API",
          "switch_to_stdio": "Prepnúť na protokol procesu stdio command-line",
          "delegate_agent_nonjson": "Požiadať Zavorth Agent o vytvorenie vlastného adaptéra"
        }
      },
      "noModelListing": {
        "title": "Zisťovanie modelov zlyhalo (žiadne modely nie sú uvedené)",
        "desc": "Endpoint neexponuje štandardný /v1/models endpoint alebo vrátil prázdny zoznam modelov.",
        "choice": {
          "custom_models_endpoint": "Zadať alternatívnu cestu endpointu na zisťovanie modelov",
          "manual_model_ids": "Manuálne zadať ID modelov",
          "test_direct_chat_model": "Otestovať priamy chat s konkrétnym ID modelu",
          "delegate_agent_models": "Požiadať Zavorth Agent o prieskum dostupných modelov"
        }
      },
      "unexpectedEnvelope": {
        "title": "Neočekávaná obálka požiadavky/odpovede",
        "desc": "Endpoint odpovedal s JSON, ale schéma odpovede nezodpovedá štandardnému formátu kompatibilnému s OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Nakonfigurovať deklaratívne mapovanie polí (Wire Schema Compiler)",
          "switch_known_protocol": "Prepnúť na známy natívny protokolový adaptér",
          "delegate_agent_envelope": "Požiadať Zavorth Agent o vytvorenie vlastného adaptéra (Door 3)"
        }
      }
    },
    "title": "Smerovač modelov LLM"
  },
  "mnemos": {
    "title": "Mnemos Trvalá pamäť",
    "description": "Kontextové fakty, sémantické vektorové vyhľadávanie a ukladanie znalostí cross-session.",
    "searchFacts": "Hľadať zapamätané fakty...",
    "recall": "Vyvolať znalosti",
    "forget": "Zabudnúť fakt",
    "totalFacts": "Celkový počet faktov",
    "noFactsRecorded": "Zatiaľ neboli zaznamenané žiadne pamäťové fakty."
  },
  "kanban": {
    "title": "Kanban matica roja",
    "description": "Progresia úloh DAG v reálnom čase, priradenie pracovníkov a stavy opráv.",
    "backlog": "Nevybavené",
    "inProgress": "Prebieha",
    "review": "Kontrola",
    "autoRepairLane": "Automatická oprava",
    "done": "Hotové",
    "createTask": "Nová úloha",
    "taskTitle": "Názov úlohy",
    "priority": "Priorita"
  },
  "autoRepair": {
    "title": "Uzavretá slučka automatickej opravy",
    "description": "Autonómna diagnostika, generovanie záplat, validácia testami a obnova cez rollback.",
    "resolvingFailure": "Riešenie zlyhania incidentu...",
    "patchApplied": "Chirurgická záplaty aplikovaná.",
    "testsPassing": "Verifikačné testy prechádzajú.",
    "rollbackRecovered": "Chirurgický rollback bezpečne obnovený.",
    "incidentHistory": "História incidentov"
  },
  "codeGraph": {
    "title": "Graf kódovej bázy AST",
    "description": "Definície symbolov, závislosti volajúcich cross-file a analýza vplyvu.",
    "symbolsIndexed": "Indexované symboly",
    "callGraph": "Graf volaní",
    "impactAnalysis": "Analýza vplyvu",
    "callerDependencies": "Závislosti volajúcich"
  },
  "diffReview": {
    "title": "Špekulatívne hodnotenie rozdielov",
    "description": "Hodnotenie rizík pred commitom, ochrana kontraktov a bezpečnostný audit.",
    "riskRating": "Hodnotenie rizík",
    "securityAudit": "Bezpečnostný audit",
    "secretCheck": "Kontrola úniku tajomstiev",
    "breakingChanges": "Kontrola porušenia kontraktov",
    "approved": "Schválené",
    "rejected": "Zamietnuté"
  },
  "approvals": {
    "title": "Bezpečnostná brána vykonávania",
    "description": "Kontrolujte a schvaľujte citlivé volania nástrojov, zápisy do súborov a vykonávanie príkazov shellu.",
    "pendingApprovals": "Čakajúce schválenia",
    "approve": "Schváliť",
    "reject": "Zamietnuť",
    "riskLevel": "Úroveň rizika",
    "commandPreview": "Náhľad príkazu",
    "noPendingApprovals": "Nie sú potrebné žiadne čakajúce schválenia."
  },
  "settings": {
    "title": "Systémové nastavenia",
    "language": "Jazyk",
    "theme": "Téma",
    "logLevel": "Úroveň logovania",
    "resetDefaults": "Obnoviť na predvolené"
  },
  "approval": {
    "prompt": {
      "hint": "Použite interaktívne ovládacie prvky, odpovedzte číslom možnosti alebo opíšte svoje rozhodnutie vlastnými slovami.",
      "clarificationNeeded": "Nepodarilo sa mi s istotou určiť vaše rozhodnutie. Vyberte prosím číslo možnosti alebo kliknite na jedno z tlačidiel.",
      "entry": "{ordinal}[{risk}] {label} — ref. {ref}"
    },
    "choices": {
      "header": "Vyberte, ako naložiť s touto akciou:",
      "once": "Spustiť raz",
      "session": "Táto relácia",
      "always": "Vždy povoliť",
      "defer": "Odložiť / Pozastaviť",
      "deny": "Zamietnuť",
      "other": "Upraviť / Vlastné",
      "descriptions": {
        "once": "Povoliť iba toto vykonanie",
        "session": "Zapamätať si pre aktuálnu reláciu",
        "always": "Zapamätať si natrvalo pre tento tool/pattern",
        "defer": "Pozastaviť vykonávanie bez blokovania alebo zrušenia",
        "deny": "Okamžite zablokovať vykonávanie",
        "other": "Poskytnúť usmerňujúce pokyny alebo zmenené parametre"
      }
    },
    "receipt": {
      "approved": "Schválené {ref} ({choice}).",
      "denied": "Zamietnuté schválenie {ref}.",
      "notFound": "Nenašlo sa žiadne čakajúce schválenie pre {ref}.",
      "resolvedApprovedElsewhere": "Vyriešené inde: schválenie {ref} bolo schválené na inej ploche. Tu nie je potrebná žiadna akcia.",
      "resolvedDeniedElsewhere": "Vyriešené inde: schválenie {ref} bolo zamietnuté na inej ploche. Tu nie je potrebná žiadna akcia."
    },
    "bulk": {
      "approvedAll": "Schválené všetky {count} schválenia ({choice}).",
      "deniedAll": "Zamietnuté {count} schválenia.",
      "approvedPartial": "Schválené {resolved} z {total} schválení ({choice}).",
      "deniedPartial": "Zamietnuté {resolved} z {total} schválení.",
      "notFound": "Nenašlo sa žiadne čakajúce schválenie pre všetky."
    },
    "other": {
      "armed": "Opíšte svoju odpoveď pre {count} čakajúcich schválení; vaša ďalšia správa bude zachytená ako kontext rozhodnutia.",
      "deniedWithReason": "Zamietnuté {count} schválenia. Vaša odpoveď bola odovzdaná agentovi.",
      "referencedNotFound": "Nenašlo sa žiadne čakajúce schválenie pre odkazované schválenia."
    }
  },
  "connections": {
    "title": "Univerzálny subsystém pripojenia",
    "connectedSuccess": "Úspešne pripojené k **{target}**!",
    "disconnectedSuccess": "Odpojené od **{target}**. Lokálne tajomstvá boli vymazané.",
    "alreadyConnected": "Cieľ **{target}** je už pripojený (stav: `connected`).",
    "notConnected": "Nie je pripojené k '{target}'.",
    "unrecognizedTarget": "Cieľ '{target}' nie je rozpoznaný.",
    "rateLimitExceeded": "Prekročený limit požiadaviek: Za minútu môžete vykonať najviac 10 príkazov na pripojenie. Počkajte, prosím.",
    "apiKeyPrompt": "Pre pripojenie **{target}** zadajte svoj {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Pre pripojenie **{target}** zadajte cestu k lokálnemu adresáru:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Pre dokončenie autorizácie zariadenia pre **{target}**:\n1. Otvorte: {url}\n2. Zadajte párovací kód: `{code}`",
    "catalogTitle": "Katalóg dostupných pripojení",
    "noActiveConnections": "Nenašli sa žiadne aktívne pripojenia.\n\n• Pripojiť integráciu: `/connect <target>`\n• Zobraziť dostupný katalóg: `/connections catalog`",
    "usageConnect": "**Použitie príkazu na pripojenie:**\n`/connect <target> [credential]`\n\n**Príklady:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nPomocou `/connections catalog` zobrazíte všetky dostupné ciele.",
    "usageDisconnect": "Použitie: `/disconnect <target>`\nPríklad: `/disconnect stripe`",
    "handshakeInProgress": "Pre tento cieľ už prebieha podanie ruky pri pripojení.",
    "pathVerificationFailed": "❌ Overenie cesty zlyhalo pre **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Overovací ping zlyhal pre **{target}**: {details}",
    "oauthClickLink": "🔗 **Pripojiť {target}:**\nKliknite na odkaz nižšie a autorizujte Zavorth:\n[Autorizovať {target}]({url})",
    "oauthEnded": "⚠️ Autorizácia OAuth bola ukončená pre **{target}**: {details}",
    "activeConnectionsHeader": "**Vaše aktívne pripojenia ({count}):**",
    "catalogEmpty": "V katalógu pripojení momentálne nie sú dostupné žiadne ciele.",
    "statusHeader": "**Stav zdravia pripojení:**",
    "statusEmpty": "Žiadne aktívne pripojenia na nahlásenie stavu.",
    "guidanceLabel": "💡 **Pokyny:**",
    "reconnectHint": "• Pre opätovné pripojenie alebo aktualizáciu poverení: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Pre odpojenie: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Lokálny adresár overený na: `{path}`",
    "credentialsVaultSuffix": "Poverenia boli zašifrované a bezpečne uložené v trezore.",
    "secretStoreFailed": "❌ Nepodarilo sa uložiť zašifrované poverenia pre **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Pripojiť {target} (tok kódu zariadenia):**\n1. Otvorte autorizačný odkaz: {url}\n2. Potvrďte autorizáciu vo svojom prehliadači.\n3. Zavorth automaticky dokončí podanie ruky.",
    "missingDeviceVerificationUrl": "Chýba overenie zariadenia URL",
    "oauthConnectedSuccess": "✅ Úspešne pripojené k **{target}** cez OAuth2!",
    "oauthExchangeFailed": "❌ Výmena tokenu OAuth zlyhala pre **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Nepodarilo sa spustiť poslucháč spätného volania OAuth: {details}",
    "oauthConfigActive": "Konfigurácia OAuth pre **{target}** je aktívna.",
    "catalogConnectHint": "Ak chcete pripojiť ľubovoľný cieľ, zadajte: `/connect <target>`",
    "statusLabel": "Stav",
    "healthLabel": "Zdravie",
    "authLabel": "Overenie",
    "connectedAtLabel": "Pripojené o",
    "disconnectServiceHint": "• Odpojiť službu: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Postoj persony aktualizovaný pre {id}.",
    "memoryInspected": "Graf pamäte pre {id}: {count} záznamov.",
    "memoryCleared": "Pamäť vymazaná pre {id}.",
    "pipelineStarted": "Pipeline spustená: {chain}.",
    "invalidSyntax": "Neplatná syntax. Očakávaný formát: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} sa nenašla v registri."
  },
  "commands": {
    "redeem": {
      "title": "Uplatnenie kupónu",
      "missing_summary": "Chýba kód kupónu.",
      "missing_code": "Zadajte kód kupónu: /redeem <CODE>",
      "failed_title": "Uplatnenie zlyhalo",
      "success_title": "Kupón bol úspešne uplatnený!",
      "permissions_granted": "Povolenia udelené",
      "view_menu": "Zobraziť nové menu",
      "usage_title": "Návod na použitie",
      "success": "Kupón „{label}“ bol úspešne uplatnený. Povolenia boli aktualizované.",
      "failed": "Uplatnenie zlyhalo: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Vyžaduje sa schválenie: {subject}",
      "item": "Položka #{ordinal} · {subject}",
      "ref": "Referencia: {shortId}",
      "useButtons": "Použite tlačidlá nižšie alebo odpovedzte textom {approve} · {reject}.",
      "noButtons": "Toto rozhranie nemá klikateľné tlačidlá. Odpovedzte textom:",
      "listPending": "/perm — zoznam čakajúcich schválení",
      "actions": {
        "approve": {
          "once": "✓ Schváliť",
          "session": "✓ Schváliť pre túto reláciu",
          "workspace": "✓ Schváliť pre tento pracovný priestor",
          "persistent": "✓ Schváliť natrvalo"
        },
        "reject": "✗ Zamietnuť"
      },
      "queueTitle": "Čakajúce schválenia ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Zmenu na {path} nebolo možné aplikovať. Už zapísané súbory boli obnovené na svoj pôvodný obsah.",
        "change_id_not_found": "ID zmeny nebolo nájdené. Nič nebolo vrátené späť.",
        "change_id_other_user": "Túto zmenu vytvoril iný autorizovaný používateľ a nie je možné ju tu vrátiť späť.",
        "changeset_applied": "Sada zmien bola aplikovaná v {count} súboroch.",
        "changeset_failed": "Aplikáciu sady zmien nebolo možné dokončiť.",
        "file_changed": "Súbor {path} sa zmenil od vygenerovania náhľadu. Vygenerujte nový náhľad, aby ste neaplikovali zastaraný patch.",
        "rollback_completed": "Rollback dokončený: bolo obnovených {count} súborov.",
        "rollback_interrupted": "Rollback prerušený na {path}: {reason}. Už spracované súbory zostávajú obnovené.",
        "validation_failed_again": "Validácia pre {path} opäť zlyhala. Zmena nebola aplikovaná."
      },
      "preview": {
        "build_failed": "Hlboká validácia buildu zlyhala: {reason}",
        "change_blocked": "Zmena zablokovaná pre {path}: {reason}",
        "changeset_validation_failed": "Validácia pre {path} zlyhala; náhľad nebol vygenerovaný.",
        "deep_validation_blocked": "Hlboká validácia zablokovala zmenu pre {path}.",
        "inform_goal": "Opíšte cieľ, ktorý má selfmod dosiahnuť.",
        "no_safe_files": "Pre tento cieľ sa nenašli žiadne bezpečné súbory na úpravu.",
        "no_registry": "Náhľad bol zaznamenaný. Toto runtime nemá centrálny register schválení, takže tu niet čo rozhodovať."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Záloha",
      "reset": "Obnoviť stav"
    },
    "channels": {
      "description": "Pripojené kanály",
      "doctor": "Diagnostika kanálov",
      "gateway": "Brána kanálu",
      "message": "Odoslať správu na kanál",
      "pair": "Spárovať kanál",
      "status": "Stav kanálov",
      "webhooks": "Webhooky kanálu"
    },
    "chat": {
      "description": "Chat s agentom"
    },
    "config": {
      "description": "Konfigurácia",
      "locale": "Nastavenia jazyka",
      "rules": "Pravidlá",
      "setup": "Sprievodca nastavením",
      "skin": "Vzhľad"
    },
    "daemon": {
      "deploy": "Nasadiť démona",
      "description": "Životný cyklus démona",
      "start": "Spustiť démona",
      "status": "Stav démona",
      "stop": "Zastaviť démona"
    },
    "docs": {
      "description": "Dokumentácia"
    },
    "doctor": {
      "description": "Diagnostika systému",
      "dns": "Kontrola DNS",
      "explain": "Vysvetliť kontrolu",
      "proxy": "Kontrola proxy"
    },
    "help": {
      "description": "Pomoc príkazov"
    },
    "home": {
      "description": "Stručný stav a ďalší krok"
    },
    "install": {
      "browse": "Prehliadať doplnky",
      "description": "Inštalovať doplnky",
      "packages": "Spravovať balíčky",
      "plugins": "Spravovať pluginy",
      "skills": "Spravovať zručnosti"
    },
    "memory": {
      "description": "Vrstva pamäte",
      "search": "Hľadať v pamäti"
    },
    "network": {
      "description": "Sieť",
      "nodes": "Uzly siete",
      "satellite": "Satelit"
    },
    "security": {
      "description": "Bezpečnosť",
      "pairing": "Párovanie",
      "qr": "QR kódy",
      "sandbox": "Pieskovisko",
      "secrets": "Tajomstvá"
    },
    "tasks": {
      "board": "Tabuľa úloh",
      "cron": "Naplánované úlohy",
      "description": "Úlohy a automatizácia",
      "goals": "Ciele",
      "swarm": "Paralelná práca",
      "workflows": "Pracovné postupy"
    },
    "version": {
      "description": "Verzia produktu"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Nájsť akciu",
          "preview": "Náhľad akcie"
        },
        "approvals": {
          "open": "Skontrolovať schválenia"
        },
        "diff": {
          "open": "Otvoriť diffy"
        },
        "ide": {
          "open": "Otvoriť v editore"
        },
        "providers": {
          "pick": "Vybrať model"
        },
        "sandbox": {
          "status": "Stav sandboxu"
        },
        "satellite": {
          "foundation": "Skontrolovať základ zariadení"
        },
        "swarm": {
          "cloud-pool": "Skontrolovať cloud pool roja",
          "configure": "Nastaviť beh roja",
          "plan": "Naplánovať paralelnú prácu"
        },
        "voice": {
          "toggle": "Prepnúť hlasové budenie"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanály",
        "config": "Konfigurácia",
        "core": "Základné",
        "operations": "Prevádzka",
        "plugins": "Pluginy",
        "runtime": "Beh",
        "security": "Bezpečnosť",
        "system": "Systém"
      }
    },
    "panel": {
      "backupHint": "Spustite `zavorth backup create` na vytvorenie zálohy.",
      "channelsHint": "Spustite `zavorth channels <name> pair` na spárovanie kanálu.",
      "channelsStatus": "Prehľad kanálov poskytuje natívna cesta `zavorth channels`.",
      "chatHint": "Spustite `zavorth chat` na spustenie terminálového chatu.",
      "chatStatus": "Interaktívne sedenie chatu spúšťa runtime agenta.",
      "configHint": "Spustite `zavorth config setup` pre sprievodcu nastavením.",
      "daemonHint": "Spustite `zavorth daemon start` na spustenie runtime 24/7.",
      "daemonStatus": "Životný cyklus démona poskytuje natívna cesta `zavorth daemon`.",
      "docsHint": "Generovanie dokumentácie zabezpečuje služba docs.",
      "doctorHint": "Spustite `zavorth doctor` pre kontroly zdravia, siete a databázy.",
      "doctorStatus": "Úplnú diagnostiku systému poskytuje natívna cesta `zavorth doctor`.",
      "helpHint": "Spustite `zavorth <command>` alebo stlačte / v chate.",
      "installHint": "Spustite `zavorth install plugins` alebo `zavorth install skills` na správu doplnkov.",
      "memoryHint": "Vyhľadávanie a inšpekcia pamäte zabezpečuje služba mnemos.",
      "networkHint": "Uzly siete, satelity a DNS sa tu kontrolujú.",
      "securityHint": "Spustite `zavorth secrets` alebo `zavorth sandbox` pre živý stav.",
      "securityStatus": "Stav trezoru a sandboxu poskytujú natívne bezpečnostné cesty.",
      "tasksHint": "Tabuľky úloh, postupy, ciele a cron sa tu spravujú.",
      "versionHint": "Spustite `zavorth doctor` pre úplnú diagnostiku systému.",
      "versionStatus": "Verziu produktu uvádza natívna cesta `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter odošle. Shift+Enter pridá riadok. / otvorí príkazy. v prepne hlas.",
      "multilineHint": "Shift+Enter pre nový riadok",
      "opsHint": "Tab prepína sekcie. a schváli. r zamietne. d odloží. Ctrl+C bezpečne preruší.",
      "placeholder": "Spýtajte sa Zavorth",
      "section": {
        "approvals": "Schválenia",
        "channels": "Kanály",
        "chat": "Konverzácia",
        "diffs": "Diffy",
        "logs": "Logy",
        "memory": "Pamäť",
        "providers": "Poskytovatelia",
        "sandbox": "Pieskovisko",
        "tasks": "Úlohy",
        "voice": "Hlas"
      }
    }
  }
});

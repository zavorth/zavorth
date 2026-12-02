/**
 * Generated builtin catalog for "hu" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const hu: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth csatornák",
    "envReadiness": "Környezet készség (tokenek jelen, értékek rejtve):",
    "nextSteps": "Következő:",
    "tokenEnvSet": "token környezet beállítva",
    "notSet": "nincs beállítva",
    "channelManifests": "Képességmanifesztumok (csatorna-címkézve):",
    "noChannelManifests": "Nem találhatók csatorna-címkézett képességmanifesztumok.",
    "tagline": "Helyi prioritású, felügyelt AI-ügynök futtatókörnyezet",
    "usage": "Használat:",
    "usageHome": "termék kezdőlap (offline)",
    "usageCapability": "képesség futtatása",
    "usageCode": "Code TUI megnyitása",
    "usageHelp": "ez a képernyő",
    "usageVersion": "verzió kiírása",
    "quickStart": "Gyors kezdés:",
    "qsDoctor": "terminál készenlétének diagnosztizálása",
    "qsSetup": "szolgáltatók és megbízhatóság beállítása",
    "qsStart": "a felügyelt futtatókörnyezet indítása",
    "qsProviders": "szolgáltató állapota",
    "qsHome": "rövid állapot és következő lépés",
    "qsCapabilities": "teljes parancslista",
    "codeTui": "Kód TUI:",
    "codeShell": "kódoló héj (interaktív)",
    "codeVersion": "Code TUI verzió",
    "commands": "Parancsok:",
    "moreCount": "+{count} további",
    "more": "Tovább: zavorth capabilities",
    "panelHelp": "Zavorth súgó"
  },
  "common": {
    "save": "Mentés",
    "saving": "Mentés...",
    "cancel": "Mégse",
    "close": "Bezárás",
    "confirm": "Megerősítés",
    "delete": "Törlés",
    "refresh": "Frissítés",
    "retry": "Újra",
    "search": "Keresés...",
    "loading": "Betöltés...",
    "create": "Létrehozás",
    "creating": "Létrehozás...",
    "clear": "Törlés",
    "enabled": "Engedélyezve",
    "disabled": "Letiltva",
    "active": "Aktív",
    "inactive": "Inaktív",
    "status": "Állapot",
    "actions": "Műveletek",
    "details": "Részletek",
    "error": "Hiba",
    "success": "Sikeres",
    "none": "Nincs"
  },
  "app": {
    "title": "Zavorth Asztali alkalmazás",
    "tagline": "Autonóm AI fejlesztői csomag",
    "chat": "Csevegés",
    "files": "Fájlok",
    "approvals": "Jóváhagyások",
    "memory": "Mnemos memória",
    "plugins": "Bővítmények",
    "channels": "Csatornák",
    "settings": "Beállítások",
    "workboard": "Kanban-mátrix",
    "automations": "Automatizmusok",
    "analytics": "Elemzés"
  },
  "chat": {
    "placeholder": "Kérdezzen bármit a Zavorth-től, vagy adjon neki egy kódolási feladatot...",
    "send": "Küldés",
    "stop": "Leállítás",
    "clearHistory": "Előzmények törlése",
    "emptyState": "Még nincsenek üzenetek. Küldjön egy üzenetet a kezdéshez.",
    "tokens": "tokenek",
    "thinking": "Gondolkodás...",
    "errorOccurred": "Hiba történt a válasz generálása közben."
  },
  "channels": {
    "title": "Többcsatornás átjáró",
    "description": "Külső üzenetküldő platform-hidak konfigurálása és figyelése.",
    "primaryChannel": "Elsődleges csatorna",
    "telegram": "Telegram-átjáró",
    "discord": "Discord-átjáró",
    "slack": "Slack-átjáró",
    "whatsapp": "WhatsApp-átjáró",
    "web": "Webkonzol",
    "notConfigured": "Nincs konfigurálva",
    "connected": "Csatlakoztatva",
    "disconnected": "Lecsatlakoztatva"
  },
  "providers": {
    "title": "LLM modellútválasztó",
    "description": "Az elsődleges AI-szolgáltatók, a API hitelesítő adatok és a tartalék útválasztás konfigurálása.",
    "primaryProvider": "Elsődleges szolgáltató",
    "primaryModel": "Elsődleges modell",
    "fallbackModel": "Tartalék modell",
    "apiKey": "API kulcs",
    "saveRoute": "Útvonal mentése",
    "savedSuccessfully": "Az AI-útvonal sikeresen mentve.",
    "saveFailed": "Az AI-útvonal konfigurációjának mentése nem sikerült.",
    "interview": {
      "choices": {
        "title": "Elérhető műveletek:"
      },
      "unreachable": {
        "title": "A szolgáltató végpontja nem érhető el",
        "desc": "A megadott alap URL nem érhető el a hálózaton keresztül. Kérjük, ellenőrizze a gazdagépet, a portot vagy a hálózati kapcsolatot.",
        "choice": {
          "fix_base_url": "Alap URL vagy hostname/port frissítése",
          "retry_reachability": "Kapcsolat újrapróbálása",
          "delegate_agent_reachability": "A Zavorth ügynök megkérése a diagnosztizálásra és konfigurálásra"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL kézfogási hiba",
        "desc": "A SSL/TLS tanúsítvány-ellenőrzés sikertelen, vagy a végpont egyszerű HTTP protokollt szolgáltat egy HTTPS URL porton.",
        "choice": {
          "switch_to_http": "Protokoll váltása egyszerű HTTP protokollra",
          "allow_self_signed": "self-signed TLS tanúsítványok elfogadása ennél a szolgáltatónál",
          "delegate_agent_tls": "A Zavorth ügynök megkérése a TLS paraméterek konfigurálására"
        }
      },
      "authRejected": {
        "title": "Hitelesítés elutasítva (HTTP 401)",
        "desc": "A szolgáltató elutasította a kérés hitelesítő adatait. A API kulcs hiányzik, érvénytelen, vagy egyéni engedélyezési fejlécformátumot igényel.",
        "choice": {
          "update_api_key": "API kulcs megadása vagy frissítése",
          "custom_auth_header": "Engedélyezési fejléc formátumának módosítása",
          "disable_auth": "Nem hitelesített mód használata (Helyi / Nincs API kulcs)"
        }
      },
      "forbidden": {
        "title": "Hozzáférés megtagadva (HTTP 403)",
        "desc": "A kiszolgáló megkapta a kérést, de megtagadta az engedélyezést. Ez elegendőtlen API kreditekre, hiányzó szervezeti fejlécekre vagy IP-korlátozásokra utalhat.",
        "choice": {
          "set_org_header": "Szervezeti vagy projektfejléc hozzáadása",
          "update_api_key_forbidden": "Másik, emelt jogosultságú API kulcs használata",
          "delegate_agent_forbidden": "A Zavorth ügynök megkérése a API engedélyek vizsgálatára"
        }
      },
      "nonJson": {
        "title": "Nem JSON válasz érkezett",
        "desc": "A végpont HTML formátumú vagy egyszerű szöveges választ adott JSON helyett. Előfordulhat, hogy az alap URL egy webes irányítópultra mutat a API gyökér helyett.",
        "choice": {
          "adjust_base_path": "Az alap URL API útvonal módosítása",
          "switch_to_stdio": "Váltás command-line stdio folyamatprotokollra",
          "delegate_agent_nonjson": "Kérje meg a Zavorth ügynököt egyéni adapter készítésére"
        }
      },
      "noModelListing": {
        "title": "Modellfelderítés sikertelen (nincs felsorolt modell)",
        "desc": "A végpont nem biztosít szabványos /v1/models végpontot, vagy üres modelllistát adott vissza.",
        "choice": {
          "custom_models_endpoint": "Adjon meg alternatív modellfelderítési végpontútvonalat",
          "manual_model_ids": "Adja meg manuálisan a modell-azonosító(ka)t",
          "test_direct_chat_model": "Közvetlen csevegés tesztelése egy adott modell-azonosítóval",
          "delegate_agent_models": "Kérje meg a Zavorth ügynököt az elérhető modellek kutatására"
        }
      },
      "unexpectedEnvelope": {
        "title": "Váratlan kérés/válasz boríték",
        "desc": "A végpont JSON formátumban válaszolt, de a válasz sémája nem felel meg a szabványos OpenAI-kompatibilis átviteli formátumnak.",
        "choice": {
          "declarative_wire_mapping": "Deklaratív mezőleképezés konfigurálása (Wire Schema Compiler)",
          "switch_known_protocol": "Váltás ismert natív protokolladapterre",
          "delegate_agent_envelope": "Kérje meg a Zavorth ügynököt egyéni adapter készítésére (3. ajtó)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos tartós memória",
    "description": "Kontextuális tények, szemantikus vektoralapú visszakeresés és cross-session tudástárolás.",
    "searchFacts": "Keresés a megjegyzett tények között...",
    "recall": "Tudás visszakeresése",
    "forget": "Tény elfelejtése",
    "totalFacts": "Összes tény",
    "noFactsRecorded": "Még nincsenek rögzített memóriatények."
  },
  "kanban": {
    "title": "Raj Kanban Mátrix",
    "description": "Valós idejű feladat DAG előrehaladás, dolgozó-hozzárendelések és javítási állapotok.",
    "backlog": "Várólista",
    "inProgress": "Folyamatban",
    "review": "Átnézés",
    "autoRepairLane": "Automatikus javítás",
    "done": "Kész",
    "createTask": "Új feladat",
    "taskTitle": "Feladat címe",
    "priority": "Prioritás"
  },
  "autoRepair": {
    "title": "Zárt hurkú automatikus javítás",
    "description": "Autonóm diagnosztika, javításgenerálás, tesztellenőrzés és visszaállítási helyreállítás.",
    "resolvingFailure": "Incidenshiba elhárítása folyamatban...",
    "patchApplied": "Sebészi javítás alkalmazva.",
    "testsPassing": "Az ellenőrző tesztek sikeresen lefutottak.",
    "rollbackRecovered": "A sebészi visszaállítás biztonságosan helyreállítva.",
    "incidentHistory": "Incidenselőzmények"
  },
  "codeGraph": {
    "title": "AST kódbázis-gráf",
    "description": "Szimbólumdefiníciók, cross-file hívófüggőségek és hatáselemzés.",
    "symbolsIndexed": "Indexelt szimbólumok",
    "callGraph": "Hívási gráf",
    "impactAnalysis": "Hatáselemzés",
    "callerDependencies": "Hívófüggőségek"
  },
  "diffReview": {
    "title": "Spekulatív diff-áttekintés",
    "description": "Commit előtti kockázatpontozás, szerződésvédelem és biztonsági audit.",
    "riskRating": "Kockázati besorolás",
    "securityAudit": "Biztonsági audit",
    "secretCheck": "Titkok kiszivárgásának ellenőrzése",
    "breakingChanges": "Szerződéssértő változások ellenőrzése",
    "approved": "Jóváhagyva",
    "rejected": "Elutasítva"
  },
  "approvals": {
    "title": "Végrehajtási biztonsági kapu",
    "description": "Érzékeny eszközhívások, fájlírások és shell-végrehajtások áttekintése és jóváhagyása.",
    "pendingApprovals": "Függőben lévő jóváhagyások",
    "approve": "Jóváhagyás",
    "reject": "Elutasítás",
    "riskLevel": "Kockázati szint",
    "commandPreview": "Parancs előnézete",
    "noPendingApprovals": "Nincs szükség függőben lévő jóváhagyásra."
  },
  "settings": {
    "title": "Rendszerbeállítások",
    "language": "Nyelv",
    "theme": "Téma",
    "logLevel": "Naplózási szint",
    "resetDefaults": "Alapértékek visszaállítása"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — hiv. {ref}",
      "hint": "Használja az interaktív vezérlőket, válaszoljon az opció számával, vagy saját szavaival írja le a döntését.",
      "clarificationNeeded": "Nem tudtam biztosan meghatározni a döntését. Kérjük, válasszon egy opciószámot, vagy kattintson az egyik gombra."
    },
    "choices": {
      "header": "Válassza ki, hogyan kezelje ezt a műveletet:",
      "once": "Egyszeri futtatás",
      "session": "Ez a munkamenet",
      "always": "Mindig engedélyezze",
      "defer": "Elhalasztás / Szünet",
      "deny": "Elutasítás",
      "other": "Módosítás / Egyéni",
      "descriptions": {
        "once": "Csak ezt a végrehajtást engedélyezi",
        "session": "Megjegyzi az aktuális munkamenetre",
        "always": "Véglegesen megjegyzi ehhez: tool/pattern",
        "defer": "Szünetelteti a végrehajtást blokkolás vagy megszakítás nélkül",
        "deny": "Azonnal blokkolja a végrehajtást",
        "other": "Irányítási utasítások vagy módosított paraméterek megadása"
      }
    },
    "receipt": {
      "approved": "Jóváhagyva: {ref} ({choice}).",
      "denied": "A {ref} jóváhagyása elutasítva.",
      "notFound": "Nem található függőben lévő jóváhagyás ehhez: {ref}.",
      "resolvedApprovedElsewhere": "Máshol elintézve: a {ref} jóváhagyása egy másik felületen történt. Itt nincs szükség műveletre.",
      "resolvedDeniedElsewhere": "Máshol elintézve: a {ref} jóváhagyása egy másik felületen elutasításra került. Itt nincs szükség műveletre."
    },
    "bulk": {
      "approvedAll": "Mind a(z) {count} jóváhagyás jóváhagyva ({choice}).",
      "deniedAll": "{count} jóváhagyás elutasítva.",
      "approvedPartial": "{total} jóváhagyásból {resolved} jóváhagyva ({choice}).",
      "deniedPartial": "{total} jóváhagyásból {resolved} elutasítva.",
      "notFound": "Egyáltalán nem található függőben lévő jóváhagyás."
    },
    "other": {
      "armed": "Írja le a válaszát a(z) {count} függőben lévő jóváhagyáshoz; a következő üzenete a döntési kontextusként lesz rögzítve.",
      "deniedWithReason": "{count} jóváhagyás elutasítva. A válasza továbbításra került az ügynöknek.",
      "referencedNotFound": "A hivatkozott jóváhagyásokhoz nem található függőben lévő jóváhagyás."
    }
  },
  "connections": {
    "title": "Univerzális kapcsolati alrendszer",
    "connectedSuccess": "Sikeresen csatlakozva a következőhöz: **{target}**!",
    "disconnectedSuccess": "A kapcsolat megszüntetve: **{target}**. A helyi titkok törölve.",
    "alreadyConnected": "A cél **{target}** már csatlakoztatva van (állapot: `connected`).",
    "notConnected": "Nincs kapcsolat a következővel: '{target}'.",
    "unrecognizedTarget": "A cél '{target}' nem ismerhető fel.",
    "rateLimitExceeded": "Korlát túllépve: Percenként legfeljebb 10 kapcsolódási parancs hajtható végre. Kérjük, várjon.",
    "apiKeyPrompt": "A **{target}** csatlakoztatásához adja meg a következőt: {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "A **{target}** csatlakoztatásához adja meg a helyi könyvtár elérési útját:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "A **{target}** eszközengedélyezésének befejezéséhez:\n1. Nyissa meg: {url}\n2. Adja meg a párosítási kódot: `{code}`",
    "catalogTitle": "Elérhető kapcsolati katalógus",
    "noActiveConnections": "Nem találhatók aktív kapcsolatok.\n\n• Integráció csatlakoztatása: `/connect <target>`\n• Elérhető katalógus megtekintése: `/connections catalog`",
    "usageConnect": "**Csatlakozási parancs használata:**\n`/connect <target> [credential]`\n\n**Példák:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nAz összes elérhető cél megtekintéséhez használja a `/connections catalog` parancsot.",
    "usageDisconnect": "Használat: `/disconnect <target>`\nPélda: `/disconnect stripe`",
    "handshakeInProgress": "Ehhez a célhoz már folyamatban van egy kapcsolati kézfogás.",
    "pathVerificationFailed": "❌ Az elérési út ellenőrzése sikertelen a következőnél: **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Az ellenőrző ping sikertelen a következőnél: **{target}**: {details}",
    "oauthClickLink": "🔗 **{target} csatlakoztatása:**\nKattintson az alábbi hivatkozásra a Zavorth engedélyezéséhez:\n[{target} engedélyezése]({url})",
    "oauthEnded": "⚠️ A OAuth engedélyezés véget ért a következőnél: **{target}**: {details}",
    "activeConnectionsHeader": "**Aktív kapcsolatai ({count}):**",
    "catalogEmpty": "Jelenleg nincsenek elérhető célok a kapcsolati katalógusban.",
    "statusHeader": "**Kapcsolat állapotának jelentése:**",
    "statusEmpty": "Nincsenek aktív kapcsolatok az állapot jelentéséhez.",
    "guidanceLabel": "💡 **Útmutató:**",
    "reconnectHint": "• Újracsatlakozáshoz vagy a hitelesítő adatok frissítéséhez: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Kapcsolat bontásához: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Helyi könyvtár ellenőrizve itt: `{path}`",
    "credentialsVaultSuffix": "A hitelesítő adatok titkosítva és biztonságosan tárolva a trezorban.",
    "secretStoreFailed": "❌ A titkosított hitelesítő adatok tárolása sikertelen a következőhöz: **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **{target} csatlakoztatása (eszközkód-folyamat):**\n1. Nyissa meg az engedélyezési hivatkozást: {url}\n2. Erősítse meg az engedélyezést a böngészőjében.\n3. A Zavorth automatikusan befejezi a kézfogást.",
    "missingDeviceVerificationUrl": "Hiányzó eszköz-ellenőrzési URL",
    "oauthConnectedSuccess": "✅ Sikeresen csatlakozott a következőhöz: **{target}**, OAuth2 keresztül!",
    "oauthExchangeFailed": "❌ OAuth tokencsere sikertelen ehhez: **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Nem sikerült elindítani a(z) OAuth visszahívási figyelőt: {details}",
    "oauthConfigActive": "A(z) OAuth konfiguráció a következőhöz aktív: **{target}**.",
    "catalogConnectHint": "Bármely cél csatlakoztatásához írja be: `/connect <target>`",
    "statusLabel": "Állapot",
    "healthLabel": "Állapot",
    "authLabel": "Hitelesítés",
    "connectedAtLabel": "Csatlakozás időpontja",
    "disconnectServiceHint": "• Szolgáltatás leválasztása: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "A személyiség beállítása frissítve: {id}.",
    "memoryInspected": "A memóriagraf {id} esetében: {count} bejegyzés.",
    "memoryCleared": "A memória törölve {id} esetében.",
    "pipelineStarted": "A folyamat elindítva: {chain}.",
    "invalidSyntax": "Érvénytelen szintaxis. Elvárt formátum: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "A {id} személyiség nem található a nyilvántartásban."
  },
  "commands": {
    "redeem": {
      "title": "Kupon beváltás",
      "missing_summary": "Hiányzó kuponkód.",
      "missing_code": "Kérjük, adja meg a kuponkódot: /redeem <CODE>",
      "failed_title": "A beváltás sikertelen",
      "success_title": "A kupon sikeresen beváltva!",
      "permissions_granted": "Engedélyek megadva",
      "view_menu": "Új menü megtekintése",
      "usage_title": "Használati utasítások",
      "success": "A „{label}” kupon sikeresen beváltva. Az engedélyek frissítve.",
      "failed": "Sikertelen beváltás: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Jóváhagyás szükséges: {subject}",
      "item": "Elem #{ordinal} · {subject}",
      "ref": "Hivatkozás: {shortId}",
      "useButtons": "Használd az alábbi gombokat, vagy válaszolj ezzel: {approve} · {reject}.",
      "noButtons": "Ezen a felületen nincsenek kattintható gombok. Válaszolj ezzel:",
      "listPending": "/perm — függőben lévő jóváhagyások listázása",
      "actions": {
        "approve": {
          "once": "✓ Jóváhagyás",
          "session": "✓ Jóváhagyás erre a munkamenetre",
          "workspace": "✓ Jóváhagyás erre a munkaterületre",
          "persistent": "✓ Végleges jóváhagyás"
        },
        "reject": "✗ Elutasítás"
      },
      "queueTitle": "Függőben lévő jóváhagyások ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Nem sikerült alkalmazni a módosítást a(z) {path} fájlra. A már megírt fájlok vissza lettek állítva az előző tartalmukra.",
        "change_id_not_found": "A módosítás azonosítója nem található. Semmi sem lett visszaállítva.",
        "change_id_other_user": "Ezt a módosítást egy másik jogosult felhasználó hozta létre, és itt nem állítható vissza.",
        "changeset_applied": "A módosításkészlet alkalmazva {count} fájlon.",
        "changeset_failed": "Nem sikerült befejezni a módosításkészlet alkalmazását.",
        "file_changed": "A(z) {path} fájl megváltozott az előnézet létrehozása óta. Hozz létre új előnézetet, hogy elkerüld egy elavult javítás alkalmazását.",
        "rollback_completed": "Visszaállítás befejezve: {count} fájl visszaállítva.",
        "rollback_interrupted": "A visszaállítás megszakadt itt: {path}: {reason}. A már feldolgozott fájlok visszaállítva maradnak.",
        "validation_failed_again": "Az ellenőrzés ismét sikertelen a(z) {path} esetében. A módosítás nem lett alkalmazva."
      },
      "preview": {
        "build_failed": "A mély build-ellenőrzés sikertelen: {reason}",
        "change_blocked": "A módosítás blokkolva a(z) {path} esetében: {reason}",
        "changeset_validation_failed": "Az ellenőrzés sikertelen a(z) {path} esetében; az előnézet nem jött létre.",
        "deep_validation_blocked": "A mély ellenőrzés blokkolta a módosítást a(z) {path} esetében.",
        "inform_goal": "Írd le a célt, amelyet az önmódosítással el szeretnél érni.",
        "no_safe_files": "Ehhez a célhoz nem találhatók biztonságosan módosítható fájlok.",
        "no_registry": "Előnézet rögzítve. Ez a futtatókörnyezet nem rendelkezik központi jóváhagyási regiszterrel, így itt nincs mit eldönteni."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Biztonsági mentés",
      "reset": "Állapot visszaállítása"
    },
    "channels": {
      "description": "Csatlakoztatott csatornák",
      "doctor": "Csatornádiagnosztika",
      "gateway": "Csatorna-átjáró",
      "message": "Csatornaüzenet küldése",
      "pair": "Csatorna párosítása",
      "status": "Csatorna állapota",
      "webhooks": "Csatorna webhookok"
    },
    "chat": {
      "description": "Csevegés az ügynökkel"
    },
    "config": {
      "description": "Konfiguráció",
      "locale": "Nyelvi beállítások",
      "rules": "Szabályok",
      "setup": "Vezetett beállítás",
      "skin": "Megjelenés"
    },
    "daemon": {
      "deploy": "Démon üzembe helyezése",
      "description": "Démon életciklusa",
      "start": "Démon indítása",
      "status": "Démon állapota",
      "stop": "Démon leállítása"
    },
    "docs": {
      "description": "Dokumentáció"
    },
    "doctor": {
      "description": "Rendszerdiagnosztika",
      "dns": "DNS-ellenőrzés",
      "explain": "Ellenőrzés magyarázata",
      "proxy": "Proxy-ellenőrzés"
    },
    "help": {
      "description": "Parancssúgó"
    },
    "home": {
      "description": "Rövid állapot és következő lépés"
    },
    "install": {
      "browse": "Bővítmények böngészése",
      "description": "Bővítmények telepítése",
      "packages": "Csomagok kezelése",
      "plugins": "Bővítmények kezelése",
      "skills": "Készségek kezelése"
    },
    "memory": {
      "description": "Memóriaréteg",
      "search": "Keresés a memóriában"
    },
    "network": {
      "description": "Hálózat",
      "nodes": "Hálócsomópontok",
      "satellite": "Műhold"
    },
    "security": {
      "description": "Biztonság",
      "pairing": "Párosítás",
      "qr": "QR-kódok",
      "sandbox": "Homokozó",
      "secrets": "Titkok"
    },
    "tasks": {
      "board": "Feladattábla",
      "cron": "Ütemezett feladatok",
      "description": "Feladatok és automatizálás",
      "goals": "Célok",
      "swarm": "Párhuzamos munka",
      "workflows": "Munkafolyamatok"
    },
    "version": {
      "description": "Termékverzió"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Művelet keresése",
          "preview": "Művelet előnézete"
        },
        "approvals": {
          "open": "Jóváhagyások áttekintése"
        },
        "diff": {
          "open": "Diffek megnyitása"
        },
        "ide": {
          "open": "Megnyitás szerkesztőben"
        },
        "providers": {
          "pick": "Modell kiválasztása"
        },
        "sandbox": {
          "status": "Homokozó állapota"
        },
        "satellite": {
          "foundation": "Eszközalap ellenőrzése"
        },
        "swarm": {
          "cloud-pool": "Felhőpool ellenőrzése",
          "configure": "Futás konfigurálása",
          "plan": "Párhuzamos munka tervezése"
        },
        "voice": {
          "toggle": "Hangos ébresztés váltása"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Csatornák",
        "config": "Konfiguráció",
        "core": "Általános",
        "operations": "Üzemeltetés",
        "plugins": "Bővítmények",
        "runtime": "Futás",
        "security": "Biztonság",
        "system": "Rendszer"
      }
    },
    "panel": {
      "backupHint": "Futtassa a `zavorth backup create` parancsot pillanatkép készítéséhez.",
      "channelsHint": "Futtassa a `zavorth channels <name> pair` parancsot csatorna párosításához.",
      "channelsStatus": "A csatornalistát a natív `zavorth channels` útvonal szolgáltatja.",
      "chatHint": "Futtassa a `zavorth chat` parancsot a terminál csevegés indításához.",
      "chatStatus": "Az interaktív csevegést az ügynök futtatókörnyezete indítja el.",
      "configHint": "Futtassa a `zavorth config setup` parancsot a vezetett varázslóhoz.",
      "daemonHint": "Futtassa a `zavorth daemon start` parancsot a 24/7 futás indításához.",
      "daemonStatus": "A démon életciklusát a natív `zavorth daemon` útvonal szolgáltatja.",
      "docsHint": "A dokumentációgenerálást a docs szolgáltatás végzi.",
      "doctorHint": "Futtassa a `zavorth doctor` parancsot egészség-, hálózat- és adatbázis-ellenőrzésekhez.",
      "doctorStatus": "A teljes rendszerdiagnosztikát a natív `zavorth doctor` útvonal szolgáltatja.",
      "helpHint": "Futtassa a `zavorth <command>` parancsot, vagy nyomja meg a / billentyűt a csevegésben.",
      "installHint": "Futtassa a `zavorth install plugins` vagy `zavorth install skills` parancsot a bővítmények kezeléséhez.",
      "memoryHint": "A memóriakeresést és -vizsgálatot az mnemos szolgáltatás végzi.",
      "networkHint": "A hálócsomópontokat, műholdakat és DNS-t itt vizsgáljuk.",
      "securityHint": "Futtassa a `zavorth secrets` vagy `zavorth sandbox` parancsot az élő állapothoz.",
      "securityStatus": "A trezor és a homokozó állapotát a natív biztonsági útvonalak szolgáltatják.",
      "tasksHint": "A feladattáblákat, munkafolyamatokat, célokat és cront itt kezeljük.",
      "versionHint": "Futtassa a `zavorth doctor` parancsot a teljes rendszerdiagnosztikához.",
      "versionStatus": "A termékverziót a natív `zavorth --version` útvonal közli."
    },
    "shell": {
      "dailyHint": "Az Enter küld. A Shift+Enter sort ad hozzá. A / parancsokat nyit meg. A v hangot vált.",
      "multilineHint": "Shift+Enter új sorhoz",
      "opsHint": "A Tab szakaszokat vált. Az a jóváhagy. Az r elutasít. A d halaszt. A Ctrl+C biztonságosan megszakít.",
      "placeholder": "Kérdezze meg a Zavorthot",
      "section": {
        "approvals": "Jóváhagyások",
        "channels": "Csatornák",
        "chat": "Csevegés",
        "diffs": "Diffek",
        "logs": "Naplók",
        "memory": "Memória",
        "providers": "Szolgáltatók",
        "sandbox": "Homokozó",
        "tasks": "Feladatok",
        "voice": "Hang"
      }
    }
  }
});

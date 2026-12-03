/**
 * Generated builtin catalog for "pl" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const pl: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Kanały Zavorth",
    "envReadiness": "Gotowość środowiska (tokeny obecne, wartości ukryte):",
    "nextSteps": "Następne kroki:",
    "tokenEnvSet": "token środowiska ustawiony",
    "notSet": "nie ustawiony",
    "channelManifests": "Manifesty możliwości (otagowane kanałem):",
    "noChannelManifests": "Nie znaleziono manifesty możliwości otagowanych kanałem.",
    "tagline": "Lokalny w pierwszej kolejności nadzorowany runtime agenta AI",
    "usage": "Użycie:",
    "usageHome": "strona główna produktu (offline)",
    "usageCapability": "uruchom możliwość",
    "usageCode": "otwórz Code TUI",
    "usageHelp": "ten ekran",
    "usageVersion": "wypisz wersję",
    "quickStart": "Szybki start:",
    "qsDoctor": "zdiagnozuj gotowość terminala",
    "qsSetup": "skonfiguruj dostawców i zaufanie",
    "qsStart": "uruchom nadzorowany runtime",
    "qsProviders": "status dostawcy",
    "qsHome": "krótki status i następny krok",
    "qsCapabilities": "pełna lista poleceń",
    "codeTui": "Kod TUI:",
    "codeShell": "powłoka do kodowania (interaktywna)",
    "codeVersion": "wersja Code TUI",
    "commands": "Polecenia:",
    "moreCount": "+{count} więcej",
    "more": "Więcej: zavorth capabilities",
    "panelHelp": "Pomoc Zavorth"
  },
  "common": {
    "save": "Zapisz",
    "saving": "Zapisywanie...",
    "cancel": "Anuluj",
    "close": "Zamknij",
    "confirm": "Potwierdź",
    "delete": "Usuń",
    "refresh": "Odśwież",
    "retry": "Ponów",
    "search": "Szukaj...",
    "loading": "Ładowanie...",
    "create": "Utwórz",
    "creating": "Tworzenie...",
    "clear": "Wyczyść",
    "enabled": "Włączone",
    "disabled": "Wyłączone",
    "active": "Aktywne",
    "inactive": "Nieaktywne",
    "actions": "Akcje",
    "details": "Szczegóły",
    "error": "Błąd",
    "success": "Sukces",
    "none": "Brak",
    "status": "Stan"
  },
  "app": {
    "tagline": "Autonomiczny zestaw narzędzi do rozwoju AI",
    "chat": "Czat",
    "files": "Pliki",
    "approvals": "Zatwierdzenia",
    "memory": "Pamięć Mnemos",
    "plugins": "Wtyczki",
    "channels": "Kanały",
    "settings": "Ustawienia",
    "workboard": "Macierz Kanban",
    "automations": "Automatyzacje",
    "analytics": "Analityka",
    "title": "Zavorth na pulpit"
  },
  "chat": {
    "placeholder": "Zadaj Zavorth dowolne pytanie lub przypisz misję programistyczną...",
    "send": "Wyślij",
    "stop": "Zatrzymaj",
    "clearHistory": "Wyczyść historię",
    "emptyState": "Brak wiadomości. Wyślij polecenie, aby rozpocząć.",
    "tokens": "tokeny",
    "thinking": "Myślę...",
    "errorOccurred": "Wystąpił błąd podczas generowania odpowiedzi."
  },
  "channels": {
    "title": "Bramka wielokanałowa",
    "description": "Konfiguruj i monitoruj mosty zewnętrznych platform komunikacyjnych.",
    "primaryChannel": "Kanał główny",
    "telegram": "Bramka Telegram",
    "discord": "Bramka Discord",
    "slack": "Bramka Slack",
    "whatsapp": "Bramka WhatsApp",
    "web": "Konsola internetowa",
    "notConfigured": "Nieskonfigurowano",
    "connected": "Połączono",
    "disconnected": "Rozłączono"
  },
  "providers": {
    "title": "Router modeli LLM",
    "description": "Skonfiguruj głównych dostawców AI, dane uwierzytelniające API oraz routing zapasowy.",
    "primaryProvider": "Dostawca główny",
    "primaryModel": "Model główny",
    "fallbackModel": "Model zapasowy",
    "apiKey": "Klucz API",
    "saveRoute": "Zapisz trasę",
    "savedSuccessfully": "Trasa AI została pomyślnie zapisana.",
    "saveFailed": "Nie udało się zapisać konfiguracji trasy AI.",
    "interview": {
      "choices": {
        "title": "Dostępne działania:"
      },
      "unreachable": {
        "title": "Punkt końcowy dostawcy nieosiągalny",
        "desc": "Nie można było połączyć się przez sieć z określonym bazowym URL. Sprawdź host, port lub łączność sieciową.",
        "choice": {
          "fix_base_url": "Zaktualizuj bazowy URL lub hostname/port",
          "retry_reachability": "Ponów próbę połączenia",
          "delegate_agent_reachability": "Poproś agenta Zavorth o zdiagnozowanie i skonfigurowanie"
        }
      },
      "tlsFailure": {
        "title": "Błąd uzgadniania TLS / SSL",
        "desc": "Weryfikacja certyfikatu SSL/TLS nie powiodła się lub punkt końcowy serwuje zwykły HTTP na HTTPS URL.",
        "choice": {
          "switch_to_http": "Przełącz protokół na zwykły HTTP",
          "allow_self_signed": "Zaakceptuj certyfikaty self-signed TLS dla tego dostawcy",
          "delegate_agent_tls": "Poproś agenta Zavorth o skonfigurowanie parametrów TLS"
        }
      },
      "authRejected": {
        "title": "Uwierzytelnianie odrzucone (HTTP 401)",
        "desc": "Dostawca odrzucił dane uwierzytelniające żądania. Klucz API jest brakujący, nieprawidłowy lub wymaga niestandardowego formatu nagłówka autoryzacji.",
        "choice": {
          "update_api_key": "Podaj lub zaktualizuj klucz API",
          "custom_auth_header": "Zmień format nagłówka autoryzacji",
          "disable_auth": "Użyj trybu bez uwierzytelniania (lokalnie / bez klucza API)"
        }
      },
      "forbidden": {
        "title": "Dostęp zabroniony (HTTP 403)",
        "desc": "Serwer otrzymał żądanie, ale odmówił autoryzacji. Może to oznaczać niewystarczające środki API, brakujące nagłówki organizacji lub ograniczenia adresów IP.",
        "choice": {
          "set_org_header": "Dodaj nagłówek organizacji lub projektu",
          "update_api_key_forbidden": "Użyj innego klucza API z podwyższonymi uprawnieniami",
          "delegate_agent_forbidden": "Poproś agenta Zavorth o zbadanie uprawnień API"
        }
      },
      "nonJson": {
        "title": "Otrzymano odpowiedź inną niż JSON",
        "desc": "Punkt końcowy zwrócił HTML lub zwykły tekst zamiast JSON. Bazowy URL może wskazywać na pulpit nawigacyjny WWW zamiast na katalog główny API.",
        "choice": {
          "adjust_base_path": "Dostosuj bazową ścieżkę URL API",
          "switch_to_stdio": "Przełącz na protokół procesu stdio command-line",
          "delegate_agent_nonjson": "Poproś agenta Zavorth o napisanie niestandardowego adaptera"
        }
      },
      "noModelListing": {
        "title": "Nie udało się wykryć modeli (brak modeli na liście)",
        "desc": "Punkt końcowy nie udostępnia standardowego punktu końcowego /v1/models lub zwrócił pustą listę modeli.",
        "choice": {
          "custom_models_endpoint": "Określ alternatywną ścieżkę punktu końcowego wykrywania modeli",
          "manual_model_ids": "Wpisz identyfikatory modeli ręcznie",
          "test_direct_chat_model": "Przetestuj bezpośrednią rozmowę z określonym identyfikatorem modelu",
          "delegate_agent_models": "Poproś agenta Zavorth o zbadanie dostępnych modeli"
        }
      },
      "unexpectedEnvelope": {
        "title": "Nieoczekiwana koperta żądania/odpowiedzi",
        "desc": "Punkt końcowy odpowiedział za pomocą JSON, ale schemat odpowiedzi nie odpowiada standardowemu formatowi przewodowemu zgodnemu z OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Skonfiguruj deklaratywne mapowanie pól (Wire Schema Compiler)",
          "switch_known_protocol": "Przełącz na znany adapter protokołu natywnego",
          "delegate_agent_envelope": "Poproś agenta Zavorth o napisanie niestandardowego adaptera (Drzwi 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Trwała Pamięć",
    "description": "Fakty kontekstowe, semantyczne wyszukiwanie wektorowe i magazyn wiedzy cross-session.",
    "searchFacts": "Szukaj zapamiętanych faktów...",
    "recall": "Przywołaj Wiedzę",
    "forget": "Zapomnij Fakt",
    "totalFacts": "Łączna liczba faktów",
    "noFactsRecorded": "Nie zapisano jeszcze żadnych faktów pamięci."
  },
  "kanban": {
    "title": "Macierz Kanban Swarm",
    "description": "Postęp zadań DAG w czasie rzeczywistym, przypisania pracowników i stany naprawy.",
    "backlog": "Zaległości",
    "inProgress": "W toku",
    "review": "Przegląd",
    "autoRepairLane": "Auto-naprawa",
    "done": "Gotowe",
    "createTask": "Nowe zadanie",
    "taskTitle": "Tytuł zadania",
    "priority": "Priorytet"
  },
  "autoRepair": {
    "title": "Zamknięta pętla automatycznej naprawy",
    "description": "Autonomiczna diagnoza, generowanie poprawek, walidacja testów i odzyskiwanie przez wycofanie zmian.",
    "resolvingFailure": "Rozwiązywanie awarii incydentu...",
    "patchApplied": "Zastosowano chirurgiczną poprawkę.",
    "testsPassing": "Testy weryfikacyjne zakończone pomyślnie.",
    "rollbackRecovered": "Chirurgiczne wycofanie zmian bezpiecznie przywrócone.",
    "incidentHistory": "Historia incydentów"
  },
  "codeGraph": {
    "title": "Graf bazy kodu AST",
    "description": "Definicje symboli, zależności wywołujących cross-file oraz analiza wpływu.",
    "symbolsIndexed": "Zaindeksowane symbole",
    "callGraph": "Graf wywołań",
    "impactAnalysis": "Analiza wpływu",
    "callerDependencies": "Zależności wywołujących"
  },
  "diffReview": {
    "title": "Recenzja spekulatywnego diffu",
    "description": "Ocena ryzyka przed commitem, ochrona kontraktów i audyt bezpieczeństwa.",
    "riskRating": "Ocena ryzyka",
    "securityAudit": "Audyt bezpieczeństwa",
    "secretCheck": "Kontrola wycieku sekretów",
    "breakingChanges": "Kontrola łamania kontraktów",
    "approved": "Zatwierdzone",
    "rejected": "Odrzucone"
  },
  "approvals": {
    "title": "Brama bezpieczeństwa wykonania",
    "description": "Przeglądaj i zatwierdzaj wrażliwe wywołania narzędzi, zapisy plików oraz wykonywanie poleceń powłoki.",
    "pendingApprovals": "Oczekujące zatwierdzenia",
    "approve": "Zatwierdź",
    "reject": "Odrzuć",
    "riskLevel": "Poziom ryzyka",
    "commandPreview": "Podgląd polecenia",
    "noPendingApprovals": "Brak oczekujących zatwierdzeń."
  },
  "settings": {
    "title": "Ustawienia systemu",
    "language": "Język",
    "theme": "Motyw",
    "logLevel": "Poziom logowania",
    "resetDefaults": "Przywróć ustawienia domyślne"
  },
  "approval": {
    "prompt": {
      "hint": "Użyj interaktywnych kontrolek, odpowiedz numerem opcji lub opisz swoją decyzję własnymi słowami.",
      "clarificationNeeded": "Nie mogłem jednoznacznie ustalić Twojej decyzji. Wybierz numer opcji lub kliknij jeden z przycisków.",
      "entry": "{ordinal}[{risk}] {label} — ref. {ref}"
    },
    "choices": {
      "header": "Wybierz, jak obsłużyć tę akcję:",
      "once": "Uruchom raz",
      "session": "Ta sesja",
      "always": "Zawsze zezwalaj",
      "defer": "Odłóż / Wstrzymaj",
      "deny": "Odmów",
      "other": "Dostosuj / Własne",
      "descriptions": {
        "once": "Zezwól tylko na to wykonanie",
        "session": "Zapamiętaj na czas bieżącej sesji",
        "always": "Zapamiętaj na stałe dla tego tool/pattern",
        "defer": "Wstrzymaj wykonanie bez blokowania ani anulowania",
        "deny": "Natychmiast zablokuj wykonanie",
        "other": "Podaj dyrektywy sterujące lub zmienione parametry"
      }
    },
    "receipt": {
      "approved": "Zatwierdzono {ref} ({choice}).",
      "denied": "Odmówiono zatwierdzenia {ref}.",
      "notFound": "Nie znaleziono oczekującego zatwierdzenia dla {ref}.",
      "resolvedApprovedElsewhere": "Rozwiązano gdzie indziej: zatwierdzenie {ref} zostało zatwierdzone na innej powierzchni. Nie trzeba tu nic robić.",
      "resolvedDeniedElsewhere": "Rozwiązano gdzie indziej: zatwierdzenie {ref} zostało odrzucone na innej powierzchni. Nie trzeba tu nic robić."
    },
    "bulk": {
      "approvedAll": "Zatwierdzono wszystkie zatwierdzenia {count} ({choice}).",
      "deniedAll": "Odrzucono zatwierdzenia {count}.",
      "approvedPartial": "Zatwierdzono {resolved} z {total} zatwierdzeń ({choice}).",
      "deniedPartial": "Odrzucono {resolved} z {total} zatwierdzeń.",
      "notFound": "Nie znaleziono oczekującego zatwierdzenia dla wszystkich."
    },
    "other": {
      "armed": "Opisz swoją odpowiedź dla {count} oczekujących zatwierdzeń; Twoja następna wiadomość zostanie zapisana jako kontekst decyzji.",
      "deniedWithReason": "Odrzucono zatwierdzenia {count}. Twoja odpowiedź została przekazana agentowi.",
      "referencedNotFound": "Nie znaleziono oczekującego zatwierdzenia dla wskazanych zatwierdzeń."
    }
  },
  "connections": {
    "title": "Uniwersalny podsystem połączeń",
    "connectedSuccess": "Pomyślnie połączono z **{target}**!",
    "disconnectedSuccess": "Rozłączono z **{target}**. Lokalne sekrety zostały usunięte.",
    "alreadyConnected": "Cel **{target}** jest już połączony (status: `connected`).",
    "notConnected": "Brak połączenia z '{target}'.",
    "unrecognizedTarget": "Cel '{target}' nie jest rozpoznany.",
    "rateLimitExceeded": "Limit szybkości przekroczony: Możesz wykonać maksymalnie 10 poleceń połączenia na minutę. Proszę czekać.",
    "apiKeyPrompt": "Aby połączyć **{target}**, podaj swój {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Aby połączyć **{target}**, określ ścieżkę katalogu lokalnego:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Aby zakończyć autoryzację urządzenia dla **{target}**:\n1. Otwórz: {url}\n2. Wprowadź kod parowania: `{code}`",
    "catalogTitle": "Katalog dostępnych połączeń",
    "noActiveConnections": "Nie znaleziono aktywnych połączeń.\n\n• Połącz integrację: `/connect <target>`\n• Zobacz dostępny katalog: `/connections catalog`",
    "usageConnect": "**Użycie polecenia Connect:**\n`/connect <target> [credential]`\n\n**Przykłady:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nUżyj `/connections catalog`, aby wyświetlić wszystkie dostępne cele.",
    "usageDisconnect": "Użycie: `/disconnect <target>`\nPrzykład: `/disconnect stripe`",
    "handshakeInProgress": "Uzgadnianie połączenia dla tego celu jest już w toku.",
    "pathVerificationFailed": "❌ Weryfikacja ścieżki nie powiodła się dla **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Ping weryfikacyjny nie powiódł się dla **{target}**: {details}",
    "oauthClickLink": "🔗 **Połącz {target}:**\nKliknij poniższy link, aby autoryzować Zavorth:\n[Autoryzuj {target}]({url})",
    "oauthEnded": "⚠️ Autoryzacja OAuth zakończona dla **{target}**: {details}",
    "activeConnectionsHeader": "**Twoje aktywne połączenia ({count}):**",
    "catalogEmpty": "W katalogu połączeń nie ma obecnie dostępnych celów.",
    "statusHeader": "**Stan kondycji połączeń:**",
    "statusEmpty": "Brak aktywnych połączeń do raportowania statusu.",
    "guidanceLabel": "💡 **Wskazówki:**",
    "reconnectHint": "• Aby ponownie połączyć lub zaktualizować poświadczenia: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Aby rozłączyć: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Katalog lokalny zweryfikowany pod adresem: `{path}`",
    "credentialsVaultSuffix": "Poświadczenia zaszyfrowane i bezpiecznie przechowywane w sejfie.",
    "secretStoreFailed": "❌ Nie udało się zapisać zaszyfrowanych poświadczeń dla **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Połącz {target} (przepływ kodu urządzenia):**\n1. Otwórz link autoryzacji: {url}\n2. Potwierdź autoryzację w swojej przeglądarce.\n3. Zavorth automatycznie zakończy uzgadnianie.",
    "missingDeviceVerificationUrl": "Brak weryfikacji urządzenia URL",
    "oauthConnectedSuccess": "✅ Pomyślnie połączono z **{target}** przez OAuth2!",
    "oauthExchangeFailed": "❌ Wymiana tokena OAuth nie powiodła się dla **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Nie udało się uruchomić nasłuchiwania wywołań zwrotnych OAuth: {details}",
    "oauthConfigActive": "Konfiguracja OAuth dla **{target}** jest aktywna.",
    "catalogConnectHint": "Aby połączyć się z dowolnym celem, wpisz: `/connect <target>`",
    "healthLabel": "Kondycja",
    "authLabel": "Uwierzytelnianie",
    "connectedAtLabel": "Połączono o",
    "disconnectServiceHint": "• Rozłącz usługę: `/disconnect <target>`",
    "statusLabel": "Stan"
  },
  "bot": {
    "toneUpdated": "Nastawa persony zaktualizowana dla {id}.",
    "memoryInspected": "Graf pamięci dla {id}: {count} wpisów.",
    "memoryCleared": "Pamięć wyczyszczona dla {id}.",
    "pipelineStarted": "Potok uruchomiony: {chain}.",
    "invalidSyntax": "Nieprawidłowa składnia. Oczekiwany format: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} nie została znaleziona w rejestrze."
  },
  "commands": {
    "redeem": {
      "title": "Realizacja kuponu",
      "missing_summary": "Brak kodu kuponu.",
      "missing_code": "Podaj kod kuponu: /realizuj <CODE>",
      "failed_title": "Odkupienie nie powiodło się",
      "success_title": "Kupon zrealizowany pomyślnie!",
      "permissions_granted": "Uprawnienia przyznane",
      "view_menu": "Zobacz nowe menu",
      "usage_title": "Instrukcje użytkowania",
      "success": "Kupon „{label}” został pomyślnie wykorzystany. Uprawnienia zaktualizowano.",
      "failed": "Realizacja nie powiodła się: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Wymagane zatwierdzenie: {subject}",
      "item": "Element #{ordinal} · {subject}",
      "ref": "Nr ref.: {shortId}",
      "useButtons": "Użyj poniższych przycisków lub odpowiedz, wpisując {approve} · {reject}.",
      "noButtons": "Ta powierzchnia nie ma klikalnych przycisków. Odpowiedz, wpisując:",
      "listPending": "/perm — wyświetl listę oczekujących zatwierdzeń",
      "actions": {
        "approve": {
          "once": "✓ Zatwierdź",
          "session": "✓ Zatwierdź dla tej sesji",
          "workspace": "✓ Zatwierdź dla tej przestrzeni roboczej",
          "persistent": "✓ Zatwierdź na stałe"
        },
        "reject": "✗ Odrzuć"
      },
      "queueTitle": "Oczekujące zatwierdzenia ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Nie udało się zastosować zmiany w {path}. Już zapisane pliki zostały przywrócone do ich poprzedniej zawartości.",
        "change_id_not_found": "Nie znaleziono identyfikatora zmiany. Nic nie zostało wycofane.",
        "change_id_other_user": "Ta zmiana została utworzona przez innego uprawnionego użytkownika i nie może zostać wycofana tutaj.",
        "changeset_applied": "Zestaw zmian został zastosowany w {count} plikach.",
        "changeset_failed": "Nie udało się zakończyć stosowania zestawu zmian.",
        "file_changed": "Plik {path} zmienił się od czasu wygenerowania podglądu. Wygeneruj nowy podgląd, aby uniknąć zastosowania nieaktualnej poprawki.",
        "rollback_completed": "Wycofywanie zakończone: przywrócono {count} plików.",
        "rollback_interrupted": "Wycofywanie przerwane przy {path}: {reason}. Już przetworzone pliki pozostają przywrócone.",
        "validation_failed_again": "Walidacja ponownie nie powiodła się dla {path}. Zmiana nie została zastosowana."
      },
      "preview": {
        "build_failed": "Nie powiodła się dogłębna walidacja kompilacji: {reason}",
        "change_blocked": "Zmiana zablokowana dla {path}: {reason}",
        "changeset_validation_failed": "Walidacja nie powiodła się dla {path}; podgląd nie został wygenerowany.",
        "deep_validation_blocked": "Dogłębna walidacja zablokowała zmianę dla {path}.",
        "inform_goal": "Opisz cel, który chcesz osiągnąć za pomocą selfmod.",
        "no_safe_files": "Nie znaleziono bezpiecznych plików do zmodyfikowania dla tego celu.",
        "no_registry": "Podgląd zapisany. To środowisko uruchomieniowe nie ma centralnego rejestru zatwierdzeń, więc nie ma tu nic do rozstrzygnięcia."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Kopia zapasowa",
      "reset": "Resetuj stan"
    },
    "channels": {
      "description": "Połączone kanały",
      "doctor": "Diagnostyka kanałów",
      "gateway": "Brama kanału",
      "message": "Wyślij wiadomość na kanał",
      "pair": "Sparuj kanał",
      "status": "Status kanałów",
      "webhooks": "Webhooki kanału"
    },
    "chat": {
      "description": "Czat z agentem"
    },
    "config": {
      "description": "Konfiguracja",
      "locale": "Ustawienia języka",
      "rules": "Reguły",
      "setup": "Kreator konfiguracji",
      "skin": "Wygląd"
    },
    "daemon": {
      "deploy": "Wdróż demona",
      "description": "Cykl życia demona",
      "start": "Uruchom demona",
      "status": "Status demona",
      "stop": "Zatrzymaj demona"
    },
    "docs": {
      "description": "Dokumentacja"
    },
    "doctor": {
      "description": "Diagnostyka systemu",
      "dns": "Sprawdzenie DNS",
      "explain": "Wyjaśnij sprawdzenie",
      "proxy": "Sprawdzenie proxy"
    },
    "help": {
      "description": "Pomoc komend"
    },
    "home": {
      "description": "Krótki status i następny krok"
    },
    "install": {
      "browse": "Przeglądaj dodatki",
      "description": "Zainstaluj dodatki",
      "packages": "Zarządzaj pakietami",
      "plugins": "Zarządzaj wtyczkami",
      "skills": "Zarządzaj umiejętnościami"
    },
    "memory": {
      "description": "Warstwa pamięci",
      "search": "Szukaj w pamięci"
    },
    "network": {
      "description": "Sieć",
      "nodes": "Węzły sieci",
      "satellite": "Satelita"
    },
    "security": {
      "description": "Bezpieczeństwo",
      "pairing": "Parowanie",
      "qr": "Kody QR",
      "sandbox": "Piaskownica",
      "secrets": "Sekrety"
    },
    "tasks": {
      "board": "Tablica zadań",
      "cron": "Zaplanowane zadania",
      "description": "Zadania i automatyzacja",
      "goals": "Cele",
      "swarm": "Praca równoległa",
      "workflows": "Przepływy pracy"
    },
    "version": {
      "description": "Wersja produktu"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Znajdź akcję",
          "preview": "Podgląd akcji"
        },
        "approvals": {
          "open": "Przejrzyj zatwierdzenia"
        },
        "diff": {
          "open": "Otwórz diffy"
        },
        "ide": {
          "open": "Otwórz w edytorze"
        },
        "providers": {
          "pick": "Wybierz model"
        },
        "sandbox": {
          "status": "Status piaskownicy"
        },
        "satellite": {
          "foundation": "Sprawdź fundament urządzeń"
        },
        "swarm": {
          "cloud-pool": "Sprawdź pulę chmurową roju",
          "configure": "Skonfiguruj wykonanie roju",
          "plan": "Zaplanuj pracę równoległą"
        },
        "voice": {
          "toggle": "Przełącz budzenie głosem"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanały",
        "config": "Konfiguracja",
        "core": "Podstawowe",
        "operations": "Operacje",
        "plugins": "Wtyczki",
        "runtime": "Wykonanie",
        "security": "Bezpieczeństwo",
        "system": "Systemowe"
      }
    },
    "panel": {
      "backupHint": "Uruchom `zavorth backup create`, aby utworzyć migawkę.",
      "channelsHint": "Uruchom `zavorth channels <name> pair`, aby sparować kanał.",
      "channelsStatus": "Inwentarz kanałów jest dostarczany przez natywną ścieżkę `zavorth channels`.",
      "chatHint": "Uruchom `zavorth chat`, aby uruchomić powierzchnię czatu terminala.",
      "chatStatus": "Interaktywna sesja czatu jest uruchamiana przez środowisko agenta.",
      "configHint": "Uruchom `zavorth config setup`, aby skorzystać z kreatora.",
      "daemonHint": "Uruchom `zavorth daemon start`, aby uruchomić środowisko 24/7.",
      "daemonStatus": "Cykl życia demona jest dostarczany przez natywną ścieżkę `zavorth daemon`.",
      "docsHint": "Generowanie dokumentacji jest obsługiwane przez usługę docs.",
      "doctorHint": "Uruchom `zavorth doctor`, aby sprawdzić zdrowie, sieć i bazę danych.",
      "doctorStatus": "Pełna diagnostyka systemu jest dostarczana przez natywną ścieżkę `zavorth doctor`.",
      "helpHint": "Uruchom `zavorth <command>` lub naciśnij / w czacie.",
      "installHint": "Uruchom `zavorth install plugins` lub `zavorth install skills`, aby zarządzać dodatkami.",
      "memoryHint": "Wyszukiwanie i inspekcja pamięci są obsługiwane przez usługę mnemos.",
      "networkHint": "Węzły sieci, satelity i DNS są tutaj sprawdzane.",
      "securityHint": "Uruchom `zavorth secrets` lub `zavorth sandbox`, aby zobaczyć status na żywo.",
      "securityStatus": "Status sejfu i piaskownicy jest dostarczany przez natywne ścieżki bezpieczeństwa.",
      "tasksHint": "Tablice zadań, przepływy, cele i cron są tutaj zarządzane.",
      "versionHint": "Uruchom `zavorth doctor`, aby uzyskać pełną diagnostykę systemu.",
      "versionStatus": "Wersja produktu jest raportowana przez natywną ścieżkę `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter wysyła. Shift+Enter dodaje linię. / otwiera komendy. v przełącza głos.",
      "multilineHint": "Shift+Enter dla nowej linii",
      "opsHint": "Tab przełącza sekcje. a zatwierdza. r odrzuca. d odkłada. Ctrl+C bezpiecznie przerywa.",
      "placeholder": "Zapytaj Zavorth",
      "section": {
        "approvals": "Zatwierdzenia",
        "channels": "Kanały",
        "chat": "Czat",
        "diffs": "Diffy",
        "logs": "Logi",
        "memory": "Pamięć",
        "providers": "Dostawcy",
        "sandbox": "Piaskownica",
        "tasks": "Zadania",
        "voice": "Głos"
      }
    }
  }
});

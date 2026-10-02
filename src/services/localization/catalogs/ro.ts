/**
 * Generated builtin catalog for "ro" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const ro: LocalizationCatalog = overlayOnEnglish({
  "common": {
    "save": "Salvează",
    "saving": "Se salvează...",
    "cancel": "Anulează",
    "close": "Închide",
    "confirm": "Confirmă",
    "delete": "Șterge",
    "refresh": "Reîmprospătează",
    "retry": "Reîncearcă",
    "search": "Caută...",
    "loading": "Se încarcă...",
    "create": "Creează",
    "creating": "Se creează...",
    "clear": "Golește",
    "enabled": "Activat",
    "disabled": "Dezactivat",
    "active": "Activ",
    "inactive": "Inactiv",
    "status": "Stare",
    "actions": "Acțiuni",
    "details": "Detalii",
    "error": "Eroare",
    "success": "Succes",
    "none": "Niciunul"
  },
  "app": {
    "tagline": "Suită de dezvoltare AI autonomă",
    "chat": "Conversație",
    "files": "Fișiere",
    "approvals": "Aprobări",
    "memory": "Memorie Mnemos",
    "plugins": "Plugin-uri",
    "channels": "Canale",
    "settings": "Setări",
    "workboard": "Matrice Kanban",
    "automations": "Automatizări",
    "analytics": "Analize"
  },
  "chat": {
    "placeholder": "Întreabă Zavorth orice sau atribuie o misiune de programare...",
    "send": "Trimite",
    "stop": "Oprire",
    "clearHistory": "Golește istoricul",
    "emptyState": "Niciun mesaj încă. Trimite un prompt pentru a începe.",
    "tokens": "tokenuri",
    "thinking": "Se gândește...",
    "errorOccurred": "A apărut o eroare la generarea răspunsului."
  },
  "channels": {
    "title": "Poartă Multi-Canal",
    "description": "Configurați și monitorizați punțile către platforme externe de mesagerie.",
    "primaryChannel": "Canal Principal",
    "telegram": "Poartă Telegram",
    "discord": "Poartă Discord",
    "slack": "Poartă Slack",
    "whatsapp": "Poartă WhatsApp",
    "web": "Consolă Web",
    "notConfigured": "Neconfigurat",
    "connected": "Conectat",
    "disconnected": "Deconectat"
  },
  "providers": {
    "title": "Router de modele LLM",
    "description": "Configurați furnizorii AI primari, acreditările API și rutarea de rezervă.",
    "primaryProvider": "Furnizor principal",
    "primaryModel": "Model principal",
    "fallbackModel": "Model de rezervă",
    "apiKey": "Cheie API",
    "saveRoute": "Salvează ruta",
    "savedSuccessfully": "Ruta AI a fost salvată cu succes.",
    "saveFailed": "Salvarea configurației rutei AI a eșuat.",
    "interview": {
      "choices": {
        "title": "Acțiuni disponibile:"
      },
      "unreachable": {
        "title": "Endpoint-ul furnizorului este inaccesibil",
        "desc": "URL de bază specificat nu a putut fi accesat prin rețea. Vă rugăm să verificați gazda, portul sau conectivitatea la rețea.",
        "choice": {
          "fix_base_url": "Actualizați URL sau hostname/port de bază",
          "retry_reachability": "Reîncercați conexiunea",
          "delegate_agent_reachability": "Cereți agentului Zavorth să diagnosticheze și să configureze"
        }
      },
      "tlsFailure": {
        "title": "Eșec de handshake TLS / SSL",
        "desc": "Verificarea certificatului SSL/TLS a eșuat sau endpoint-ul servește HTTP simplu pe un HTTPS URL.",
        "choice": {
          "switch_to_http": "Comutați protocolul pe HTTP simplu",
          "allow_self_signed": "Acceptați certificatele self-signed TLS pentru acest furnizor",
          "delegate_agent_tls": "Cereți agentului Zavorth să configureze parametrii TLS"
        }
      },
      "authRejected": {
        "title": "Autentificare respinsă (HTTP 401)",
        "desc": "Furnizorul a respins acreditările cererii. Cheia API lipsește, este invalidă sau necesită un format personalizat pentru antetul de autorizare.",
        "choice": {
          "update_api_key": "Furnizați sau actualizați cheia API",
          "custom_auth_header": "Schimbați formatul antetului de autorizare",
          "disable_auth": "Utilizați modul neautentificat (Local / Fără cheie API)"
        }
      },
      "forbidden": {
        "title": "Acces interzis (HTTP 403)",
        "desc": "Serverul a primit cererea, dar a refuzat autorizarea. Acest lucru poate indica credite API insuficiente, anteturi de organizație lipsă sau restricții IP.",
        "choice": {
          "set_org_header": "Adăugați antet de organizație sau de proiect",
          "update_api_key_forbidden": "Utilizați o altă cheie API cu permisiuni ridicate",
          "delegate_agent_forbidden": "Cereți agentului Zavorth să investigheze permisiunile API"
        }
      },
      "nonJson": {
        "title": "Răspuns non-JSON primit",
        "desc": "Endpoint-ul a returnat HTML sau text simplu în loc de JSON. URL de bază poate indica spre un dashboard web în locul rădăcinii API.",
        "choice": {
          "adjust_base_path": "Ajustează calea API a URL de bază",
          "switch_to_stdio": "Comută la protocolul de proces stdio command-line",
          "delegate_agent_nonjson": "Cere Agentului Zavorth să creeze un adaptor personalizat"
        }
      },
      "noModelListing": {
        "title": "Descoperirea modelelor a eșuat (niciun model listat)",
        "desc": "Endpoint-ul nu expune un endpoint standard /v1/models sau a returnat o listă goală de modele.",
        "choice": {
          "custom_models_endpoint": "Specifică o cale alternativă pentru endpoint-ul de descoperire a modelelor",
          "manual_model_ids": "Introdu ID-urile modelelor manual",
          "test_direct_chat_model": "Testează conversația directă cu un anumit ID de model",
          "delegate_agent_models": "Cere Agentului Zavorth să cerceteze modelele disponibile"
        }
      },
      "unexpectedEnvelope": {
        "title": "Plic cerere/răspuns neașteptat",
        "desc": "Endpoint-ul a răspuns cu JSON, dar schema răspunsului nu corespunde formatului standard de transmisie compatibil OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Configurează maparea declarativă a câmpurilor (Wire Schema Compiler)",
          "switch_known_protocol": "Comută la un adaptor cu protocol nativ cunoscut",
          "delegate_agent_envelope": "Cere Agentului Zavorth să creeze un adaptor personalizat (Poarta 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Memorie Persistentă",
    "description": "Fapte de context, reamintire semantică vectorială și stocare de cunoștințe cross-session.",
    "searchFacts": "Caută faptele reținute...",
    "recall": "Reamintește Cunoștințe",
    "forget": "Uită Faptul",
    "totalFacts": "Total Fapte",
    "noFactsRecorded": "Nu au fost înregistrate încă fapte de memorie."
  },
  "kanban": {
    "backlog": "Lucrări în așteptare",
    "title": "Matrice Kanban Swarm",
    "description": "Progresie în timp real a sarcinilor DAG, atribuiri ale lucrătorilor și stări de reparație.",
    "inProgress": "În desfășurare",
    "review": "Revizuire",
    "autoRepairLane": "Reparație automată",
    "done": "Finalizat",
    "createTask": "Sarcină nouă",
    "taskTitle": "Titlul sarcinii",
    "priority": "Prioritate"
  },
  "autoRepair": {
    "title": "Auto-reparare în buclă închisă",
    "description": "Diagnostic autonom, generare de patch-uri, validare prin teste și recuperare prin rollback.",
    "resolvingFailure": "Se rezolvă defecțiunea incidentului...",
    "patchApplied": "Patch chirurgical aplicat.",
    "testsPassing": "Testele de verificare trec.",
    "rollbackRecovered": "Rollback chirurgical restaurat în siguranță.",
    "incidentHistory": "Istoricul incidentelor"
  },
  "codeGraph": {
    "title": "Graf al bazei de cod AST",
    "description": "Definiții de simboluri, dependențe ale apelanților cross-file și analiză de impact.",
    "symbolsIndexed": "Simboluri indexate",
    "callGraph": "Graf de apeluri",
    "impactAnalysis": "Analiză de impact",
    "callerDependencies": "Dependențe ale apelanților"
  },
  "diffReview": {
    "title": "Revizuire diferențială speculativă",
    "description": "Evaluarea riscului pre-commit, protecția contractelor și audit de securitate.",
    "riskRating": "Evaluarea riscului",
    "securityAudit": "Audit de securitate",
    "secretCheck": "Verificarea scurgerii de secrete",
    "breakingChanges": "Verificarea contractelor întrerupte",
    "approved": "Aprobat",
    "rejected": "Respins"
  },
  "approvals": {
    "title": "Poartă de siguranță pentru execuție",
    "description": "Examinați și aprobați apelurile sensibile către unelte, scrierile de fișiere și execuțiile shell.",
    "pendingApprovals": "Aprobări în așteptare",
    "approve": "Aprobă",
    "reject": "Respinge",
    "riskLevel": "Nivel de risc",
    "commandPreview": "Previzualizare comandă",
    "noPendingApprovals": "Nu sunt necesare aprobări în așteptare."
  },
  "settings": {
    "title": "Setări de sistem",
    "language": "Limbă",
    "theme": "Temă",
    "logLevel": "Nivel de jurnalizare",
    "resetDefaults": "Resetare la valorile implicite"
  },
  "approval": {
    "prompt": {
      "hint": "Folosiți comenzile interactive, răspundeți cu numărul opțiunii sau descrieți decizia dumneavoastră în cuvintele proprii.",
      "clarificationNeeded": "Nu am putut determina decizia dumneavoastră cu certitudine. Vă rugăm să selectați un număr de opțiune sau să apăsați unul dintre butoane."
    },
    "choices": {
      "header": "Alegeți cum să gestionați această acțiune:",
      "once": "Rulează o dată",
      "session": "Această sesiune",
      "always": "Permiteți întotdeauna",
      "defer": "Amână / Pauză",
      "deny": "Refuzați",
      "other": "Ajustare / Personalizat",
      "descriptions": {
        "once": "Permiteți doar această execuție",
        "session": "Rețineți pentru sesiunea curentă",
        "always": "Rețineți permanent pentru acest tool/pattern",
        "defer": "Pune execuția în pauză fără a bloca sau anula",
        "deny": "Blochează execuția imediat",
        "other": "Furnizați directive de ghidare sau parametri modificați"
      }
    },
    "receipt": {
      "approved": "Aprobat {ref} ({choice}).",
      "denied": "Refuzată aprobarea {ref}.",
      "notFound": "Nu a fost găsită nicio aprobare în așteptare pentru {ref}.",
      "resolvedApprovedElsewhere": "Rezolvat în altă parte: aprobarea {ref} a fost aprobată pe o altă suprafață. Nu este necesară nicio acțiune aici.",
      "resolvedDeniedElsewhere": "Rezolvat în altă parte: aprobarea {ref} a fost refuzată pe o altă suprafață. Nu este necesară nicio acțiune aici."
    },
    "bulk": {
      "approvedAll": "Aprobate toate {count} aprobările ({choice}).",
      "deniedAll": "Refuzate {count} aprobări.",
      "approvedPartial": "Aprobate {resolved} din {total} aprobări ({choice}).",
      "deniedPartial": "Refuzate {resolved} din {total} aprobări.",
      "notFound": "Nu a fost găsită nicio aprobare în așteptare pentru toate."
    },
    "other": {
      "armed": "Descrieți răspunsul dumneavoastră pentru {count} aprobări în așteptare; următorul mesaj va fi capturat ca context al deciziei.",
      "deniedWithReason": "Refuzate {count} aprobări. Răspunsul dumneavoastră a fost transmis agentului.",
      "referencedNotFound": "Nu a fost găsită nicio aprobare în așteptare pentru aprobările menționate."
    }
  },
  "connections": {
    "title": "Subsistem de Conectare Universal",
    "connectedSuccess": "Conectare la **{target}** realizată cu succes!",
    "disconnectedSuccess": "Deconectat de la **{target}**. Secretele locale au fost eliminate.",
    "alreadyConnected": "Ținta **{target}** este deja conectată (stare: `connected`).",
    "notConnected": "Nu sunteți conectat la '{target}'.",
    "unrecognizedTarget": "Ținta '{target}' nu este recunoscută.",
    "rateLimitExceeded": "Limita de rată a fost depășită: Puteți executa cel mult 10 comenzi de conectare pe minut. Vă rugăm să așteptați.",
    "apiKeyPrompt": "Pentru a vă conecta la **{target}**, furnizați {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Pentru a vă conecta la **{target}**, specificați calea directorului local:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Pentru a finaliza autorizarea dispozitivului pentru **{target}**:\n1. Deschideți: {url}\n2. Introduceți codul de asociere: `{code}`",
    "catalogTitle": "Catalog de Conectări Disponibile",
    "noActiveConnections": "Nu au fost găsite conexiuni active.\n\n• Conectați o integrare: `/connect <target>`\n• Vizualizați catalogul disponibil: `/connections catalog`",
    "usageConnect": "**Utilizarea comenzii Connect:**\n`/connect <target> [credential]`\n\n**Exemple:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nUtilizați `/connections catalog` pentru a vedea toate țintele disponibile.",
    "usageDisconnect": "Utilizare: `/disconnect <target>`\nExemplu: `/disconnect stripe`",
    "handshakeInProgress": "Un handshake de conectare este deja în curs pentru această țintă.",
    "pathVerificationFailed": "❌ Verificarea căii a eșuat pentru **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Ping-ul de verificare a eșuat pentru **{target}**: {details}",
    "oauthClickLink": "🔗 **Conectare {target}:**\nFaceți clic pe linkul de mai jos pentru a autoriza Zavorth:\n[Autorizați {target}]({url})",
    "oauthEnded": "⚠️ Autorizarea OAuth s-a încheiat pentru **{target}**: {details}",
    "activeConnectionsHeader": "**Conexiunile dvs. active ({count}):**",
    "catalogEmpty": "Nu există ținte disponibile în prezent în catalogul de conectări.",
    "statusHeader": "**Starea de sănătate a conexiunilor:**",
    "statusEmpty": "Nu există conexiuni active pentru a raporta starea.",
    "guidanceLabel": "💡 **Îndrumare:**",
    "reconnectHint": "• Pentru a vă reconecta sau a actualiza acreditările: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Pentru deconectare: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Director local verificat la: `{path}`",
    "credentialsVaultSuffix": "Acreditările au fost criptate și stocate în siguranță în seif.",
    "secretStoreFailed": "❌ Stocarea acreditărilor criptate pentru **{target}** a eșuat: {details}",
    "deviceCodeFlowInstructions": "🔑 **Conectare {target} (Flux cu cod de dispozitiv):**\n1. Deschideți linkul de autorizare: {url}\n2. Confirmați autorizarea în browserul dvs.\n3. Zavorth va finaliza handshake-ul automat.",
    "missingDeviceVerificationUrl": "Lipsește verificarea dispozitivului URL",
    "oauthConnectedSuccess": "✅ Conectat cu succes la **{target}** prin OAuth2!",
    "oauthExchangeFailed": "❌ Schimbul de token OAuth a eșuat pentru **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Nu s-a putut porni ascultătorul de callback OAuth: {details}",
    "oauthConfigActive": "Configurația OAuth pentru **{target}** este activă.",
    "catalogConnectHint": "Pentru a conecta orice țintă, tastează: `/connect <target>`",
    "statusLabel": "Stare",
    "healthLabel": "Sănătate",
    "authLabel": "Autentificare",
    "connectedAtLabel": "Conectat la",
    "disconnectServiceHint": "• Deconectează un serviciu: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Postura personalității a fost actualizată pentru {id}.",
    "memoryInspected": "Graficul de memorie pentru {id}: {count} intrări.",
    "memoryCleared": "Memoria a fost curățată pentru {id}.",
    "pipelineStarted": "Pipeline activat: {chain}.",
    "invalidSyntax": "Sintaxă invalidă. Format așteptat: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Personalitatea {id} nu a fost găsită în registru."
  },
  "commands": {
    "redeem": {
      "title": "Rascumpărarea cuponului",
      "missing_summary": "Lipsește codul de cupon.",
      "missing_code": "Vă rugăm să furnizați codul cuponului: /redeem <CODE>",
      "failed_title": "Răscumpărarea a eșuat",
      "success_title": "Cupon valorificat cu succes!",
      "permissions_granted": "Permisiuni acordate",
      "view_menu": "Vizualizare meniu nou",
      "usage_title": "Instrucțiuni de utilizare",
      "success": "Cuponul „{label}” a fost valorificat cu succes. Permisiunile au fost actualizate.",
      "failed": "Valorificarea eșuată: {reason}"
    }
  }
});

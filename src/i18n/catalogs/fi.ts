/**
 * Generated builtin catalog for "fi" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const fi: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth-kanavat",
    "envReadiness": "Ympäristön valmius (tokenit läsnä, arvot piilotettu):",
    "nextSteps": "Seuraavat:",
    "tokenEnvSet": "token-ympäristö asetettu",
    "notSet": "ei asetettu",
    "channelManifests": "Kykymanifestit (kanavatagillä):",
    "noChannelManifests": "Kanavatagitettyjä kykymanifesteja ei löytynyt.",
    "tagline": "Paikallisesti ensisijainen hallittu tekoälyagentin ajonaika",
    "usage": "Käyttö:",
    "usageHome": "tuotteen etusivu (offline)",
    "usageCapability": "suorita ominaisuus",
    "usageCode": "avaa Code TUI",
    "usageHelp": "tämä näyttö",
    "usageVersion": "tulosta versio",
    "quickStart": "Pika-aloitus:",
    "qsDoctor": "diagnostoi terminaalin valmius",
    "qsSetup": "märitä tarjoajat ja luottamus",
    "qsStart": "käynnistä hallittu ajonaika",
    "qsProviders": "tarjoajan tila",
    "qsHome": "lyhyt tila ja seuraava askel",
    "qsCapabilities": "komentoluettelo kokonaisuudessaan",
    "codeTui": "Koodi-TUI:",
    "codeShell": "koodauskuori (interaktiivinen)",
    "codeVersion": "Code TUI -versio",
    "commands": "Komennot:",
    "moreCount": "+{count} lisää",
    "more": "Lisää: zavorth capabilities",
    "panelHelp": "Zavorthin ohje"
  },
  "common": {
    "save": "Tallenna",
    "saving": "Tallennetaan...",
    "cancel": "Peruuta",
    "close": "Sulje",
    "confirm": "Vahvista",
    "delete": "Poista",
    "refresh": "Päivitä",
    "retry": "Yritä uudelleen",
    "search": "Hae...",
    "loading": "Ladataan...",
    "create": "Luo",
    "creating": "Luodaan...",
    "clear": "Tyhjennä",
    "enabled": "Käytössä",
    "disabled": "Ei käytössä",
    "active": "Aktiivinen",
    "inactive": "Ei aktiivinen",
    "status": "Tila",
    "actions": "Toiminnot",
    "details": "Yksityiskohdat",
    "error": "Virhe",
    "success": "Onnistui",
    "none": "Ei mitään"
  },
  "app": {
    "title": "Zavorth-työpöytä",
    "tagline": "Autonominen tekoälykehityspaketti",
    "files": "Tiedostot",
    "approvals": "Hyväksynnät",
    "memory": "Mnemos-muisti",
    "plugins": "Lisäosat",
    "channels": "Kanavat",
    "settings": "Asetukset",
    "workboard": "Kanban-matriisi",
    "automations": "Automaatiot",
    "analytics": "Analytiikka",
    "chat": "Keskustelu"
  },
  "chat": {
    "placeholder": "Kysy Zavorth:ltä mitä tahansa tai anna koodaustehtävä...",
    "send": "Lähetä",
    "stop": "Pysäytä",
    "clearHistory": "Tyhjennä historia",
    "emptyState": "Ei vielä viestejä. Lähetä kehote aloittaaksesi.",
    "tokens": "tokenia",
    "thinking": "Ajattelen...",
    "errorOccurred": "Vastausta luotaessa tapahtui virhe."
  },
  "channels": {
    "title": "Monikanavainen yhdyskäytävä",
    "description": "Määritä ja valvo ulkoisten viestintäalustojen siltoja.",
    "primaryChannel": "Ensisijainen kanava",
    "telegram": "Telegram-yhdyskäytävä",
    "discord": "Discord-yhdyskäytävä",
    "slack": "Slack-yhdyskäytävä",
    "whatsapp": "WhatsApp-yhdyskäytävä",
    "web": "Web-konsoli",
    "notConfigured": "Ei määritetty",
    "connected": "Yhdistetty",
    "disconnected": "Yhteys katkaistu"
  },
  "providers": {
    "title": "LLM-mallireititin",
    "description": "Määritä ensisijaiset tekoälytarjoajat, API-tunnukset ja varareititys.",
    "primaryProvider": "Ensisijainen tarjoaja",
    "primaryModel": "Ensisijainen malli",
    "fallbackModel": "Varamalli",
    "apiKey": "API-avain",
    "saveRoute": "Tallenna reitti",
    "savedSuccessfully": "Tekoälyreitti tallennettu onnistuneesti.",
    "saveFailed": "Tekoälyreittimäärityksen tallentaminen epäonnistui.",
    "interview": {
      "choices": {
        "title": "Käytettävissä olevat toiminnot:"
      },
      "unreachable": {
        "title": "Tarjoajan päätepiste ei ole tavoitettavissa",
        "desc": "Määritettyä base-URL:ää ei voitu tavoittaa verkossa. Tarkista isäntä, portti tai verkkoyhteys.",
        "choice": {
          "fix_base_url": "Päivitä base-URL tai hostname/port",
          "retry_reachability": "Yritä yhteyttä uudelleen",
          "delegate_agent_reachability": "Pyydä Zavorth Agentia diagnosoimaan ja määrittämään"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL-kättely epäonnistui",
        "desc": "SSL/TLS-varmenteen vahvistus epäonnistui tai päätepiste tarjoaa puhdasta HTTP:ää HTTPS URL:llä.",
        "choice": {
          "switch_to_http": "Vaihda protokolla puhtaaseen HTTP:ään",
          "allow_self_signed": "Hyväksy tämän tarjoajan itseallekirjoitetut self-signed TLS-varmenteet",
          "delegate_agent_tls": "Pyydä Zavorth Agentia määrittämään TLS-parametrit"
        }
      },
      "authRejected": {
        "title": "Todennus hylätty (HTTP 401)",
        "desc": "Tarjoaja hylkäsi pyynnön tunnukset. API-avain puuttuu, on virheellinen tai vaatii mukautetun valtuutusotsikon muodon.",
        "choice": {
          "update_api_key": "Anna tai päivitä API-avain",
          "custom_auth_header": "Muuta valtuutusotsikon muotoa",
          "disable_auth": "Käytä todentamatonta tilaa (paikallinen / ei API-avainta)"
        }
      },
      "forbidden": {
        "title": "Pääsy kielletty (HTTP 403)",
        "desc": "Palvelin vastaanotti pyynnön mutta kielsi valtuutuksen. Tämä voi johtua riittämättömistä API-creditseistä, puuttuvista organisaatiootsikoista tai IP-rajoituksista.",
        "choice": {
          "set_org_header": "Lisää organisaatio- tai projektiotsikko",
          "update_api_key_forbidden": "Käytä toista API-avainta, jolla on laajemmat oikeudet",
          "delegate_agent_forbidden": "Pyydä Zavorth Agentia tutkimaan API-oikeudet"
        }
      },
      "nonJson": {
        "title": "Vastaanotettiin ei-JSON-vastaus",
        "desc": "Palupiste palautti HTML tai pelkkää tekstiä JSON:n sijaan. Perus-URL voi osoittaa verkkopaneeliin API-juuren sijaan.",
        "choice": {
          "adjust_base_path": "Muokkaa perus-URL API-polkua",
          "switch_to_stdio": "Vaihda command-line stdio-prosessiprotokollaan",
          "delegate_agent_nonjson": "Pyydä Zavorth Agentia laatimaan mukautettu sovitin"
        }
      },
      "noModelListing": {
        "title": "Mallien löytäminen epäonnistui (ei lueteltuja malleja)",
        "desc": "Päätepiste ei tarjoa vakiolaista /v1/models-päätepistettä tai palautti tyhjän mallilistan.",
        "choice": {
          "custom_models_endpoint": "Määritä vaihtoehtoinen mallien löytämisen päätepistepolku",
          "manual_model_ids": "Syötä mallitunnukset manuaalisesti",
          "test_direct_chat_model": "Testaa suoraa keskustelua tietyllä mallitunnuksella",
          "delegate_agent_models": "Pyydä Zavorth Agentia tutkimaan käytettävissä olevat mallit"
        }
      },
      "unexpectedEnvelope": {
        "title": "Odottamaton pyyntö/vastaus-kuori",
        "desc": "Päätepiste vastasi muodossa JSON, mutta vastauksen skeema ei vastaa vakiolaista OpenAI-yhteensopivaa siirtomuotoa.",
        "choice": {
          "declarative_wire_mapping": "Määritä deklaratiivinen kenttien määritys (Wire Schema Compiler)",
          "switch_known_protocol": "Vaihda tunnettuun natiiviprotokollasovittimeen",
          "delegate_agent_envelope": "Pyydä Zavorth Agentia laatimaan mukautettu sovitin (Ovi 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Pysyvä muisti",
    "description": "Kontekstifactit, semanttinen vektorimuistutus ja cross-session tietovarasto.",
    "searchFacts": "Hae muistettuja faktoja...",
    "recall": "Muista tieto",
    "forget": "Unohda fakta",
    "totalFacts": "Faktoja yhteensä",
    "noFactsRecorded": "Muistifaktoja ei ole vielä tallennettu."
  },
  "kanban": {
    "title": "Swarm Kanban-matriisi",
    "description": "Tehtävien DAG eteneminen reaaliajassa, työntekijämääräykset ja korjaustilat.",
    "backlog": "Tehtävälista",
    "inProgress": "Kesken",
    "review": "Katselmointi",
    "autoRepairLane": "Automaattikorjaus",
    "done": "Valmis",
    "createTask": "Uusi tehtävä",
    "taskTitle": "Tehtävän otsikko",
    "priority": "Prioriteetti"
  },
  "autoRepair": {
    "title": "Suljettu silmukan automaattinen korjaus",
    "description": "Autonominen diagnostiikka, korjaustiedostojen luonti, testien validointi ja palautuminen peruuttamalla.",
    "resolvingFailure": "Ratkaistaan tapaturmaa...",
    "patchApplied": "Kirurginen korjaus sovellettu.",
    "testsPassing": "Vahvistustestit läpäisty.",
    "rollbackRecovered": "Kirurginen peruutus palautettu turvallisesti.",
    "incidentHistory": "Tapaturmahistoria"
  },
  "codeGraph": {
    "title": "AST-koodikantagraafi",
    "description": "Symbolimäärittelyt, cross-file-kutsujen riippuvuudet ja vaikutusanalyysi.",
    "symbolsIndexed": "Indeksoidut symbolit",
    "callGraph": "Kutsukaavio",
    "impactAnalysis": "Vaikutusanalyysi",
    "callerDependencies": "Kutsujen riippuvuudet"
  },
  "diffReview": {
    "title": "Spekulatiivinen diff-katselmointi",
    "description": "Sitoumusta edeltävä riskiarviointi, sopimussuojaus ja tietoturvaauditointi.",
    "riskRating": "Riskiarvio",
    "securityAudit": "Tietoturvaauditointi",
    "secretCheck": "Salaisuuksien vuodon tarkistus",
    "breakingChanges": "Rikkovien sopimusten tarkistus",
    "approved": "Hyväksytty",
    "rejected": "Hylätty"
  },
  "approvals": {
    "title": "Suorituksen turvallisuusportti",
    "description": "Tarkista ja hyväksy arkaluontoiset työkalukutsut, tiedostokirjoitukset ja komentorivin suoritukset.",
    "pendingApprovals": "Odottavat hyväksynnät",
    "approve": "Hyväksy",
    "reject": "Hylkää",
    "riskLevel": "Riskitaso",
    "commandPreview": "Komentoesikatselu",
    "noPendingApprovals": "Ei odottavia hyväksyntöjä."
  },
  "settings": {
    "title": "Järjestelmäasetukset",
    "language": "Kieli",
    "theme": "Teema",
    "logLevel": "Lokitaso",
    "resetDefaults": "Palauta oletusarvot"
  },
  "approval": {
    "prompt": {
      "hint": "Käytä interaktiivisia säätimiä, vastaa vaihtoehdon numerolla tai kuvaile päätöksesi omin sanoin.",
      "clarificationNeeded": "En pystynyt selvittämään päätöstäsi varmuudella. Valitse vaihtoehdon numero tai napsauta yhtä painikkeista.",
      "entry": "{ordinal}[{risk}] {label} — viite {ref}"
    },
    "choices": {
      "header": "Valitse, miten tämä toiminto käsitellään:",
      "once": "Suorita kerran",
      "session": "Tämä istunto",
      "always": "Salli aina",
      "defer": "Siirrä / Keskeytä",
      "deny": "Kiellä",
      "other": "Muokkaa / Mukauta",
      "descriptions": {
        "once": "Salli vain tämä suoritus",
        "session": "Muista nykyisen istunnon ajan",
        "always": "Muista pysyvästi tälle tool/pattern",
        "defer": "Keskeytä suoritus estämättä tai peruuttamatta sitä",
        "deny": "Estä suoritus välittömästi",
        "other": "Anna ohjausdirektiivejä tai muokattuja parametreja"
      }
    },
    "receipt": {
      "approved": "Hyväksytty {ref} ({choice}).",
      "denied": "Hylätty hyväksyntä {ref}.",
      "notFound": "Odottavaa hyväksyntää ei löytynyt kohteelle {ref}.",
      "resolvedApprovedElsewhere": "Ratkaistu muualla: hyväksyntä {ref} hyväksyttiin toisella pinnalla. Tässä ei tarvita toimenpiteitä.",
      "resolvedDeniedElsewhere": "Ratkaistu muualla: hyväksyntä {ref} hylättiin toisella pinnalla. Tässä ei tarvita toimenpiteitä."
    },
    "bulk": {
      "approvedAll": "Hyväksyttiin kaikki {count} hyväksyntä(ä) ({choice}).",
      "deniedAll": "Hylättiin {count} hyväksyntä(ä).",
      "approvedPartial": "Hyväksyttiin {resolved} / {total} hyväksyntä(ä) ({choice}).",
      "deniedPartial": "Hylättiin {resolved} / {total} hyväksyntä(ä).",
      "notFound": "Odottavaa hyväksyntää ei löytynyt kaikille."
    },
    "other": {
      "armed": "Kuvaile vastauksesi {count} odottavalle hyväksynnälle; seuraava viestisi tallennetaan päätöksen kontekstiksi.",
      "deniedWithReason": "Hylättiin {count} hyväksyntä(ä). Vastauksesi välitettiin agentille.",
      "referencedNotFound": "Viitattuja hyväksyntöjä vastaavaa odottavaa hyväksyntää ei löytynyt."
    }
  },
  "connections": {
    "title": "Universaali yhteysalijärjestelmä",
    "connectedSuccess": "Yhdistetty kohteeseen **{target}** onnistuneesti!",
    "disconnectedSuccess": "Yhteys kohteeseen **{target}** katkaistu. Paikalliset salaisuudet poistettu.",
    "alreadyConnected": "Kohde **{target}** on jo yhdistetty (tila: `connected`).",
    "notConnected": "Ei yhteyttä kohteeseen '{target}'.",
    "unrecognizedTarget": "Kohdetta '{target}' ei tunnisteta.",
    "rateLimitExceeded": "Nopeusraja ylittyi: Voit suorittaa enintään 10 yhteyskomentoa minuutissa. Odota hetki.",
    "apiKeyPrompt": "Yhdistääksesi kohteen **{target}**, anna {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Yhdistääksesi kohteen **{target}**, määritä paikallisen hakemiston polku:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Viimeistelläksesi laitteiden todennuksen kohteelle **{target}**:\n1. Avaa: {url}\n2. Syötä parikoodi: `{code}`",
    "catalogTitle": "Saatavilla olevien yhteyksien luettelo",
    "noActiveConnections": "Aktiivisia yhteyksiä ei löytynyt.\n\n• Yhdistä integraatio: `/connect <target>`\n• Näytä saatavilla oleva luettelo: `/connections catalog`",
    "usageConnect": "**Yhdistyskomennon käyttö:**\n`/connect <target> [credential]`\n\n**Esimerkkejä:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nKäytä komentoa `/connections catalog` nähdäksesi kaikki saatavilla olevat kohteet.",
    "usageDisconnect": "Käyttö: `/disconnect <target>`\nEsimerkki: `/disconnect stripe`",
    "handshakeInProgress": "Yhteyden kättely on jo käynnissä tälle kohteelle.",
    "pathVerificationFailed": "❌ Polun vahvistus epäonnistui kohteelle **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Vahvistusping epäonnistui kohteelle **{target}**: {details}",
    "oauthClickLink": "🔗 **Yhdistä {target}:**\nNapsauta alla olevaa linkkiä todentaaksesi Zavorth:\n[Todenna {target}]({url})",
    "oauthEnded": "⚠️ OAuth-todennus päättyi kohteelle **{target}**: {details}",
    "activeConnectionsHeader": "**Aktiiviset yhteytesi ({count}):**",
    "catalogEmpty": "Yhteysluettelossa ei ole tällä hetkellä saatavilla kohteita.",
    "statusHeader": "**Yhteyden kuntotila:**",
    "statusEmpty": "Ei aktiivisia yhteyksiä, joiden tila voitaisiin raportoida.",
    "guidanceLabel": "💡 **Ohje:**",
    "reconnectHint": "• Yhdistääksesi uudelleen tai päivittääksesi tunnukset: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Katkaistaksesi yhteyden: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Paikallinen hakemisto vahvistettu osoitteessa: `{path}`",
    "credentialsVaultSuffix": "Tunnukset salattu ja tallennettu turvallisesti holviin.",
    "secretStoreFailed": "❌ Salattujen tunnusten tallennus epäonnistui kohteelle **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Yhdistä {target} (laitteen koodivirtaus):**\n1. Avaa todennuslinkki: {url}\n2. Vahvista todennus selaimessasi.\n3. Zavorth viimeistelee kättelyn automaattisesti.",
    "missingDeviceVerificationUrl": "Puuttuva laitteiden vahvistus URL",
    "oauthConnectedSuccess": "✅ Yhdistetty onnistuneesti kohteeseen **{target}** OAuth2:n kautta!",
    "oauthExchangeFailed": "❌ OAuth-tunnusten vaihto epäonnistui kohteelle **{target}**: {details}",
    "oauthListenerFailed": "⚠️ OAuth-palauttekuuntelijan käynnistys epäonnistui: {details}",
    "oauthConfigActive": "OAuth-määritys kohteelle **{target}** on aktiivinen.",
    "catalogConnectHint": "Yhdistääksesi minkä tahansa kohteen, kirjoita: `/connect <target>`",
    "statusLabel": "Tila",
    "healthLabel": "Kunto",
    "authLabel": "Todennus",
    "connectedAtLabel": "Yhdistetty",
    "disconnectServiceHint": "• Katkaise palvelun yhteys: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Personan asenne päivitetty kohteelle {id}.",
    "memoryInspected": "Muistigraafi kohteelle {id}: {count} merkintää.",
    "memoryCleared": "Muisti tyhjennetty kohteelta {id}.",
    "pipelineStarted": "Putki käytössä: {chain}.",
    "invalidSyntax": "Virheellinen syntaksi. Odotettu muoto: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Personaa {id} ei löytynyt rekisteristä."
  },
  "commands": {
    "redeem": {
      "title": "Kupongin lunastus",
      "missing_summary": "Kuponkikoodi puuttuu.",
      "missing_code": "Anna kuponkikoodi: /redeem <CODE>",
      "failed_title": "Lunastus epäonnistui",
      "success_title": "Kuponki lunastettu onnistuneesti!",
      "permissions_granted": "Luvat myönnetty",
      "view_menu": "Näytä uusi valikko",
      "usage_title": "Käyttöohjeet",
      "success": "Kuponki \"{label}\" lunastettu onnistuneesti. Käyttöoikeudet päivitetty.",
      "failed": "Lunastus epäonnistui: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Hyväksyntä tarvitaan: {subject}",
      "item": "Kohde #{ordinal} · {subject}",
      "ref": "Viite: {shortId}",
      "useButtons": "Käytä alla olevia painikkeita tai vastaa viestillä {approve} · {reject}.",
      "noButtons": "Tässä näkymässä ei ole napsautettavia painikkeita. Vastaa kirjoittamalla:",
      "listPending": "/perm — listaa odottavat hyväksynnät",
      "actions": {
        "approve": {
          "once": "✓ Hyväksy",
          "session": "✓ Hyväksy tämän istunnon ajaksi",
          "workspace": "✓ Hyväksy tämän työtilan osalta",
          "persistent": "✓ Hyväksy pysyvästi"
        },
        "reject": "✗ Hylkää"
      },
      "queueTitle": "Odottavat hyväksynnät ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Muutosta ei voitu soveltaa kohteeseen {path}. Jo kirjoitetut tiedostot palautettiin aiempaan sisältöönsä.",
        "change_id_not_found": "Muutoksen tunnusta ei löytynyt. Mitään ei palautettu.",
        "change_id_other_user": "Tämän muutoksen loi toinen valtuutettu käyttäjä, eikä sitä voida palauttaa tässä.",
        "changeset_applied": "Muutosjoukko sovellettiin {count} tiedostoon.",
        "changeset_failed": "Muutosjoukon soveltaminen ei onnistunut.",
        "file_changed": "Tiedosto {path} on muuttunut sen jälkeen, kun esikatselu luotiin. Luo uusi esikatselu, jotta vanhentunutta korjausta ei sovelleta.",
        "rollback_completed": "Palautus valmis: {count} tiedostoa palautettu.",
        "rollback_interrupted": "Palautus keskeytyi kohteessa {path}: {reason}. Jo käsitellyt tiedostot pysyvät palautettuina.",
        "validation_failed_again": "Validointi epäonnistui jälleen kohteelle {path}. Muutosta ei sovellettu."
      },
      "preview": {
        "build_failed": "Syvä käännösvalidointi epäonnistui: {reason}",
        "change_blocked": "Muutos estetty kohteelle {path}: {reason}",
        "changeset_validation_failed": "Validointi epäonnistui kohteelle {path}; esikatselua ei luotu.",
        "deep_validation_blocked": "Syvä validointi esti muutoksen kohteessa {path}.",
        "inform_goal": "Kuvaile tavoite, jonka haluat selfmodin saavuttavan.",
        "no_safe_files": "Tälle tavoitteelle ei löytynyt turvallisia muokattavia tiedostoja.",
        "no_registry": "Esikatselu tallennettu. Tämä suoritusympäristö ei sisällä keskitettyä hyväksyntärekisteriä, joten täällä ei ole päätettävää."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Varmuuskopio",
      "reset": "Nollaa tila"
    },
    "channels": {
      "description": "Yhdistetyt kanavat",
      "doctor": "Kanavadiagnostiikka",
      "gateway": "Kanavayhdyskäytävä",
      "message": "Lähetä kanavaviesti",
      "pair": "Parita kanava",
      "status": "Kanavan tila",
      "webhooks": "Kanavan webhookit"
    },
    "chat": {
      "description": "Keskustele agentin kanssa"
    },
    "config": {
      "description": "Kokoonpano",
      "locale": "Kieliasetukset",
      "rules": "Säännöt",
      "setup": "Ohjattu asennus",
      "skin": "Ulkoasu"
    },
    "daemon": {
      "deploy": "Ota daemon käyttöön",
      "description": "Daemonin elinkaari",
      "start": "Käynnistä daemon",
      "status": "Daemonin tila",
      "stop": "Pysäytä daemon"
    },
    "docs": {
      "description": "Dokumentaatio"
    },
    "doctor": {
      "description": "Järjestelmädiagnostiikka",
      "dns": "DNS-tarkistus",
      "explain": "Selitä tarkistus",
      "proxy": "Välityspalvelintarkistus"
    },
    "help": {
      "description": "Komentojen ohje"
    },
    "home": {
      "description": "Lyhyt tila ja seuraava vaihe"
    },
    "install": {
      "browse": "Selaa lisäosia",
      "description": "Asenna lisäosia",
      "packages": "Hallitse paketteja",
      "plugins": "Hallitse liitännäisiä",
      "skills": "Hallitse taitoja"
    },
    "memory": {
      "description": "Muistikerros",
      "search": "Etsi muistista"
    },
    "network": {
      "description": "Verkko",
      "nodes": "Verkon solmut",
      "satellite": "Satelliitti"
    },
    "security": {
      "description": "Turvallisuus",
      "pairing": "Paritus",
      "qr": "QR-koodit",
      "sandbox": "Hiekkalaatikko",
      "secrets": "Salaisuudet"
    },
    "tasks": {
      "board": "Tehtävätaulu",
      "cron": "Ajastetut tehtävät",
      "description": "Tehtävät ja automatisointi",
      "goals": "Tavoitteet",
      "swarm": "Rinnakkaistyö",
      "workflows": "Työnkulut"
    },
    "version": {
      "description": "Tuoteversio"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Etsi toiminto",
          "preview": "Esikatsele toimintoa"
        },
        "approvals": {
          "open": "Tarkista hyväksynnät"
        },
        "diff": {
          "open": "Avaa diffit"
        },
        "ide": {
          "open": "Avaa editorissa"
        },
        "providers": {
          "pick": "Valitse malli"
        },
        "sandbox": {
          "status": "Hiekkalaatikon tila"
        },
        "satellite": {
          "foundation": "Tarkista laiteperusta"
        },
        "swarm": {
          "cloud-pool": "Tarkista parven pilvipooli",
          "configure": "Määritä parven ajo",
          "plan": "Suunnittele rinnakkaistyö"
        },
        "voice": {
          "toggle": "Vaihda äänenherätys"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanavat",
        "config": "Kokoonpano",
        "core": "Yleiset",
        "operations": "Käyttö",
        "plugins": "Liitännäiset",
        "runtime": "Ajoaika",
        "security": "Turvallisuus",
        "system": "Järjestelmä"
      }
    },
    "panel": {
      "backupHint": "Suorita `zavorth backup create` luodaksesi varmuuskopion.",
      "channelsHint": "Suorita `zavorth channels <name> pair` parittaaksesi kanavan.",
      "channelsStatus": "Kanavaluettelo tarjoaa natiivi `zavorth channels` -polku.",
      "chatHint": "Suorita `zavorth chat` käynnistääksesi päätteen keskustelun.",
      "chatStatus": "Istunnon käynnistää agentin ajoaika.",
      "configHint": "Suorita `zavorth config setup` avataksesi ohjatun asennuksen.",
      "daemonHint": "Suorita `zavorth daemon start` käynnistääksesi 24/7-ajon.",
      "daemonStatus": "Daemonin elinkaaren tarjoaa natiivi `zavorth daemon` -polku.",
      "docsHint": "Dokumentaation luonnista vastaa docs-palvelu.",
      "doctorHint": "Suorita `zavorth doctor` terveys-, verkko- ja tietokantatarkistuksiin.",
      "doctorStatus": "Täyden järjestelmädiagnostiikan tarjoaa natiivi `zavorth doctor` -polku.",
      "helpHint": "Suorita `zavorth <command>` tai paina / keskustelussa.",
      "installHint": "Suorita `zavorth install plugins` tai `zavorth install skills` hallitaksesi lisäosia.",
      "memoryHint": "Muistin haun ja tarkastelun hoitaa mnemos-palvelu.",
      "networkHint": "Verkon solmuja, satelliitteja ja DNS:ää tarkastellaan täällä.",
      "securityHint": "Suorita `zavorth secrets` tai `zavorth sandbox` nähdäksesi tilan.",
      "securityStatus": "Holvin ja hiekkalaatikon tilan tarjoavat natiivit turvallisuuspolut.",
      "tasksHint": "Tehtätauluja, työnkulkuja, tavoitteita ja cron hallitaan täällä.",
      "versionHint": "Suorita `zavorth doctor` saadaksesi täyden diagnostiikan.",
      "versionStatus": "Tuoteversion ilmoittaa natiivi `zavorth --version` -polku."
    },
    "shell": {
      "dailyHint": "Enter lähettää. Shift+Enter lisää rivin. / avaa komennot. v vaihtaa äänen.",
      "multilineHint": "Shift+Enter uudelle riville",
      "opsHint": "Tab vaihtaa osioita. a hyväksyy. r hylkää. d lykkää. Ctrl+C keskeyttää turvallisesti.",
      "placeholder": "Kysy Zavorthilta",
      "section": {
        "approvals": "Hyväksynnät",
        "channels": "Kanavat",
        "chat": "Keskustelu",
        "diffs": "Diffit",
        "logs": "Lokit",
        "memory": "Muisti",
        "providers": "Palveluntarjoajat",
        "sandbox": "Hiekkalaatikko",
        "tasks": "Tehtävät",
        "voice": "Ääni"
      }
    }
  }
});

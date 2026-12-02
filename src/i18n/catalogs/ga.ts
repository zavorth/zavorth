/**
 * Generated builtin catalog for "ga" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const ga: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Cainéil Zavorth",
    "envReadiness": "Réidhteacht na timpeallachta (tóicíní i láthair, luachanna folaithe):",
    "nextSteps": "Ar aghaidh:",
    "tokenEnvSet": "tóicín timpeallachta socraithe",
    "notSet": "gan socrú",
    "channelManifests": "Manifiistí cumas (le clib cainéil):",
    "noChannelManifests": "Níor aimsíodh manifiistí cumas le clib cainéil.",
    "tagline": "Amshul bainisteoireachta AI go háitiúil ar dtús",
    "usage": "Úsáid:",
    "usageHome": "baile an táirge (as líne)",
    "usageCapability": "rith cumas",
    "usageCode": "oscail Code TUI",
    "usageHelp": "an scáileán seo",
    "usageVersion": "priontáil leagan",
    "quickStart": "Tosach tapa:",
    "qsDoctor": "dátheangail réidhteacht na teirminéile",
    "qsSetup": "cumraigh soláthraithe agus muinín",
    "qsStart": "tosaigh an t-amshul bainisteoireachta",
    "qsProviders": "stádas an tsoláthraithe",
    "qsHome": "stádas gairid agus an chéad chéim eile",
    "qsCapabilities": "liosta iomlán na n-orduithe",
    "codeTui": "TUI cód:",
    "codeShell": "blaosc chódaithe (idirghníomhach)",
    "codeVersion": "leagan Code TUI",
    "commands": "Orduithe:",
    "moreCount": "+{count} eile",
    "more": "Tuilleadh: zavorth capabilities",
    "panelHelp": "Cabhair Zavorth"
  },
  "common": {
    "save": "Sábháil",
    "saving": "Á shábháil...",
    "cancel": "Cealaigh",
    "close": "Dún",
    "confirm": "Deimhnigh",
    "delete": "Scrios",
    "refresh": "Athnuaigh",
    "retry": "Bain triail eile as",
    "search": "Cuardaigh...",
    "loading": "Á lódáil...",
    "create": "Cruthaigh",
    "creating": "Á chruthú...",
    "clear": "Glan",
    "enabled": "Cumasaithe",
    "disabled": "Díchumasaithe",
    "active": "Gníomhach",
    "inactive": "Neamhghníomhach",
    "status": "Stádas",
    "actions": "Gníomhartha",
    "details": "Sonraí",
    "error": "Earráid",
    "success": "Rath",
    "none": "Dada"
  },
  "app": {
    "title": "Zavorth Deisce",
    "tagline": "Sraith Forbartha AI Uathrialach",
    "chat": "Comhrá",
    "files": "Comhaid",
    "approvals": "Ceaduithe",
    "memory": "Cuimhne Mnemos",
    "plugins": "Breiseáin",
    "channels": "Cainéil",
    "settings": "Socruithe",
    "workboard": "Maitrís Kanban",
    "automations": "Uathoibrithe",
    "analytics": "Anailísíocht"
  },
  "chat": {
    "placeholder": "Fiafraigh aon rud de Zavorth nó tabhair misean códaithe dó...",
    "send": "Seol",
    "clearHistory": "Glan an Stair",
    "emptyState": "Níl aon theachtaireacht fós. Seol leid chun tosú.",
    "tokens": "comharthaí",
    "thinking": "Ag smaoineamh...",
    "errorOccurred": "Tharla earráid agus an freagra á ghiniúint.",
    "stop": "Stad"
  },
  "channels": {
    "title": "Geata Ilchainéil",
    "description": "Cumraigh agus monatóireacht a dhéanamh ar dhroichid ardán teachtaireachtaí seachtracha.",
    "primaryChannel": "Príomhchainéal",
    "telegram": "Geata Telegram",
    "discord": "Geata Discord",
    "slack": "Geata Slack",
    "whatsapp": "Geata WhatsApp",
    "web": "Consól Gréasáin",
    "notConfigured": "Gan Chumrú",
    "connected": "Nasctha",
    "disconnected": "Dínasctha"
  },
  "providers": {
    "title": "Ródair Samhla LLM",
    "description": "Cumraigh soláthraithe AI príomhúla, dintiúir API, agus ródú cúltaca.",
    "primaryProvider": "Soláthraí Príomhúil",
    "primaryModel": "Samhail Phríomhúil",
    "fallbackModel": "Samhail Chúltaca",
    "apiKey": "Eochair API",
    "saveRoute": "Sábháil an Bealach",
    "savedSuccessfully": "Sábháladh bealach an AI go rathúil.",
    "saveFailed": "Theip ar shábháil chumraíocht bealach an AI.",
    "interview": {
      "choices": {
        "title": "Gníomhartha atá ar Fáil:"
      },
      "unreachable": {
        "title": "Ní féidir Críochphointe an tSoláthraí a Bhaint Amach",
        "desc": "Níorbh fhéidir an bun-URL sonraithe a bhaint amach thar an líonra. Deimhnigh an t-óstach, an port, nó an nascacht líonra le do thoil.",
        "choice": {
          "fix_base_url": "Nuashonraigh bun-URL nó hostname/port",
          "retry_reachability": "Bain triail eile as an nasc",
          "delegate_agent_reachability": "Iarr ar Zavorth Agent diagnóisiú agus cumrú a dhéanamh"
        }
      },
      "tlsFailure": {
        "title": "Teip ar Lámháithniú TLS / SSL",
        "desc": "Theip ar fhíorú teastais SSL/TLS nó tá an críochphointe ag freastal ar HTTP simplí ar URL HTTPS.",
        "choice": {
          "switch_to_http": "Athraigh an prótacal go HTTP simplí",
          "allow_self_signed": "Glac le teastais self-signed TLS don tsoláthraí seo",
          "delegate_agent_tls": "Iarr ar Zavorth Agent paraiméadair TLS a chumrú"
        }
      },
      "authRejected": {
        "title": "Fianú Diúltaithe (HTTP 401)",
        "desc": "Dhiúltaigh an soláthraí dintiúir an iarratais. Tá an eochair API ar iarraidh, neamhbhailí, nó tá formáid cheanntáisc údaraithe shaincheaptha de dhíth uirthi.",
        "choice": {
          "update_api_key": "Cuir eochair API ar fáil nó nuashonraigh í",
          "custom_auth_header": "Athraigh formáid an cheanntáisce údaraithe",
          "disable_auth": "Bain úsáid as mód gan fhianú (Áitiúil / Gan eochair API)"
        }
      },
      "forbidden": {
        "title": "Rochtain Coiscthe (HTTP 403)",
        "desc": "Fuair an freastalaí an t-iarratas ach dhiúltaigh sé an t-údarú. D'fhéadfadh sé seo a léiriú nach bhfuil go leor creidmheasanna API ann, go bhfuil ceanntásca eagraíochta ar iarraidh, nó go bhfuil srianta IP i bhfeidhm.",
        "choice": {
          "set_org_header": "Cuir ceanntásc eagraíochta nó tionscadail leis",
          "update_api_key_forbidden": "Bain úsáid as eochair API eile le ceadanna ardaithe",
          "delegate_agent_forbidden": "Iarr ar Zavorth Agent ceadanna API a fhiosrú"
        }
      },
      "nonJson": {
        "title": "Freagra Neamh-JSON Faighte",
        "desc": "D'fhill an críochphointe HTML nó gnáth-théacs in ionad JSON. D'fhéadfadh an URL bunúsach a bheith dírithe ar dheais ghréasáin in ionad fréimh an API.",
        "choice": {
          "adjust_base_path": "Coigeartaigh cosán API an URL bhunúsaigh",
          "switch_to_stdio": "Aistrigh go prótacal próisis stdio command-line",
          "delegate_agent_nonjson": "Iarr ar Zavorth Agent oiriúntóir saincheaptha a scríobh"
        }
      },
      "noModelListing": {
        "title": "Theip ar Fhionnachtain Múnlaí (Gan Múnlaí Liostaithe)",
        "desc": "Ní nochtaíonn an críochphointe críochphointe caighdeánach /v1/models ná d'fhill sé liosta folamh múnlaí.",
        "choice": {
          "custom_models_endpoint": "Sonraigh cosán malartach críochphointe fionnachtana múnlaí",
          "manual_model_ids": "Cuir aitheantas(aitheantas) múnla isteach de láimh",
          "test_direct_chat_model": "Tástáil comhrá díreach le haitheantas múnla ar leith",
          "delegate_agent_models": "Iarr ar Zavorth Agent taighde a dhéanamh ar mhúnlaí atá ar fáil"
        }
      },
      "unexpectedEnvelope": {
        "title": "Clúdach Iarratais/Freagartha Gan Choinne",
        "desc": "D'fhreagair an críochphointe le JSON, ach ní mheaitseálann scéimre an fhreagartha an bhformáid sreinge atá comhoiriúnach le OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Cumraigh mapáil réimse dhearbhaitheach (Tiomsaitheoir Scéimre Sreinge)",
          "switch_known_protocol": "Aistrigh go dtí oiriúntóir prótacail dhúchais aitheanta",
          "delegate_agent_envelope": "Iarr ar Zavorth Agent oiriúntóir saincheaptha a scríobh (Doras 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Cuimhne Sheasmhach Mnemos",
    "description": "Fíricí comhthéacs, meabhairghairm veicteoireach shéimeantach, agus stóráil eolais cross-session.",
    "searchFacts": "Cuardaigh fíricí meabhracha...",
    "recall": "Meabhairghairm Eolais",
    "forget": "Déan Dearmad ar Fhíric",
    "totalFacts": "Iomlán na bhFíricí",
    "noFactsRecorded": "Níor taifeadadh aon fhíric cuimhne go fóil."
  },
  "kanban": {
    "title": "Maitrís Kanban an tSaithithe",
    "description": "Dul chun cinn tascanna DAG i bhfíor-am, sannta oibrithe, agus stáit deisithe.",
    "backlog": "Cúlwaité",
    "inProgress": "Ar siúl",
    "review": "Athbhreithniú",
    "autoRepairLane": "Féin-dheisiú",
    "done": "Déanta",
    "createTask": "Tasc nua",
    "taskTitle": "Teideal an tasc",
    "priority": "Tosaíocht"
  },
  "autoRepair": {
    "title": "Féin-Dheisiú Lúabe Dúnta",
    "description": "Diagnóis uathrialaitheach, ginte paiste, bailíochtú tástála, agus aisghabháil cúlscortha.",
    "resolvingFailure": "Teip teagmhais á réiteach...",
    "patchApplied": "Paiste máinliachta curtha i bhfeidhm.",
    "testsPassing": "Tástálacha fíoraithe ag rith go rathúil.",
    "rollbackRecovered": "Cúlscor máinliachta aisléagtha go sábháilte.",
    "incidentHistory": "Stair Theagmhais"
  },
  "codeGraph": {
    "title": "Ggraf Cód Bhoinn AST",
    "description": "Sainmhínithe siombailí, spleáchais ghlaoiteoirí cross-file, agus anailís tionchair.",
    "symbolsIndexed": "Siombailí Innéacsaithe",
    "callGraph": "Graf Glaonna",
    "impactAnalysis": "Anailís Tionchair",
    "callerDependencies": "Spleáchais Ghlaoiteoirí"
  },
  "diffReview": {
    "title": "Athbhreithniú Difreálach Speacúil",
    "description": "Scórú riosca réamh-thiomanta, cosaint conarthaí, agus iniúchadh slándála.",
    "riskRating": "Rátáil Riosca",
    "securityAudit": "Iniúchadh Slándála",
    "secretCheck": "Seiceáil Sceithe Rúin",
    "breakingChanges": "Seiceáil Briseadh Conartha",
    "approved": "Ceadaithe",
    "rejected": "Diúltaithe"
  },
  "approvals": {
    "title": "Geata Sábháilteachta Forghníomhaithe",
    "description": "Athbhreithnigh agus ceaduigh glaonna uirlisí íogair, scríbhneoireacht chomhad, agus forghníomhú bhlaosc.",
    "pendingApprovals": "Ceaduithe ar Feitheamh",
    "approve": "Ceadaigh",
    "reject": "Diúltaigh",
    "riskLevel": "Leibhéal Riosca",
    "commandPreview": "Réamhamharc ar an Ordú",
    "noPendingApprovals": "Níl ceaduithe ar feitheamh riachtanach."
  },
  "settings": {
    "title": "Socruithe Córais",
    "language": "Teanga",
    "theme": "Téama",
    "logLevel": "Leibhéal Logála",
    "resetDefaults": "Athshocraigh go Réamhshocruithe"
  },
  "approval": {
    "prompt": {
      "hint": "Bain úsáid as na rialuithe idirghníomhacha, freagair le huimhir an rogha, nó déan cur síos ar do chinneadh i d'fhocail féin.",
      "clarificationNeeded": "Níorbh fhéidir liom do chinneadh a chinneadh go cinnte. Roghnaigh uimhir rogha nó cliceáil ar cheann de na cnaipí.",
      "entry": "{ordinal}[{risk}] {label} — tag. {ref}"
    },
    "choices": {
      "header": "Roghnaigh conas an gníomh seo a láimhseáil:",
      "once": "Rith uair amháin",
      "session": "An seisiún seo",
      "always": "Ceadaigh i gcónaí",
      "defer": "Iarchur / Sos",
      "deny": "Diúltaigh",
      "other": "Coigeartaigh / Saincheaptha",
      "descriptions": {
        "once": "Ceadaigh an fhorghníomhú seo amháin",
        "session": "Cuimhnigh don seisiún reatha é",
        "always": "Cuimhnigh go buan don tool/pattern seo é",
        "defer": "Cuir an fhorghníomhú ar sos gan é a chosc ná a chealú",
        "deny": "Cuir cosc ar an bhforghníomhú láithreach",
        "other": "Cuir treoracha stiúrtha nó paraiméadair athraithe ar fáil"
      }
    },
    "receipt": {
      "approved": "Ceadaithe {ref} ({choice}).",
      "denied": "Diúltaíodh ceadú {ref}.",
      "notFound": "Níor aimsíodh aon cheadú ar feitheamh do {ref}.",
      "resolvedApprovedElsewhere": "Réitithe in áit eile: ceadáodh an ceadú {ref} ar dromchla eile. Ní gá aon ghníomh anseo.",
      "resolvedDeniedElsewhere": "Réitithe in áit eile: diúltaíodh an ceadú {ref} ar dromchla eile. Ní gá aon ghníomh anseo."
    },
    "bulk": {
      "approvedAll": "Ceadaithe na {count} ceadú(í) go léir ({choice}).",
      "deniedAll": "Diúltaíodh {count} ceadú(í).",
      "approvedPartial": "Ceadaithe {resolved} as {total} ceadú(í) ({choice}).",
      "deniedPartial": "Diúltaíodh {resolved} as {total} ceadú(í).",
      "notFound": "Níor aimsíodh aon cheadú ar feitheamh do gach ceann."
    },
    "other": {
      "armed": "Déan cur síos ar d'fhreagra do {count} ceadú(í) ar feitheamh; gabhtar do chéad teachtaireacht eile mar chomhthéacs an chinnidh.",
      "deniedWithReason": "Diúltaíodh {count} ceadú(í). Cuireadh d'fhreagra chuig an ghníomhaire.",
      "referencedNotFound": "Níor aimsíodh aon cheadú ar feitheamh do na ceaduithe dá dtagraítear."
    }
  },
  "connections": {
    "title": "Fochóras Ceangail Uilíoch",
    "connectedSuccess": "Ceangailte le **{target}** go rathúil!",
    "disconnectedSuccess": "Dícheangailte ó **{target}**. Rúin áitiúla glanta.",
    "alreadyConnected": "Tá an sprioc **{target}** ceangailte cheana féin (stádas: `connected`).",
    "notConnected": "Gan ceangal le '{target}'.",
    "unrecognizedTarget": "Ní aithnítear an sprioc '{target}'.",
    "rateLimitExceeded": "Srian rátais sáraithe: Is féidir leat 10 n-ordú ceangail ar a mhéid a fhorghníomhú in aghaidh an nóiméid. Fan, le do thoil.",
    "apiKeyPrompt": "Chun **{target}** a nascadh, tabhair do {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Chun **{target}** a nascadh, sonraigh conair an chomhadlann áitiúil:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Chun údarú feiste do **{target}** a chur i gcrích:\n1. Oscail: {url}\n2. Cuir isteach an cód péirála: `{code}`",
    "catalogTitle": "Catalog na gCeangal atá ar Fáil",
    "noActiveConnections": "Níor aimsíodh aon cheangail ghníomhacha.\n\n• Ceangail comhtháthú: `/connect <target>`\n• Féach ar an gcatalog atá ar fáil: `/connections catalog`",
    "usageConnect": "**Úsáid an Ordaithe Ceangail:**\n`/connect <target> [credential]`\n\n**Samplaí:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nBain úsáid as `/connections catalog` chun gach sprioc atá ar fáil a fheiceáil.",
    "usageDisconnect": "Úsáid: `/disconnect <target>`\nSampla: `/disconnect stripe`",
    "handshakeInProgress": "Tá lámhshuathadh ceangail ar siúl cheana féin don sprioc seo.",
    "pathVerificationFailed": "❌ Theip ar fhíorú na conaire do **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Theip ar an gping fíoraithe do **{target}**: {details}",
    "oauthClickLink": "🔗 **Ceangail {target}:**\nCliceáil an nasc thíos chun Zavorth a údarú:\n[Údaraigh {target}]({url})",
    "oauthEnded": "⚠️ Chríochnaigh údarú OAuth do **{target}**: {details}",
    "activeConnectionsHeader": "**Do Cheangail Ghníomhacha ({count}):**",
    "catalogEmpty": "Níl aon spriocanna ar fáil faoi láthair sa chatalog ceangail.",
    "statusHeader": "**Stádas Sláinte an Cheangail:**",
    "statusEmpty": "Níl aon cheangail ghníomhacha ann chun stádas a thuairisciú.",
    "guidanceLabel": "💡 **Treoir:**",
    "reconnectHint": "• Chun athcheangal nó dintiúir a uasghrádú: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Chun dícheangal: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Comhadlann áitiúil fíoraithe ag: `{path}`",
    "credentialsVaultSuffix": "Dintiúir criptithe agus stóráilte go slán sa vault.",
    "secretStoreFailed": "❌ Theip ar dhintiúir criptithe a stóráil do **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Ceangail {target} (Sreabhadh Cód Feiste):**\n1. Oscail an nasc údaraithe: {url}\n2. Deimhnigh an t-údarú i do bhrabhsálaí.\n3. Comhlánóidh Zavorth an lámhshuathadh go huathoibríoch.",
    "missingDeviceVerificationUrl": "URL fíoraithe feiste URL ar iarraidh",
    "oauthConnectedSuccess": "✅ Ceangailte go rathúil le **{target}** trí OAuth2!",
    "oauthExchangeFailed": "❌ Theip ar mhalartú comhartha OAuth do **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Theip ar thosú éisteora aisghlaoite OAuth: {details}",
    "oauthConfigActive": "Tá cumraitheacht OAuth do **{target}** gníomhach.",
    "catalogConnectHint": "Chun aon sprioc a nascadh, clóscríobh: `/connect <target>`",
    "statusLabel": "Stádas",
    "healthLabel": "Sláinte",
    "authLabel": "Fíordheimhniú",
    "connectedAtLabel": "Ceangailte Ag",
    "disconnectServiceHint": "• Dícheangail seirbhís: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Nuashonraíodh staid pearsa do {id}.",
    "memoryInspected": "Graf cuimhne do {id}: {count} iontrálacha.",
    "memoryCleared": "Glanadh an chuimhne do {id}.",
    "pipelineStarted": "Píblíne gníomhachtaithe: {chain}.",
    "invalidSyntax": "Comhréir neamhbhailí. Formáid ionchais: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Níor aimsíodh an phearsa {id} sa chlár."
  },
  "commands": {
    "redeem": {
      "title": "Fuascailt Cúpóin",
      "missing_summary": "Cód cúpóin ar iarraidh.",
      "missing_code": "Tabhair an cód cúpóin le do thoil: /redeem <CODE>",
      "failed_title": "Theip ar an bhFuascailt",
      "success_title": "Fuascailt an Cúpóin rathúil!",
      "permissions_granted": "Ceadanna Deonta",
      "view_menu": "Amharc ar an Roghchlár Nua",
      "usage_title": "Treoracha Úsáide",
      "success": "D'fhuaiscil tú an cúpón \"{label}\" go rathúil. Nuashonraíodh na ceadanna.",
      "failed": "Theip ar an bhfuascailt: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Faomhadh riachtanach: {subject}",
      "item": "Mír #{ordinal} · {subject}",
      "ref": "Tag: {shortId}",
      "useButtons": "Bain úsáid as na cnaipí thíos, nó freagair le {approve} · {reject}.",
      "noButtons": "Níl aon chnaipí in-chliceáilte ag an dromchla seo. Freagair le:",
      "listPending": "/perm — liostaigh faomhuithe ar feitheamh",
      "actions": {
        "approve": {
          "once": "✓ Faomh",
          "session": "✓ Faomh don seisiún seo",
          "workspace": "✓ Faomh don spás oibre seo",
          "persistent": "✓ Faomh go buan"
        },
        "reject": "✗ Diúltaigh"
      },
      "queueTitle": "Faomhadh ar feitheamh ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Níorbh fhéidir an t-athrú a chur i bhfeidhm ar {path}. Cuireadh na comhaid a scríobhadh cheana ar ais chuig a n-ábhar roimhe seo.",
        "change_id_not_found": "Níor aimsíodh aitheantas an athraithe. Níor rolladh aon rud ar ais.",
        "change_id_other_user": "Chruthaigh úsáideoir údaraithe eile an t-athrú seo agus ní féidir é a rolladh ar ais anseo.",
        "changeset_applied": "Cuireadh an tacar athruithe i bhfeidhm ar fud {count} comhad.",
        "changeset_failed": "Níorbh fhéidir cur i bhfeidhm an tsocair athruithe a chríochnú.",
        "file_changed": "D’athraigh an comhad {path} ó gineadh an réamhamharc. Gin réamhamharc nua chun paiste stáile a chur i bhfeidhm a sheachaint.",
        "rollback_completed": "Rolladh ar ais críochnaithe: {count} comhad athchóirithe.",
        "rollback_interrupted": "Cuireadh isteach ar an rolladh ar ais ag {path}: {reason}. Fanann na comhaid a próiseáladh cheana athchóirithe.",
        "validation_failed_again": "Theip ar an mbailíochtú arís do {path}. Níor cuireadh an t-athrú i bhfeidhm."
      },
      "preview": {
        "build_failed": "Theip ar bhailíochtú domhain an tógála: {reason}",
        "change_blocked": "Athrú blocáilte do {path}: {reason}",
        "changeset_validation_failed": "Theip ar an mbailíochtú do {path}; níor gineadh an réamhamharc.",
        "deep_validation_blocked": "Chuir bailíochtú domhain bac ar an athrú do {path}.",
        "inform_goal": "Déan cur síos ar an sprioc atá uait don fhéin-mhodhnú.",
        "no_safe_files": "Níor aimsíodh aon chomhaid shábháilte le modhnú don sprioc seo.",
        "no_registry": "Taifeadadh an réamhamharc. Níl aon chlár ceadúnais lárnach ag an amshul seo, mar sin níl aon ní le cinneadh anseo."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Cúltaca",
      "reset": "Athshocraigh stádas"
    },
    "channels": {
      "description": "Bealaí nasctha",
      "doctor": "Diagnóisc bhealaí",
      "gateway": "Geata bealaí",
      "message": "Seol teachtaireacht bhealaí",
      "pair": "Péireáil bealaí",
      "status": "Stádas bealaí",
      "webhooks": "Bealaí-webhooks"
    },
    "chat": {
      "description": "Comhrá leis an ngníomhaire"
    },
    "config": {
      "description": "Cumraíocht",
      "locale": "Socruithe teanga",
      "rules": "Rialacha",
      "setup": "Socrú treorach",
      "skin": "Dealramh"
    },
    "daemon": {
      "deploy": "Imscar daemon",
      "description": "Saolré daemon",
      "start": "Tosaigh daemon",
      "status": "Stádas daemon",
      "stop": "Stop daemon"
    },
    "docs": {
      "description": "Doiciméadú"
    },
    "doctor": {
      "description": "Diagnóisc chórais",
      "dns": "Seiceáil DNS",
      "explain": "Mínigh seiceáil",
      "proxy": "Seiceáil seachfhreastalaí"
    },
    "help": {
      "description": "Cabhair orduithe"
    },
    "home": {
      "description": "Stádas gearr agus an chéad chéim eile"
    },
    "install": {
      "browse": "Brabhsáil breiseáin",
      "description": "Suiteáil breiseáin",
      "packages": "Bainistigh pacáistí",
      "plugins": "Bainistigh breiseáin",
      "skills": "Bainistigh scileanna"
    },
    "memory": {
      "description": "Sraith chuimhne",
      "search": "Cuardaigh sa chuimhne"
    },
    "network": {
      "description": "Líonra",
      "nodes": "Nóid mogha",
      "satellite": "Satailít"
    },
    "security": {
      "description": "Slándáil",
      "pairing": "Péireáil",
      "qr": "Cóid QR",
      "sandbox": "Bosca gainimh",
      "secrets": "Rúin"
    },
    "tasks": {
      "board": "Clár tascanna",
      "cron": "Tascanna sceidealta",
      "description": "Tascanna agus uathoibriú",
      "goals": "Spriocanna",
      "swarm": "Obair chomhthreomhar",
      "workflows": "Réimsí oibre"
    },
    "version": {
      "description": "Leagan táirge"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Aimsigh gníomh",
          "preview": "Réamhamharc gnímh"
        },
        "approvals": {
          "open": "Athbhreithnigh faomhadh"
        },
        "diff": {
          "open": "Oscail difríochtaí"
        },
        "ide": {
          "open": "Oscail san eagarthóir"
        },
        "providers": {
          "pick": "Roghnaigh samhail"
        },
        "sandbox": {
          "status": "Stádas bhosca gainimh"
        },
        "satellite": {
          "foundation": "Seiceáil bunús gléasanna"
        },
        "swarm": {
          "cloud-pool": "Seiceáil linn scamallóg swairm",
          "configure": "Cumraigh reathaí swairm",
          "plan": "pleanáil obair chomhthreomhar"
        },
        "voice": {
          "toggle": "Scoránaigh múscailt gutháin"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Bealaí",
        "config": "Cumraíocht",
        "core": "Bunúsach",
        "operations": "Oibríochtaí",
        "plugins": "Breiseáin",
        "runtime": "Rith-am",
        "security": "Slándáil",
        "system": "Córas"
      }
    },
    "panel": {
      "backupHint": "Rith `zavorth backup create` chun léarscáil a chruthú.",
      "channelsHint": "Rith `zavorth channels <name> pair` chun bealaí a phéireáil.",
      "channelsStatus": "Déantar fardalán na mbealaí a sholáthar trí an mbealach dúchasach `zavorth channels`.",
      "chatHint": "Rith `zavorth chat` chun comhrá teirminéal a thosú.",
      "chatStatus": "Tosaíonn an t-am comhrá idirghníomhach ag rith-am an ghníomhaire.",
      "configHint": "Rith `zavorth config setup` don treoraí treorach.",
      "daemonHint": "Rith `zavorth daemon start` chun rith-am 24/7 a thosú.",
      "daemonStatus": "Déantar saolré an daemon a sholáthar trí an mbealach dúchasach `zavorth daemon`.",
      "docsHint": "Déantar giniúint doiciméadú ag an tseirbhís docs.",
      "doctorHint": "Rith `zavorth doctor` le haghaidh seiceálacha sláinte, líonra agus bunachair sonraí.",
      "doctorStatus": "Déantar diagnóisc iomlán an chórais a sholáthar trí an mbealach dúchasach `zavorth doctor`.",
      "helpHint": "Rith `zavorth <command>` nó brúigh / sa chomhrá.",
      "installHint": "Rith `zavorth install plugins` nó `zavorth install skills` chun breiseáin a bhainistiú.",
      "memoryHint": "Déantar cuardach agus cigireacht na cuimhne ag an tseirbhís mnemos.",
      "networkHint": "Déantar nóid mogha, satailítí agus DNS a chigireacht anseo.",
      "securityHint": "Rith `zavorth secrets` nó `zavorth sandbox` le stádas beo.",
      "securityStatus": "Déantar stádas an taisce agus an bhosca gainimh a sholáthar trí bealaí slándála dúchasacha.",
      "tasksHint": "Bainistítear cláracha tascanna, réimsí oibre, spriocanna agus cron anseo.",
      "versionHint": "Rith `zavorth doctor` le diagnóisc iomlán an chórais.",
      "versionStatus": "Tuairiscítear leagan an táirge trí an mbealach dúchasach `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Seolann Enter. Cuireann Shift+Enter líne leis. Osclaíonn / orduithe. Scoránaíonn v an ghuth.",
      "multilineHint": "Shift+Enter le haghaidh líne nua",
      "opsHint": "Athraíonn Tab rannóga. A fhaomhnaíonn. R dhiúltaíonn. D moilleoidh. Cuireann Ctrl+C isteach go sábháilte.",
      "placeholder": "Fiafraigh Zavorth",
      "section": {
        "approvals": "Faomhadh",
        "channels": "Bealaí",
        "chat": "Comhrá",
        "diffs": "Difríochtaí",
        "logs": "Logaí",
        "memory": "Cuimhne",
        "providers": "Soláthraithe",
        "sandbox": "Bosca gainimh",
        "tasks": "Tascanna",
        "voice": "Guth"
      }
    }
  }
});

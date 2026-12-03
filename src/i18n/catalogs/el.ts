/**
 * Generated builtin catalog for "el" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const el: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Κανάλια Zavorth",
    "envReadiness": "Ετοιμότητα περιβάλλοντος (tokens παρόντα, τιμές κρυφές):",
    "nextSteps": "Επόμενα:",
    "tokenEnvSet": "token περιβάλλοντος ορισμένο",
    "notSet": "μη ορισμένο",
    "channelManifests": "Μανιφέστα δυνατοτήτων (με ετικέτα καναλιού):",
    "noChannelManifests": "Δεν βρέθηκαν μανιφέστα δυνατοτήτων με ετικέτα καναλιού.",
    "tagline": "Κυβερνομενό runtime AI πράκτορα με τοπική προτεραιότητα",
    "usage": "Χρήση:",
    "usageHome": "αρχική σελίδα προϊόντος (εκτός σύνδεσης)",
    "usageCapability": "εκτέλεση δυνατότητας",
    "usageCode": "άνοιγμα Code TUI",
    "usageHelp": "αυτή η οθόνη",
    "usageVersion": "εκτύπωση έκδοσης",
    "quickStart": "Γρήγορη έναρξη:",
    "qsDoctor": "διάγνωση ετοιμότητας τερματικού",
    "qsSetup": "ρύθμιση παρόχων και εμπιστοσύνης",
    "qsStart": "εκκίνηση του κυβερνομένου runtime",
    "qsProviders": "κατάσταση παρόχου",
    "qsHome": "σύντομη κατάσταση και επόμενο βήμα",
    "qsCapabilities": "πλήρης λίστα εντολών",
    "codeTui": "TUI κώδικα:",
    "codeShell": "κέλυφος κώδικα (διαδραστικό)",
    "codeVersion": "έκδοση Code TUI",
    "commands": "Εντολές:",
    "moreCount": "+{count} ακόμη",
    "more": "Περισσότερα: zavorth capabilities",
    "panelHelp": "Βοήθεια Zavorth"
  },
  "common": {
    "save": "Αποθήκευση",
    "saving": "Αποθήκευση...",
    "cancel": "Ακύρωση",
    "close": "Κλείσιμο",
    "confirm": "Επιβεβαίωση",
    "delete": "Διαγραφή",
    "refresh": "Ανανέωση",
    "retry": "Επανάληψη",
    "search": "Αναζήτηση...",
    "loading": "Φόρτωση...",
    "create": "Δημιουργία",
    "creating": "Δημιουργία...",
    "clear": "Εκκαθάριση",
    "enabled": "Ενεργοποιημένο",
    "disabled": "Απενεργοποιημένο",
    "active": "Ενεργό",
    "inactive": "Ανενεργό",
    "status": "Κατάσταση",
    "actions": "Ενέργειες",
    "details": "Λεπτομέρειες",
    "error": "Σφάλμα",
    "success": "Επιτυχία",
    "none": "Κανένα"
  },
  "app": {
    "tagline": "Αυτόνομη σουίτα ανάπτυξης με τεχνητή νοημοσύνη",
    "chat": "Συνομιλία",
    "files": "Αρχεία",
    "approvals": "Εγκρίσεις",
    "memory": "Μνήμη Mnemos",
    "plugins": "Πρόσθετα",
    "channels": "Κανάλια",
    "settings": "Ρυθμίσεις",
    "workboard": "Πίνακας Kanban",
    "automations": "Αυτοματισμοί",
    "analytics": "Αναλυτικά στοιχεία",
    "title": "Zavorth Επιφάνεια Εργασίας"
  },
  "chat": {
    "placeholder": "Ρωτήστε το Zavorth οτιδήποτε ή αναθέστε μια αποστολή προγραμματισμού...",
    "send": "Αποστολή",
    "stop": "Διακοπή",
    "clearHistory": "Διαγραφή Ιστορικού",
    "emptyState": "Δεν υπάρχουν μηνύματα ακόμη. Στείλτε ένα αίτημα για να ξεκινήσετε.",
    "thinking": "Σκέφτομαι...",
    "errorOccurred": "Παρουσιάστηκε σφάλμα κατά τη δημιουργία της απάντησης.",
    "tokens": "διακριτικά"
  },
  "channels": {
    "title": "Πύλη Πολλαπλών Καναλιών",
    "description": "Διαμορφώστε και παρακολουθήστε γέφυρες εξωτερικών πλατφορμών ανταλλαγής μηνυμάτων.",
    "primaryChannel": "Κύριο Κανάλι",
    "telegram": "Πύλη Telegram",
    "discord": "Πύλη Discord",
    "slack": "Πύλη Slack",
    "whatsapp": "Πύλη WhatsApp",
    "web": "Κονσόλα Ιστού",
    "notConfigured": "Μη Διαμορφωμένο",
    "connected": "Συνδεδεμένο",
    "disconnected": "Αποσυνδεδεμένο"
  },
  "providers": {
    "description": "Διαμορφώστε τους κύριους παρόχους AI, τα διαπιστευτήρια API και τη δρομολόγηση εφεδρείας.",
    "primaryProvider": "Κύριος Πάροχος",
    "primaryModel": "Κύριο Μοντέλο",
    "fallbackModel": "Μοντέλο Εφεδρείας",
    "apiKey": "Κλειδί API",
    "saveRoute": "Αποθήκευση Δρομολόγησης",
    "savedSuccessfully": "Η δρομολόγηση AI αποθηκεύτηκε επιτυχώς.",
    "saveFailed": "Αποτυχία αποθήκευσης της διαμόρφωσης δρομολόγησης AI.",
    "interview": {
      "choices": {
        "title": "Διαθέσιμες Ενέργειες:"
      },
      "unreachable": {
        "title": "Το Endpoint του Παρόχου δεν είναι Προσβάσιμο",
        "desc": "Το καθορισμένο βασικό URL δεν ήταν δυνατό να προσπελαστεί μέσω του δικτύου. Επαληθεύστε τον host, τη θύρα ή τη συνδεσιμότητα δικτύου.",
        "choice": {
          "fix_base_url": "Ενημέρωση βασικού URL ή hostname/port",
          "retry_reachability": "Επανάληψη σύνδεσης",
          "delegate_agent_reachability": "Ζητήστε από τον Zavorth Agent να διαγνώσει και να διαμορφώσει"
        }
      },
      "tlsFailure": {
        "title": "Αποτυχία Handshake TLS / SSL",
        "desc": "Η επαλήθευση πιστοποιητικού SSL/TLS απέτυχε ή το endpoint εξυπηρετεί απλό HTTP σε HTTPS URL.",
        "choice": {
          "switch_to_http": "Αλλαγή πρωτοκόλλου σε απλό HTTP",
          "allow_self_signed": "Αποδοχή πιστοποιητικών self-signed TLS για αυτόν τον πάροχο",
          "delegate_agent_tls": "Ζητήστε από τον Zavorth Agent να διαμορφώσει τις παραμέτρους TLS"
        }
      },
      "authRejected": {
        "title": "Απόρριψη Επαλήθευσης Ταυτότητας (HTTP 401)",
        "desc": "Ο πάροχος απέρριψε τα διαπιστευτήρια του αιτήματος. Το κλειδί API λείπει, είναι άκυρο ή απαιτεί προσαρμοσμένη μορφή κεφαλίδας εξουσιοδότησης.",
        "choice": {
          "update_api_key": "Παρέχετε ή ενημερώστε το κλειδί API",
          "custom_auth_header": "Αλλαγή μορφής κεφαλίδας εξουσιοδότησης",
          "disable_auth": "Χρήση λειτουργίας χωρίς επαλήθευση ταυτότητας (Τοπικά / Χωρίς κλειδί API)"
        }
      },
      "forbidden": {
        "title": "Απαγόρευση Πρόσβασης (HTTP 403)",
        "desc": "Ο διακομιστής έλαβε το αίτημα αλλά αρνήθηκε την εξουσιοδότηση. Αυτό μπορεί να υποδηλώνει ανεπαρκή πιστώσεις API, ελλιπείς κεφαλίδες οργανισμού ή περιορισμούς IP.",
        "choice": {
          "set_org_header": "Προσθήκη κεφαλίδας οργανισμού ή έργου",
          "update_api_key_forbidden": "Χρήση διαφορετικού κλειδιού API με αυξημένα δικαιώματα",
          "delegate_agent_forbidden": "Ζητήστε από τον Zavorth Agent να ερευνήσει τα δικαιώματα API"
        }
      },
      "nonJson": {
        "title": "Ελήφθη μη-JSON απάντηση",
        "desc": "Το endpoint επέστρεψε HTML ή απλό κείμενο αντί για JSON. Το βασικό URL ενδέχεται να δείχνει σε web dashboard αντί για τη ρίζα API.",
        "choice": {
          "adjust_base_path": "Προσαρμογή βασικής διαδρομής URL API",
          "switch_to_stdio": "Μετάβαση σε πρωτόκολλο διεργασίας stdio command-line",
          "delegate_agent_nonjson": "Ζητήστε από τον Agent Zavorth να συντάξει προσαρμοσμένο adapter"
        }
      },
      "noModelListing": {
        "title": "Αποτυχία ανακάλυψης μοντέλων (δεν εμφανίζονται μοντέλα)",
        "desc": "Το endpoint δεν εκθέτει ένα τυπικό endpoint /v1/models ή επέστρεψε κενή λίστα μοντέλων.",
        "choice": {
          "custom_models_endpoint": "Καθορισμός εναλλακτικής διαδρομής endpoint ανακάλυψης μοντέλων",
          "manual_model_ids": "Χειροκίνητη εισαγωγή αναγνωριστικών μοντέλων",
          "test_direct_chat_model": "Δοκιμή απευθείας συνομιλίας με συγκεκριμένο αναγνωριστικό μοντέλου",
          "delegate_agent_models": "Ζητήστε από τον Agent Zavorth να ερευνήσει τα διαθέσιμα μοντέλα"
        }
      },
      "unexpectedEnvelope": {
        "title": "Μη αναμενόμενο φάκελος αιτήματος/απάντησης",
        "desc": "Το endpoint απάντησε με JSON, αλλά το σχήμα της απάντησης δεν ταιριάζει με την τυπική μορφή wire συμβατή με OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Ρύθμιση δηλωτικής αντιστοίχισης πεδίων (Wire Schema Compiler)",
          "switch_known_protocol": "Μετάβαση σε γνωστό εγγενή adapter πρωτοκόλλου",
          "delegate_agent_envelope": "Ζητήστε από τον Agent Zavorth να συντάξει προσαρμοσμένο adapter (Door 3)"
        }
      }
    },
    "title": "Δρομολογητής Μοντέλων LLM"
  },
  "mnemos": {
    "title": "Mnemos Μόνιμη Μνήμη",
    "description": "Γεγονότα συμφραζομένων, σημασιολογική ανάκτηση διανυσμάτων και αποθήκευση γνώσης cross-session.",
    "searchFacts": "Αναζήτηση απομνημονευμένων γεγονότων...",
    "recall": "Ανάκτηση Γνώσης",
    "forget": "Ξέχασμα Γεγονότος",
    "totalFacts": "Συνολικά Γεγονότα",
    "noFactsRecorded": "Δεν έχουν καταγραφεί ακόμη γεγονότα μνήμης."
  },
  "kanban": {
    "title": "Πίνακας Kanban Swarm",
    "description": "Πρόοδος εργασιών DAG σε πραγματικό χρόνο, αναθέσεις εργαζομένων και καταστάσεις επισκευής.",
    "backlog": "Σε αναμονή",
    "inProgress": "Σε εξέλιξη",
    "review": "Ανασκόπηση",
    "autoRepairLane": "Αυτόματη Επισκευή",
    "done": "Ολοκληρώθηκε",
    "createTask": "Νέα Εργασία",
    "taskTitle": "Τίτλος Εργασίας",
    "priority": "Προτεραιότητα"
  },
  "autoRepair": {
    "title": "Κλειστή Βρόχος Αυτόματης Επιδιόρθωσης",
    "description": "Αυτόνομη διάγνωση, δημιουργία διορθωτικών κωδίκων, επικύρωση δοκιμών και ανάκτηση με επαναφορά.",
    "resolvingFailure": "Επίλυση αποτυχίας συμβάντος...",
    "patchApplied": "Εφαρμόστηκε χειρουργικό διόρθωμα.",
    "testsPassing": "Οι δοκιμές επαλήθευσης περνούν επιτυχώς.",
    "rollbackRecovered": "Η χειρουργική επαναφορά αποκαταστάθηκε με ασφάλεια.",
    "incidentHistory": "Ιστορικό Συμβάντων"
  },
  "codeGraph": {
    "title": "Γράφημα Βάσης Κώδικα AST",
    "description": "Ορισμοί συμβόλων, εξαρτήσεις καλούντων του cross-file και ανάλυση επιπτώσεων.",
    "symbolsIndexed": "Ευρετηριασμένα Σύμβολα",
    "callGraph": "Γράφημα Κλήσεων",
    "impactAnalysis": "Ανάλυση Επιπτώσεων",
    "callerDependencies": "Εξαρτήσεις Καλούντων"
  },
  "diffReview": {
    "title": "Κριτική Διαφοράς με Εικαστική Ανάλυση",
    "description": "Βαθμολόγηση κινδύνου πριν την υποβολή, προστασία συμβολαίων και έλεγχος ασφάλειας.",
    "riskRating": "Βαθμολογία Κινδύνου",
    "securityAudit": "Έλεγχος Ασφάλειας",
    "secretCheck": "Έλεγχος Διαρροής Μυστικών",
    "breakingChanges": "Έλεγχος Παραβίασης Συμβολαίου",
    "approved": "Εγκεκριμένο",
    "rejected": "Απορριφθέν"
  },
  "approvals": {
    "title": "Πύλη Ασφάλειας Εκτέλεσης",
    "description": "Επισκόπηση και έγκριση ευαίσθητων κλήσεων εργαλείων, εγγραφών αρχείων και εκτέλεσης shell.",
    "pendingApprovals": "Εκκρεμείς Εγκρίσεις",
    "approve": "Έγκριση",
    "reject": "Απόρριψη",
    "riskLevel": "Επίπεδο Κινδύνου",
    "commandPreview": "Προεπισκόπηση Εντολής",
    "noPendingApprovals": "Δεν απαιτούνται εκκρεμείς εγκρίσεις."
  },
  "settings": {
    "title": "Ρυθμίσεις Συστήματος",
    "language": "Γλώσσα",
    "theme": "Θέμα",
    "logLevel": "Επίπεδο Καταγραφής",
    "resetDefaults": "Επαναφορά στις Προεπιλογές"
  },
  "approval": {
    "prompt": {
      "hint": "Χρησιμοποιήστε τα διαδραστικά στοιχεία ελέγχου, απαντήστε με τον αριθμό της επιλογής ή περιγράψτε την απόφασή σας με δικά σας λόγια.",
      "clarificationNeeded": "Δεν μπόρεσα να προσδιορίσω την απόφασή σας με βεβαιότητα. Επιλέξτε έναν αριθμό επιλογής ή κάντε κλικ σε ένα από τα κουμπιά.",
      "entry": "{ordinal}[{risk}] {label} — αναφ. {ref}"
    },
    "choices": {
      "header": "Επιλέξτε πώς να χειριστείτε αυτήν την ενέργεια:",
      "once": "Εκτέλεση μία φορά",
      "session": "Για αυτήν τη συνεδρία",
      "always": "Να επιτρέπεται πάντα",
      "defer": "Αναβολή / Παύση",
      "deny": "Άρνηση",
      "other": "Προσαρμογή / Προσαρμοσμένο",
      "descriptions": {
        "once": "Να επιτρέπεται μόνο αυτή η εκτέλεση",
        "session": "Απομνημόνευση για την τρέχουσα συνεδρία",
        "always": "Μόνιμη απομνημόνευση για αυτό το tool/pattern",
        "defer": "Παύση εκτέλεσης χωρίς αποκλεισμό ή ακύρωση",
        "deny": "Άμεσος αποκλεισμός της εκτέλεσης",
        "other": "Παροχή οδηγιών καθοδήγησης ή τροποποιημένων παραμέτρων"
      }
    },
    "receipt": {
      "approved": "Εγκρίθηκε το {ref} ({choice}).",
      "denied": "Απορρίφθηκε η έγκριση {ref}.",
      "notFound": "Δεν βρέθηκε εκκρεμής έγκριση για το {ref}.",
      "resolvedApprovedElsewhere": "Επιλύθηκε αλλού: η έγκριση {ref} εγκρίθηκε σε άλλη επιφάνεια. Δεν απαιτείται ενέργεια εδώ.",
      "resolvedDeniedElsewhere": "Επιλύθηκε αλλού: η έγκριση {ref} απορρίφθηκε σε άλλη επιφάνεια. Δεν απαιτείται ενέργεια εδώ."
    },
    "bulk": {
      "approvedAll": "Εγκρίθηκαν όλες οι εγκρίσεις {count} ({choice}).",
      "deniedAll": "Απορρίφθηκαν οι εγκρίσεις {count}.",
      "approvedPartial": "Εγκρίθηκαν {resolved} από {total} εγκρίσεις ({choice}).",
      "deniedPartial": "Απορρίφθηκαν {resolved} από {total} εγκρίσεις.",
      "notFound": "Δεν βρέθηκε εκκρεμής έγκριση για όλα."
    },
    "other": {
      "armed": "Περιγράψτε την απάντησή σας για {count} εκκρεμείς εγκρίσεις· το επόμενο μήνυμά σας θα καταγραφεί ως πλαίσιο απόφασης.",
      "deniedWithReason": "Απορρίφθηκαν οι εγκρίσεις {count}. Η απάντησή σας διαβιβάστηκε στον πράκτορα.",
      "referencedNotFound": "Δεν βρέθηκε εκκρεμής έγκριση για τις αναφερόμενες εγκρίσεις."
    }
  },
  "connections": {
    "title": "Καθολικό Σύστημα Σύνδεσης",
    "connectedSuccess": "Η σύνδεση με το **{target}** ολοκληρώθηκε με επιτυχία!",
    "disconnectedSuccess": "Αποσυνδέθηκε από το **{target}**. Τα τοπικά μυστικά διαγράφηκαν.",
    "alreadyConnected": "Ο στόχος **{target}** είναι ήδη συνδεδεμένος (κατάσταση: `connected`).",
    "notConnected": "Δεν υπάρχει σύνδεση με το '{target}'.",
    "unrecognizedTarget": "Ο στόχος '{target}' δεν αναγνωρίζεται.",
    "rateLimitExceeded": "Υπέρβαση ορίου ρυθμού: Μπορείτε να εκτελέσετε το πολύ 10 εντολές σύνδεσης ανά λεπτό. Παρακαλώ περιμένετε.",
    "apiKeyPrompt": "Για να συνδεθείτε στο **{target}**, δώστε το {label} σας:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Για να συνδεθείτε στο **{target}**, καθορίστε τη διαδρομή του τοπικού καταλόγου:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Για να ολοκληρώσετε την εξουσιοδότηση συσκευής για το **{target}**:\n1. Ανοίξτε: {url}\n2. Εισάγετε τον κωδικό σύζευξης: `{code}`",
    "catalogTitle": "Διαθέσιμος Κατάλογος Συνδέσεων",
    "noActiveConnections": "Δεν βρέθηκαν ενεργές συνδέσεις.\n\n• Συνδέστε μια ενσωμάτωση: `/connect <target>`\n• Δείτε τον διαθέσιμο κατάλογο: `/connections catalog`",
    "usageConnect": "**Χρήση Εντολής Σύνδεσης:**\n`/connect <target> [credential]`\n\n**Παραδείγματα:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nΧρησιμοποιήστε το `/connections catalog` για να δείτε όλους τους διαθέσιμους στόχους.",
    "usageDisconnect": "Χρήση: `/disconnect <target>`\nΠαράδειγμα: `/disconnect stripe`",
    "handshakeInProgress": "Μια διαδικασία χειραψίας σύνδεσης βρίσκεται ήδη σε εξέλιξη για αυτόν τον στόχο.",
    "pathVerificationFailed": "❌ Η επαλήθευση διαδρομής απέτυχε για το **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Το ping επαλήθευσης απέτυχε για το **{target}**: {details}",
    "oauthClickLink": "🔗 **Σύνδεση {target}:**\nΚάντε κλικ στον παρακάτω σύνδεσμο για να εξουσιοδοτήσετε το Zavorth:\n[Εξουσιοδότηση {target}]({url})",
    "oauthEnded": "⚠️ Η εξουσιοδότηση OAuth έληξε για το **{target}**: {details}",
    "activeConnectionsHeader": "**Οι Ενεργές Συνδέσεις σας ({count}):**",
    "catalogEmpty": "Δεν υπάρχουν διαθέσιμοι στόχοι στον κατάλογο συνδέσεων αυτή τη στιγμή.",
    "statusHeader": "**Κατάσταση Υγείας Συνδέσεων:**",
    "statusEmpty": "Δεν υπάρχουν ενεργές συνδέσεις για αναφορά κατάστασης.",
    "guidanceLabel": "💡 **Καθοδήγηση:**",
    "reconnectHint": "• Για επανασύνδεση ή αναβάθμιση διαπιστευτηρίων: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Για αποσύνδεση: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Ο τοπικός κατάλογος επαληθεύτηκε στη διαδρομή: `{path}`",
    "credentialsVaultSuffix": "Τα διαπιστευτήρια κρυπτογραφήθηκαν και αποθηκεύτηκαν με ασφάλεια στο vault.",
    "secretStoreFailed": "❌ Αποτυχία αποθήκευσης κρυπτογραφημένων διαπιστευτηρίων για το **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Σύνδεση {target} (Ροή Κωδικού Συσκευής):**\n1. Ανοίξτε τον σύνδεσμο εξουσιοδότησης: {url}\n2. Επιβεβαιώστε την εξουσιοδότηση στο πρόγραμμα περιήγησής σας.\n3. Το Zavorth θα ολοκληρώσει αυτόματα τη χειραψία.",
    "missingDeviceVerificationUrl": "Λείπει το URL επαλήθευσης συσκευής",
    "oauthConnectedSuccess": "✅ Επιτυχής σύνδεση στο **{target}** μέσω OAuth2!",
    "oauthExchangeFailed": "❌ Αποτυχία ανταλλαγής token OAuth για **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Αποτυχία εκκίνησης της ακρόασης callback OAuth: {details}",
    "oauthConfigActive": "Η διαμόρφωση OAuth για **{target}** είναι ενεργή.",
    "catalogConnectHint": "Για να συνδεθείτε σε οποιονδήποτε στόχο, πληκτρολογήστε: `/connect <target>`",
    "statusLabel": "Κατάσταση",
    "healthLabel": "Υγεία",
    "authLabel": "Πιστοποίηση",
    "connectedAtLabel": "Συνδέθηκε στις",
    "disconnectServiceHint": "• Αποσύνδεση υπηρεσίας: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Η στάση της προσωπικότητας ενημερώθηκε για το {id}.",
    "memoryInspected": "Γράφημα μνήμης για το {id}: {count} καταχωρήσεις.",
    "memoryCleared": "Η μνήμη εκκαθαρίστηκε για το {id}.",
    "pipelineStarted": "Ο pipeline ενεργοποιήθηκε: {chain}.",
    "invalidSyntax": "Μη έγκυρη σύνταξη. Αναμενόμενη μορφή: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Η προσωπικότητα {id} δεν βρέθηκε στο μητρώο."
  },
  "commands": {
    "redeem": {
      "title": "Εξαργύρωση κουπονιού",
      "missing_summary": "Λείπει ο κωδικός κουπονιού.",
      "missing_code": "Καταχωρίστε τον κωδικό κουπονιού: /redeem <CODE>",
      "failed_title": "Η εξαργύρωση απέτυχε",
      "success_title": "Το κουπόνι εξαργυρώθηκε με επιτυχία!",
      "permissions_granted": "Χορηγούνται άδειες",
      "view_menu": "Προβολή Νέου Μενού",
      "usage_title": "Οδηγίες χρήσης",
      "success": "Το κουπόνι \"{label}\" εξαργυρώθηκε με επιτυχία. Τα δικαιώματα ενημερώθηκαν.",
      "failed": "Η εξαργύρωση απέτυχε: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Απαιτείται έγκριση: {subject}",
      "item": "Στοιχείο #{ordinal} · {subject}",
      "ref": "Αναφορά: {shortId}",
      "useButtons": "Χρησιμοποιήστε τα παρακάτω κουμπιά ή απαντήστε με {approve} · {reject}.",
      "noButtons": "Αυτή η επιφάνεια δεν διαθέτει κουμπιά με δυνατότητα κλικ. Απαντήστε με:",
      "listPending": "/perm — λίστα εκκρεμών εγκρίσεων",
      "actions": {
        "approve": {
          "once": "✓ Έγκριση",
          "session": "✓ Έγκριση για αυτή τη συνεδρία",
          "workspace": "✓ Έγκριση για αυτόν τον χώρο εργασίας",
          "persistent": "✓ Μόνιμη έγκριση"
        },
        "reject": "✗ Απόρριψη"
      },
      "queueTitle": "Εκκρεμείς εγκρίσεις ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Δεν ήταν δυνατή η εφαρμογή της αλλαγής στο {path}. Τα αρχεία που είχαν ήδη γραφεί επαναφέρθηκαν στο προηγούμενο περιεχόμενό τους.",
        "change_id_not_found": "Δεν βρέθηκε το αναγνωριστικό της αλλαγής. Δεν πραγματοποιήθηκε καμία επαναφορά.",
        "change_id_other_user": "Αυτή η αλλαγή δημιουργήθηκε από άλλον εξουσιοδοτημένο χρήστη και δεν είναι δυνατή η επαναφορά της εδώ.",
        "changeset_applied": "Το σύνολο αλλαγών εφαρμόστηκε σε {count} αρχείο(α).",
        "changeset_failed": "Δεν ήταν δυνατή η ολοκλήρωση της εφαρμογής του συνόλου αλλαγών.",
        "file_changed": "Το αρχείο {path} άλλαξε από τότε που δημιουργήθηκε η προεπισκόπηση. Δημιουργήστε μια νέα προεπισκόπηση για να αποφύγετε την εφαρμογή ενός παρωχημένου patch.",
        "rollback_completed": "Η επαναφορά ολοκληρώθηκε: επαναφέρθηκαν {count} αρχείο(α).",
        "rollback_interrupted": "Η επαναφορά διακόπηκε στο {path}: {reason}. Τα αρχεία που έχουν ήδη επεξεργαστεί παραμένουν επαναφερμένα.",
        "validation_failed_again": "Η επικύρωση απέτυχε ξανά για το {path}. Η αλλαγή δεν εφαρμόστηκε."
      },
      "preview": {
        "build_failed": "Η σε βάθος επικύρωση του build απέτυχε: {reason}",
        "change_blocked": "Η αλλαγή αποκλείστηκε για το {path}: {reason}",
        "changeset_validation_failed": "Η επικύρωση απέτυχε για το {path}· η προεπισκόπηση δεν δημιουργήθηκε.",
        "deep_validation_blocked": "Η σε βάθος επικύρωση απέκλεισε την αλλαγή για το {path}.",
        "inform_goal": "Περιγράψτε τον στόχο που θέλετε να επιτύχει το selfmod.",
        "no_safe_files": "Δεν βρέθηκαν ασφαλή αρχεία προς τροποποίηση για αυτόν τον στόχο.",
        "no_registry": "Η προεπισκόπηση καταγράφηκε. Αυτό το runtime δεν διαθέτει κεντρικό μητρώο εγκρίσεων, οπότε δεν υπάρχει τίποτα προς απόφαση εδώ."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Αντίγραφο ασφαλείας",
      "reset": "Επαναφορά κατάστασης"
    },
    "channels": {
      "description": "Συνδεδεμένα κανάλια",
      "doctor": "Διαγνωστικά καναλιών",
      "gateway": "Πύλη καναλιού",
      "message": "Αποστολή μηνύματος",
      "pair": "Σύζευξη καναλιού",
      "status": "Κατάσταση καναλιών",
      "webhooks": "Webhook καναλιού"
    },
    "chat": {
      "description": "Συνομιλία με τον πράκτορα"
    },
    "config": {
      "description": "Διαμόρφωση",
      "locale": "Ρυθμίσεις γλώσσας",
      "rules": "Κανόνες",
      "setup": "Οδηγός ρύθμισης",
      "skin": "Εμφάνιση"
    },
    "daemon": {
      "deploy": "Ανάπτυξη δαίμονα",
      "description": "Κύκλος ζωής δαίμονα",
      "start": "Εκκίνηση δαίμονα",
      "status": "Κατάσταση δαίμονα",
      "stop": "Διακοπή δαίμονα"
    },
    "docs": {
      "description": "Τεκμηρίωση"
    },
    "doctor": {
      "description": "Διαγνωστικά συστήματος",
      "dns": "Έλεγχος DNS",
      "explain": "Εξήγηση ελέγχου",
      "proxy": "Έλεγχος διαμεσολαβητή"
    },
    "help": {
      "description": "Βοήθεια εντολών"
    },
    "home": {
      "description": "Σύντομη κατάσταση και επόμενο βήμα"
    },
    "install": {
      "browse": "Περιήγηση προσθηκών",
      "description": "Εγκατάσταση προσθηκών",
      "packages": "Διαχείριση πακέτων",
      "plugins": "Διαχείριση προσθηκών",
      "skills": "Διαχείριση δεξιοτήτων"
    },
    "memory": {
      "description": "Επίπεδο μνήμης",
      "search": "Αναζήτηση στη μνήμη"
    },
    "network": {
      "description": "Δίκτυο",
      "nodes": "Κόμβοι πλέγματος",
      "satellite": "Δορυφόρος"
    },
    "security": {
      "description": "Ασφάλεια",
      "pairing": "Σύζευξη",
      "qr": "Κωδικοί QR",
      "sandbox": "Απομόνωση",
      "secrets": "Μυστικά"
    },
    "tasks": {
      "board": "Πίνακας εργασιών",
      "cron": "Προγραμματισμένες εργασίες",
      "description": "Εργασίες και αυτοματοποίηση",
      "goals": "Στόχοι",
      "swarm": "Παράλληλη εργασία",
      "workflows": "Ροές εργασίας"
    },
    "version": {
      "description": "Έκδοση προϊόντος"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Εύρεση ενέργειας",
          "preview": "Προεπισκόπηση ενέργειας"
        },
        "approvals": {
          "open": "Έλεγχος εγκρίσεων"
        },
        "diff": {
          "open": "Άνοιγμα διαφορών"
        },
        "ide": {
          "open": "Άνοιγμα σε επεξεργαστή"
        },
        "providers": {
          "pick": "Επιλογή μοντέλου"
        },
        "sandbox": {
          "status": "Κατάσταση απομόνωσης"
        },
        "satellite": {
          "foundation": "Έλεγχος βάσης συσκευών"
        },
        "swarm": {
          "cloud-pool": "Έλεγχος cloud pool ομάδας",
          "configure": "Διαμόρφωση εκτέλεσης ομάδας",
          "plan": "Σχεδιασμός παράλληλης εργασίας"
        },
        "voice": {
          "toggle": "Εναλλαγή φωνητικής αφύπνισης"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Κανάλια",
        "config": "Διαμόρφωση",
        "core": "Βασικά",
        "operations": "Λειτουργίες",
        "plugins": "Προσθήκες",
        "runtime": "Εκτέλεση",
        "security": "Ασφάλεια",
        "system": "Σύστημα"
      }
    },
    "panel": {
      "backupHint": "Εκτελέστε `zavorth backup create` για να δημιουργήσετε αντίγραφο ασφαλείας.",
      "channelsHint": "Εκτελέστε `zavorth channels <name> pair` για να συζεύξετε κανάλι.",
      "channelsStatus": "Η λίστα καναλιών παρέχεται από την εγγενή διαδρομή `zavorth channels`.",
      "chatHint": "Εκτελέστε `zavorth chat` για να ξεκινήσετε τη συνομιλία τερματικού.",
      "chatStatus": "Η διαδραστική συνεδρία συνομιλίας ξεκινά από το περιβάλλον του πράκτορα.",
      "configHint": "Εκτελέστε `zavorth config setup` για τον οδηγό ρύθμισης.",
      "daemonHint": "Εκτελέστε `zavorth daemon start` για να ξεκινήσει η λειτουργία 24/7.",
      "daemonStatus": "Ο κύκλος ζωής του δαίμονα παρέχεται από την εγγενή διαδρομή `zavorth daemon`.",
      "docsHint": "Η δημιουργία τεκμηρίωσης γίνεται από την υπηρεσία docs.",
      "doctorHint": "Εκτελέστε `zavorth doctor` για ελέγχους υγείας, δικτύου και βάσης δεδομένων.",
      "doctorStatus": "Τα πλήρη διαγνωστικά συστήματος παρέχονται από την εγγενή διαδρομή `zavorth doctor`.",
      "helpHint": "Εκτελέστε `zavorth <command>` ή πατήστε / μέσα στη συνομιλία.",
      "installHint": "Εκτελέστε `zavorth install plugins` ή `zavorth install skills` για διαχείριση προσθηκών.",
      "memoryHint": "Η αναζήτηση και επιθεώρηση μνήμης γίνεται από την υπηρεσία mnemos.",
      "networkHint": "Κόμβοι πλέγματος, δορυφόροι και DNS ελέγχονται εδώ.",
      "securityHint": "Εκτελέστε `zavorth secrets` ή `zavorth sandbox` για ζωντανή κατάσταση.",
      "securityStatus": "Η κατάσταση του θησαυροφυλακίου και της απομόνωσης παρέχεται από τις εγγενείς διαδρομές ασφαλείας.",
      "tasksHint": "Πίνακες εργασιών, ροές, στόχοι και cron διαχειρίζονται εδώ.",
      "versionHint": "Εκτελέστε `zavorth doctor` για πλήρη διαγνωστικά συστήματος.",
      "versionStatus": "Η έκδοση του προϊόντος αναφέρεται από την εγγενή διαδρομή `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Το Enter στέλνει. Το Shift+Enter προσθέτει γραμμή. Το / ανοίγει εντολές. Το v αλλάζει φωνή.",
      "multilineHint": "Shift+Enter για νέα γραμμή",
      "opsHint": "Το Tab αλλάζει ενότητες. Το a εγκρίνει. Το r απορρίπτει. Το d αναβάλλει. Το Ctrl+C διακόπτει με ασφάλεια.",
      "placeholder": "Ρωτήστε το Zavorth",
      "section": {
        "approvals": "Εγκρίσεις",
        "channels": "Κανάλια",
        "chat": "Συνομιλία",
        "diffs": "Διαφορές",
        "logs": "Αρχεία καταγραφής",
        "memory": "Μνήμη",
        "providers": "Πάροχοι",
        "sandbox": "Απομόνωση",
        "tasks": "Εργασίες",
        "voice": "Φωνή"
      }
    }
  }
});

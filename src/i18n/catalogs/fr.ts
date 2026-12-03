/**
 * Generated builtin catalog for "fr" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const fr: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Canaux Zavorth",
    "envReadiness": "Disponibilité de l'environnement (jetons présents, valeurs masquées) :",
    "nextSteps": "Étapes suivantes :",
    "tokenEnvSet": "jeton environnement défini",
    "notSet": "non défini",
    "channelManifests": "Manifestes de capacités (tagués par canal) :",
    "noChannelManifests": "Aucun manifeste de capacités tagué par canal trouvé.",
    "tagline": "Runtime d'agent IA supervisé, local d'abord",
    "usage": "Utilisation :",
    "usageHome": "accueil du produit (hors ligne)",
    "usageCapability": "exécuter une capacité",
    "usageCode": "ouvrir le Code TUI",
    "usageHelp": "cet écran",
    "usageVersion": "afficher la version",
    "quickStart": "Démarrage rapide :",
    "qsDoctor": "diagnostiquer la disponibilité du terminal",
    "qsSetup": "configurer les fournisseurs et la confiance",
    "qsStart": "démarrer le runtime supervisé",
    "qsProviders": "état des fournisseurs",
    "qsHome": "statut bref et prochaine étape",
    "qsCapabilities": "liste complète des commandes",
    "codeTui": "Code TUI :",
    "codeShell": "shell de codage (interactif)",
    "codeVersion": "version du Code TUI",
    "commands": "Commandes :",
    "moreCount": "+{count} de plus",
    "more": "Plus : zavorth capabilities",
    "panelHelp": "Aide Zavorth"
  },
  "common": {
    "save": "Enregistrer",
    "saving": "Enregistrement...",
    "cancel": "Annuler",
    "close": "Fermer",
    "confirm": "Confirmer",
    "delete": "Supprimer",
    "refresh": "Actualiser",
    "retry": "Réessayer",
    "search": "Rechercher...",
    "loading": "Chargement...",
    "create": "Créer",
    "creating": "Création...",
    "clear": "Effacer",
    "enabled": "Activé",
    "disabled": "Désactivé",
    "active": "Actif",
    "inactive": "Inactif",
    "status": "Statut",
    "details": "Détails",
    "error": "Erreur",
    "success": "Succès",
    "none": "Aucun",
    "actions": "Opérations"
  },
  "app": {
    "tagline": "Suite de développement IA autonome",
    "chat": "Discussion",
    "files": "Fichiers",
    "approvals": "Approbations",
    "memory": "Mémoire Mnemos",
    "plugins": "Extensions",
    "channels": "Canaux",
    "settings": "Paramètres",
    "workboard": "Matrice Kanban",
    "automations": "Automatisations",
    "analytics": "Analytique",
    "title": "Zavorth Bureau"
  },
  "chat": {
    "placeholder": "Demandez n'importe quoi à Zavorth ou confiez une mission de codage...",
    "send": "Envoyer",
    "stop": "Arrêter",
    "clearHistory": "Effacer l'historique",
    "emptyState": "Aucun message pour le moment. Envoyez une invite pour commencer.",
    "tokens": "jetons",
    "thinking": "Réflexion...",
    "errorOccurred": "Une erreur s'est produite lors de la génération de la réponse."
  },
  "channels": {
    "title": "Passerelle multi-canaux",
    "description": "Configurer et surveiller les ponts vers les plateformes de messagerie externes.",
    "primaryChannel": "Canal principal",
    "telegram": "Passerelle Telegram",
    "discord": "Passerelle Discord",
    "slack": "Passerelle Slack",
    "whatsapp": "Passerelle WhatsApp",
    "web": "Console web",
    "notConfigured": "Non configuré",
    "connected": "Connecté",
    "disconnected": "Déconnecté"
  },
  "providers": {
    "title": "Routeur de modèles LLM",
    "description": "Configurez les fournisseurs d'IA principaux, les identifiants API et le routage de secours.",
    "primaryProvider": "Fournisseur principal",
    "primaryModel": "Modèle principal",
    "fallbackModel": "Modèle de secours",
    "apiKey": "Clé API",
    "saveRoute": "Enregistrer la route",
    "savedSuccessfully": "Route d'IA enregistrée avec succès.",
    "saveFailed": "Échec de l'enregistrement de la configuration de la route d'IA.",
    "interview": {
      "choices": {
        "title": "Actions disponibles :"
      },
      "unreachable": {
        "title": "Point de terminaison du fournisseur inaccessible",
        "desc": "Le URL de base spécifié n'a pas pu être atteint via le réseau. Veuillez vérifier l'hôte, le port ou la connectivité réseau.",
        "choice": {
          "fix_base_url": "Mettre à jour le URL ou le hostname/port de base",
          "retry_reachability": "Réessayer la connexion",
          "delegate_agent_reachability": "Demander à l'Agent Zavorth de diagnostiquer et de configurer"
        }
      },
      "tlsFailure": {
        "title": "Échec de la négociation TLS / SSL",
        "desc": "La vérification du certificat SSL/TLS a échoué ou le point de terminaison sert du HTTP en clair sur un URL HTTPS.",
        "choice": {
          "switch_to_http": "Basculer le protocole vers le HTTP en clair",
          "allow_self_signed": "Accepter les certificats TLS self-signed pour ce fournisseur",
          "delegate_agent_tls": "Demander à l'Agent Zavorth de configurer les paramètres TLS"
        }
      },
      "authRejected": {
        "title": "Authentification rejetée (HTTP 401)",
        "desc": "Le fournisseur a rejeté les identifiants de la requête. La clé API est manquante, invalide ou nécessite un format d'en-tête d'autorisation personnalisé.",
        "choice": {
          "update_api_key": "Fournir ou mettre à jour la clé API",
          "custom_auth_header": "Modifier le format de l'en-tête d'autorisation",
          "disable_auth": "Utiliser le mode non authentifié (Local / Sans clé API)"
        }
      },
      "forbidden": {
        "title": "Accès interdit (HTTP 403)",
        "desc": "Le serveur a reçu la requête mais a refusé l'autorisation. Cela peut indiquer des crédits API insuffisants, des en-têtes d'organisation manquants ou des restrictions d'IP.",
        "choice": {
          "set_org_header": "Ajouter un en-tête d'organisation ou de projet",
          "update_api_key_forbidden": "Utiliser une autre clé API avec des permissions élevées",
          "delegate_agent_forbidden": "Demander à l'Agent Zavorth d'examiner les permissions API"
        }
      },
      "nonJson": {
        "title": "Réponse non-JSON reçue",
        "desc": "Le point de terminaison a renvoyé HTML ou du texte brut au lieu de JSON. L'URL de base peut pointer vers un tableau de bord web au lieu de la racine API.",
        "choice": {
          "adjust_base_path": "Ajuster le chemin API de l'URL de base",
          "switch_to_stdio": "Basculer vers le protocole de processus stdio command-line",
          "delegate_agent_nonjson": "Demander à l'Agent Zavorth de créer un adaptateur personnalisé"
        }
      },
      "noModelListing": {
        "title": "Échec de la découverte des modèles (aucun modèle répertorié)",
        "desc": "Le point de terminaison n'expose pas de point de terminaison standard /v1/models ou a renvoyé une liste de modèles vide.",
        "choice": {
          "custom_models_endpoint": "Spécifier un chemin de point de terminaison alternatif pour la découverte des modèles",
          "manual_model_ids": "Saisir manuellement le ou les identifiants de modèle",
          "test_direct_chat_model": "Tester une conversation directe avec un identifiant de modèle spécifique",
          "delegate_agent_models": "Demander à l'Agent Zavorth de rechercher les modèles disponibles"
        }
      },
      "unexpectedEnvelope": {
        "title": "Enveloppe de requête/réponse inattendue",
        "desc": "Le point de terminaison a répondu avec JSON, mais le schéma de la réponse ne correspond pas au format standard compatible avec OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Configurer un mappage de champs déclaratif (compilateur de schéma Wire)",
          "switch_known_protocol": "Basculer vers un adaptateur de protocole natif connu",
          "delegate_agent_envelope": "Demander à l'Agent Zavorth de créer un adaptateur personnalisé (Porte 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mémoire persistante Mnemos",
    "description": "Faits contextuels, rappel vectoriel sémantique et stockage des connaissances cross-session.",
    "searchFacts": "Rechercher des faits mémorisés...",
    "recall": "Rappeler les connaissances",
    "forget": "Oublier le fait",
    "totalFacts": "Total des faits",
    "noFactsRecorded": "Aucun fait mémorisé n'est encore enregistré."
  },
  "kanban": {
    "title": "Matrice Kanban de l’essaim",
    "description": "Progression des tâches DAG en temps réel, affectations des agents et états de réparation.",
    "backlog": "Arriéré",
    "inProgress": "En cours",
    "review": "Révision",
    "autoRepairLane": "Réparation automatique",
    "done": "Terminé",
    "createTask": "Nouvelle tâche",
    "taskTitle": "Titre de la tâche",
    "priority": "Priorité"
  },
  "autoRepair": {
    "title": "Auto-réparation en boucle fermée",
    "description": "Diagnostic autonome, génération de correctifs, validation par des tests et récupération par restauration.",
    "resolvingFailure": "Résolution de l'incident en cours...",
    "patchApplied": "Correctif chirurgical appliqué.",
    "testsPassing": "Tests de vérification réussis.",
    "rollbackRecovered": "Restauration chirurgicale effectuée en toute sécurité.",
    "incidentHistory": "Historique des incidents"
  },
  "codeGraph": {
    "title": "Graphe de base de code AST",
    "description": "Définitions de symboles, dépendances des appelants cross-file et analyse d’impact.",
    "symbolsIndexed": "Symboles indexés",
    "callGraph": "Graphe d’appel",
    "impactAnalysis": "Analyse d’impact",
    "callerDependencies": "Dépendances des appelants"
  },
  "diffReview": {
    "title": "Révision spéculative des différences",
    "description": "Évaluation des risques avant validation, protection des contrats et audit de sécurité.",
    "riskRating": "Niveau de risque",
    "securityAudit": "Audit de sécurité",
    "secretCheck": "Vérification de fuite de secrets",
    "breakingChanges": "Vérification de rupture de contrat",
    "approved": "Approuvé",
    "rejected": "Rejeté"
  },
  "approvals": {
    "title": "Porte de sécurité d'exécution",
    "description": "Examinez et approuvez les appels d'outils sensibles, les écritures de fichiers et l'exécution de commandes shell.",
    "pendingApprovals": "Approbations en attente",
    "approve": "Approuver",
    "reject": "Rejeter",
    "riskLevel": "Niveau de risque",
    "commandPreview": "Aperçu de la commande",
    "noPendingApprovals": "Aucune approbation en attente requise."
  },
  "settings": {
    "title": "Paramètres système",
    "language": "Langue",
    "theme": "Thème",
    "logLevel": "Niveau de journalisation",
    "resetDefaults": "Réinitialiser aux valeurs par défaut"
  },
  "approval": {
    "prompt": {
      "hint": "Utilisez les commandes interactives, répondez avec le numéro de l'option ou décrivez votre décision avec vos propres mots.",
      "clarificationNeeded": "Je n'ai pas pu déterminer votre décision avec certitude. Sélectionnez un numéro d'option ou cliquez sur l'un des boutons.",
      "entry": "{ordinal}[{risk}] {label} — réf. {ref}"
    },
    "choices": {
      "header": "Choisissez comment gérer cette action :",
      "once": "Exécuter une fois",
      "session": "Cette session",
      "always": "Toujours autoriser",
      "defer": "Différer / Mettre en pause",
      "deny": "Refuser",
      "other": "Ajuster / Personnaliser",
      "descriptions": {
        "once": "Autoriser uniquement cette exécution",
        "session": "Mémoriser pour la session en cours",
        "always": "Mémoriser définitivement pour cet outil/motif",
        "defer": "Mettre l'exécution en pause sans bloquer ni annuler",
        "deny": "Bloquer l'exécution immédiatement",
        "other": "Fournir des directives d'orientation ou des paramètres modifiés"
      }
    },
    "receipt": {
      "approved": "{ref} approuvé ({choice}).",
      "denied": "Approbation {ref} refusée.",
      "notFound": "Aucune approbation en attente trouvée pour {ref}.",
      "resolvedApprovedElsewhere": "Résolu ailleurs : l'approbation {ref} a été accordée sur une autre surface. Aucune action n'est nécessaire ici.",
      "resolvedDeniedElsewhere": "Résolu ailleurs : l'approbation {ref} a été refusée sur une autre surface. Aucune action n'est nécessaire ici."
    },
    "bulk": {
      "approvedAll": "{count} approbation(s) approuvée(s) ({choice}).",
      "deniedAll": "{count} approbation(s) refusée(s).",
      "approvedPartial": "{resolved} sur {total} approbation(s) approuvée(s) ({choice}).",
      "deniedPartial": "{resolved} sur {total} approbation(s) refusée(s).",
      "notFound": "Aucune approbation en attente trouvée pour l'ensemble."
    },
    "other": {
      "armed": "Décrivez votre réponse pour {count} approbation(s) en attente ; votre prochain message sera capturé comme contexte de décision.",
      "deniedWithReason": "{count} approbation(s) refusée(s). Votre réponse a été transmise à l'agent.",
      "referencedNotFound": "Aucune approbation en attente trouvée pour les approbations référencées."
    }
  },
  "connections": {
    "title": "Sous-système de connexion universel",
    "connectedSuccess": "Connexion à **{target}** réussie !",
    "disconnectedSuccess": "Déconnecté de **{target}**. Les secrets locaux ont été purgés.",
    "alreadyConnected": "La cible **{target}** est déjà connectée (statut : `connected`).",
    "notConnected": "Non connecté à '{target}'.",
    "unrecognizedTarget": "La cible '{target}' n'est pas reconnue.",
    "rateLimitExceeded": "Limite de débit dépassée : vous pouvez exécuter au plus 10 commandes de connexion par minute. Veuillez patienter.",
    "apiKeyPrompt": "Pour connecter **{target}**, fournissez votre {label} :\n`/connect {id} <your_key>`",
    "localPathPrompt": "Pour connecter **{target}**, indiquez le chemin du répertoire local :\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Pour terminer l'autorisation de l'appareil pour **{target}** :\n1. Ouvrez : {url}\n2. Saisissez le code d'appairage : `{code}`",
    "catalogTitle": "Catalogue de connexions disponible",
    "noActiveConnections": "Aucune connexion active trouvée.\n\n• Connecter une intégration : `/connect <target>`\n• Voir le catalogue disponible : `/connections catalog`",
    "usageConnect": "**Utilisation de la commande de connexion :**\n`/connect <target> [credential]`\n\n**Exemples :**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nUtilisez `/connections catalog` pour voir toutes les cibles disponibles.",
    "usageDisconnect": "Utilisation : `/disconnect <target>`\nExemple : `/disconnect stripe`",
    "handshakeInProgress": "Une poignée de main de connexion est déjà en cours pour cette cible.",
    "pathVerificationFailed": "❌ Échec de la vérification du chemin pour **{target}** : {details}",
    "apiKeyVerificationFailed": "❌ Échec du ping de vérification pour **{target}** : {details}",
    "oauthClickLink": "🔗 **Connecter {target} :**\nCliquez sur le lien ci-dessous pour autoriser Zavorth :\n[Autoriser {target}]({url})",
    "oauthEnded": "⚠️ L'autorisation OAuth a pris fin pour **{target}** : {details}",
    "activeConnectionsHeader": "**Vos connexions actives ({count}) :**",
    "catalogEmpty": "Aucune cible n'est actuellement disponible dans le catalogue de connexions.",
    "statusHeader": "**État de santé des connexions :**",
    "statusEmpty": "Aucune connexion active pour laquelle signaler un statut.",
    "guidanceLabel": "💡 **Conseil :**",
    "reconnectHint": "• Pour reconnecter ou mettre à jour les identifiants : `/connect {target} <new_credentials>`",
    "disconnectHint": "• Pour déconnecter : `/disconnect {target}`",
    "localPathVerifiedSuffix": "Répertoire local vérifié à : `{path}`",
    "credentialsVaultSuffix": "Identifiants chiffrés et stockés en toute sécurité dans le coffre.",
    "secretStoreFailed": "❌ Échec du stockage des identifiants chiffrés pour **{target}** : {details}",
    "deviceCodeFlowInstructions": "🔑 **Connecter {target} (flux de code d'appareil) :**\n1. Ouvrez le lien d'autorisation : {url}\n2. Confirmez l'autorisation dans votre navigateur.\n3. Zavorth terminera automatiquement la poignée de main.",
    "missingDeviceVerificationUrl": "URL de vérification de l'appareil URL manquante",
    "oauthConnectedSuccess": "✅ Connexion à **{target}** via OAuth2 réussie !",
    "oauthExchangeFailed": "❌ Échec de l'échange du jeton OAuth pour **{target}** : {details}",
    "oauthListenerFailed": "⚠️ Échec du démarrage de l'écouteur de rappel OAuth : {details}",
    "oauthConfigActive": "La configuration OAuth pour **{target}** est active.",
    "catalogConnectHint": "Pour connecter une cible, tapez : `/connect <target>`",
    "statusLabel": "Statut",
    "healthLabel": "Santé",
    "authLabel": "Authentification",
    "connectedAtLabel": "Connecté le",
    "disconnectServiceHint": "• Déconnecter un service : `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Posture de la persona mise à jour pour {id}.",
    "memoryInspected": "Graphe de mémoire pour {id} : {count} entrées.",
    "memoryCleared": "Mémoire purgée pour {id}.",
    "pipelineStarted": "Pipeline engagé : {chain}.",
    "invalidSyntax": "Syntaxe invalide. Format attendu : /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} introuvable dans le registre."
  },
  "commands": {
    "redeem": {
      "title": "Échange de coupon",
      "missing_summary": "Code de coupon manquant.",
      "missing_code": "Veuillez fournir le code du coupon : /redeem <CODE>",
      "failed_title": "Échec de l'échange",
      "success_title": "Coupon échangé avec succès !",
      "permissions_granted": "Autorisations accordées",
      "view_menu": "Voir le nouveau menu",
      "usage_title": "Instructions d'utilisation",
      "success": "Coupon \"{label}\" échangé avec succès. Autorisations mises à jour.",
      "failed": "Échec de l'échange : {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Approbation requise : {subject}",
      "item": "Élément n°{ordinal} · {subject}",
      "ref": "Réf : {shortId}",
      "useButtons": "Utilisez les boutons ci-dessous, ou répondez avec {approve} · {reject}.",
      "noButtons": "Cette interface ne comporte aucun bouton cliquable. Répondez avec :",
      "listPending": "/perm — lister les approbations en attente",
      "actions": {
        "approve": {
          "once": "✓ Approuver",
          "session": "✓ Approuver pour cette session",
          "workspace": "✓ Approuver pour cet espace de travail",
          "persistent": "✓ Approuver définitivement"
        },
        "reject": "✗ Rejeter"
      },
      "queueTitle": "Approbations en attente ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Impossible d'appliquer la modification à {path}. Les fichiers déjà écrits ont été restaurés à leur contenu précédent.",
        "change_id_not_found": "Identifiant de modification introuvable. Aucune restauration n'a été effectuée.",
        "change_id_other_user": "Cette modification a été créée par un autre utilisateur autorisé et ne peut pas être restaurée ici.",
        "changeset_applied": "Ensemble de modifications appliqué sur {count} fichier(s).",
        "changeset_failed": "Impossible de terminer l'application de l'ensemble de modifications.",
        "file_changed": "Le fichier {path} a changé depuis la génération de l'aperçu. Générez un nouvel aperçu pour éviter d'appliquer un correctif obsolète.",
        "rollback_completed": "Restauration terminée : {count} fichier(s) restauré(s).",
        "rollback_interrupted": "Restauration interrompue à {path} : {reason}. Les fichiers déjà traités restent restaurés.",
        "validation_failed_again": "La validation a encore échoué pour {path}. La modification n'a pas été appliquée."
      },
      "preview": {
        "build_failed": "Échec de la validation approfondie de la compilation : {reason}",
        "change_blocked": "Modification bloquée pour {path} : {reason}",
        "changeset_validation_failed": "Échec de la validation pour {path} ; l'aperçu n'a pas été généré.",
        "deep_validation_blocked": "La validation approfondie a bloqué la modification pour {path}.",
        "inform_goal": "Décrivez l'objectif que vous souhaitez que le selfmod atteigne.",
        "no_safe_files": "Aucun fichier sûr à modifier n'a été trouvé pour cet objectif.",
        "no_registry": "Aperçu enregistré. Ce runtime n'a pas de registre d'approbations central, il n'y a donc rien à décider ici."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Sauvegarde",
      "reset": "Réinitialiser"
    },
    "channels": {
      "description": "Canaux connectés",
      "doctor": "Diagnostic des canaux",
      "gateway": "Passerelle de canal",
      "message": "Envoyer un message",
      "pair": "Associer un canal",
      "status": "Statut des canaux",
      "webhooks": "Webhooks du canal"
    },
    "chat": {
      "description": "Discuter avec l agent"
    },
    "config": {
      "description": "Paramétrage",
      "locale": "Paramètres de langue",
      "rules": "Règles",
      "setup": "Configuration guidée",
      "skin": "Apparence"
    },
    "daemon": {
      "deploy": "Déployer le daemon",
      "description": "Cycle de vie du daemon",
      "start": "Démarrer le daemon",
      "status": "Statut du daemon",
      "stop": "Arrêter le daemon"
    },
    "docs": {
      "description": "Documentation"
    },
    "doctor": {
      "description": "Diagnostic système",
      "dns": "Vérification DNS",
      "explain": "Expliquer une vérification",
      "proxy": "Vérification du proxy"
    },
    "help": {
      "description": "Aide sur les commandes"
    },
    "home": {
      "description": "Statut rapide et prochaine étape"
    },
    "install": {
      "browse": "Parcourir les modules",
      "description": "Installer des modules",
      "packages": "Gérer les paquets",
      "plugins": "Gérer les plugins",
      "skills": "Gérer les compétences"
    },
    "memory": {
      "description": "Plan de mémoire",
      "search": "Rechercher dans la mémoire"
    },
    "network": {
      "description": "Réseau",
      "nodes": "Nœuds maillés",
      "satellite": "Satellite"
    },
    "security": {
      "description": "Sécurité",
      "pairing": "Association",
      "qr": "Codes QR",
      "sandbox": "Bac à sable",
      "secrets": "Données secrètes"
    },
    "tasks": {
      "board": "Tableau des tâches",
      "cron": "Tâches planifiées",
      "description": "Tâches et automatisation",
      "goals": "Objectifs",
      "swarm": "Travail parallèle",
      "workflows": "Flux de travail"
    },
    "version": {
      "description": "Version du produit"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Rechercher une action",
          "preview": "Prévisualiser une action"
        },
        "approvals": {
          "open": "Examiner les approbations"
        },
        "diff": {
          "open": "Ouvrir les diffs"
        },
        "ide": {
          "open": "Ouvrir dans l éditeur"
        },
        "providers": {
          "pick": "Choisir un modèle"
        },
        "sandbox": {
          "status": "Statut du bac à sable"
        },
        "satellite": {
          "foundation": "Vérifier la base des appareils"
        },
        "swarm": {
          "cloud-pool": "Vérifier le pool cloud swarm",
          "configure": "Configurer l exécution swarm",
          "plan": "Planifier le travail parallèle"
        },
        "voice": {
          "toggle": "Basculer la voix"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Canaux",
        "config": "Configuration",
        "core": "Principal",
        "operations": "Exploitation",
        "plugins": "Extensions",
        "runtime": "Exécution",
        "security": "Sécurité",
        "system": "Système"
      }
    },
    "panel": {
      "backupHint": "Exécutez `zavorth backup create` pour créer un instantané.",
      "channelsHint": "Exécutez `zavorth channels <name> pair` pour associer un canal.",
      "channelsStatus": "L inventaire des canaux est fourni par le chemin natif `zavorth channels`.",
      "chatHint": "Exécutez `zavorth chat` pour démarrer la surface de chat terminal.",
      "chatStatus": "La session de chat interactive est lancée par le runtime agent.",
      "configHint": "Exécutez `zavorth config setup` pour l assistant guidé.",
      "daemonHint": "Exécutez `zavorth daemon start` pour lancer le runtime 24/7.",
      "daemonStatus": "Le cycle de vie du daemon est fourni par le chemin natif `zavorth daemon`.",
      "docsHint": "La génération de documentation est assurée par le service docs.",
      "doctorHint": "Exécutez `zavorth doctor` pour les vérifications de santé, réseau et base de données.",
      "doctorStatus": "Le diagnostic complet est fourni par le chemin natif `zavorth doctor`.",
      "helpHint": "Exécutez `zavorth <command>` ou appuyez sur / dans le chat.",
      "installHint": "Exécutez `zavorth install plugins` ou `zavorth install skills` pour gérer les modules.",
      "memoryHint": "La recherche et l inspection mémoire sont gérées par le service mnemos.",
      "networkHint": "Les nœuds maillés, satellites et DNS sont inspectés ici.",
      "securityHint": "Exécutez `zavorth secrets` ou `zavorth sandbox` pour le statut en direct.",
      "securityStatus": "Le statut du coffre et du bac à sable est fourni par les chemins natifs de sécurité.",
      "tasksHint": "Les tableaux de tâches, flux, objectifs et cron sont gérés ici.",
      "versionHint": "Exécutez `zavorth doctor` pour le diagnostic complet.",
      "versionStatus": "La version du produit est indiquée par le chemin natif `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Entrée envoie. Maj+Entrée ajoute une ligne. / ouvre les commandes. v bascule la voix.",
      "multilineHint": "Maj+Entrée pour une nouvelle ligne",
      "opsHint": "Tab change de section. a approuve. r rejette. d diffère. Ctrl+C interrompt sûrement.",
      "placeholder": "Demandez à Zavorth",
      "section": {
        "approvals": "Approbations",
        "channels": "Canaux",
        "chat": "Discussion",
        "diffs": "Différences",
        "logs": "Journaux",
        "memory": "Mémoire",
        "providers": "Fournisseurs",
        "sandbox": "Bac à sable",
        "tasks": "Tâches",
        "voice": "Voix"
      }
    }
  }
});

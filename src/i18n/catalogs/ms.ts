/**
 * Generated builtin catalog for "ms" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const ms: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Saluran Zavorth",
    "envReadiness": "Kesediaan persekitaran (token hadir, nilai tersembunyi):",
    "nextSteps": "Seterusnya:",
    "tokenEnvSet": "token persekitaran ditetapkan",
    "notSet": "tidak ditetapkan",
    "channelManifests": "Manifest keupayaan (bertag saluran):",
    "noChannelManifests": "Tiada manifest keupayaan bertag saluran dijumpai.",
    "tagline": "Runtime ejen AI terkawal dengan keutamaan setempat",
    "usage": "Penggunaan:",
    "usageHome": "lam utama produk (luar talian)",
    "usageCapability": "jalankan keupayaan",
    "usageCode": "buka Code TUI",
    "usageHelp": "skrin ini",
    "usageVersion": "cetak versi",
    "quickStart": "Mula pantas:",
    "qsDoctor": "diagnos kesediaan terminal",
    "qsSetup": "konfigur penyedia dan kepercayaan",
    "qsStart": "mulakan runtime terkawal",
    "qsProviders": "status penyedia",
    "qsHome": "status ringkas dan langkah seterusnya",
    "qsCapabilities": "senarai arahan penuh",
    "codeTui": "TUI Kod:",
    "codeShell": "shell pengekodan (interaktif)",
    "codeVersion": "versi Code TUI",
    "commands": "Arahan:",
    "moreCount": "+{count} lagi",
    "more": "Lagi: zavorth capabilities",
    "panelHelp": "Bantuan Zavorth"
  },
  "common": {
    "save": "Simpan",
    "saving": "Menyimpan...",
    "cancel": "Batal",
    "close": "Tutup",
    "confirm": "Sahkan",
    "delete": "Padam",
    "refresh": "Muat semula",
    "retry": "Cuba semula",
    "search": "Cari...",
    "loading": "Memuatkan...",
    "create": "Cipta",
    "creating": "Mencipta...",
    "clear": "Kosongkan",
    "enabled": "Diaktifkan",
    "disabled": "Dinyahaktifkan",
    "active": "Aktif",
    "inactive": "Tidak aktif",
    "actions": "Tindakan",
    "details": "Butiran",
    "error": "Ralat",
    "success": "Berjaya",
    "none": "Tiada",
    "status": "Keadaan"
  },
  "app": {
    "tagline": "Suite Pembangunan AI Autonomus",
    "chat": "Sembang",
    "files": "Fail",
    "approvals": "Kelulusan",
    "memory": "Memori Mnemos",
    "plugins": "Plugin",
    "channels": "Saluran",
    "settings": "Tetapan",
    "workboard": "Matriks Kanban",
    "automations": "Automasi",
    "analytics": "Analitik",
    "title": "Aplikasi Desktop Zavorth"
  },
  "chat": {
    "placeholder": "Tanya Zavorth apa-apa sahaja atau tugaskan misi pengekodan...",
    "send": "Hantar",
    "stop": "Berhenti",
    "clearHistory": "Kosongkan Sejarah",
    "emptyState": "Tiada mesej lagi. Hantar gesaan untuk bermula.",
    "tokens": "token",
    "thinking": "Sedang berfikir...",
    "errorOccurred": "Ralat berlaku semasa menjana respons."
  },
  "channels": {
    "title": "Gerbang Pelbagai Saluran",
    "description": "Konfigurasikan dan pantau jambatan platform pemesejan luaran.",
    "primaryChannel": "Saluran Utama",
    "telegram": "Gerbang Telegram",
    "discord": "Gerbang Discord",
    "slack": "Gerbang Slack",
    "whatsapp": "Gerbang WhatsApp",
    "web": "Konsol Web",
    "notConfigured": "Tidak Dikonfigurasi",
    "connected": "Disambungkan",
    "disconnected": "Terputus"
  },
  "providers": {
    "description": "Konfigurasikan pembekal AI utama, kelayakan API, dan penghalaan sandaran.",
    "primaryProvider": "Pembekal Utama",
    "primaryModel": "Model Utama",
    "fallbackModel": "Model Sandaran",
    "apiKey": "Kunci API",
    "saveRoute": "Simpan Laluan",
    "savedSuccessfully": "Laluan AI berjaya disimpan.",
    "saveFailed": "Gagal menyimpan konfigurasi laluan AI.",
    "interview": {
      "choices": {
        "title": "Tindakan Tersedia:"
      },
      "unreachable": {
        "title": "Titik Akhir Pembekal Tidak Boleh Dicapai",
        "desc": "URL asas yang ditentukan tidak dapat dihubungi melalui rangkaian. Sila sahkan hos, port, atau sambungan rangkaian.",
        "choice": {
          "fix_base_url": "Kemas kini URL asas atau hostname/port",
          "retry_reachability": "Cuba sambungan semula",
          "delegate_agent_reachability": "Minta Ejen Zavorth untuk mendiagnosis dan mengkonfigurasi"
        }
      },
      "tlsFailure": {
        "title": "Kegagalan Jabat Tangan TLS / SSL",
        "desc": "Pengesahan sijil SSL/TLS gagal atau titik akhir menyajikan HTTP biasa pada HTTPS URL.",
        "choice": {
          "switch_to_http": "Tukar protokol kepada HTTP biasa",
          "allow_self_signed": "Terima sijil self-signed TLS yang ditandatangani sendiri untuk pembekal ini",
          "delegate_agent_tls": "Minta Ejen Zavorth untuk mengkonfigurasi parameter TLS"
        }
      },
      "authRejected": {
        "title": "Pengesahan Ditolak (HTTP 401)",
        "desc": "Pembekal menolak kelayakan permintaan. Kunci API tiada, tidak sah, atau memerlukan format pengepala kebenaran tersuai.",
        "choice": {
          "update_api_key": "Sediakan atau kemas kini kunci API",
          "custom_auth_header": "Tukar format pengepala kebenaran",
          "disable_auth": "Guna mod tanpa pengesahan (Tempatan / Tiada kunci API)"
        }
      },
      "forbidden": {
        "title": "Akses Dilarang (HTTP 403)",
        "desc": "Pelayan menerima permintaan tetapi menolak kebenaran. Ini mungkin menunjukkan kredit API tidak mencukupi, pengepala organisasi tiada, atau sekatan IP.",
        "choice": {
          "set_org_header": "Tambah pengepala organisasi atau projek",
          "update_api_key_forbidden": "Guna kunci API lain dengan kebenaran lebih tinggi",
          "delegate_agent_forbidden": "Minta Ejen Zavorth untuk menyiasat kebenaran API"
        }
      },
      "nonJson": {
        "title": "Respons Bukan-JSON Diterima",
        "desc": "Titik akhir memulangkan HTML atau teks biasa dan bukannya JSON. URL asas mungkin menunjuk ke papan pemuka web dan bukannya akar API.",
        "choice": {
          "adjust_base_path": "Laraskan laluan URL API asas",
          "switch_to_stdio": "Tukar kepada protokol proses stdio command-line",
          "delegate_agent_nonjson": "Minta Ejen Zavorth mengarang penyesuai tersuai"
        }
      },
      "noModelListing": {
        "title": "Penemuan Model Gagal (Tiada Model disenaraikan)",
        "desc": "Titik akhir tidak mendedahkan titik akhir standard /v1/models atau memulangkan senarai model yang kosong.",
        "choice": {
          "custom_models_endpoint": "Nyatakan laluan titik akhir penemuan model alternatif",
          "manual_model_ids": "Masukkan ID model secara manual",
          "test_direct_chat_model": "Uji sembang langsung dengan ID model tertentu",
          "delegate_agent_models": "Minta Ejen Zavorth menyiasat model yang tersedia"
        }
      },
      "unexpectedEnvelope": {
        "title": "Sampul Permintaan/Respons Tidak Dijangka",
        "desc": "Titik akhir membalas dengan JSON, tetapi skema respons tidak sepadan dengan format wayar serasi OpenAI standard.",
        "choice": {
          "declarative_wire_mapping": "Konfigurasikan pemetaan medan deklaratif (Wire Schema Compiler)",
          "switch_known_protocol": "Tukar kepada penyesuai protokol natif yang diketahui",
          "delegate_agent_envelope": "Minta Ejen Zavorth mengarang penyesuai tersuai (Pintu 3)"
        }
      }
    },
    "title": "Penghala Model LLM"
  },
  "mnemos": {
    "title": "Ingatan Kekal Mnemos",
    "description": "Fakta konteks, ingatan semantik vektor, dan penyimpanan pengetahuan cross-session.",
    "searchFacts": "Cari fakta yang diingati...",
    "recall": "Ingat Semula Pengetahuan",
    "forget": "Lupakan Fakta",
    "totalFacts": "Jumlah Fakta",
    "noFactsRecorded": "Tiada fakta ingatan direkodkan lagi."
  },
  "kanban": {
    "title": "Matriks Kanban Swarm",
    "description": "Kemajuan tugas DAG masa nyata, tugasan pekerja, dan status pembaikan.",
    "inProgress": "Sedang Dijalankan",
    "review": "Semakan",
    "autoRepairLane": "Pembaikan Auto",
    "done": "Selesai",
    "createTask": "Tugas Baharu",
    "taskTitle": "Tajuk Tugas",
    "priority": "Keutamaan",
    "backlog": "Senarai Tunggakan"
  },
  "autoRepair": {
    "title": "Auto-Baiki Gelung Tertutup",
    "description": "Diagnosis autonomi, penjanaan tampalan, pengesahan ujian, dan pemulihan rollback.",
    "resolvingFailure": "Menyelesaikan kegagalan insiden...",
    "patchApplied": "Tampalan pembedahan digunakan.",
    "testsPassing": "Ujian pengesahan berjaya.",
    "rollbackRecovered": "Rollback pembedahan dipulihkan dengan selamat.",
    "incidentHistory": "Sejarah Insiden"
  },
  "codeGraph": {
    "title": "Graf Kod AST",
    "description": "Takrifan simbol, pergantungan pemanggil cross-file, dan analisis impak.",
    "symbolsIndexed": "Simbol Terindeks",
    "callGraph": "Graf Panggilan",
    "impactAnalysis": "Analisis Impak",
    "callerDependencies": "Pergantungan Pemanggil"
  },
  "diffReview": {
    "title": "Semakan Spekulatif Diff",
    "description": "Penilaian risiko pra-commit, perlindungan kontrak, dan audit keselamatan.",
    "riskRating": "Penilaian Risiko",
    "securityAudit": "Audit Keselamatan",
    "secretCheck": "Semakan Kebocoran Rahsia",
    "breakingChanges": "Semakan Pecahan Kontrak",
    "approved": "Diluluskan",
    "rejected": "Ditolak"
  },
  "approvals": {
    "title": "Gerbang Keselamatan Pelaksanaan",
    "description": "Semak dan lulus panggilan alat sensitif, penulisan fail, dan pelaksanaan shell.",
    "pendingApprovals": "Kelulusan Belum Selesai",
    "approve": "Lulus",
    "reject": "Tolak",
    "riskLevel": "Tahap Risiko",
    "commandPreview": "Pratonton Perintah",
    "noPendingApprovals": "Tiada kelulusan belum selesai diperlukan."
  },
  "settings": {
    "title": "Tetapan Sistem",
    "language": "Bahasa",
    "theme": "Tema",
    "logLevel": "Tahap Log",
    "resetDefaults": "Set Semula kepada Lalai"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — rujukan {ref}",
      "hint": "Gunakan kawalan interaktif, balas dengan nombor pilihan, atau huraikan keputusan anda dengan perkataan anda sendiri.",
      "clarificationNeeded": "Saya tidak dapat menentukan keputusan anda dengan pasti. Sila pilih nombor pilihan atau klik salah satu butang."
    },
    "choices": {
      "header": "Pilih cara untuk mengendalikan tindakan ini:",
      "once": "Jalankan sekali",
      "session": "Sesi ini",
      "always": "Sentiasa benarkan",
      "defer": "Tangguhkan / Jeda",
      "deny": "Tolak",
      "other": "Laraskan / Tersuai",
      "descriptions": {
        "once": "Benarkan pelaksanaan ini sahaja",
        "session": "Ingat untuk sesi semasa",
        "always": "Ingat secara kekal untuk tool/pattern ini",
        "defer": "Jeda pelaksanaan tanpa menyekat atau membatalkan",
        "deny": "Sekat pelaksanaan serta-merta",
        "other": "Berikan arahan panduan atau parameter yang diubah"
      }
    },
    "receipt": {
      "approved": "{ref} diluluskan ({choice}).",
      "denied": "Kelulusan {ref} ditolak.",
      "notFound": "Tiada kelulusan tertunggu ditemui untuk {ref}.",
      "resolvedApprovedElsewhere": "Diselesaikan di tempat lain: kelulusan {ref} telah diluluskan pada permukaan lain. Tiada tindakan diperlukan di sini.",
      "resolvedDeniedElsewhere": "Diselesaikan di tempat lain: kelulusan {ref} telah ditolak pada permukaan lain. Tiada tindakan diperlukan di sini."
    },
    "bulk": {
      "approvedAll": "Semua kelulusan {count} diluluskan ({choice}).",
      "deniedAll": "Kelulusan {count} ditolak.",
      "approvedPartial": "{resolved} daripada {total} kelulusan diluluskan ({choice}).",
      "deniedPartial": "{resolved} daripada {total} kelulusan ditolak.",
      "notFound": "Tiada kelulusan tertunggu ditemui untuk semua."
    },
    "other": {
      "armed": "Huraikan jawapan anda untuk {count} kelulusan tertunggu; mesej seterusnya anda akan dirakamkan sebagai konteks keputusan.",
      "deniedWithReason": "Kelulusan {count} ditolak. Jawapan anda telah disampaikan kepada ejen.",
      "referencedNotFound": "Tiada kelulusan tertunggu ditemui untuk kelulusan yang dirujuk."
    }
  },
  "connections": {
    "title": "Sistem Sambungan Sejagat",
    "connectedSuccess": "Berjaya disambungkan ke **{target}**!",
    "disconnectedSuccess": "Terputus daripada **{target}**. Rahsia tempatan telah dibersihkan.",
    "alreadyConnected": "Sasaran **{target}** sudah disambungkan (status: `connected`).",
    "notConnected": "Tidak disambungkan ke '{target}'.",
    "unrecognizedTarget": "Sasaran '{target}' tidak dikenali.",
    "rateLimitExceeded": "Had kadar melebihi: Anda hanya boleh melaksanakan maksimum 10 arahan sambungan setiap minit. Sila tunggu.",
    "apiKeyPrompt": "Untuk menyambung **{target}**, berikan {label} anda:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Untuk menyambung **{target}**, nyatakan laluan direktori tempatan:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Untuk melengkapkan pengesahan peranti bagi **{target}**:\n1. Buka: {url}\n2. Masukkan kod padanan: `{code}`",
    "catalogTitle": "Katalog Sambungan Tersedia",
    "noActiveConnections": "Tiada sambungan aktif dijumpai.\n\n• Sambungkan integrasi: `/connect <target>`\n• Lihat katalog tersedia: `/connections catalog`",
    "usageConnect": "**Penggunaan Arahan Sambung:**\n`/connect <target> [credential]`\n\n**Contoh:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nGunakan `/connections catalog` untuk melihat semua sasaran yang tersedia.",
    "usageDisconnect": "Penggunaan: `/disconnect <target>`\nContoh: `/disconnect stripe`",
    "handshakeInProgress": "Jabat tangan sambungan sedang dijalankan untuk sasaran ini.",
    "pathVerificationFailed": "❌ Pengesahan laluan gagal untuk **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Ping pengesahan gagal untuk **{target}**: {details}",
    "oauthClickLink": "🔗 **Sambung {target}:**\nKlik pautan di bawah untuk membenarkan Zavorth:\n[Benarkan {target}]({url})",
    "oauthEnded": "⚠️ Pengesahan OAuth telah tamat untuk **{target}**: {details}",
    "activeConnectionsHeader": "**Sambungan Aktif Anda ({count}):**",
    "catalogEmpty": "Tiada sasaran tersedia buat masa ini dalam katalog sambungan.",
    "statusHeader": "**Status Kesihatan Sambungan:**",
    "statusEmpty": "Tiada sambungan aktif untuk dilaporkan statusnya.",
    "guidanceLabel": "💡 **Panduan:**",
    "reconnectHint": "• Untuk menyambung semula atau menaik taraf kelayakan: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Untuk memutuskan sambungan: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Direktori tempatan disahkan di: `{path}`",
    "credentialsVaultSuffix": "Kelayakan disulitkan dan disimpan dengan selamat dalam vault.",
    "secretStoreFailed": "❌ Gagal menyimpan kelayakan tersulit untuk **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Sambung {target} (Aliran Kod Peranti):**\n1. Buka pautan pengesahan: {url}\n2. Sahkan pengesahan dalam pelayar anda.\n3. Zavorth akan melengkapkan jabat tangan secara automatik.",
    "missingDeviceVerificationUrl": "URL pengesahan peranti URL tiada",
    "oauthConnectedSuccess": "✅ Berjaya disambungkan ke **{target}** melalui OAuth2!",
    "oauthExchangeFailed": "❌ Pertukaran token OAuth gagal untuk **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Gagal memulakan pendengar panggil balik OAuth: {details}",
    "oauthConfigActive": "Konfigurasi OAuth untuk **{target}** adalah aktif.",
    "catalogConnectHint": "Untuk menyambungkan mana-mana sasaran, taip: `/connect <target>`",
    "healthLabel": "Kesihatan",
    "connectedAtLabel": "Disambungkan Pada",
    "disconnectServiceHint": "• Putuskan sambungan perkhidmatan: `/disconnect <target>`",
    "statusLabel": "Keadaan",
    "authLabel": "Pengesahan"
  },
  "bot": {
    "toneUpdated": "Postur persona dikemas kini untuk {id}.",
    "memoryInspected": "Graf memori untuk {id}: {count} entri.",
    "memoryCleared": "Memori dibersihkan untuk {id}.",
    "pipelineStarted": "Pipeline diaktifkan: {chain}.",
    "invalidSyntax": "Sintaks tidak sah. Format yang dijangka: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} tidak dijumpai dalam pendaftaran."
  },
  "commands": {
    "redeem": {
      "title": "Penebusan Kupon",
      "missing_summary": "Tiada kod kupon.",
      "missing_code": "Sila berikan kod kupon: /tebus <CODE>",
      "failed_title": "Penebusan Gagal",
      "success_title": "Kupon Berjaya Ditebus!",
      "permissions_granted": "Kebenaran Diberikan",
      "view_menu": "Lihat Menu Baharu",
      "usage_title": "Arahan Penggunaan",
      "success": "Kupon \"{label}\" berjaya ditebus. Kebenaran dikemas kini.",
      "failed": "Penebusan gagal: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Kelulusan diperlukan: {subject}",
      "ref": "Rujukan: {shortId}",
      "useButtons": "Gunakan butang di bawah, atau balas dengan {approve} · {reject}.",
      "noButtons": "Permukaan ini tidak mempunyai butang yang boleh diklik. Balas dengan:",
      "listPending": "/perm — senaraikan kelulusan tertunda",
      "actions": {
        "approve": {
          "once": "✓ Luluskan",
          "session": "✓ Luluskan untuk sesi ini",
          "workspace": "✓ Luluskan untuk ruang kerja ini",
          "persistent": "✓ Luluskan secara kekal"
        },
        "reject": "✗ Tolak"
      },
      "queueTitle": "Kelulusan tertunda ({count})",
      "item": "Butiran #{ordinal} · {subject}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Tidak dapat menerapkan perubahan kepada {path}. Fail yang telah ditulis telah dipulihkan kepada kandungan sebelumnya.",
        "change_id_not_found": "ID perubahan tidak ditemui. Tiada apa-apa yang dikembalikan semula.",
        "change_id_other_user": "Perubahan ini dicipta oleh pengguna lain yang diberi kebenaran dan tidak boleh dikembalikan semula di sini.",
        "changeset_applied": "Set perubahan diterapkan merentasi {count} fail.",
        "changeset_failed": "Tidak dapat melengkapkan penerapan set perubahan.",
        "file_changed": "Fail {path} telah berubah sejak pratonton dijana. Jana pratonton baharu untuk mengelakkan penerapan patch usang.",
        "rollback_completed": "Pengembalian semula selesai: {count} fail dipulihkan.",
        "rollback_interrupted": "Pengembalian semula terganggu pada {path}: {reason}. Fail yang telah diproses kekal dipulihkan.",
        "validation_failed_again": "Validasi gagal sekali lagi untuk {path}. Perubahan tidak diterapkan."
      },
      "preview": {
        "build_failed": "Validasi binaan mendalam gagal: {reason}",
        "change_blocked": "Perubahan disekat untuk {path}: {reason}",
        "changeset_validation_failed": "Validasi gagal untuk {path}; pratonton tidak dijana.",
        "deep_validation_blocked": "Validasi mendalam menyekat perubahan untuk {path}.",
        "inform_goal": "Huraikan matlamat yang anda mahu selfmod capai.",
        "no_safe_files": "Tiada fail selamat untuk diubah suai ditemui bagi matlamat ini.",
        "no_registry": "Pratonton direkodkan. Runtime ini tidak mempunyai daftar kelulusan berpusat, jadi tiada apa-apa untuk diputuskan di sini."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Sandaran",
      "reset": "Set semula keadaan"
    },
    "channels": {
      "description": "Saluran bersambung",
      "doctor": "Diagnostik saluran",
      "gateway": "Gerbang saluran",
      "message": "Hantar mesej saluran",
      "pair": "Pasangkan saluran",
      "status": "Status saluran",
      "webhooks": "Webhook saluran"
    },
    "chat": {
      "description": "Bercakap dengan ejen"
    },
    "config": {
      "description": "Konfigurasi",
      "locale": "Tetapan bahasa",
      "rules": "Peraturan",
      "setup": "Persediaan berpandu",
      "skin": "Penampilan"
    },
    "daemon": {
      "deploy": "Seba daemon",
      "description": "Kitaran hayat daemon",
      "start": "Mula daemon",
      "status": "Status daemon",
      "stop": "Henti daemon"
    },
    "docs": {
      "description": "Dokumentasi"
    },
    "doctor": {
      "description": "Diagnostik sistem",
      "dns": "Semakan DNS",
      "explain": "Terangkan semakan",
      "proxy": "Semakan proksi"
    },
    "help": {
      "description": "Bantuan perintah"
    },
    "home": {
      "description": "Status ringkas dan langkah seterusnya"
    },
    "install": {
      "browse": "Semak imbas tambahan",
      "description": "Pasang tambahan",
      "packages": "Urus paket",
      "plugins": "Urus plugin",
      "skills": "Urus kemahiran"
    },
    "memory": {
      "description": "Lapisan memori",
      "search": "Cari dalam memori"
    },
    "network": {
      "description": "Rangkaian",
      "nodes": "Nod mesh",
      "satellite": "Satelit"
    },
    "security": {
      "description": "Keselamatan",
      "pairing": "Berpasangan",
      "qr": "Kod QR",
      "sandbox": "Kotak pasir",
      "secrets": "Rahsia"
    },
    "tasks": {
      "board": "Papan tugas",
      "cron": "Tugas berjadual",
      "description": "Tugas dan automasi",
      "goals": "Matlamat",
      "swarm": "Kerja selari",
      "workflows": "Aliran kerja"
    },
    "version": {
      "description": "Versi produk"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Cari tindakan",
          "preview": "Pratonton tindakan"
        },
        "approvals": {
          "open": "Semak kelulusan"
        },
        "diff": {
          "open": "Buka perbezaan"
        },
        "ide": {
          "open": "Buka dalam editor"
        },
        "providers": {
          "pick": "Pilih model"
        },
        "sandbox": {
          "status": "Status kotak pasir"
        },
        "satellite": {
          "foundation": "Periksa asas peranti"
        },
        "swarm": {
          "cloud-pool": "Periksa kolam awan kawan",
          "configure": "Konfigurasi larian kawan",
          "plan": "Rancang kerja selari"
        },
        "voice": {
          "toggle": "Toggel bangunan suara"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Saluran",
        "config": "Konfigurasi",
        "core": "Utama",
        "operations": "Operasi",
        "plugins": "Plugin",
        "runtime": "Pelaksanaan",
        "security": "Keselamatan",
        "system": "Sistem"
      }
    },
    "panel": {
      "backupHint": "Jalankan `zavorth backup create` untuk membuat sandaran.",
      "channelsHint": "Jalankan `zavorth channels <name> pair` untuk memasangkan saluran.",
      "channelsStatus": "Inventori saluran disediakan oleh laluan asli `zavorth channels`.",
      "chatHint": "Jalankan `zavorth chat` untuk memulakan permukaan cakap terminal.",
      "chatStatus": "Sesi cakap interaktif dilancarkan oleh runtime ejen.",
      "configHint": "Jalankan `zavorth config setup` untuk wizard berpandu.",
      "daemonHint": "Jalankan `zavorth daemon start` untuk melancarkan runtime 24/7.",
      "daemonStatus": "Kitaran hayat daemon disediakan oleh laluan asli `zavorth daemon`.",
      "docsHint": "Penjanaan dokumentasi dikendalikan oleh perkhidmatan docs.",
      "doctorHint": "Jalankan `zavorth doctor` untuk semakan kesihatan, rangkaian dan pangkalan data.",
      "doctorStatus": "Diagnostik sistem penuh disediakan oleh laluan asli `zavorth doctor`.",
      "helpHint": "Jalankan `zavorth <command>` atau tekan / dalam cakap.",
      "installHint": "Jalankan `zavorth install plugins` atau `zavorth install skills` untuk mengurus tambahan.",
      "memoryHint": "Carian dan pemeriksaan memori dikendalikan oleh perkhidmatan mnemos.",
      "networkHint": "Nod mesh, satelit dan DNS diperiksa di sini.",
      "securityHint": "Jalankan `zavorth secrets` atau `zavorth sandbox` untuk status langsung.",
      "securityStatus": "Status peti besar dan kotak pasir disediakan oleh laluan keselamatan asli.",
      "tasksHint": "Papan tugas, aliran kerja, matlamat dan cron diurus di sini.",
      "versionHint": "Jalankan `zavorth doctor` untuk diagnostik sistem penuh.",
      "versionStatus": "Versi produk dilaporkan oleh laluan asli `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter menghantar. Shift+Enter menambah baris. / membuka perintah. v menoggel suara.",
      "multilineHint": "Shift+Enter untuk baris baharu",
      "opsHint": "Tab menukar bahagian. a meluluskan. r menolak. d menangguhkan. Ctrl+C menghentikan dengan selamat.",
      "placeholder": "Tanya Zavorth",
      "section": {
        "approvals": "Kelulusan",
        "channels": "Saluran",
        "chat": "Cakap",
        "diffs": "Perbezaan",
        "logs": "Log",
        "memory": "Memori",
        "providers": "Penyedia",
        "sandbox": "Kotak pasir",
        "tasks": "Tugas",
        "voice": "Suara"
      }
    }
  }
});

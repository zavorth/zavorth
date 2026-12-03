/**
 * Generated builtin catalog for "id" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const id: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Saluran Zavorth",
    "envReadiness": "Kesiapan lingkungan (token tersedia, nilai disembunyikan):",
    "nextSteps": "Berikutnya:",
    "tokenEnvSet": "token lingkungan diatur",
    "notSet": "belum diatur",
    "channelManifests": "Manifest kapabilitas (bertag saluran):",
    "noChannelManifests": "Tidak ditemukan manifest kapabilitas bertag saluran.",
    "tagline": "Runtime agen AI terkelola dengan prioritas lokal",
    "usage": "Penggunaan:",
    "usageHome": "beranda produk (offline)",
    "usageCapability": "jalankan sebuah kapabilitas",
    "usageCode": "buka Code TUI",
    "usageHelp": "layar ini",
    "usageVersion": "cetak versi",
    "quickStart": "Mulai cepat:",
    "qsDoctor": "diagnosis kesiapan terminal",
    "qsSetup": "konfigurasi penyedia dan kepercayaan",
    "qsStart": "mulai runtime terkelola",
    "qsProviders": "status penyedia",
    "qsHome": "status singkat dan langkah berikutnya",
    "qsCapabilities": "daftar perintah lengkap",
    "codeTui": "TUI Kode:",
    "codeShell": "shell pengodean (interaktif)",
    "codeVersion": "versi Code TUI",
    "commands": "Perintah:",
    "moreCount": "+{count} lainnya",
    "more": "Selengkapnya: zavorth capabilities",
    "panelHelp": "Bantuan Zavorth"
  },
  "common": {
    "save": "Simpan",
    "saving": "Menyimpan...",
    "cancel": "Batal",
    "close": "Tutup",
    "confirm": "Konfirmasi",
    "delete": "Hapus",
    "refresh": "Segarkan",
    "retry": "Coba Lagi",
    "search": "Cari...",
    "loading": "Memuat...",
    "create": "Buat",
    "creating": "Membuat...",
    "clear": "Bersihkan",
    "enabled": "Diaktifkan",
    "disabled": "Dinonaktifkan",
    "active": "Aktif",
    "inactive": "Tidak Aktif",
    "actions": "Tindakan",
    "details": "Detail",
    "error": "Kesalahan",
    "success": "Berhasil",
    "none": "Tidak Ada",
    "status": "Keadaan"
  },
  "app": {
    "tagline": "Suite Pengembangan AI Otonom",
    "chat": "Obrolan",
    "files": "Berkas",
    "approvals": "Persetujuan",
    "memory": "Memori Mnemos",
    "plugins": "Plugin",
    "channels": "Kanal",
    "settings": "Pengaturan",
    "workboard": "Matriks Kanban",
    "automations": "Otomatisasi",
    "analytics": "Analitik",
    "title": "Aplikasi Desktop Zavorth"
  },
  "chat": {
    "placeholder": "Tanyakan apa saja kepada Zavorth atau tetapkan misi coding...",
    "send": "Kirim",
    "stop": "Hentikan",
    "clearHistory": "Hapus Riwayat",
    "emptyState": "Belum ada pesan. Kirim sebuah prompt untuk memulai.",
    "tokens": "token",
    "thinking": "Sedang berpikir...",
    "errorOccurred": "Terjadi kesalahan saat menghasilkan respons."
  },
  "channels": {
    "title": "Gerbang Multi-Kanal",
    "description": "Konfigurasikan dan pantau jembatan platform pesan eksternal.",
    "primaryChannel": "Kanal Utama",
    "telegram": "Gerbang Telegram",
    "discord": "Gerbang Discord",
    "slack": "Gerbang Slack",
    "whatsapp": "Gerbang WhatsApp",
    "web": "Konsol Web",
    "notConfigured": "Belum Dikonfigurasi",
    "connected": "Terhubung",
    "disconnected": "Terputus"
  },
  "providers": {
    "description": "Konfigurasikan penyedia AI utama, kredensial API, dan routing fallback.",
    "primaryProvider": "Penyedia Utama",
    "primaryModel": "Model Utama",
    "fallbackModel": "Model Fallback",
    "apiKey": "Kunci API",
    "saveRoute": "Simpan Route",
    "savedSuccessfully": "Route AI berhasil disimpan.",
    "saveFailed": "Gagal menyimpan konfigurasi route AI.",
    "interview": {
      "choices": {
        "title": "Tindakan yang Tersedia:"
      },
      "unreachable": {
        "title": "Endpoint Penyedia Tidak Dapat Dijangkau",
        "desc": "Base URL yang ditentukan tidak dapat dijangkau melalui jaringan. Silakan verifikasi host, port, atau konektivitas jaringan.",
        "choice": {
          "fix_base_url": "Perbarui base URL atau hostname/port",
          "retry_reachability": "Coba lagi koneksi",
          "delegate_agent_reachability": "Minta Zavorth Agent untuk mendiagnosis dan mengonfigurasi"
        }
      },
      "tlsFailure": {
        "title": "Kegagalan Handshake TLS / SSL",
        "desc": "Verifikasi sertifikat SSL/TLS gagal atau endpoint menyajikan HTTP polos pada HTTPS URL.",
        "choice": {
          "switch_to_http": "Ganti protokol ke HTTP polos",
          "allow_self_signed": "Terima sertifikat self-signed TLS untuk penyedia ini",
          "delegate_agent_tls": "Minta Zavorth Agent untuk mengonfigurasi parameter TLS"
        }
      },
      "authRejected": {
        "title": "Autentikasi Ditolak (HTTP 401)",
        "desc": "Penyedia menolak kredensial permintaan. Kunci API hilang, tidak valid, atau memerlukan format header otorisasi khusus.",
        "choice": {
          "update_api_key": "Sediakan atau perbarui kunci API",
          "custom_auth_header": "Ubah format header otorisasi",
          "disable_auth": "Gunakan mode tanpa autentikasi (Lokal / Tanpa kunci API)"
        }
      },
      "forbidden": {
        "title": "Akses Dilarang (HTTP 403)",
        "desc": "Server menerima permintaan tetapi menolak otorisasi. Ini mungkin menandakan kredit API tidak mencukupi, header organisasi hilang, atau pembatasan IP.",
        "choice": {
          "set_org_header": "Tambahkan header organisasi atau proyek",
          "update_api_key_forbidden": "Gunakan kunci API lain dengan izin yang lebih tinggi",
          "delegate_agent_forbidden": "Minta Zavorth Agent untuk menyelidiki izin API"
        }
      },
      "nonJson": {
        "title": "Respons Non-JSON Diterima",
        "desc": "Endpoint mengembalikan HTML atau teks biasa alih-alih JSON. URL dasar mungkin mengarah ke dasbor web alih-alih root API.",
        "choice": {
          "adjust_base_path": "Sesuaikan jalur URL API dasar",
          "switch_to_stdio": "Beralih ke protokol proses stdio command-line",
          "delegate_agent_nonjson": "Minta Zavorth Agent membuat adapter kustom"
        }
      },
      "noModelListing": {
        "title": "Penemuan Model Gagal (Tidak Ada Model Terdaftar)",
        "desc": "Endpoint tidak mengekspos endpoint standar /v1/models atau mengembalikan daftar model kosong.",
        "choice": {
          "custom_models_endpoint": "Tentukan jalur endpoint penemuan model alternatif",
          "manual_model_ids": "Masukkan ID model secara manual",
          "test_direct_chat_model": "Uji obrolan langsung dengan ID model tertentu",
          "delegate_agent_models": "Minta Zavorth Agent meneliti model yang tersedia"
        }
      },
      "unexpectedEnvelope": {
        "title": "Amplop Permintaan/Respons Tak Terduga",
        "desc": "Endpoint merespons dengan JSON, tetapi skema respons tidak cocok dengan format kawat standar yang kompatibel dengan OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Konfigurasikan pemetaan bidang deklaratif (Wire Schema Compiler)",
          "switch_known_protocol": "Beralih ke adapter protokol native yang dikenal",
          "delegate_agent_envelope": "Minta Zavorth Agent membuat adapter kustom (Door 3)"
        }
      }
    },
    "title": "Perute Model LLM"
  },
  "mnemos": {
    "description": "Fakta konteks, pengingat vektor semantik, dan penyimpanan pengetahuan cross-session.",
    "searchFacts": "Cari fakta yang diingat...",
    "recall": "Panggil Pengetahuan",
    "forget": "Lupakan Fakta",
    "totalFacts": "Total Fakta",
    "noFactsRecorded": "Belum ada fakta memori yang tercatat.",
    "title": "Memori Persisten Mnemos"
  },
  "kanban": {
    "title": "Matriks Kanban Swarm",
    "description": "Progresi tugas DAG secara real-time, penugasan pekerja, dan status perbaikan.",
    "inProgress": "Sedang Berjalan",
    "review": "Tinjauan",
    "autoRepairLane": "Perbaikan Otomatis",
    "done": "Selesai",
    "createTask": "Tugas Baru",
    "taskTitle": "Judul Tugas",
    "priority": "Prioritas",
    "backlog": "Daftar Tunggu"
  },
  "autoRepair": {
    "title": "Perbaikan Otomatis Loop Tertutup",
    "description": "Diagnosis otonom, pembuatan patch, validasi pengujian, dan pemulihan rollback.",
    "resolvingFailure": "Menyelesaikan kegagalan insiden...",
    "patchApplied": "Patch presisi diterapkan.",
    "testsPassing": "Tes verifikasi berhasil.",
    "rollbackRecovered": "Rollback presisi berhasil dipulihkan dengan aman.",
    "incidentHistory": "Riwayat Insiden"
  },
  "codeGraph": {
    "title": "Graf Basis Kode AST",
    "description": "Definisi simbol, dependensi pemanggil cross-file, dan analisis dampak.",
    "symbolsIndexed": "Simbol Terindeks",
    "callGraph": "Graf Pemanggilan",
    "impactAnalysis": "Analisis Dampak",
    "callerDependencies": "Dependensi Pemanggil"
  },
  "diffReview": {
    "title": "Tinjauan Diff Spekulatif",
    "description": "Penilaian risiko pra-commit, perlindungan kontrak, dan audit keamanan.",
    "riskRating": "Peringkat Risiko",
    "securityAudit": "Audit Keamanan",
    "secretCheck": "Pemeriksaan Kebocoran Rahasia",
    "breakingChanges": "Pemeriksaan Kontrak yang Rusak",
    "approved": "Disetujui",
    "rejected": "Ditolak"
  },
  "approvals": {
    "title": "Gerbang Keamanan Eksekusi",
    "description": "Tinjau dan setujui panggilan alat sensitif, penulisan file, dan eksekusi shell.",
    "pendingApprovals": "Persetujuan Tertunda",
    "approve": "Setujui",
    "reject": "Tolak",
    "riskLevel": "Tingkat Risiko",
    "commandPreview": "Pratinjau Perintah",
    "noPendingApprovals": "Tidak ada persetujuan tertunda yang diperlukan."
  },
  "settings": {
    "title": "Pengaturan Sistem",
    "language": "Bahasa",
    "theme": "Tema",
    "logLevel": "Level Log",
    "resetDefaults": "Kembalikan ke Bawaan"
  },
  "approval": {
    "prompt": {
      "hint": "Gunakan kontrol interaktif, balas dengan nomor opsi, atau jelaskan keputusan Anda dengan kata-kata sendiri.",
      "clarificationNeeded": "Saya tidak dapat menentukan keputusan Anda dengan pasti. Silakan pilih nomor opsi atau klik salah satu tombol.",
      "entry": "{ordinal}[{risk}] {label} — rujukan {ref}"
    },
    "choices": {
      "header": "Pilih cara menangani tindakan ini:",
      "once": "Jalankan sekali",
      "session": "Sesi ini",
      "always": "Selalu izinkan",
      "defer": "Tunda / Jeda",
      "deny": "Tolak",
      "other": "Sesuaikan / Kustom",
      "descriptions": {
        "once": "Izinkan eksekusi ini saja",
        "session": "Ingat untuk sesi saat ini",
        "always": "Ingat secara permanen untuk tool/pattern ini",
        "defer": "Jeda eksekusi tanpa memblokir atau membatalkan",
        "deny": "Blokir eksekusi segera",
        "other": "Berikan arahan pengarahan atau parameter yang diubah"
      }
    },
    "receipt": {
      "approved": "{ref} disetujui ({choice}).",
      "denied": "Persetujuan {ref} ditolak.",
      "notFound": "Tidak ada persetujuan tertunda untuk {ref}.",
      "resolvedApprovedElsewhere": "Diselesaikan di tempat lain: persetujuan {ref} telah disetujui di permukaan lain. Tidak ada tindakan yang diperlukan di sini.",
      "resolvedDeniedElsewhere": "Diselesaikan di tempat lain: persetujuan {ref} telah ditolak di permukaan lain. Tidak ada tindakan yang diperlukan di sini."
    },
    "bulk": {
      "approvedAll": "Semua persetujuan {count} disetujui ({choice}).",
      "deniedAll": "Persetujuan {count} ditolak.",
      "approvedPartial": "{resolved} dari {total} persetujuan disetujui ({choice}).",
      "deniedPartial": "{resolved} dari {total} persetujuan ditolak.",
      "notFound": "Tidak ada persetujuan tertunda untuk semua."
    },
    "other": {
      "armed": "Jelaskan jawaban Anda untuk {count} persetujuan tertunda; pesan berikutnya Anda akan ditangkap sebagai konteks keputusan.",
      "deniedWithReason": "Persetujuan {count} ditolak. Jawaban Anda telah diteruskan ke agen.",
      "referencedNotFound": "Tidak ada persetujuan tertunda ditemukan untuk persetujuan yang dirujuk."
    }
  },
  "connections": {
    "title": "Subsistem Koneksi Universal",
    "connectedSuccess": "Berhasil terhubung ke **{target}**!",
    "disconnectedSuccess": "Terputus dari **{target}**. Rahasia lokal telah dihapus.",
    "alreadyConnected": "Target **{target}** sudah terhubung (status: `connected`).",
    "notConnected": "Tidak terhubung ke '{target}'.",
    "unrecognizedTarget": "Target '{target}' tidak dikenali.",
    "rateLimitExceeded": "Batas laju terlampaui: Anda dapat menjalankan maksimal 10 perintah koneksi per menit. Harap tunggu.",
    "apiKeyPrompt": "Untuk menghubungkan **{target}**, berikan {label} Anda:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Untuk menghubungkan **{target}**, tentukan jalur direktori lokal:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Untuk menyelesaikan otorisasi perangkat untuk **{target}**:\n1. Buka: {url}\n2. Masukkan kode pemasangan: `{code}`",
    "catalogTitle": "Katalog Koneksi yang Tersedia",
    "noActiveConnections": "Tidak ditemukan koneksi aktif.\n\n• Hubungkan integrasi: `/connect <target>`\n• Lihat katalog yang tersedia: `/connections catalog`",
    "usageConnect": "**Penggunaan Perintah Hubungkan:**\n`/connect <target> [credential]`\n\n**Contoh:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nGunakan `/connections catalog` untuk melihat semua target yang tersedia.",
    "usageDisconnect": "Penggunaan: `/disconnect <target>`\nContoh: `/disconnect stripe`",
    "handshakeInProgress": "Handshake koneksi sedang berlangsung untuk target ini.",
    "pathVerificationFailed": "❌ Verifikasi jalur gagal untuk **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Ping verifikasi gagal untuk **{target}**: {details}",
    "oauthClickLink": "🔗 **Hubungkan {target}:**\nKlik tautan di bawah untuk mengotorisasi Zavorth:\n[Otorisasi {target}]({url})",
    "oauthEnded": "⚠️ Otorisasi OAuth berakhir untuk **{target}**: {details}",
    "activeConnectionsHeader": "**Koneksi Aktif Anda ({count}):**",
    "catalogEmpty": "Saat ini tidak ada target yang tersedia di katalog koneksi.",
    "statusHeader": "**Status Kesehatan Koneksi:**",
    "statusEmpty": "Tidak ada koneksi aktif untuk dilaporkan statusnya.",
    "guidanceLabel": "💡 **Panduan:**",
    "reconnectHint": "• Untuk menghubungkan kembali atau memperbarui kredensial: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Untuk memutuskan koneksi: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Direktori lokal diverifikasi di: `{path}`",
    "credentialsVaultSuffix": "Kredensial dienkripsi dan disimpan dengan aman di brankas.",
    "secretStoreFailed": "❌ Gagal menyimpan kredensial terenkripsi untuk **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Hubungkan {target} (Alur Kode Perangkat):**\n1. Buka tautan otorisasi: {url}\n2. Konfirmasikan otorisasi di peramban Anda.\n3. Zavorth akan menyelesaikan handshake secara otomatis.",
    "missingDeviceVerificationUrl": "Verifikasi perangkat URL tidak ditemukan",
    "oauthConnectedSuccess": "✅ Berhasil terhubung ke **{target}** melalui OAuth2!",
    "oauthExchangeFailed": "❌ Pertukaran token OAuth gagal untuk **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Gagal memulai listener callback OAuth: {details}",
    "oauthConfigActive": "Konfigurasi OAuth untuk **{target}** aktif.",
    "catalogConnectHint": "Untuk menghubungkan target apa pun, ketik: `/connect <target>`",
    "healthLabel": "Kesehatan",
    "authLabel": "Autentikasi",
    "connectedAtLabel": "Terhubung Pada",
    "disconnectServiceHint": "• Putuskan layanan: `/disconnect <target>`",
    "statusLabel": "Keadaan"
  },
  "bot": {
    "toneUpdated": "Postur persona diperbarui untuk {id}.",
    "memoryInspected": "Graf memori untuk {id}: {count} entri.",
    "memoryCleared": "Memori dibersihkan untuk {id}.",
    "pipelineStarted": "Pipeline diaktifkan: {chain}.",
    "invalidSyntax": "Sintaks tidak valid. Format yang diharapkan: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} tidak ditemukan dalam registri."
  },
  "commands": {
    "redeem": {
      "title": "Penukaran Kupon",
      "missing_summary": "Kode kupon tidak ada.",
      "missing_code": "Harap berikan kode kupon: /tukarkan <CODE>",
      "failed_title": "Penukaran Gagal",
      "success_title": "Kupon Berhasil Ditebus!",
      "permissions_granted": "Izin Diberikan",
      "view_menu": "Lihat Menu Baru",
      "usage_title": "Petunjuk Penggunaan",
      "success": "Kupon \"{label}\" berhasil ditukarkan. Izin diperbarui.",
      "failed": "Penukaran gagal: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Persetujuan diperlukan: {subject}",
      "useButtons": "Gunakan tombol di bawah, atau balas dengan {approve} · {reject}.",
      "noButtons": "Permukaan ini tidak memiliki tombol yang dapat diklik. Balas dengan:",
      "listPending": "/perm — daftar persetujuan yang tertunda",
      "actions": {
        "approve": {
          "once": "✓ Setujui",
          "session": "✓ Setujui untuk sesi ini",
          "workspace": "✓ Setujui untuk ruang kerja ini",
          "persistent": "✓ Setujui secara permanen"
        },
        "reject": "✗ Tolak"
      },
      "queueTitle": "Persetujuan tertunda ({count})",
      "item": "Butir #{ordinal} · {subject}",
      "ref": "Rujukan: {shortId}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Tidak dapat menerapkan perubahan ke {path}. File yang sudah ditulis telah dikembalikan ke konten sebelumnya.",
        "change_id_not_found": "ID perubahan tidak ditemukan. Tidak ada yang dikembalikan.",
        "change_id_other_user": "Perubahan ini dibuat oleh pengguna lain yang berwenang dan tidak dapat dikembalikan di sini.",
        "changeset_applied": "Changeset diterapkan pada {count} file.",
        "changeset_failed": "Tidak dapat menyelesaikan penerapan changeset.",
        "file_changed": "File {path} berubah sejak pratinjau dibuat. Buat pratinjau baru untuk menghindari penerapan patch yang kedaluwarsa.",
        "rollback_completed": "Rollback selesai: {count} file dipulihkan.",
        "rollback_interrupted": "Rollback terhenti di {path}: {reason}. File yang sudah diproses tetap dipulihkan.",
        "validation_failed_again": "Validasi gagal lagi untuk {path}. Perubahan tidak diterapkan."
      },
      "preview": {
        "build_failed": "Validasi build mendalam gagal: {reason}",
        "change_blocked": "Perubahan diblokir untuk {path}: {reason}",
        "changeset_validation_failed": "Validasi gagal untuk {path}; pratinjau tidak dibuat.",
        "deep_validation_blocked": "Validasi mendalam memblokir perubahan untuk {path}.",
        "inform_goal": "Jelaskan tujuan yang ingin dicapai oleh selfmod.",
        "no_safe_files": "Tidak ditemukan file aman untuk dimodifikasi bagi tujuan ini.",
        "no_registry": "Pratinjau tercatat. Runtime ini tidak memiliki registri persetujuan terpusat, jadi tidak ada yang perlu diputuskan di sini."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Pencadangan",
      "reset": "Setel ulang status"
    },
    "channels": {
      "description": "Kanal terhubung",
      "doctor": "Diagnostik kanal",
      "gateway": "Gerbang kanal",
      "message": "Kirim pesan kanal",
      "pair": "Pasangkan kanal",
      "status": "Status kanal",
      "webhooks": "Webhook kanal"
    },
    "chat": {
      "description": "Mengobrol dengan agen"
    },
    "config": {
      "description": "Konfigurasi",
      "locale": "Pengaturan bahasa",
      "rules": "Aturan",
      "setup": "Pengaturan terbimbing",
      "skin": "Tampilan"
    },
    "daemon": {
      "deploy": "Terapkan daemon",
      "description": "Siklus hidup daemon",
      "start": "Mulai daemon",
      "status": "Status daemon",
      "stop": "Hentikan daemon"
    },
    "docs": {
      "description": "Dokumentasi"
    },
    "doctor": {
      "description": "Diagnostik sistem",
      "dns": "Pemeriksaan DNS",
      "explain": "Jelaskan pemeriksaan",
      "proxy": "Pemeriksaan proxy"
    },
    "help": {
      "description": "Bantuan perintah"
    },
    "home": {
      "description": "Status ringkas dan langkah berikutnya"
    },
    "install": {
      "browse": "Jelajahi add-on",
      "description": "Instal add-on",
      "packages": "Kelola paket",
      "plugins": "Kelola plugin",
      "skills": "Kelola keterampilan"
    },
    "memory": {
      "description": "Lapisan memori",
      "search": "Cari di memori"
    },
    "network": {
      "description": "Jaringan",
      "nodes": "Node mesh",
      "satellite": "Satelit"
    },
    "security": {
      "description": "Keamanan",
      "pairing": "Pemasangan",
      "qr": "Kode QR",
      "sandbox": "Kotak pasir",
      "secrets": "Rahasia"
    },
    "tasks": {
      "board": "Papan tugas",
      "cron": "Tugas terjadwal",
      "description": "Tugas dan otomasi",
      "goals": "Tujuan",
      "swarm": "Pekerjaan paralel",
      "workflows": "Alur kerja"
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
          "preview": "Pratinjau tindakan"
        },
        "approvals": {
          "open": "Tinjau persetujuan"
        },
        "diff": {
          "open": "Buka perbedaan"
        },
        "ide": {
          "open": "Buka di editor"
        },
        "providers": {
          "pick": "Pilih model"
        },
        "sandbox": {
          "status": "Status kotak pasir"
        },
        "satellite": {
          "foundation": "Periksa fondasi perangkat"
        },
        "swarm": {
          "cloud-pool": "Periksa kolam cloud swarm",
          "configure": "Konfigurasi run swarm",
          "plan": "Rencanakan pekerjaan paralel"
        },
        "voice": {
          "toggle": "Alihkan aktf suara"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanal",
        "config": "Konfigurasi",
        "core": "Utama",
        "operations": "Operasi",
        "plugins": "Plugin",
        "runtime": "Masa jalan",
        "security": "Keamanan",
        "system": "Sistem"
      }
    },
    "panel": {
      "backupHint": "Jalankan `zavorth backup create` untuk membuat snapshot.",
      "channelsHint": "Jalankan `zavorth channels <name> pair` untuk memasangkan kanal.",
      "channelsStatus": "Inventaris kanal disediakan oleh jalur asli `zavorth channels`.",
      "chatHint": "Jalankan `zavorth chat` untuk memulai permukaan chat terminal.",
      "chatStatus": "Sesi chat interaktif diluncurkan oleh runtime agen.",
      "configHint": "Jalankan `zavorth config setup` untuk wizard terbimbing.",
      "daemonHint": "Jalankan `zavorth daemon start` untuk meluncurkan runtime 24/7.",
      "daemonStatus": "Siklus hidup daemon disediakan oleh jalur asli `zavorth daemon`.",
      "docsHint": "Pembuatan dokumentasi ditangani oleh layanan docs.",
      "doctorHint": "Jalankan `zavorth doctor` untuk pemeriksaan kesehatan, jaringan, dan basis data.",
      "doctorStatus": "Diagnostik sistem penuh disediakan oleh jalur asli `zavorth doctor`.",
      "helpHint": "Jalankan `zavorth <command>` atau tekan / di dalam chat.",
      "installHint": "Jalankan `zavorth install plugins` atau `zavorth install skills` untuk mengelola add-on.",
      "memoryHint": "Pencarian dan pemeriksaan memori ditangani oleh layanan mnemos.",
      "networkHint": "Node mesh, satelit, dan DNS diperiksa di sini.",
      "securityHint": "Jalankan `zavorth secrets` atau `zavorth sandbox` untuk status langsung.",
      "securityStatus": "Status vault dan kotak pasir disediakan oleh jalur keamanan asli.",
      "tasksHint": "Papan tugas, alur kerja, tujuan, dan cron dikelola di sini.",
      "versionHint": "Jalankan `zavorth doctor` untuk diagnostik sistem penuh.",
      "versionStatus": "Versi produk dilaporkan oleh jalur asli `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter mengirim. Shift+Enter menambah baris. / membuka perintah. v mengalihkan suara.",
      "multilineHint": "Shift+Enter untuk baris baru",
      "opsHint": "Tab berpindah bagian. a menyetujui. r menolak. d menunda. Ctrl+C menghentikan dengan aman.",
      "placeholder": "Tanya Zavorth",
      "section": {
        "approvals": "Persetujuan",
        "channels": "Kanal",
        "chat": "Obrolan",
        "diffs": "Perbedaan",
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

/**
 * Generated builtin catalog for "tr" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const tr: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth kanalları",
    "envReadiness": "Ortam hazırlığı (token mevcut, değerler gizli):",
    "nextSteps": "Sonraki adımlar:",
    "tokenEnvSet": "ortam token ayarlı",
    "notSet": "ayarlı değil",
    "channelManifests": "Yetenek manifestleri (kanal etiketli):",
    "noChannelManifests": "Kanal etiketli yetenek manifesti bulunamadı.",
    "tagline": "Yerel öncelikli yönetilen yapay zekâ ajanı çalışma zamanı",
    "usage": "Kullanım:",
    "usageHome": "ürün ana sayfası (çevrimdışı)",
    "usageCapability": "bir yetenek çalıştır",
    "usageCode": "Code TUI aç",
    "usageHelp": "bu ekran",
    "usageVersion": "sürümü yazdır",
    "quickStart": "Hızlı başlangıç:",
    "qsDoctor": "terminal hazırlığını teşhis et",
    "qsSetup": "sağlayıcıları ve güveni yapılandır",
    "qsStart": "yönetilen çalışma zamanını başlat",
    "qsProviders": "sağlayıcı durumu",
    "qsHome": "kısa durum ve sonraki adım",
    "qsCapabilities": "tam komut listesi",
    "codeTui": "Kod TUI:",
    "codeShell": "kodlama kabuğu (etkileşimli)",
    "codeVersion": "Code TUI sürümü",
    "commands": "Komutlar:",
    "moreCount": "+{count} daha",
    "more": "Daha fazla: zavorth capabilities",
    "panelHelp": "Zavorth yardımı"
  },
  "common": {
    "save": "Kaydet",
    "saving": "Kaydediliyor...",
    "cancel": "İptal",
    "close": "Kapat",
    "confirm": "Onayla",
    "delete": "Sil",
    "refresh": "Yenile",
    "retry": "Tekrar Dene",
    "search": "Ara...",
    "loading": "Yükleniyor...",
    "create": "Oluştur",
    "creating": "Oluşturuluyor...",
    "clear": "Temizle",
    "enabled": "Etkin",
    "disabled": "Devre Dışı",
    "active": "Aktif",
    "inactive": "Pasif",
    "status": "Durum",
    "actions": "Eylemler",
    "details": "Ayrıntılar",
    "error": "Hata",
    "success": "Başarılı",
    "none": "Yok"
  },
  "app": {
    "title": "Zavorth Masaüstü",
    "tagline": "Otonom Yapay Zeka Geliştirme Paketi",
    "chat": "Sohbet",
    "files": "Dosyalar",
    "approvals": "Onaylar",
    "memory": "Mnemos Belleği",
    "plugins": "Eklentiler",
    "channels": "Kanallar",
    "settings": "Ayarlar",
    "workboard": "Kanban Matrisi",
    "automations": "Otomasyonlar",
    "analytics": "Analitik"
  },
  "chat": {
    "placeholder": "Zavorth'e istediğinizi sorun veya bir kodlama görevi atayın...",
    "send": "Gönder",
    "stop": "Durdur",
    "clearHistory": "Geçmişi Temizle",
    "emptyState": "Henüz mesaj yok. Başlamak için bir istem gönderin.",
    "tokens": "belirteç",
    "thinking": "Düşünüyor...",
    "errorOccurred": "Yanıt oluşturulurken bir hata oluştu."
  },
  "channels": {
    "title": "Çok Kanallı Ağ Geçidi",
    "description": "Harici mesajlaşma platformu köprülerini yapılandırın ve izleyin.",
    "primaryChannel": "Birincil Kanal",
    "telegram": "Telegram Ağ Geçidi",
    "discord": "Discord Ağ Geçidi",
    "slack": "Slack Ağ Geçidi",
    "whatsapp": "WhatsApp Ağ Geçidi",
    "web": "Web Konsolu",
    "notConfigured": "Yapılandırılmadı",
    "connected": "Bağlı",
    "disconnected": "Bağlantı Kesildi"
  },
  "providers": {
    "title": "LLM Model Yönlendiricisi",
    "description": "Birincil AI sağlayıcılarını, API kimlik bilgilerini ve yedek yönlendirmeyi yapılandırın.",
    "primaryProvider": "Birincil Sağlayıcı",
    "primaryModel": "Birincil Model",
    "fallbackModel": "Yedek Model",
    "apiKey": "API Anahtarı",
    "saveRoute": "Rotayı Kaydet",
    "savedSuccessfully": "AI rotası başarıyla kaydedildi.",
    "saveFailed": "AI rota yapılandırması kaydedilemedi.",
    "interview": {
      "choices": {
        "title": "Kullanılabilir Eylemler:"
      },
      "unreachable": {
        "title": "Sağlayıcı Uç Noktasına Ulaşılamıyor",
        "desc": "Belirtilen temel URL ağ üzerinden erişilemedi. Lütfen ana bilgisayarı, bağlantı noktasını veya ağ bağlantısını doğrulayın.",
        "choice": {
          "fix_base_url": "Temel URL veya hostname/port güncelle",
          "retry_reachability": "Bağlantıyı yeniden dene",
          "delegate_agent_reachability": "Zavorth Agent'tan tanılamasını ve yapılandırmasını iste"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL El Sıkışma Hatası",
        "desc": "SSL/TLS sertifika doğrulaması başarısız oldu veya uç nokta, HTTPS URL üzerinde düz HTTP sunuyor.",
        "choice": {
          "switch_to_http": "Protokolü düz HTTP olarak değiştir",
          "allow_self_signed": "Bu sağlayıcı için self-signed TLS sertifikalarını kabul et",
          "delegate_agent_tls": "Zavorth Agent'tan TLS parametrelerini yapılandırmasını iste"
        }
      },
      "authRejected": {
        "title": "Kimlik Doğrulama Reddedildi (HTTP 401)",
        "desc": "Sağlayıcı istek kimlik bilgilerini reddetti. API anahtarı eksik, geçersiz veya özel bir yetkilendirme üst bilgisi biçimi gerektiriyor.",
        "choice": {
          "update_api_key": "API anahtarı sağlayın veya güncelleyin",
          "custom_auth_header": "Yetkilendirme üst bilgisi biçimini değiştir",
          "disable_auth": "Kimlik doğrulamasız modu kullan (Yerel / API anahtarı yok)"
        }
      },
      "forbidden": {
        "title": "Erişim Yasaklandı (HTTP 403)",
        "desc": "Sunucu isteği aldı ancak yetkilendirmeyi reddetti. Bu, yetersiz API kredileri, eksik kuruluş üst bilgileri veya IP kısıtlamaları anlamına gelebilir.",
        "choice": {
          "set_org_header": "Kuruluş veya proje üst bilgisi ekle",
          "update_api_key_forbidden": "Yükseltilmiş izinlere sahip farklı bir API anahtarı kullan",
          "delegate_agent_forbidden": "Zavorth Agent'tan API izinlerini araştırmasını iste"
        }
      },
      "nonJson": {
        "title": "JSON Olmayan Yanıt Alındı",
        "desc": "Uç nokta, JSON yerine HTML veya düz metin döndürdü. Temel URL, API kökü yerine bir web panosuna işaret ediyor olabilir.",
        "choice": {
          "adjust_base_path": "Temel URL API yolunu ayarla",
          "switch_to_stdio": "command-line stdio süreç protokolüne geç",
          "delegate_agent_nonjson": "Zavorth Agent'ten özel bağdaştırıcı yazmasını iste"
        }
      },
      "noModelListing": {
        "title": "Model Keşfi Başarısız Oldu (Hiçbir Model Listelenmedi)",
        "desc": "Uç nokta standart bir /v1/models uç noktası sunmuyor veya boş bir model listesi döndürdü.",
        "choice": {
          "custom_models_endpoint": "Alternatif model keşfi uç nokta yolunu belirt",
          "manual_model_ids": "Model kimliklerini/kimliğini elle gir",
          "test_direct_chat_model": "Belirli bir model kimliğiyle doğrudan sohbeti test et",
          "delegate_agent_models": "Zavorth Agent'ten mevcut modelleri araştırmasını iste"
        }
      },
      "unexpectedEnvelope": {
        "title": "Beklenmeyen İstek/Yanıt Zarfı",
        "desc": "Uç nokta JSON ile yanıt verdi, ancak yanıt şeması standart OpenAI uyumlu hat biçimiyle eşleşmiyor.",
        "choice": {
          "declarative_wire_mapping": "Bildirimsel alan eşlemesini yapılandır (Wire Schema Compiler)",
          "switch_known_protocol": "Bilinen bir yerel protokol bağdaştırıcısına geç",
          "delegate_agent_envelope": "Zavorth Agent'ten özel bağdaştırıcı yazmasını iste (Kapı 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Kalıcı Bellek",
    "description": "Bağlam bilgileri, anlamsal vektör hatırlama ve cross-session bilgi depolama.",
    "searchFacts": "Hatırlanan bilgilerde ara...",
    "recall": "Bilgiyi Hatırla",
    "forget": "Bilgiyi Unut",
    "totalFacts": "Toplam Bilgiler",
    "noFactsRecorded": "Henüz bellek bilgisi kaydedilmedi."
  },
  "kanban": {
    "title": "Sürü Kanban Matrisi",
    "description": "Gerçek zamanlı görev DAG ilerlemesi, çalışan atamaları ve onarım durumları.",
    "backlog": "Bekleyenler",
    "inProgress": "Devam Ediyor",
    "review": "İnceleme",
    "autoRepairLane": "Otomatik Onarım",
    "done": "Tamamlandı",
    "createTask": "Yeni Görev",
    "taskTitle": "Görev Başlığı",
    "priority": "Öncelik"
  },
  "autoRepair": {
    "title": "Kapalı Döngü Otomatik Onarım",
    "description": "Otonom teşhis, yama oluşturma, test doğrulama ve geri alma kurtarma.",
    "resolvingFailure": "Olay arızası çözülüyor...",
    "patchApplied": "Hassas yama uygulandı.",
    "testsPassing": "Doğrulama testleri başarılı.",
    "rollbackRecovered": "Hassas geri alma güvenli şekilde geri yüklendi.",
    "incidentHistory": "Olay Geçmişi"
  },
  "codeGraph": {
    "title": "AST Kod Tabanı Grafiği",
    "description": "Sembol tanımları, cross-file çağıran bağımlılıkları ve etki analizi.",
    "symbolsIndexed": "Dizinlenen Semboller",
    "callGraph": "Çağrı Grafiği",
    "impactAnalysis": "Etki Analizi",
    "callerDependencies": "Çağıran Bağımlılıkları"
  },
  "diffReview": {
    "title": "Spekülatif Diff İncelemesi",
    "description": "Commit öncesi risk puanlaması, sözleşme koruması ve güvenlik denetimi.",
    "riskRating": "Risk Derecelendirmesi",
    "securityAudit": "Güvenlik Denetimi",
    "secretCheck": "Gizli Bilgi Sızıntısı Kontrolü",
    "breakingChanges": "Sözleşme Bozucu Değişiklik Kontrolü",
    "approved": "Onaylandı",
    "rejected": "Reddedildi"
  },
  "approvals": {
    "title": "Yürütme Güvenlik Kapısı",
    "description": "Hassas araç çağrılarını, dosya yazmalarını ve kabuk yürütmelerini inceleyin ve onaylayın.",
    "pendingApprovals": "Bekleyen Onaylar",
    "approve": "Onayla",
    "reject": "Reddet",
    "riskLevel": "Risk Seviyesi",
    "commandPreview": "Komut Önizlemesi",
    "noPendingApprovals": "Bekleyen onay gerekli değil."
  },
  "settings": {
    "title": "Sistem Ayarları",
    "language": "Dil",
    "theme": "Tema",
    "logLevel": "Günlük Düzeyi",
    "resetDefaults": "Varsayılanlara Sıfırla"
  },
  "approval": {
    "prompt": {
      "hint": "Etkileşimli kontrolleri kullanın, seçenek numarasıyla yanıt verin veya kararınızı kendi sözcüklerinizle açıklayın.",
      "clarificationNeeded": "Kararınızı kesin olarak belirleyemedim. Lütfen bir seçenek numarası seçin veya düğmelerden birine tıklayın.",
      "entry": "{ordinal}[{risk}] {label} — ref. {ref}"
    },
    "choices": {
      "header": "Bu eylemin nasıl ele alınacağını seçin:",
      "once": "Bir kez çalıştır",
      "session": "Bu oturum",
      "always": "Her zaman izin ver",
      "defer": "Ertele / Duraklat",
      "deny": "Reddet",
      "other": "Ayarla / Özel",
      "descriptions": {
        "once": "Yalnızca bu yürütmeye izin ver",
        "session": "Geçerli oturum için hatırla",
        "always": "Bu tool/pattern için kalıcı olarak hatırla",
        "defer": "Engellemeden veya iptal etmeden yürütmeyi duraklat",
        "deny": "Yürütmeyi hemen engelle",
        "other": "Yönlendirme talimatları veya değiştirilmiş parametreler sağlayın"
      }
    },
    "receipt": {
      "approved": "Onaylandı {ref} ({choice}).",
      "denied": "Onay reddedildi {ref}.",
      "notFound": "{ref} için bekleyen onay bulunamadı.",
      "resolvedApprovedElsewhere": "Başka yerde çözüldü: {ref} onayı başka bir yüzeyde onaylandı. Burada herhangi bir işlem gerekmez.",
      "resolvedDeniedElsewhere": "Başka yerde çözüldü: {ref} onayı başka bir yüzeyde reddedildi. Burada herhangi bir işlem gerekmez."
    },
    "bulk": {
      "approvedAll": "Tüm {count} onay(lar)ı onaylandı ({choice}).",
      "deniedAll": "{count} onay(lar)ı reddedildi.",
      "approvedPartial": "{total} onay(lar)ından {resolved} tanesi onaylandı ({choice}).",
      "deniedPartial": "{total} onay(lar)ından {resolved} tanesi reddedildi.",
      "notFound": "Tümü için bekleyen onay bulunamadı."
    },
    "other": {
      "armed": "{count} bekleyen onay(lar)ı için yanıtınızı açıklayın; bir sonraki mesajınız karar bağlamı olarak kaydedilecektir.",
      "deniedWithReason": "{count} onay(lar)ı reddedildi. Yanıtınız aracıya iletildi.",
      "referencedNotFound": "Başvurulan onaylar için bekleyen onay bulunamadı."
    }
  },
  "connections": {
    "title": "Evrensel Bağlantı Alt Sistemi",
    "connectedSuccess": "**{target}** başarıyla bağlandı!",
    "disconnectedSuccess": "**{target}** bağlantısı kesildi. Yerel gizli bilgiler temizlendi.",
    "alreadyConnected": "Hedef **{target}** zaten bağlı (durum: `connected`).",
    "notConnected": "'{target}' hedefine bağlı değil.",
    "unrecognizedTarget": "Hedef '{target}' tanınmıyor.",
    "rateLimitExceeded": "Hız sınırı aşıldı: Dakikada en fazla 10 bağlantı komutu çalıştırabilirsiniz. Lütfen bekleyin.",
    "apiKeyPrompt": "**{target}** bağlanmak için {label} bilginizi girin:\n`/connect {id} <your_key>`",
    "localPathPrompt": "**{target}** bağlanmak için yerel dizin yolunu belirtin:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "**{target}** için cihaz yetkilendirmesini tamamlamak üzere:\n1. Açın: {url}\n2. Eşleştirme kodunu girin: `{code}`",
    "catalogTitle": "Mevcut Bağlantı Kataloğu",
    "noActiveConnections": "Aktif bağlantı bulunamadı.\n\n• Bir entegrasyon bağlayın: `/connect <target>`\n• Mevcut kataloğu görüntüleyin: `/connections catalog`",
    "usageConnect": "**Bağlan Komutu Kullanımı:**\n`/connect <target> [credential]`\n\n**Örnekler:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nTüm mevcut hedefleri görüntülemek için `/connections catalog` kullanın.",
    "usageDisconnect": "Kullanım: `/disconnect <target>`\nÖrnek: `/disconnect stripe`",
    "handshakeInProgress": "Bu hedef için zaten devam eden bir bağlantı el sıkışması var.",
    "pathVerificationFailed": "❌ **{target}** için yol doğrulaması başarısız oldu: {details}",
    "apiKeyVerificationFailed": "❌ **{target}** için doğrulama pingi başarısız oldu: {details}",
    "oauthClickLink": "🔗 **{target} Bağlan:**\nZavorth yetkilendirmek için aşağıdaki bağlantıya tıklayın:\n[{target} Yetkilendir]({url})",
    "oauthEnded": "⚠️ OAuth yetkilendirmesi **{target}** için sona erdi: {details}",
    "activeConnectionsHeader": "**Aktif Bağlantılarınız ({count}):**",
    "catalogEmpty": "Bağlantı kataloğunda şu anda mevcut hedef yok.",
    "statusHeader": "**Bağlantı Sağlık Durumu:**",
    "statusEmpty": "Durum bildirilecek aktif bağlantı yok.",
    "guidanceLabel": "💡 **Rehberlik:**",
    "reconnectHint": "• Yeniden bağlanmak veya kimlik bilgilerini yükseltmek için: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Bağlantıyı kesmek için: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Yerel dizin şu konumda doğrulandı: `{path}`",
    "credentialsVaultSuffix": "Kimlik bilgileri şifrelendi ve kasada güvenle saklandı.",
    "secretStoreFailed": "❌ **{target}** için şifrelenmiş kimlik bilgileri saklanamadı: {details}",
    "deviceCodeFlowInstructions": "🔑 **{target} Bağlan (Cihaz Kodu Akışı):**\n1. Yetkilendirme bağlantısını açın: {url}\n2. Tarayıcınızda yetkilendirmeyi onaylayın.\n3. Zavorth el sıkışmayı otomatik olarak tamamlayacaktır.",
    "missingDeviceVerificationUrl": "Cihaz doğrulama URL eksik",
    "oauthConnectedSuccess": "✅ **{target}** üzerinden OAuth2 bağlantısı başarıyla kuruldu!",
    "oauthExchangeFailed": "❌ **{target}** için OAuth token değişimi başarısız oldu: {details}",
    "oauthListenerFailed": "⚠️ OAuth geri arama dinleyicisi başlatılamadı: {details}",
    "oauthConfigActive": "**{target}** için OAuth yapılandırması aktif.",
    "catalogConnectHint": "Herhangi bir hedefe bağlanmak için şunu yazın: `/connect <target>`",
    "statusLabel": "Durum",
    "healthLabel": "Sağlık",
    "authLabel": "Kimlik Doğrulama",
    "connectedAtLabel": "Bağlanma Zamanı",
    "disconnectServiceHint": "• Bir hizmetin bağlantısını kes: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "{id} için kişilik duruşu güncellendi.",
    "memoryInspected": "{id} için bellek grafiği: {count} kayıt.",
    "memoryCleared": "{id} için bellek temizlendi.",
    "pipelineStarted": "Pipeline devreye alındı: {chain}.",
    "invalidSyntax": "Geçersiz sözdizimi. Beklenen biçim: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "{id} kişiliği kayıt defterinde bulunamadı."
  },
  "commands": {
    "redeem": {
      "title": "Kupon Kullanımı",
      "missing_summary": "Kupon kodu eksik.",
      "missing_code": "Lütfen kupon kodunu girin: /redeem <CODE>",
      "failed_title": "Kullanım Başarısız",
      "success_title": "Kupon Başarıyla Kullanıldı!",
      "permissions_granted": "İzinler Verildi",
      "view_menu": "Yeni Menüyü Görüntüle",
      "usage_title": "Kullanım Talimatları",
      "success": "\"{label}\" kuponu başarıyla kullanıldı. İzinler güncellendi.",
      "failed": "Kullanım başarısız: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Onay gerekli: {subject}",
      "item": "Öğe #{ordinal} · {subject}",
      "useButtons": "Aşağıdaki düğmeleri kullanın veya {approve} · {reject} ile yanıtlayın.",
      "noButtons": "Bu yüzeyde tıklanabilir düğme yok. Şununla yanıtlayın:",
      "listPending": "/perm — bekleyen onayları listele",
      "actions": {
        "approve": {
          "once": "✓ Onayla",
          "session": "✓ Bu oturum için onayla",
          "workspace": "✓ Bu çalışma alanı için onayla",
          "persistent": "✓ Kalıcı olarak onayla"
        },
        "reject": "✗ Reddet"
      },
      "queueTitle": "Bekleyen onaylar ({count})",
      "ref": "Referans: {shortId}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Değişiklik {path} üzerine uygulanamadı. Zaten yazılmış olan dosyalar önceki içeriklerine geri yüklendi.",
        "change_id_not_found": "Değişiklik kimliği bulunamadı. Hiçbir şey geri alınmadı.",
        "change_id_other_user": "Bu değişiklik başka bir yetkili kullanıcı tarafından oluşturuldu ve burada geri alınamaz.",
        "changeset_applied": "Değişiklik kümesi {count} dosya genelinde uygulandı.",
        "changeset_failed": "Değişiklik kümesi uygulaması tamamlanamadı.",
        "file_changed": "{path} dosyası, önizleme oluşturulduktan sonra değişti. Eski bir yamayı uygulamamak için yeni bir önizleme oluşturun.",
        "rollback_completed": "Geri alma tamamlandı: {count} dosya geri yüklendi.",
        "rollback_interrupted": "Geri alma {path} konumunda kesildi: {reason}. Zaten işlenen dosyalar geri yüklenmiş durumda kalır.",
        "validation_failed_again": "Doğrulama {path} için tekrar başarısız oldu. Değişiklik uygulanmadı."
      },
      "preview": {
        "build_failed": "Derin derleme doğrulaması başarısız oldu: {reason}",
        "change_blocked": "{path} için değişiklik engellendi: {reason}",
        "changeset_validation_failed": "{path} için doğrulama başarısız oldu; önizleme oluşturulmadı.",
        "deep_validation_blocked": "Derin doğrulama, {path} için değişikliği engelledi.",
        "inform_goal": "Selfmod'un ulaşmasını istediğiniz hedefi tanımlayın.",
        "no_safe_files": "Bu hedef için değiştirilebilecek güvenli dosya bulunamadı.",
        "no_registry": "Önizleme kaydedildi. Bu çalışma ortamında merkezi bir onay kaydı yok, bu yüzden burada karar verilecek bir şey yok."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Yedek",
      "reset": "Durumu sıfırla"
    },
    "channels": {
      "description": "Bağlı kanallar",
      "doctor": "Kanal tanılama",
      "gateway": "Kanal ağ geçidi",
      "message": "Kanal mesajı gönder",
      "pair": "Kanal eşleştir",
      "status": "Kanal durumu",
      "webhooks": "Kanal web kancaları"
    },
    "chat": {
      "description": "Ajanla sohbet"
    },
    "config": {
      "description": "Yapılandırma",
      "locale": "Dil ayarları",
      "rules": "Kurallar",
      "setup": "Rehberli kurulum",
      "skin": "Görünüm"
    },
    "daemon": {
      "deploy": "Daemonu dağıt",
      "description": "Daemon yaşam döngüsü",
      "start": "Daemonu başlat",
      "status": "Daemon durumu",
      "stop": "Daemonu durdur"
    },
    "docs": {
      "description": "Belgelendirme"
    },
    "doctor": {
      "description": "Sistem tanılama",
      "dns": "DNS kontrolü",
      "explain": "Kontrolu açıkla",
      "proxy": "Vekil sunucu kontrolü"
    },
    "help": {
      "description": "Komut yardımı"
    },
    "home": {
      "description": "Kısa durum ve sonraki adım"
    },
    "install": {
      "browse": "Eklentilere göz at",
      "description": "Eklenti kur",
      "packages": "Paketleri yönet",
      "plugins": "Eklentileri yönet",
      "skills": "Yetenekleri yönet"
    },
    "memory": {
      "description": "Bellek katmanı",
      "search": "Bellekte ara"
    },
    "network": {
      "description": "Ağ",
      "nodes": "Ağ düğümleri",
      "satellite": "Uydu"
    },
    "security": {
      "description": "Güvenlik",
      "pairing": "Eşleştirme",
      "qr": "QR kodları",
      "sandbox": "Kum havuzu",
      "secrets": "Sırlar"
    },
    "tasks": {
      "board": "Görev panosu",
      "cron": "Zamanlanmış görevler",
      "description": "Görevler ve otomasyon",
      "goals": "Hedefler",
      "swarm": "Paralel çalışma",
      "workflows": "İş akışları"
    },
    "version": {
      "description": "Ürün sürümü"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Eylem ara",
          "preview": "Eylemi önizle"
        },
        "approvals": {
          "open": "Onayları incele"
        },
        "diff": {
          "open": "Farklılıkları aç"
        },
        "ide": {
          "open": "Düzenleyicide aç"
        },
        "providers": {
          "pick": "Model seç"
        },
        "sandbox": {
          "status": "Kum havuzu durumu"
        },
        "satellite": {
          "foundation": "Cihaz altyapısını kontrol et"
        },
        "swarm": {
          "cloud-pool": "Sürü bulut havuzunu kontrol et",
          "configure": "Sürü çalışmasını yapılandır",
          "plan": "Paralel çalışmayı planla"
        },
        "voice": {
          "toggle": "Ses uyandırmayı değiştir"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanallar",
        "config": "Yapılandırma",
        "core": "Genel",
        "operations": "İşlemler",
        "plugins": "Eklentiler",
        "runtime": "Çalışma",
        "security": "Güvenlik",
        "system": "Sistem"
      }
    },
    "panel": {
      "backupHint": "Anlık görüntü oluşturmak için `zavorth backup create` çalıştırın.",
      "channelsHint": "Bir kanalı eşleştirmek için `zavorth channels <name> pair` çalıştırın.",
      "channelsStatus": "Kanal listesi yerel `zavorth channels` yolu tarafından sağlanır.",
      "chatHint": "Terminal sohbetini başlatmak için `zavorth chat` çalıştırın.",
      "chatStatus": "Etkileşimli sohbet oturumu ajan çalışma zamanı tarafından başlatılır.",
      "configHint": "Rehberli sihirbaz için `zavorth config setup` çalıştırın.",
      "daemonHint": "24/7 çalışma zamanını başlatmak için `zavorth daemon start` çalıştırın.",
      "daemonStatus": "Daemon yaşam döngüsü yerel `zavorth daemon` yolu tarafından sağlanır.",
      "docsHint": "Belgelendirme oluşturma docs hizmeti tarafından yapılır.",
      "doctorHint": "Sağlık, ağ ve veritabanı kontrolleri için `zavorth doctor` çalıştırın.",
      "doctorStatus": "Tam sistem tanılama yerel `zavorth doctor` yolu tarafından sağlanır.",
      "helpHint": "`zavorth <command>` çalıştırın veya sohbette / tuşuna basın.",
      "installHint": "Eklentileri yönetmek için `zavorth install plugins` veya `zavorth install skills` çalıştırın.",
      "memoryHint": "Bellek arama ve incelemesi mnemos hizmeti tarafından yapılır.",
      "networkHint": "Ağ düğümleri, uydular ve DNS burada incelenir.",
      "securityHint": "Canlı durum için `zavorth secrets` veya `zavorth sandbox` çalıştırın.",
      "securityStatus": "Kasa ve kum havuzu durumu yerel güvenlik yolları tarafından sağlanır.",
      "tasksHint": "Görev panoları, iş akışları, hedefler ve cron burada yönetilir.",
      "versionHint": "Tam sistem tanılama için `zavorth doctor` çalıştırın.",
      "versionStatus": "Ürün sürümü yerel `zavorth --version` yolu tarafından bildirilir."
    },
    "shell": {
      "dailyHint": "Enter gönderir. Shift+Enter satır ekler. / komutları açar. v sesi değiştirir.",
      "multilineHint": "Yeni satır için Shift+Enter",
      "opsHint": "Tab bölümleri değiştirir. a onaylar. r reddeder. d ertele. Ctrl+C güvenle keser.",
      "placeholder": "Zavorth'a sorun",
      "section": {
        "approvals": "Onaylar",
        "channels": "Kanallar",
        "chat": "Sohbet",
        "diffs": "Farklılıklar",
        "logs": "Günlükler",
        "memory": "Bellek",
        "providers": "Sağlayıcılar",
        "sandbox": "Kum havuzu",
        "tasks": "Görevler",
        "voice": "Ses"
      }
    }
  }
});

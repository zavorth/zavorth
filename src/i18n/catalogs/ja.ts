/**
 * Generated builtin catalog for "ja" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const ja: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorthチャンネル",
    "envReadiness": "環境の準備状況(トークンは存在、値は非表示):",
    "nextSteps": "次のステップ:",
    "tokenEnvSet": "トークン環境設定済み",
    "notSet": "未設定",
    "channelManifests": "ケイパビリティマニフェスト(チャンネルタグ付き):",
    "noChannelManifests": "チャンネルタグ付きケイパビリティマニフェストが見つかりません。",
    "tagline": "ローカルファーストのガバンドAIエージェントランタイム",
    "usage": "使用方法:",
    "usageHome": "製品ホーム(オフライン)",
    "usageCapability": "ケイパビリティを実行",
    "usageCode": "Code TUIを開く",
    "usageHelp": "この画面",
    "usageVersion": "バージョンを表示",
    "quickStart": "クイックスタート:",
    "qsDoctor": "ターミナルの準備状況を診断",
    "qsSetup": "プロバイダーと信頼を設定",
    "qsStart": "ガバンドランタイムを開始",
    "qsProviders": "プロバイダー状態",
    "qsHome": "短縮ステータスと次のステップ",
    "qsCapabilities": "コマンド全一覧",
    "codeTui": "コード TUI:",
    "codeShell": "コーディングシェル(対話式)",
    "codeVersion": "Code TUIバージョン",
    "commands": "コマンド:",
    "moreCount": "+{count}件",
    "more": "詳細: zavorth capabilities",
    "panelHelp": "Zavorthヘルプ"
  },
  "common": {
    "save": "保存",
    "saving": "保存中...",
    "cancel": "キャンセル",
    "close": "閉じる",
    "confirm": "確認",
    "delete": "削除",
    "refresh": "更新",
    "retry": "再試行",
    "search": "検索...",
    "loading": "読み込み中...",
    "create": "作成",
    "creating": "作成中...",
    "clear": "クリア",
    "enabled": "有効",
    "disabled": "無効",
    "active": "アクティブ",
    "inactive": "非アクティブ",
    "status": "ステータス",
    "actions": "アクション",
    "details": "詳細",
    "error": "エラー",
    "success": "成功",
    "none": "なし"
  },
  "app": {
    "title": "Zavorth デスクトップ",
    "tagline": "自律型AI開発スイート",
    "chat": "チャット",
    "files": "ファイル",
    "approvals": "承認",
    "memory": "Mnemos メモリ",
    "plugins": "プラグイン",
    "channels": "チャネル",
    "settings": "設定",
    "workboard": "カンバンマトリックス",
    "automations": "自動化",
    "analytics": "分析"
  },
  "chat": {
    "placeholder": "Zavorthに何でも質問するか、コーディングミッションを割り当ててください...",
    "send": "送信",
    "stop": "停止",
    "clearHistory": "履歴をクリア",
    "emptyState": "まだメッセージがありません。プロンプトを送信して開始してください。",
    "tokens": "トークン",
    "thinking": "考え中...",
    "errorOccurred": "応答の生成中にエラーが発生しました。"
  },
  "channels": {
    "title": "マルチチャネルゲートウェイ",
    "description": "外部メッセージングプラットフォームのブリッジを設定・監視します。",
    "primaryChannel": "プライマリチャネル",
    "telegram": "Telegram ゲートウェイ",
    "discord": "Discord ゲートウェイ",
    "slack": "Slack ゲートウェイ",
    "whatsapp": "WhatsApp ゲートウェイ",
    "web": "Web コンソール",
    "notConfigured": "未設定",
    "connected": "接続済み",
    "disconnected": "切断"
  },
  "providers": {
    "title": "LLM モデルルーター",
    "description": "プライマリAIプロバイダー、API認証情報、フォールバックルーティングを設定します。",
    "primaryProvider": "プライマリプロバイダー",
    "primaryModel": "プライマリモデル",
    "fallbackModel": "フォールバックモデル",
    "apiKey": "API キー",
    "saveRoute": "ルートを保存",
    "savedSuccessfully": "AIルートが正常に保存されました。",
    "saveFailed": "AIルート設定の保存に失敗しました。",
    "interview": {
      "choices": {
        "title": "利用可能なアクション:"
      },
      "unreachable": {
        "title": "プロバイダーのエンドポイントに到達できません",
        "desc": "指定されたベースURLにネットワーク経由で到達できませんでした。ホスト、ポート、またはネットワーク接続を確認してください。",
        "choice": {
          "fix_base_url": "ベースURLまたはhostname/portを更新",
          "retry_reachability": "接続を再試行",
          "delegate_agent_reachability": "Zavorthエージェントに診断と設定を依頼"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL ハンドシェイク失敗",
        "desc": "SSL/TLSの証明書検証に失敗したか、エンドポイントがHTTPS URL上でプレーンなHTTPを提供しています。",
        "choice": {
          "switch_to_http": "プロトコルをプレーンなHTTPに切り替え",
          "allow_self_signed": "このプロバイダーのself-signed TLS証明書を受け入れる",
          "delegate_agent_tls": "ZavorthエージェントにTLSパラメーターの設定を依頼"
        }
      },
      "authRejected": {
        "title": "認証が拒否されました (HTTP 401)",
        "desc": "プロバイダーがリクエストの認証情報を拒否しました。APIキーが不足しているか、無効であるか、カスタム認証ヘッダー形式が必要です。",
        "choice": {
          "update_api_key": "APIキーを提供または更新",
          "custom_auth_header": "認証ヘッダー形式を変更",
          "disable_auth": "非認証モードを使用 (ローカル / APIキーなし)"
        }
      },
      "forbidden": {
        "title": "アクセスが禁止されています (HTTP 403)",
        "desc": "サーバーはリクエストを受信しましたが、認可を拒否しました。APIクレジットの不足、組織ヘッダーの欠落、またはIP制限が原因の可能性があります。",
        "choice": {
          "set_org_header": "組織またはプロジェクトのヘッダーを追加",
          "update_api_key_forbidden": "より高い権限を持つ別のAPIキーを使用",
          "delegate_agent_forbidden": "ZavorthエージェントにAPI権限の調査を依頼"
        }
      },
      "nonJson": {
        "title": "JSON以外の応答を受信しました",
        "desc": "エンドポイントがJSONではなくHTMLまたはプレーンテキストを返しました。ベースURLがAPIルートではなくWebダッシュボードを指している可能性があります。",
        "choice": {
          "adjust_base_path": "ベースURL APIパスを調整する",
          "switch_to_stdio": "command-line stdioプロセスプロトコルに切り替える",
          "delegate_agent_nonjson": "Zavorthエージェントにカスタムアダプターの作成を依頼する"
        }
      },
      "noModelListing": {
        "title": "モデル検出に失敗しました（モデルが一覧表示されません）",
        "desc": "エンドポイントが標準の/v1/modelsエンドポイントを公開していないか、空のモデルリストを返しました。",
        "choice": {
          "custom_models_endpoint": "代替のモデル検出エンドポイントパスを指定する",
          "manual_model_ids": "モデルIDを手動で入力する",
          "test_direct_chat_model": "特定のモデルIDで直接チャットをテストする",
          "delegate_agent_models": "Zavorthエージェントに利用可能なモデルの調査を依頼する"
        }
      },
      "unexpectedEnvelope": {
        "title": "予期しないリクエスト／レスポンスエンベロープ",
        "desc": "エンドポイントはJSONで応答しましたが、レスポンススキーマが標準のOpenAI互換ワイヤーフォーマットと一致しません。",
        "choice": {
          "declarative_wire_mapping": "宣言的フィールドマッピングを設定する（Wire Schema Compiler）",
          "switch_known_protocol": "既知のネイティブプロトコルアダプターに切り替える",
          "delegate_agent_envelope": "Zavorthエージェントにカスタムアダプターの作成を依頼する（ドア3）"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos 永続メモリ",
    "description": "コンテキストの事実、意味ベクトルによる想起、およびcross-sessionの知識保存。",
    "searchFacts": "記憶された事実を検索...",
    "recall": "知識を想起",
    "forget": "事実を削除",
    "totalFacts": "事実の総数",
    "noFactsRecorded": "まだ記憶された事実はありません。"
  },
  "kanban": {
    "title": "スウォームカンバンマトリックス",
    "description": "リアルタイムのタスク DAG の進捗、ワーカーの割り当て、修復状態。",
    "backlog": "バックログ",
    "inProgress": "進行中",
    "review": "レビュー",
    "autoRepairLane": "自動修復",
    "done": "完了",
    "createTask": "新規タスク",
    "taskTitle": "タスクタイトル",
    "priority": "優先度"
  },
  "autoRepair": {
    "title": "クローズドループ自動修復",
    "description": "自律的な診断、パッチ生成、テスト検証、およびロールバック復旧。",
    "resolvingFailure": "インシデントの障害を解決中...",
    "patchApplied": "精密パッチが適用されました。",
    "testsPassing": "検証テストが合格しています。",
    "rollbackRecovered": "精密ロールバックが安全に復元されました。",
    "incidentHistory": "インシデント履歴"
  },
  "codeGraph": {
    "title": "AST コードベースグラフ",
    "description": "シンボル定義、cross-file の呼び出し元依存関係、および影響分析。",
    "symbolsIndexed": "インデックス済みシンボル",
    "callGraph": "コールグラフ",
    "impactAnalysis": "影響分析",
    "callerDependencies": "呼び出し元依存関係"
  },
  "diffReview": {
    "title": "投機的差分レビュー",
    "description": "コミット前のリスクスコアリング、契約保護、セキュリティ監査。",
    "riskRating": "リスク評価",
    "securityAudit": "セキュリティ監査",
    "secretCheck": "シークレット漏洩チェック",
    "breakingChanges": "破壊的契約チェック",
    "approved": "承認済み",
    "rejected": "拒否"
  },
  "approvals": {
    "title": "実行セーフティゲート",
    "description": "機密性の高いツール呼び出し、ファイル書き込み、シェル実行を確認して承認します。",
    "pendingApprovals": "承認待ち",
    "approve": "承認",
    "reject": "拒否",
    "riskLevel": "リスクレベル",
    "commandPreview": "コマンドプレビュー",
    "noPendingApprovals": "承認待ちの項目はありません。"
  },
  "settings": {
    "title": "システム設定",
    "language": "言語",
    "theme": "テーマ",
    "logLevel": "ログレベル",
    "resetDefaults": "デフォルトにリセット"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — 参照 {ref}",
      "hint": "対話型コントロールを使用するか、オプション番号で返信するか、自分の言葉で決定を説明してください。",
      "clarificationNeeded": "あなたの決定を確実に判断できませんでした。オプション番号を選択するか、いずれかのボタンをクリックしてください。"
    },
    "choices": {
      "header": "このアクションの処理方法を選択してください：",
      "once": "一度だけ実行",
      "session": "このセッション",
      "always": "常に許可",
      "defer": "延期 / 一時停止",
      "deny": "拒否",
      "other": "調整 / カスタム",
      "descriptions": {
        "once": "この実行のみを許可",
        "session": "現在のセッションで記憶",
        "always": "このtool/patternに対して永続的に記憶",
        "defer": "ブロックまたはキャンセルせずに実行を一時停止",
        "deny": "実行を直ちにブロック",
        "other": "操舵指示または変更されたパラメータを提供"
      }
    },
    "receipt": {
      "approved": "{ref}（{choice}）を承認しました。",
      "denied": "承認{ref}を拒否しました。",
      "notFound": "{ref}の保留中の承認が見つかりません。",
      "resolvedApprovedElsewhere": "別の場所で解決済み：承認{ref}は別の画面で承認されました。ここでの操作は不要です。",
      "resolvedDeniedElsewhere": "別の場所で解決済み：承認{ref}は別の画面で拒否されました。ここでの操作は不要です。"
    },
    "bulk": {
      "approvedAll": "すべての{count}件の承認（{choice}）を承認しました。",
      "deniedAll": "{count}件の承認を拒否しました。",
      "approvedPartial": "{total}件中{resolved}件の承認（{choice}）を承認しました。",
      "deniedPartial": "{total}件中{resolved}件の承認を拒否しました。",
      "notFound": "すべてに対する保留中の承認が見つかりません。"
    },
    "other": {
      "armed": "{count}件の保留中の承認に対する回答を記述してください。次のメッセージが決定コンテキストとして取り込まれます。",
      "deniedWithReason": "{count}件の承認を拒否しました。あなたの回答はエージェントに転送されました。",
      "referencedNotFound": "参照された承認に対する保留中の承認が見つかりません。"
    }
  },
  "connections": {
    "title": "ユニバーサル接続サブシステム",
    "connectedSuccess": "**{target}** への接続に成功しました！",
    "disconnectedSuccess": "**{target}** から切断しました。ローカルのシークレットは消去されました。",
    "alreadyConnected": "対象 **{target}** はすでに接続されています（ステータス: `connected`）。",
    "notConnected": "'{target}' に接続されていません。",
    "unrecognizedTarget": "対象 '{target}' は認識されません。",
    "rateLimitExceeded": "レート制限を超過しました：接続コマンドは1分あたり最大10回まで実行できます。お待ちください。",
    "apiKeyPrompt": "**{target}** に接続するには、{label} を入力してください:\n`/connect {id} <your_key>`",
    "localPathPrompt": "**{target}** に接続するには、ローカルディレクトリのパスを指定してください:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "**{target}** のデバイス認証を完了するには:\n1. 開く: {url}\n2. ペアリングコードを入力: `{code}`",
    "catalogTitle": "利用可能な接続カタログ",
    "noActiveConnections": "アクティブな接続が見つかりません。\n\n• 統合を接続: `/connect <target>`\n• 利用可能なカタログを表示: `/connections catalog`",
    "usageConnect": "**接続コマンドの使い方:**\n`/connect <target> [credential]`\n\n**例:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\n利用可能なすべての対象を表示するには `/connections catalog` を使用します。",
    "usageDisconnect": "使い方: `/disconnect <target>`\n例: `/disconnect stripe`",
    "handshakeInProgress": "この対象に対する接続ハンドシェイクはすでに進行中です。",
    "pathVerificationFailed": "❌ **{target}** のパス検証に失敗しました: {details}",
    "apiKeyVerificationFailed": "❌ **{target}** の検証 ping に失敗しました: {details}",
    "oauthClickLink": "🔗 **{target} に接続:**\n以下のリンクをクリックして Zavorth を認可してください:\n[{target} を認可]({url})",
    "oauthEnded": "⚠️ **{target}** の OAuth 認可が終了しました: {details}",
    "activeConnectionsHeader": "**アクティブな接続 ({count}):**",
    "catalogEmpty": "現在、接続カタログで利用可能な対象はありません。",
    "statusHeader": "**接続ヘルスステータス:**",
    "statusEmpty": "ステータスを報告するアクティブな接続がありません。",
    "guidanceLabel": "💡 **ガイダンス:**",
    "reconnectHint": "• 再接続または資格情報をアップグレードするには: `/connect {target} <new_credentials>`",
    "disconnectHint": "• 切断するには: `/disconnect {target}`",
    "localPathVerifiedSuffix": "ローカルディレクトリを確認しました: `{path}`",
    "credentialsVaultSuffix": "資格情報は暗号化され、ボールトに安全に保存されました。",
    "secretStoreFailed": "❌ **{target}** の暗号化された資格情報の保存に失敗しました: {details}",
    "deviceCodeFlowInstructions": "🔑 **{target} に接続（デバイスコードフロー）:**\n1. 認可リンクを開く: {url}\n2. ブラウザで認可を確認します。\n3. Zavorth がハンドシェイクを自動的に完了します。",
    "missingDeviceVerificationUrl": "デバイス確認 URL がありません",
    "oauthConnectedSuccess": "✅ OAuth2 経由で **{target}** に正常に接続しました！",
    "oauthExchangeFailed": "❌ **{target}** の OAuth トークン交換に失敗しました: {details}",
    "oauthListenerFailed": "⚠️ OAuth コールバックリスナーの起動に失敗しました: {details}",
    "oauthConfigActive": "**{target}** の OAuth 設定は有効です。",
    "catalogConnectHint": "任意のターゲットに接続するには、次を入力してください: `/connect <target>`",
    "statusLabel": "ステータス",
    "healthLabel": "健全性",
    "authLabel": "認証",
    "connectedAtLabel": "接続日時",
    "disconnectServiceHint": "• サービスを切断: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "{id}のペルソナ設定が更新されました。",
    "memoryInspected": "{id}のメモリグラフ：{count}件のエントリ。",
    "memoryCleared": "{id}のメモリが消去されました。",
    "pipelineStarted": "パイプラインが開始されました：{chain}。",
    "invalidSyntax": "無効な構文です。期待される形式：/bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "ペルソナ{id}がレジストリに見つかりません。"
  },
  "commands": {
    "redeem": {
      "title": "クーポンの引き換え",
      "missing_summary": "クーポンコードがありません。",
      "missing_code": "クーポンコードを入力してください: /redeem <CODE>",
      "failed_title": "引き換えに失敗しました",
      "success_title": "クーポンの引き換えが完了しました!",
      "permissions_granted": "付与された権限",
      "view_menu": "新しいメニューを見る",
      "usage_title": "使用方法",
      "success": "クーポン「{label}」が正常に引き換えられました。権限が更新されました。",
      "failed": "引き換えに失敗しました: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "承認が必要です: {subject}",
      "item": "アイテム #{ordinal} · {subject}",
      "ref": "参照: {shortId}",
      "useButtons": "下のボタンを使用するか、{approve} · {reject} と返信してください。",
      "noButtons": "この画面にはクリック可能なボタンがありません。次のように返信してください:",
      "listPending": "/perm — 保留中の承認を一覧表示",
      "actions": {
        "approve": {
          "once": "✓ 承認",
          "session": "✓ このセッションで承認",
          "workspace": "✓ このワークスペースで承認",
          "persistent": "✓ 永続的に承認"
        },
        "reject": "✗ 拒否"
      },
      "queueTitle": "承認待ち ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "{path} への変更を適用できませんでした。すでに書き込まれたファイルは以前の内容に復元されました。",
        "change_id_not_found": "変更IDが見つかりません。何もロールバックされませんでした。",
        "change_id_other_user": "この変更は別の承認済みユーザーによって作成されたため、ここでロールバックすることはできません。",
        "changeset_applied": "{count} 個のファイルに変更セットが適用されました。",
        "changeset_failed": "変更セットの適用を完了できませんでした。",
        "file_changed": "プレビューが生成されてからファイル {path} が変更されました。古いパッチの適用を避けるため、新しいプレビューを生成してください。",
        "rollback_completed": "ロールバックが完了しました: {count} 個のファイルが復元されました。",
        "rollback_interrupted": "ロールバックが {path} で中断されました: {reason}。すでに処理されたファイルは復元されたままです。",
        "validation_failed_again": "{path} の検証が再び失敗しました。変更は適用されませんでした。"
      },
      "preview": {
        "build_failed": "ディープビルド検証に失敗しました: {reason}",
        "change_blocked": "{path} への変更がブロックされました: {reason}",
        "changeset_validation_failed": "{path} の検証に失敗しました。プレビューは生成されませんでした。",
        "deep_validation_blocked": "ディープ検証により {path} への変更がブロックされました。",
        "inform_goal": "selfmod で達成したい目標を説明してください。",
        "no_safe_files": "この目標に対して安全に変更できるファイルが見つかりませんでした。",
        "no_registry": "プレビューを記録しました。このランタイムには承認の中央レジストリがないため、ここで判断すべきことはありません。"
      }
    }
  },
  "command": {
    "backup": {
      "description": "バックアップ",
      "reset": "状態をリセット"
    },
    "channels": {
      "description": "接続済みチャンネル",
      "doctor": "チャンネル診断",
      "gateway": "チャンネルゲートウェイ",
      "message": "チャンネルメッセージを送信",
      "pair": "チャンネルをペアリング",
      "status": "チャンネル状態",
      "webhooks": "チャンネルWebhook"
    },
    "chat": {
      "description": "エージェントとチャット"
    },
    "config": {
      "description": "設定",
      "locale": "言語設定",
      "rules": "ルール",
      "setup": "ガイド付きセットアップ",
      "skin": "外観"
    },
    "daemon": {
      "deploy": "デーモンをデプロイ",
      "description": "デーモンライフサイクル",
      "start": "デーモンを起動",
      "status": "デーモン状態",
      "stop": "デーモンを停止"
    },
    "docs": {
      "description": "ドキュメント"
    },
    "doctor": {
      "description": "システム診断",
      "dns": "DNSチェック",
      "explain": "チェックの説明",
      "proxy": "プロキシチェック"
    },
    "help": {
      "description": "コマンドヘルプ"
    },
    "home": {
      "description": "簡易ステータスと次のステップ"
    },
    "install": {
      "browse": "アドオンを閲覧",
      "description": "アドオンをインストール",
      "packages": "パッケージを管理",
      "plugins": "プラグインを管理",
      "skills": "スキルを管理"
    },
    "memory": {
      "description": "メモリ層",
      "search": "メモリを検索"
    },
    "network": {
      "description": "ネットワーク",
      "nodes": "メッシュノード",
      "satellite": "衛星"
    },
    "security": {
      "description": "セキュリティ",
      "pairing": "ペアリング",
      "qr": "QRコード",
      "sandbox": "サンドボックス",
      "secrets": "シークレット"
    },
    "tasks": {
      "board": "タスクボード",
      "cron": "スケジュールされたタスク",
      "description": "タスクと自動化",
      "goals": "目標",
      "swarm": "並列作業",
      "workflows": "ワークフロー"
    },
    "version": {
      "description": "製品バージョン"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "アクションを検索",
          "preview": "アクションをプレビュー"
        },
        "approvals": {
          "open": "承認を確認"
        },
        "diff": {
          "open": "差分を開く"
        },
        "ide": {
          "open": "エディタで開く"
        },
        "providers": {
          "pick": "モデルを選択"
        },
        "sandbox": {
          "status": "サンドボックス状態"
        },
        "satellite": {
          "foundation": "デバイス基盤をチェック"
        },
        "swarm": {
          "cloud-pool": "スウォームのクラウドプールをチェック",
          "configure": "スウォームの実行を設定",
          "plan": "並列作業を計画"
        },
        "voice": {
          "toggle": "音声ウェイクを切り替え"
        }
      }
    },
    "help": {
      "group": {
        "channels": "チャンネル",
        "config": "設定",
        "core": "基本",
        "operations": "運用",
        "plugins": "プラグイン",
        "runtime": "実行",
        "security": "セキュリティ",
        "system": "システム"
      }
    },
    "panel": {
      "backupHint": "`zavorth backup create` を実行してスナップショットを作成します。",
      "channelsHint": "`zavorth channels <name> pair` を実行してチャンネルをペアリングします。",
      "channelsStatus": "チャンネル一覧はネイティブの `zavorth channels` パスから提供されます。",
      "chatHint": "`zavorth chat` を実行してターミナルチャットを開始します。",
      "chatStatus": "インタラクティブチャットセッションはエージェントランタイムによって起動されます。",
      "configHint": "`zavorth config setup` を実行してガイド付きウィザードを開きます。",
      "daemonHint": "`zavorth daemon start` を実行して24/7ランタイムを起動します。",
      "daemonStatus": "デーモンライフサイクルはネイティブの `zavorth daemon` パスから提供されます。",
      "docsHint": "ドキュメントの生成はdocsサービスが行います。",
      "doctorHint": "`zavorth doctor` を実行してヘルス、ネットワーク、データベースをチェックします。",
      "doctorStatus": "システム全体の診断はネイティブの `zavorth doctor` パスから提供されます。",
      "helpHint": "`zavorth <command>` を実行するか、チャット内で / を押します。",
      "installHint": "`zavorth install plugins` または `zavorth install skills` を実行してアドオンを管理します。",
      "memoryHint": "メモリの検索と検査はmnemosサービスが行います。",
      "networkHint": "メッシュノード、衛星、DNSはここで検査されます。",
      "securityHint": "`zavorth secrets` または `zavorth sandbox` を実行してライブ状態を確認します。",
      "securityStatus": "ヴォールトとサンドボックスの状態はネイティブのセキュリティパスから提供されます。",
      "tasksHint": "タスクボード、ワークフロー、目標、cronはここで管理されます。",
      "versionHint": "`zavorth doctor` を実行してシステム全体の診断を受けます。",
      "versionStatus": "製品バージョンはネイティブの `zavorth --version` パスから報告されます。"
    },
    "shell": {
      "dailyHint": "Enterで送信。Shift+Enterで改行。/でコマンドを開きます。vで音声を切り替え。",
      "multilineHint": "Shift+Enterで新しい行",
      "opsHint": "Tabでセクション切替。aは承認、rは拒否、dは保留、Ctrl+Cは安全に割り込みます。",
      "placeholder": "Zavorthに質問",
      "section": {
        "approvals": "承認",
        "channels": "チャンネル",
        "chat": "チャット",
        "diffs": "差分",
        "logs": "ログ",
        "memory": "メモリ",
        "providers": "プロバイダ",
        "sandbox": "サンドボックス",
        "tasks": "タスク",
        "voice": "音声"
      }
    }
  }
});

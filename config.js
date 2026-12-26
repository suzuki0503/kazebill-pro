/**
 * KazeBill Pro - オーナー収益化設定ファイル
 * ============================================================
 * このファイルを編集するだけで、あなたの決済リンク（Stripe / BOOTH / Gumroad / Lemon Squeezy）
 * や価格設定、無料プランの制限を即座にカスタマイズできます。
 */

window.KAZEBILL_CONFIG = {
  // プロダクト情報
  appName: "KazeBill Pro",
  appTagline: "請求書作成から手取り・納税予測まで。フリーランス経営を1画面で。",
  supportEmail: "support@example.com",

  // 価格・決済設定（Stripe Payment Link や BOOTH 商品ページURLに差し替えてください）
  pricing: {
    proLifetimePrice: 4980,       // 買い切り価格（円）
    proOriginalPrice: 9800,       // 定価表示（割引訴求用）
    proMonthlyPrice: 980,         // 月額プラン表示用（参考）
    currency: "¥",
    // ▼ ここをあなたの Stripe Payment Link / BOOTH / Gumroad のURLに書き換えるだけで即販売開始できます
    checkoutUrlLifetime: "https://buy.stripe.com/test_replace_with_your_payment_link",
    checkoutUrlMonthly: "https://buy.stripe.com/test_replace_with_your_monthly_link",
  },

  // 無料プランの制限（マネタイズのフック）
  freeLimits: {
    maxDocuments: 3,              // 無料版で保存できる書類の上限数
    allowCustomStamp: false,      // 電子印鑑の自動生成・押印（Pro限定）
    allowCsvExport: false,        // 確定申告用CSVエクスポート（Pro限定）
    allowProTemplates: false,     // モダン・エグゼクティブ等の高級テンプレート（Pro限定）
    allowEmailGenerator: true,    // 送付・催促メール自動生成（無料体験で価値を実感させる）
    showWatermarkOnFree: true,    // 無料版PDFに控えめなフッタークレジットを表示
  },

  // ライセンスキー検証用ソルト（公開前に任意の文字列に変更すると、あなた専用のキー体系になります）
  // ※ admin-keygen.html と同じ値が参照されます
  licenseSecretSalt: "KAZEBILL-2026-PRO-SALT-X9A2",

  // デモ体験用の公開テストキー（販売開始時は空文字 "" に変更してください）
  demoUnlockKey: "KAZE-DEMO-2026-PRO1",
};

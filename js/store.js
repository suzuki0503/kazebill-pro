/**
 * KazeBill Pro - ローカル永続化ストア＆CSV/JSONエクスポート
 */
(function (global) {
  const STORE_KEY = "kazebill_workspace_data_v1";

  function todayStr(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }

  function endOfMonthStr(monthOffset) {
    const d = new Date();
    const target = new Date(d.getFullYear(), d.getMonth() + 1 + (monthOffset || 0), 0);
    return target.toISOString().slice(0, 10);
  }

  function createInitialSeedData() {
    const y = new Date().getFullYear();
    const m = String(new Date().getMonth() + 1).padStart(2, "0");
    return {
      profile: {
        businessName: "カゼビル・デザイン事務所",
        representative: "代表 山田 太郎",
        invoiceNumber: "T1234567890123",
        postalCode: "〒150-0001",
        address: "東京都渋谷区神宮前1-2-3 テックビル4F",
        phone: "03-1234-5678",
        email: "billing@kazebill-sample.jp",
        bankInfo: "GMOあおぞらネット銀行 法人営業部（101）\n普通 1234567 カゼビルデザインジムショ",
        stampText: "カゼビル制作之印",
        stampStyle: "square",
        stampEnabled: true,
        annualGoal: 8000000,
      },
      clients: [
        {
          id: "cli-1",
          name: "株式会社ネクストクラウド",
          department: "プロダクト開発部",
          contactPerson: "佐藤 健一",
          honorific: "御中",
          email: "sato@nextcloud-sample.jp",
          address: "東京都港区六本木6-10-1",
          paymentTerms: "月末締め翌月末払い",
        },
        {
          id: "cli-2",
          name: "合同会社ブルースカイ・メディア",
          department: "マーケティング課",
          contactPerson: "鈴木 美咲",
          honorific: "御中",
          email: "suzuki@bluesky-sample.jp",
          address: "大阪府大阪市北区梅田2-2-2",
          paymentTerms: "月末締め翌月25日払い",
        },
        {
          id: "cli-3",
          name: "株式会社アルファー商事",
          department: "経営企画室",
          contactPerson: "高橋 誠",
          honorific: "様",
          email: "takahashi@alpha-sample.jp",
          address: "福岡県福岡市博多区博多駅前1-1-1",
          paymentTerms: "納品後15日以内",
        },
      ],
      documents: [
        {
          id: "doc-1001",
          type: "invoice", // invoice | estimate | delivery | receipt
          docNumber: `INV-${y}${m}-001`,
          title: "Webアプリ UI/UXリニューアル設計・実装",
          clientId: "cli-1",
          clientName: "株式会社ネクストクラウド",
          clientDepartment: "プロダクト開発部 佐藤様",
          clientHonorific: "御中",
          issueDate: todayStr(-12),
          dueDate: endOfMonthStr(1),
          status: "sent", // draft | sent | paid | overdue
          template: "modern",
          roundingMode: "floor",
          withholdingEnabled: true,
          showStamp: true,
          notes: "お振込手数料は貴社にてご負担をお願いいたします。\nインボイス制度対応の適格請求書として発行しております。",
          items: [
            { name: "UI/UXデザイン設計・プロトタイプ制作", qty: 1, unit: "式", unitPrice: 320000, taxRate: 10 },
            { name: "フロントエンド実装（レスポンシブ対応）", qty: 1, unit: "式", unitPrice: 280000, taxRate: 10 },
            { name: "技術ドキュメント作成・引き継ぎMTG", qty: 2, unit: "回", unitPrice: 25000, taxRate: 10 },
          ],
        },
        {
          id: "doc-1002",
          type: "invoice",
          docNumber: `INV-${y}${m}-002`,
          title: "LP改善コンサルティング＆LPO施策（定額）",
          clientId: "cli-2",
          clientName: "合同会社ブルースカイ・メディア",
          clientDepartment: "マーケティング課",
          clientHonorific: "御中",
          issueDate: todayStr(-35),
          dueDate: todayStr(-5),
          status: "paid",
          template: "classic",
          roundingMode: "floor",
          withholdingEnabled: false,
          showStamp: true,
          notes: "いつもお世話になっております。引き続きよろしくお願いいたします。",
          items: [
            { name: "月次LP改善コンサルティング", qty: 1, unit: "ヶ月", unitPrice: 180000, taxRate: 10 },
            { name: "A/Bテスト用バナー制作", qty: 4, unit: "点", unitPrice: 15000, taxRate: 10 },
          ],
        },
        {
          id: "doc-1003",
          type: "estimate",
          docNumber: `EST-${y}${m}-003`,
          title: "新規コーポレートサイト構築のご提案",
          clientId: "cli-3",
          clientName: "株式会社アルファー商事",
          clientDepartment: "経営企画室",
          clientHonorific: "御中",
          issueDate: todayStr(-2),
          dueDate: todayStr(28),
          status: "draft",
          template: "minimal",
          roundingMode: "floor",
          withholdingEnabled: false,
          showStamp: false,
          notes: "本お見積書の有効期限は発行日より30日間となります。",
          items: [
            { name: "構成企画・ワイヤーフレーム制作", qty: 1, unit: "式", unitPrice: 120000, taxRate: 10 },
            { name: "トップ・下層ページデザイン＆構築（8P）", qty: 1, unit: "式", unitPrice: 360000, taxRate: 10 },
          ],
        },
      ],
      taxSim: {
        annualRevenue: 7200000,
        annualExpenses: 1400000,
        blueDeduction: 650000,
        otherDeductions: 240000,
        invoiceMode: "two_tenths",
      },
    };
  }

  const Store = {
    load() {
      try {
        const raw = localStorage.getItem(STORE_KEY);
        if (!raw) {
          const seed = createInitialSeedData();
          this.save(seed);
          return seed;
        }
        return JSON.parse(raw);
      } catch (e) {
        const seed = createInitialSeedData();
        this.save(seed);
        return seed;
      }
    },

    save(data) {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    },

    resetDemo() {
      const seed = createInitialSeedData();
      this.save(seed);
      return seed;
    },

    generateId(prefix) {
      return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    },

    nextDocNumber(type, docs) {
      const prefixMap = {
        invoice: "INV",
        estimate: "EST",
        delivery: "DLV",
        receipt: "RCP",
      };
      const prefix = prefixMap[type] || "DOC";
      const now = new Date();
      const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
      const count = (docs || []).filter((d) => d.type === type).length + 1;
      return `${prefix}-${ym}-${String(count).padStart(3, "0")}`;
    },

    exportAccountingCsv(data) {
      const headers = [
        "書類種別",
        "書類番号",
        "発行日",
        "支払期限",
        "ステータス",
        "取引先名",
        "件名",
        "小計(税抜)",
        "10%対象額",
        "10%消費税",
        "8%対象額",
        "8%消費税",
        "源泉徴収税",
        "合計請求額",
      ];

      const typeLabel = { invoice: "請求書", estimate: "見積書", delivery: "納品書", receipt: "領収書" };
      const statusLabel = { draft: "下書き", sent: "送付済", paid: "入金済", overdue: "支払遅延" };

      const rows = (data.documents || []).map((doc) => {
        const t = global.KazeBillTax.calculateDocumentTotals(doc);
        return [
          typeLabel[doc.type] || doc.type,
          doc.docNumber,
          doc.issueDate,
          doc.dueDate,
          statusLabel[doc.status] || doc.status,
          doc.clientName,
          doc.title,
          t.subtotal,
          t.subtotal10,
          t.tax10,
          t.subtotal8,
          t.tax8,
          t.withholdingTax,
          t.grandTotal,
        ];
      });

      const escapeCell = (v) => {
        const s = String(v == null ? "" : v);
        if (s.includes(",") || s.includes('"') || s.includes("\n")) {
          return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
      };

      const csvBody = [headers, ...rows].map((r) => r.map(escapeCell).join(",")).join("\r\n");
      // UTF-8 BOM を付与して Excel での日本語文字化けを完全防止
      const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kazebill-accounting-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },

    exportJsonBackup(data) {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kazebill-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
  };

  global.KazeBillStore = Store;
})(window);

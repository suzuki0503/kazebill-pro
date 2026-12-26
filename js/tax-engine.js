/**
 * KazeBill Pro - 日本のインボイス・源泉徴収・確定申告シミュレーター計算エンジン
 */
(function (global) {
  const TaxEngine = {};

  function applyRounding(value, mode) {
    if (mode === "round") return Math.round(value);
    if (mode === "ceil") return Math.ceil(value);
    return Math.floor(value); // デフォルト: 切り捨て（インボイス実務で最頻出）
  }

  /**
   * 書類の金額明細・インボイス税率別内訳・源泉徴収税を計算
   */
  TaxEngine.calculateDocumentTotals = function (doc) {
    const items = Array.isArray(doc.items) ? doc.items : [];
    const rounding = doc.roundingMode || "floor";

    let subtotal10 = 0;
    let subtotal8 = 0;
    let subtotal0 = 0;

    const computedItems = items.map((item) => {
      const qty = Number(item.qty) || 0;
      const unitPrice = Number(item.unitPrice) || 0;
      const amount = Math.round(qty * unitPrice);
      const rate = Number(item.taxRate);

      if (rate === 10) subtotal10 += amount;
      else if (rate === 8) subtotal8 += amount;
      else subtotal0 += amount;

      return { ...item, qty, unitPrice, amount, taxRate: isNaN(rate) ? 10 : rate };
    });

    const tax10 = applyRounding(subtotal10 * 0.10, rounding);
    const tax8 = applyRounding(subtotal8 * 0.08, rounding);
    const subtotal = subtotal10 + subtotal8 + subtotal0;
    const totalTax = tax10 + tax8;

    // 源泉徴収税（100万円以下は10.21%、100万円超部分は20.42%）
    // 原則として税抜本体価格に対して計算
    let withholdingTax = 0;
    if (doc.withholdingEnabled && subtotal > 0) {
      if (subtotal <= 1000000) {
        withholdingTax = Math.floor(subtotal * 0.1021);
      } else {
        withholdingTax = Math.floor(1000000 * 0.1021 + (subtotal - 1000000) * 0.2042);
      }
    }

    const grandTotal = subtotal + totalTax - withholdingTax;

    return {
      items: computedItems,
      subtotal,
      subtotal10,
      subtotal8,
      subtotal0,
      tax10,
      tax8,
      totalTax,
      withholdingTax,
      grandTotal,
    };
  };

  /**
   * 所得税の速算表（復興特別所得税2.1%含む）
   */
  function calcIncomeTax(taxableIncome) {
    if (taxableIncome <= 0) return 0;
    const ti = Math.floor(taxableIncome / 1000) * 1000;
    let baseTax = 0;
    if (ti <= 1949000) baseTax = ti * 0.05;
    else if (ti <= 3299000) baseTax = ti * 0.10 - 97500;
    else if (ti <= 6949000) baseTax = ti * 0.20 - 427500;
    else if (ti <= 8999000) baseTax = ti * 0.23 - 636000;
    else if (ti <= 17999000) baseTax = ti * 0.33 - 1536000;
    else if (ti <= 39999000) baseTax = ti * 0.40 - 2796000;
    else baseTax = ti * 0.45 - 4796000;

    return Math.floor(Math.max(0, baseTax) * 1.021);
  }

  /**
   * フリーランス年間手取り＆納税積立シミュレーター
   */
  TaxEngine.simulateFreelanceTax = function (params) {
    const annualRevenue = Math.max(0, Number(params.annualRevenue) || 0);
    const annualExpenses = Math.max(0, Number(params.annualExpenses) || 0);
    const blueDeduction = Math.max(0, Number(params.blueDeduction) || 0);
    const otherDeductions = Math.max(0, Number(params.otherDeductions) || 0); // 小規模企業共済・iDeCo等
    const invoiceMode = params.invoiceMode || "exempt"; // exempt | two_tenths | simplified_50 | standard

    // 消費税計算（売上・経費は税抜ベースと仮定）
    let consumptionTax = 0;
    if (invoiceMode === "two_tenths") {
      // 2割特例：売上税額の20%
      consumptionTax = Math.floor(annualRevenue * 0.10 * 0.20);
    } else if (invoiceMode === "simplified_50") {
      // 簡易課税（第5種サービス業：みなし仕入率50%）
      consumptionTax = Math.floor(annualRevenue * 0.10 * 0.50);
    } else if (invoiceMode === "standard") {
      // 本則課税（簡易概算：売上の10% - 経費の80%の10%）
      const salesTax = annualRevenue * 0.10;
      const purchaseTax = annualExpenses * 0.80 * 0.10;
      consumptionTax = Math.max(0, Math.floor(salesTax - purchaseTax));
    }

    // 事業所得
    const businessIncome = Math.max(0, annualRevenue - annualExpenses - blueDeduction);

    // 国民年金（年額目安 約204,000円）
    const pension = 204000;

    // 国民健康保険（東京都・単身40歳未満の概算モデル：上限約89万円）
    const nhiBase = Math.max(0, businessIncome - 430000);
    const nhi = Math.min(890000, Math.floor(nhiBase * 0.105 + 62000));

    const socialInsurance = pension + nhi;

    // 所得税の課税所得（基礎控除48万円）
    const taxableForIncome = Math.max(0, businessIncome - 480000 - socialInsurance - otherDeductions);
    const incomeTax = calcIncomeTax(taxableForIncome);

    // 住民税（基礎控除43万円、所得割10% + 均等割5,000円）
    const taxableForResident = Math.max(0, businessIncome - 430000 - socialInsurance - otherDeductions);
    const residentTax = taxableForResident > 0 ? Math.floor(taxableForResident * 0.10) + 5000 : 0;

    // 個人事業税（事業所得 + 青色申告控除 - 事業主控除290万円 の5%目安）
    const preBlueProfit = Math.max(0, annualRevenue - annualExpenses);
    const enterpriseTax = preBlueProfit > 2900000 ? Math.floor((preBlueProfit - 2900000) * 0.05) : 0;

    const totalTaxesOnly = incomeTax + residentTax + enterpriseTax + consumptionTax;
    const totalBurden = totalTaxesOnly + socialInsurance;
    const netTakeHome = Math.max(0, annualRevenue - annualExpenses - totalBurden);

    // 毎月避けておくべき納税積立（所得税＋住民税＋事業税＋消費税）
    const monthlyTaxReserve = Math.ceil(totalTaxesOnly / 12);
    const monthlyNetTakeHome = Math.floor(netTakeHome / 12);
    const effectiveTakeHomeRate = annualRevenue > 0 ? Math.round((netTakeHome / annualRevenue) * 1000) / 10 : 0;

    return {
      annualRevenue,
      annualExpenses,
      businessIncome,
      incomeTax,
      residentTax,
      enterpriseTax,
      consumptionTax,
      nhi,
      pension,
      socialInsurance,
      totalTaxesOnly,
      totalBurden,
      netTakeHome,
      monthlyTaxReserve,
      monthlyNetTakeHome,
      effectiveTakeHomeRate,
    };
  };

  TaxEngine.formatYen = function (amount) {
    const n = Number(amount) || 0;
    const sign = n < 0 ? "-" : "";
    return sign + "¥" + Math.abs(Math.round(n)).toLocaleString("ja-JP");
  };

  global.KazeBillTax = TaxEngine;
})(window);

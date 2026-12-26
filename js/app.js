/**
 * KazeBill Pro - Main Application Controller (app.js)
 */
(function () {
  const Tax = window.KazeBillTax;
  const Stamp = window.KazeBillStamp;
  const License = window.KazeBillLicense;
  const Store = window.KazeBillStore;
  const Config = window.KAZEBILL_CONFIG || {};

  let state = Store.load();
  let currentView = "dashboard";
  let editingDoc = null;
  let emailTargetDoc = null;

  const DOC_TYPE_LABELS = {
    invoice: "請求書",
    estimate: "見積書",
    delivery: "納品書",
    receipt: "領収書",
  };

  const STATUS_META = {
    draft: { label: "下書き", cls: "badge-draft" },
    sent: { label: "送付済", cls: "badge-sent" },
    paid: { label: "入金済", cls: "badge-paid" },
    overdue: { label: "支払遅延", cls: "badge-overdue" },
  };

  const VIEW_HEADERS = {
    dashboard: ["ダッシュボード", "売上・未回収・納税積立の状況をひと目で把握"],
    editor: ["書類作成・ライブA4プレビュー", "インボイス・源泉徴収・電子印鑑を自動計算してそのままPDF出力"],
    documents: ["書類一覧・管理", "作成済みの見積書・請求書・領収書を管理＆1クリック変換"],
    clients: ["取引先マスタ", "よく使う取引先を登録して書類作成を10秒に短縮"],
    tax: ["手取り＆納税予測シミュレーター", "インボイス2割特例・青色申告65万控除を加味したリアルなキャッシュ試算"],
    settings: ["自社情報・電子印鑑・バックアップ", "請求元プロフィール、電子印鑑、ローカルデータの保全"],
  };

  /* ==================== Utilities ==================== */
  function $(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(message, type) {
    const container = $("toast-container");
    const el = document.createElement("div");
    el.className = `toast toast-${type || "success"}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      el.style.transition = "all 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, 3000);
  }

  function openModal(id) {
    $(id).classList.add("open");
  }

  function closeModal(id) {
    $(id).classList.remove("open");
  }

  function persist() {
    Store.save(state);
    refreshSidebarCounts();
    refreshPlanUI();
  }

  /* ==================== Navigation & Plan UI ==================== */
  function switchView(viewName) {
    currentView = viewName;
    ["dashboard", "editor", "documents", "clients", "tax", "settings"].forEach((v) => {
      const sec = $("view-" + v);
      if (sec) sec.classList.toggle("hidden", v !== viewName);
    });

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });

    const head = VIEW_HEADERS[viewName] || ["KazeBill Pro", ""];
    $("topbar-heading").textContent = head[0];
    $("topbar-sub").textContent = head[1];

    if (viewName === "dashboard") renderDashboard();
    if (viewName === "editor") {
      if (!editingDoc) startNewDocument("invoice");
      renderEditorForm();
      renderA4Preview();
    }
    if (viewName === "documents") renderDocumentsList();
    if (viewName === "clients") renderClients();
    if (viewName === "tax") renderTaxSimulator();
    if (viewName === "settings") renderSettings();
  }

  function refreshSidebarCounts() {
    $("nav-doc-count").textContent = state.documents.length;
    $("nav-client-count").textContent = state.clients.length;
  }

  function refreshPlanUI() {
    const isPro = License.isPro();
    const limit = (Config.freeLimits && Config.freeLimits.maxDocuments) || 3;
    const badge = $("plan-badge");
    const usage = $("plan-usage");
    const desc = $("plan-box-desc");
    const btn = $("btn-open-upgrade");

    if (isPro) {
      badge.className = "badge badge-pro";
      badge.textContent = "PRO ACTIVE";
      usage.textContent = "無制限";
      desc.textContent = "すべてのPro機能が永続解放されています。";
      btn.textContent = "ライセンス詳細";
    } else {
      badge.className = "badge badge-free";
      badge.textContent = "FREE PLAN";
      usage.textContent = `${state.documents.length} / ${limit}件`;
      desc.textContent = "無制限作成・電子印鑑・Proテンプレ・確定申告CSVを買い切りで解除。";
      btn.textContent = "Pro にアップグレード";
    }
  }

  function openUpgradeModal(reasonMessage) {
    const pricing = Config.pricing || {};
    $("up-price").textContent = Tax.formatYen(pricing.proLifetimePrice || 4980);
    $("up-orig-price").textContent = Tax.formatYen(pricing.proOriginalPrice || 9800);
    $("btn-checkout-link").href = pricing.checkoutUrlLifetime || "#";

    const hintEl = $("demo-key-hint");
    if (Config.demoUnlockKey && !License.isPro()) {
      hintEl.innerHTML = `デモ体験用キー: <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px; font-family:var(--font-mono); color:var(--brand-primary);" id="btn-fill-demo-key">${esc(Config.demoUnlockKey)}</button>（クリックで自動入力）`;
      setTimeout(() => {
        const b = $("btn-fill-demo-key");
        if (b) {
          b.onclick = () => {
            $("input-license-key").value = Config.demoUnlockKey;
          };
        }
      }, 0);
    } else if (License.isPro()) {
      const lic = License.getState();
      hintEl.innerHTML = `現在の有効キー: <span class="mono">${esc(lic.key)}</span>`;
    } else {
      hintEl.textContent = "";
    }

    if (reasonMessage) {
      showToast(reasonMessage, "warning");
    }
    openModal("modal-upgrade");
  }

  /* ==================== Dashboard ==================== */
  function renderDashboard() {
    let totalRevenue = 0;
    let unpaidAmount = 0;
    let unpaidCount = 0;
    let estimateTotal = 0;
    let estimateCount = 0;

    state.documents.forEach((doc) => {
      const totals = Tax.calculateDocumentTotals(doc);
      if (doc.type === "invoice") {
        if (doc.status === "paid" || doc.status === "sent" || doc.status === "overdue") {
          totalRevenue += totals.grandTotal;
        }
        if (doc.status === "sent" || doc.status === "overdue") {
          unpaidAmount += totals.grandTotal;
          unpaidCount++;
        }
      } else if (doc.type === "estimate") {
        estimateTotal += totals.grandTotal;
        estimateCount++;
      }
    });

    const goal = Number(state.profile.annualGoal) || 8000000;
    const pct = Math.min(100, Math.round((totalRevenue / goal) * 100));

    const simResult = Tax.simulateFreelanceTax(state.taxSim);

    $("kpi-total-revenue").textContent = Tax.formatYen(totalRevenue);
    $("kpi-goal-sub").textContent = `年間目標達成率 ${pct}%`;
    $("kpi-unpaid").textContent = Tax.formatYen(unpaidAmount);
    $("kpi-unpaid-sub").textContent = `未入金 ${unpaidCount}件`;
    $("kpi-tax-reserve").textContent = Tax.formatYen(simResult.monthlyTaxReserve);
    $("kpi-estimate-total").textContent = Tax.formatYen(estimateTotal);
    $("kpi-estimate-sub").textContent = `進行中の見積 ${estimateCount}件`;

    $("dash-goal-pct").textContent = `${pct}%`;
    $("dash-goal-ratio").textContent = `${Tax.formatYen(totalRevenue)} / ${Tax.formatYen(goal)}`;
    $("dash-goal-bar").style.width = `${pct}%`;

    const tbody = $("dash-recent-tbody");
    const recent = [...state.documents].slice(0, 6);
    if (recent.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-muted" style="text-align:center; padding:24px;">まだ書類がありません。「新規書類を作成」から始めましょう。</td></tr>`;
      return;
    }

    tbody.innerHTML = recent
      .map((doc) => {
        const t = Tax.calculateDocumentTotals(doc);
        const st = STATUS_META[doc.status] || STATUS_META.draft;
        return `
          <tr style="cursor:pointer;" data-open-doc="${esc(doc.id)}">
            <td>
              <div style="font-weight:600;">${esc(doc.title || "(件名なし)")}</div>
              <div class="mono text-muted" style="font-size:11.5px;">${esc(DOC_TYPE_LABELS[doc.type] || "")} / ${esc(doc.docNumber)}</div>
            </td>
            <td>${esc(doc.clientName)}</td>
            <td class="mono" style="font-size:12.5px;">${esc(doc.dueDate || "-")}</td>
            <td><span class="badge ${st.cls}">${st.label}</span></td>
            <td class="text-right mono" style="font-weight:700;">${Tax.formatYen(t.grandTotal)}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("tr[data-open-doc]").forEach((tr) => {
      tr.addEventListener("click", () => openDocumentInEditor(tr.dataset.openDoc));
    });
  }

  /* ==================== Document Editor & A4 Preview ==================== */
  function startNewDocument(type) {
    const docType = type || "invoice";
    const today = new Date().toISOString().slice(0, 10);
    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);

    editingDoc = {
      id: null,
      type: docType,
      docNumber: Store.nextDocNumber(docType, state.documents),
      title: "",
      clientId: "",
      clientName: "",
      clientDepartment: "",
      clientHonorific: "御中",
      issueDate: today,
      dueDate: nextMonth.toISOString().slice(0, 10),
      status: "draft",
      template: License.canUseFeature("proTemplate") ? "modern" : "minimal",
      roundingMode: "floor",
      withholdingEnabled: false,
      showStamp: License.canUseFeature("stamp") && state.profile.stampEnabled,
      notes:
        docType === "estimate"
          ? "本お見積書の有効期限は発行日より30日間となります。"
          : "お振込手数料は貴社にてご負担をお願いいたします。\nインボイス制度対応の適格請求書として発行しております。",
      items: [{ name: "", qty: 1, unit: "式", unitPrice: 0, taxRate: 10 }],
    };
  }

  function openDocumentInEditor(docId) {
    const found = state.documents.find((d) => d.id === docId);
    if (!found) return;
    editingDoc = JSON.parse(JSON.stringify(found));
    switchView("editor");
  }

  function renderEditorForm() {
    if (!editingDoc) return;
    $("ed-mode-label").textContent = editingDoc.id ? "編集中" : "新規作成";
    $("ed-type").value = editingDoc.type;
    $("ed-number").value = editingDoc.docNumber;
    $("ed-status").value = editingDoc.status;
    $("ed-title").value = editingDoc.title;
    $("ed-issue-date").value = editingDoc.issueDate;
    $("ed-due-date").value = editingDoc.dueDate;
    $("ed-client-name").value = editingDoc.clientName;
    $("ed-client-honorific").value = editingDoc.clientHonorific || "御中";
    $("ed-client-dept").value = editingDoc.clientDepartment || "";
    $("ed-withholding").checked = Boolean(editingDoc.withholdingEnabled);
    $("ed-show-stamp").checked = Boolean(editingDoc.showStamp);
    $("ed-rounding").value = editingDoc.roundingMode || "floor";
    $("ed-notes").value = editingDoc.notes || "";

    // Client picker
    const picker = $("ed-client-picker");
    picker.innerHTML =
      `<option value="">取引先マスタから読込...</option>` +
      state.clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");

    // Template pills
    document.querySelectorAll(".tpl-pill").forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.tpl === (editingDoc.template || "minimal"));
    });

    renderLineItemsEditor();
  }

  function renderLineItemsEditor() {
    const container = $("ed-items-container");
    container.innerHTML = editingDoc.items
      .map(
        (item, idx) => `
      <div class="line-item-row" data-idx="${idx}">
        <input type="text" class="form-input item-name" value="${esc(item.name)}" placeholder="品目・作業内容" />
        <input type="number" class="form-input item-qty mono" value="${item.qty}" min="0" step="0.5" />
        <input type="text" class="form-input item-unit" value="${esc(item.unit || "式")}" placeholder="式" />
        <input type="number" class="form-input item-price mono" value="${item.unitPrice}" min="0" step="100" />
        <select class="form-select item-tax">
          <option value="10" ${Number(item.taxRate) === 10 ? "selected" : ""}>10%</option>
          <option value="8" ${Number(item.taxRate) === 8 ? "selected" : ""}>8%軽減</option>
          <option value="0" ${Number(item.taxRate) === 0 ? "selected" : ""}>非課税</option>
        </select>
        <button type="button" class="remove-item-btn" title="行を削除">&times;</button>
      </div>
    `
      )
      .join("");

    container.querySelectorAll(".line-item-row").forEach((row) => {
      const idx = Number(row.dataset.idx);
      const sync = () => {
        editingDoc.items[idx] = {
          name: row.querySelector(".item-name").value,
          qty: Number(row.querySelector(".item-qty").value) || 0,
          unit: row.querySelector(".item-unit").value,
          unitPrice: Number(row.querySelector(".item-price").value) || 0,
          taxRate: Number(row.querySelector(".item-tax").value),
        };
        renderA4Preview();
      };
      row.querySelectorAll("input, select").forEach((el) => el.addEventListener("input", sync));
      row.querySelector(".remove-item-btn").addEventListener("click", () => {
        if (editingDoc.items.length <= 1) return;
        editingDoc.items.splice(idx, 1);
        renderLineItemsEditor();
        renderA4Preview();
      });
    });
  }

  function renderA4Preview() {
    if (!editingDoc) return;
    const sheet = $("a4-preview");
    const tpl = editingDoc.template || "minimal";
    sheet.className = `a4-sheet tpl-${tpl}`;

    const totals = Tax.calculateDocumentTotals(editingDoc);
    const prof = state.profile;
    const titleLabel = DOC_TYPE_LABELS[editingDoc.type] || "請求書";
    const dueLabel =
      editingDoc.type === "estimate"
        ? "有効期限"
        : editingDoc.type === "receipt"
        ? "受領日"
        : "お支払期限";
    const totalBoxLabel =
      editingDoc.type === "estimate"
        ? "お見積金額（税込）"
        : editingDoc.type === "receipt"
        ? "領収金額（税込）"
        : "ご請求金額（税込）";

    const stampImgHtml =
      editingDoc.showStamp && License.canUseFeature("stamp")
        ? `<img class="doc-stamp-img" src="${Stamp.generateDataUrl(prof.stampText || prof.businessName, prof.stampStyle)}" alt="電子印鑑" />`
        : "";

    const rowsHtml = totals.items
      .map(
        (it) => `
        <tr>
          <td>${esc(it.name || "—")}${it.taxRate === 8 ? ' <span style="font-size:8pt;color:#0f766e;">※軽減</span>' : ""}</td>
          <td class="num">${it.qty} ${esc(it.unit || "")}</td>
          <td class="num">${Tax.formatYen(it.unitPrice)}</td>
          <td class="num">${it.taxRate}%</td>
          <td class="num" style="font-weight:600;">${Tax.formatYen(it.amount)}</td>
        </tr>
      `
      )
      .join("");

    const taxBreakdownLines = [];
    if (totals.subtotal10 > 0) {
      taxBreakdownLines.push(`10%対象: ${Tax.formatYen(totals.subtotal10)}（消費税 ${Tax.formatYen(totals.tax10)}）`);
    }
    if (totals.subtotal8 > 0) {
      taxBreakdownLines.push(`8%軽減対象: ${Tax.formatYen(totals.subtotal8)}（消費税 ${Tax.formatYen(totals.tax8)}）`);
    }
    if (totals.subtotal0 > 0) {
      taxBreakdownLines.push(`非課税対象: ${Tax.formatYen(totals.subtotal0)}`);
    }
    if (taxBreakdownLines.length === 0) {
      taxBreakdownLines.push("対象明細なし");
    }

    const showWatermark = !License.isPro() && (Config.freeLimits || {}).showWatermarkOnFree;

    sheet.innerHTML = `
      <div class="doc-accent-bar"></div>
      <div class="doc-header-top">
        <div>
          <h2 class="doc-title">${esc(titleLabel)}</h2>
          ${editingDoc.title ? `<div style="margin-top:6px; font-size:10.5pt; color:#334155;">件名：<strong>${esc(editingDoc.title)}</strong></div>` : ""}
        </div>
        <table class="doc-meta-table">
          <tr><td>書類番号</td><td>${esc(editingDoc.docNumber)}</td></tr>
          <tr><td>発行日</td><td>${esc(editingDoc.issueDate)}</td></tr>
          <tr><td>${esc(dueLabel)}</td><td>${esc(editingDoc.dueDate || "—")}</td></tr>
        </table>
      </div>

      <div class="doc-parties">
        <div class="doc-client">
          <div class="doc-client-name">
            ${esc(editingDoc.clientName || "（取引先名を入力）")}
            <span style="font-size:11pt; font-weight:500; margin-left:6px;">${esc(editingDoc.clientHonorific || "御中")}</span>
          </div>
          ${editingDoc.clientDepartment ? `<div style="font-size:9.5pt; color:#475569; margin-bottom:8px;">${esc(editingDoc.clientDepartment)}</div>` : ""}
          <div style="font-size:8.8pt; color:#475569; margin-top:8px;">
            ${
              editingDoc.type === "estimate"
                ? "下記の通りお見積り申し上げます。"
                : editingDoc.type === "receipt"
                ? "上記正に領収いたしました。"
                : "下記の通りご請求申し上げます。"
            }
          </div>
        </div>

        <div class="doc-sender">
          ${stampImgHtml}
          <div class="doc-sender-name">${esc(prof.businessName)}</div>
          ${prof.representative ? `<div>${esc(prof.representative)}</div>` : ""}
          ${prof.invoiceNumber ? `<div class="mono" style="font-size:8.3pt; color:#0f766e; font-weight:700;">登録番号: ${esc(prof.invoiceNumber)}</div>` : ""}
          <div>${esc(prof.postalCode)} ${esc(prof.address)}</div>
          <div>TEL: ${esc(prof.phone)} / ${esc(prof.email)}</div>
        </div>
      </div>

      <div class="doc-total-box">
        <span class="total-label">${esc(totalBoxLabel)}</span>
        <span class="total-amount">${Tax.formatYen(totals.grandTotal)}</span>
      </div>

      <table class="doc-items-table">
        <thead>
          <tr>
            <th style="width:46%;">品目・内容</th>
            <th class="num" style="width:13%;">数量</th>
            <th class="num" style="width:15%;">単価</th>
            <th class="num" style="width:10%;">税率</th>
            <th class="num" style="width:16%;">金額(税抜)</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="doc-summary-area">
        <div class="doc-tax-breakdown">
          <div style="font-weight:700; margin-bottom:3px; color:#334155;">【税率別内訳（インボイス対応）】</div>
          ${taxBreakdownLines.map((l) => `<div>${esc(l)}</div>`).join("")}
          ${totals.subtotal8 > 0 ? `<div style="margin-top:4px; font-size:7.8pt;">※は軽減税率（8%）対象品目です。</div>` : ""}
        </div>

        <table class="doc-totals-table">
          <tr><td>小計（税抜）</td><td>${Tax.formatYen(totals.subtotal)}</td></tr>
          <tr><td>消費税合計</td><td>${Tax.formatYen(totals.totalTax)}</td></tr>
          ${
            totals.withholdingTax > 0
              ? `<tr><td style="color:#dc2626;">源泉徴収税額</td><td style="color:#dc2626;">-${Tax.formatYen(totals.withholdingTax)}</td></tr>`
              : ""
          }
          <tr class="grand-row"><td>合計金額</td><td>${Tax.formatYen(totals.grandTotal)}</td></tr>
        </table>
      </div>

      ${
        editingDoc.type === "invoice" && prof.bankInfo
          ? `<div class="doc-bank-box">
              <div style="font-weight:700; margin-bottom:2px;">【お振込先】</div>
              <div style="white-space:pre-wrap;">${esc(prof.bankInfo)}</div>
            </div>`
          : ""
      }

      ${
        editingDoc.notes
          ? `<div class="doc-notes-box"><strong>【備考】</strong>\n${esc(editingDoc.notes)}</div>`
          : ""
      }

      ${showWatermark ? `<div class="doc-watermark">Created with KazeBill Free</div>` : ""}
    `;
  }

  function saveCurrentDocument() {
    if (!editingDoc.clientName.trim()) {
      showToast("取引先名を入力してください。", "warning");
      return;
    }

    const isNew = !editingDoc.id;
    if (isNew && !License.canCreateMoreDocs(state.documents.length)) {
      openUpgradeModal("無料プランでは書類は3件まで保存できます。Pro版で無制限に解除しましょう。");
      return;
    }

    if (isNew) {
      editingDoc.id = Store.generateId("doc");
      state.documents.unshift(JSON.parse(JSON.stringify(editingDoc)));
    } else {
      const idx = state.documents.findIndex((d) => d.id === editingDoc.id);
      if (idx >= 0) state.documents[idx] = JSON.parse(JSON.stringify(editingDoc));
      else state.documents.unshift(JSON.parse(JSON.stringify(editingDoc)));
    }

    persist();
    $("ed-mode-label").textContent = "編集中";
    showToast("書類を保存しました！");
  }

  /* ==================== Documents List ==================== */
  function renderDocumentsList() {
    const q = ($("doc-search").value || "").trim().toLowerCase();
    const fType = $("doc-filter-type").value;
    const fStatus = $("doc-filter-status").value;

    const filtered = state.documents.filter((doc) => {
      if (fType !== "all" && doc.type !== fType) return false;
      if (fStatus !== "all" && doc.status !== fStatus) return false;
      if (q) {
        const hay = `${doc.docNumber} ${doc.title} ${doc.clientName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const tbody = $("docs-list-tbody");
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-muted" style="text-align:center; padding:28px;">該当する書類がありません。</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((doc) => {
        const t = Tax.calculateDocumentTotals(doc);
        const st = STATUS_META[doc.status] || STATUS_META.draft;
        const convertBtn =
          doc.type === "estimate"
            ? `<button class="btn btn-secondary btn-sm" data-convert-to="invoice" data-id="${esc(doc.id)}" title="この見積書から請求書を作成">→請求書</button>`
            : doc.type === "invoice"
            ? `<button class="btn btn-secondary btn-sm" data-convert-to="receipt" data-id="${esc(doc.id)}" title="この請求書から領収書を作成">→領収書</button>`
            : "";
        return `
          <tr>
            <td>
              <span class="badge badge-free">${esc(DOC_TYPE_LABELS[doc.type] || "")}</span>
              <div class="mono" style="font-size:12px; margin-top:4px; font-weight:600;">${esc(doc.docNumber)}</div>
            </td>
            <td>
              <div style="font-weight:700;">${esc(doc.clientName)}</div>
              <div class="text-muted" style="font-size:12.5px;">${esc(doc.title || "(件名なし)")}</div>
            </td>
            <td class="mono" style="font-size:12px;">
              <div>発行: ${esc(doc.issueDate)}</div>
              <div class="text-muted">期限: ${esc(doc.dueDate || "-")}</div>
            </td>
            <td>
              <select class="form-select doc-inline-status" data-id="${esc(doc.id)}" style="padding:4px 8px; font-size:12px; width:auto;">
                <option value="draft" ${doc.status === "draft" ? "selected" : ""}>下書き</option>
                <option value="sent" ${doc.status === "sent" ? "selected" : ""}>送付済</option>
                <option value="paid" ${doc.status === "paid" ? "selected" : ""}>入金済</option>
                <option value="overdue" ${doc.status === "overdue" ? "selected" : ""}>支払遅延</option>
              </select>
            </td>
            <td class="text-right mono" style="font-weight:700;">${Tax.formatYen(t.grandTotal)}</td>
            <td>
              <div class="row-actions">
                <button class="btn btn-secondary btn-sm" data-edit-doc="${esc(doc.id)}">編集/PDF</button>
                ${convertBtn}
                <button class="btn btn-ghost btn-sm" data-email-doc="${esc(doc.id)}" title="送付・催促メール作成">✉️</button>
                <button class="btn btn-danger btn-sm" data-delete-doc="${esc(doc.id)}" title="削除">🗑️</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-edit-doc]").forEach((b) => {
      b.onclick = () => openDocumentInEditor(b.dataset.editDoc);
    });
    tbody.querySelectorAll("[data-email-doc]").forEach((b) => {
      b.onclick = () => {
        const doc = state.documents.find((d) => d.id === b.dataset.emailDoc);
        if (doc) openEmailModal(doc);
      };
    });
    tbody.querySelectorAll("[data-delete-doc]").forEach((b) => {
      b.onclick = () => {
        if (!confirm("この書類を削除してもよろしいですか？")) return;
        state.documents = state.documents.filter((d) => d.id !== b.dataset.deleteDoc);
        persist();
        renderDocumentsList();
        showToast("書類を削除しました。", "warning");
      };
    });
    tbody.querySelectorAll("[data-convert-to]").forEach((b) => {
      b.onclick = () => {
        if (!License.canCreateMoreDocs(state.documents.length)) {
          openUpgradeModal("無料プランでは書類は3件までです。Pro版で無制限の書類変換をご利用ください。");
          return;
        }
        const src = state.documents.find((d) => d.id === b.dataset.id);
        if (!src) return;
        const targetType = b.dataset.convertTo;
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = null;
        copy.type = targetType;
        copy.docNumber = Store.nextDocNumber(targetType, state.documents);
        copy.issueDate = new Date().toISOString().slice(0, 10);
        copy.status = targetType === "receipt" ? "paid" : "draft";
        editingDoc = copy;
        switchView("editor");
        showToast(`${DOC_TYPE_LABELS[targetType]}へ変換しました。内容を確認して保存してください。`);
      };
    });
    tbody.querySelectorAll(".doc-inline-status").forEach((sel) => {
      sel.onchange = () => {
        const doc = state.documents.find((d) => d.id === sel.dataset.id);
        if (doc) {
          doc.status = sel.value;
          persist();
          showToast("ステータスを更新しました。");
        }
      };
    });
  }

  /* ==================== Email Generator ==================== */
  function openEmailModal(doc) {
    emailTargetDoc = doc;
    $("email-tone").value = doc.status === "overdue" ? "remind_firm" : "send";
    generateEmailContent();
    openModal("modal-email");
  }

  function generateEmailContent() {
    if (!emailTargetDoc) return;
    const doc = emailTargetDoc;
    const tone = $("email-tone").value;
    const totals = Tax.calculateDocumentTotals(doc);
    const typeLabel = DOC_TYPE_LABELS[doc.type] || "請求書";
    const prof = state.profile;
    const clientLine = `${doc.clientName}\n${doc.clientDepartment ? doc.clientDepartment + "\n" : ""}`;

    let subject = "";
    let body = "";

    if (tone === "send") {
      subject = `【${typeLabel}のご送付】${doc.title || doc.docNumber}（${prof.businessName}）`;
      body = `${clientLine}
いつも大変お世話になっております。${prof.businessName}の${prof.representative || "担当"}です。

「${doc.title || "ご依頼案件"}」の${typeLabel}（PDF）を添付にてお送りいたします。
お手数をおかけいたしますが、内容をご確認のほどよろしくお願いいたします。

■ 書類番号：${doc.docNumber}
■ 金額（税込）：${Tax.formatYen(totals.grandTotal)}
■ ${doc.type === "estimate" ? "有効期限" : "お支払期限"}：${doc.dueDate || "書類記載の通り"}

ご不明な点や修正のご要望がございましたら、お気軽にご連絡ください。
引き続きどうぞよろしくお願いいたします。

────────────────────────
${prof.businessName} ${prof.representative || ""}
TEL: ${prof.phone} / Email: ${prof.email}
────────────────────────`;
    } else if (tone === "remind_soft") {
      subject = `【ご確認のお願い】${doc.docNumber} ${typeLabel}のお振込み状況について`;
      body = `${clientLine}
いつも大変お世話になっております。${prof.businessName}の${prof.representative || "担当"}です。

先日お送りいたしました下記ご請求につきまして、お支払期限（${doc.dueDate}）を迎えておりますが、現時点で当方口座にてご入金の確認ができておりません。

■ 書類番号：${doc.docNumber}
■ 件名：${doc.title}
■ ご請求金額：${Tax.formatYen(totals.grandTotal)}

すでに御社にてお振込みお手続き済みで、行き違いとなっておりましたら大変恐縮ですがご容赦くださいませ。
お忙しいところ恐れ入りますが、ご確認のほどよろしくお願い申し上げます。

${prof.businessName} ${prof.representative || ""}`;
    } else {
      subject = `【至急ご確認】お支払期限超過のご連絡（${doc.docNumber}）`;
      body = `${clientLine}
お世話になっております。${prof.businessName}の${prof.representative || "担当"}です。

下記ご請求書につきまして、お支払期限（${doc.dueDate}）を過ぎておりますが、まだご入金の確認が取れておりません。

■ 書類番号：${doc.docNumber}
■ 件名：${doc.title}
■ ご請求金額：${Tax.formatYen(totals.grandTotal)}

恐れ入りますが、お振込み予定日を本メールへのご返信にてお知らせいただけますでしょうか。
行き違いでお振込み済みの場合は何卒ご容赦ください。

よろしくお願いいたします。
${prof.businessName} ${prof.representative || ""}`;
    }

    $("email-subject").value = subject;
    $("email-body").value = body;
  }

  /* ==================== Clients ==================== */
  function renderClients() {
    const tbody = $("clients-tbody");
    if (state.clients.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" class="text-muted" style="text-align:center; padding:24px;">取引先が登録されていません。</td></tr>`;
      return;
    }

    tbody.innerHTML = state.clients
      .map(
        (c) => `
      <tr>
        <td>
          <strong>${esc(c.name)}</strong> <span class="text-muted" style="font-size:12px;">${esc(c.honorific)}</span>
          <div class="text-muted" style="font-size:12px;">${esc(c.department || "")}</div>
        </td>
        <td>
          <div>${esc(c.contactPerson || "-")}</div>
          <div class="mono text-muted" style="font-size:11.5px;">${esc(c.email || "")}</div>
        </td>
        <td style="font-size:12.5px;">${esc(c.paymentTerms || "-")}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-secondary btn-sm" data-invoice-client="${esc(c.id)}">請求書作成</button>
            <button class="btn btn-ghost btn-sm" data-edit-client="${esc(c.id)}">編集</button>
            <button class="btn btn-danger btn-sm" data-del-client="${esc(c.id)}">削除</button>
          </div>
        </td>
      </tr>
    `
      )
      .join("");

    tbody.querySelectorAll("[data-invoice-client]").forEach((b) => {
      b.onclick = () => {
        const c = state.clients.find((x) => x.id === b.dataset.invoiceClient);
        if (!c) return;
        startNewDocument("invoice");
        editingDoc.clientId = c.id;
        editingDoc.clientName = c.name;
        editingDoc.clientDepartment = [c.department, c.contactPerson ? c.contactPerson + "様" : ""].filter(Boolean).join(" ");
        editingDoc.clientHonorific = c.honorific || "御中";
        switchView("editor");
      };
    });

    tbody.querySelectorAll("[data-edit-client]").forEach((b) => {
      b.onclick = () => {
        const c = state.clients.find((x) => x.id === b.dataset.editClient);
        if (!c) return;
        $("client-form-title").textContent = "取引先を編集";
        $("cli-id").value = c.id;
        $("cli-name").value = c.name;
        $("cli-dept").value = c.department || "";
        $("cli-honorific").value = c.honorific || "御中";
        $("cli-contact").value = c.contactPerson || "";
        $("cli-email").value = c.email || "";
        $("cli-terms").value = c.paymentTerms || "";
      };
    });

    tbody.querySelectorAll("[data-del-client]").forEach((b) => {
      b.onclick = () => {
        if (!confirm("この取引先を削除しますか？")) return;
        state.clients = state.clients.filter((x) => x.id !== b.dataset.delClient);
        persist();
        renderClients();
        showToast("取引先を削除しました。", "warning");
      };
    });
  }

  /* ==================== Tax Simulator ==================== */
  function renderTaxSimulator() {
    const s = state.taxSim;
    $("sim-revenue").value = s.annualRevenue;
    $("sim-expenses").value = s.annualExpenses;
    $("sim-blue").value = String(s.blueDeduction);
    $("sim-other-ded").value = s.otherDeductions;
    $("sim-invoice-mode").value = s.invoiceMode;
    updateTaxSimOutput();
  }

  function updateTaxSimOutput() {
    const res = Tax.simulateFreelanceTax(state.taxSim);
    $("sim-takehome-rate").textContent = `手取り率 ${res.effectiveTakeHomeRate}%`;
    $("sim-monthly-net").textContent = Tax.formatYen(res.monthlyNetTakeHome);
    $("sim-annual-net").textContent = Tax.formatYen(res.netTakeHome);
    $("sim-monthly-reserve").textContent = Tax.formatYen(res.monthlyTaxReserve);
    $("sim-annual-tax").textContent = Tax.formatYen(res.totalTaxesOnly);

    const rev = Math.max(1, res.annualRevenue);
    const pNet = (res.netTakeHome / rev) * 100;
    const pExp = (res.annualExpenses / rev) * 100;
    const pTax = (res.totalTaxesOnly / rev) * 100;
    const pSoc = (res.socialInsurance / rev) * 100;

    $("sim-bar-track").innerHTML = `
      <div style="width:${pNet}%; background:#10b981;" title="手取り"></div>
      <div style="width:${pExp}%; background:#38bdf8;" title="経費"></div>
      <div style="width:${pTax}%; background:#6366f1;" title="税金"></div>
      <div style="width:${pSoc}%; background:#f59e0b;" title="国保・年金"></div>
    `;

    const rows = [
      ["年間売上（税抜）", res.annualRevenue, ""],
      ["年間経費", -res.annualExpenses, "text-muted"],
      ["所得税（復興特別所得税含む）", -res.incomeTax, "text-danger"],
      ["住民税（年額概算）", -res.residentTax, "text-danger"],
      ["個人事業税（290万円控除後5%）", -res.enterpriseTax, "text-danger"],
      ["消費税（インボイス設定に基づく）", -res.consumptionTax, "text-danger"],
      ["国民健康保険＋国民年金（概算）", -res.socialInsurance, ""],
    ];

    $("sim-breakdown-list").innerHTML = rows
      .map(
        ([label, val, cls]) => `
      <div class="sim-breakdown-row">
        <span>${label}</span>
        <strong class="mono ${cls}">${Tax.formatYen(val)}</strong>
      </div>
    `
      )
      .join("");
  }

  /* ==================== Settings & Stamp ==================== */
  function renderSettings() {
    const p = state.profile;
    $("prof-name").value = p.businessName || "";
    $("prof-rep").value = p.representative || "";
    $("prof-invoice-no").value = p.invoiceNumber || "";
    $("prof-goal").value = p.annualGoal || 8000000;
    $("prof-postal").value = p.postalCode || "";
    $("prof-phone").value = p.phone || "";
    $("prof-address").value = p.address || "";
    $("prof-email").value = p.email || "";
    $("prof-bank").value = p.bankInfo || "";
    $("prof-stamp-text").value = p.stampText || p.businessName || "";
    $("prof-stamp-style").value = p.stampStyle || "square";
    refreshStampPreview();
  }

  function refreshStampPreview() {
    const text = $("prof-stamp-text").value || state.profile.businessName || "社印";
    const style = $("prof-stamp-style").value || "square";
    $("settings-stamp-preview").src = Stamp.generateDataUrl(text, style);
  }

  /* ==================== Event Wiring ==================== */
  function bindEvents() {
    // Sidebar navigation
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    document.querySelectorAll("[data-goto]").forEach((el) => {
      el.addEventListener("click", () => switchView(el.dataset.goto));
    });

    // Topbar actions
    $("btn-top-new-doc").onclick = () => {
      startNewDocument("invoice");
      switchView("editor");
    };
    $("btn-list-new-doc").onclick = () => {
      startNewDocument("invoice");
      switchView("editor");
    };
    $("qa-new-invoice").onclick = () => {
      startNewDocument("invoice");
      switchView("editor");
    };
    $("qa-new-estimate").onclick = () => {
      startNewDocument("estimate");
      switchView("editor");
    };

    $("btn-top-csv").onclick = () => {
      if (!License.canUseFeature("csv")) {
        openUpgradeModal("確定申告用CSVエクスポートは Pro 限定機能です。");
        return;
      }
      Store.exportAccountingCsv(state);
      showToast("確定申告用CSV（UTF-8 BOM付）をダウンロードしました！");
    };

    // Upgrade & License
    $("btn-open-upgrade").onclick = () => openUpgradeModal();
    $("btn-activate-key").onclick = () => {
      const res = License.activate($("input-license-key").value);
      if (res.ok) {
        showToast(res.message, "success");
        closeModal("modal-upgrade");
        refreshPlanUI();
        if (currentView === "editor") renderA4Preview();
      } else {
        showToast(res.message, "error");
      }
    };

    // Modal close buttons
    document.querySelectorAll("[data-close-modal]").forEach((b) => {
      b.onclick = () => closeModal(b.dataset.closeModal);
    });
    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => {
        if (e.target === bd) bd.classList.remove("open");
      });
    });

    // Editor live bindings
    const bindField = (id, key, isCheckbox) => {
      $(id).addEventListener("input", (e) => {
        if (!editingDoc) return;
        editingDoc[key] = isCheckbox ? e.target.checked : e.target.value;
        renderA4Preview();
      });
    };
    bindField("ed-type", "type");
    bindField("ed-number", "docNumber");
    bindField("ed-status", "status");
    bindField("ed-title", "title");
    bindField("ed-issue-date", "issueDate");
    bindField("ed-due-date", "dueDate");
    bindField("ed-client-name", "clientName");
    bindField("ed-client-honorific", "clientHonorific");
    bindField("ed-client-dept", "clientDepartment");
    bindField("ed-withholding", "withholdingEnabled", true);
    bindField("ed-rounding", "roundingMode");
    bindField("ed-notes", "notes");

    $("ed-show-stamp").addEventListener("change", (e) => {
      if (e.target.checked && !License.canUseFeature("stamp")) {
        e.target.checked = false;
        openUpgradeModal("電子印鑑の自動生成・押印は Pro 限定機能です。");
        return;
      }
      editingDoc.showStamp = e.target.checked;
      renderA4Preview();
    });

    $("ed-client-picker").addEventListener("change", (e) => {
      const c = state.clients.find((x) => x.id === e.target.value);
      if (!c) return;
      editingDoc.clientId = c.id;
      editingDoc.clientName = c.name;
      editingDoc.clientDepartment = [c.department, c.contactPerson ? c.contactPerson + "様" : ""].filter(Boolean).join(" ");
      editingDoc.clientHonorific = c.honorific || "御中";
      renderEditorForm();
      renderA4Preview();
    });

    $("btn-add-item").onclick = () => {
      editingDoc.items.push({ name: "", qty: 1, unit: "式", unitPrice: 0, taxRate: 10 });
      renderLineItemsEditor();
      renderA4Preview();
    };

    document.querySelectorAll(".tpl-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const tpl = pill.dataset.tpl;
        if ((tpl === "modern" || tpl === "executive") && !License.canUseFeature("proTemplate")) {
          openUpgradeModal("モダン・重厚エグゼクティブテンプレートは Pro 限定です。");
          return;
        }
        editingDoc.template = tpl;
        document.querySelectorAll(".tpl-pill").forEach((p) => p.classList.toggle("active", p === pill));
        renderA4Preview();
      });
    });

    $("btn-save-doc").onclick = saveCurrentDocument;
    $("btn-print-pdf").onclick = () => window.print();
    $("btn-email-from-editor").onclick = () => openEmailModal(editingDoc);

    // Email modal
    $("email-tone").onchange = generateEmailContent;
    $("btn-copy-email").onclick = () => {
      const text = `件名: ${$("email-subject").value}\n\n${$("email-body").value}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast("メール文面をクリップボードにコピーしました！"));
      } else {
        showToast("コピーしました！");
      }
    };

    // Document list filters
    ["doc-search", "doc-filter-type", "doc-filter-status"].forEach((id) => {
      $(id).addEventListener("input", renderDocumentsList);
    });

    // Client form
    $("client-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const id = $("cli-id").value;
      const payload = {
        id: id || Store.generateId("cli"),
        name: $("cli-name").value.trim(),
        department: $("cli-dept").value.trim(),
        honorific: $("cli-honorific").value,
        contactPerson: $("cli-contact").value.trim(),
        email: $("cli-email").value.trim(),
        paymentTerms: $("cli-terms").value.trim(),
      };
      if (id) {
        const idx = state.clients.findIndex((c) => c.id === id);
        if (idx >= 0) state.clients[idx] = payload;
      } else {
        state.clients.unshift(payload);
      }
      persist();
      renderClients();
      $("client-form").reset();
      $("cli-id").value = "";
      $("client-form-title").textContent = "取引先を追加";
      showToast("取引先を保存しました！");
    });

    $("btn-cli-reset").onclick = () => {
      $("client-form").reset();
      $("cli-id").value = "";
      $("client-form-title").textContent = "取引先を追加";
    };

    // Tax Simulator
    ["sim-revenue", "sim-expenses", "sim-blue", "sim-other-ded", "sim-invoice-mode"].forEach((id) => {
      $(id).addEventListener("input", () => {
        state.taxSim = {
          annualRevenue: Number($("sim-revenue").value) || 0,
          annualExpenses: Number($("sim-expenses").value) || 0,
          blueDeduction: Number($("sim-blue").value) || 0,
          otherDeductions: Number($("sim-other-ded").value) || 0,
          invoiceMode: $("sim-invoice-mode").value,
        };
        persist();
        updateTaxSimOutput();
      });
    });

    $("btn-sync-revenue").onclick = () => {
      let sum = 0;
      state.documents.forEach((d) => {
        if (d.type === "invoice") sum += Tax.calculateDocumentTotals(d).subtotal;
      });
      state.taxSim.annualRevenue = sum;
      $("sim-revenue").value = sum;
      persist();
      updateTaxSimOutput();
      showToast("請求書累計（税抜）を反映しました！");
    };

    // Settings
    $("profile-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const inv = $("prof-invoice-no").value.trim().toUpperCase();
      if (inv && !/^T\d{13}$/.test(inv)) {
        showToast("インボイス登録番号は T + 13桁の半角数字で入力してください。", "warning");
        return;
      }
      state.profile = {
        ...state.profile,
        businessName: $("prof-name").value.trim(),
        representative: $("prof-rep").value.trim(),
        invoiceNumber: inv,
        annualGoal: Number($("prof-goal").value) || 8000000,
        postalCode: $("prof-postal").value.trim(),
        phone: $("prof-phone").value.trim(),
        address: $("prof-address").value.trim(),
        email: $("prof-email").value.trim(),
        bankInfo: $("prof-bank").value.trim(),
      };
      persist();
      showToast("自社情報を保存しました！");
    });

    $("prof-stamp-text").addEventListener("input", refreshStampPreview);
    $("prof-stamp-style").addEventListener("change", refreshStampPreview);
    $("btn-save-stamp").onclick = () => {
      state.profile.stampText = $("prof-stamp-text").value.trim();
      state.profile.stampStyle = $("prof-stamp-style").value;
      persist();
      showToast("電子印鑑の設定を保存しました！");
    };

    $("btn-export-json").onclick = () => {
      Store.exportJsonBackup(state);
      showToast("JSONバックアップを保存しました！");
    };

    $("input-import-json").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.profile || !Array.isArray(parsed.documents)) {
            throw new Error("invalid");
          }
          state = parsed;
          persist();
          switchView("dashboard");
          showToast("バックアップデータを復元しました！");
        } catch (_) {
          showToast("バックアップファイルの形式が正しくありません。", "error");
        }
      };
      reader.readAsText(file);
    });

    $("btn-reset-demo").onclick = () => {
      if (!confirm("現在のデータを初期化してデモデータに戻しますか？")) return;
      state = Store.resetDemo();
      editingDoc = null;
      persist();
      switchView("dashboard");
      showToast("デモデータに初期化しました。", "warning");
    };
  }

  /* ==================== Init ==================== */
  document.addEventListener("DOMContentLoaded", () => {
    refreshSidebarCounts();
    refreshPlanUI();
    bindEvents();
    switchView("dashboard");
  });
})();

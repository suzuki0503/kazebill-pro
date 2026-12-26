/**
 * KazeBill Pro - ライセンス認証＆マネタイズ管理モジュール
 * ------------------------------------------------------------
 * サーバーレス環境でも安全に Pro ライセンスを検証・永続化できます。
 * admin-keygen.html と同一のチェックサムアルゴリズムを使用します。
 */
(function (global) {
  const STORAGE_KEY = "kazebill_pro_license_v1";

  function computeChecksum(payload, salt) {
    const input = `${payload}::${salt}`;
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < input.length; i++) {
      const c = input.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 = (Math.imul(h2, 31) + c) >>> 0;
    }
    const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 誤読しやすい 0,O,1,I を除外
    const combined = (h1 ^ h2) >>> 0;
    let code = "";
    let val = combined;
    for (let i = 0; i < 4; i++) {
      code += alphabet[val % alphabet.length];
      val = Math.floor(val / alphabet.length) + ((h1 >>> (i * 5)) & 31);
    }
    return code;
  }

  const License = {
    getConfig() {
      return global.KAZEBILL_CONFIG || {};
    },

    /**
     * ライセンスキーを生成（admin-keygen.html からも利用）
     */
    generateKey(prefixSegment, saltOverride) {
      const cfg = this.getConfig();
      const salt = saltOverride || cfg.licenseSecretSalt || "KAZEBILL-DEFAULT-SALT";
      const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
      const randBlock = () => {
        let s = "";
        for (let i = 0; i < 4; i++) {
          s += alphabet[Math.floor(Math.random() * alphabet.length)];
        }
        return s;
      };
      const seg1 = (prefixSegment || randBlock()).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4).padEnd(4, "X");
      const seg2 = randBlock();
      const payload = `KAZE-${seg1}-${seg2}`;
      const checksum = computeChecksum(payload, salt);
      return `${payload}-${checksum}`;
    },

    /**
     * ライセンスキーの妥当性を検証
     */
    validateKey(rawKey) {
      if (!rawKey || typeof rawKey !== "string") return false;
      const key = rawKey.trim().toUpperCase();
      const cfg = this.getConfig();

      // デモキーの許可（販売時は config.js で空文字にすることで無効化可能）
      if (cfg.demoUnlockKey && key === cfg.demoUnlockKey.trim().toUpperCase()) {
        return true;
      }

      const match = key.match(/^KAZE-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/);
      if (!match) return false;

      const payload = `KAZE-${match[1]}-${match[2]}`;
      const expected = computeChecksum(payload, cfg.licenseSecretSalt || "KAZEBILL-DEFAULT-SALT");
      return match[3] === expected;
    },

    getState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return { isPro: false, key: "", activatedAt: null };
        const parsed = JSON.parse(raw);
        if (parsed && parsed.key && this.validateKey(parsed.key)) {
          return { isPro: true, key: parsed.key, activatedAt: parsed.activatedAt };
        }
      } catch (_) {}
      return { isPro: false, key: "", activatedAt: null };
    },

    isPro() {
      return this.getState().isPro;
    },

    activate(rawKey) {
      const key = (rawKey || "").trim().toUpperCase();
      if (!this.validateKey(key)) {
        return { ok: false, message: "ライセンスキーが無効です。入力内容をご確認ください。" };
      }
      const data = {
        key,
        activatedAt: new Date().toISOString(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return { ok: true, message: "KazeBill Pro が有効化されました！すべての制限が解除されています。" };
    },

    deactivate() {
      localStorage.removeItem(STORAGE_KEY);
    },

    canCreateMoreDocs(currentCount) {
      if (this.isPro()) return true;
      const limit = (this.getConfig().freeLimits || {}).maxDocuments || 3;
      return currentCount < limit;
    },

    canUseFeature(featureName) {
      if (this.isPro()) return true;
      const limits = this.getConfig().freeLimits || {};
      if (featureName === "stamp") return Boolean(limits.allowCustomStamp);
      if (featureName === "csv") return Boolean(limits.allowCsvExport);
      if (featureName === "proTemplate") return Boolean(limits.allowProTemplates);
      return true;
    },
  };

  global.KazeBillLicense = License;
})(window);

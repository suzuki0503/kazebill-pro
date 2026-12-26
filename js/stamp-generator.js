/**
 * KazeBill Pro - 電子印鑑（角印・丸印）Canvas自動生成エンジン
 */
(function (global) {
  const StampGenerator = {};

  /**
   * 文字列を角印（正方形の社印）または丸印（個人印）のPNG DataURLとして生成
   * @param {string} text - 印影の文字（例: "カゼビル制作所之印" や "山田"）
   * @param {"square"|"round"} style - 印鑑スタイル
   * @param {string} color - 印鑑色（デフォルト: 朱色 #c62828）
   */
  StampGenerator.generateDataUrl = function (text, style, color) {
    const cleanText = (text || "社印").trim();
    const inkColor = color || "#c62828";
    const stampStyle = style || "square";

    const size = 240;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = inkColor;
    ctx.fillStyle = inkColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (stampStyle === "round") {
      // 丸印（個人事業主・代表者印風）
      const cx = size / 2;
      const cy = size / 2;
      const r = size * 0.44;

      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      const chars = Array.from(cleanText).slice(0, 4);
      const fontSize = chars.length <= 2 ? 68 : chars.length === 3 ? 52 : 42;
      ctx.font = `700 ${fontSize}px "Hiragino Mincho ProN", "Yu Mincho", "MS PMincho", serif`;

      const step = (r * 1.48) / chars.length;
      const startY = cy - ((chars.length - 1) * step) / 2;
      chars.forEach((ch, idx) => {
        ctx.fillText(ch, cx, startY + idx * step);
      });
    } else {
      // 角印（法人・屋号用、右から左へ縦書き配置）
      const pad = 16;
      const inner = size - pad * 2;

      // 外枠
      ctx.lineWidth = 9;
      ctx.strokeRect(pad, pad, inner, inner);

      // 内側の細い装飾枠
      ctx.lineWidth = 2;
      ctx.strokeRect(pad + 8, pad + 8, inner - 16, inner - 16);

      // 文字を最大9文字（3列×3行）または4文字（2列×2行）に整形
      let chars = Array.from(cleanText.replace(/\s+/g, ""));
      if (chars.length <= 3) {
        chars = chars.concat(["之", "印"].slice(0, 4 - chars.length));
      }
      const cols = chars.length <= 4 ? 2 : 3;
      const rows = Math.ceil(Math.min(chars.length, cols * 3) / cols);
      const maxChars = cols * rows;
      chars = chars.slice(0, maxChars);

      const boxPad = pad + 18;
      const gridW = size - boxPad * 2;
      const gridH = size - boxPad * 2;
      const cellW = gridW / cols;
      const cellH = gridH / rows;
      const fontSize = Math.floor(Math.min(cellW, cellH) * 0.84);

      ctx.font = `700 ${fontSize}px "Hiragino Mincho ProN", "Yu Mincho", "MS PMincho", serif`;

      chars.forEach((ch, index) => {
        const colFromRight = Math.floor(index / rows);
        const row = index % rows;
        const x = size - boxPad - cellW * colFromRight - cellW / 2;
        const y = boxPad + cellH * row + cellH / 2 + 2;
        ctx.fillText(ch, x, y);
      });
    }

    // ほんのわずかな印鑑のかすれ演出（リアルさ向上）
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    for (let i = 0; i < 45; i++) {
      const rx = ((i * 73) % (size - 20)) + 10;
      const ry = ((i * 137) % (size - 20)) + 10;
      ctx.fillRect(rx, ry, 2, 2);
    }

    return canvas.toDataURL("image/png");
  };

  global.KazeBillStamp = StampGenerator;
})(window);

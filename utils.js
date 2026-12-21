/* Tiện ích thuần (không phụ thuộc DOM) — dùng chung cho app.js và tests.html */
(function (global) {
  "use strict";

  /**
   * Phân tích chuỗi dải trang "1-3, 5, 8-10" thành mảng chỉ số 0-based,
   * đã sắp xếp và loại trùng. Bỏ qua token lỗi / ngoài phạm vi.
   */
  function parsePageRanges(input, maxPages) {
    const result = new Set();
    if (!input || !(maxPages > 0)) return [];
    const parts = String(input).split(",").map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      if (part.includes("-")) {
        const pieces = part.split("-");
        if (pieces.length !== 2) continue;
        if (!/^\s*\d+\s*$/.test(pieces[0]) || !/^\s*\d+\s*$/.test(pieces[1])) continue;
        const a = parseInt(pieces[0], 10);
        const b = parseInt(pieces[1], 10);
        const start = Math.max(1, Math.min(a, b));
        const end = Math.min(maxPages, Math.max(a, b));
        for (let i = start; i <= end; i++) result.add(i - 1);
      } else {
        if (!/^\d+$/.test(part)) continue;
        const num = parseInt(part, 10);
        if (num >= 1 && num <= maxPages) result.add(num - 1);
      }
    }
    return Array.from(result).sort((x, y) => x - y);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  global.PDFToolUtils = { parsePageRanges, escapeHtml };
})(typeof window !== "undefined" ? window : globalThis);

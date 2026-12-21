if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}
const { PDFDocument } = window.PDFLib || {};

function showToast(msg, type = "info") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.className = `toast ${type}`;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), type === "error" ? 8000 : 5000);
}
function setProgress(percent, text = "") {
  const wrap = document.getElementById("progress-wrapper");
  const fill = document.getElementById("progress-fill");
  const txt = document.getElementById("progress-text");
  if (!wrap) return;
  if (percent === null) { wrap.classList.add("hidden"); return; }
  wrap.classList.remove("hidden");
  fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
  txt.textContent = text;
}
function isPdfFile(f) {
  return f.type === "application/pdf" || /\.pdf$/i.test(f.name);
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const { parsePageRanges, escapeHtml } = window.PDFToolUtils;

function askPassword(filename) {
  return new Promise((resolve) => {
    const modal = document.getElementById("password-modal");
    const nameEl = document.getElementById("password-filename");
    const input = document.getElementById("password-input");
    const submitBtn = document.getElementById("password-submit-btn");
    const skipBtn = document.getElementById("password-skip-btn");
    nameEl.textContent = `Tệp: ${filename}`;
    input.value = "";
    modal.classList.remove("hidden");
    input.focus();
    const cleanup = (val) => {
      modal.classList.add("hidden");
      submitBtn.onclick = null; skipBtn.onclick = null; input.onkeydown = null;
      resolve(val);
    };
    submitBtn.onclick = () => cleanup({ action: "submit", password: input.value });
    skipBtn.onclick = () => cleanup({ action: "skip", password: "" });
    input.onkeydown = (e) => { if (e.key === "Enter") cleanup({ action: "submit", password: input.value }); };
  });
}

async function loadPdfSmart(file) {
  const rawBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(rawBuffer);
  const base = { file, name: file.name, bytes };

  // Bước 1: file bình thường -> giữ nguyên vector (chất lượng gốc, chữ chọn được)
  try {
    const doc = await PDFDocument.load(bytes);
    return { ...base, pageCount: doc.getPageCount(), mode: "vector", password: "" };
  } catch (_) { /* mã hóa hoặc lỗi cấu trúc -> hỏi mật khẩu rồi thử pdf.js */ }

  // Bước 2: file bị mã hóa (có thể chỉ khóa quyền in/sửa, hoặc khóa cả quyền xem).
  // Luôn hỏi mật khẩu trước — người dùng có thể nhập nếu biết, hoặc bấm "Bỏ qua"
  // để tool tự thử mở không cần mật khẩu (chỉ thành công nếu file không khóa quyền xem).
  // Lưu ý: pdf-lib với ignoreEncryption KHÔNG giải mã nội dung -> trang xuất ra bị hỏng,
  // nên file mã hóa luôn đi qua pdf.js và xuất dạng ảnh.
  const answer = await askPassword(file.name);
  const tryPassword = answer.action === "submit" && answer.password ? answer.password : undefined;
  try {
    const pdfjsDoc = await pdfjsLib.getDocument({ data: bytes.slice(0), password: tryPassword }).promise;
    return { ...base, pageCount: pdfjsDoc.numPages, mode: "raster-fallback", password: tryPassword || "", pdfjsDoc,
      note: tryPassword
        ? "Đã mở khóa bằng mật khẩu (sẽ xuất dưới dạng ảnh chất lượng cao)"
        : "File khóa quyền in/sửa — đã tự chuyển sang chế độ xuất trang dưới dạng ảnh" };
  } catch (err) {
    if (err && err.name === "PasswordException") {
      showToast(
        tryPassword
          ? `Mật khẩu không đúng cho "${file.name}".`
          : `Không thể mở "${file.name}" vì file khóa cả quyền xem (User Password) và bạn chưa nhập mật khẩu.`,
        "error"
      );
    } else {
      showToast(`Không thể đọc "${file.name}": file có thể bị hỏng hoặc không phải PDF hợp lệ.`, "error");
    }
    return null;
  }
}

async function appendRasterPages(targetDoc, pdfjsDoc, pageIndices, onStep) {
  for (let i = 0; i < pageIndices.length; i++) {
    const pageNum = pageIndices[i] + 1;
    const page = await pdfjsDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    const jpgDataUrl = canvas.toDataURL("image/jpeg", 0.88);
    const jpgBytes = await fetch(jpgDataUrl).then((r) => r.arrayBuffer());
    const jpgImage = await targetDoc.embedJpg(jpgBytes);
    const newPage = targetDoc.addPage([viewport.width, viewport.height]);
    newPage.drawImage(jpgImage, { x: 0, y: 0, width: viewport.width, height: viewport.height });
    canvas.width = 0; canvas.height = 0;
    if (onStep) onStep(i + 1, pageIndices.length);
  }
}

document.querySelectorAll(".tab-btn[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn[data-tab]").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

/* ============================================================
 * PWA: cài đặt ra màn hình chính + đăng ký service worker
 * ============================================================ */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
let deferredInstallPrompt = null;
const installBtn = document.getElementById("install-btn");
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  installBtn.classList.remove("hidden");
});
installBtn.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  installBtn.disabled = true;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installBtn.disabled = false;
  installBtn.classList.add("hidden");
});
window.addEventListener("appinstalled", () => {
  installBtn.classList.add("hidden");
  showToast("Đã cài đặt PDF Tool ra màn hình chính!", "ok");
});

let mergeItems = [];
const mergeListEl = document.getElementById("merge-list");
const mergeRunBtn = document.getElementById("merge-run-btn");
const mergeClearBtn = document.getElementById("merge-clear-btn");

function renderMergeList() {
  mergeListEl.innerHTML = "";
  mergeItems.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = "file-item";
    const badge = item.mode === "raster-fallback" ? `<span class="badge">Chế độ ảnh</span>` : item.mode === "vector-unlocked" ? `<span class="badge">Đã bỏ khóa sửa</span>` : "";
    li.innerHTML = `<div class="meta"><strong>${idx + 1}.</strong> ${escapeHtml(item.name)} — ${item.pageCount} trang ${badge}</div>
      <div class="item-controls">
        <button type="button" onclick="moveMergeItem(${idx}, -1)" ${idx === 0 ? "disabled" : ""}>▲</button>
        <button type="button" onclick="moveMergeItem(${idx}, 1)" ${idx === mergeItems.length - 1 ? "disabled" : ""}>▼</button>
        <button type="button" class="remove" onclick="removeMergeItem(${idx})">✕</button>
      </div>`;
    mergeListEl.appendChild(li);
  });
  mergeRunBtn.disabled = mergeItems.length < 2;
  mergeClearBtn.classList.toggle("hidden", mergeItems.length === 0);
}
window.moveMergeItem = (idx, dir) => {
  const target = idx + dir;
  if (target < 0 || target >= mergeItems.length) return;
  [mergeItems[idx], mergeItems[target]] = [mergeItems[target], mergeItems[idx]];
  renderMergeList();
};
window.removeMergeItem = (idx) => {
  if (mergeItems[idx]?.pdfjsDoc) mergeItems[idx].pdfjsDoc.destroy();
  mergeItems.splice(idx, 1);
  renderMergeList();
};
async function handleMergeFiles(fileList) {
  const files = Array.from(fileList); // sao chép: FileList là "live", bị xóa khi reset input
  for (const f of files) {
    if (!isPdfFile(f)) continue;
    const loaded = await loadPdfSmart(f);
    if (loaded) { mergeItems.push(loaded); if (loaded.note) showToast(loaded.note, "warn"); }
  }
  renderMergeList();
}
const mergeDrop = document.getElementById("merge-dropzone");
mergeDrop.addEventListener("dragover", (e) => { e.preventDefault(); mergeDrop.classList.add("dragover"); });
mergeDrop.addEventListener("dragleave", () => mergeDrop.classList.remove("dragover"));
mergeDrop.addEventListener("drop", (e) => { e.preventDefault(); mergeDrop.classList.remove("dragover"); handleMergeFiles(e.dataTransfer.files); });
document.getElementById("merge-input").addEventListener("change", (e) => { handleMergeFiles(e.target.files); e.target.value = ""; });
mergeClearBtn.addEventListener("click", () => { mergeItems.forEach((it) => it.pdfjsDoc && it.pdfjsDoc.destroy()); mergeItems = []; renderMergeList(); });
mergeRunBtn.addEventListener("click", async () => {
  try {
    setProgress(5, "Đang khởi tạo file PDF...");
    const mergedPdf = await PDFDocument.create();
    for (let i = 0; i < mergeItems.length; i++) {
      const item = mergeItems[i];
      setProgress(Math.round((i / mergeItems.length) * 90), `Đang ghép: ${item.name}...`);
      if (item.mode === "raster-fallback") {
        await appendRasterPages(mergedPdf, item.pdfjsDoc, Array.from({ length: item.pageCount }, (_, k) => k));
      } else {
        const src = await PDFDocument.load(item.bytes, { ignoreEncryption: true });
        const copied = await mergedPdf.copyPages(src, src.getPageIndices());
        copied.forEach((p) => mergedPdf.addPage(p));
      }
    }
    setProgress(95, "Đang đóng gói file tải xuống...");
    downloadBlob(new Blob([await mergedPdf.save()], { type: "application/pdf" }), "merged.pdf");
    setProgress(null);
    showToast(`Đã ghép thành công ${mergeItems.length} file PDF!`, "ok");
  } catch (err) { setProgress(null); showToast(`Lỗi khi ghép PDF: ${err.message}`, "error"); }
});

let splitItem = null, selectedPages = new Set(), thumbObserver = null;
const splitDrop = document.getElementById("split-dropzone");
const splitWorkspace = document.getElementById("split-workspace");
const thumbGrid = document.getElementById("thumbnail-grid");
const splitRunBtn = document.getElementById("split-run-btn");
const selectedCountLabel = document.getElementById("selected-count-label");

function updateSelectedUI() {
  selectedCountLabel.textContent = `Đã chọn: ${selectedPages.size} trang`;
  splitRunBtn.disabled = selectedPages.size === 0;
  document.querySelectorAll(".thumb-card").forEach((card) => {
    card.classList.toggle("selected", selectedPages.has(parseInt(card.dataset.index, 10)));
  });
}
async function renderThumbCard(card) {
  if (card.dataset.rendered === "1" || !splitItem?.pdfjsDoc) return;
  card.dataset.rendered = "1";
  try {
    const page = await splitItem.pdfjsDoc.getPage(parseInt(card.dataset.index, 10) + 1);
    const viewport = page.getViewport({ scale: 0.3 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    const wrap = card.querySelector(".thumb-canvas-wrap");
    wrap.innerHTML = ""; wrap.appendChild(canvas);
  } catch (_) {}
}
async function handleSplitFile(file) {
  if (!file || !isPdfFile(file)) return;
  if (splitItem?.pdfjsDoc) splitItem.pdfjsDoc.destroy();
  if (thumbObserver) thumbObserver.disconnect();
  const loaded = await loadPdfSmart(file);
  if (!loaded) return;
  if (!loaded.pdfjsDoc) {
    loaded.pdfjsDoc = await pdfjsLib.getDocument({ data: loaded.bytes.slice(0), password: loaded.password || undefined }).promise;
  }
  splitItem = loaded; selectedPages.clear();
  document.getElementById("split-filename").textContent = loaded.name;
  document.getElementById("split-pagecount").textContent = loaded.pageCount;
  if (loaded.note) showToast(loaded.note, "warn");
  splitDrop.classList.add("hidden"); splitWorkspace.classList.remove("hidden");
  thumbGrid.innerHTML = "";
  thumbObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { if (entry.isIntersecting) { renderThumbCard(entry.target); thumbObserver.unobserve(entry.target); } });
  }, { root: thumbGrid, rootMargin: "150px" });
  for (let i = 0; i < loaded.pageCount; i++) {
    const card = document.createElement("div");
    card.className = "thumb-card"; card.dataset.index = i;
    card.innerHTML = `<div class="thumb-canvas-wrap"><small>Trang ${i + 1}</small></div><span class="thumb-label">${i + 1}</span>`;
    card.addEventListener("click", () => { if (selectedPages.has(i)) selectedPages.delete(i); else selectedPages.add(i); updateSelectedUI(); });
    thumbGrid.appendChild(card); thumbObserver.observe(card);
  }
  updateSelectedUI();
}
splitDrop.addEventListener("dragover", (e) => { e.preventDefault(); splitDrop.classList.add("dragover"); });
splitDrop.addEventListener("dragleave", () => splitDrop.classList.remove("dragover"));
splitDrop.addEventListener("drop", (e) => { e.preventDefault(); splitDrop.classList.remove("dragover"); handleSplitFile(e.dataTransfer.files[0]); });
document.getElementById("split-input").addEventListener("change", (e) => { handleSplitFile(e.target.files[0]); e.target.value = ""; });
document.getElementById("split-reset-btn").addEventListener("click", () => {
  if (splitItem?.pdfjsDoc) splitItem.pdfjsDoc.destroy();
  if (thumbObserver) thumbObserver.disconnect();
  splitItem = null; selectedPages.clear();
  splitWorkspace.classList.add("hidden"); splitDrop.classList.remove("hidden");
});
document.getElementById("apply-range-btn").addEventListener("click", () => {
  if (!splitItem) return;
  const indices = parsePageRanges(document.getElementById("split-range").value, splitItem.pageCount);
  selectedPages = new Set(indices); updateSelectedUI();
  showToast(`Đã chọn ${indices.length} trang theo dải nhập.`, "info");
});
document.getElementById("select-all-btn").addEventListener("click", () => {
  if (!splitItem) return;
  selectedPages = new Set(Array.from({ length: splitItem.pageCount }, (_, i) => i)); updateSelectedUI();
});
document.getElementById("deselect-all-btn").addEventListener("click", () => { selectedPages.clear(); updateSelectedUI(); });
document.getElementById("invert-select-btn").addEventListener("click", () => {
  if (!splitItem) return;
  const next = new Set();
  for (let i = 0; i < splitItem.pageCount; i++) if (!selectedPages.has(i)) next.add(i);
  selectedPages = next; updateSelectedUI();
});
splitRunBtn.addEventListener("click", async () => {
  if (!splitItem || selectedPages.size === 0) return;
  const indices = Array.from(selectedPages).sort((a, b) => a - b);
  const mode = document.querySelector('input[name="split-mode"]:checked').value;
  const baseName = splitItem.name.replace(/\.pdf$/i, "");
  try {
    setProgress(10, "Đang xử lý tách trang...");
    if (mode === "single") {
      const outDoc = await PDFDocument.create();
      if (splitItem.mode === "raster-fallback") {
        await appendRasterPages(outDoc, splitItem.pdfjsDoc, indices, (d, t) => setProgress(10 + Math.round((d / t) * 80), `Đang chuyển ảnh trang ${d}/${t}...`));
      } else {
        const src = await PDFDocument.load(splitItem.bytes, { ignoreEncryption: true });
        (await outDoc.copyPages(src, indices)).forEach((p) => outDoc.addPage(p));
      }
      downloadBlob(new Blob([await outDoc.save()], { type: "application/pdf" }), `${baseName}_split.pdf`);
      showToast(`Đã tách ${indices.length} trang thành 1 file PDF!`, "ok");
    } else {
      const zip = new JSZip();
      const src = splitItem.mode !== "raster-fallback" ? await PDFDocument.load(splitItem.bytes, { ignoreEncryption: true }) : null;
      for (let i = 0; i < indices.length; i++) {
        const pageIdx = indices[i];
        setProgress(10 + Math.round((i / indices.length) * 80), `Đang tạo trang ${pageIdx + 1}...`);
        const single = await PDFDocument.create();
        if (splitItem.mode === "raster-fallback") await appendRasterPages(single, splitItem.pdfjsDoc, [pageIdx]);
        else single.addPage((await single.copyPages(src, [pageIdx]))[0]);
        zip.file(`${baseName}_trang_${pageIdx + 1}.pdf`, await single.save());
      }
      downloadBlob(await zip.generateAsync({ type: "blob" }), `${baseName}_split_pages.zip`);
      showToast(`Đã xuất ${indices.length} file lẻ vào tệp .zip!`, "ok");
    }
    setProgress(null);
  } catch (err) { setProgress(null); showToast(`Lỗi khi tách PDF: ${err.message}`, "error"); }
});

/* ============================================================
 * Tab 3: Gỡ mật khẩu PDF
 * Người dùng nhập mật khẩu ĐÃ BIẾT của chính file của họ để tạo
 * bản PDF "sạch" (không mật khẩu). Đây KHÔNG phải công cụ dò/bẻ
 * mật khẩu: nếu người dùng không biết mật khẩu và bấm "Bỏ qua",
 * loadPdfSmart() đã tự báo lỗi và trả về null — file đó bị loại
 * khỏi danh sách, các file khác vẫn xử lý bình thường như cũ.
 * ============================================================ */
let unlockItems = [];
const unlockListEl = document.getElementById("unlock-list");
const unlockRunBtn = document.getElementById("unlock-run-btn");
const unlockClearBtn = document.getElementById("unlock-clear-btn");

function renderUnlockList() {
  unlockListEl.innerHTML = "";
  unlockItems.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = "file-item";
    const badge = item.mode === "raster-fallback"
      ? `<span class="badge">Đã gỡ khóa — chế độ ảnh</span>`
      : `<span class="badge ok">Vốn không có mật khẩu</span>`;
    li.innerHTML = `<div class="meta"><strong>${idx + 1}.</strong> ${escapeHtml(item.name)} — ${item.pageCount} trang ${badge}</div>
      <div class="item-controls">
        <button type="button" class="remove" onclick="removeUnlockItem(${idx})">✕</button>
      </div>`;
    unlockListEl.appendChild(li);
  });
  unlockRunBtn.disabled = unlockItems.length === 0;
  unlockClearBtn.classList.toggle("hidden", unlockItems.length === 0);
}
window.removeUnlockItem = (idx) => {
  if (unlockItems[idx]?.pdfjsDoc) unlockItems[idx].pdfjsDoc.destroy();
  unlockItems.splice(idx, 1);
  renderUnlockList();
};
async function handleUnlockFiles(fileList) {
  const files = Array.from(fileList);
  for (const f of files) {
    if (!isPdfFile(f)) continue;
    // loadPdfSmart tự hỏi mật khẩu khi cần; nếu người dùng không biết
    // và bấm "Bỏ qua" với file khóa quyền xem, nó trả về null (đã báo lỗi) -> bỏ qua file này.
    const loaded = await loadPdfSmart(f);
    if (loaded) unlockItems.push(loaded);
  }
  renderUnlockList();
}
const unlockDrop = document.getElementById("unlock-dropzone");
unlockDrop.addEventListener("dragover", (e) => { e.preventDefault(); unlockDrop.classList.add("dragover"); });
unlockDrop.addEventListener("dragleave", () => unlockDrop.classList.remove("dragover"));
unlockDrop.addEventListener("drop", (e) => { e.preventDefault(); unlockDrop.classList.remove("dragover"); handleUnlockFiles(e.dataTransfer.files); });
document.getElementById("unlock-input").addEventListener("change", (e) => { handleUnlockFiles(e.target.files); e.target.value = ""; });
unlockClearBtn.addEventListener("click", () => { unlockItems.forEach((it) => it.pdfjsDoc && it.pdfjsDoc.destroy()); unlockItems = []; renderUnlockList(); });

async function buildCleanPdfBytes(item, onStep) {
  if (item.mode === "raster-fallback") {
    const outDoc = await PDFDocument.create();
    await appendRasterPages(outDoc, item.pdfjsDoc, Array.from({ length: item.pageCount }, (_, k) => k), onStep);
    return outDoc.save();
  }
  // Đã không có mật khẩu: lưu lại (re-save) qua pdf-lib để đảm bảo file đầu ra
  // là một PDF "sạch", không còn cờ hạn chế quyền nào sót lại.
  const doc = await PDFDocument.load(item.bytes);
  return doc.save();
}
unlockRunBtn.addEventListener("click", async () => {
  if (unlockItems.length === 0) return;
  try {
    setProgress(5, "Đang gỡ mật khẩu...");
    const outputs = [];
    for (let i = 0; i < unlockItems.length; i++) {
      const item = unlockItems[i];
      const baseName = item.name.replace(/\.pdf$/i, "");
      const bytes = await buildCleanPdfBytes(item, (d, t) =>
        setProgress(5 + Math.round(((i + d / t) / unlockItems.length) * 85), `Đang xử lý ${item.name} (${d}/${t})...`));
      outputs.push({ name: `${baseName}_sach.pdf`, bytes });
    }
    setProgress(95, "Đang đóng gói file tải xuống...");
    if (outputs.length === 1) {
      downloadBlob(new Blob([outputs[0].bytes], { type: "application/pdf" }), outputs[0].name);
    } else {
      const zip = new JSZip();
      outputs.forEach((o) => zip.file(o.name, o.bytes));
      downloadBlob(await zip.generateAsync({ type: "blob" }), "pdf_da_go_mat_khau.zip");
    }
    setProgress(null);
    showToast(`Đã tạo ${outputs.length} file PDF sạch (không mật khẩu)!`, "ok");
  } catch (err) { setProgress(null); showToast(`Lỗi khi gỡ mật khẩu: ${err.message}`, "error"); }
});

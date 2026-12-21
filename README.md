# 📄 PDF Tool — Ghép & Tách PDF (100% trình duyệt)

Ứng dụng web tĩnh để **ghép** và **tách** PDF ngay trên máy bạn. Không có backend, file không bao giờ được upload.

- Ghép nhiều PDF, sắp xếp thứ tự bằng nút ▲ ▼.
- Tách trang bằng lưới thumbnail (lazy-load) hoặc nhập dải `1-3, 5, 8-10`; xuất 1 PDF gộp hoặc từng trang trong `.zip`.
- Hỗ trợ PDF khóa quyền / có mật khẩu (xuất ở chế độ ảnh).
- **Gỡ mật khẩu:** người dùng tự nhập mật khẩu *đã biết* của file để xuất bản PDF sạch (không mật khẩu); file nào không rõ mật khẩu sẽ bị bỏ qua, các file khác vẫn xử lý bình thường. Đây không phải công cụ dò/bẻ mật khẩu.

## Cấu trúc

| File | Vai trò |
| :-- | :-- |
| `index.html` | Giao diện chính |
| `style.css` | Giao diện |
| `utils.js` | Hàm thuần `parsePageRanges`, `escapeHtml` (dùng chung với test) |
| `app.js` | Logic ứng dụng |
| `tests.html` | Bộ unit test chạy trên trình duyệt |
| `.nojekyll` | Cho GitHub Pages phục vụ file nguyên trạng |

## Triển khai lên GitHub Pages

```bash
git init
git add .
git commit -m "PDF Tool"
git branch -M main
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
```

Sau đó vào **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
Trang sẽ có tại `https://<user>.github.io/<repo>/` sau khoảng 1 phút. Kiểm thử tại `/tests.html`.

## Cài đặt ra màn hình chính (PWA)

Trang này là một Progressive Web App — có thể cài như một ứng dụng thật, dùng được cả khi mất mạng (sau lần mở đầu).

- **Android (Chrome):** mở trang, bấm nút **📲 Cài đặt ứng dụng** ở góc phải thanh tab, hoặc vào menu ⋮ → "Cài đặt ứng dụng" / "Thêm vào Màn hình chính".
- **iPhone/iPad (Safari):** bấm nút Chia sẻ (hình vuông mũi tên đi lên) → **Thêm vào MH chính**. Safari không có nút cài tự động như Android.
- **Máy tính (Chrome/Edge):** bấm icon cài đặt ⊕ trên thanh địa chỉ, hoặc nút **📲 Cài đặt ứng dụng**.

Icon ứng dụng, tên hiển thị và chế độ toàn màn hình (không thanh địa chỉ) được khai báo trong `manifest.json`; `sw.js` là service worker lo việc cache file tĩnh để dùng lại khi offline.

## Chạy cục bộ

```bash
python3 -m http.server 8000   # rồi mở http://localhost:8000
```

## Thư viện (CDN)

pdf-lib 1.17.1 · pdf.js 3.11.174 · JSZip 3.10.1 (cần Internet khi mở trang).

## Xử lý PDF bị khóa

1. Thử `pdf-lib` (giữ vector, chữ chọn được).
2. Nếu lỗi do mã hóa → `pdf.js` thử mở không mật khẩu (file chỉ khóa quyền in/sửa) → xuất trang dạng ảnh.
3. Nếu cần mật khẩu mở file → hiện hộp thoại nhập mật khẩu; sai hoặc bỏ qua thì báo lỗi.

## Hạn chế

Bookmark/AcroForm có thể mất khi copy trang; chế độ ảnh làm file lớn hơn và không chọn được chữ; chưa có nén PDF hay ảnh→PDF.

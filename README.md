# Xưởng PDF

Ứng dụng Windows chuyển Word, Excel, PowerPoint, ảnh, văn bản sang PDF, rồi xoay, xóa, kéo đổi thứ tự trang và ghép thành một file. Mọi xử lý diễn ra trên máy, không tải file lên mạng.

Vibe Code: **Vũ Thế Phương**

## Cách dùng

1. Bấm **Thêm file**, hoặc kéo thả file/thư mục vào cửa sổ. Ảnh chụp màn hình dán bằng `Ctrl+V`.
2. Kéo trang để đổi thứ tự. Kéo tên file ở cột trái để dời cả khối trang của file đó.
3. Bấm **Ghép thành 1 PDF**, hoặc **Xuất từng file** để lấy mỗi file một PDF.

| Thao tác | Phím |
|---|---|
| Chọn nhiều trang | `Ctrl`+bấm, `Shift`+bấm, `Ctrl+A` |
| Quay trái / phải | `Ctrl+←` / `Ctrl+→` |
| Lộn trên dưới (180°) | `Ctrl+↓` |
| Dời trang đang chọn | `Alt+←` / `Alt+→` |
| Xóa trang / hoàn tác | `Delete` / `Ctrl+Z` |
| Xem lớn | bấm đúp hoặc `Enter` |

## Định dạng

- Office: doc, docx, docm, rtf, odt, xls, xlsx, xlsm, xlsb, csv, ods, ppt, pptx, odp. Cần Microsoft Office trên máy, hoặc LibreOffice (miễn phí) làm dự phòng.
- Ảnh: jpg, png, heic, webp, tiff nhiều trang, gif (khung đầu), bmp, avif, svg.
- Khác: pdf (kể cả có mật khẩu nếu bạn nhập đúng), txt, log, md, json, xml, html (không tải ảnh từ mạng).

## Giới hạn

- Ghép hoặc xoay làm chữ ký số trong PDF gốc mất hiệu lực. Hãy ghép trước, ký số sau.
- Mục lục (bookmark) của PDF nguồn không được mang sang file ghép.
- File Office có mật khẩu mở file phải bỏ mật khẩu trước. Chưa đọc được bản vẽ dwg.

## Phát triển

```bash
npm install
npm start              # chạy thử
npm test               # kiểm thử lõi (cần python3 với Pillow, python-docx, openpyxl, python-pptx, reportlab; pdftotext)
npm run test:app       # kiểm thử giao diện (cần thêm playwright, LibreOffice)
npm run dist           # tạo bản portable và bộ cài trong dist/ (chạy trên Windows)
```

---

# Xưởng ảnh

Trình ghép ảnh kỷ niệm để in 10×15 cm (và 6×9, 9×12, 13×18, 15×21, 20×30), nằm trong thư mục `xuong-anh/`. Chạy trong trình duyệt, ảnh không rời khỏi máy.

- Thả nhiều ảnh vào một lượt, mỗi ảnh tự vào khung: dải chữ dưới, tràn viền, hai ảnh chồng, zigzag, thư tay, ba hoặc bốn ảnh.
- Ngày lấy từ thông tin ảnh hoặc tên file. Mọi thứ là layer: kéo, co giãn, xoay, chép, ẩn, khóa, xóa, hoàn tác.
- Dán hình ngoài (Ctrl + V) thì tự tách nền thành layer riêng, có cọ xóa và khôi phục.
- Nạp cả thư mục sticker và font riêng một lần, lần sau vẫn còn trong cùng trình duyệt.
- Xuất JPG hoặc PNG 300/600 dpi, PSD nhiều layer, ZIP cả bộ.

Chạy trên máy (cần Node.js và Python):

```bash
node xuong-anh/setup.mjs
```

```bash
python -m http.server 8765 --directory xuong-anh
```

Rồi mở `http://localhost:8765`. Lệnh đầu tải khoảng 60 MB thư viện vào `xuong-anh/vendor/` và chỉ cần chạy một lần.

Giấy phép phần dùng của bên khác: mô hình tách nền `@imgly/background-removal-data` (AGPL-3.0), libheif-js (LGPL-3.0), Fluent Emoji, ag-psd, onnxruntime-web (MIT), JSZip (MIT hoặc GPL-3.0), font từ Google Fonts (OFL). Dùng cá nhân thì không vướng; muốn phát hành thương mại cần xem lại phần AGPL.

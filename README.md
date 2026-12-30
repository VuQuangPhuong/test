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

Repo này còn chứa **[VTP Memories](vtp-memories/README.md)**, ứng dụng album ảnh gia đình, độc lập với Xưởng PDF.

Và **[Đo Nhà 3D](do-nha-3d/README.md)**, app Android đo không gian 3D bằng camera, cũng độc lập.

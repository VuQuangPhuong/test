# Tình trạng dự án – phiên bản 1.0.0

Ba mức: **Xong** (có mã và đã kiểm thử, xem TEST_REPORT.md để biết kiểm bằng cách nào), **Cần máy thật** (có mã, chỉ kết luận được trên HONOR 400 Pro), **Chưa làm** (không có trong ứng dụng, không có nút giả).

## Giai đoạn 1 – Camera và chất lượng ảnh

| Hạng mục | Tình trạng |
|---|---|
| Một lần chụp – hai file, ảnh gốc giữ nguyên byte | Xong |
| Đóng dấu JPEG không nén lại phần ngoài watermark, tới 200MP | Xong |
| CameraX: chụp, zoom, lấy nét, flash, hẹn giờ, chụp liên tiếp | Xong |
| PRO: EV, ISO, tốc độ, nét, cân bằng trắng | Cần máy thật |
| Camera2 độ phân giải tối đa | Cần máy thật |
| Mở camera HONOR và tự nhận ảnh HIGH-RES | Cần máy thật |
| HDR/Đêm của hãng qua CameraX Extensions, Ultra HDR | Cần máy thật |
| Nhận ảnh qua Chia sẻ và nhập ảnh | Xong |
| Chẩn đoán phần cứng, xuất JSON | Xong |

## Giai đoạn 2 – Watermark

| Hạng mục | Tình trạng |
|---|---|
| 21 mẫu, kéo thả, 9 vị trí, phông, màu, nền | Xong |
| Trường tùy chỉnh, đổi nhãn, đổi thứ tự | Xong |
| Logo: xóa nền, viền trắng, đổi cỡ, nhiều logo | Xong |
| GPS, địa chỉ, hướng chụp, QR | Xong; địa chỉ cần máy thật có mạng |
| Bản đồ thu nhỏ OpenStreetMap | Cần máy thật có mạng |
| Vẽ chú thích lên ảnh: mũi tên, khung, khoanh, vẽ tay, chữ, che kín | Xong |

## Giai đoạn 3 – Quản lý và báo cáo

| Hạng mục | Tình trạng |
|---|---|
| Dự án, thư viện, tìm kiếm, yêu thích, chọn nhiều | Xong |
| Ghép ảnh, so sánh trước/sau | Xong |
| PDF, DOCX, XLSX, CSV, ZIP, KML | Xong |
| SHA-256, chữ ký Keystore, kiểm tra thay đổi | Xong |
| Khóa sinh trắc học | Cần máy thật |
| Sao lưu, khôi phục | Xong |
| Video 4K và bản có watermark | Cần máy thật |

## Chưa làm

- Chấm công có bảng công, nhật ký thi công, checklist nghiệm thu. Hiện chỉ có mẫu watermark Chấm công và Nghiệm thu KCS.
- OCR, nhận dạng bằng AI.
- Đồng bộ OneDrive, Google Drive, SharePoint. Cần tài khoản nhà phát triển và mã ứng dụng do bạn đăng ký.
- Máy chủ và bảng điều khiển web.
- Thời tiết trên watermark, tọa độ VN-2000/UTM, xuất KMZ/GPX.
- Xem ảnh theo lịch và trên bản đồ.
- Cắt, xoay, chỉnh màu ảnh.
- Tỉ lệ 1:1, histogram, focus peaking, chọn bitrate hoặc H.265 cho video.
- Giao diện sáng, tiếng Anh.

## Việc nên làm tiếp

1. Chạy **Kiểm tra phần cứng camera** trên HONOR 400 Pro và gửi lại `VTP_Camera_Diagnostic.json`.
2. Dựa vào kết quả đó chốt đường chụp tốt nhất và sửa các mục “Cần máy thật”.
3. Làm chấm công, nhật ký, checklist.

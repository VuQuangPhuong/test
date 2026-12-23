# Lịch sử thay đổi

## 1.1.0 (23/12/2026)

- Mỗi lần chụp chỉ còn **một ảnh** trong thư viện máy (ảnh có watermark). Ảnh gốc cất riêng trong ứng dụng để sửa lại watermark khi cần. Cặp ảnh trùng do bản cũ tạo ra được tự động dọn sau khi cập nhật. Cần hai ảnh như trước thì bật lại trong Cài đặt.
- Dòng thông tin: khung xem trước chỉ hiện đúng những gì sẽ in, không chèn chữ mẫu nữa. Gõ nội dung thẳng vào từng dòng; dòng chỉ có nhãn tự đặt cũng được in.
- Nhập nội dung mà mẫu chưa có dòng tương ứng thì ứng dụng báo và cho thêm ngay.
- Bỏ chế độ HONOR, PRO, 200MP và màn hình kiểm tra phần cứng. Không còn xin quyền đọc thư viện ảnh.
- Rút gọn mã, dung lượng APK giảm mạnh.

## 1.0.1 (23/12/2026)

- Kiểm tra phần cứng camera đo đầy đủ hơn: zoom, ống kính ẩn, Ultra HDR, HDR/Đêm, camera trước độ phân giải lớn, thông số ảnh thật và kiểu file camera máy lưu. File JSON không chứa ảnh, tên file hay vị trí.
- Camera không phản hồi khi chụp độ phân giải tối đa nay được báo lỗi rõ ràng thay vì dừng im lặng.
- Báo cáo Word không còn dư trang trắng ở cuối.
- Thêm tùy chọn build `-PpublicBuild` để tạo APK không kèm hồ sơ riêng.

## 1.0.0 (23/12/2026)

Bản đầu tiên.

- Chụp bằng camera HONOR (từng ảnh hoặc phiên HIGH-RES), CameraX, Camera2 độ phân giải tối đa, nhập ảnh và nhận qua Chia sẻ.
- Đóng dấu JPEG không nén lại phần ngoài watermark; xử lý ảnh tới 200MP theo dải.
- 21 mẫu watermark, trình thiết kế kéo thả, logo có xóa nền và viền.
- Vẽ chú thích lên ảnh và che kín thông tin nhạy cảm.
- GPS, địa chỉ, hướng chụp, bản đồ nhỏ, mã QR.
- Quay video và tạo bản có watermark.
- Thư viện, dự án, tìm kiếm, ghép ảnh, báo cáo PDF/DOCX/XLSX/CSV/ZIP/KML.
- SHA-256, chữ ký Android Keystore, khóa sinh trắc học, sao lưu và khôi phục.

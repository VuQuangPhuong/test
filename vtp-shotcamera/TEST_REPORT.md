# Báo cáo kiểm thử – VTP ShotCamera

Ngày 23/12/2026.

**Chưa kiểm thử trên HONOR 400 Pro thật.** Mọi kết quả dưới đây là từ kiểm thử tự động trên máy tính và từ máy ảo Android 14 (camera ảo 3 MP, không mạng, CPU giả lập nên rất chậm). Thời gian xử lý trên máy ảo không đại diện cho điện thoại.

## 1. Kiểm thử tự động

| Bộ | Kết quả |
|---|---|
| `:jpegcore:test` – bộ đóng dấu JPEG | 16/16 đạt |
| `:app:testDebugUnitTest` – ứng dụng | 11 đạt, 1 bỏ qua (bài xuất ảnh minh họa, chỉ chạy khi cần) |
| `:app:lintDebug` | 0 lỗi |

Nội dung chính:

- Pixel ngoài vùng watermark giống hệt ảnh gốc với JPEG 4:2:0, 4:2:2, 4:4:4, ảnh xám và ảnh có restart marker.
- EXIF giữ nguyên từng byte. Ảnh phụ/gain map được giữ, trừ khi có vùng che kín thì bị bỏ.
- JPEG hỏng hoặc cụt bị từ chối, không tạo file sai. Hủy giữa chừng được.
- Ảnh 16384×12288 xử lý xong với bộ nhớ giới hạn 512 MB.
- Đủ 8 hướng xoay EXIF; 21 mẫu không tràn khung; ảnh thiếu giờ hoặc GPS không bị điền dữ liệu giả.
- Mã ảnh không trùng khi nhập xen kẽ ảnh cũ và ảnh mới.

## 2. Kiểm thử trên máy ảo Android 14

| Việc thử | Kết quả |
|---|---|
| Chụp trong ứng dụng, tạo hai file | Đạt. Bản watermark đủ 1392×1856, chỉ 3,35% pixel thay đổi, đều nằm trong vùng chữ; EXIF nguyên byte |
| Phiên chụp bằng camera máy với ảnh 200MP | Đạt với ứng dụng camera giả lập ghi ảnh 16320×12240 vào DCIM. Tự nhận, tự đóng dấu, 2,74% pixel thay đổi, ảnh trong DCIM không đổi SHA-256; RAM ứng dụng khoảng 93 MB lúc đo |
| Nhận ảnh qua Chia sẻ | Đạt. Bản gốc trùng SHA-256; dùng ngày và GPS trong ảnh, không dùng giờ hiện tại |
| Thêm logo, xóa nền, xóa lỗ chữ, viền trắng, đổi cỡ | Đạt |
| Sửa watermark, vẽ mũi tên, xuất lại | Đạt |
| Quay video và tạo bản có watermark | Đạt với clip HD 31 khung; giữ đủ khung và kích thước, đồng hồ chạy theo giây |
| Báo cáo PDF, Word, Excel, CSV, ZIP, KML | Đạt. PDF, Word mở lại bằng công cụ khác, đúng dấu tiếng Việt; Excel, CSV, KML đọc lại đúng dữ liệu |
| Nút kiểm tra file có bị thay đổi, chữ ký Keystore | Đạt với file chưa bị sửa |
| Bấm sang màn hình khác ngay sau khi chụp | Đạt, vẫn đủ hai file |
| Chẩn đoán phần cứng, chụp thử, xuất JSON | Đạt |
| Sao lưu, khôi phục | Đạt |
| Cài đè bản mới | Đạt, giữ nguyên ảnh, logo, cấu hình |
| Từ chối quyền Camera và Vị trí | Đạt, có hướng dẫn, không sập |
| Ứng dụng bị tắt khi đang đóng dấu | Đạt, mở lại tự làm tiếp |

## 3. Lỗi tìm thấy khi kiểm thử và đã sửa

1. Camera mở quá chậm thì khung ngắm đen mãi. Nay tự nối lại.
2. Đổi chế độ, nối lại camera hoặc chuyển màn hình đúng lúc đang chụp làm mất tấm đó. Nay phải chờ chụp xong.
3. Nhập ảnh cũ làm mã ảnh trong ngày bị trùng. Nay đếm riêng theo từng ngày.
4. Nút Dừng không hủy được việc đóng dấu video.
5. Đóng dấu video bị hủy oan khi máy bận quá 10 giây.
6. Ảnh từ camera máy có thể bị nhận khi chưa ghi xong. Nay chờ file ổn định 3 giây.
7. Nút Watermark/Ảnh gốc che mất dòng chữ đóng dấu.
8. Bản xuất lại bị đổi tên thành `_WM (1).jpg`.
9. Báo cáo Word thiếu tên công ty và phòng ban.
10. Ứng dụng sập nếu máy không có trình chọn file.
11. Báo cáo Word 4 ảnh mỗi trang bị tràn sang trang thứ hai.

Lỗi nhỏ còn lại: báo cáo Word khi đủ 4 ảnh dọc có thể dư một trang trắng ở cuối (thấy khi mở bằng LibreOffice). Xóa trang đó trong Word là xong; bản PDF không bị.

APK bàn giao (đã cài và mở lần cuối trên máy ảo) có SHA-256:
`109b2a943cc46fc6dc59a75a5132646d9b4e21ed288f8c962b4f79f123e777bf`

## 4. Chưa kiểm được

| Việc | Lý do |
|---|---|
| Mọi thứ trên HONOR 400 Pro: mở HIGH-RES, ống kính phụ, HDR/Đêm, độ phân giải mở cho ứng dụng ngoài, tốc độ, nhiệt, pin | Không có máy |
| Chụp nhanh 1 ảnh bằng camera máy | Android chỉ cho camera cài sẵn của hãng nhận lệnh này, máy ảo không có |
| Tra địa chỉ, bản đồ thu nhỏ | Máy ảo không có mạng |
| Tác dụng của từng thông số PRO | Mới xác nhận màn hình hiển thị |
| Chế độ 200MP qua Camera2 | Camera ảo không có |
| Video 4K, 60 fps, video dài | Camera ảo chỉ có HD |
| Khóa bằng vân tay/khuôn mặt | Máy ảo chưa đặt khóa |
| Zoom, lấy nét, flash, hẹn giờ, chụp liên tiếp, phím âm lượng, tìm kiếm, ghép ảnh trước/sau, xóa GPS khi chia sẻ | Chưa thử bằng tay |

## 5. Nên thử trên máy thật theo thứ tự

1. Cài đặt → Kiểm tra phần cứng camera → Bắt đầu chụp thử → Xuất JSON.
2. HONOR → Mở camera, chụp nhiều ảnh → chụp 3 tấm HIGH-RES → quay lại, kiểm tra kích thước trong màn hình chi tiết.
3. Chụp 20 tấm liên tiếp trong ứng dụng, kiểm tra đủ 20 ảnh gốc và 20 ảnh watermark.
4. Quay 1 phút video 4K và xem bản có watermark.
5. Ra ngoài trời kiểm tra GPS, địa chỉ và bản đồ thu nhỏ.

## 6. Bản 1.0.1

Kiểm trên máy ảo Android 14, cài mới hoàn toàn:

| Việc thử | Kết quả |
|---|---|
| Test tự động, lint | 11 đạt, 1 bỏ qua; 0 lỗi lint |
| Mở lần đầu, chụp ở zoom 3× | Đạt. 3 ảnh gốc và đủ 3 bản watermark, pixel ngoài vùng dấu không đổi (đã so 2 ảnh). Trên máy ảo, bản watermark mất vài phút khi khung ngắm đang mở vì CPU quá tải; tốc độ thật cần đo trên điện thoại |
| Camera2 chế độ pixel tối đa | Đạt với camera ảo 6048×4024 (24 MP) |
| Camera2 qua ống kính ẩn | Đạt với 2 ống ảo |
| Camera sập giữa bài chẩn đoán | Bài đó ghi lỗi, các bài sau vẫn chạy, xuất được JSON |
| Zoom và Ultra HDR trong bài chẩn đoán | Chưa kết luận: dịch vụ camera của máy ảo sập đúng lúc này |
| Sửa trang trắng cuối báo cáo Word | Chưa mở lại file để xác nhận |

APK công khai `release/VTP-ShotCamera-v1.0.1.apk` không kèm hồ sơ riêng. SHA-256:
`b3c7e4fd2c4a94d2006b9045c1013e8052bf3ef1d787e1eaf0a52ee82e688e2c`

## 7. Bản 1.1.0

Xuất phát từ ba lỗi người dùng báo khi chạy trên điện thoại thật. Kiểm trên máy ảo Android 14, nâng cấp đè từ 1.0.1:

| Việc thử | Kết quả |
|---|---|
| Test tự động, lint | 13 đạt, 1 bỏ qua; 0 lỗi lint. Có bài kiểm riêng cho lỗi dòng thông tin và cho việc cất ẩn ảnh gốc |
| Chụp một lần, thư viện máy có một ảnh | Đạt. Ảnh gốc nằm trong vùng riêng của ứng dụng, thư viện máy không thấy |
| Cặp ảnh trùng do 1.0.1 tạo ra | Đạt, tự dọn sau khi cập nhật; bản gốc chuyển chỗ được đối chiếu SHA-256 trước khi xóa bản cũ |
| Nâng cấp khi ứng dụng cũ đang ở chế độ PRO (đã bỏ) | Đạt, không sập |
| Tái hiện lỗi “dòng thông tin có tick nhưng không in” | Trên 1.0.1: xem trước hiện chữ mẫu “Ghi chú”, ảnh không có. Trên 1.1.0: xem trước, khung ngắm và ảnh chụp giống nhau |
| Thêm dòng tự gõ; cảnh báo khi mẫu thiếu dòng và nút thêm | Đạt |
| Nhận ảnh qua Chia sẻ khi chưa có quyền đọc GPS của ảnh | Đạt, hỏi quyền rồi giữ đủ GPS, SHA-256 trùng |
| Xem ảnh gốc cất ẩn, lưu bản gốc ra thư viện, xóa | Đạt, không để lại file thừa |
| Báo cáo PDF, Word, sao lưu trên bản đã rút gọn mã | Đạt; Word không còn trang trắng thừa |
| Đóng dấu video trên bản đã rút gọn mã | Đạt với video mẫu 31 khung nạp sẵn. Quay trực tiếp chưa thử lại được ở bản này vì camera ảo quá tải |

Dung lượng APK: 67 MB xuống 7,2 MB.

Lưu ý: khi vừa mở khung ngắm vừa mở bảng nội dung, máy ảo có lúc quá tải và Android tắt ứng dụng vì phản hồi chậm (cũng gặp ở bản 1.0.1). Tắt khung ngắm thì bảng mở bình thường. Chưa đo trên điện thoại thật.

APK công khai `release/VTP-ShotCamera-v1.1.0.apk`, SHA-256:
`5f5bc3b85807d040a459dfb576e9b452993c782b0506589edf8657ab91bbe31a`

## 8. Bản 1.2.0

Người dùng báo ảnh zoom 5× kém nét hơn ứng dụng Camera của máy. Nguyên nhân tìm thấy trong mã: ứng dụng chỉ mở một camera sau và chỉ đặt mức zoom cho camera đó. Máy nào không tự đổi sang ống tele bên trong thì ảnh 5× chỉ còn khoảng 1/25 số pixel của ống chính rồi phóng to lại. **Chưa xác nhận được HONOR 400 Pro mở ống tele cho ứng dụng ngoài hay không**, cần xem mục Ống kính trên máy thật.

| Việc thử (máy ảo Android 14) | Kết quả |
|---|---|
| Test tự động, lint | 14 đạt, 1 bỏ qua; 0 lỗi lint. Có bài kiểm việc chọn ống theo zoom, vật quá gần, không nhảy qua lại |
| Zoom 5× trên camera chỉ có một ống | Báo “có thể kém nét” và đưa nút chụp bằng Camera của máy |
| Zoom trên camera gộp nhiều ống | Nhận đúng ống dài 1,6× đang được dùng, không báo nhầm |
| Chụp qua ứng dụng Camera của máy | Đạt với camera giả lập, trên bản thử trỏ thẳng tới camera đó: ảnh về trùng SHA-256, giữ giờ và GPS gốc, đóng dấu xong |
| Zoom 5×, rời ứng dụng rồi quay lại | Đạt sau khi sửa |
| Chuyển sang camera tele tách riêng | Chưa thử được trên máy ảo (không có loại camera này), mới kiểm logic bằng test |

APK công khai `release/VTP-ShotCamera-v1.2.0.apk`, SHA-256:
`87680b72fcc1f1af56f2dd169c6aab906e3aa06e5c7054d66517ed5be807cf7e`

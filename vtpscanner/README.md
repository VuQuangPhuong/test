# VTPScanner

Quét tài liệu bằng điện thoại thành PDF, cho Android và iPhone. Ảnh được xử lý và lưu ngay trên máy, không gửi lên máy chủ nào.

## Tính năng

- **Quét**: tự tìm mép giấy A3, A4, A5 theo từng khung hình, tự chụp khi giữ yên khoảng nửa giây, nắn phẳng ảnh chụp nghiêng, chụp liên tiếp nhiều trang.
- **Cắt, xoay, lật**: kéo 4 góc có kính lúp, hoặc khung chữ nhật theo tỷ lệ A4, Letter, thẻ CCCD, 1:1, 4:3, 3:2, 16:9.
- **Ghép**: 2–4 ảnh vào một trang A4 (có mẫu CCCD hai mặt đúng cỡ thật), ghép nhiều tài liệu, kéo để đổi thứ tự trang.
- **Màu**: làm rõ (xoá bóng, trắng nền), ảnh gốc, xám, đen trắng, chỉnh sáng và tương phản.
- **Chữ ký**: ký tay, hoặc chụp chữ ký trên giấy để tách nền, rồi đặt lên trang.
- **Xuất**: PDF, JPG, PNG; chọn khổ giấy, chất lượng, lề; khoá PDF bằng mật khẩu (AES-256).
- **Gửi**: mở thư đã đính kèm file, hoặc chia sẻ qua ứng dụng khác.

## Cài trên Android (7.0 trở lên)

1. Trên điện thoại, tải [VTPScanner-1.1.0.apk](download/VTPScanner-1.1.0.apk) (bấm **Download raw file**) và mở file.
2. Đang dùng bản cũ thì cứ cài đè, các bản quét vẫn còn. Android hỏi về nguồn cài đặt: cho phép ứng dụng đang mở file (Files, Zalo, Chrome…) cài ứng dụng, rồi bấm **Cài đặt**. Nếu Play Protect cảnh báo ứng dụng lạ, đó là vì app không phát hành qua Google Play.

## Cài trên iPhone (iOS 15 trở lên)

Apple không cho cài thẳng file `.ipa` như APK; file phải được ký bằng một Apple ID.

| Cách | Cần gì | Thời hạn |
|---|---|---|
| Sideloadly hoặc AltStore, ký bằng Apple ID thường | Máy tính Windows/Mac, cáp | 7 ngày, sau đó ký lại (dữ liệu trong app vẫn còn) |
| Xcode, mở `ios/App/App.xcodeproj` | Máy Mac, Apple ID thường | 7 ngày |
| TestFlight | Tài khoản Apple Developer (trả phí theo năm) | 90 ngày mỗi bản |

Với Sideloadly: tải `VTPScanner-iPhone` ở tab **Actions** của GitHub, giải nén lấy `.ipa`, cắm iPhone, kéo file vào Sideloadly, nhập Apple ID, bấm Start. Sau đó trên iPhone: **Cài đặt › Cài đặt chung › VPN & Quản lý thiết bị** › tin cậy Apple ID; iOS 16 trở lên cần bật thêm **Quyền riêng tư & Bảo mật › Chế độ nhà phát triển**. Điều kiện của Apple có thể thay đổi, hãy xem lại trang của Apple khi cài.

## Giới hạn

- Gỡ ứng dụng là mất các bản quét bên trong. Hãy xuất PDF những tài liệu cần giữ.
- Ứng dụng không khoá kho tài liệu; mật khẩu chỉ áp dụng cho PDF xuất ra.
- Chữ ký đặt lên trang là hình ảnh, không phải chữ ký số có giá trị chứng thực.
- Chưa có nhận dạng chữ (OCR) và chưa xuất ra Word.

## Phát triển

```bash
npm install
npm run dev        # chạy trên trình duyệt
npm test           # kiểm thử hình học
npm run test:scan  # tốc độ và độ chính xác dò mép giấy
npm run test:app   # kiểm thử toàn luồng (cần playwright, ffmpeg, poppler)
npm run sync       # build web và chép vào android/ và ios/
cd android && ./gradlew assembleRelease
```

Bản phát hành Android phải ký bằng cùng một khoá thì mới cài đè được bản cũ. Đặt `vtpscanner-release.jks` và `keystore.properties` trong thư mục này; cả hai đã nằm trong `.gitignore`, không đưa lên GitHub. Khi ra bản mới, tăng `versionCode` trong `android/app/build.gradle`.

| Thư mục | Nội dung |
|---|---|
| `src/lib` | `quad.js` dò và bám 4 góc giấy, bộ lọc OpenCV, lưu trữ IndexedDB, xuất file |
| `src/screens` | Các màn hình |
| `native/vtp-native` | Phần native: soạn email kèm file, lưu vào Download |

# VTP ShotCamera 1.2.0

Ứng dụng Android chụp ảnh hiện trường có đóng dấu thời gian, vị trí, nội dung công việc. Không quảng cáo, không thu phí, không máy chủ.

Nguyên tắc chính: **ảnh gốc luôn được giữ nguyên, thư viện máy chỉ có một ảnh**.

| File | Thư mục | Cách tạo |
|---|---|---|
| Ảnh gốc | Vùng riêng của ứng dụng, thư viện máy không thấy (hoặc `Pictures/VTPShotCamera/Original` nếu bật trong Cài đặt) | Chép nguyên từng byte từ camera, không bao giờ mở ra nén lại |
| Ảnh có watermark | `Pictures/VTPShotCamera/Watermark` | Cùng số pixel với ảnh gốc |

## Vì sao ảnh watermark không bị mờ

Ứng dụng đóng dấu thông thường giải nén ảnh, vẽ chữ rồi nén lại toàn bộ (thường còn thu nhỏ). VTP ShotCamera (module `jpegcore`) chỉ mã hóa lại các khối 8×8/16×16 pixel nằm dưới chữ và logo, bằng đúng bảng lượng tử của ảnh nguồn. Các khối còn lại được chép nguyên hệ số nén nên **pixel ngoài vùng watermark giống hệt ảnh gốc**.

Giới hạn cần biết:

- Vùng ngay dưới và sát mép watermark có được mã hóa lại.
- Ảnh PNG, HEIC, WebP và JPEG lũy tiến không đi được đường trên; ứng dụng giải mã rồi lưu JPEG chất lượng 100, giữ đủ số pixel nhưng không giống hệt từng pixel. Màn hình chi tiết ảnh ghi rõ ảnh đã đi đường nào.
- Chất lượng ảnh gốc do camera của máy quyết định; ứng dụng không làm ảnh nét hơn camera. Xử lý riêng của hãng (AI, ghép nhiều khung khi zoom) chỉ chạy trong ứng dụng Camera của máy; cần chất lượng đó thì dùng nút **Chụp bằng Camera của máy**.

## Cài đặt trên điện thoại

Tải APK: [VTP-ShotCamera-v1.2.0.apk](https://github.com/VuQuangPhuong/test/raw/claude/admiring-maxwell-1pybbx/vtp-shotcamera/release/VTP-ShotCamera-v1.2.0.apk)

Xem [docs/CAI_DAT_HONOR.md](docs/CAI_DAT_HONOR.md).

## Build trên Windows 11

Xem [docs/BUILD_WINDOWS.md](docs/BUILD_WINDOWS.md). Tóm tắt: Android Studio + JDK 17 trở lên, Android SDK Platform 37.2, rồi chạy `gradlew.bat :app:assembleRelease`.

## Cấu trúc

```
jpegcore/   Đóng dấu JPEG theo dải trong miền hệ số nén, Kotlin thuần, không phụ thuộc Android
app/
  camera/     CameraX, đóng dấu video
  imaging/    Tiếp nhận ảnh, hàng đợi đóng dấu, EXIF, SHA-256, chữ ký Keystore
  watermark/  Mô hình mẫu, bộ vẽ, xóa nền logo
  location/   GPS, địa chỉ, la bàn, ô bản đồ
  report/     PDF, DOCX, XLSX, CSV, ZIP, KML, ghép ảnh, sao lưu
  data/       Room, DataStore, MediaStore
  ui/         Jetpack Compose
```

Công nghệ: Kotlin, Jetpack Compose, Hilt, Room, DataStore, WorkManager, CameraX, Media3. minSdk 29, targetSdk 36.

## Kiểm thử

```
gradlew.bat :jpegcore:test
gradlew.bat :app:testDebugUnitTest
gradlew.bat :app:lintDebug
```

Kết quả bản này: [TEST_REPORT.md](TEST_REPORT.md). Phần đã xong và còn thiếu: [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Riêng tư

- Ảnh và dữ liệu nằm trên máy. Ứng dụng không có máy chủ và không tự tải ảnh lên đâu.
- Mạng chỉ dùng cho hai việc: tra địa chỉ từ tọa độ (dịch vụ Geocoder của máy) và tải ô bản đồ OpenStreetMap khi bật bản đồ trên watermark. Cả hai đều gửi tọa độ ra ngoài; tắt GPS hoặc bản đồ trong Cài đặt nếu không muốn.
- Thông tin riêng (tên, công ty, dự án điền sẵn) để ở `app/src/main/assets/personal.json`, file này không được đưa vào kho mã. Xem mẫu `personal.sample.json`.

## Giấy phép phông chữ

Be Vietnam Pro, Roboto Condensed, Barlow Condensed theo SIL Open Font License, xem thư mục `licenses/`.

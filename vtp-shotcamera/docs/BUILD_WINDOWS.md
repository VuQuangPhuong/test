# Build trên Windows 11

## Chuẩn bị

1. Cài Android Studio bản mới nhất (đã kèm JDK).
2. Trong **Settings → Languages & Frameworks → Android SDK**, cài *Android SDK Platform 37.2* và *Build-Tools 36* trở lên.
3. Giải nén mã nguồn vào đường dẫn ngắn, không dấu, ví dụ `D:\VTP\vtp-shotcamera`.
4. Mở thư mục bằng Android Studio, chờ Gradle Sync. Lần đầu cần mạng để tải thư viện.

## Đặt khóa ký

Khóa ký không nằm trong mã nguồn. Để bản mới **cập nhật đè** lên bản đang cài (không mất dữ liệu), phải ký bằng đúng khóa của bản cũ.

1. Lấy `vtp-release.jks` và `keystore.properties` từ gói khóa ký đã nhận riêng.
2. Chép cả hai vào thư mục gốc dự án (cùng chỗ với `gradlew.bat`).

Nếu làm mất khóa: vẫn build được bằng khóa mới, nhưng phải gỡ bản cũ mới cài được, và dữ liệu trong ứng dụng (không phải ảnh) sẽ mất nếu chưa sao lưu.

Tạo khóa mới khi cần:

```
keytool -genkeypair -keystore vtp-release.jks -alias vtp -keyalg RSA -keysize 4096 -validity 20000
```

## Build

```
gradlew.bat :app:assembleRelease
```

APK nằm ở `app\build\outputs\apk\release\app-release.apk`.

## Ra bản cập nhật

1. Tăng `versionCode` (bắt buộc) và `versionName` trong `app/build.gradle.kts`.
2. Nếu đổi cấu trúc bảng trong `data/Db.kt`: tăng `version` của `@Database` và viết `Migration`. Không dùng `fallbackToDestructiveMigration`, vì nó xóa dữ liệu.
3. Build, ký bằng cùng khóa, cài đè.

## Sao lưu khóa ký

Giữ ít nhất hai bản ở hai nơi khác nhau (ví dụ USB cất riêng và kho mật khẩu). Không gửi khóa qua nhóm chat, không đưa lên GitHub.

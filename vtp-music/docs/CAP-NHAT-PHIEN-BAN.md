# Cập nhật phiên bản sau này

1. Mở `app/build.gradle.kts`, tăng `versionCode` thêm 1 và đổi `versionName`, ví dụ `2` và `"1.0.1"`.
2. Build bằng **đúng khóa ký cũ** (`vtp-music-release.jks`). Khác khóa thì Android từ chối cài đè, buộc phải gỡ bản cũ.
3. Cài APK mới đè lên. Thư viện, playlist và cài đặt được giữ nguyên.

**Sao lưu file `.jks` và mật khẩu ở ít nhất hai nơi.** Mất khóa thì không phát hành được bản cập nhật cài đè.

## Khi đổi cấu trúc cơ sở dữ liệu

Tăng `version` trong `data/Db.kt` và thêm `Migration` của Room. Sơ đồ phiên bản hiện tại nằm ở `app/schemas/`. Không dùng `fallbackToDestructiveMigration` vì sẽ xóa playlist của bạn.

## Trước khi gỡ ứng dụng

File nhạc trong `Music/VTP Music` vẫn còn khi gỡ ứng dụng. Playlist, yêu thích và lượt nghe thì mất, nên vào **Cài đặt → Sao lưu thư viện** trước.

## Thêm nguồn nhạc mới

Viết một lớp cài đặt `AudioSourceProvider`, rồi thêm vào danh sách trong `di/AppModule.kt`. Chỉ thêm nguồn cho phép tải.

## Nâng thư viện

Phiên bản thư viện nằm tập trung ở `gradle/libs.versions.toml`. Kotlin, KSP và Hilt phải nâng cùng nhau. Kiểm tra trang phát hành chính thức trước khi nâng.

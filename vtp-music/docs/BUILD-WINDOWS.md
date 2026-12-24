# Build APK bằng Android Studio trên Windows

## Chuẩn bị

1. Cài Android Studio bản ổn định mới nhất từ <https://developer.android.com/studio>.
2. Trong **SDK Manager**, cài:
   - SDK Platforms: **Android 16 (API 36)**
   - SDK Tools (bật *Show Package Details*): **Build-Tools 36.0.0**, **NDK 28.2.13676358**, **CMake 3.22.1**
3. JDK 21: Android Studio đã kèm sẵn. Kiểm tra tại Settings → Build Tools → Gradle → *Gradle JDK*.

Đặt mã nguồn ở đường dẫn ngắn, không dấu, ví dụ `C:\dev\test`. NDK có thể lỗi khi đường dẫn quá dài hoặc có dấu tiếng Việt.

## Mở và chạy

1. Open → chọn thư mục `vtp-music` (không phải thư mục gốc của repo).
2. Chờ Gradle Sync tải thư viện.
3. Bật *Gỡ lỗi USB* trên điện thoại, cắm cáp, rồi bấm **Run**.

## Khóa ký

APK phát hành được ký bằng khóa riêng, **không nằm trong repo** vì repo công khai. Chép hai file được gửi riêng vào thư mục `vtp-music`:

- `vtp-music-release.jks`
- `keystore.properties`

`.gitignore` đã chặn hai file này. Thiếu chúng thì bản release tự ký bằng khóa debug của máy bạn: vẫn chạy, nhưng không cài đè lên bản đã phát hành được.

## Lệnh build

Bản phát hành, kết quả ở `app\build\outputs\apk\release\app-release.apk`:

```bat
gradlew.bat :app:assembleRelease
```

Kiểm thử trên máy tính, không cần điện thoại:

```bat
gradlew.bat :app:testDebugUnitTest
```

Kiểm thử trên điện thoại đang cắm cáp hoặc máy ảo. **Lưu ý:** bộ test này xóa thư viện của ứng dụng và các file nhạc do ứng dụng lưu, nên chỉ chạy trên máy thử:

```bat
gradlew.bat :app:connectedDebugAndroidTest
```

<img src="branding/vtp-music-icon-1024.png" width="96" align="right" alt="VTP Music">

# VTP Music

Ứng dụng nghe nhạc offline cá nhân cho Android, tối ưu cho HONOR 400 Pro (MagicOS). Nhận link chia sẻ, tải nguồn được phép, tách và chuyển đổi MP3 ngay trên máy, phát nhạc nền với Equalizer 10 băng tần. Không quảng cáo, không tài khoản, không máy chủ riêng.

**Tải APK:** [VTP-Music-v1.0.0.apk](release/VTP-Music-v1.0.0.apk) (Android 10 trở lên, ARM64)

## Đọc trước: giới hạn với YouTube

VTP Music **không tải âm thanh từ link YouTube**. YouTube không cấp quyền tải cho ứng dụng bên thứ ba, và lấy luồng âm thanh ra ngoài sẽ phải vượt cơ chế bảo vệ của họ. Khi bạn chia sẻ link YouTube, ứng dụng:

1. Đọc tiêu đề gốc, tên kênh, ảnh thu nhỏ và mã video qua oEmbed, là cổng công khai chính thức.
2. Lưu link vào danh sách **Chờ nguồn tải**.
3. Cho bạn bấm **Dùng file nhạc của tôi** để gắn file bạn đang có. Bài được chuyển sang MP3, giữ đúng tiêu đề, ảnh bìa và link nguồn.

Những nguồn tải tự động được: link trực tiếp tới file nhạc/video, Internet Archive (`archive.org/details/...`), và mọi file âm thanh/video trên điện thoại.

<p>
<img src="docs/anh/dang-nghe.jpg" width="160" alt="Màn hình Đang nghe">
<img src="docs/anh/nhan-link.jpg" width="160" alt="Nhận link chia sẻ">
<img src="docs/anh/equalizer.jpg" width="160" alt="Equalizer">
<img src="docs/anh/thu-vien.jpg" width="160" alt="Thư viện">
<img src="docs/anh/giao-dien-sang.jpg" width="160" alt="Giao diện sáng">
</p>

## Cài đặt

1. Mở link APK ở trên bằng trình duyệt trên điện thoại rồi tải về.
2. Mở file, cho phép **Cài đặt ứng dụng từ nguồn này**, bấm **Cài đặt**.
3. Mở ứng dụng, vào **Thư viện → biểu tượng làm mới** để quét nhạc có sẵn.
4. Làm theo [hướng dẫn cho HONOR 400 Pro](docs/HUONG-DAN-HONOR-400-PRO.md) để nhạc không tự tắt khi khóa màn hình.

## Cách dùng nhanh

| Muốn | Làm |
|---|---|
| Lưu link từ ứng dụng khác | Bấm **Chia sẻ** → chọn **VTP Music** |
| Tải từ link | Thêm nhạc → **Dán liên kết** → **Tải âm thanh** |
| Tách MP3 từ video của mình | Thêm nhạc → **Chọn file âm thanh, video** |
| Thêm nhiều bài vào playlist | Nhấn giữ một bài → chọn thêm → biểu tượng playlist |
| Chỉnh âm thanh cho từng tai nghe | Kết nối tai nghe rồi mở Equalizer, cấu hình tự lưu theo thiết bị |
| Hẹn giờ, lời bài hát, danh sách chờ | Trong màn hình Đang nghe |

Nhạc nằm ở `Music/VTP Music/`, mở được bằng ứng dụng khác và vẫn còn khi gỡ ứng dụng.

## Tài liệu

- [Thiết lập trên HONOR 400 Pro](docs/HUONG-DAN-HONOR-400-PRO.md)
- [Build APK bằng Android Studio trên Windows](docs/BUILD-WINDOWS.md)
- [Cập nhật phiên bản sau này](docs/CAP-NHAT-PHIEN-BAN.md)
- [Báo cáo kiểm thử](docs/BAO-CAO-KIEM-THU.md)
- [Chức năng đã và chưa hoàn thành](docs/CHUC-NANG.md)

## Kỹ thuật

Kotlin, Jetpack Compose (Material 3), MVVM, Hilt, Room, DataStore, WorkManager, Media3 ExoPlayer + MediaLibraryService, OkHttp, Coil. Một module `app`, chia lớp:

| Gói | Vai trò |
|---|---|
| `domain` | Quy tắc thuần Kotlin: link, tên file, LRC, M3U, DSP, đo LUFS, kế hoạch chuyển đổi |
| `source` | `AudioSourceProvider` và các nguồn: YouTube (chỉ thông tin), Internet Archive, link trực tiếp |
| `audio` | Giải mã MediaCodec, mã hóa LAME/AAC/Opus/FLAC, ghi thẻ |
| `download` | Máy trạng thái tác vụ, WorkManager, thông báo |
| `playback` | Service phát nhạc, chuỗi DSP, crossfade, hẹn giờ |
| `data`, `ui`, `di` | Lưu trữ, giao diện, khởi tạo |

**Vì sao không dùng FFmpeg:** FFmpegKit đã ngừng bảo trì từ 2025 và làm APK nặng thêm hàng chục MB. VTP Music dùng MediaCodec có sẵn của Android để giải mã và LAME 3.100 (LGPL, biên dịch từ mã nguồn gốc) để mã hóa MP3.

## Giấy phép thư viện

LAME (LGPL v2) và jaudiotagger (LGPL v2.1) được dùng dạng thư viện; văn bản LAME và font Be Vietnam Pro (OFL 1.1) ở thư mục `licenses/`. Các thư viện AndroidX, Media3, Kotlin, OkHttp, Coil, Reorderable dùng Apache 2.0. Nếu sau này phân phối ứng dụng cho người khác, cần kèm mã nguồn hoặc cách lấy mã nguồn của phần LGPL.

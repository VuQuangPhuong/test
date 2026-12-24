# Báo cáo kiểm thử, phiên bản 1.0.0

- **File được kiểm thử:** `release/VTP-Music-v1.0.0.apk`, đúng file để tải về. SHA-256 `baa5fd8d8ffd30d6eafecfd6580d48468ddcc6e2799dd5739bbab49c77fef92e`
- **Môi trường:** máy ảo Android 11, 15, 16 trên GitHub Actions. APK ARM64 chạy qua lớp dịch lệnh của máy ảo.
- **Nhật ký đầy đủ:** <https://github.com/VuQuangPhuong/test/actions/runs/51502205461>
- **Chưa kiểm thử trên HONOR 400 Pro thật.** Những mục cần máy thật nằm ở cuối báo cáo.

## Kết quả tổng

| Bộ kiểm thử | Android 11 | Android 15 | Android 16 |
|---|---|---|---|
| Kịch bản người dùng trên APK phát hành | Đạt | Đạt | Đạt |
| 29 test tự động trên thiết bị (bản debug, cùng mã nguồn) | 29/29 | 29/29 | 29/29 |
| 44 test JVM (link, tên file, thẻ, DSP, tải mạng) | 44/44 | 44/44 | 44/44 |

## 20 tình huống yêu cầu

| # | Tình huống | Kết quả | Cách kiểm thử |
|---|---|---|---|
| 1 | Nhận link chia sẻ YouTube | Đạt | Gửi intent chia sẻ với video thật; hiện đúng "HÃY TRAO CHO ANH"; không tạo file |
| 2 | Dán link thủ công | Đạt một phần | Nhập link và nút Phân tích đạt. Chưa tự động hóa nút Dán từ clipboard |
| 3 | Nhận link khi mất Internet | Đạt | Tắt Wi-Fi và 4G, chia sẻ link, bật lại mạng: tự tải xong |
| 4 | Tải file được phép | Đạt | Tải qua HTTP, lưu vào `Music/VTP Music` |
| 5 | Tách MP3 từ video | Đạt | MP4, MOV, WEBM, MKV; file gốc không đổi từng byte |
| 6 | Tên tiếng Việt có dấu | Đạt | `Có Chắc Yêu Là Đây - Sơn Tùng M-TP (Official MV).mp3` |
| 7 | Ảnh bìa và metadata | Đạt | Ghi rồi đọc lại bằng Android và ffprobe: MP3, M4A, Opus, FLAC |
| 8 | Tải trùng | Đạt | Trùng link và trùng nội dung đều không tạo file thứ hai |
| 9 | Mất mạng giữa lúc tải | Đạt | Ngắt mạng ở khoảng 17/53 MB, máy chủ ghi nhận tải nối tiếp đúng chỗ dừng |
| 10 | Hết dung lượng | **Chưa kiểm thử** | Có mã kiểm tra và báo lỗi, chưa giả lập được bộ nhớ đầy |
| 11 | Tắt màn hình khi nghe | Đạt | Màn hình tắt, nhạc vẫn phát |
| 12 | Chế độ máy bay | Đạt | Nhạc vẫn phát |
| 13 | Khởi động lại điện thoại | Đạt | Mở lại đúng bài, đúng vị trí |
| 14 | Kết nối tai nghe Bluetooth | Đạt một phần | Nút Phát/Dừng của tai nghe đạt. Chưa thử với tai nghe thật |
| 15 | Ngắt tai nghe | Đạt | Giả lập tín hiệu ngắt của hệ thống: nhạc dừng |
| 16 | Cuộc gọi đến | Đạt | Đổ chuông thì dừng, hết cuộc gọi thì phát tiếp |
| 17 | Nghe liên tục nhiều giờ | **Mới thử 4 phút** | Màn hình tắt, máy ở chế độ Doze sâu |
| 18 | Gỡ ứng dụng | Đạt | File nhạc vẫn còn |
| 19 | Nguồn không được phép | Đạt | YouTube, trang web, HTTP 403/404 bị từ chối rõ ràng |
| 20 | File hỏng | Đạt | File hỏng, video cụt, video không tiếng đều báo thất bại, không tạo file |

## Đã kiểm thử thêm

Crossfade, hẹn giờ hết bài, tốc độ, Equalizer lưu theo thiết bị, hàng đợi, ngẫu nhiên, lời LRC, M3U, sao lưu và khôi phục. WAV 96 kHz/24-bit, âm thanh 5.1. MP3 giải mã ra đủ số mẫu gốc (điều kiện để phát gapless). Đo độ lớn đúng tín hiệu chuẩn EBU 3341, sai số dưới 0,1 LU.

## Lỗi tìm thấy khi kiểm thử và đã sửa

1. Nhạc đứng hẳn khi sang bài khác định dạng, do bộ xử lý âm thanh lặp vô hạn.
2. Mất mạng giữa lúc tải làm bài bị kẹt cho tới khi mở lại ứng dụng.
3. Bấm Tạm dừng ngay sau khi tua bị hiểu thành Phát.
4. Mất vị trí đang nghe nếu mở ứng dụng quá sớm sau khi khởi động lại máy.
5. Nguy cơ gỡ nhầm bài khỏi thư viện khi bộ nhớ chưa sẵn sàng.
6. Chữ đen trên nền đen ở màn hình Đang nghe.
7. File FLAC bị nhận nhầm là PCM.

## Cần bạn thử trên HONOR 400 Pro

- Nghe liên tục 2 đến 3 giờ khi khóa màn hình, sau khi làm [hướng dẫn MagicOS](HUONG-DAN-HONOR-400-PRO.md).
- Tai nghe Bluetooth thật: nối, ngắt, nút bấm, cấu hình Equalizer riêng.
- Chia sẻ từ ứng dụng YouTube thật.
- Độ mượt 120 Hz, nhiệt độ khi chuyển đổi nhiều bài, Android Auto.

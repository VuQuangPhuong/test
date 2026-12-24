# Danh sách chức năng, phiên bản 1.0.0

## Chưa làm, hoặc khác với yêu cầu ban đầu

| Nội dung | Tình trạng | Lý do |
|---|---|---|
| Tải âm thanh từ link YouTube | **Không làm** | YouTube không cấp phép tải cho ứng dụng ngoài. Ứng dụng đọc tiêu đề, lưu link và cho gắn file của bạn |
| Thời lượng, chất lượng của video YouTube | Không hiển thị | oEmbed không cung cấp. API có khóa của Google mới có, và cũng không cho tải |
| Đổi thư mục lưu | Chỉ đổi được thư mục con trong `Music/` | Giới hạn của MediaStore khi không xin quyền toàn bộ bộ nhớ |
| Tự tìm file `.lrc` nằm cạnh file nhạc | Chưa làm | Scoped Storage chặn đọc file không phải media. Có thể nhập LRC bằng nút chọn file, hoặc dán lời |
| Tạm dừng khi đang chuyển đổi | Chưa làm, chỉ hủy được | Chuyển đổi một bài thường chỉ mất vài giây. Tải xuống thì tạm dừng và tiếp tục được |
| Mã hóa FLAC từ nguồn 24-bit | Ra FLAC 16-bit | File FLAC 24-bit có sẵn vẫn được giữ nguyên, không bị hạ xuống |
| Tải lời bài hát từ mạng | Không làm | Cần nguồn có giấy phép |
| Kéo thả hàng đợi khi đang phát ngẫu nhiên | Phải tắt ngẫu nhiên trước | Thứ tự ngẫu nhiên do trình phát quyết định |

## Đã hoàn thành

**Nhận link và nguồn nhạc.** Nhận chia sẻ link, âm thanh, video từ ứng dụng khác. Dán, phân tích, tải, xóa link. Nhận dạng `watch`, `youtu.be`, `music.youtube.com`, `shorts`, `live`. Link trực tiếp MP3, M4A, FLAC, WAV, OGG, Opus, MP4, MKV, MOV, WEBM. Internet Archive, gồm cả album nhiều bài. Kiến trúc `AudioSourceProvider` để thêm nguồn.

**Tải xuống.** Chạy nền, phần trăm, tốc độ, dung lượng, thời gian còn lại. Tạm dừng, tiếp tục từ chỗ dừng, hủy, thử lại. Tự chạy lại khi có mạng. 1 đến 3 bài cùng lúc. Chọn chỉ Wi-Fi hoặc cả 4G/5G. Kiểm tra dung lượng trống. Chống trùng theo mã nguồn, URL và nội dung file. Khôi phục hàng đợi sau khi tắt ứng dụng hoặc khởi động lại máy.

**Chuyển đổi.** MP3 128/192/256/320, AAC, Opus, FLAC, Giữ nguyên gốc. Không nén lại khi nguồn đã đúng định dạng. Hiển thị bitrate nguồn và đầu ra. Âm thanh 5.1 trộn về stereo, nguồn trên 48 kHz đổi về mức MP3 hỗ trợ. Tự nghỉ khi máy quá nóng. Tự dọn file tạm.

**Tên và thẻ.** Giữ nguyên tiêu đề có dấu, xử lý ký tự cấm, tùy chọn bỏ "Official MV". Ghi tên bài, nghệ sĩ, album, nghệ sĩ album, năm, thể loại, link nguồn, ảnh bìa vào MP3, M4A, FLAC, Opus.

**Phát nhạc.** Phát nền, màn hình khóa, thanh thông báo có nút yêu thích, tai nghe. Ngẫu nhiên, lặp một, lặp tất cả, hàng đợi kéo thả, nhớ vị trí. Gapless, crossfade 0 đến 12 giây. Hẹn giờ 15/30/45/60/90 phút hoặc hết bài. Lời LRC chạy theo nhạc. Tự dừng khi có cuộc gọi hoặc ngắt tai nghe. Duyệt thư viện trên Android Auto.

**Âm thanh.** Equalizer 10 băng tần, 9 preset và Tùy chỉnh, Bass Boost, Treble, mở rộng âm trường, cân bằng trái/phải, tốc độ 0.5x đến 2.0x, cân bằng độ lớn theo chuẩn EBU R128, chống vỡ tiếng. Toàn bộ là DSP riêng, không phụ thuộc phần cứng. Lưu cấu hình riêng cho loa và từng thiết bị Bluetooth.

**Thư viện.** Đủ 10 danh mục theo yêu cầu. Tìm có dấu và không dấu. Playlist, chọn nhiều bài, sắp xếp, sửa thông tin, đổi ảnh bìa, tìm file trùng, nhập/xuất M3U, sao lưu và khôi phục. Tách riêng "Xóa khỏi playlist" và "Xóa file vĩnh viễn".

**Giao diện.** AMOLED Black, Tối, Sáng, Theo hệ thống. Tiếng Việt mặc định, có tiếng Anh. Màu nền theo ảnh bìa, sóng âm vẽ từ phổ tần thật. Chọn tần số quét cao nhất. Hướng dẫn chạy nền MagicOS có nút mở nhanh.

**Quyền riêng tư.** Không quảng cáo, không SDK theo dõi, không lưu cookie, không xin quyền danh bạ, vị trí, camera, micro hay toàn bộ bộ nhớ.

# Thiết kế

## Ý tưởng: một cuốn sách được khâu bằng chỉ

Mọi thứ xoay quanh cuốn sách thật: album là sách trên kệ, có gáy, có nếp gấp, lật bằng ngón tay. Chi tiết nhận diện duy nhất được lặp lại là **đường chỉ khâu gáy sách**: nối các năm trên dòng thời gian, nối ảnh con lớn dần, viền trang giấy ở trang chủ, và nằm giữa cuốn sách trong logo. Ngoài chi tiết đó, giao diện giữ yên lặng để ảnh lên tiếng.

Logo là cuốn sách mở, hai trang lượn thành trái tim, ba chấm là Ba, Mẹ và con.

## Ba phương án giao diện

Xem trực tiếp bằng ảnh của gia đình tại **Cá nhân → Tùy chỉnh → So sánh ba phương án**.

| | A. Luxury Minimalist | B. Warm Family Story | C. Creative Scrapbook |
|---|---|---|---|
| Bố cục đầu trang | Ảnh trọn màn hình, chữ giữa | Trang giấy khâu đè lên mép ảnh | Ảnh dán băng keo, chữ viết tay |
| Chữ tiêu đề | Cormorant Garamond | Playfair Display nghiêng | Patrick Hand |
| Mạnh | Tôn ảnh cưới, ảnh studio | Hợp cả ảnh cưới lẫn ảnh con ngủ gật | Vui, trẻ |
| Yếu | Hơi lạnh với ảnh đời thường | Ít bất ngờ hơn C | Nhiều chi tiết, dùng lâu dễ mệt |

**Đề xuất B, đang đặt làm mặc định.** Album gia đình phần lớn là ảnh điện thoại chụp vội; phương án B làm những tấm đó đẹp lên mà không đòi ảnh phải hoàn hảo. Sự sang trọng của A và chất thủ công của C vẫn dùng được ở từng cuốn album qua 10 phong cách và 30 mẫu.

## Nghiên cứu các website tham khảo

Truy cập ngày 24/12/2026 bằng trình duyệt tự động. Ở những trang mở được, tôi **đọc được phần chữ và cấu trúc trang; phần lớn hình ảnh không hiện** vì nằm ở máy chủ phụ bị chặn. Vì vậy các ý dưới đây là về cách tổ chức và tính năng, không phải về thị giác của các trang đó.

### Đọc được nội dung (10 trang)

| Trang | Điều ghi nhận | Áp dụng |
|---|---|---|
| shutterfly.com (cả bài "Photo Book Layout Ideas") | Mỗi trang một ảnh chính lớn, ảnh nhỏ vây quanh; ảnh trọn trang cho khoảnh khắc lớn nhất; trang tiêu đề đơn giản để chia chương; kết bằng một ảnh hoặc lời đáng nhớ | Ảnh yêu thích được làm ảnh chính của trang; chương mở bằng một ảnh, tiêu đề, ngày |
| mixbook.com | Story Mode tạo ba phiên bản sách để chọn; mẫu theo chủ đề như Year in Review, Our Year in Chapters | "Thiết kế tự động" đưa ra ba phương án có bìa xem trước; trang tổng kết năm |
| polarsteps.com | Theo dõi từng chặng, tóm tắt chuyến đi, sách du lịch, dùng được khi mất mạng, không quảng cáo | Trang "Từng ngày một" trong mẫu du lịch |
| blurb.com | Người dùng thường đặt 1–3 ảnh mỗi trang; sách layflat cho ảnh trải liền hai trang | Nhịp 1–4 ảnh mỗi trang, nhiều trang một ảnh |
| printique.com | Ảnh toàn cảnh và ảnh nhóm hợp trải hai trang; có tự xếp ảnh | Ảnh tràn đôi chỉ dùng ảnh ngang đủ nét |
| artifactuprising.com | Bìa vải, chữ ép kim; dòng sách em bé, cưới, du lịch riêng | Mẫu bìa vải ép kim: Family Forever, Travel Passport, Our Family Legacy |
| dayoneapp.com | Xem lại khoảnh khắc cũ, mẫu nhật ký, bản đồ các chuyến đi, in thành sách | Ngày này năm xưa; mẫu nhật ký; Những nơi đã qua |
| pixieset.com | Tải ảnh có mã PIN, chọn kích thước tải, khách đánh dấu yêu thích | Link có PIN, bật tắt tải ảnh, thả tim |
| pic-time.com | Bìa, lưới, font và màu tùy chỉnh theo từng bộ ảnh; trình chiếu | Mỗi album một phong cách riêng |
| smugmug.com | Giữ nguyên ảnh gốc, mật khẩu, kiểm soát quyền xem | Giữ bản gốc từng byte, quyền theo album |

Phần lớn các ý trên trùng với yêu cầu ban đầu và đã có sẵn trước khi đọc. Ba điều thật sự thay đổi nhờ nghiên cứu là: ảnh chính lớn hơn hẳn, ba phương án tự động, và trang "Từng ngày một".

### Không đọc được (14 trang)

- **Trang web từ chối truy cập tự động:** canva.com, milkbooks.com, behance.net, dribbble.com, awwwards.com, format.com, family-album.com. Tôi không tìm cách vượt qua.
- **Không kết nối được:** photobookvietnam.com, apple.com, tinybeans.com.
- **Chưa mở mạng để thử lại:** pinterest.com, flickr.com, adobe.com/express, photos.google.com.

Tôi không ghi nhận tham khảo gì từ 14 trang này. Phần từ khóa ở mục III.2 cũng chưa tìm được trên Canva, Pinterest và Behance vì lý do trên; mới có một lượt tìm kiếm web chung về nguyên tắc dàn trang.

Toàn bộ mẫu, họa tiết, tranh minh họa và logo được vẽ mới bằng mã trong dự án này, không sao chép từ trang nào. Font chữ lấy từ gói Fontsource, giấy phép mở.

## Font tiếng Việt

Đã kiểm tra bằng máy đủ 134 chữ cái tiếng Việt có dấu (hoa và thường) cho cả 13 font. Prata thiếu dấu ba chấm "…", trình duyệt tự lấy từ font dự phòng.

## Tự đánh giá

Thang 10, dựa trên ảnh chụp màn hình với tranh minh họa, chưa có ảnh thật và chưa có người dùng thật.

| Tiêu chí | Điểm | Lý do |
|---|---|---|
| Thẩm mỹ | 8,5 | Nhất quán, có dấu riêng; cần xem lại với ảnh thật |
| Chuyên nghiệp | 8 | Bìa và trang mở đầu tốt; trang nhiều ảnh nhỏ còn đơn giản |
| Truyền cảm xúc | 8 | Tuổi con, thư, ngày này năm xưa làm tốt việc này |
| Kể chuyện | 8 | Lời kể xen giữa ảnh; phụ thuộc vào việc bạn chịu viết |
| Hài hòa màu | 9 | Theo đúng bảng màu yêu cầu |
| Đọc tiếng Việt | 9 | Đủ dấu, dòng thoáng |
| Điện thoại | 8 | Không tràn ngang; Studio trên màn hình nhỏ dùng được nhưng chật |
| Trình chiếu TV | 8 | Đúng ở 1080p và 4K mô phỏng, chưa thử TV thật |
| Thêm ảnh | 9 | Kéo thả hoặc chia sẻ, tự bỏ trùng |
| Dùng lâu dài | 8 | Dữ liệu xuất được, 100.000 ảnh vẫn mượt; phụ thuộc phí lưu trữ |

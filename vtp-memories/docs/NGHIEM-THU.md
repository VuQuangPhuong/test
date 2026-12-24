# Nghiệm thu

Kiểm thử ngày 24/12/2026 bằng Chromium tự động và Supabase chạy thật trong Docker. **Chưa thử trên HONOR 400 Pro, máy Windows, iPhone, Safari hay Smart TV thật.** Dữ liệu là ảnh tạo bằng mã và tranh minh họa; chưa có ảnh nào của gia đình.

## Các tình huống yêu cầu

| Tình huống | Kết quả | Cách kiểm |
|---|---|---|
| Tạo album mới | Đạt | `e2e/local` |
| Tải lên 100 ảnh cùng lúc | Đạt, khoảng 4 giây với ảnh nhỏ | `e2e/local` |
| Ảnh độ phân giải cao | Đạt, 8192 × 6144; file 9 MB tải lên từng phần, bản gốc khớp từng byte | `e2e/local`, `e2e/cloud` |
| Ảnh không có EXIF | Đạt, đánh dấu "đoán" | `e2e/local`, `tests/core` |
| Ảnh sai hướng | Đạt, kiểm tra tới từng điểm ảnh | `e2e/local` |
| Nhập lại ảnh trùng | Đạt | `e2e/local` |
| Thêm ảnh cũ vào album đã tạo | Đạt, giữ thứ tự xếp tay và trang đã khóa | `e2e/local`, `tests/book` |
| Điện thoại → laptop và ngược lại | Đạt, hai trình duyệt riêng biệt, theo thời gian thực | `e2e/cloud` |
| Mở link khi chưa đăng nhập | Đạt | `e2e/cloud` |
| Khách không xem được album riêng tư | Đạt | `supabase/tests` |
| Khách không sửa, xóa được | Đạt | `supabase/tests` |
| Thu hồi chia sẻ | Đạt, có hiệu lực ngay | `supabase/tests`, `e2e/cloud` |
| Trình chiếu trộn nhiều album | Đạt, không lặp ảnh | `e2e/view` |
| Ảnh dọc, ngang, vuông | Đạt, không méo | `e2e/view` |
| Màn hình 16:9 | Đạt ở 1920 × 1080, 2560 × 1440, 3840 × 2160 mô phỏng | `e2e/view` |
| Mất mạng giữa lúc tải lên | Đạt, tự tiếp tục | `e2e/cloud` |
| Cài đặt PWA | Chromium xác nhận đủ điều kiện cài; mở được khi mất mạng; nhận ảnh chia sẻ (mô phỏng) | `e2e/view` |
| Màn hình điện thoại và máy tính | Đạt ở 6 kích thước, 19 trang mỗi kích thước | `e2e/view` |
| Thư mục máy tính tự cập nhật | Đạt khi trang đang mở: tự tạo album, thêm ảnh mới khi mở lại. Thử bằng thư mục giả lập của trình duyệt | `e2e/local` |
| Website chia sẻ trên Vercel | Đạt với thư viện `@vercel/blob` thật và kho giả lập; `vercel build` dựng được. Chưa thử trên tài khoản Vercel thật | `e2e/vercel` |
| Thư mục chia sẻ OneDrive | Đạt: ghi PDF không kèm GPS, tự cập nhật, không đè file khác, chặn chọn nhầm thư mục gốc. Thử bằng thư mục giả lập, chưa thử với OneDrive thật | `e2e/local` |
| Sao lưu và khôi phục | Đạt, bản gốc khớp dung lượng và SHA-256 | `e2e/local` |
| GitHub Actions build | Đạt, cả kiểm thử giao diện lẫn kiểm thử trên Supabase thật | Actions |
| GitHub Actions deploy | **Chưa chạy.** Cần gộp vào nhánh mặc định và bật Pages | [TRIEN-KHAI.md](TRIEN-KHAI.md) |

Hiệu năng đo trên máy kiểm thử: 20.000 ảnh mở trong 0,8 giây; 100.000 ảnh mở trong 3,4 giây, cuộn 60 khung hình/giây. Điện thoại thật sẽ chậm hơn.

## Lỗi tìm thấy khi kiểm thử và đã sửa

- Bản tải "không kèm GPS" vẫn còn GPS với ảnh nhỏ.
- Hai máy sửa cùng một chỗ khi mất mạng: bản cũ bị đè mà không báo.
- Người cập nhật có thể gắn ảnh riêng tư của chủ vào album khác để xem.
- Không đọc được ngày chụp trong một số file HEIC.
- Dòng thời gian trống nếu mở đúng lúc đang đồng bộ.

## Làm khác hoặc chưa có

| Mục | Tình trạng |
|---|---|
| Nghiên cứu 24 website | Đọc được 10, không đọc được 14. Xem [THIET-KE.md](THIET-KE.md) |
| Tên và ngày sinh của con | Không ghi vào mã nguồn vì repo công khai. Nhập lúc khởi tạo; mẫu số 10 tự lấy tên |
| Quét VTP_MEMORIES | Công cụ đã xong, **chưa có thư mục thật** để chạy |
| AI viết nhật ký | Đã thử với dịch vụ giả lập. **Chưa gọi AI thật** vì chưa có khóa, nên chưa đánh giá được văn phong |
| Sync Agent | Đã thử trên Linux, gồm tự tạo album, chọn mẫu, nhớ album đã đổi tên. Script cài đặt đã chạy bằng PowerShell 7 với phần đăng ký tác vụ nền giả lập; **chưa chạy trên Windows** |
| Video | Nhập, xem, trình chiếu được; chưa nén, chưa chuyển mã, không đưa vào photobook. Đã thử với video ngắn tự tạo, chưa thử MP4/MOV H.264, HEVC từ điện thoại |
| Tách album | Tạo album mới từ ảnh đã chọn; chưa tự tách theo ngày |
| Bản đồ | Vẽ điểm theo GPS ngay trên máy, không có nền bản đồ |
| Lịch kỷ niệm | Chưa có trang lịch; có Ngày này năm xưa và tìm theo ngày |
| Zalo, Messenger | Dùng bảng chia sẻ của điện thoại; máy tính thì sao chép link. Viber có nút riêng |
| Chia sẻ thư, tuổi của con | Khách không thấy, để không lộ ngày sinh |
| Studio | Chọn từng phần tử một; chưa chọn nhiều cùng lúc |
| Safari, Firefox | Chưa kiểm thử. Đồng bộ thư mục chỉ có ở Chrome, Edge trên máy tính |
| Sao lưu lên đám mây tự động | Chưa có; sao lưu là thao tác tay |

## Bạn cần làm

1. Bật GitHub Pages và gộp nhánh.
2. Tạo dự án Supabase, chạy migration, tạo gia đình.
3. Cung cấp API key AI nếu muốn dùng.
4. Chạy `npm run scan` với VTP_MEMORIES.
5. Thử trên HONOR 400 Pro và TV thật, báo lại chỗ chưa ổn.

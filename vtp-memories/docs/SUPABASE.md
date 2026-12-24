# Nối Supabase

Làm một lần, khoảng nửa giờ. Sau bước này ảnh sẽ có trên mọi máy và chia sẻ được bằng link.

> Giao diện và bảng giá của Supabase thay đổi theo thời gian. Nếu tên mục khác với dưới đây, hãy theo supabase.com/docs.

## 1. Tạo dự án

supabase.com → New project. Chọn khu vực **Southeast Asia (Singapore)** cho nhanh, đặt mật khẩu cơ sở dữ liệu và cất kỹ.

## 2. Tạo bảng, quyền và kho ảnh

```bash
cd vtp-memories
```

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <mã-dự-án>
```

```bash
npx supabase db push
```

Lệnh cuối tạo toàn bộ bảng, chính sách RLS và kho ảnh riêng tư tên `family`. Mã dự án là phần đầu của Project URL.

Không dùng dòng lệnh được thì mở SQL Editor, dán lần lượt nội dung ba file trong `supabase/migrations` theo đúng số thứ tự và chạy từng file.

## 3. Đưa hàm máy chủ lên

```bash
npx supabase functions deploy share tv ai-write
```

Ba hàm này tự kiểm tra quyền nên `verify_jwt` đã đặt `false` trong `supabase/config.jsonc`. Sau khi có địa chỉ trang, chỉ cho trang của bạn gọi:

```bash
npx supabase secrets set APP_ORIGINS=https://<tên-tài-khoản>.github.io
```

## 4. Cài đặt đăng nhập

Authentication:

- **Sign In / Providers → Email**: bật **Confirm email**, mật khẩu tối thiểu 8 ký tự.
- **URL Configuration**: Site URL và Redirect URLs là địa chỉ trang của bạn.
- Email mặc định của Supabase giới hạn số lượng gửi mỗi giờ. Gia đình ít người thì đủ, nhiều hơn thì cấu hình SMTP riêng.

## 5. Trở thành chủ sở hữu: làm ngay sau khi xong bước 4

1. Mở ứng dụng → **Đăng nhập vào gia đình**. Nếu chưa khai báo biến ở GitHub, nhập Project URL và khóa publishable (Settings → API Keys).
2. Tạo tài khoản, xác nhận email, đăng nhập.
3. Bấm **Tạo gia đình**.

**Người đầu tiên bấm nút này là chủ sở hữu**, sau đó không ai tạo thêm được nữa. Vì vậy đừng để trống bước này qua ngày.

Mời người thân: Cá nhân → Gia đình → nhập email. Người đó tạo tài khoản bằng đúng email ấy là vào được. Khi cả nhà đã vào, tắt **Allow new users to sign up** cho chắc.

| Quyền | Làm được gì |
|---|---|
| Chủ sở hữu | Mọi thứ, kể cả album riêng tư, chia sẻ và xóa hẳn |
| Được cập nhật | Thêm ảnh, sửa album không đặt "Chỉ mình tôi" |
| Chỉ xem | Xem album đã mở cho gia đình **và** đã bật "Đã hoàn thiện" |
| Khách có link | Xem đúng album trong link, không cần tài khoản |

## 6. AI viết nhật ký (không bắt buộc)

Tạo API key tại console.anthropic.com, chọn một mã model trong trang tài liệu model của Anthropic, rồi:

```bash
npx supabase secrets set ANTHROPIC_API_KEY=<khóa> AI_MODEL=<mã-model>
```

Bật trong ứng dụng: Cá nhân → Tùy chỉnh → **Dùng AI hỗ trợ viết**. Khóa chỉ nằm ở máy chủ. Mặc định chỉ gửi chữ bạn nhập. Muốn gửi ảnh phải bật cho từng lần, và công tắc tự tắt sau khi viết xong. Dịch vụ này tính phí theo lượng dùng, nên đặt hạn mức chi tiêu trong Console.

## 7. Hạn mức

Theo kết quả tìm kiếm tháng 12/2026, gói miễn phí có khoảng 1 GB lưu trữ, 50 MB mỗi file, 5 GB băng thông mỗi tháng, và **tạm ngừng dự án nếu một tuần không ai dùng**. Tôi chưa mở được trang giá chính thức để đối chiếu, bạn hãy xem supabase.com/pricing.

Ước lượng nhanh: mỗi ảnh điện thoại 5 MB cộng các bản xem khoảng 2 MB, tức **1 GB chứa chừng 140 ảnh**. Với thư viện gia đình thật, bạn sẽ cần gói trả phí. Nhập hạn mức và đơn giá vào Cá nhân → Lưu trữ để được cảnh báo từ 80%.

## 8. Khóa kiểu cũ

Supabase đang thay khóa `anon`/`service_role` bằng `sb_publishable_…`/`sb_secret_…`; các nguồn nói khác nhau về hạn cuối (cuối 2026 hoặc đầu 2027). Hãy dùng khóa publishable ngay từ đầu. Hàm máy chủ đã nhận cả hai kiểu, và bộ kiểm thử phân quyền đã chạy với cả hai.

## Khi có sự cố

| Hiện tượng | Xử lý |
|---|---|
| "Tài khoản chưa thuộc gia đình nào" | Email chưa xác nhận hoặc chưa được mời đúng email |
| Link báo "Album chưa được mở" | Album đang "Chỉ mình tôi" hoặc "Gia đình", hoặc cần PIN mà link không có PIN |
| Lộ link | Cá nhân → Đường link → Thu hồi. URL ảnh đã cấp hết hạn trong tối đa 30 phút |
| Lộ khóa secret | Settings → API Keys → thu hồi khóa đó, tạo khóa mới |

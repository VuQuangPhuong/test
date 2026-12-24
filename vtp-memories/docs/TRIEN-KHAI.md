# Đưa lên GitHub Pages

Quy trình nằm ở `.github/workflows/vtp-memories.yml`. Mỗi lần mã nguồn thay đổi trên nhánh mặc định, GitHub tự kiểm thử, build và đưa lên mạng. **Thêm ảnh không cần làm lại bước nào ở đây**, vì ảnh nằm trong kho riêng chứ không nằm trong mã nguồn.

## Làm một lần

1. **Đưa mã vào nhánh mặc định.** Gộp nhánh làm việc vào nhánh mặc định của repo. Chỉ nhánh này được phép triển khai.
2. **Bật Pages.** Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. **Khai báo máy chủ** (bỏ qua nếu chưa làm Supabase). Settings → Secrets and variables → Actions → thẻ **Variables** → New repository variable:

   | Tên | Giá trị |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL của Supabase |
   | `VITE_SUPABASE_KEY` | Khóa **publishable** (hoặc anon) |

   Hai giá trị này xuất hiện trong trang web nên đặt ở Variables, không phải Secrets. Nếu lỡ dán khóa bí mật, quy trình sẽ tự dừng.
4. **Chạy.** Actions → VTP Memories → Run workflow. Xong sẽ có địa chỉ dạng `https://<tên-tài-khoản>.github.io/<tên-repo>/`.

> Repo hiện chứa cả ứng dụng Xưởng PDF. Trang Pages chỉ đăng phần `vtp-memories`. Muốn địa chỉ đẹp hơn, hãy tạo repo riêng tên `vtp-memories`, chép thư mục `vtp-memories` và `.github/workflows/vtp-memories.yml` sang.

## Tên miền riêng

1. Settings → Pages → Custom domain, nhập tên miền, bật Enforce HTTPS.
2. Ở nhà cung cấp tên miền, tạo bản ghi CNAME trỏ về `<tên-tài-khoản>.github.io`.
3. Chạy lại workflow. Đường dẫn gốc tự đổi thành `/`.
4. Sửa Site URL và Redirect URLs trong Supabase theo tên miền mới.

Đổi địa chỉ trang thì trình duyệt coi là trang khác: dữ liệu lưu trên máy không theo sang. Hãy sao lưu hoặc nối Supabase trước khi đổi.

## Cập nhật ứng dụng

- Người dùng không phải cài lại. Lần mở kế tiếp sẽ hiện **Có phiên bản mới**, bấm **Cập nhật**.
- Muốn quay về bản cũ: Actions → chọn lần chạy tốt gần nhất → Re-run all jobs.
- Thay đổi cơ sở dữ liệu nằm trong `supabase/migrations`, cần chạy `npx supabase db push` trước khi đưa giao diện mới lên.

## Trang công khai, ảnh thì không

Ai biết địa chỉ cũng mở được màn hình đăng nhập, nhưng không thấy ảnh nào. Trang có thẻ `noindex` và `robots.txt` chặn máy tìm kiếm, không có ảnh xem trước khi dán link. Các thẻ này là lời yêu cầu, còn việc bảo vệ ảnh do máy chủ đảm nhiệm.

# Cài đặt trên các thiết bị

Mở địa chỉ trang của gia đình trên từng máy rồi làm theo phần tương ứng.

> Các bước cho HONOR 400 Pro và TV viết theo tài liệu và trình duyệt mô phỏng, **chưa thử trên máy thật**. Tên mục có thể khác chút ít theo phiên bản.

## HONOR 400 Pro và Android

1. Mở bằng **Chrome**, đăng nhập.
2. Bấm dấu ba chấm → **Thêm vào màn hình chính** → **Cài đặt**.
3. Mở ứng dụng từ biểu tượng cuốn sách.

**Gửi ảnh từ Thư viện:** chọn ảnh → Chia sẻ → VTP Memories. Chưa thấy tên ứng dụng thì mở ứng dụng một lần rồi thử lại, hoặc khởi động lại máy.

**Giữ ảnh nguyên chất lượng:** nên gửi thẳng từ Thư viện hoặc chọn trong ứng dụng. Ảnh đi qua Zalo, Messenger thường đã bị nén và mất ngày chụp.

**Trong lúc tải nhiều ảnh:** để ứng dụng mở. Android dừng trang web khi chạy nền; mở lại thì tự tiếp tục từ chỗ dở. Nếu máy hay tắt ứng dụng, vào phần quản lý pin và cho phép Chrome chạy nền.

**Dữ liệu di động:** mặc định chỉ tải lên bằng Wi-Fi. Đổi ở trang Thêm ảnh.

## Windows 10 và 11

1. Mở bằng **Edge** hoặc **Chrome**.
2. Bấm biểu tượng cài đặt ở cuối thanh địa chỉ → **Cài đặt**.
3. Chuột phải vào biểu tượng dưới thanh tác vụ → Ghim.

**Thư mục đồng bộ:** trang Thêm ảnh → Thêm thư mục. Mỗi lần mở ứng dụng, bấm **Đồng bộ ngay**, ảnh mới sẽ được thêm.

### VTP Sync Agent: tự tải lên cả khi đã đóng trình duyệt

Trình duyệt không chạy nền sau khi đóng, nên cần một chương trình nhỏ. Chương trình **chỉ đọc** thư mục bạn chỉ định.

1. Cài Node.js bản LTS từ nodejs.org.
2. Chép thư mục `tools/sync-agent` về máy.
3. Chuột phải `install.ps1` → Run with PowerShell, làm theo câu hỏi.

Nếu Windows chặn script, mở PowerShell trong thư mục đó:

```bash
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

Mật khẩu không được lưu; phiên đăng nhập nằm ở `%LOCALAPPDATA%\VTP Sync`. Xem nhật ký ở `agent.log` trong cùng thư mục. Gỡ bằng `uninstall.ps1`. Nên tạo riêng một tài khoản quyền "Được cập nhật" cho Agent thay vì dùng tài khoản chủ sở hữu.

## iPhone và iPad

Safari → Chia sẻ → **Thêm vào MH chính**. iOS chưa hỗ trợ nhận ảnh từ menu Chia sẻ và có thể xóa dữ liệu của trang lâu ngày không mở, nên hãy nối Supabase.

## Smart TV

- **Dễ nhất:** phản chiếu màn hình. Windows bấm `Windows + K`; Android dùng ô chiếu màn hình trong bảng thông báo.
- **TV có trình duyệt:** mở `<địa-chỉ-trang>/#/tv`, TV hiện mã 6 số. Trên điện thoại vào Cá nhân → TV, nhập mã, chọn album. Điện thoại trở thành điều khiển. Mã hiệu lực 10 phút, dùng một lần; phiên hết hạn sau 24 giờ.
- Trình duyệt trên TV đời cũ có thể không chạy được. Khi đó hãy cắm một thiết bị Android TV/Google TV hoặc laptop.

## Cho ông bà

Cá nhân → Tùy chỉnh → **Chế độ ông bà** để chữ và nút lớn hơn. Đơn giản hơn nữa: gửi một đường link không hết hạn, ông bà chỉ cần bấm vào là xem.

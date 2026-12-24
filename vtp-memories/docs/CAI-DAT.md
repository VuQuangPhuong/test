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

**Chia sẻ qua OneDrive (không tốn tiền, không cần Supabase):**

1. Tạo thư mục riêng trong OneDrive, ví dụ `VTP_CHIA_SE`, **nằm ngoài** thư mục ảnh gốc. Đặt **Always keep on this device**.
2. Trong ứng dụng: **Cá nhân → Chia sẻ → Chọn thư mục chia sẻ**, chọn thư mục vừa tạo, rồi bật những album muốn chia sẻ. Mỗi album thành một file PDF.
3. Trong OneDrive: bấm **Chia sẻ** ở thư mục đó, chọn **Bất cứ ai**, **Có thể xem**, đặt mật khẩu nếu muốn, sao chép liên kết rồi dán vào ứng dụng.

- Có ảnh mới thì PDF tự được ghi lại trong lúc ứng dụng đang mở; link giữ nguyên.
- PDF không kèm GPS hay thông tin máy ảnh. Video không có trong PDF.
- Người có link tải được file về. Tắt một album thì PDF của nó bị xóa khỏi thư mục, nhưng OneDrive có thể còn giữ trong Thùng rác, và bản người khác đã tải thì không lấy lại được.
- Tài khoản công ty có thể đặt hạn cho link. Nhập ngày hết hạn vào ứng dụng để được nhắc trước 14 ngày.
- Ứng dụng chỉ ghi và xóa những file do chính nó tạo.

**Thư mục đồng bộ (không cần Supabase):** trang Thêm ảnh → **Thêm thư mục** → chọn `D:\VTP_MEMORIES`. Chỉ làm một lần.

- Mỗi thư mục con tự thành một album, tự chọn mẫu theo tên, như Sync Agent bên dưới.
- Sau đó hễ mở trang là ảnh mới tự được thêm; đang mở thì quét lại mỗi 2 phút.
- Nếu trình duyệt hỏi lại quyền đọc thư mục, chọn **Cho phép trong mọi lần truy cập** để lần sau không hỏi nữa.
- Dùng cửa sổ thường, **không dùng cửa sổ ẩn danh/InPrivate**: Chrome có lỗi làm sập trình duyệt khi nhớ thư mục ở chế độ đó.
- Thư mục có thể nằm trong OneDrive, với điều kiện đặt **Always keep on this device**.
- Chỉ có ở Chrome và Edge trên máy tính. Ảnh nằm trên máy đó; muốn thấy trên điện thoại thì cần Supabase.

### VTP Sync Agent: tự tải lên cả khi đã đóng trình duyệt

Trình duyệt không chạy nền sau khi đóng, nên cần một chương trình nhỏ. Chương trình **chỉ đọc** thư mục bạn chỉ định.

1. Cài Node.js bản LTS từ nodejs.org.
2. Trong thư mục mã nguồn, mở `tools/sync-agent` và **bấm đúp `CAI-DAT.cmd`**.
3. Đăng nhập, rồi dán đường dẫn các thư mục ảnh. `D:\VTP_MEMORIES` được thêm sẵn nếu có.

Từ đó chỉ cần chép ảnh vào thư mục. Agent tự làm phần còn lại:

- **Mỗi thư mục con thành một album.** Tên lấy từ thư mục, bỏ số thứ tự và ngày ở đầu. Thư mục tên chung chung như `DCIM`, `Camera`, `100HONOR` thì lấy tên thư mục cha.
- **Tự chọn mẫu** theo tên: "Dam Cuoi" ra mẫu cưới, "Da Lat" ra mẫu du lịch, "Be …" ra mẫu em bé. Trang sách tự dàn khi bạn mở album.
- **Thư mục có tên con** (đã nhập trong hồ sơ) đi thẳng vào album hành trình của con.
- **Bạn đổi tên album thì cứ đổi**, ảnh mới vẫn vào đúng chỗ. Album đã xóa không tự mọc lại.
- **Album mới luôn "Chỉ mình tôi".** Muốn người thân xem thì bạn mở quyền.
- **Xóa ảnh trong thư mục không xóa ảnh trên web**, và ngược lại.

Mật khẩu không được lưu; phiên đăng nhập nằm ở `%LOCALAPPDATA%\VTP Sync`, nhật ký ở `agent.log` trong cùng thư mục. Thêm thư mục sau này: bấm đúp `CAI-DAT.cmd` lần nữa. Gỡ bằng `uninstall.ps1`.

Trên máy công ty, chính sách của bộ phận IT có thể chặn tác vụ chạy nền.

## iPhone và iPad

Safari → Chia sẻ → **Thêm vào MH chính**. iOS chưa hỗ trợ nhận ảnh từ menu Chia sẻ và có thể xóa dữ liệu của trang lâu ngày không mở, nên hãy nối Supabase.

## Smart TV

- **Dễ nhất:** phản chiếu màn hình. Windows bấm `Windows + K`; Android dùng ô chiếu màn hình trong bảng thông báo.
- **TV có trình duyệt:** mở `<địa-chỉ-trang>/#/tv`, TV hiện mã 6 số. Trên điện thoại vào Cá nhân → TV, nhập mã, chọn album. Điện thoại trở thành điều khiển. Mã hiệu lực 10 phút, dùng một lần; phiên hết hạn sau 24 giờ.
- Trình duyệt trên TV đời cũ có thể không chạy được. Khi đó hãy cắm một thiết bị Android TV/Google TV hoặc laptop.

## Cho ông bà

Cá nhân → Tùy chỉnh → **Chế độ ông bà** để chữ và nút lớn hơn. Đơn giản hơn nữa: gửi một đường link không hết hạn, ông bà chỉ cần bấm vào là xem.

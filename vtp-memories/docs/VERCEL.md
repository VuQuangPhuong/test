# Website album trên Vercel (gói miễn phí)

Thư viện và ảnh gốc ở nguyên trên laptop. Khi bạn tạo đường link, chỉ **bản xem đã bỏ GPS** của album đó được đưa lên kho Blob riêng tư. Người nhận bấm link là xem trên web: lật sách, thư viện, trình chiếu; không cần tài khoản.

## Cài một lần

1. Vào vercel.com, đăng ký bằng tài khoản GitHub, chọn gói **Hobby** (miễn phí). Không nhập thẻ.
2. **Add New → Project**, chọn repo này. Ở **Root Directory** bấm Edit và chọn `vtp-memories`.
3. Mở **Environment Variables**, thêm `VTP_PASSWORD` là một mật khẩu do bạn tự đặt, từ 10 ký tự. Bấm **Deploy**.
4. Vào **Storage** của dự án, tạo **Blob**, chọn chế độ **Private**, nối với dự án.
5. Vào **Deployments**, bấm **Redeploy** ở bản mới nhất để trang nhận kho ảnh.

## Chia sẻ một album

Mở trang `…vercel.app` của bạn trên laptop, vào **Thêm ảnh → Thêm thư mục** một lần. Mở album → **Chia sẻ**, nhập mật khẩu ở bước 3 (chỉ lần đầu), chọn thời hạn, đặt mã PIN nếu muốn, rồi **Tạo đường link**.

- **Gồm tất cả album:** một link xem cả cuốn, tiện để mở trên điện thoại của bạn.
- **Tự thêm ảnh mới vào link:** có ảnh mới trong thư mục thì người nhận cũng thấy, khi trang đang mở trên laptop. Tắt nếu muốn link giữ nguyên.
- **Thu hồi:** link hết hiệu lực trong khoảng nửa phút, ảnh bị xóa khỏi kho. Người đang mở sẵn có thể còn thấy ảnh đã tải, tối đa một giờ.

## Giới hạn

- Gói Hobby chỉ cho mục đích cá nhân. Kho Blob miễn phí khoảng 1 GB và 2.000 lượt ghi mỗi tháng; mỗi ảnh tốn 2 lượt, tức khoảng 1.000 ảnh mới một tháng. Vượt mức thì kho bị khóa 30 ngày chứ không tính tiền. Con số có thể đổi, xem vercel.com/docs/vercel-blob/usage-and-pricing.
- Video chỉ hiện ảnh đại diện. Chưa có thả tim, lời nhắn và góp ảnh trên bản Vercel.
- Mỗi địa chỉ web có kho ảnh riêng trong trình duyệt. Album đã làm ở địa chỉ khác thì chuyển bằng **Cá nhân → Sao lưu** rồi khôi phục.
- Mã PIN chặn dò trong phạm vi từng máy chủ đang chạy, nên hãy coi đường link là lớp bảo vệ chính và chỉ gửi cho người bạn tin.

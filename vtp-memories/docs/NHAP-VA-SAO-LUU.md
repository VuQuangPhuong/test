# Nhập ảnh và sao lưu

## Nhập thư mục VTP_MEMORIES lần đầu

**Bước 1. Xem trước, chưa nhập gì.** Trong thư mục `vtp-memories`:

```bash
npm run scan -- "D:\VTP_MEMORIES"
```

Công cụ chỉ đọc và chỉ đọc trong thư mục đó. Kết quả là `vtp-scan-report.html`, gồm: số ảnh, dung lượng, file trùng, ảnh gần giống, file lỗi, thống kê theo năm, gợi ý album, ảnh bìa, bố cục và bản nháp lời kể. Báo cáo có thông tin riêng tư, đừng gửi đi.

**Bước 2. Dọn nếu cần.** Bạn tự quyết định với file lỗi, file trùng. Công cụ không xóa gì.

**Bước 3. Nhập.** Mở ứng dụng → Thêm ảnh → bật **Giữ cấu trúc thư mục** nếu mỗi thư mục là một album → kéo cả thư mục vào. Dừng giữa chừng cũng không sao: kéo lại lần nữa, ảnh đã có sẽ tự bỏ qua.

**Bước 4. Duyệt.** Xem phần **ngày chụp là phỏng đoán** ngay dưới thanh tiến độ, rồi vào Dòng thời gian → **Gợi ý sự kiện** để đặt tên.

### Ngày chụp được xác định thế nào

1. Ngày chụp gốc trong ảnh. 2. Ngày tạo trong metadata. 3. Tên file. 4. Tên thư mục. 5. Ngày sửa file. 6. Bạn nhập tay.

Từ mức 3 trở đi được đánh dấu là **đoán**. Ngày tải lên không bao giờ được dùng. Ảnh chụp ở nước ngoài giữ giờ địa phương nơi chụp. Riêng video lấy giờ trong file rồi quy về giờ Việt Nam, nên video quay ở nước ngoài có thể cần sửa tay.

## Sao lưu

Cá nhân → Sao lưu → **Sao lưu ngay**. Chrome và Edge cho chọn thẳng thư mục trên ổ cứng rời. Bản sao lưu gồm ảnh gốc nguyên vẹn, album, nhật ký, thư, thiết kế; được chia phần dưới 2 GB.

Gợi ý giữ **3 bản ở 2 loại thiết bị, 1 bản để nơi khác**: máy chủ, ổ cứng ở nhà, ổ cứng ở nhà ông bà. Sao lưu mỗi tháng và sau mỗi chuyến đi.

Nếu ứng dụng báo **thiếu N ảnh gốc**, những ảnh đó đang ở máy khác và chưa lên máy chủ. Hãy sao lưu trên máy đã thêm ảnh.

## Khôi phục

Cá nhân → Sao lưu → Khôi phục, chọn **tất cả các phần**. Mục đang có trên máy mà mới hơn bản sao lưu thì được giữ nguyên. Từng ảnh gốc được đối chiếu mã SHA-256, ảnh hỏng sẽ báo số lượng. Khôi phục giữ các phần trong bộ nhớ, nên thư viện vài chục GB cần làm trên máy nhiều RAM hoặc khôi phục từng phần (luôn kèm phần 1).

Kể cả khi không còn ứng dụng, bản sao lưu vẫn đọc được: `du-lieu.json` là văn bản thường, thư mục `goc` chứa ảnh gốc, tên file là mã ảnh, tên thật nằm trong mục `photoMeta`.

## Xóa

Xóa trong ứng dụng là đưa vào thùng rác 30 ngày. **File trên máy tính không bao giờ bị đụng tới.**

## In photobook

Mở album → biểu tượng tải về → Photobook PDF. Khổ 20 × 25 cm, 300 dpi, có tùy chọn chừa 3 mm để xén. Hãy hỏi nhà in về khổ, phần xén và hồ sơ màu trước khi đặt: file xuất ở hệ màu RGB, bìa và ruột nằm chung một file.

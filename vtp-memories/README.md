# VTP Memories – Chuyện nhà mình

*Lưu giữ từng khoảnh khắc, kể lại cả một hành trình.*

Ứng dụng album ảnh gia đình chạy trên điện thoại, laptop, máy tính bảng và TV. Kéo ảnh vào, ứng dụng tự đọc ngày chụp, xếp dòng thời gian, bỏ file trùng, dàn thành photobook và trình chiếu.

Ứng dụng dùng được ngay trên một máy mà không cần tài khoản nào. Khi nối thêm Supabase riêng của gia đình, ảnh sẽ đồng bộ giữa các máy và chia sẻ được bằng đường link.

## Đọc theo thứ tự này

| Bạn muốn | Tài liệu |
|---|---|
| Đưa trang lên mạng bằng GitHub Pages | [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md) |
| Đồng bộ nhiều máy, chia sẻ link, AI viết nhật ký | [docs/SUPABASE.md](docs/SUPABASE.md) |
| Cài lên HONOR 400 Pro, Windows, TV | [docs/CAI-DAT.md](docs/CAI-DAT.md) |
| Nhập thư mục VTP_MEMORIES, sao lưu, khôi phục | [docs/NHAP-VA-SAO-LUU.md](docs/NHAP-VA-SAO-LUU.md) |
| Hiểu cấu trúc, đổi kho lưu trữ sang R2 hoặc NAS | [docs/KIEN-TRUC.md](docs/KIEN-TRUC.md) |
| Ba phương án giao diện, tự đánh giá thẩm mỹ | [docs/THIET-KE.md](docs/THIET-KE.md) |
| Đã kiểm thử gì, còn thiếu gì | [docs/NGHIEM-THU.md](docs/NGHIEM-THU.md) |

## Chạy thử trên máy

Cần Node.js 22 trở lên.

```bash
cd vtp-memories
npm install
npm run dev
```

Mở địa chỉ hiện ra, bấm **Xem thử với tranh minh họa** để thấy ứng dụng khi đã có ảnh. Dữ liệu minh họa nằm ở kho riêng, không trộn với ảnh thật.

## Kiểm thử

```bash
npm test                                   # lõi: ngày chụp, tuổi, dàn trang, ảnh trùng, đồng bộ
npm run build && npx playwright test       # trình duyệt thật
npx supabase start && npm run test:db      # phân quyền trên Supabase thật, cần Docker
```

## Ba điều cần nhớ

1. **Repo này công khai.** Không đưa ảnh, tên con, ngày sinh hay khóa bí mật vào đây. `.gitignore` đã chặn các đuôi ảnh thường gặp, nhưng hãy vẫn cẩn thận.
2. **Ảnh chỉ nằm trên một máy thì chưa an toàn.** Trước khi nối Supabase, xóa dữ liệu trình duyệt là mất ảnh trong ứng dụng. Hãy sao lưu đều.
3. **Giữ lại thư mục ảnh gốc.** Ứng dụng là nơi xem và kể chuyện, không thay ổ cứng dự phòng.

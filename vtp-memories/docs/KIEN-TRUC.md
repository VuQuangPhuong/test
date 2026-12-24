# Kiến trúc

```
Ứng dụng (React, PWA)
  ├─ Thư viện trong bộ nhớ   src/data/lib.ts     nạp một lần, chỉ cập nhật dòng đổi
  ├─ Kho trên máy            src/data/db.ts      IndexedDB: dữ liệu, ảnh, hàng đợi
  ├─ Web Worker              imageWorker.ts      SHA-256, EXIF, bản xem, hash gần giống
  └─ Đồng bộ                 src/data/cloud.ts
        ├─ Postgres + RLS    dữ liệu, chỉ gửi trường thay đổi
        ├─ Storage riêng tư  ảnh, URL ký có thời hạn
        ├─ Realtime          báo "có gì mới" để các máy khác tải về
        └─ Edge Functions    share (khách), tv (ghép TV), ai-write
```

**Ghi vào máy trước, đồng bộ sau.** Mọi thao tác hoạt động khi mất mạng. Mỗi thay đổi vào hàng đợi `outbox`, có mạng thì gửi.

**Xung đột.** Máy luôn đọc bản mới trước khi gửi. Hai máy sửa hai trường khác nhau thì giữ cả hai. Cùng một trường thì giữ bản của máy gửi sau và cất bản kia vào Cá nhân → Đồng bộ để chọn lại. Nếu hai máy gửi trong cùng một khoảnh khắc, bản gửi sau thắng mà không báo.

**Một trang sách là dữ liệu.** `BookPage` gồm các phần tử trên khung 800 × 1000. Dàn trang tự động, Studio, lật sách, PDF và HTML đều dùng chung một mô hình, nên sửa ở Studio thế nào thì in ra thế ấy.

**Khung theo ảnh, không ảnh theo khung.** `src/themes/kit.ts` tính khung đúng tỷ lệ từng ảnh. Chỉ khung trang trí (tròn, vòm) và trang tràn mới cắt, và cắt quanh vùng chủ thể.

## Các bản của một ảnh

| Bản | Cạnh dài | Ai xem được |
|---|---|---|
| thumb, preview, fhd, uhd | 400, 1.280, 1.920, 3.840 px | Người được xem album; đã bỏ EXIF và GPS |
| original | File gốc, nguyên từng byte | Chủ sở hữu và người cập nhật |

Không tạo bản lớn hơn ảnh gốc. Video chưa chuyển mã: gia đình xem file gốc, khách chỉ xem được khi link cho phép tải.

## Đổi kho ảnh sang Cloudflare R2 hoặc NAS

Viết một lớp theo giao diện `StorageAdapter` trong `src/data/files.ts` (`put`, `urls`, `remove`, `usage`) rồi thay ở chỗ `new SupabaseStorage(...)` trong `cloud.ts`. Với R2, URL ký phải do một Edge Function tạo sau khi hỏi hàm `private.can_read_object`, không đặt khóa R2 trong trình duyệt. Phần cổng chia sẻ `functions/share` cũng cần đổi chỗ ký URL.

## Bảo mật

- RLS bật trên mọi bảng; kho `family` không công khai.
- GPS, tên file, máy ảnh nằm ở bảng `photo_meta`, không đi qua cổng chia sẻ.
- Quyền được kiểm tra ở từng lần gọi, nên thu hồi link có hiệu lực ngay với lần gọi kế tiếp. URL ảnh đã cấp còn sống tối đa 30 phút (khách) hoặc 60 phút (gia đình).
- PIN băm bằng bcrypt ở máy chủ, khóa 15 phút sau 5 lần sai, và khóa cả link sau 30 lần sai trong một giờ.
- Content-Security-Policy chặn script lạ. Trang không gọi dịch vụ phân tích, quảng cáo hay bản đồ nào.
- Không thể ngăn hoàn toàn việc người xem chụp màn hình.

## Thư mục mã nguồn

`src/core` lõi thuần, có kiểm thử · `src/data` lưu trữ và đồng bộ · `src/themes` 10 phong cách, 30 mẫu, bộ hình vẽ · `src/studio` · `src/cinema` · `src/pages` · `supabase` · `tools` quét thư mục và Sync Agent · `tests`, `e2e`

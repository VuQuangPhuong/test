# Đo Nhà 3D

App Android đo không gian 3D bằng camera sau: đặt điểm, ngắt nét, rẽ nhánh, khép mặt, chụp ảnh kèm kích thước, xem mô hình và xuất báo cáo hiện trường. Giao diện tiếng Việt. Mã nằm trọn trong thư mục này, độc lập với Xưởng PDF và VTP Memories.

> Số đo AR phục vụ khảo sát sơ bộ. Cần đo đối chứng trước khi gia công, thi công hoặc nghiệm thu.
> App không ghi sai số ±mm vì chưa có dữ liệu kiểm chứng trên máy thật.

## Trạng thái kiểm chứng (30/12/2026)

| Phần | Tình trạng |
|---|---|
| Hình học, nét đo, hoàn tác, chiếu số đo lên ảnh | Đã chạy 29 kiểm thử tự động với **dữ liệu giả lập** |
| Lưu mã hóa, giao diện, chụp không đổi nét đo | Đã chạy 7 kiểm thử trên máy tính (Robolectric, camera giả) |
| Android Keystore, xuất và mở lại PDF | Đã chạy 3 kiểm thử trên máy ảo Android 12 |
| Bản rút gọn `trial` | Đã mở trên máy ảo: tạo dự án mẫu, xem mô hình, xin quyền, đóng rồi mở lại vẫn còn dữ liệu |
| Phiên ARCore thật: bám vị trí, hit-test, Depth, neo, chụp trong phiên | **Chỉ mới biên dịch. Chưa chạy trên điện thoại nào** |
| Độ chính xác | **Chưa kiểm chứng.** Dùng [biểu mẫu thử thực địa](tai-lieu/thu-thuc-dia.md) |
| Khóa bằng vân tay, chia sẻ, lưu tệp qua bộ chọn hệ thống | Chưa thử trên máy |

## Dùng nhanh ngoài hiện trường

1. **+ Công trình mới**, rồi **Bắt đầu đo**. Lần đầu cần cho phép camera và có thể phải cài Google Play Services for AR.
2. Lia máy chậm vào nền cho tới khi trạng thái báo **Ổn định**. Ngắm mốc, bấm **Đặt điểm đầu**.
3. Đi tới mốc kế tiếp, lại gần 0,5–5 m, bấm **Đặt điểm**. Đoạn đo luôn là khoảng cách thẳng giữa hai điểm, không phải quãng đường đi.
4. Chọn **Chiều cao**, **Rộng thông thủy**... và đối tượng (Cột C01, Cổng CG01) ở hàng nút phía trên trước khi đặt điểm cuối của đoạn đó.
5. **Ngắt nét** để sang chỗ khác. **Công cụ › Nối từ điểm cũ** để rẽ nhánh. **Công cụ › Khép mặt** rồi chọn đỉnh đầu.
6. Đỉnh cột trên nền trời thường không có bề mặt để bắt. Chọn **Phương đứng**: điểm được tính trên trục đứng qua chân cột và ghi nguồn “Chiếu theo ràng buộc”. Không dùng cách này cho cột nghiêng.
7. Lùi lại thấy đủ hai đầu đo rồi bấm **Chụp**. Đầu đo bị khuất hoặc ngoài ảnh thì app không vẽ kích thước và nói rõ lý do.
8. **Xuất**: mở từng ảnh, che mặt người, biển số, số nhà, đánh dấu được phép chia sẻ, rồi tạo PDF hoặc ảnh.

Khi quay lại sau **Tạm dừng**, app yêu cầu nhìn lại các mốc cũ trước khi đo tiếp. Đóng hẳn app thì lần đo sau thành một khu vực riêng, chưa căn chỉnh.

## Kiến trúc

- `core/`: Kotlin thuần, không phụ thuộc Android. Hình học, dữ liệu, thao tác sửa, chiếu ảnh, nét vẽ.
- `app/`: Compose, ARCore, mã hóa, PDF.
- Hệ trục công trình: gốc tại điểm đầu, Z hướng lên, đơn vị mét. Đổi từ ARCore: `(x, y, z) → (x, −z, y)`.
- Neo kỹ thuật đặt cách nhau khoảng 5 m, mỗi neo lưu vị trí của nó trong hệ công trình. Neo không tạo điểm đo hay đoạn đo.
- Đường kích thước được dựng trong 3D rồi chiếu bằng tư thế và nội tại camera của đúng khung hình đã chụp. Chưa bù méo ống kính.
- Các ngưỡng “Ổn định/Cần kiểm tra” là ngưỡng kỹ thuật tạm, không phải tiêu chí nghiệm thu.

## Build

Cần JDK 17 trở lên và Android SDK 37.1.

```bash
./gradlew :core:test :app:testDebugUnitTest   # kiểm thử trên máy tính
./gradlew :app:connectedDebugAndroidTest      # cần điện thoại hoặc máy ảo
./gradlew :app:assembleTrial                  # bản cài thử, ký bằng khóa debug của máy dựng
./gradlew :app:assembleRelease                # bản phát hành, CHƯA ký
```

Bản cài thử có mã `vn.donha3d.app.thu`, đã tắt gỡ lỗi. Hai bản thử build trên hai máy khác nhau có chữ ký khác nhau nên không cập nhật đè được: phải gỡ bản cũ và **mất dữ liệu chưa xuất**. Muốn dùng lâu dài, hãy ký bằng khóa của bạn.

### Ký bản phát hành trên máy bạn

Trong Android Studio: **Build › Generate Signed App Bundle or APK**, tạo khóa mới, cất tệp khóa và mật khẩu ở nơi an toàn. Không đưa khóa hay mật khẩu vào Git hoặc cuộc trò chuyện. Nên phát hành qua kênh thử nghiệm nội bộ của Google Play. Nếu gửi APK trực tiếp, gửi kèm SHA-256 qua kênh khác và so bằng `apksigner verify --print-certs`.

## Bảo mật

- Không có quyền mạng, micro, vị trí hay bộ nhớ chung. Manifest gỡ các quyền này kể cả khi thư viện tự thêm.
- Dữ liệu và ảnh mã hóa AES-256-GCM, khóa được bọc bằng Android Keystore, loại khỏi sao lưu.
- Google Play Services for AR là dịch vụ riêng của Google và có thể tự kết nối mạng.
- Còn lại: máy đã root hoặc nhiễm mã độc, người biết mã khóa màn hình, và tệp đã xuất ra ngoài. Khóa ứng dụng chặn ở giao diện, không thay cho mã hóa theo vân tay.
- Gỡ app hoặc mất máy là mất dữ liệu chưa xuất.

## Chưa có trong giai đoạn 1

Khoanh ô cửa trên giao diện (phần tính toán đã có), căn chỉnh khu vực giữa hai phiên, mặt đứng chọn theo tường, khối kín, đi theo góc chụp, phủ ảnh lên mô hình, CSV, GLB. Lịch sử hoàn tác mất khi đóng app. Phiên bản hoàn tất đã được lưu nhưng chưa có màn hình mở lại phiên bản cũ.

## Tài liệu đã đối chiếu

ARCore SDK 1.58.0: [bật ARCore](https://developers.google.com/ar/develop/java/enable-arcore), [Frame](https://developers.google.com/ar/reference/java/com/google/ar/core/Frame), [Camera](https://developers.google.com/ar/reference/java/com/google/ar/core/Camera), [Session](https://developers.google.com/ar/reference/java/com/google/ar/core/Session), [Depth](https://developers.google.com/ar/develop/depth), [quyền riêng tư](https://developers.google.com/ar/develop/privacy-requirements), [sao lưu Android](https://developer.android.com/privacy-and-security/risks/backup-best-practices). Hãy kiểm tra lại các trang này trước mỗi lần nâng thư viện.

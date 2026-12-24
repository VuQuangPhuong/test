import type { ReactNode } from 'react';
const S = ({ id, t, children }: { id: string; t: string; children: ReactNode }) => <section id={id} className="border-t border-line py-9"><h2 className="pb-3 text-3xl">{t}</h2><div className="grid gap-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:py-1">{children}</div></section>;
export default function Guide() {
  return <div className="wrap page-pad max-w-3xl"><h1 className="pb-8 text-[clamp(2.4rem,5.4vw,4.2rem)]">Hướng dẫn</h1>
    <S id="android" t="Cài trên HONOR 400 Pro và máy Android"><ol><li>Mở trang này bằng Chrome.</li><li>Bấm dấu ba chấm ở góc trên, chọn “Thêm vào màn hình chính” rồi “Cài đặt”.</li><li>Mở ứng dụng từ biểu tượng cuốn sách. Lần đầu nên dùng Wi-Fi.</li></ol><p>Sau khi cài, trong Thư viện ảnh chọn vài tấm, bấm Chia sẻ rồi chọn VTP Memories. Nếu chưa thấy tên ứng dụng, hãy khởi động lại máy hoặc bấm “Thêm” trong bảng chia sẻ.</p></S>
    <S id="windows" t="Cài trên Windows 10 và 11"><ol><li>Mở trang này bằng Edge hoặc Chrome.</li><li>Bấm biểu tượng cài đặt ở cuối thanh địa chỉ, chọn “Cài đặt”.</li><li>Bấm chuột phải vào biểu tượng dưới thanh tác vụ, chọn “Ghim vào thanh tác vụ”.</li></ol></S>
    <S id="iphone" t="Cài trên iPhone và iPad"><p>Mở bằng Safari, bấm nút Chia sẻ rồi chọn “Thêm vào MH chính”. iPhone chưa hỗ trợ nhận ảnh từ menu Chia sẻ, bạn thêm ảnh trong ứng dụng.</p></S>
    <S id="them-anh" t="Thêm ảnh"><p>Kéo cả thư mục vào trang Thêm ảnh, hoặc chọn từ thư viện điện thoại. Ảnh đã có sẽ tự bỏ qua nên bạn cứ thêm lại cả thư mục, không sợ trùng. Ảnh cũ tự về đúng ngày trên dòng thời gian.</p></S>
    <S id="sao-luu" t="Sao lưu"><p>Mỗi tháng một lần, vào Cá nhân, Sao lưu, bấm “Sao lưu ngay” và chọn ổ cứng rời. Giữ thêm một bản ở nơi khác. Thử khôi phục mỗi năm một lần để chắc chắn bản sao lưu còn đọc được.</p></S>
    <S id="sync-agent" t="VTP Sync Agent cho Windows"><p>Trình duyệt không chạy nền sau khi đóng. Nếu muốn ảnh trong một thư mục tự lên máy chủ mọi lúc, hãy cài thêm chương trình nhỏ nằm trong thư mục tools/sync-agent của mã nguồn. Chương trình chỉ đọc thư mục bạn chỉ định, không sửa hay xóa file nào.</p></S></div>;
}

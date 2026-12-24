/** Mẫu nhật ký có sẵn: chỉ ghép từ thông tin gia đình cung cấp, không thêm chi tiết nào. */
export interface Facts { title?: string; dates?: string; place?: string; who?: string; event?: string; confirmedFirst?: boolean; note?: string; count?: number; age?: string; child?: string }
export const TONES = ['Ấm áp', 'Tình cảm', 'Hài hước', 'Dễ thương', 'Hoài niệm', 'Góc nhìn của Ba', 'Góc nhìn của Mẹ', 'Lời kể của gia đình', 'Góc nhìn đáng yêu của em bé'] as const;
export type Tone = (typeof TONES)[number];
export const KINDS: [string, string][] = [['title', 'Tên album'], ['intro', 'Lời mở đầu'], ['chapter', 'Lời kể theo chương'], ['caption', 'Chú thích ảnh'], ['outro', 'Lời kết'], ['letter', 'Thư gửi con'], ['trip', 'Nhật ký chuyến đi'], ['month', 'Tổng kết một tháng'], ['year', 'Tổng kết một năm'], ['growth', 'Hành trình của con'], ['rewrite', 'Viết lại ghi chú của tôi']];

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const dot = (s: string) => (s && !/[.!?…]$/.test(s.trim()) ? s.trim() + '.' : s.trim());
export function factsText(f: Facts): string {
  return [f.dates && `Ngày: ${f.dates}`, f.place && `Địa điểm: ${f.place}`, f.who && `Thành viên: ${f.who}`, f.event && `Sự kiện: ${f.event}${f.confirmedFirst ? ' (gia đình xác nhận đây là lần đầu tiên)' : ''}`, f.title && `Tên album: ${f.title}`, f.count && `Số ảnh: ${f.count}`, f.age && `Tuổi của con: ${f.age}`, f.child && `Tên con: ${f.child}`].filter(Boolean).join('\n');
}
export function writeFromTemplate(kind: string, tone: Tone, f: Facts, n = 0): string {
  const me = tone === 'Góc nhìn của Ba' ? 'Ba' : tone === 'Góc nhìn của Mẹ' ? 'Mẹ' : 'Ba Mẹ';
  const where = f.place ? ` ở ${f.place}` : '', note = dot(cap(f.note ?? ''));
  const head = [f.dates, f.place].filter(Boolean).join(', ');
  const pick = (a: string[]) => a[n % a.length]!;
  const line = (x: string) => x.replace(/\s+/g, ' ').trim();
  switch (kind) {
    case 'title': return [f.event, f.place && `Những ngày ở ${f.place}`, f.place && f.dates && `${f.place}, ${f.dates}`, f.title, 'Chuyện của nhà mình', 'Hôm ấy cả nhà ở bên nhau'].filter(Boolean).slice(0, 5).join('\n');
    case 'caption': return [f.note, head, f.event, f.age, f.who].filter((x): x is string => !!x).map((x) => cap(x)).join('\n') || 'Một ngày của nhà mình';
    case 'intro': {
      const open: Record<Tone, string[]> = {
        'Ấm áp': ['Một ngày chẳng cần gì đặc biệt, ngoài việc cả nhà được ở bên nhau.', 'Có những ngày trôi qua rất khẽ, đến lúc xem lại ảnh mới biết mình đã vui.'],
        'Tình cảm': ['Những tấm ảnh này được giữ lại cho sau này, khi ai đó trong nhà muốn nhớ.', 'Giữ lại đây, vì có những điều chỉ kịp nhìn thấy một lần.'],
        'Hài hước': ['Trong ảnh ai cũng tươi. Phần hậu trường xin phép không kể.', 'Ảnh đẹp là nhờ chọn kỹ. Ảnh không đẹp vẫn còn nguyên trong máy.'],
        'Dễ thương': ['Đây là cuốn album be bé về một nhà be bé.', 'Lật nhẹ tay nhé, trong này toàn chuyện nhỏ xíu.'],
        'Hoài niệm': ['Mở lại những tấm ảnh này, thấy ngày ấy vẫn còn nguyên ở đó.', 'Rồi sẽ có lúc cả nhà ngồi lại và hỏi nhau: hồi đó là khi nào nhỉ?'],
        'Góc nhìn của Ba': ['Ba không giỏi kể chuyện, nên Ba chụp lại.', 'Ba ghi lại đây, phòng khi sau này Ba quên.'],
        'Góc nhìn của Mẹ': ['Mẹ giữ lại từng tấm, kể cả những tấm hơi nhòe.', 'Mẹ viết mấy dòng này để sau này còn nhớ.'],
        'Lời kể của gia đình': ['Chuyện này nhà mình kể lại bằng ảnh.', 'Đây là một trang trong cuốn sách chung của cả nhà.'],
        'Góc nhìn đáng yêu của em bé': ['Con chưa biết viết, nên con nhờ Ba Mẹ viết hộ.', 'Đây là album của con. Người lớn chỉ được xem ké.'],
      };
      return line([pick(open[tone]), head && `${head}.`, f.event && dot(cap(f.event)), note].filter(Boolean).join(' '));
    }
    case 'outro': return line([note, pick({ 'Hài hước': ['Hết ảnh rồi. Lần sau nhớ sạc đầy pin.'], 'Góc nhìn đáng yêu của em bé': ['Hết rồi. Mở lại từ đầu cho con xem nữa đi.'], 'Hoài niệm': ['Có lẽ sau này, đó lại là những ngày mà chúng ta nhớ nhất.'] }[tone as string] ?? ['Câu chuyện dừng ở đây, còn nhà mình thì đi tiếp.', 'Có lẽ sau này, đó lại là những ngày mà chúng ta nhớ nhất.'])].filter(Boolean).join(' '));
    case 'letter': return [`Gửi ${f.child || 'con'},`, '', line([head && `Hôm nay là ${head}.`, f.age && `${f.age}.`, `${me} viết mấy dòng này để dành cho con.`].filter(Boolean).join(' ')), note, `Rồi một ngày con sẽ lớn, sẽ có những chuyến đi của riêng mình. ${me} chỉ mong khi mở lại những trang này, con thấy tuổi thơ mình đã được yêu thương nhiều như thế nào.`, '', `${me} của con`].filter((x, i) => x !== '' || i === 1 || i === 5).join('\n');
    case 'rewrite': return note || 'Hãy viết vài dòng vào ô ghi chú trước.';
    case 'year': case 'month': return line([`${kind === 'year' ? 'Một năm' : 'Một tháng'} của nhà mình${head ? `: ${head}` : ''}.`, f.count && `${f.count} bức ảnh được giữ lại.`, note, 'Phần còn lại nằm trong trí nhớ của mỗi người.'].filter(Boolean).join(' '));
    case 'growth': return line([f.child && `Đây là hành trình của ${f.child}.`, f.age && `${f.age}.`, note, `${me} đi bên cạnh và ghi lại.`].filter(Boolean).join(' '));
    default: return line([head && `${head}.`, f.event ? `${dot(cap(f.event))}` : `Cả nhà bên nhau${where}.`, f.who && `Có ${f.who}.`, note].filter(Boolean).join(' '));
  }
}

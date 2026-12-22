"""Tạo bộ file mẫu cho kiểm thử: python3 fixtures.py <thư mục>"""
import sys, os
from PIL import Image, ImageDraw
import docx, openpyxl, pptx
from reportlab.pdfgen import canvas
from reportlab.lib.pdfencrypt import StandardEncryption
d = sys.argv[1]; os.makedirs(d, exist_ok=True); j = lambda n: os.path.join(d, n)
def pic(w, h, c):
    im = Image.new('RGB', (w, h), c); ImageDraw.Draw(im).rectangle([0, 0, w // 3, h // 6], fill='red'); return im
pic(1200, 800, 'skyblue').save(j('ngang.png'))
ex = Image.Exif(); ex[0x0112] = 6
pic(1200, 800, 'khaki').save(j('điện thoại.jpg'), exif=ex)
pic(600, 900, 'plum').save(j('anh.webp'))
pic(500, 700, 'white').save(j('scan.tif'), save_all=True, append_images=[pic(500, 700, 'gray')])
pic(500, 700, 'white').convert('1').save(j('fax.tiff'), compression='group4')
w = docx.Document(); w.add_heading('Biên bản nghiệm thu trạm biến áp 110kV', 1); w.add_paragraph('Tiếng Việt có dấu: ắ ặ ễ ử ỹ đ'); w.add_page_break(); w.add_paragraph('Trang hai'); w.save(j('Biên bản.docx'))
x = openpyxl.Workbook(); s = x.active; s.append(['Hạng mục', 'Khối lượng', 'Đơn giá']); [s.append([f'Cáp ngầm {i}', i, i * 1000]) for i in range(1, 20)]; x.save(j('Khối lượng.xlsx'))
p = pptx.Presentation(); p.slides.add_slide(p.slide_layouts[0]).shapes.title.text = 'Báo cáo điện gió'; p.save(j('Slide.pptx'))
open(j('dữ liệu.csv'), 'w', encoding='utf-8').write('Tên,Công suất\nTua bin số 1,4.2\n')
open(j('ghi chú.txt'), 'w', encoding='utf-8').write('Ghi chú vận hành <b>không phải thẻ</b>\n' * 3)
def pdf(n, count, **k):
    c = canvas.Canvas(j(n), pagesize=(400, 600), **k)
    for i in range(count): c.setFont('Helvetica', 40); c.drawString(60, 500, f'P{i + 1}'); c.showPage()
    c.save()
pdf('goc.pdf', 4)
pdf('khoa.pdf', 2, encrypt=StandardEncryption('abc123', ownerPassword='x', strength=128))
pdf('chi-doc.pdf', 1, encrypt=StandardEncryption('', ownerPassword='x', canModify=0, strength=128))
open(j('hong.pdf'), 'w').write('khong phai pdf')
open(j('ban ve.dwg'), 'w').write('AC1032')

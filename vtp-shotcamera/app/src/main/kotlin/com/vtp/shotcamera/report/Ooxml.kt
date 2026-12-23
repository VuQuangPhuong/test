package com.vtp.shotcamera.report

import java.io.OutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlin.math.min

/** Ghi DOCX/XLSX tối giản, không cần thư viện Office nặng hàng chục MB. */
object Ooxml {
    class Pic(val jpeg: ByteArray?, val w: Int, val h: Int, val caption: List<String>)

    private const val XML = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n"
    private const val REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

    /** Ký tự điều khiển làm Word/Excel báo file hỏng nên bị loại. */
    fun esc(s: String) = buildString {
        for (ch in s) when {
            ch == '&' -> append("&amp;"); ch == '<' -> append("&lt;"); ch == '>' -> append("&gt;"); ch == '"' -> append("&quot;")
            ch < ' ' && ch != '\n' && ch != '\t' -> Unit
            else -> append(ch)
        }
    }

    private fun ZipOutputStream.add(n: String, s: String) { putNextEntry(ZipEntry(n)); write(s.toByteArray()); closeEntry() }

    private fun col(i: Int): String = if (i < 26) ('A' + i).toString() else col(i / 26 - 1) + ('A' + i % 26)

    fun xlsx(o: OutputStream, head: List<String>, rows: List<List<Any?>>) = ZipOutputStream(o).use { z ->
        z.add("[Content_Types].xml", XML + """<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>""")
        z.add("_rels/.rels", XML + """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="$REL/officeDocument" Target="xl/workbook.xml"/></Relationships>""")
        z.add("xl/workbook.xml", XML + """<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="$REL"><sheets><sheet name="Danh sách ảnh" sheetId="1" r:id="rId1"/></sheets></workbook>""")
        z.add("xl/_rels/workbook.xml.rels", XML + """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="$REL/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="$REL/styles" Target="styles.xml"/></Relationships>""")
        z.add("xl/styles.xml", XML + """<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF003865"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" fillId="0" borderId="0" xfId="0"/><xf fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>""")
        val b = StringBuilder(XML)
        b.append("""<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>""")
        head.forEachIndexed { i, h ->
            val w = (listOf(h) + rows.map { it[i]?.toString().orEmpty() }).maxOf { it.length }.coerceIn(5, 42) + 2
            b.append("""<col min="${i + 1}" max="${i + 1}" width="$w" customWidth="1"/>""")
        }
        b.append("</cols><sheetData>")
        (listOf<List<Any?>>(head) + rows).forEachIndexed { r, cells ->
            b.append("<row r=\"${r + 1}\">")
            cells.forEachIndexed { i, v ->
                val ref = col(i) + (r + 1)
                when (v) {
                    null -> Unit
                    is Number -> b.append("<c r=\"$ref\"><v>$v</v></c>")
                    else -> b.append("<c r=\"$ref\" t=\"inlineStr\"${if (r == 0) " s=\"1\"" else ""}><is><t xml:space=\"preserve\">${esc(v.toString())}</t></is></c>")
                }
            }
            b.append("</row>")
        }
        b.append("</sheetData><autoFilter ref=\"A1:${col(head.size - 1)}${rows.size + 1}\"/></worksheet>")
        z.add("xl/worksheets/sheet1.xml", b.toString())
    }

    fun docx(o: OutputStream, spec: ReportSpec, pics: List<Pic>, header: List<String>, company: String = "", department: String = "") = ZipOutputStream(o).use { z ->
        z.add("[Content_Types].xml", XML + """<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>""")
        z.add("_rels/.rels", XML + """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="$REL/officeDocument" Target="word/document.xml"/></Relationships>""")
        val rels = StringBuilder(XML + """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">""")
        fun para(t: String, size: Int, bold: Boolean = false, center: Boolean = false, color: String = "000000") =
            """<w:p><w:pPr><w:spacing w:before="0" w:after="40"/>${if (center) "<w:jc w:val=\"center\"/>" else ""}</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${if (bold) "<w:b/>" else ""}<w:color w:val="$color"/><w:sz w:val="$size"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>"""
        val pageW = if (spec.landscape) 16838 else 11906
        val pageH = if (spec.landscape) 11906 else 16838
        val margin = 850
        val cols = if (spec.perPage == 1 || (spec.perPage == 2 && !spec.landscape)) 1 else if (spec.landscape && spec.perPage >= 6) 3 else 2
        val rows = kotlin.math.ceil(spec.perPage / cols.toDouble())
        val cellW = (pageW - 2 * margin) / cols
        // 1 twip = 635 EMU; chừa chỗ chú thích và tiêu đề trang
        val maxW = (cellW - 220) * 635L
        val maxH = (((pageH - 2 * margin - 2400) / rows) - 1000).toLong() * 635L
        val b = StringBuilder(XML)
        b.append("""<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="$REL" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>""")
        if (company.isNotBlank()) b.append(para(company.uppercase(), 20, bold = true))
        if (department.isNotBlank()) b.append(para(department, 17, color = "444444"))
        b.append(para(spec.title, 30, bold = true, center = true))
        header.forEach { b.append(para(it, 20)) }
        b.append("<w:tbl><w:tblPr><w:tblW w:w=\"${cellW * cols}\" w:type=\"dxa\"/><w:tblLayout w:type=\"fixed\"/></w:tblPr><w:tblGrid>" + "<w:gridCol w:w=\"$cellW\"/>".repeat(cols) + "</w:tblGrid>")
        pics.chunked(cols).forEachIndexed { r, line ->
            b.append("<w:tr><w:trPr><w:cantSplit/></w:trPr>")
            for (k in 0 until cols) {
                b.append("<w:tc><w:tcPr><w:tcW w:w=\"$cellW\" w:type=\"dxa\"/></w:tcPr>")
                val p = line.getOrNull(k)
                if (p == null) b.append("<w:p/>") else {
                    val n = r * cols + k + 1
                    if (p.jpeg != null) {
                        val f = min(maxW.toDouble() / p.w, maxH.toDouble() / p.h)
                        val cx = (p.w * f).toLong()
                        val cy = (p.h * f).toLong()
                        rels.append("""<Relationship Id="rId$n" Type="$REL/image" Target="media/image$n.jpg"/>""")
                        z.putNextEntry(ZipEntry("word/media/image$n.jpg")); z.write(p.jpeg); z.closeEntry()
                        b.append("""<w:p><w:pPr><w:spacing w:before="120" w:after="40"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline><wp:extent cx="$cx" cy="$cy"/><wp:docPr id="$n" name="Hinh $n"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="$n" name="image$n.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId$n"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="$cx" cy="$cy"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>""")
                    }
                    p.caption.forEachIndexed { i, t -> b.append(para(t, if (i == 0) 18 else 16, bold = i == 0, center = true, color = if (i == 0) "000000" else "555555")) }
                }
                b.append("</w:tc>")
            }
            b.append("</w:tr>")
        }
        b.append("</w:tbl>")
        val names = spec.signers.filter { it.isNotBlank() }
        if (names.isNotEmpty()) {
            val w = (pageW - 2 * margin) / names.size
            b.append(para("", 16)).append("<w:tbl><w:tblPr><w:tblW w:w=\"${w * names.size}\" w:type=\"dxa\"/></w:tblPr><w:tblGrid>" + "<w:gridCol w:w=\"$w\"/>".repeat(names.size) + "</w:tblGrid><w:tr>")
            names.forEach { b.append("<w:tc><w:tcPr><w:tcW w:w=\"$w\" w:type=\"dxa\"/></w:tcPr>${para(it.uppercase(), 20, bold = true, center = true)}${para("(Ký, ghi rõ họ tên)", 16, center = true)}</w:tc>") }
            b.append("</w:tr></w:tbl>")
        }
        // Đoạn cuối bắt buộc phải có sau bảng; thu nhỏ để không đẩy ra một trang trắng
        b.append("""<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p><w:sectPr><w:pgSz w:w="$pageW" w:h="$pageH"${if (spec.landscape) " w:orient=\"landscape\"" else ""}/><w:pgMar w:top="$margin" w:right="$margin" w:bottom="$margin" w:left="$margin" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>""")
        z.add("word/document.xml", b.toString())
        z.add("word/_rels/document.xml.rels", rels.append("</Relationships>").toString())
    }
}

#!/usr/bin/env python3
"""Build the controlled Word edition of the product specification.

The script uses python-docx only and writes native paragraphs, tables, styles,
headers, footers and TOC fields.  After Word refreshes the TOC, the resulting
DOCX is the file that should be rendered and reviewed.  Other project documents
remain Markdown and are deliberately not converted.
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[2]
NAVY = "17324D"
TEAL = "0F766E"
INK = "1C2733"
MUTED = "5B6B7A"
PALE = "F3F6F8"
RULE = "D9DEDF"
CODE_BG = "F4F6F7"
WHITE = "FFFFFF"
BODY_EAST = "Microsoft YaHei"
BODY_LATIN = "Times New Roman"
DISPLAY_EAST = "Microsoft YaHei"
DISPLAY_LATIN = "Aptos Display"
MONO = "Cascadia Mono"


def rgb(value: str) -> RGBColor:
    return RGBColor.from_string(value)


def set_run_font(run, *, latin: str = BODY_LATIN, east: str = BODY_EAST, size: float | None = None,
                 color: str | None = None, bold: bool | None = None, italic: bool | None = None):
    run.font.name = latin
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for attr in ("ascii", "hAnsi", "cs"):
        rfonts.set(qn(f"w:{attr}"), latin)
    rfonts.set(qn("w:eastAsia"), east)
    if size is not None:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = rgb(color)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic
    return run


def set_style_font(style, *, latin: str, east: str, size: float, color: str = INK, bold: bool = False):
    style.font.name = latin
    style.font.size = Pt(size)
    style.font.color.rgb = rgb(color)
    style.font.bold = bold
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for attr in ("ascii", "hAnsi", "cs"):
        rfonts.set(qn(f"w:{attr}"), latin)
    rfonts.set(qn("w:eastAsia"), east)
    for attr in ("asciiTheme", "hAnsiTheme", "eastAsiaTheme", "cstheme"):
        if qn(f"w:{attr}") in rfonts.attrib:
            del rfonts.attrib[qn(f"w:{attr}")]


def set_shading(element_pr, fill: str):
    shd = element_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        element_pr.append(shd)
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")


def set_run_shading(run, fill: str):
    rpr = run._element.get_or_add_rPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")
    rpr.append(shd)


def set_paragraph_border(paragraph, **edges):
    ppr = paragraph._p.get_or_add_pPr()
    pbdr = ppr.find(qn("w:pBdr"))
    if pbdr is None:
        pbdr = OxmlElement("w:pBdr")
        ppr.append(pbdr)
    for edge, spec in edges.items():
        node = OxmlElement(f"w:{edge}")
        for key, val in spec.items():
            node.set(qn(f"w:{key}"), str(val))
        pbdr.append(node)


def set_paragraph_shading(paragraph, fill: str):
    ppr = paragraph._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")
    ppr.append(shd)


def set_cell_shading(cell, fill: str):
    tcpr = cell._tc.get_or_add_tcPr()
    shd = tcpr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tcpr.append(shd)
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")


def set_cell_margins(cell, top=90, start=110, bottom=90, end=110):
    tcpr = cell._tc.get_or_add_tcPr()
    tcmar = tcpr.first_child_found_in("w:tcMar")
    if tcmar is None:
        tcmar = OxmlElement("w:tcMar")
        tcpr.append(tcmar)
    for tag, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        old = tcmar.find(qn(f"w:{tag}"))
        if old is not None:
            tcmar.remove(old)
        node = OxmlElement(f"w:{tag}")
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")
        tcmar.append(node)


def set_table_borders(table, color=RULE, size=5):
    tblpr = table._tbl.tblPr
    old = tblpr.find(qn("w:tblBorders"))
    if old is not None:
        tblpr.remove(old)
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), str(size))
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), color)
        borders.append(node)
    tblpr.append(borders)


def set_table_fixed(table, widths_inches: list[float]):
    total_dxa = int(sum(widths_inches) * 1440)
    tblpr = table._tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tblpr.append(layout)
    tblw = tblpr.find(qn("w:tblW"))
    if tblw is None:
        tblw = OxmlElement("w:tblW")
        tblpr.append(tblw)
    tblw.set(qn("w:type"), "dxa")
    tblw.set(qn("w:w"), str(total_dxa))
    grid = table._tbl.tblGrid
    for i, grid_col in enumerate(grid.gridCol_lst):
        grid_col.set(qn("w:w"), str(int(widths_inches[i] * 1440)))
    for row in table.rows:
        for i, cell in enumerate(row.cells):
            cell.width = Inches(widths_inches[i])


def repeat_header(row):
    trpr = row._tr.get_or_add_trPr()
    node = OxmlElement("w:tblHeader")
    node.set(qn("w:val"), "true")
    trpr.append(node)


def cant_split(row):
    trpr = row._tr.get_or_add_trPr()
    trpr.append(OxmlElement("w:cantSplit"))


def add_field(paragraph, instr: str, placeholder: str = "1"):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    run._r.append(begin)
    run = paragraph.add_run()
    it = OxmlElement("w:instrText")
    it.set(qn("xml:space"), "preserve")
    it.text = f" {instr} "
    run._r.append(it)
    run = paragraph.add_run()
    sep = OxmlElement("w:fldChar")
    sep.set(qn("w:fldCharType"), "separate")
    run._r.append(sep)
    paragraph.add_run(placeholder)
    run = paragraph.add_run()
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(end)


def add_toc(doc):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    run = p.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    begin.set(qn("w:dirty"), "true")
    run._r.append(begin)
    run = p.add_run()
    it = OxmlElement("w:instrText")
    it.set(qn("xml:space"), "preserve")
    it.text = r' TOC \o "1-3" \h \z \u '
    run._r.append(it)
    run = p.add_run()
    sep = OxmlElement("w:fldChar")
    sep.set(qn("w:fldCharType"), "separate")
    run._r.append(sep)
    p.add_run("请在 Word 中更新目录")
    run = p.add_run()
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(end)
    settings = doc.settings.element
    update = OxmlElement("w:updateFields")
    update.set(qn("w:val"), "true")
    settings.append(update)


def style_document(doc, *, header_label: str, footer_label: str):
    sec = doc.sections[0]
    sec.page_width = Cm(21.0)
    sec.page_height = Cm(29.7)
    sec.top_margin = Cm(2.15)
    sec.bottom_margin = Cm(1.9)
    sec.left_margin = Cm(2.1)
    sec.right_margin = Cm(2.1)
    sec.header_distance = Cm(0.8)
    sec.footer_distance = Cm(0.75)
    sec.different_first_page_header_footer = True

    styles = doc.styles
    normal = styles["Normal"]
    set_style_font(normal, latin=BODY_LATIN, east=BODY_EAST, size=12, color=INK)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.18

    title = styles["Title"]
    set_style_font(title, latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=30, color=NAVY, bold=True)
    title.paragraph_format.space_before = Pt(52)
    title.paragraph_format.space_after = Pt(8)
    for border in title.element.xpath("./w:pPr/w:pBdr/w:bottom"):
        border.set(qn("w:val"), "nil")

    for name, size, color, before, after in (
        ("Heading 1", 16, NAVY, 18, 8),
        ("Heading 2", 13, TEAL, 13, 5),
        ("Heading 3", 11.5, INK, 10, 4),
    ):
        st = styles[name]
        set_style_font(st, latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=size, color=color, bold=True)
        st.paragraph_format.space_before = Pt(before)
        st.paragraph_format.space_after = Pt(after)
        st.paragraph_format.keep_with_next = True
        st.paragraph_format.line_spacing = 1.05

    for name in ("List Bullet", "List Bullet 2"):
        st = styles[name]
        set_style_font(st, latin=BODY_LATIN, east=BODY_EAST, size=12, color=INK)
        st.paragraph_format.space_after = Pt(3)
        st.paragraph_format.line_spacing = 1.16
    # The stock Footer style carries a centre tab; remove it before adding the
    # single right-aligned page-number tab used by this template.
    styles["Footer"].paragraph_format.tab_stops.clear_all()

    # Header: compact running title with a quiet rule.
    hp = sec.header.paragraphs[0]
    hp.text = ""
    hp.alignment = WD_ALIGN_PARAGRAPH.LEFT
    hp.paragraph_format.space_after = Pt(3)
    set_run_font(hp.add_run(header_label), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=8.5, color=MUTED)
    set_paragraph_border(hp, bottom={"val": "single", "sz": "4", "space": "4", "color": RULE})

    fp = sec.footer.paragraphs[0]
    fp.text = ""
    fp.paragraph_format.tab_stops.clear_all()
    content_width = sec.page_width - sec.left_margin - sec.right_margin
    fp.paragraph_format.tab_stops.add_tab_stop(content_width, WD_TAB_ALIGNMENT.RIGHT)
    set_run_font(fp.add_run(footer_label), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=8, color=MUTED)
    fp.add_run("\t")
    set_run_font(fp.add_run("第 "), size=8, color=MUTED)
    add_field(fp, "PAGE", "1")
    set_run_font(fp.add_run(" 页 / 共 "), size=8, color=MUTED)
    add_field(fp, "NUMPAGES", "1")
    set_run_font(fp.add_run(" 页"), size=8, color=MUTED)
    set_paragraph_border(fp, top={"val": "single", "sz": "4", "space": "4", "color": RULE})


def add_cover(doc, cfg):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(0)
    set_run_font(p.add_run(cfg["eyebrow"]), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=9, color=TEAL, bold=True)

    doc.add_paragraph(cfg["title"], style="Title")
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(11)
    set_run_font(p.add_run(cfg["subtitle"]), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=18, color=INK)

    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(22)
    set_paragraph_border(p, bottom={"val": "single", "sz": "16", "space": "1", "color": TEAL})

    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(34)
    p.paragraph_format.line_spacing = 1.25
    set_run_font(p.add_run(cfg["tagline"]), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=11.5, color=MUTED)

    table = doc.add_table(rows=0, cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    for label, value in cfg["meta"]:
        cells = table.add_row().cells
        cells[0].width = Inches(1.42)
        cells[1].width = Inches(5.0)
        for cell in cells:
            set_cell_margins(cell, top=65, bottom=65, start=0, end=90)
            set_cell_shading(cell, "F7F9FA")
            tcpr = cell._tc.get_or_add_tcPr()
            for edge in ("top", "left", "right", "insideV"):
                pass
            borders = OxmlElement("w:tcBorders")
            for edge in ("top", "left", "right", "insideV"):
                node = OxmlElement(f"w:{edge}")
                node.set(qn("w:val"), "nil")
                borders.append(node)
            bot = OxmlElement("w:bottom")
            bot.set(qn("w:val"), "single")
            bot.set(qn("w:sz"), "3")
            bot.set(qn("w:color"), RULE)
            borders.append(bot)
            tcpr.append(borders)
        cp = cells[0].paragraphs[0]
        cp.paragraph_format.space_after = Pt(0)
        set_run_font(cp.add_run(label), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=9, color=MUTED, bold=True)
        cp = cells[1].paragraphs[0]
        cp.paragraph_format.space_after = Pt(0)
        set_run_font(cp.add_run(value), size=10.5 if len(value) > 20 else 11, color=NAVY)

    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(28)
    p.paragraph_format.space_after = Pt(0)
    set_run_font(p.add_run(cfg["cover_footer"]), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=9, color=MUTED)

    doc.add_page_break()
    hp = doc.add_paragraph()
    hp.paragraph_format.space_before = Pt(0)
    hp.paragraph_format.space_after = Pt(10)
    set_run_font(hp.add_run("目录"), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=18, color=NAVY, bold=True)
    add_toc(doc)
    doc.add_page_break()


SUBS = str.maketrans("0123456789+", "₀₁₂₃₄₅₆₇₈₉₊")
SUPS = str.maketrans("0123456789+", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺")


def latex_to_text(value: str) -> str:
    value = value.strip().strip("$").strip()
    value = re.sub(r"\\text\{([^{}]*)\}", lambda m: m.group(1).replace(r"\_", "_"), value)
    value = value.replace(r"\cdot", "·").replace(r"\times", "×").replace(r"\geq", "≥").replace(r"\le", "≤")
    value = value.replace(r"\rightarrow", "→").replace(r"\_", "_")
    value = re.sub(r"_([0-9]+)", lambda m: m.group(1).translate(SUBS), value)
    value = re.sub(r"\^([0-9]+)", lambda m: m.group(1).translate(SUPS), value)
    value = value.replace("{", "").replace("}", "")
    return value


TOKEN = re.compile(r"(\*\*|__|`|\$|\*|\[[^\]]+\]\([^)]+\))")


def add_rich(paragraph, text: str, *, size: float = 12, color: str = INK, bold: bool = False, italic: bool = False):
    """Render the compact inline Markdown used in the controlled sources."""
    i = 0
    stack: list[tuple[str, bool]] = []
    # Recursive descent keeps nested bold/code spans intact.
    def emit(segment: str, *, b: bool, it: bool, size: float, color: str):
        pos = 0
        while pos < len(segment):
            m = re.search(r"\*\*(.+?)\*\*|`([^`]+)`|\$([^$]+)\$|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\)", segment[pos:])
            if not m:
                if segment[pos:]:
                    set_run_font(paragraph.add_run(segment[pos:]), size=size, color=color, bold=b, italic=it)
                return
            if m.start():
                set_run_font(paragraph.add_run(segment[pos:pos+m.start()]), size=size, color=color, bold=b, italic=it)
            token = m.group(0)
            if m.group(1) is not None:
                emit(m.group(1), b=True, it=it, size=size, color=NAVY if color == INK else color)
            elif m.group(2) is not None:
                run = paragraph.add_run(m.group(2))
                set_run_font(run, latin=MONO, east=BODY_EAST, size=size-0.7, color=TEAL)
                set_run_shading(run, CODE_BG)
            elif m.group(3) is not None:
                set_run_font(paragraph.add_run(latex_to_text(m.group(3))), latin="Cambria Math", east=BODY_EAST, size=size, color=color, bold=b)
            elif m.group(4) is not None:
                emit(m.group(4), b=b, it=True, size=size, color=color)
            elif m.group(5) is not None:
                set_run_font(paragraph.add_run(m.group(5)), size=size, color=TEAL, bold=b, italic=True)
            pos += m.end()
    emit(text, b=bold, it=italic, size=size, color=color)


def parse_table(lines: list[str]) -> list[list[str]]:
    rows = []
    for line in lines:
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        rows.append(cells)
    return rows


def is_sep_row(cells: list[str]) -> bool:
    return all(re.fullmatch(r":?-{2,}:?", c.replace(" ", "")) for c in cells)


def table_widths(rows: list[list[str]], usable: float) -> list[float]:
    n = len(rows[0])
    headers = tuple(c.replace("**", "").strip() for c in rows[0])
    presets = {
        ("优先级", "定义", "核心范围"): [0.72, 2.08, 3.85],
        ("模块", "技术方案", "优先级", "备注"): [1.28, 2.15, 0.67, 2.55],
        ("字段", "必填", "说明"): [1.25, 0.62, 4.79],
        ("参数", "初始默认", "计算说明"): [1.32, 1.22, 4.12],
        ("序号", "智能体名称", "定位与职责", "默认路由关键词示例", "特殊规则"): [0.43, 1.17, 1.72, 2.18, 1.17],
        ("表名", "核心字段与关键约束", "说明"): [1.72, 3.79, 1.15],
        ("阶段", "核心交付内容", "优先级"): [0.55, 5.08, 1.03],
    }
    widths = presets.get(headers)
    if widths is None:
        scores = []
        for col in range(n):
            longest = max(len(re.sub(r"[`*]", "", r[col])) for r in rows if col < len(r))
            scores.append(max(7, min(54, longest)))
        total = sum(scores)
        widths = [usable * s / total for s in scores]
    scale = usable / sum(widths)
    return [w * scale for w in widths]


def add_table(doc, raw: list[str], usable_width: float, style_cfg: dict):
    rows = parse_table(raw)
    sep = rows[1] if len(rows) > 1 else []
    aligns = []
    for i in range(len(rows[0])):
        token = sep[i].replace(" ", "") if i < len(sep) else ""
        aligns.append(WD_ALIGN_PARAGRAPH.CENTER if token.startswith(":") and token.endswith(":") else WD_ALIGN_PARAGRAPH.LEFT)
    data = [rows[0]] + rows[2:]
    widths = table_widths(rows, usable_width)
    table = doc.add_table(rows=len(data), cols=len(data[0]))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_fixed(table, widths)
    set_table_borders(table)
    compact_database_table = len(data) == 13 and data[0][0] == "表名"
    font_size = style_cfg.get("table_size", 9.3)
    if len(data[0]) == 5:
        font_size = 8.5
    for r, row_values in enumerate(data):
        row = table.rows[r]
        cant_split(row)
        if r == 0:
            repeat_header(row)
        for c, value in enumerate(row_values):
            cell = row.cells[c]
            if compact_database_table:
                set_cell_margins(cell, top=42, start=110, bottom=42, end=110)
            else:
                set_cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER if r == 0 or len(str(value)) < 12 else WD_CELL_VERTICAL_ALIGNMENT.TOP
            if r == 0:
                set_cell_shading(cell, NAVY)
            elif r % 2 == 0:
                set_cell_shading(cell, PALE)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.08
            p.alignment = aligns[c] if r == 0 or c == 0 and aligns[c] != WD_ALIGN_PARAGRAPH.LEFT else WD_ALIGN_PARAGRAPH.LEFT
            if r == 0:
                # Header text stays white while bold keywords inside cells retain contrast.
                plain = value.replace("**", "")
                set_run_font(p.add_run(plain), latin=DISPLAY_LATIN, east=DISPLAY_EAST, size=font_size, color=WHITE, bold=True)
                p.paragraph_format.keep_with_next = True
            else:
                add_rich(p, value, size=font_size, color=INK)
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_before = Pt(0)
    spacer.paragraph_format.space_after = Pt(0)
    spacer.paragraph_format.line_spacing = 0.45
    return table


def add_directory_table(doc, lines: list[str], usable_width: float):
    """Render a commented directory tree as two aligned columns."""
    widths = [3.34, usable_width - 3.34]
    table = doc.add_table(rows=len(lines), cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_fixed(table, widths)
    set_table_borders(table, color=RULE, size=4)
    for index, raw in enumerate(lines):
        if "#" in raw:
            path, note = raw.split("#", 1)
        else:
            path, note = raw, ""
        row = table.rows[index]
        cant_split(row)
        for col, cell in enumerate(row.cells):
            set_cell_shading(cell, CODE_BG if index % 2 == 0 else "FAFBFB")
            set_cell_margins(cell, top=52, bottom=52, start=120, end=90)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.04
            if index < len(lines) - 1:
                p.paragraph_format.keep_with_next = True
            if col == 0:
                set_run_font(p.add_run(path.rstrip() or " "), latin="Cascadia Mono", east=BODY_EAST, size=7.9, color=NAVY)
            elif note.strip():
                set_run_font(p.add_run("# "), latin="Cascadia Mono", east=BODY_EAST, size=8.0, color=TEAL, bold=True)
                set_run_font(p.add_run(note.strip()), size=8.5, color=MUTED)
    after = doc.add_paragraph()
    after.paragraph_format.space_before = Pt(0)
    after.paragraph_format.space_after = Pt(0)
    after.paragraph_format.line_spacing = 0.45


def add_interface_card(doc, lines: list[str], usable_width: float):
    """Turn the text-mode confirmation mock-up into a clean native callout."""
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_fixed(table, [usable_width])
    set_table_borders(table, color="CFDDDF", size=6)
    cant_split(table.rows[0])
    cell = table.cell(0, 0)
    set_cell_shading(cell, "F1F8F7")
    set_cell_margins(cell, top=150, start=230, bottom=150, end=180)
    cleaned = []
    for raw in lines:
        value = raw.strip()
        if value.startswith("│"):
            value = value[1:]
        if value.endswith("│"):
            value = value[:-1]
        if value.strip().startswith(("┌", "└", "├")):
            continue
        cleaned.append(value.strip())
    first = True
    for value in cleaned:
        if not first and not value:
            continue
        p = cell.paragraphs[0] if first else cell.add_paragraph()
        first = False
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(4 if value else 1)
        p.paragraph_format.line_spacing = 1.1
        if not value:
            continue
        is_title = value.startswith("✓")
        is_countdown = "秒后自动接受" in value
        if is_title:
            set_run_font(p.add_run(value), latin=DISPLAY_LATIN, east=BODY_EAST, size=10.5, color=TEAL, bold=True)
        elif is_countdown:
            p.paragraph_format.left_indent = Inches(0.22)
            p.paragraph_format.space_after = Pt(0)
            set_run_font(p.add_run(value), size=9.2, color=MUTED)
        elif value.startswith("["):
            p.paragraph_format.space_before = Pt(2)
            for token in value.split():
                run = p.add_run(token + "  ")
                set_run_font(run, size=10.2, color=NAVY, bold=True)
        else:
            set_run_font(p.add_run(value), size=10.2, color=INK)
    after = doc.add_paragraph()
    after.paragraph_format.space_before = Pt(0)
    after.paragraph_format.space_after = Pt(0)
    after.paragraph_format.line_spacing = 0.45


def add_code_block(doc, lines: list[str], usable_width: float):
    if sum("#" in line for line in lines) >= 5 and any("├──" in line or "└──" in line for line in lines):
        add_directory_table(doc, lines, usable_width)
        return
    if any(line.strip().startswith("┌") for line in lines) and any("备忘录创建成功" in line for line in lines):
        add_interface_card(doc, lines, usable_width)
        return
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_fixed(table, [usable_width])
    set_table_borders(table, color=RULE, size=4)
    cant_split(table.rows[0])
    cell = table.cell(0, 0)
    set_cell_shading(cell, CODE_BG)
    set_cell_margins(cell, top=120, start=150, bottom=120, end=150)
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.03
    p.paragraph_format.keep_together = True
    max_len = max((len(line) for line in lines), default=1)
    size = 8.6 if max_len <= 74 else 8.0
    for i, line in enumerate(lines):
        if i:
            p.add_run().add_break()
        set_run_font(p.add_run(line if line else " "), latin="Cascadia Mono", east=BODY_EAST, size=size, color=INK)
    after = doc.add_paragraph()
    after.paragraph_format.space_before = Pt(0)
    after.paragraph_format.space_after = Pt(0)
    after.paragraph_format.line_spacing = 0.45


def add_callout(doc, lines: list[str], usable_width: float):
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_fixed(table, [usable_width])
    set_table_borders(table, color="D5E1E3", size=4)
    cant_split(table.rows[0])
    cell = table.cell(0, 0)
    set_cell_shading(cell, "F0F7F6")
    set_cell_margins(cell, top=110, start=160, bottom=110, end=150)
    for i, line in enumerate(lines):
        p = cell.paragraphs[0] if i == 0 else cell.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(2 if i < len(lines)-1 else 0)
        p.paragraph_format.line_spacing = 1.1
        add_rich(p, line, size=9.5, color=INK)
    after = doc.add_paragraph()
    after.paragraph_format.space_before = Pt(0)
    after.paragraph_format.space_after = Pt(0)
    after.paragraph_format.line_spacing = 0.45


def add_markdown(doc, lines: list[str], usable_width: float, style_cfg: dict, *, start: int = 0):
    i = start
    n = len(lines)
    skipped_title = False
    skipped_metadata_quote = False
    while i < n:
        raw = lines[i].rstrip()
        if not raw.strip():
            i += 1
            continue
        if raw.startswith("# ") and not skipped_title:
            skipped_title = True
            i += 1
            continue
        if raw.startswith("# "):
            p = doc.add_paragraph(style="Heading 1")
            add_rich(p, raw[2:].strip(), size=16, color=NAVY, bold=True)
            i += 1
            continue
        if raw.startswith("## "):
            p = doc.add_paragraph(style="Heading 1")
            add_rich(p, raw[3:].strip(), size=16, color=NAVY, bold=True)
            i += 1
            continue
        if raw.startswith("### "):
            p = doc.add_paragraph(style="Heading 2")
            add_rich(p, raw[4:].strip(), size=13, color=TEAL, bold=True)
            i += 1
            continue
        if raw.strip() == "---":
            i += 1
            continue
        if raw.startswith("```"):
            code: list[str] = []
            i += 1
            while i < n and not lines[i].startswith("```"):
                code.append(lines[i].rstrip("\n"))
                i += 1
            i += 1
            add_code_block(doc, code, usable_width)
            continue
        if raw.startswith(">"):
            quote: list[str] = []
            while i < n and lines[i].startswith(">"):
                content = lines[i][1:].strip()
                if content:
                    quote.append(content)
                i += 1
            # The opening source blockquote is document-control metadata already
            # represented by the cover; later blockquotes are substantive notes.
            if not skipped_metadata_quote:
                skipped_metadata_quote = True
                continue
            add_callout(doc, quote, usable_width)
            continue
        if raw.startswith("|"):
            table_lines: list[str] = []
            while i < n and lines[i].lstrip().startswith("|"):
                table_lines.append(lines[i].strip())
                i += 1
            add_table(doc, table_lines, usable_width, style_cfg)
            continue
        stripped = raw.strip()
        if stripped.startswith("$$") and stripped.endswith("$$") and len(stripped) > 4:
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_before = Pt(5)
            p.paragraph_format.space_after = Pt(8)
            set_run_font(p.add_run(latex_to_text(stripped)), latin="Cambria Math", east=BODY_EAST, size=12.5, color=NAVY)
            i += 1
            continue
        m = re.match(r"^(\s*)([*-])\s+(.*)$", raw)
        if m:
            indent = len(m.group(1))
            content = m.group(3).strip()
            is_open_task = content.startswith("[ ] ")
            is_done_task = content.startswith("[x] ") or content.startswith("[X] ")
            if is_open_task or is_done_task:
                level = 1 if indent >= 2 else 0
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Inches(0.30 + level * 0.25)
                p.paragraph_format.first_line_indent = Inches(-0.24)
                p.paragraph_format.space_after = Pt(3)
                p.paragraph_format.line_spacing = 1.16
                set_run_font(p.add_run("☑" if is_done_task else "☐"), latin="Segoe UI Symbol", east=BODY_EAST, size=11, color=TEAL, bold=True)
                set_run_font(p.add_run("  "), size=12, color=INK)
                add_rich(p, content[4:], size=12, color=INK)
                i += 1
                continue
            level = 1 if indent >= 2 else 0
            style = "List Bullet" if level == 0 else "List Bullet 2"
            p = doc.add_paragraph(style=style)
            p.paragraph_format.left_indent = Inches(0.26 + level * 0.25)
            p.paragraph_format.first_line_indent = Inches(-0.18)
            add_rich(p, content, size=12, color=INK)
            i += 1
            continue
        m = re.match(r"^(\s*)(\d+)\.\s+(.*)$", raw)
        if m:
            number = m.group(2)
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Inches(0.38)
            p.paragraph_format.first_line_indent = Inches(-0.29)
            p.paragraph_format.space_after = Pt(3)
            p.paragraph_format.line_spacing = 1.16
            set_run_font(p.add_run(f"{number}.  "), size=12, color=TEAL, bold=True)
            add_rich(p, m.group(3).strip(), size=12, color=INK)
            i += 1
            continue
        # Ordinary paragraph: gather soft-wrapped source lines.
        parts = [stripped]
        i += 1
        while i < n and lines[i].strip() and not re.match(r"^(#|```|>|\||---|\s*[*-]\s+|\s*\d+\.\s+|\$\$)", lines[i]):
            parts.append(lines[i].strip())
            i += 1
        indented_description = raw.startswith("  ")
        p = doc.add_paragraph()
        if indented_description:
            p.paragraph_format.left_indent = Inches(0.30)
            p.paragraph_format.space_after = Pt(7)
        add_rich(p, " ".join(parts), size=12, color=INK)


REQ_CONFIG = {
    "source": ROOT / "docs/requirements/AI智能备忘录开发需求v4.3.md",
    "output": ROOT / "docs/deliverables/AI智能备忘录产品需求与技术实施方案V4.3.docx",
    "header": "AI备忘录  /  产品需求与技术实施方案",
    "footer": "V4.3 · 产品需求基线",
    "eyebrow": "AI MEMO   /   PRODUCT SPECIFICATION",
    "title": "AI 智能备忘录 APP",
    "subtitle": "产品需求与技术实施方案",
    "tagline": "本地优先 · AI 驱动 · 自然语言交互 · 智能分类 · 定时提醒",
    "cover_footer": "V4.3（预设智能体与提示词优化版）   ·   2026-12-25",
    "meta": [
        ("文档版本", "V4.3（预设智能体与提示词优化版）"),
        ("产品类型", "Android 优先的 AI 智能备忘录 APP"),
        ("技术路线", "Vue 3 + TypeScript + Vite + Capacitor + SQLite"),
        ("构建方式", "GitHub 托管 + GitHub Actions 云端自动构建 APK"),
        ("包名 / 名称", "top.wangshui898.aimemo  /  AI备忘录"),
    ],
    "table_size": 9.3,
}


def build(cfg):
    lines = cfg["source"].read_text(encoding="utf-8").splitlines()
    doc = Document()
    style_document(doc, header_label=cfg["header"], footer_label=cfg["footer"])
    doc.core_properties.title = f'{cfg["title"]} — {cfg["subtitle"]}'
    doc.core_properties.subject = cfg["subtitle"]
    doc.core_properties.author = "AI-Memo 项目组"
    doc.core_properties.keywords = "AI备忘录, 产品需求, 技术实施方案"
    doc.core_properties.comments = "由受控 Markdown 源文件生成"
    add_cover(doc, cfg)
    sec = doc.sections[0]
    usable_width = (sec.page_width - sec.left_margin - sec.right_margin) / 914400
    add_markdown(doc, lines, usable_width, cfg)
    cfg["output"].parent.mkdir(parents=True, exist_ok=True)
    doc.save(cfg["output"])
    print(cfg["output"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    build(REQ_CONFIG)


if __name__ == "__main__":
    main()

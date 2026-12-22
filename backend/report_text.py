"""Embedded fallback fonts and shaped text for multilingual vehicle reports."""

from functools import lru_cache
from pathlib import Path
import re
import unicodedata
from xml.sax.saxutils import escape

import uharfbuzz as hb
from bidi.algorithm import get_display
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Flowable, Paragraph

FONTS = Path(__file__).parent / "assets" / "fonts"
ARABIC = r"\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff"
DEVANAGARI = r"\u0900-\u097f\ua8e0-\ua8ff"
HAN = r"\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff01-\uffef"
SCRIPT = re.compile(
    rf"(?P<Arabic>[{ARABIC}]+(?: +[{ARABIC}]+)*)"
    rf"|(?P<Devanagari>[{DEVANAGARI}]+(?: +[{DEVANAGARI}]+)*)|(?P<SC>[{HAN}]+)"
)
WORD = re.compile(rf"\s+|[{HAN}]|[^\s{HAN}]+")


@lru_cache(maxsize=3)
def script_font(script: str) -> str:
    # Called under the report render lock. Only load fonts used by this report.
    name = "NotoSans" + script
    pdfmetrics.registerFont(TTFont(name, str(FONTS / f"{name}.ttf")))
    return name


def _runs(text: str, font: str, size: float):
    """Keep numerals, dates and Latin model names in their own visual runs."""
    if re.search(rf"[{ARABIC}]", text):
        # The Python bidi algorithm predates directional isolates and cannot
        # classify unassigned code points in a free-form owner field.
        text = get_display(
            "".join(
                ch
                for ch in text
                if unicodedata.bidirectional(ch) not in {"", "LRI", "RLI", "FSI", "PDI"}
            )
        )
    start = 0
    for match in SCRIPT.finditer(text):
        if match.start() > start:
            part = text[start : match.start()]
            yield font, part, pdfmetrics.stringWidth(part, font, size), None
        name = script_font(match.lastgroup)
        part = match.group()
        buf = None
        if match.lastgroup == "SC":
            width = pdfmetrics.stringWidth(part, name, size)
        else:
            # HarfBuzz takes logical input, even within an RTL visual run.
            hbfont = pdfmetrics.getFont(name).hbFont(size)
            buf = hb.Buffer()
            buf.add_str(part[::-1] if match.lastgroup == "Arabic" else part)
            buf.guess_segment_properties()
            hb.shape(hbfont, buf)
            width = sum(g.x_advance for g in buf.glyph_positions) * size / hbfont.face.upem
        yield name, part, width, buf
        start = match.end()
    if start < len(text):
        yield font, text[start:], pdfmetrics.stringWidth(text[start:], font, size), None


class _GlyphPen:
    """Translate the embedded TrueType fonts' quadratic outlines to PDF curves."""

    def __init__(self, path):
        self.path = path

    def moveTo(self, point):
        self.path.moveTo(*point)
        self.last = point

    def lineTo(self, point):
        self.path.lineTo(*point)
        self.last = point

    def qCurveTo(self, control, end):
        first = [(a + 2 * b) / 3 for a, b in zip(self.last, control)]
        second = [(a + 2 * b) / 3 for a, b in zip(end, control)]
        self.path.curveTo(*first, *second, *end)
        self.last = end

    def curveTo(self, first, second, end):
        self.path.curveTo(*first, *second, *end)
        self.last = end

    def closePath(self):
        self.path.close()


def _draw_shaped(canvas, x, y, name, size, text, width, buf):
    # A contextual glyph may represent several characters, or part of one.
    # Draw reusable vector outlines, then embed the searchable Unicode text in
    # the exact same bounds. This also works with readers that ignore /ActualText.
    font = pdfmetrics.getFont(name).hbFont(size)
    scale = size / font.face.upem
    canvas.saveState()
    canvas.translate(x, y)
    canvas.scale(scale, scale)
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        glyph = info.codepoint
        key = f"{name}-{glyph}"
        if not canvas.hasForm(key):
            canvas.beginForm(key, -2000, -2000, 4000, 4000)
            path = canvas.beginPath()
            font.draw_glyph_with_pen(glyph, _GlyphPen(path))
            canvas.drawPath(path, fill=1, stroke=0)
            canvas.endForm()
        canvas.saveState()
        canvas.translate(pos.x_offset, pos.y_offset)
        canvas.doForm(key)
        canvas.restoreState()
        canvas.translate(pos.x_advance, pos.y_advance)
    canvas.restoreState()
    canvas.saveState()
    searchable = canvas.beginText(x, y)
    searchable.setFont(name, size)
    searchable.setTextRenderMode(3)
    unshaped = pdfmetrics.stringWidth(text, name, size)
    if unshaped and width:
        searchable.setHorizScale(100 * width / unshaped)
    searchable.textOut(text)
    canvas.drawText(searchable)
    canvas.restoreState()


def draw_line(canvas: Canvas, x: float, y: float, text: str, font: str, size: float, right=False):
    runs = list(_runs(text, font, size))
    if right:
        x -= sum(width for _, _, width, _ in runs)
    for name, part, width, shape in runs:
        if shape:
            _draw_shaped(canvas, x, y, name, size, part, width, shape)
        else:
            canvas.setFont(name, size)
            canvas.drawString(x, y, part)
        x += width


class ScriptParagraph(Flowable):
    """Wrap by shaped word width, allowing breaks between Chinese characters."""

    def __init__(self, text: str, style: ParagraphStyle):
        super().__init__()
        self.text = text
        self.style = style

    def _lines(self, available: float):
        font, size = self.style.fontName, self.style.fontSize

        def width(token):
            return sum(w for _, _, w, _ in _runs(token, font, size))

        for paragraph in self.text.split("\n"):
            line, used = "", 0
            for token in WORD.findall(paragraph):
                length = width(token)
                if used + length > available and line:
                    yield line.rstrip()
                    line, used = "", 0
                if not line and token.isspace():
                    continue
                if length <= available:
                    line += token
                    used += length
                    continue
                # Bound long user-entered names or part numbers without whitespace.
                for char in token:
                    if line and width(line + char) > available:
                        yield line
                        line = ""
                    line += char
                used = width(line)
            yield line.rstrip()

    def wrap(self, availWidth, availHeight):
        self.lines = list(self._lines(availWidth))
        self.width = availWidth
        self.height = self.style.leading * len(self.lines)
        return self.width, self.height

    def split(self, availWidth, availHeight):
        index = int(availHeight // self.style.leading)
        if index < 1 or index >= len(self.lines):
            return []
        return [
            ScriptParagraph("\n".join(part), self.style)
            for part in (self.lines[:index], self.lines[index:])
        ]

    def draw(self):
        style = self.style
        right = style.alignment == TA_RIGHT
        x = self.width if right else 0
        y = self.height - style.fontSize
        self.canv.setFillColor(style.textColor)
        for line in self.lines:
            draw_line(self.canv, x, y, line, style.fontName, style.fontSize, right)
            y -= style.leading


def paragraph(value, style: ParagraphStyle) -> Flowable:
    text = str(value or "")
    if SCRIPT.search(text):
        return ScriptParagraph(text, style)
    return Paragraph(escape(text).replace("\n", "<br/>"), style)

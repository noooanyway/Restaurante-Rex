"""Build the printable Furna menu from the menu data used by the website."""

import json
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


ROOT = Path(__file__).resolve().parents[1]
MENU = json.loads((ROOT / "src/data/ementa.json").read_text(encoding="utf-8"))
OUTPUT = ROOT / "public/ementa-furna.pdf"
LOGO = ROOT / "public/images/furna.png"

pdfmetrics.registerFont(TTFont("FurnaSerif", r"C:\Windows\Fonts\georgia.ttf"))
pdfmetrics.registerFont(TTFont("FurnaSerifBold", r"C:\Windows\Fonts\georgiab.ttf"))
pdfmetrics.registerFont(TTFont("FurnaSans", r"C:\Windows\Fonts\arial.ttf"))
pdfmetrics.registerFont(TTFont("FurnaSansBold", r"C:\Windows\Fonts\arialbd.ttf"))

PAGE_W, PAGE_H = A4
PAPER = HexColor("#faf1ec")
INK = HexColor("#26302e")
MUTED = HexColor("#52615a")
SEA = HexColor("#355b54")
GOLD = HexColor("#aa8d58")
MARGIN = 45


def page_header(pdf: Canvas, page_number: int) -> float:
    pdf.setFillColor(PAPER)
    pdf.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)
    logo_size = 108
    pdf.drawImage(str(LOGO), (PAGE_W - logo_size) / 2, PAGE_H - 151,
                  width=logo_size, height=logo_size, preserveAspectRatio=True,
                  mask="auto")
    pdf.setFillColor(SEA)
    pdf.setFont("FurnaSansBold", 8)
    pdf.drawCentredString(PAGE_W / 2, PAGE_H - 165,
                          "SANTO ANTÓNIO  ·  ILHA DO PICO")
    pdf.setFillColor(INK)
    pdf.setFont("FurnaSerif", 27)
    pdf.drawCentredString(PAGE_W / 2, PAGE_H - 201, "A ementa")
    pdf.setStrokeColor(GOLD)
    pdf.setLineWidth(0.7)
    pdf.line(MARGIN, PAGE_H - 216, PAGE_W - MARGIN, PAGE_H - 216)
    return PAGE_H - 239


def draw_section(pdf: Canvas, category: dict, index: int, y: float) -> float:
    pdf.setFillColor(SEA)
    pdf.setFont("FurnaSansBold", 8)
    pdf.drawString(MARGIN, y, f"{index:02d}")
    pdf.setFillColor(INK)
    pdf.setFont("FurnaSerifBold", 17)
    pdf.drawString(MARGIN + 27, y - 2, category["category"])
    y -= 28

    for dish in category["dishes"]:
        price = dish.get("price", "")
        pdf.setFillColor(INK)
        pdf.setFont("FurnaSerifBold", 11.2)
        pdf.drawString(MARGIN, y, dish["name"])
        if price:
            pdf.setFillColor(SEA)
            pdf.setFont("FurnaSansBold", 9.5)
            pdf.drawRightString(PAGE_W - MARGIN, y + 0.2, price)

        y -= 15
        ingredients = dish.get("ingredients", "").replace(" · ", "  ·  ")
        if ingredients:
            pdf.setFillColor(MUTED)
            pdf.setFont("FurnaSans", 8.7)
            lines = simpleSplit(ingredients, "FurnaSans", 8.7,
                                PAGE_W - 2 * MARGIN - 18)
            for line in lines:
                pdf.drawString(MARGIN, y, line)
                y -= 11
        y -= 8

    return y - 10


def footer(pdf: Canvas, page_number: int) -> None:
    pdf.setStrokeColor(HexColor("#d9cfc5"))
    pdf.setLineWidth(0.55)
    pdf.line(MARGIN, 67, PAGE_W - MARGIN, 67)
    pdf.setFillColor(MUTED)
    pdf.setFont("FurnaSans", 8)
    pdf.drawString(MARGIN, 53,
                   "Preços em euros. O peixe do dia assinalado fica sob consulta.")
    pdf.drawString(MARGIN, 40,
                   "Para informações sobre alergénios, fale com a equipa antes de pedir.")
    pdf.setFillColor(SEA)
    pdf.setFont("FurnaSansBold", 8)
    pdf.drawRightString(PAGE_W - MARGIN, 40, f"{page_number} / 2")


def main() -> None:
    pages = [MENU[:3], MENU[3:]]
    pdf = Canvas(str(OUTPUT), pagesize=A4, pageCompression=1)
    pdf.setTitle("Ementa · Furna Restaurante e Esplanada")
    pdf.setAuthor("Furna · Restaurante e Esplanada")
    for page_number, sections in enumerate(pages, start=1):
        y = page_header(pdf, page_number)
        for index, category in enumerate(sections,
                                         start=1 if page_number == 1 else 4):
            y = draw_section(pdf, category, index, y)
        if y < 82:
            raise ValueError(f"A página {page_number} excedeu a área disponível")
        footer(pdf, page_number)
        pdf.showPage()
    pdf.save()
    print(f"Ementa gerada: {OUTPUT}")


if __name__ == "__main__":
    main()

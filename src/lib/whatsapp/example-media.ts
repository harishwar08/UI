import sharp from "sharp";

import type { ExampleMedia } from "@/lib/whatsapp/provider";

/**
 * Example files for template review. Meta only checks that a header of the right type is
 * there; the real photo or brochure is chosen per send. Made here, so connecting a number
 * never waits on the business having uploaded anything.
 */

export async function exampleImage(): Promise<ExampleMedia> {
  const bytes = await sharp({ create: { width: 800, height: 450, channels: 3, background: "#e9e4d8" } })
    .jpeg({ quality: 80 })
    .toBuffer();
  return { bytes, mimeType: "image/jpeg", fileName: "example.jpg" };
}

/** A one-page PDF reading "Brochure", with a correct cross-reference table. */
export function exampleDocument(): ExampleMedia {
  const content = "BT /F1 32 Tf 72 720 Td (Brochure) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { bytes: Buffer.from(pdf, "latin1"), mimeType: "application/pdf", fileName: "brochure.pdf" };
}

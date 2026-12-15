import fs from "fs";
import path from "path";
import PDFDocumentKit from "pdfkit";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const ROOT_DIR = path.resolve(process.cwd());
const TEMPLATE_PDF_PATH = path.join(
  ROOT_DIR,
  "public",
  "assets",
  "aistudio",
  "APP_MINI_PROJECT_Report_Format_a0f63b25.pdf"
);

const OUTPUT_PATHS = [
  path.join(ROOT_DIR, "hospital_python", "Hospital_Appointment_Management_Report.pdf"),
  path.join(ROOT_DIR, "public", "Hospital_Appointment_Management_Report.pdf"),
  path.join(
    ROOT_DIR,
    ".aistudio",
    "artifacts",
    "brain",
    "05f0187b-2d9a-4cf2-bb71-8b977efc8dc2",
    "Hospital_Appointment_Management_Report.pdf"
  ),
];

const MARGIN_LEFT = 72;
const MARGIN_RIGHT = 72;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 64;
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT; // 468 pt
const MAX_Y = PAGE_HEIGHT - MARGIN_BOTTOM; // 728 pt

interface SectionAnchor {
  sl: string;
  title: string;
  pageNumber: number;
}

class ReportBuilder {
  private doc: PDFKit.PDFDocument;
  private buffers: Buffer[] = [];
  private pageCount = 1;
  public anchors: SectionAnchor[] = [];
  private startPageNumber: number;
  private endPromise: Promise<Buffer>;

  constructor(startPageNumber = 5) {
    this.startPageNumber = startPageNumber;
    this.doc = new PDFDocumentKit({
      size: "LETTER",
      margins: {
        top: MARGIN_TOP,
        bottom: MARGIN_BOTTOM,
        left: MARGIN_LEFT,
        right: MARGIN_RIGHT,
      },
      autoFirstPage: true,
    });
    this.doc.on("data", (chunk: Buffer) => this.buffers.push(chunk));
    this.doc.on("pageAdded", () => {
      this.pageCount += 1;
    });
    this.endPromise = new Promise<Buffer>((resolve, reject) => {
      this.doc.on("end", () => resolve(Buffer.concat(this.buffers)));
      this.doc.on("error", reject);
    });
  }

  private currentAbsolutePage(): number {
    return this.startPageNumber + this.pageCount - 1;
  }

  public addPage(): void {
    this.doc.addPage({
      size: "LETTER",
      margins: {
        top: MARGIN_TOP,
        bottom: MARGIN_BOTTOM,
        left: MARGIN_LEFT,
        right: MARGIN_RIGHT,
      },
    });
  }

  private ensureSpace(neededHeight: number): void {
    if (this.doc.y + neededHeight > MAX_Y) {
      this.addPage();
    }
  }

  public startChapter(sl: string, tocTitle: string, headingText: string, forceNewPage = true): void {
    if (forceNewPage && (this.pageCount > 1 || this.doc.y > MARGIN_TOP + 10)) {
      this.addPage();
    }
    this.anchors.push({
      sl,
      title: tocTitle,
      pageNumber: this.currentAbsolutePage(),
    });
    this.doc
      .font("Times-Bold")
      .fontSize(14.5)
      .fillColor("#000000")
      .text(headingText, MARGIN_LEFT, MARGIN_TOP, {
        width: CONTENT_WIDTH,
        align: "center",
      });
    this.doc.x = MARGIN_LEFT;
    this.doc.moveDown(0.8);
  }

  public subheading(text: string): void {
    this.ensureSpace(95);
    this.doc.moveDown(0.25);
    this.doc
      .font("Times-Bold")
      .fontSize(12)
      .fillColor("#0F172A")
      .text(text, MARGIN_LEFT, this.doc.y, {
        width: CONTENT_WIDTH,
        align: "left",
      });
    this.doc.x = MARGIN_LEFT;
    this.doc.moveDown(0.3);
  }

  public paragraph(text: string): void {
    this.doc.font("Times-Roman").fontSize(11.3);
    const height = this.doc.heightOfString(text, {
      width: CONTENT_WIDTH,
      lineGap: 3.3,
      align: "justify",
    });
    this.ensureSpace(Math.min(height + 4, 68));
    this.doc
      .font("Times-Roman")
      .fontSize(11.3)
      .fillColor("#111111")
      .text(text, MARGIN_LEFT, this.doc.y, {
        width: CONTENT_WIDTH,
        lineGap: 3.3,
        align: "justify",
      });
    this.doc.x = MARGIN_LEFT;
    this.doc.moveDown(0.45);
  }

  public bullets(items: Array<{ lead?: string; text: string }>): void {
    for (const item of items) {
      const fullText = item.lead ? `${item.lead}: ${item.text}` : item.text;
      this.doc.font("Times-Roman").fontSize(11.1);
      const h = this.doc.heightOfString(fullText, {
        width: CONTENT_WIDTH - 20,
        lineGap: 3,
      });
      this.ensureSpace(Math.min(h + 6, 70));
      const yStart = this.doc.y;
      this.doc
        .font("Times-Bold")
        .fontSize(11.1)
        .fillColor("#111111")
        .text("•", MARGIN_LEFT + 6, yStart, { lineBreak: false });

      if (item.lead) {
        this.doc
          .font("Times-Bold")
          .fontSize(11.1)
          .text(`${item.lead}: `, MARGIN_LEFT + 20, yStart, {
            width: CONTENT_WIDTH - 20,
            continued: true,
            lineGap: 3,
            align: "justify",
          })
          .font("Times-Roman")
          .text(item.text, {
            width: CONTENT_WIDTH - 20,
            lineGap: 3,
            align: "justify",
          });
      } else {
        this.doc
          .font("Times-Roman")
          .fontSize(11.1)
          .text(item.text, MARGIN_LEFT + 20, yStart, {
            width: CONTENT_WIDTH - 20,
            lineGap: 3,
            align: "justify",
          });
      }
      this.doc.x = MARGIN_LEFT;
      this.doc.moveDown(0.22);
    }
    this.doc.moveDown(0.18);
  }

  public referencesList(items: Array<{ num: string; text: string }>): void {
    for (const item of items) {
      this.doc.font("Times-Roman").fontSize(11.2);
      const h = this.doc.heightOfString(item.text, {
        width: CONTENT_WIDTH - 30,
        lineGap: 3.5,
      });
      this.ensureSpace(h + 8);
      const yStart = this.doc.y;
      this.doc
        .font("Times-Bold")
        .fontSize(11.2)
        .fillColor("#111111")
        .text(item.num, MARGIN_LEFT, yStart, { width: 26, align: "left", lineBreak: false });

      this.doc
        .font("Times-Roman")
        .fontSize(11.2)
        .fillColor("#111111")
        .text(item.text, MARGIN_LEFT + 28, yStart, {
          width: CONTENT_WIDTH - 28,
          lineGap: 3.5,
          align: "left",
        });
      this.doc.x = MARGIN_LEFT;
      this.doc.moveDown(0.42);
    }
  }

  public table(
    headers: string[],
    rows: string[][],
    colWidths: number[],
    alignments?: Array<"left" | "center" | "right">,
    fontSize = 9.2,
    padY = 3.8
  ): void {
    const padX = 5;

    const measureRow = (cells: string[], isHeader: boolean): number => {
      this.doc.font(isHeader ? "Times-Bold" : "Times-Roman").fontSize(fontSize);
      let maxH = 14;
      cells.forEach((cell, idx) => {
        const h = this.doc.heightOfString(cell, {
          width: colWidths[idx] - padX * 2,
          lineGap: 1.5,
        });
        if (h + padY * 2 > maxH) {
          maxH = h + padY * 2;
        }
      });
      return maxH;
    };

    const drawRow = (cells: string[], y: number, rowH: number, isHeader: boolean, zebra: boolean): void => {
      let x = MARGIN_LEFT;
      if (isHeader) {
        this.doc.save().rect(MARGIN_LEFT, y, CONTENT_WIDTH, rowH).fill("#EAF0F6").restore();
      } else if (zebra) {
        this.doc.save().rect(MARGIN_LEFT, y, CONTENT_WIDTH, rowH).fill("#F9FAFC").restore();
      }
      cells.forEach((cell, idx) => {
        const w = colWidths[idx];
        this.doc.save().lineWidth(0.55).strokeColor("#4B5563").rect(x, y, w, rowH).stroke().restore();

        const align = isHeader ? "center" : alignments?.[idx] ?? "left";
        this.doc
          .font(isHeader ? "Times-Bold" : "Times-Roman")
          .fontSize(fontSize)
          .fillColor("#111111")
          .text(cell, x + padX, y + padY, {
            width: w - padX * 2,
            align,
            lineGap: 1.5,
          });
        x += w;
      });
    };

    const headerH = measureRow(headers, true);
    const totalRowsH = rows.reduce((acc, r) => acc + measureRow(r, false), 0);
    // If whole table fits on a fresh page and doesn't fit here, jump to keep table intact
    if (this.doc.y + headerH + totalRowsH > MAX_Y && headerH + totalRowsH < MAX_Y - MARGIN_TOP - 20) {
      this.addPage();
    } else {
      this.ensureSpace(headerH + 26);
    }

    let cursorY = this.doc.y;
    drawRow(headers, cursorY, headerH, true, false);
    cursorY += headerH;

    rows.forEach((row, rIdx) => {
      const rh = measureRow(row, false);
      if (cursorY + rh > MAX_Y) {
        this.addPage();
        cursorY = MARGIN_TOP;
        drawRow(headers, cursorY, headerH, true, false);
        cursorY += headerH;
      }
      drawRow(row, cursorY, rh, false, rIdx % 2 === 1);
      cursorY += rh;
    });

    this.doc.y = cursorY + 4;
    this.doc.x = MARGIN_LEFT;
    this.doc.moveDown(0.42);
  }

  public codeBlock(title: string, rawLines: string[]): void {
    const codeFontSize = 7.3;
    const lineHeight = 8.85;
    const padding = 6;
    const maxChars = 98;

    // Soft-wrap long lines cleanly instead of dropping characters
    const wrappedLines: string[] = [];
    for (const line of rawLines) {
      if (line.length <= maxChars) {
        wrappedLines.push(line);
      } else {
        wrappedLines.push(line.slice(0, maxChars));
        let rest = line.slice(maxChars);
        while (rest.length > 0) {
          const take = maxChars - 8;
          wrappedLines.push("      | " + rest.slice(0, take));
          rest = rest.slice(take);
        }
      }
    }

    this.ensureSpace(52);
    this.doc
      .font("Times-Bold")
      .fontSize(10)
      .fillColor("#1E3A5F")
      .text(title, MARGIN_LEFT, this.doc.y, { width: CONTENT_WIDTH });
    this.doc.x = MARGIN_LEFT;
    this.doc.moveDown(0.18);

    let idx = 0;
    while (idx < wrappedLines.length) {
      const availableH = MAX_Y - this.doc.y - padding * 2;
      const maxLinesHere = Math.floor(availableH / lineHeight);
      if (maxLinesHere < 4) {
        this.addPage();
        continue;
      }
      const chunk = wrappedLines.slice(idx, idx + maxLinesHere);
      const boxH = chunk.length * lineHeight + padding * 2;
      const startY = this.doc.y;

      this.doc
        .save()
        .roundedRect(MARGIN_LEFT, startY, CONTENT_WIDTH, boxH, 3.5)
        .fillAndStroke("#F7F9FC", "#CBD5E1")
        .restore();

      let cursorY = startY + padding;
      this.doc.font("Courier").fontSize(codeFontSize).fillColor("#111827");
      for (const line of chunk) {
        this.doc.text(line, MARGIN_LEFT + 6, cursorY, {
          width: CONTENT_WIDTH - 12,
          lineBreak: false,
        });
        cursorY += lineHeight;
      }
      this.doc.y = startY + boxH + 5;
      this.doc.x = MARGIN_LEFT;
      idx += chunk.length;
      if (idx < wrappedLines.length) {
        this.addPage();
      }
    }
    this.doc.moveDown(0.26);
  }

  public caption(text: string): void {
    this.doc
      .font("Times-Italic")
      .fontSize(9.5)
      .fillColor("#374151")
      .text(text, MARGIN_LEFT, this.doc.y, {
        width: CONTENT_WIDTH,
        align: "center",
      });
    this.doc.x = MARGIN_LEFT;
    this.doc.moveDown(0.5);
  }

  public drawArchitectureDiagram(): void {
    const diagramH = 228;
    this.ensureSpace(diagramH + 24);
    const topY = this.doc.y;

    const drawBox = (
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      sub: string,
      fill: string,
      stroke: string
    ) => {
      this.doc.save();
      this.doc.roundedRect(x, y, w, h, 4).fillAndStroke(fill, stroke);
      this.doc
        .font("Times-Bold")
        .fontSize(8.8)
        .fillColor("#0F172A")
        .text(title, x + 6, y + 6, { width: w - 12, align: "center" });
      this.doc
        .font("Times-Roman")
        .fontSize(7.6)
        .fillColor("#334155")
        .text(sub, x + 6, y + 17.5, { width: w - 12, align: "center" });
      this.doc.restore();
    };

    const drawArrowDown = (x: number, y1: number, y2: number) => {
      this.doc.save().strokeColor("#475569").lineWidth(0.9);
      this.doc.moveTo(x, y1).lineTo(x, y2).stroke();
      this.doc.moveTo(x - 3, y2 - 4).lineTo(x, y2).lineTo(x + 3, y2 - 4).stroke();
      this.doc.restore();
    };

    drawBox(
      MARGIN_LEFT + 20,
      topY,
      CONTENT_WIDTH - 40,
      36,
      "Presentation & Operational Interfaces",
      "Streamlit Dashboard (app.py - 7 Views)   |   LifePulse Web Portal (Appointments & Voice AI)",
      "#EBF5FF",
      "#2563EB"
    );
    drawArrowDown(MARGIN_LEFT + CONTENT_WIDTH / 2, topY + 36, topY + 49);

    drawBox(
      MARGIN_LEFT,
      topY + 49,
      CONTENT_WIDTH,
      48,
      "Coordination & Workflow Managers (hospital_system/managers.py)",
      "Hospital Facade   •   QueueManager (heapq + FIFO)   •   CrowdMonitor (Diversion)\nBedManager (ICU / Ward)   •   NotificationManager   •   CrowdPredictor (Peak Demand)",
      "#ECFDF5",
      "#059669"
    );
    drawArrowDown(MARGIN_LEFT + 112, topY + 97, topY + 111);
    drawArrowDown(MARGIN_LEFT + 356, topY + 97, topY + 111);

    drawBox(
      MARGIN_LEFT,
      topY + 111,
      224,
      48,
      "OOP Domain Entities (models.py)",
      "Person(ABC), Patient, EmergencyPatient,\nMedicalStaff, Doctor, Nurse, Department, Admin",
      "#FFF7ED",
      "#D97706"
    );
    drawBox(
      MARGIN_LEFT + 244,
      topY + 111,
      224,
      48,
      "Custom Exceptions (exceptions.py)",
      "HospitalError, DoubleBookingError, InvalidTriageError,\nCapacityExceededError, ResourceUnavailableError",
      "#FEF2F2",
      "#DC2626"
    );
    drawArrowDown(MARGIN_LEFT + 112, topY + 159, topY + 173);
    drawArrowDown(MARGIN_LEFT + 356, topY + 159, topY + 173);

    drawBox(
      MARGIN_LEFT,
      topY + 173,
      224,
      46,
      "SQLite3 Persistence (database.py)",
      "DatabaseManager (@contextmanager, Rollback)\n11 Normalized Tables (hospital_crowd.db)",
      "#F3F4F6",
      "#4B5563"
    );
    drawBox(
      MARGIN_LEFT + 244,
      topY + 173,
      224,
      46,
      "CSV & JSON File Processing",
      "ml_trainer.py & clinical_trainer.py\n8 CSVs -> Logistic Models -> JSON Artifacts",
      "#F5F3FF",
      "#7C3AED"
    );

    this.doc.y = topY + diagramH;
    this.doc.x = MARGIN_LEFT;
    this.caption("Figure 3.1: Layered Software Architecture of the Hospital Appointment Management System");
  }

  public drawClassDiagram(): void {
    const diagramH = 228;
    this.ensureSpace(diagramH + 24);
    const y0 = this.doc.y;

    const umlBox = (
      x: number,
      y: number,
      w: number,
      h: number,
      header: string,
      body: string,
      fill = "#FFFFFF",
      border = "#1E293B"
    ) => {
      this.doc.save();
      this.doc.rect(x, y, w, h).fillAndStroke(fill, border);
      this.doc.moveTo(x, y + 17).lineTo(x + w, y + 17).strokeColor(border).lineWidth(0.7).stroke();
      this.doc
        .font("Times-Bold")
        .fontSize(8.1)
        .fillColor("#0F172A")
        .text(header, x + 4, y + 4, { width: w - 8, align: "center" });
      this.doc
        .font("Times-Roman")
        .fontSize(7.3)
        .fillColor("#1E293B")
        .text(body, x + 5, y + 20, { width: w - 10, lineGap: 1.3 });
      this.doc.restore();
    };

    const cx = MARGIN_LEFT + CONTENT_WIDTH / 2;
    umlBox(
      cx - 96,
      y0,
      192,
      48,
      "<<abstract>> Person",
      "- _person_id, _full_name, _phone\n+ get_role_summary()* : str",
      "#EFF6FF",
      "#1D4ED8"
    );

    const branchY = y0 + 58;
    this.doc.save().strokeColor("#334155").lineWidth(0.8);
    this.doc.moveTo(cx, y0 + 48).lineTo(cx, branchY).stroke();
    this.doc.moveTo(MARGIN_LEFT + 72, branchY).lineTo(MARGIN_LEFT + 396, branchY).stroke();
    this.doc.moveTo(MARGIN_LEFT + 72, branchY).lineTo(MARGIN_LEFT + 72, branchY + 11).stroke();
    this.doc.moveTo(cx, branchY).lineTo(cx, branchY + 11).stroke();
    this.doc.moveTo(MARGIN_LEFT + 396, branchY).lineTo(MARGIN_LEFT + 396, branchY + 11).stroke();
    this.doc.restore();

    umlBox(
      MARGIN_LEFT,
      branchY + 11,
      146,
      60,
      "Patient",
      "- _triage_level, _medical_history\n+ calculate_priority() : int\n+ append_medical_history()\n+ get_role_summary() : str",
      "#F8FAFC"
    );
    umlBox(
      cx - 72,
      branchY + 11,
      144,
      48,
      "MedicalStaff",
      "- _department_id : str\n+ department_id() : str",
      "#F8FAFC"
    );
    umlBox(
      MARGIN_LEFT + 324,
      branchY + 11,
      144,
      52,
      "Admin",
      "- __passcode_hash : str\n+ verify_passcode_hash()\n+ get_role_summary() : str",
      "#F8FAFC"
    );

    this.doc.save().strokeColor("#334155").lineWidth(0.8);
    this.doc.moveTo(MARGIN_LEFT + 72, branchY + 71).lineTo(MARGIN_LEFT + 72, branchY + 87).stroke();
    this.doc.moveTo(cx, branchY + 59).lineTo(cx, branchY + 73).stroke();
    this.doc.moveTo(cx - 56, branchY + 73).lineTo(cx + 66, branchY + 73).stroke();
    this.doc.moveTo(cx - 56, branchY + 73).lineTo(cx - 56, branchY + 87).stroke();
    this.doc.moveTo(cx + 66, branchY + 73).lineTo(cx + 66, branchY + 87).stroke();
    this.doc.restore();

    umlBox(
      MARGIN_LEFT,
      branchY + 87,
      150,
      62,
      "EmergencyPatient",
      "- _severity_score (1..5)\n- _emergency_code\n+ calculate_priority() -> 1\n+ get_role_summary() [override]",
      "#FEF2F2",
      "#B91C1C"
    );
    umlBox(
      MARGIN_LEFT + 162,
      branchY + 87,
      114,
      56,
      "Doctor",
      "- _specialty, _status\n+ is_available : bool\n+ get_role_summary()",
      "#ECFDF5",
      "#047857"
    );
    umlBox(
      MARGIN_LEFT + 284,
      branchY + 87,
      112,
      56,
      "Nurse",
      "- _shift, _assigned_ward\n+ get_role_summary()",
      "#ECFDF5",
      "#047857"
    );
    umlBox(
      MARGIN_LEFT + 404,
      branchY + 87,
      64,
      56,
      "Entities",
      "Department\nAppointment\nBedManager",
      "#FFFBEB",
      "#B45309"
    );

    this.doc.y = y0 + diagramH;
    this.doc.x = MARGIN_LEFT;
    this.caption("Figure 3.2: Object-Oriented Class Inheritance & Polymorphism Hierarchy (models.py)");
  }

  public drawExceptionDiagram(): void {
    const diagramH = 128;
    this.ensureSpace(diagramH + 24);
    const y0 = this.doc.y;
    const cx = MARGIN_LEFT + CONTENT_WIDTH / 2;

    const box = (x: number, y: number, w: number, h: number, label: string, fill: string, border: string) => {
      this.doc.save();
      this.doc.roundedRect(x, y, w, h, 3).fillAndStroke(fill, border);
      this.doc
        .font("Times-Bold")
        .fontSize(8)
        .fillColor("#111827")
        .text(label, x + 3, y + 5, { width: w - 6, align: "center" });
      this.doc.restore();
    };

    box(cx - 75, y0, 150, 19, "Python Built-in: Exception", "#E2E8F0", "#475569");
    this.doc.save().strokeColor("#475569").lineWidth(0.8).moveTo(cx, y0 + 19).lineTo(cx, y0 + 30).stroke().restore();
    box(cx - 96, y0 + 30, 192, 21, "HospitalError (Base Domain Exception)", "#FEE2E2", "#B91C1C");

    const row1Y = y0 + 64;
    const row2Y = y0 + 95;
    this.doc.save().strokeColor("#64748B").lineWidth(0.75);
    this.doc.moveTo(cx, y0 + 51).lineTo(cx, y0 + 57).stroke();
    this.doc.moveTo(MARGIN_LEFT + 74, y0 + 57).lineTo(MARGIN_LEFT + 394, y0 + 57).stroke();
    [74, 234, 394].forEach((ox) => {
      this.doc.moveTo(MARGIN_LEFT + ox, y0 + 57).lineTo(MARGIN_LEFT + ox, row1Y).stroke();
      this.doc.moveTo(MARGIN_LEFT + ox, row1Y + 19).lineTo(MARGIN_LEFT + ox, row2Y).stroke();
    });
    this.doc.restore();

    box(MARGIN_LEFT, row1Y, 148, 19, "DoubleBookingError", "#FFF1F2", "#DC2626");
    box(MARGIN_LEFT + 160, row1Y, 148, 19, "CapacityExceededError", "#FFF1F2", "#DC2626");
    box(MARGIN_LEFT + 320, row1Y, 148, 19, "InvalidTriageError", "#FFF1F2", "#DC2626");

    box(MARGIN_LEFT, row2Y, 148, 19, "PatientNotFoundError", "#FFF7ED", "#EA580C");
    box(MARGIN_LEFT + 160, row2Y, 148, 19, "ResourceUnavailableError", "#FFF7ED", "#EA580C");
    box(MARGIN_LEFT + 320, row2Y, 148, 19, "AuthenticationError", "#FFF7ED", "#EA580C");

    this.doc.y = y0 + diagramH;
    this.doc.x = MARGIN_LEFT;
    this.caption("Figure 3.3: Custom Domain Exception Hierarchy (hospital_system/exceptions.py)");
  }

  public drawFileProcessingDiagram(): void {
    const diagramH = 92;
    this.ensureSpace(diagramH + 24);
    const y0 = this.doc.y;

    const stage = (x: number, w: number, title: string, body: string, fill: string, stroke: string) => {
      this.doc.save();
      this.doc.roundedRect(x, y0, w, 78, 4).fillAndStroke(fill, stroke);
      this.doc.font("Times-Bold").fontSize(8.2).fillColor("#0F172A").text(title, x + 5, y0 + 7, { width: w - 10, align: "center" });
      this.doc.font("Times-Roman").fontSize(7.3).fillColor("#334155").text(body, x + 5, y0 + 22, { width: w - 10, align: "center", lineGap: 1.5 });
      this.doc.restore();
    };

    const arrowRight = (x1: number, x2: number) => {
      const ym = y0 + 39;
      this.doc.save().strokeColor("#475569").lineWidth(0.9);
      this.doc.moveTo(x1, ym).lineTo(x2, ym).stroke();
      this.doc.moveTo(x2 - 4, ym - 3).lineTo(x2, ym).lineTo(x2 - 4, ym + 3).stroke();
      this.doc.restore();
    };

    stage(MARGIN_LEFT, 102, "1. CSV Input Files", "8 Clinical & Appt CSVs\n(366,996 records)\nutf-8 / utf-8-sig", "#EFF6FF", "#2563EB");
    arrowRight(MARGIN_LEFT + 102, MARGIN_LEFT + 118);
    stage(MARGIN_LEFT + 118, 108, "2. DictReader & Hash", "csv.DictReader()\nSHA-256 Deduplication\nNumeric Sanitization", "#ECFDF5", "#059669");
    arrowRight(MARGIN_LEFT + 226, MARGIN_LEFT + 242);
    stage(MARGIN_LEFT + 242, 106, "3. Model Training", "L2 Logistic Regression\nMini-Batch & Naive Bayes\n80/20 Split Validation", "#FFF7ED", "#D97706");
    arrowRight(MARGIN_LEFT + 348, MARGIN_LEFT + 364);
    stage(MARGIN_LEFT + 364, 104, "4. JSON Artifacts", "json.dump(indent=2)\ntrained_model.json\ntrained_clinical_model.json", "#F5F3FF", "#7C3AED");

    this.doc.y = y0 + diagramH;
    this.doc.x = MARGIN_LEFT;
    this.caption("Figure 3.4: End-to-End CSV Ingestion, Deduplication, Training & JSON Export File Pipeline");
  }

  public finalize(): Promise<Buffer> {
    this.doc.end();
    return this.endPromise;
  }
}

async function generateTocPage(anchors: SectionAnchor[]): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocumentKit({
      size: "LETTER",
      margins: { top: 68, bottom: 68, left: 72, right: 72 },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc
      .font("Times-Roman")
      .fontSize(14)
      .fillColor("#000000")
      .text("Table of Contents", 72, 68, { width: 468, align: "center" });

    const tableTop = 104;
    const tableLeft = 66;
    const colWidths = [56, 260, 164];
    const rowH = 26;

    const drawRow = (cells: string[], y: number, isHeader: boolean) => {
      let x = tableLeft;
      cells.forEach((cell, idx) => {
        const w = colWidths[idx];
        doc.save().lineWidth(0.75).strokeColor("#000000").rect(x, y, w, rowH).stroke().restore();
        const align: "center" | "left" = isHeader ? "center" : idx === 0 || idx === 2 ? "center" : "left";
        doc
          .font("Times-Roman")
          .fontSize(12)
          .fillColor("#000000")
          .text(cell, x + 8, y + 7, {
            width: w - 16,
            align,
            lineBreak: false,
          });
        x += w;
      });
    };

    drawRow(["Sl. No.", "Title", "Page no."], tableTop, true);
    anchors.forEach((a, idx) => {
      drawRow([a.sl, a.title, String(a.pageNumber)], tableTop + rowH * (idx + 1), false);
    });

    doc.end();
  });
}

function readCodeLines(relPath: string, startLine = 1, endLine?: number): string[] {
  const full = path.join(ROOT_DIR, relPath);
  const lines = fs.readFileSync(full, "utf-8").split(/\r?\n/);
  const slice = lines.slice(startLine - 1, endLine ?? lines.length);
  return slice.map((l, idx) => `${String(startLine + idx).padStart(3, " ")} | ${l}`);
}

async function buildReport(): Promise<void> {
  const report = new ReportBuilder(5);

  // ===========================================================================
  // CHAPTER 1: INTRODUCTION
  // ===========================================================================
  report.startChapter("1", "Introduction", "1. INTRODUCTION", false);

  report.subheading("1.1 Overview of the System");
  report.paragraph(
    "Hospitals and outpatient polyclinics regularly face operational bottlenecks when patient arrivals exceed real-time consultation capacity. Manual paper registers and fragmented desktop spreadsheets frequently result in overlapping doctor appointments, unpredictable waiting hall congestion, and delayed recognition of critical emergency arrivals. The Hospital Appointment Management System (implemented as the Python Smart Hospital & Crowd Management core powering the LifePulse portal) addresses these gaps by combining structured Object-Oriented Programming (OOP), transactional SQLite3 persistence, CSV/JSON file processing, and disciplined custom exception handling."
  );
  report.paragraph(
    "Rather than treating appointment booking, queue dispatch, emergency triage, and bed management as isolated utilities, the project models the entire clinical facility as a cohesive set of domain objects coordinated by a central Hospital facade. Patients arriving at the outpatient counter or booking online through LifePulse are assigned validated triage ranks, issued priority queue tokens managed by a min-heap scheduler, and routed to less congested departments whenever utilization crosses safe operational thresholds."
  );

  report.subheading("1.2 Problem Statement");
  report.paragraph(
    "Traditional appointment tracking tools in clinics suffer from four recurring engineering shortcomings that directly affect patient safety and administrative reliability:"
  );
  report.bullets([
    {
      lead: "Appointment Slot Collisions",
      text: "Concurrent reception desks or web bookings can accidentally schedule two patients with the same physician at the same date and time slot if strict uniqueness constraints and programmatic guards are absent.",
    },
    {
      lead: "Unprioritized First-Come-First-Served Queues",
      text: "Purely FIFO waiting lines force high-risk emergency cases (such as acute chest pain or suspected stroke) to wait behind routine checkups unless a priority-aware queuing structure is enforced.",
    },
    {
      lead: "Lack of File-Driven Analytics",
      text: "Historical appointment logs and clinical disease records often remain unused in static CSV files instead of being cleaned, deduplicated, and converted into predictive JSON artifacts for staffing and no-show mitigation.",
    },
    {
      lead: "Fragile Error Handling",
      text: "Generic runtime crashes during invalid triage inputs, exhausted ICU beds, or database lock conflicts corrupt partial records if domain exceptions and atomic transaction rollbacks are not implemented.",
    },
  ]);

  report.subheading("1.3 Objectives of the Project");
  report.bullets([
    {
      text: "Design a modular Python architecture using Abstraction, Inheritance, Encapsulation, and Polymorphism to represent patients, emergency trauma arrivals, doctors, nurses, departments, and administrators.",
    },
    {
      text: "Prevent double-booked consultations through both SQLite composite UNIQUE constraints and an explicit DoubleBookingError guard before committing records.",
    },
    {
      text: "Implement a dynamic priority queue using Python's heapq min-heap alongside FIFO ordering for normal consultations so critical emergency cases preempt standard queues immediately.",
    },
    {
      text: "Build an automated file-processing pipeline that ingests multi-source CSV clinical and appointment files, performs UTF-8 normalization and SHA-256 deduplication, trains logistic regression models, and exports structured JSON artifacts.",
    },
    {
      text: "Guarantee system resilience through a dedicated HospitalError exception hierarchy, @contextmanager database rollback safety, and graceful fallback when optional scientific packages are unavailable.",
    },
  ]);

  report.subheading("1.4 Core Python Concepts Applied");
  report.bullets([
    {
      lead: "Object-Oriented Programming (OOP)",
      text: "Uses Python's abc module (ABC and @abstractmethod) to define non-instantiable contracts (Person and BaseDatasetIngestor). Concrete subclasses such as Patient, EmergencyPatient, Doctor, Nurse, and Admin inherit shared fields while overriding calculate_priority() and get_role_summary() for polymorphic dispatch. Sensitive fields such as _medical_history and __passcode_hash are encapsulated via @property getters and validated mutators.",
    },
    {
      lead: "File Processing",
      text: "Reads structured CSV datasets (appointments_f622eab3.csv and eight clinical datasets totaling 366,996 records) using context-managed with open(..., encoding='utf-8') and csv.DictReader streams. Parsed models and evaluation metrics are serialized deterministically into trained_model.json and trained_clinical_model.json using json.dump(..., indent=2), while persistent operational state is maintained inside SQLite .db files.",
    },
    {
      lead: "Exception Handling",
      text: "Implements a semantic exception tree rooted at HospitalError(Exception), comprising CapacityExceededError, DoubleBookingError, PatientNotFoundError, InvalidTriageError, ResourceUnavailableError, and AuthenticationError. Every database transaction wraps execution in try/except/finally blocks to guarantee conn.rollback() upon failure, and analytical modules guard optional imports (numpy, pandas, scikit-learn) with ImportError fallbacks.",
    },
  ]);

  report.subheading("1.5 Integration with the LifePulse Web Application");
  report.paragraph(
    "Alongside the standalone Streamlit operational dashboard (hospital_python/app.py), the domain logic, SQLite relational schema, and trained JSON clinical artifacts directly support the LifePulse Hospital Management website. Patients using LifePulse can browse real-time doctor availability by department, book conflict-free appointments, review hospital services, and consult an English voice-enabled AI Symptom & Triage Assistant trained on the unified clinical profiles produced by the Python pipeline—always advising patients to consult a qualified doctor for final diagnosis."
  );

  // ===========================================================================
  // CHAPTER 2: HARDWARE AND SOFTWARE REQUIREMENT
  // ===========================================================================
  report.startChapter("2", "Hardware and Software Requirement", "2. HARDWARE AND SOFTWARE REQUIREMENT");

  report.subheading("2.1 Hardware Requirements");
  report.paragraph(
    "Because the Python backend combines lightweight SQLite3 file storage, standard-library heap scheduling, and deterministic mini-batch logistic regression, it executes reliably on standard laboratory workstations as well as modern multi-core laptops."
  );
  report.table(
    ["Hardware Component", "Minimum Requirement", "Recommended Specification"],
    [
      ["Processor (CPU)", "Dual-Core x86_64 / ARM64 @ 1.8 GHz", "Quad-Core Intel Core i5 / Ryzen 5 or higher"],
      ["Memory (RAM)", "4 GB RAM", "8 GB – 16 GB RAM (for 366k+ clinical CSV batching)"],
      ["Storage Space", "500 MB free disk space", "2 GB SSD free space (DB, CSV datasets & JSON logs)"],
      ["Display Resolution", "1280 x 720 (HD)", "1920 x 1080 (Full HD) for multi-column charts"],
      ["Network & Audio", "Local loopback (localhost)", "Broadband + Microphone/Speakers for LifePulse voice AI"],
    ],
    [126, 154, 188],
    ["left", "left", "left"],
    9.1,
    3.2
  );

  report.subheading("2.2 Software Requirements");
  report.paragraph(
    "The codebase runs cross-platform across Linux, Windows, and macOS environments equipped with Python 3.10+ and Node.js 18+."
  );
  report.table(
    ["Software Layer", "Technology / Version", "Purpose in Project"],
    [
      ["Operating System", "Ubuntu Linux / Windows 11 / macOS", "Execution host for Python CLI, Streamlit & Node server"],
      ["Core Language", "Python 3.10 or higher", "OOP domain models, heapq scheduler, file I/O & unit tests"],
      ["Database Engine", "SQLite 3 (Python sqlite3 stdlib)", "11-table relational storage with foreign keys & UNIQUE guards"],
      ["Python Web Dashboard", "Streamlit >= 1.38.0", "Interactive 7-page hospital crowd & appointment interface"],
      ["Data & Analytics", "Pandas >= 2.2.0, NumPy >= 1.26.0", "Tabular aggregation, hourly forecasting & chart prep"],
      ["Machine Learning", "Scikit-Learn >= 1.5.0 (with fallback)", "Logistic Regression training for disruption & clinical risk"],
      ["Visualization", "Plotly >= 5.22.0, Matplotlib, Seaborn", "Utilization bar charts and peak-hour arrival line plots"],
      ["Portal Integration", "TypeScript, Express, React (Node 20+)", "LifePulse patient web portal, REST APIs & voice assistant"],
    ],
    [115, 165, 188],
    ["left", "left", "left"],
    9.0,
    3.0
  );

  report.subheading("2.3 Python Standard Library Modules Utilized");
  report.bullets([
    { lead: "abc (ABC, abstractmethod)", text: "Enforces strict interface contracts on Person and BaseDatasetIngestor." },
    { lead: "heapq & queue", text: "Implements O(log N) min-heap emergency prioritization combined with FIFO standard queue ordering." },
    { lead: "csv & json", text: "Streams multi-dataset CSV inputs with utf-8 / utf-8-sig handling and exports structured JSON prediction artifacts." },
    { lead: "sqlite3 & contextlib", text: "Provides transactional DB connections with automatic commit, rollback, and resource closure." },
    { lead: "hashlib & uuid", text: "Generates deterministic SHA-256 deduplication digests and collision-free patient, token, and appointment IDs." },
    { lead: "unittest & tempfile", text: "Executes isolated automated regression tests against ephemeral SQLite databases." },
  ]);

  report.subheading("2.4 Functional and Non-Functional Requirements");
  report.paragraph(
    "To verify production readiness prior to deployment, the system satisfies clear functional guarantees—conflict-free appointment booking, automatic emergency triage override, department crowd alerts, and CSV/JSON model updates—alongside non-functional attributes including sub-second SQLite lookup latency, ACID transaction rollback integrity, clean UTF-8 file handling, and zero-crash fallback when optional machine-learning libraries are absent."
  );

  // ===========================================================================
  // CHAPTER 3: DESIGN
  // ===========================================================================
  report.startChapter("3", "Design", "3. DESIGN");

  report.subheading("3.1 System Architecture");
  report.paragraph(
    "The software follows a four-tier modular architecture separating presentation, coordination managers, object-oriented domain entities, and persistent file/database storage. This decoupling ensures that operational rules—such as emergency preemption and double-booking prevention—remain consistent across the Streamlit dashboard, unit tests, and the LifePulse portal."
  );
  report.drawArchitectureDiagram();

  report.subheading("3.2 Object-Oriented Design and Class Hierarchy");
  report.paragraph(
    "In hospital_system/models.py, the inheritance tree is anchored by the abstract base class Person. Declaring @abstractmethod get_role_summary() causes Python to raise a TypeError if any caller attempts to instantiate Person directly. Subclasses Patient, MedicalStaff (leading to Doctor and Nurse), and Admin reuse common attributes while customizing priority and summary behaviors."
  );
  report.drawClassDiagram();

  report.subheading("3.3 Mapping of OOP Concepts to Implementation");
  report.table(
    ["OOP Pillar", "Python Mechanism", "Implementation Target", "Functional Benefit"],
    [
      [
        "Abstraction",
        "ABC + @abstractmethod",
        "Person, BaseDatasetIngestor",
        "Prevents incomplete base instantiation; enforces get_role_summary() and load_and_summarize() contracts.",
      ],
      [
        "Inheritance",
        "Class hierarchy + super()",
        "Patient(Person), EmergencyPatient(Patient), Doctor(MedicalStaff)",
        "Eliminates duplicate ID/name/phone boilerplate while specializing triage and shift attributes.",
      ],
      [
        "Encapsulation",
        "_protected, __private, @property",
        "Patient._medical_history, Admin.__passcode_hash, DatabaseManager._db_path",
        "Protects sensitive credentials and enforces age/triage validation before mutation.",
      ],
      [
        "Polymorphism",
        "Method overriding",
        "calculate_priority(), get_role_summary(), ingestors",
        "QueueManager processes Patient and EmergencyPatient identically while dispatching rank 1 vs rank 3.",
      ],
    ],
    [78, 108, 128, 154],
    ["left", "left", "left", "left"],
    9.0,
    3.5
  );

  report.subheading("3.4 Custom Exception Handling Design");
  report.paragraph(
    "To prevent low-level sqlite3 or Python runtime errors from leaking directly into the UI, hospital_system/exceptions.py defines a clean exception hierarchy rooted at HospitalError. Callers in app.py and managers.py catch targeted domain exceptions to guide user recovery—such as suggesting a less congested department when CapacityExceededError triggers."
  );
  report.drawExceptionDiagram();

  report.paragraph(
    "DatabaseManager.connection() leverages Python's @contextmanager decorator to guarantee ACID-safe transactions: successful blocks call conn.commit(), raised exceptions trigger conn.rollback() before re-raising, and the finally clause closes the connection. Optional analytics libraries (numpy, pandas, scikit-learn) are guarded with try/except ImportError blocks for zero-crash fallback to pure Python."
  );

  report.subheading("3.5 File Processing Pipeline and Relational Schema");
  report.paragraph(
    "File processing operates through two coordinated layers: batch CSV/JSON machine-learning ingestion (ml_trainer.py and clinical_trainer.py) and persistent SQLite3 database files (database.py). Eight clinical and appointment CSV files are read via context-managed csv.DictReader loops, deduplicated using SHA-256 digests, and serialized via json.dump()."
  );
  report.drawFileProcessingDiagram();

  report.table(
    ["SQLite Table Name", "Primary Key", "Key Columns & Constraints", "Operational Responsibility"],
    [
      ["Patients", "patient_id", "triage_level CHECK(Emergency/Urgent/Normal), age 0..130", "Stores registered patient profiles & check-in/out times"],
      ["Departments", "department_id", "name UNIQUE, max_capacity > 0, clinical_group", "Tracks floor capacity limits for crowd calculation"],
      ["Doctors", "doctor_id", "status CHECK(...), FK(department_id)", "Manages doctor specialty, consult duration & availability"],
      ["Nurses", "nurse_id", "shift CHECK(Morning/Evening/Night), assigned_ward", "Tracks nursing ward coverage across shifts"],
      ["Appointments", "appointment_id", "UNIQUE(doctor_id, appointment_date, time_slot, status)", "Enforces conflict-free scheduled consultations"],
      ["QueueTokens", "token_id", "priority_rank IN (1,2,3), issued_at, estimated_wait", "Drives real-time priority token dispatch"],
      ["EmergencyRecords", "emergency_id", "severity_score 1..5, emergency_code, stage", "Audits critical trauma alerts and treatment stages"],
      ["Beds", "bed_id", "ward_type (ICU/Emergency Bay/...), status, equipment", "Tracks ICU, emergency bay, and ward occupancy"],
      ["StaffSchedules", "schedule_id", "staff_role, shift_date, start_time, end_time", "Stores daily shift rosters for doctors and nurses"],
      ["PatientVisits", "visit_id", "wait_minutes, consult_minutes, outcome", "Maintains completed visit outcomes for analytics"],
      ["CrowdStatistics", "stat_id (Auto)", "recorded_hour 0..23, crowd_level (Low/Mod/High)", "Feeds hourly arrival forecasting in CrowdPredictor"],
    ],
    [96, 72, 168, 132],
    ["left", "left", "left", "left"],
    8.4,
    2.8
  );

  // ===========================================================================
  // CHAPTER 4: SOURCE CODE
  // ===========================================================================
  report.startChapter("4", "Source code", "4. SOURCE CODE");

  report.paragraph(
    "This chapter documents key modules from the hospital_python package illustrating custom exceptions, OOP class design, safe SQLite file persistence, priority queue and double-booking control, CSV/JSON file processing, and automated unit verification."
  );

  report.subheading("4.1 Custom Domain Exceptions (hospital_system/exceptions.py)");
  report.codeBlock(
    "Listing 4.1: Custom Exception Hierarchy — hospital_system/exceptions.py",
    readCodeLines("hospital_python/hospital_system/exceptions.py", 1, 30)
  );

  report.subheading("4.2 OOP Domain Models (hospital_system/models.py)");
  report.codeBlock(
    "Listing 4.2a: Abstract Person, Patient & EmergencyPatient — models.py (Lines 1–101)",
    readCodeLines("hospital_python/hospital_system/models.py", 1, 101)
  );
  report.codeBlock(
    "Listing 4.2b: Polymorphic EmergencyPatient, Department & Admin — models.py",
    [
      ...readCodeLines("hospital_python/hospital_system/models.py", 102, 155),
      "    | ... (MedicalStaff & Nurse classes omitted for brevity)",
      ...readCodeLines("hospital_python/hospital_system/models.py", 218, 282),
    ]
  );

  report.subheading("4.3 Relational Schema & Safe Database Context Manager (database.py)");
  report.codeBlock(
    "Listing 4.3: Appointments/QueueTokens Schema & Rollback Context Manager — database.py",
    [
      ...readCodeLines("hospital_python/hospital_system/database.py", 54, 86),
      "    | ... (Remaining 9 relational table definitions)",
      ...readCodeLines("hospital_python/hospital_system/database.py", 152, 180),
    ]
  );

  report.subheading("4.4 Priority Queue, Double-Booking Guard & Hospital Facade (managers.py)");
  report.codeBlock(
    "Listing 4.4a: QueueManager (Min-Heap & FIFO Dispatch) — managers.py (Lines 41–151)",
    readCodeLines("hospital_python/hospital_system/managers.py", 41, 151)
  );
  report.codeBlock(
    "Listing 4.4b: Hospital Facade (Capacity & DoubleBooking Guards) — managers.py (Lines 278–393)",
    readCodeLines("hospital_python/hospital_system/managers.py", 278, 393)
  );

  report.subheading("4.5 File Processing: CSV Ingestion & JSON Serialization (ml_trainer.py & clinical_trainer.py)");
  report.codeBlock(
    "Listing 4.5a: CSV DictReader & JSON Artifact Serialization — ml_trainer.py",
    [
      ...readCodeLines("hospital_python/hospital_system/ml_trainer.py", 39, 64),
      "    | ... (Feature engineering & L2 Logistic Regression training)",
      ...readCodeLines("hospital_python/hospital_system/ml_trainer.py", 329, 360),
    ]
  );
  report.codeBlock(
    "Listing 4.5b: Abstract BaseDatasetIngestor & MultiDatasetClinicalModel — clinical_trainer.py",
    [
      ...readCodeLines("hospital_python/hospital_system/clinical_trainer.py", 238, 290),
      "    | ... (8 polymorphic dataset ingestors)",
      ...readCodeLines("hospital_python/hospital_system/clinical_trainer.py", 1017, 1066),
    ]
  );

  report.subheading("4.6 Automated Verification Suite (tests/test_hospital.py)");
  report.codeBlock(
    "Listing 4.6: Unit Tests Validating OOP, Exceptions, Queues & CSV Training — test_hospital.py",
    readCodeLines("hospital_python/tests/test_hospital.py", 20, 119)
  );

  // ===========================================================================
  // CHAPTER 5: RESULTS
  // ===========================================================================
  report.startChapter("5", "Results", "5. RESULTS");

  report.subheading("5.1 Automated Unit Testing Outcomes");
  report.paragraph(
    "All seven automated test suites in hospital_python/tests/test_hospital.py were executed against an isolated temporary SQLite database via Python's unittest runner. Every test passed cleanly in 16.989 seconds, verifying abstract class enforcement, polymorphic triage prioritization, strict double-booking prevention, department capacity limits, and end-to-end CSV-to-JSON model training."
  );

  report.codeBlock(
    "Execution Log 5.1: PYTHONPATH=hospital_python python3 -m unittest discover -s hospital_python/tests -v",
    [
      "test_abstraction_and_polymorphism (test_hospital.TestSmartHospitalSystem) ... ok",
      "test_capacity_enforcement_and_predictor (test_hospital.TestSmartHospitalSystem) ... ok",
      "test_csv_model_training (test_hospital.TestSmartHospitalSystem) ... ok",
      "test_double_booking_prevented (test_hospital.TestSmartHospitalSystem) ... ok",
      "test_emergency_priority_jumps_normal_queue (test_hospital.TestSmartHospitalSystem) ... ok",
      "test_encapsulation_and_validation (test_hospital.TestSmartHospitalSystem) ... ok",
      "test_multi_dataset_clinical_model_training (test_hospital.TestSmartHospitalSystem) ... ok",
      "----------------------------------------------------------------------",
      "Ran 7 tests in 16.989s",
      "",
      "OK",
    ]
  );

  report.table(
    ["Test Method (test_hospital.py)", "Core Concept Validated", "Observed System Behavior", "Result"],
    [
      ["test_abstraction_and_polymorphism", "ABC + Method Overriding", "Person() raises TypeError; EmergencyPatient priority = 1 vs Normal = 3", "PASS"],
      ["test_encapsulation_and_validation", "Encapsulation + InvalidTriageError", "Invalid triage rejected; append_medical_history safely updates _medical_history", "PASS"],
      ["test_emergency_priority_jumps_normal_queue", "heapq Min-Heap Priority Queue", "Late-arriving Emergency patient PAT-101 dispatched ahead of PAT-100", "PASS"],
      ["test_double_booking_prevented", "SQLite Guard + DoubleBookingError", "1st slot returns APT-ID; identical doctor/date/slot raises DoubleBookingError", "PASS"],
      ["test_capacity_enforcement_and_predictor", "CapacityExceededError + Forecasting", "Exceeding DEPT-ORT max_capacity=1 blocked; hourly arrivals forecast returned", "PASS"],
      ["test_csv_model_training", "CSV & JSON File Processing", "Ingests 200 rows from appointments_f622eab3.csv; computes weights & bands", "PASS"],
      ["test_multi_dataset_clinical_model_training", "Polymorphic Multi-CSV Pipeline", "Trains all 8 datasets totaling 366,996 records and >100 unique diseases", "PASS"],
    ],
    [164, 96, 166, 42],
    ["left", "left", "left", "center"],
    8.0,
    3.0
  );

  report.subheading("5.2 File Processing & Appointment Disruption Model Results");
  report.paragraph(
    "Running ml_trainer.py on public/assets/aistudio/appointments_f622eab3.csv processes 200 historical appointments (51 Scheduled, 52 No-show, 51 Cancelled, 46 Completed) across 10 doctors (D001–D010). Using an 80/20 deterministic split on supervised records (119 train, 30 test) and L2-regularized Logistic Regression, the serialized trained_model.json artifact achieved 70.0% accuracy, 70.4% precision, 95.0% recall, and an 80.8% F1-score in flagging attendance disruptions."
  );
  report.table(
    ["Visit Category / Metric", "Observed Count / Value", "Disruption Share / Performance Note"],
    [
      ["Dataset Scope (appointments_f622eab3.csv)", "200 records (149 supervised)", "46 Completed, 52 No-show, 51 Cancelled, 51 Scheduled"],
      ["Classification Metrics (Test Holdout n=30)", "Acc: 70.0% | F1: 80.8%", "Precision: 70.4%, Recall: 95.0% (TP=19, FP=8, TN=2, FN=1)"],
      ["Peak Crowd Hour Identified", "15:00 (28 appointments)", "Flagged as 'High' crowd band; remaining hours Moderate (15–21 appts)"],
      ["Emergency / Consultation Visits", "29 Emergency | 43 Consult", "Disruption rates: 62.1% (Emergency), 60.5% (Consultation)"],
      ["Therapy / Checkup / Follow-up Visits", "42 Therapy | 45 Checkup | 41 Follow-up", "Disruption rates: 59.5% (Therapy), 40.0% (Checkup), 39.0% (Follow-up)"],
    ],
    [158, 145, 165],
    ["left", "left", "left"],
    9.0,
    3.2
  );

  report.subheading("5.3 Multi-Dataset Clinical Pipeline Summary (366,996 Records)");
  report.paragraph(
    "The polymorphic BaseDatasetIngestor pipeline in clinical_trainer.py unified eight heterogeneous medical CSV files into trained_clinical_model.json, supporting LifePulse's symptom triage and specialist routing:"
  );
  report.table(
    ["Dataset Key", "Records Processed", "Classifier Target", "Engine & Accuracy"],
    [
      ["disease_symptom_profiles", "300 (deduplicated, 116 diseases)", "risk_classifier (Outcome)", "Python L2 Logistic — 70.3%"],
      ["mental_health_triage", "500", "severity_classifier (Crisis >=8)", "Python L2 Logistic — 92.0%"],
      ["eye_cancer_oncology", "5,000", "staging_urgency_classifier", "Python L2 Logistic — 100.0%"],
      ["appointment_crowd", "200", "Hourly slot congestion bands", "Empirical Counter Aggregation"],
      ["cancer_diagnostics", "569", "malignancy_classifier (M vs B)", "Python L2 Logistic — 93.7%"],
      ["brain_stroke_risk", "4,981", "stroke_classifier", "Python L2 Logistic — 95.0%"],
      ["diabetes_clinical", "101,766", "readmission_classifier", "Python MiniBatch L2 — 60.2%"],
      ["heart_disease_indicators", "253,680", "cardiac_classifier", "Python MiniBatch L2 — 90.5%"],
      ["TOTAL UNIFIED RECORDS", "366,996 records across 8 datasets", "Multi-domain Clinical & Queue AI", "Verified in unit tests (PASS)"],
    ],
    [126, 116, 114, 112],
    ["left", "left", "left", "left"],
    8.4,
    2.6
  );

  report.subheading("5.4 Conclusion");
  report.paragraph(
    "The Hospital Appointment Management System demonstrates how clean Object-Oriented Python design, disciplined exception hierarchies, and structured CSV/JSON/SQLite file processing combine to solve practical clinical scheduling and emergency triage challenges. Wrapping operational workflows in explicit guards (DoubleBookingError, CapacityExceededError, InvalidTriageError) and transactional SQLite rollbacks prevents silent data corruption while powering both the Streamlit command center and the LifePulse patient portal."
  );

  report.subheading("5.5 Future Enhancements");
  report.bullets([
    {
      lead: "HL7 / FHIR Interoperability",
      text: "Export patient triage summaries and scheduled appointments in standardized HL7 FHIR JSON bundles for seamless integration with external hospital electronic health record (EHR) systems.",
    },
    {
      lead: "Real-Time Waiting-Room Telemetry",
      text: "Broadcast live QueueManager token updates over WebSockets to wall-mounted outpatient clinic display boards and patient mobile notifications.",
    },
    {
      lead: "Proactive No-Show Mitigation",
      text: "Trigger automated SMS and email confirmation reminders for appointments flagged as High disruption risk by trained_model.json.",
    },
    {
      lead: "Multi-Campus Cloud Synchronization",
      text: "Replicate local SQLite clinical records and crowd statistics to encrypted cloud storage for regional multi-branch doctor availability balancing.",
    },
  ]);

  // ===========================================================================
  // CHAPTER 6: REFERENCES
  // ===========================================================================
  report.startChapter("6", "References", "REFERENCES");

  report.referencesList([
    {
      num: "[1]",
      text: "Python Software Foundation, \"Python 3.12 Standard Library Documentation: abc, sqlite3, csv, json, heapq, contextlib, and unittest,\" https://docs.python.org/3/library/, 2025.",
    },
    {
      num: "[2]",
      text: "Mark Lutz, \"Learning Python: Powerful Object-Oriented Programming,\" 5th Edition, O'Reilly Media, Sebastopol, CA.",
    },
    {
      num: "[3]",
      text: "Dusty Phillips, \"Python Object-Oriented Programming: Build robust and maintainable object-oriented Python applications and libraries,\" 4th Edition, Packt Publishing.",
    },
    {
      num: "[4]",
      text: "SQLite Consortium, \"SQLite Relational Database Engine: Transactional SQL, Foreign Key Support, and UNIQUE Constraints,\" https://www.sqlite.org/docs.html, 2025.",
    },
    {
      num: "[5]",
      text: "Streamlit Inc., \"Streamlit Operational Dashboard Framework Documentation,\" https://docs.streamlit.io/, 2025.",
    },
    {
      num: "[6]",
      text: "Fabian Pedregosa et al., \"Scikit-learn: Machine Learning in Python (LogisticRegression & Metrics),\" Journal of Machine Learning Research, vol. 12, pp. 2825–2830.",
    },
    {
      num: "[7]",
      text: "Wes McKinney, \"Python for Data Analysis: Data Wrangling with pandas, NumPy, and Jupyter,\" 3rd Edition, O'Reilly Media.",
    },
    {
      num: "[8]",
      text: "B.M.S. College of Engineering, \"Advanced Python Programming Laboratory & Mini Project Guidelines,\" Department of Artificial Intelligence and Data Science, Bengaluru.",
    },
  ]);

  const bodyPdfBytes = await report.finalize();
  const tocPdfBytes = await generateTocPage(report.anchors);

  const templateDoc = await PDFDocument.load(fs.readFileSync(TEMPLATE_PDF_PATH));
  const tocDoc = await PDFDocument.load(tocPdfBytes);
  const bodyDoc = await PDFDocument.load(bodyPdfBytes);

  const mergedDoc = await PDFDocument.create();
  const timesFont = await mergedDoc.embedFont(StandardFonts.TimesRoman);

  // Copy Pages 1, 2, 3 untouched verbatim from APP_MINI_PROJECT_Report_Format_a0f63b25.pdf
  const frontPages = await mergedDoc.copyPages(templateDoc, [0, 1, 2]);
  frontPages.forEach((p) => mergedDoc.addPage(p));

  // Copy generated Page 4 (Table of Contents)
  const [tocPage] = await mergedDoc.copyPages(tocDoc, [0]);
  mergedDoc.addPage(tocPage);

  // Copy generated Body Pages (5..N)
  const bodyIndices = bodyDoc.getPageIndices();
  const bodyPages = await mergedDoc.copyPages(bodyDoc, bodyIndices);
  bodyPages.forEach((p) => mergedDoc.addPage(p));

  // Stamp clean centered page numbers on Pages 4..N via pdf-lib (leaving Pages 1..3 completely untouched)
  const allPages = mergedDoc.getPages();
  for (let i = 3; i < allPages.length; i++) {
    const page = allPages[i];
    const label = String(i + 1);
    const textWidth = timesFont.widthOfTextAtSize(label, 10);
    page.drawText(label, {
      x: (PAGE_WIDTH - textWidth) / 2,
      y: 34,
      size: 10,
      font: timesFont,
      color: rgb(0.22, 0.25, 0.32),
    });
  }

  const finalBytes = await mergedDoc.save();
  for (const outPath of OUTPUT_PATHS) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, finalBytes);
  }

  console.log("Generated PDF successfully!");
  console.log("Total Pages:", mergedDoc.getPageCount());
  console.log("TOC Anchors:", JSON.stringify(report.anchors, null, 2));
}

buildReport().catch((err) => {
  console.error("Failed to generate report:", err);
  process.exit(1);
});

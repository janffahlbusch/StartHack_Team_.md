# Clara frontend

Run `npm install` and `npm run dev` from the repository root. The root
`.env.local` holds `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the public
read-only key), and optionally `VITE_TODAY`. Use the same variables for the
static deployment. The build output is `dist`.

The frontend calls `evaluateVisit()` from `src/engine/` in the browser. It
loads the latest compatible rulebook with the shared Supabase loader, which
checks the rulebook schema, version and hash. An unavailable rulebook leaves
the consultation without a verdict and offers a retry. Consultation facts and
confirmed dose entries are kept in memory. Only rulebook data is fetched.

- `src/domain/payload.ts` converts UI values and dose entries to the shared
  `CounterInput` contract. Unknown facts stay unknown, and an imprecise date
  stays imprecise.
- `src/api/engine.ts` connects the rulebook loader and evaluator to the
  question flow. The Data drawer shows the input and evaluation.
- `src/components/Outcome.tsx` renders recommendation, pharmacy permission,
  insurance, doctor-needed status, calculation and source passages.
- `src/demo/presets.ts` provides fictional consultations for the live demo.
  The booklet reader still uses an explicitly selected sample.

## Consultation QR integration

`src/api/consultationQr.ts` is the integration point for the QR service. The
two adapters currently return `null`, which the UI reports as unavailable.

- The scanner reads the live camera continuously (`createQrReader`, native
  `BarcodeDetector` where available, jsQR otherwise) and imports the first
  code it sees; there is no scan button.
- `importConsultationQr(text, signal)` receives the scanned QR text and returns a validated `ConsultationRequest`. The frontend evaluates
  it locally with the existing rulebook and opens the recommendations directly.
  The request supplies the pharmacy canton and consultation date for the result.
- `createConsultationQr(request, signal)` receives the completed request and
  returns a QR image blob. The completion card displays the image above the
  New Patient button.

The camera requires HTTPS or localhost and browser permission. Closing the
scanner releases the camera. The prototype keeps frames and consultations in
memory and the unconnected adapters make no network requests.

## Source reader

The card footer groups citations by document. The reader opens a cited PDF page
and highlights the rulebook's rectangles, or a uniquely matching quotation
when the rulebook only supplies a page and a quote. Spreadsheet citations show
the quotation and workbook row. A PDF edition without a preview URL retains
its quote and official link.

The configured development, preview, and Vercel routes fetch three public BAG
PDFs. The browser verifies that those bytes match the cited editions before
displaying them. The organizer data pack stays local. For new editions, publish
`pdf_url` and `locator.rects` using the source contract in `FORMATS.md`.

## Vaccine information

When the published rulebook contains vaccine information, the reader uses the
engine's `info` result and the rulebook's German and French messages. Sources
open in the same reader as verdict citations. Product names are listed
alphabetically for reference. With an older rulebook, the information panel
shows the existing general overview.

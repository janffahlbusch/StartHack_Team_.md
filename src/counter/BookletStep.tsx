import { useEffect, useMemo, useState } from "react";
import { readBooklet, type ReaderBackend, type ReadResult } from "../reader";

// Step 1: photos in, unconfirmed entries out. Images stay in memory (object URLs) and are
// released when this step unmounts or "New person" resets the session.
export function BookletStep({ onRead, onSkip }: { onRead: (result: ReadResult) => void; onSkip: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [backend, setBackend] = useState<ReaderBackend>("paddle");
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  async function read() {
    setError(null);
    setStage("Starting…");
    try {
      const result = await readBooklet(files, { backend, includeRowPreviews: true, onProgress: setStage });
      onRead(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reading failed");
    } finally {
      setStage(null);
    }
  }

  const busy = stage !== null;
  return (
    <section className="card">
      <h2>1 · Vaccination booklet</h2>
      <p className="muted">Photos are read on this device. Nothing is uploaded or stored.</p>
      <div className="row">
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          onChange={(e) => setFiles([...(e.target.files ?? [])].sort((a, b) => a.name.localeCompare(b.name)))}
        />
        <label>
          Reader{" "}
          <select value={backend} disabled={busy} onChange={(e) => setBackend(e.target.value as ReaderBackend)}>
            <option value="paddle">PaddleOCR (in browser)</option>
            <option value="tesseract">Tesseract (in browser)</option>
            <option value="ollama">Ollama glm-ocr (local)</option>
            <option value="webgpu">WebGPU VLM (in browser)</option>
            <option value="auto">Auto</option>
          </select>
        </label>
      </div>
      {files.length > 0 && (
        <div className="thumbs">
          {urls.map((u, i) => (
            <figure key={u}>
              <img src={u} alt={`Booklet photo ${i + 1}`} />
              <figcaption>{files[i].name}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="row">
        <button className="primary" disabled={!files.length || busy} onClick={read}>
          {busy ? "Reading…" : `Read ${files.length || ""} photo${files.length === 1 ? "" : "s"}`}
        </button>
        <button disabled={busy} onClick={onSkip}>No booklet / enter manually</button>
        {busy && <span className="muted">{stage}</span>}
      </div>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

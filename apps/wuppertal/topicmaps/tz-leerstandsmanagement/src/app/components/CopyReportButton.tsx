import { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faCopy } from "@fortawesome/free-solid-svg-icons";

const FEEDBACK_MS = 2500;

const LABELS = {
  idle: "Fehlerdetails kopieren",
  copied: "Kopiert",
  failed: "Kopieren nicht möglich",
};

// navigator.clipboard needs a secure context and is missing in some in-app
// browsers; the old textarea way still works there
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}

export const CopyReportButton = ({ report }: { report: string }) => {
  const [result, setResult] = useState<"copied" | "failed">();

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [result]);

  const copy = async () => {
    const ok = await copyText(report);
    if (!ok) console.info("[LEERSTAND] error report\n" + report);
    setResult(ok ? "copied" : "failed");
  };

  return (
    <div className="ls-report">
      <button
        type="button"
        className="ls-report-btn"
        onClick={copy}
        aria-live="polite"
      >
        <FontAwesomeIcon icon={result === "copied" ? faCheck : faCopy} />
        {LABELS[result ?? "idle"]}
      </button>
    </div>
  );
};

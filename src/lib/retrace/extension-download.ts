export function downloadExtension() {
  fetch("/retrace-extension.zip")
    .then((r) => { if (!r.ok) throw new Error(`Download failed: ${r.status}`); return r.blob(); })
    .then((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "retrace-extension.zip"; a.click(); URL.revokeObjectURL(a.href); })
    .catch((e: Error) => alert(e.message));
}

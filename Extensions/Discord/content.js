const PUMP_INTERVAL_MS = 2500;

function pump() {
  if (document.visibilityState !== "visible") return;
  try {
    chrome.runtime.sendMessage({ type: "pump" }, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // Extension context can be invalidated when the extension reloads.
  }
}

pump();
setInterval(pump, PUMP_INTERVAL_MS);
document.addEventListener("visibilitychange", pump);

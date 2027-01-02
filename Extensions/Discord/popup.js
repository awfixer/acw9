const statusEl = document.getElementById("status");
const detailsEl = document.getElementById("details");

function link(text, href) {
  const a = document.createElement("a");
  a.className = "button";
  a.href = href;
  a.target = "_blank";
  a.rel = "noreferrer";
  a.textContent = text;
  return a;
}

async function refresh() {
  const status = await chrome.runtime.sendMessage({ type: "status" });
  if (!status) return;

  const lines = [];
  lines.push(status.connected ? "ACW companion: connected" : "ACW companion: not connected");
  if (status.discordUserId) lines.push(`Discord ID: ${status.discordUserId}`);
  if (status.grantedScopes) lines.push(`Scopes: ${status.grantedScopes}`);
  lines.push(
    status.discordTokenCaptured
      ? "Discord browser session: captured"
      : "Discord browser session: not captured yet (open/reload Discord in Chrome)",
  );

  const companion = status.companionStatus;
  if (companion) {
    if (companion.state === "running") lines.push("Running purge…");
    else if (companion.state === "completed") lines.push("Last purge completed.");
    else if (companion.error) lines.push(`Error: ${companion.error}`);
  }

  statusEl.textContent = lines.join("\n");
  statusEl.style.whiteSpace = "pre-wrap";

  detailsEl.replaceChildren();

  if (companion && companion.error) {
    const p = document.createElement("p");
    p.textContent = "Resolution:";
    detailsEl.append(p);
    if (companion.resolutionUrl) {
      detailsEl.append(link("Open resolution page", companion.resolutionUrl));
    }
  }

  if (!status.connected) {
    detailsEl.append(
      link("Open ACW companion setup", "https://install.acw.rest/companion"),
    );
  }
}

document.getElementById("connect").addEventListener("click", async () => {
  const url = `https://install.acw.rest/companion?extension_id=${encodeURIComponent(chrome.runtime.id)}`;
  await chrome.tabs.create({ url });
});

document.getElementById("reload").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "reload-discord" });
  setTimeout(refresh, 1200);
});

document.getElementById("disconnect").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "disconnect" });
  await refresh();
});

refresh();
setInterval(refresh, 2000);

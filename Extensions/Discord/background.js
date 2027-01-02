const INSTALL_ORIGIN = "https://install.acw.rest";

let pumping = false;

function setStatus(patch) {
  return chrome.storage.local.set({ companionStatus: patch });
}

chrome.runtime.onInstalled.addListener(() => {
  setStatus({ state: "installed" });
});

chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    const headers = details.requestHeaders || [];
    for (const header of headers) {
      if (header.name.toLowerCase() !== "authorization" || !header.value) continue;
      const value = header.value.trim();
      if (/^(Bot|Bearer)\s/i.test(value) || value.length < 20) continue;
      chrome.storage.session.set({ discordToken: value, discordTokenAt: Date.now() });
      return;
    }
  },
  { urls: ["https://discord.com/api/*"] },
  ["requestHeaders", "extraHeaders"],
);

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  if (sender.origin !== INSTALL_ORIGIN) return;
  if (!message || message.type !== "acw-companion-connect") return;
  if (typeof message.companionToken !== "string" || !message.companionToken) {
    sendResponse({ ok: false, error: "missing_token" });
    return;
  }
  chrome.storage.local.set(
    {
      companionToken: message.companionToken,
      discordUserId: String(message.discordUserId || ""),
      grantedScopes: String(message.scopes || ""),
      connectedAt: Date.now(),
      companionStatus: { state: "connected" },
    },
    () => sendResponse({ ok: true }),
  );
  return true;
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return;
  if (message.type === "status") {
    getStatus().then(sendResponse);
    return true;
  }
  if (message.type === "pump") {
    pollAndRun().then(() => getStatus()).then(sendResponse);
    return true;
  }
  if (message.type === "disconnect") {
    disconnect().then(sendResponse);
    return true;
  }
  if (message.type === "reload-discord") {
    reloadDiscord().then(sendResponse);
    return true;
  }
});

async function getStatus() {
  const local = await chrome.storage.local.get([
    "companionToken",
    "discordUserId",
    "grantedScopes",
    "connectedAt",
    "companionStatus",
  ]);
  const session = await chrome.storage.session.get(["discordToken", "discordTokenAt"]);
  return {
    connected: Boolean(local.companionToken),
    discordUserId: local.discordUserId || null,
    grantedScopes: local.grantedScopes || null,
    connectedAt: local.connectedAt || null,
    discordTokenCaptured: Boolean(session.discordToken),
    discordTokenAt: session.discordTokenAt || null,
    companionStatus: local.companionStatus || null,
  };
}

async function disconnect() {
  const { companionToken } = await chrome.storage.local.get(["companionToken"]);
  if (companionToken) {
    try {
      await fetch(`${INSTALL_ORIGIN}/companion/disconnect`, {
        method: "POST",
        headers: { authorization: `Bearer ${companionToken}`, accept: "application/json" },
      });
    } catch {
      // Local disconnect still clears the token even if the server is unreachable.
    }
  }
  await chrome.storage.local.remove([
    "companionToken",
    "discordUserId",
    "grantedScopes",
    "connectedAt",
    "companionStatus",
  ]);
  return { ok: true };
}

async function reloadDiscord() {
  const tabs = await chrome.tabs.query({ url: "https://discord.com/*" });
  if (tabs.length > 0) {
    await chrome.tabs.reload(tabs[0].id);
    return { ok: true };
  }
  await chrome.tabs.create({ url: "https://discord.com/channels/@me" });
  return { ok: true, opened: true };
}

async function completeJob(jobId, payload) {
  const { companionToken } = await chrome.storage.local.get(["companionToken"]);
  if (!companionToken) return;
  try {
    await fetch(`${INSTALL_ORIGIN}/companion/jobs/${encodeURIComponent(jobId)}/complete`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${companionToken}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // The job will expire if completion cannot be reported.
  }
}

async function pollAndRun() {
  if (pumping) return;
  pumping = true;

  try {
    const { companionToken } = await chrome.storage.local.get(["companionToken"]);
    if (!companionToken) return;

    const response = await fetch(`${INSTALL_ORIGIN}/companion/jobs/claim`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${companionToken}`,
        accept: "application/json",
      },
    });

    if (response.status === 401 || response.status === 403) {
      let body = {};
      try {
        body = await response.json();
      } catch {
        // ignore
      }
      const resolution =
        body.resolution_url || `${INSTALL_ORIGIN}/companion`;
      if (response.status === 401 || body.error === "acw_link_required") {
        await chrome.storage.local.remove([
          "companionToken",
          "discordUserId",
          "grantedScopes",
          "connectedAt",
        ]);
      }
      await setStatus({
        state: response.status === 401 ? "auth_required" : "setup_required",
        error: body.message || body.error || `Companion authorization failed (HTTP ${response.status}).`,
        resolutionUrl: resolution,
      });
      return;
    }

    if (!response.ok) return;
    const data = await response.json();
    const job = data.job;
    if (!job) return;

    if (job.action !== "purge") {
      const error = `Unsupported action: ${job.action}`;
      await completeJob(job.id, { status: "error", error });
      await setStatus({ state: "error", jobId: job.id, error, resolutionUrl: null });
      return;
    }

    const session = await chrome.storage.session.get(["discordToken"]);
    const { discordUserId } = await chrome.storage.local.get(["discordUserId"]);
    const token = session.discordToken;

    if (!token || !discordUserId) {
      await completeJob(job.id, {
        status: "error",
        error:
          "Discord browser session was not captured yet. Reload the Discord tab in Chrome so the extension can observe the session, then run /purge again.",
        resolution: "Open https://discord.com/channels/@me and reload the tab.",
      });
      await setStatus({
        state: "session_required",
        error:
          "Discord browser session not captured yet. Reload your Discord tab in Chrome.",
        resolutionUrl: "https://discord.com/channels/@me",
      });
      return;
    }

    const tabs = await chrome.tabs.query({ url: "https://discord.com/*" });
    if (tabs.length === 0) {
      await completeJob(job.id, {
        status: "error",
        error:
          "No Discord tab is open in this Chrome profile. Open https://discord.com/channels/@me, keep it open, and run /purge again.",
        resolution: "Open Discord in Chrome with the extension enabled.",
      });
      await setStatus({
        state: "tab_required",
        error: "Open Discord in Chrome and keep the tab open while /purge runs.",
        resolutionUrl: "https://discord.com/channels/@me",
      });
      return;
    }

    await setStatus({ state: "running", jobId: job.id, error: null, resolutionUrl: null });

    const execution = await chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      world: "MAIN",
      func: discordPurgeInPage,
      args: [
        {
          channelId: String(job.channel_id),
          userId: String(discordUserId),
          token,
          maxAgeSeconds: 14 * 24 * 60 * 60,
        },
      ],
    });

    const result = execution && execution[0] && execution[0].result;
    if (!result || !result.ok) {
      const message =
        (result && result.error) ||
        "The Discord page rejected the purge request. Reload Discord in Chrome and retry.";
      await completeJob(job.id, {
        status: "error",
        error: message,
        result: result || null,
      });
      await setStatus({
        state: "error",
        jobId: job.id,
        error: message,
        resolutionUrl: (result && result.resolutionUrl) || "https://discord.com/channels/@me",
      });
      return;
    }

    await completeJob(job.id, { status: "completed", result });
    await setStatus({
      state: "completed",
      jobId: job.id,
      error: null,
      resolutionUrl: null,
      lastResult: result,
    });
  } catch (error) {
    await setStatus({
      state: "error",
      error: error instanceof Error ? error.message : String(error),
      resolutionUrl: INSTALL_ORIGIN + "/companion",
    });
  } finally {
    pumping = false;
  }
}

// Executed in the MAIN world of discord.com so requests carry the real browser
// session's origin, TLS fingerprint, and headers. The token stays in this
// browser; it is never sent to install.acw.rest.
async function discordPurgeInPage(args) {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const result = {
    ok: false,
    deleted: 0,
    already_gone: 0,
    failed: 0,
    error: null,
    resolutionUrl: null,
  };

  const headers = {
    Authorization: args.token,
    Accept: "application/json",
  };

  const cutoff = Date.now() - args.maxAgeSeconds * 1000;

  async function request(url, options) {
    let response = await fetch(url, { ...options, headers: { ...headers, ...(options && options.headers) } });
    for (let attempt = 0; attempt < 2 && response.status === 429; attempt += 1) {
      let retryAfter = 1;
      try {
        const body = await response.json();
        if (typeof body.retry_after === "number") retryAfter = Math.min(body.retry_after, 30);
      } catch {
        // use default
      }
      await sleep(Math.ceil(retryAfter * 1000) + Math.floor(Math.random() * 300));
      response = await fetch(url, { ...options, headers: { ...headers, ...(options && options.headers) } });
    }
    return response;
  }

  let before = null;
  for (let page = 0; page < 30; page += 1) {
    const query = before ? `?limit=100&before=${encodeURIComponent(before)}` : "?limit=100";
    let response;
    try {
      response = await request(`/api/v9/channels/${encodeURIComponent(args.channelId)}/messages${query}`, {
        method: "GET",
      });
    } catch (error) {
      result.error = "Couldn't reach Discord from the browser tab: " + String(error);
      result.resolutionUrl = "https://discord.com/channels/@me";
      return result;
    }

    if (response.status === 401 || response.status === 403) {
      result.error = `Discord rejected the browser session (HTTP ${response.status}). Log in to Discord in this Chrome tab, reload it, and run /purge again.`;
      result.resolutionUrl = "https://discord.com/login";
      return result;
    }
    if (response.status === 404) {
      result.error = "Discord returned 404 Unknown Channel for this DM/GDM. Open the conversation in Chrome, reload, and retry.";
      result.resolutionUrl = "https://discord.com/channels/@me";
      return result;
    }
    if (!response.ok) {
      result.error = `Discord returned HTTP ${response.status} while reading messages.`;
      result.resolutionUrl = "https://discord.com/channels/@me";
      return result;
    }

    let messages;
    try {
      messages = await response.json();
    } catch {
      result.error = "Discord returned an invalid message list.";
      return result;
    }
    if (!Array.isArray(messages) || messages.length === 0) break;

    for (const message of messages) {
      if (!message || String(message.author && message.author.id) !== args.userId) continue;
      const timestamp = Date.parse(message.timestamp || "");
      if (Number.isFinite(timestamp) && timestamp < cutoff) continue;

      await sleep(1000 + Math.floor(Math.random() * 700));
      let deleteResponse;
      try {
        deleteResponse = await request(
          `/api/v9/channels/${encodeURIComponent(args.channelId)}/messages/${encodeURIComponent(message.id)}`,
          { method: "DELETE" },
        );
      } catch (error) {
        result.failed += 1;
        result.error = "Couldn't reach Discord while deleting a message: " + String(error);
        result.resolutionUrl = "https://discord.com/channels/@me";
        continue;
      }

      if (deleteResponse.status === 204) {
        result.deleted += 1;
      } else if (deleteResponse.status === 404) {
        result.already_gone += 1;
      } else if (deleteResponse.status === 401 || deleteResponse.status === 403) {
        result.error = `Discord rejected deleting a message (HTTP ${deleteResponse.status}). Reload Discord in Chrome or check the conversation permissions.`;
        result.resolutionUrl = "https://discord.com/channels/@me";
        return result;
      } else {
        result.failed += 1;
      }
    }

    const last = messages[messages.length - 1];
    const lastTimestamp = Date.parse((last && last.timestamp) || "");
    if (messages.length < 100 || (Number.isFinite(lastTimestamp) && lastTimestamp < cutoff)) break;
    before = last && last.id;
    if (!before) break;
  }

  result.ok = result.failed === 0 && !result.error;
  return result;
}

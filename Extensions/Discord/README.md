# ACW Discord Companion (Chromium)

This unpacked Manifest V3 extension handles `/purge` in DMs and group DMs
where the bot token cannot act and the recipient has not authorized the
official Social SDK 1:1 DM endpoint.

## Setup

1. Open `chrome://extensions`, enable **Developer mode**, choose **Load
   unpacked**, and select `Extensions/Discord`.
2. Sign in to your ACW account and link Discord at
   <https://dash.acw.rest/dash/connections>.
3. Run <https://install.acw.rest/install> for advanced Discord permissions.
4. Open the extension popup and click **Connect ACW account**. The companion
   page verifies your ACW session, linked Discord account, and installed
   permissions before handing the extension a scoped pairing token.
5. Keep a `discord.com` tab open in Chrome. The extension captures the
   browser's own Discord session header locally (never sent to our server) and
   executes queued purge operations from inside the Discord page origin.

If the popup shows an error, it includes the resolution page to open.

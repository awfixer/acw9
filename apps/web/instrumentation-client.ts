import { initBotId } from "botid/client/core"

// Paths listed here get BotID challenge headers attached on the client.
// Any server handler that calls checkBotId() must be listed here.
initBotId({
  protect: [
    {
      path: "/api/*",
      method: "POST",
    },
  ],
})

defmodule Kingdombot.Discord.InteractionsTest do
  use ExUnit.Case, async: true

  alias Kingdombot.Discord.Interactions

  describe "HTTP payloads" do
    test "responds to PING with PONG" do
      assert Interactions.handle(%{"type" => 1}) == %{type: 1}
    end

    test "handles /ping" do
      payload = %{"type" => 2, "data" => %{"name" => "ping"}}

      assert Interactions.handle(payload) == %{
               type: 4,
               data: %{content: "`[pong]` online."}
             }
    end

    test "handles /status as an ephemeral message" do
      payload = %{"type" => 2, "data" => %{"name" => "status"}}

      assert %{type: 4, data: %{content: content, flags: 64}} =
               Interactions.handle(payload, authorized: true)

      assert content =~ "Kingdombot is online."
      assert content =~ "`[gateway]`"
      assert content =~ "`[uptime]`"
    end

    test "handles unknown commands" do
      payload = %{"type" => 2, "data" => %{"name" => "does-not-exist"}}

      assert Interactions.handle(payload) == %{
               type: 4,
               data: %{content: "Unknown command.", flags: 64}
             }
    end

    test "acknowledges message components as not implemented" do
      payload = %{"type" => 3, "data" => %{"custom_id" => "example"}}

      assert %{type: 4, data: %{content: "This interaction is not implemented yet.", flags: 64}} =
               Interactions.handle(payload)
    end

    test "routes friend panel clicks to the friends command" do
      payload = %{
        "type" => 3,
        "data" => %{"custom_id" => "friends:do:remove:600000000000000000"},
        "user" => %{"id" => "500"}
      }

      assert %{type: 4, data: %{content: content, flags: 64}} =
               Interactions.handle(payload, authorized: true)

      assert content =~ "install.acw.rest"
    end

    test "rejects a malformed friend custom id" do
      payload = %{
        "type" => 3,
        "data" => %{"custom_id" => "friends:do:remove"},
        "user" => %{"id" => "500"}
      }

      assert %{data: %{content: content}} = Interactions.handle(payload, authorized: true)
      assert content =~ "no longer valid"
    end

    test "routes friend modals to the friends command" do
      payload = %{
        "type" => 5,
        "data" => %{
          "custom_id" => "friends_nickname_modal:600000000000000000",
          "components" => []
        },
        "user" => %{"id" => "500"}
      }

      assert %{type: 4, data: %{flags: flags, components: [_ | _]}} =
               Interactions.handle(payload, authorized: true)

      assert Bitwise.band(flags, 32_768) == 32_768
    end

    test "handles unsupported structures safely" do
      assert %{type: 4, data: %{flags: 64}} = Interactions.handle(%{"type" => 99})
      assert %{type: 4, data: %{flags: 64}} = Interactions.handle("not a map")
    end
  end

  describe "gateway structs" do
    test "responds to PING" do
      assert Interactions.handle(%Nostrum.Struct.Interaction{type: 1}) == %{type: 1}
    end

    test "handles application commands" do
      interaction = %Nostrum.Struct.Interaction{
        type: 2,
        data: %Nostrum.Struct.ApplicationCommandInteractionData{name: "ping"}
      }

      assert Interactions.handle(interaction) == %{type: 4, data: %{content: "`[pong]` online."}}
    end

    test "handles a command without data" do
      interaction = %Nostrum.Struct.Interaction{type: 2, data: nil}

      assert %{type: 4, data: %{content: "Unknown command.", flags: 64}} =
               Interactions.handle(interaction)
    end
  end
end

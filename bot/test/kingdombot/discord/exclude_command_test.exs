defmodule Kingdombot.Discord.ExcludeCommandTest do
  use ExUnit.Case, async: true

  alias Kingdombot.Discord.{Commands, ExcludeCommand, ExcludeStore, Interactions}
  alias Kingdombot.TestDiscordApi

  @guild_id 100
  @user_id 500
  @now ~U[2026-12-27 12:00:00Z]

  setup do
    TestDiscordApi.reset()

    store = :"exclude_store_#{System.unique_integer([:positive])}"

    spec =
      Supervisor.child_spec({ExcludeStore, name: store, file: nil}, id: store)

    start_supervised!(spec)

    %{store: store, opts: [api: TestDiscordApi, store: store, now: @now, log: false]}
  end

  defp command_payload(name, user_id \\ @user_id) do
    %{
      "type" => 2,
      "data" => %{"name" => name},
      "guild_id" => to_string(@guild_id),
      "member" => %{"user" => %{"id" => to_string(user_id), "username" => "member"}}
    }
  end

  defp label_component(custom_id, component) do
    %{
      "type" => 18,
      "component" => Map.put(component, "custom_id", custom_id)
    }
  end

  defp modal_payload(custom_id, field_id, value, user_id \\ @user_id) do
    %{
      "type" => 5,
      "data" => %{
        "custom_id" => custom_id,
        "components" => [
          label_component(field_id, %{"type" => 3, "values" => [value]})
        ]
      },
      "guild_id" => to_string(@guild_id),
      "member" => %{"user" => %{"id" => to_string(user_id), "username" => "member"}}
    }
  end

  defp button_payload(custom_id, user_id \\ @user_id) do
    %{
      "type" => 3,
      "data" => %{"custom_id" => custom_id, "component_type" => 2},
      "guild_id" => to_string(@guild_id),
      "member" => %{"user" => %{"id" => to_string(user_id), "username" => "member"}}
    }
  end

  defp ephemeral_content(response) do
    assert %{type: 4, data: %{flags: 64, content: content}} = response
    content
  end

  describe "command definitions" do
    test "registers selfpurge and exclude as server-only guild commands" do
      definitions = Commands.guild_definitions()

      for name <- ["purge", "selfpurge", "exclude"] do
        definition = Enum.find(definitions, &(&1.name == name))
        assert definition
        assert definition.type == 1
        assert definition.integration_types == [0]
        assert definition.contexts == [0]
        assert String.length(definition.description) <= 100
      end

      exclude = Enum.find(definitions, &(&1.name == "exclude"))
      assert Map.get(exclude, :default_member_permissions) == nil
      refute Enum.any?(Commands.definitions(), &(&1.name in ["selfpurge", "exclude"]))
    end
  end

  describe "/exclude flow" do
    test "opens the action modal with timeout and temp ban options" do
      assert %{type: 9, data: %{custom_id: "exclude_action_modal", title: "Self-exclude"} = modal} =
               Interactions.handle(command_payload("exclude"))

      assert [label] = modal.components
      assert label.type == 18
      assert label.component.type == 3
      assert label.component.custom_id == "exclude_action"
      assert label.component.min_values == 1
      assert label.component.max_values == 1

      assert Enum.map(label.component.options, &{&1.label, &1.value}) == [
               {"Timeout", "timeout"},
               {"Temporary ban", "temp_ban"}
             ]
    end

    test "action modal submission returns a button that opens the timeout modal" do
      action = modal_payload("exclude_action_modal", "exclude_action", "timeout")

      assert %{type: 4, data: %{flags: 64, content: content, components: [row]}} =
               Interactions.handle(action, defer_modal_submits: true)

      assert content =~ "Timeout selected"
      assert row.type == 1
      assert [button] = row.components
      assert button.type == 2
      assert button.label == "Set duration"
      assert button.custom_id == "exclude_duration:timeout:#{@user_id}"

      assert %{type: 9, data: %{custom_id: "exclude_timeout_modal"} = modal} =
               Interactions.handle(button_payload(button.custom_id))

      assert [label] = modal.components
      values = Enum.map(label.component.options, & &1.value)
      assert "604800" in values
      assert Enum.all?(values, &(String.to_integer(&1) <= 604_800))
    end

    test "temp ban action opens the temp ban duration modal" do
      action = modal_payload("exclude_action_modal", "exclude_action", "temp_ban")

      assert %{type: 4, data: %{components: [row]}} =
               Interactions.handle(action, defer_modal_submits: true)

      assert [button] = row.components
      assert button.custom_id == "exclude_duration:temp_ban:#{@user_id}"

      assert %{type: 9, data: %{custom_id: "exclude_temp_ban_modal"}} =
               Interactions.handle(button_payload(button.custom_id))
    end

    test "another user cannot use the duration button" do
      payload = button_payload("exclude_duration:timeout:#{@user_id}", @user_id + 1)
      assert ephemeral_content(Interactions.handle(payload)) =~ "Only the member"
    end

    test "times the invoking member out for the selected duration", %{opts: opts} do
      TestDiscordApi.configure(timeout_member: {:ok, %Nostrum.Struct.Guild.Member{}})

      payload = modal_payload("exclude_timeout_modal", "exclude_duration", "604800")

      assert Interactions.handle(payload, opts) |> ephemeral_content() =~
               "Timed yourself out for 7 days"

      assert [{:timeout_member, [@guild_id, @user_id, 604_800, reason]}] =
               TestDiscordApi.calls()

      assert reason =~ "Self-timeout"
    end

    test "temporarily bans the invoking member and schedules an unban", %{
      store: store,
      opts: opts
    } do
      TestDiscordApi.configure(ban_member: :ok)

      payload = modal_payload("exclude_temp_ban_modal", "exclude_duration", "86400")

      assert Interactions.handle(payload, opts) |> ephemeral_content() =~
               "Temporarily banned yourself for 1 day"

      assert [{:ban_member, [@guild_id, @user_id, reason]}] = TestDiscordApi.calls()
      assert reason =~ "Temporary self-ban"

      record = ExcludeStore.get(@guild_id, @user_id, store)
      assert record.expires_at == DateTime.add(@now, 86_400, :second)
    end

    test "rejects durations longer than one week without calling Discord", %{opts: opts} do
      payload = modal_payload("exclude_timeout_modal", "exclude_duration", "604801")

      assert Interactions.handle(payload, opts) |> ephemeral_content() =~
               "one week"

      assert TestDiscordApi.calls() == []
    end

    test "sweep unbans expired temporary bans and clears the record", %{store: store, opts: opts} do
      TestDiscordApi.configure(ban_member: :ok, unban_member: :ok)

      payload = modal_payload("exclude_temp_ban_modal", "exclude_duration", "3600")
      Interactions.handle(payload, opts)

      assert ExcludeCommand.sweep(DateTime.add(@now, 3500, :second), opts) == %{
               due: 0,
               unbanned: 0,
               errors: 0
             }

      assert ExcludeCommand.sweep(DateTime.add(@now, 3600, :second), opts) == %{
               due: 1,
               unbanned: 1,
               errors: 0
             }

      assert ExcludeStore.get(@guild_id, @user_id, store) == nil
      assert {:unban_member, [@guild_id, @user_id, reason]} = List.last(TestDiscordApi.calls())
      assert reason =~ "expired"
    end

    test "sweep keeps the record when Discord refuses the unban", %{store: store, opts: opts} do
      TestDiscordApi.configure(
        ban_member: :ok,
        unban_member:
          {:error, %Nostrum.Error.ApiError{status_code: 500, response: %{message: "unavailable"}}}
      )

      payload = modal_payload("exclude_temp_ban_modal", "exclude_duration", "600")
      Interactions.handle(payload, opts)

      assert ExcludeCommand.sweep(DateTime.add(@now, 600, :second), opts) == %{
               due: 1,
               unbanned: 0,
               errors: 1
             }

      assert ExcludeStore.get(@guild_id, @user_id, store) != nil
    end
  end
end

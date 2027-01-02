defmodule Kingdombot.Discord.PurgeCommandTest do
  use ExUnit.Case, async: true

  alias Kingdombot.Discord.{Commands, Interactions, PurgeCommand}
  alias Nostrum.Struct.{ApplicationCommandInteractionData, Interaction, Message, User}

  @user_id 555_000_000_000_000_001
  @other_id 555_000_000_000_000_002
  @channel_id 777_000_000_000_000_001
  @now ~U[2026-12-23 12:00:00Z]

  defp message(id, age_seconds, author_id) do
    %Message{
      id: id,
      channel_id: @channel_id,
      author: %User{id: author_id, username: "user", bot: false},
      timestamp: DateTime.add(@now, -age_seconds, :second)
    }
  end

  defp page_100(start_id, author_id \\ @other_id) do
    for offset <- 0..99 do
      id = start_id - offset
      message(id, 60 + offset * 60, author_id)
    end
  end

  describe "command definition" do
    test "registers the global /purge for DMs and a guild-scoped /purge for the server" do
      definition = Enum.find(Commands.definitions(), &(&1.name == "purge"))

      assert definition
      assert definition.type == 1
      assert definition.integration_types == [0, 1]
      assert definition.contexts == [1, 2]
      assert String.length(definition.description) <= 100
      assert definition.description =~ "14 days"

      guild_definition = Enum.find(Commands.guild_definitions(), &(&1.name == "purge"))

      assert guild_definition
      assert guild_definition.type == 1
      assert guild_definition.integration_types == [0]
      assert guild_definition.contexts == [0]
      assert guild_definition.default_member_permissions == "8192"
      assert String.length(guild_definition.description) <= 100
      assert guild_definition.description =~ "every message"
    end
  end

  describe "purge/3" do
    test "deletes the user's messages across pages and stops at the 14-day window" do
      parent = self()

      page1 =
        page_100(1000)
        |> List.replace_at(0, message(1000, 0, @user_id))
        |> List.replace_at(1, message(999, 30, @other_id))

      # page1 has 100 messages, oldest id 901; page2 has one recent match and one old match
      page2 = [
        message(900, 2 * 24 * 60 * 60, @user_id),
        message(801, 15 * 24 * 60 * 60, @user_id)
      ]

      fetch_page = fn _channel_id, 100, before_id ->
        send(parent, {:fetch, before_id})

        case before_id do
          nil -> {:ok, page1}
          901 -> {:ok, page2}
          other -> flunk("unexpected before cursor #{inspect(other)}")
        end
      end

      delete_message = fn _channel_id, message_id ->
        send(parent, {:delete, message_id})
        :ok
      end

      summary =
        PurgeCommand.purge(@channel_id, @user_id,
          fetch_page: fetch_page,
          delete_message: delete_message,
          now: @now
        )

      assert_receive {:fetch, nil}
      assert_receive {:fetch, 901}
      assert_receive {:delete, 1000}
      assert_receive {:delete, 900}
      refute_receive {:delete, 801}
      refute_receive {:delete, _other}

      assert summary.deleted == 2
      assert summary.already_gone == 0
      assert summary.failed == 0
      assert summary.fetch_error == nil

      assert PurgeCommand.summary_message(summary) ==
               "`[purge]` Deleted 2 messages of yours (last 14 days)."
    end

    test "does not fetch another page when the oldest message is older than 14 days" do
      parent = self()

      page =
        page_100(2000)
        |> List.replace_at(0, message(2000, 60, @user_id))
        |> List.replace_at(-1, message(1901, 15 * 24 * 60 * 60, @other_id))

      summary =
        PurgeCommand.purge(@channel_id, @user_id,
          fetch_page: fn _channel_id, _limit, before_id ->
            send(parent, {:fetch, before_id})
            {:ok, page}
          end,
          delete_message: fn _channel_id, _message_id -> :ok end,
          now: @now
        )

      assert summary.deleted == 1
      assert_receive {:fetch, nil}
      refute_receive {:fetch, _other}
    end

    test "counts already-gone messages and failures separately" do
      page = [
        message(3, 10, @user_id),
        message(2, 20, @user_id),
        message(1, 30, @user_id)
      ]

      delete_message = fn _channel_id, message_id ->
        case message_id do
          3 -> :ok
          2 -> {:error, %Nostrum.Error.ApiError{status_code: 404, response: %{code: 10_008}}}
          1 -> {:error, %Nostrum.Error.ApiError{status_code: 403, response: %{code: 50_013}}}
        end
      end

      summary =
        PurgeCommand.purge(@channel_id, @user_id,
          fetch_page: fn _channel_id, _limit, _before_id -> {:ok, page} end,
          delete_message: delete_message,
          now: @now
        )

      assert summary.deleted == 1
      assert summary.already_gone == 1
      assert summary.failed == 1

      content = PurgeCommand.summary_message(summary)
      assert content =~ "Deleted 1 message of yours"
      assert content =~ "1 was already gone"
      assert content =~ "1 couldn't be deleted"
    end

    test "reports a history fetch error" do
      summary =
        PurgeCommand.purge(@channel_id, @user_id,
          fetch_page: fn _channel_id, _limit, _before_id ->
            {:error,
             %Nostrum.Error.ApiError{status_code: 403, response: %{message: "Missing Access"}}}
          end,
          delete_message: fn _channel_id, _message_id -> :ok end,
          now: @now
        )

      assert summary.deleted == 0
      assert summary.fetch_error != nil

      assert PurgeCommand.summary_message(summary) =~
               "Couldn't read this conversation's message history"

      assert PurgeCommand.summary_message(summary) =~ "HTTP 403"
      assert PurgeCommand.summary_message(summary) =~ "Missing Access"
    end

    test "keeps partial deletions when a later page cannot be fetched" do
      page1 = page_100(3000, @other_id)
      page1 = List.replace_at(page1, 0, message(3000, 60, @user_id))

      summary =
        PurgeCommand.purge(@channel_id, @user_id,
          fetch_page: fn _channel_id, _limit, before_id ->
            case before_id do
              nil -> {:ok, page1}
              2901 -> {:error, :timeout}
            end
          end,
          delete_message: fn _channel_id, _message_id -> :ok end,
          now: @now
        )

      assert summary.deleted == 1
      assert summary.fetch_error == :timeout
      content = PurgeCommand.summary_message(summary)
      assert content =~ "Deleted 1 message of yours"
      assert content =~ "couldn't read older message history"
    end

    test "reports when there is nothing to delete" do
      summary =
        PurgeCommand.purge(@channel_id, @user_id,
          fetch_page: fn _channel_id, _limit, _before_id ->
            {:ok, [message(1, 60, @other_id)]}
          end,
          delete_message: fn _channel_id, _message_id -> :ok end,
          now: @now
        )

      assert summary.deleted == 0
      assert summary.already_gone == 0
      assert summary.failed == 0
      assert PurgeCommand.summary_message(summary) =~ "no messages from the last 14 days"
    end

    test "with a nil user deletes every author's messages, including older than 14 days" do
      parent = self()

      page = [
        message(3, 60, @user_id),
        message(2, 60, @other_id),
        message(1, 30 * 24 * 60 * 60, @other_id)
      ]

      summary =
        PurgeCommand.purge(@channel_id, nil,
          fetch_page: fn _channel_id, _limit, _before_id ->
            send(parent, :fetched)
            {:ok, page}
          end,
          delete_message: fn _channel_id, message_id ->
            send(parent, {:delete, message_id})
            :ok
          end,
          now: @now
        )

      assert summary.deleted == 3
      assert summary.target == :channel
      assert_receive :fetched
      assert_receive {:delete, 3}
      assert_receive {:delete, 2}
      assert_receive {:delete, 1}
      assert PurgeCommand.summary_message(summary) == "`[purge]` Deleted 3 messages."
    end
  end

  describe "handle/2 and interaction deferral" do
    test "handles a DM payload and purges the invoking user's messages" do
      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "channel_id" => to_string(@channel_id),
        "user" => %{"id" => to_string(@user_id), "username" => "alice"}
      }

      assert {:ephemeral, content} =
               Commands.handle("purge", payload,
                 authorized: true,
                 fetch_page: fn _channel_id, _limit, _before_id ->
                   {:ok, [message(42, 60, @user_id)]}
                 end,
                 delete_message: fn _channel_id, 42 -> :ok end,
                 now: @now
               )

      assert content =~ "Deleted 1 message of yours"
    end

    test "HTTP /purge defers ephemerally and edits with the summary" do
      parent = self()

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "application_id" => "app-1",
        "token" => "tok-1",
        "channel_id" => to_string(@channel_id),
        "user" => %{"id" => to_string(@user_id), "username" => "alice"}
      }

      response =
        Interactions.handle(payload,
          authorized: true,
          start_task: fn fun -> fun.() end,
          edit_response: fn application_id, token, content ->
            send(parent, {:edited, application_id, token, content})
            :ok
          end,
          fetch_page: fn _channel_id, _limit, _before_id ->
            {:ok, [message(42, 60, @user_id)]}
          end,
          delete_message: fn _channel_id, 42 -> :ok end,
          now: @now
        )

      assert response == %{type: 5, data: %{flags: 64}}

      assert_receive {:edited, "app-1", "tok-1", content}
      assert content =~ "Deleted 1 message of yours"
    end

    test "gateway /purge defers ephemerally and edits with the summary" do
      parent = self()

      interaction = %Interaction{
        type: 2,
        data: %ApplicationCommandInteractionData{name: "purge"},
        application_id: 999,
        token: "tok-gateway",
        channel_id: @channel_id,
        user: %User{id: @user_id, username: "alice"}
      }

      response =
        Interactions.handle(interaction,
          authorized: true,
          start_task: fn fun -> fun.() end,
          edit_response: fn application_id, token, content ->
            send(parent, {:edited, application_id, token, content})
            :ok
          end,
          fetch_page: fn _channel_id, _limit, _before_id ->
            {:ok, [message(42, 60, @user_id)]}
          end,
          delete_message: fn _channel_id, 42 -> :ok end,
          now: @now
        )

      assert response == %{type: 5, data: %{flags: 64}}
      assert_receive {:edited, 999, "tok-gateway", content}
      assert content =~ "Deleted 1 message of yours"
    end

    test "server /purge requires Manage Messages and denies regular members" do
      parent = self()

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "guild_id" => "888",
        "channel_id" => to_string(@channel_id),
        "member" => %{
          "user" => %{"id" => to_string(@user_id), "username" => "alice"},
          "permissions" => "0"
        }
      }

      assert {:ephemeral, content} =
               Commands.handle("purge", payload,
                 fetch_page: fn _channel_id, _limit, _before_id ->
                   send(parent, :should_not_fetch)
                   {:ok, []}
                 end,
                 delete_message: fn _channel_id, _message_id -> :ok end,
                 now: @now
               )

      assert content =~ "Manage Messages"
      refute_receive :should_not_fetch
    end

    test "server /purge deletes everyone's messages in the channel" do
      parent = self()

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "guild_id" => "888",
        "channel_id" => to_string(@channel_id),
        "member" => %{
          "user" => %{"id" => to_string(@user_id), "username" => "alice"},
          "permissions" => "8192"
        }
      }

      older = message(1, 30 * 24 * 60 * 60, @other_id)

      assert {:ephemeral, content} =
               Commands.handle("purge", payload,
                 fetch_page: fn _channel_id, _limit, _before_id ->
                   send(parent, :fetched)
                   {:ok, [message(2, 60, @user_id), older]}
                 end,
                 delete_message: fn _channel_id, message_id ->
                   send(parent, {:handler_delete, message_id})
                   :ok
                 end,
                 now: @now
               )

      assert content == "`[purge]` Deleted 2 messages."
      assert_receive :fetched
      assert_receive {:handler_delete, 2}
      assert_receive {:handler_delete, 1}
    end

    test "server-only /selfpurge deletes only the invoking user's messages" do
      parent = self()

      payload = %{
        "type" => 2,
        "data" => %{"name" => "selfpurge"},
        "guild_id" => "888",
        "channel_id" => to_string(@channel_id),
        "member" => %{
          "user" => %{"id" => to_string(@user_id), "username" => "alice"}
        }
      }

      assert {:ephemeral, content} =
               Commands.handle("selfpurge", payload,
                 fetch_page: fn _channel_id, _limit, _before_id ->
                   {:ok, [message(2, 60, @user_id), message(1, 60, @other_id)]}
                 end,
                 delete_message: fn _channel_id, message_id ->
                   send(parent, {:handler_delete, message_id})
                   :ok
                 end,
                 now: @now
               )

      assert content =~ "Deleted 1 message of yours"
      assert_receive {:handler_delete, 2}
      refute_receive {:handler_delete, 1}
    end

    test "server-only /selfpurge rejects DM invocations" do
      payload = %{
        "type" => 2,
        "data" => %{"name" => "selfpurge"},
        "channel_id" => to_string(@channel_id),
        "user" => %{"id" => to_string(@user_id), "username" => "alice"}
      }

      assert {:ephemeral, content} = Commands.handle("selfpurge", payload)
      assert content =~ "only be used in the server"
    end
  end
end

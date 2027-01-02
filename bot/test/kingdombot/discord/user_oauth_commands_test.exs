defmodule Kingdombot.Discord.UserOAuthCommandsTest do
  use ExUnit.Case, async: true

  alias Kingdombot.Discord.{
    Access,
    Commands,
    DiscordUserApi,
    FriendsCommand,
    MemberCommand,
    UserTokenStore,
    UserTokenVault
  }

  defmodule FakeUserApi do
    def get_dm_messages(recipient_id, limit, opts) do
      opts[:get_dm_fun].(recipient_id, limit)
    end

    def delete_dm_message(recipient_id, message_id, opts) do
      opts[:delete_dm_fun].(recipient_id, message_id)
    end
  end

  defmodule FakeCompanionJobs do
    def enqueue(discord_user_id, channel_id, opts) do
      if pid = Process.get(:test_pid),
        do: send(pid, {:companion_enqueue, discord_user_id, channel_id, opts})

      Process.get(:companion_enqueue_result, {:ok, "job_1"})
    end

    def await(job_id, opts) do
      if pid = Process.get(:test_pid), do: send(pid, {:companion_await, job_id, opts})
      Process.get(:companion_await_result, {:error, :timeout})
    end
  end

  alias Kingdombot.TestDiscordApi
  alias Kingdombot.TestHTTP
  alias Nostrum.Struct.Guild.Member

  @guild_id 100
  @user_id 500
  @target_id 600_000_000_000_000_000
  @future DateTime.add(DateTime.utc_now(), 3600, :second)

  setup do
    TestDiscordApi.reset()
    TestHTTP.reset()

    store = :"user_token_store_#{System.unique_integer([:positive])}"
    spec = Supervisor.child_spec({UserTokenStore, name: store, file: nil}, id: store)
    start_supervised!(spec)

    :ok =
      UserTokenStore.put(
        %{
          discord_user_id: to_string(@user_id),
          username: "member",
          global_name: "Member",
          access_token: "access-token",
          refresh_token: "refresh-token",
          expires_at: @future,
          scope:
            "relationships.read relationships.write dm_channels.messages.read dm_channels.messages.write"
        },
        store
      )

    %{
      store: store,
      opts: [store: store, http: TestHTTP, now: DateTime.utc_now(), authorized: true, log: false]
    }
  end

  test "UserTokenVault decrypts the Worker's v1 AES-GCM format" do
    assert {:ok, "hello-token"} =
             UserTokenVault.decrypt("v1.T1gfMvmxBHRf8zi0.NRnQTRFeLdVWIHXNKC5w9MtYKrUk5lXVOpS5")
  end

  test "UserTokenStore encrypts tokens at rest and returns decrypted values", %{store: store} do
    assert %{access_token: "access-token", refresh_token: "refresh-token"} =
             UserTokenStore.get(@user_id, store)

    raw = :sys.get_state(store)
    stored = raw.records[to_string(@user_id)]
    refute stored.access_token == "access-token"
    assert String.starts_with?(stored.access_token, "v1.")
  end

  test "DiscordUserApi refreshes expired tokens and persists the new token", %{store: store} do
    expired = DateTime.add(DateTime.utc_now(), -60, :second)

    UserTokenStore.put(
      %{
        discord_user_id: to_string(@user_id),
        username: "member",
        global_name: nil,
        access_token: "old-access",
        refresh_token: "old-refresh",
        expires_at: expired,
        scope: "relationships.read"
      },
      store
    )

    TestHTTP.stub(:post, "https://discord.com/api/oauth2/token", %{
      status: 200,
      body: %{
        "access_token" => "new-access",
        "refresh_token" => "new-refresh",
        "expires_in" => 604_800,
        "scope" => "relationships.read"
      }
    })

    assert {:ok, %{access_token: "new-access"}} =
             DiscordUserApi.access_token(@user_id, store: store, http: TestHTTP)

    assert UserTokenStore.get(@user_id, store).refresh_token == "new-refresh"
  end

  test "Access checks membership of the configured guild" do
    TestDiscordApi.configure(get_member: {:ok, %Member{user_id: @user_id, roles: []}})

    assert Access.authorized?(@user_id, api: TestDiscordApi, guild_id: @guild_id)
    assert Access.authorized?(@user_id, authorized: true)

    refute Access.authorized?(@user_id,
             api: TestDiscordApi,
             guild_id: @guild_id,
             authorized: false
           )

    TestDiscordApi.configure(
      get_member: {:error, %Nostrum.Error.ApiError{status_code: 404, response: %{}}}
    )

    refute Access.authorized?(@user_id, api: TestDiscordApi, guild_id: @guild_id)
  end

  describe "/friends" do
    test "keeps the panel first and lists required options before optional ones" do
      options = FriendsCommand.options()
      assert hd(options).name == "panel"

      Enum.each(options, fn option ->
        flags = Enum.map(option.options, &Map.get(&1, :required, false))

        assert flags == Enum.sort(flags, :desc),
               "#{option.name} must list required options before optional ones"
      end)
    end

    test "lists friends with the stored user token", %{store: store} do
      TestHTTP.stub(:get, "https://discord.com/api/v10/users/@me/relationships", %{
        status: 200,
        body: [
          %{
            "id" => to_string(@target_id),
            "type" => 1,
            "user" => %{"id" => to_string(@target_id), "username" => "friend"}
          }
        ]
      })

      payload = friends_payload("list")
      assert {:ephemeral, content} = FriendsCommand.handle(payload, opts(store))
      assert content =~ "Friends"
      assert content =~ "friend"
      assert content =~ to_string(@target_id)
    end

    test "blocks a user with a PUT relationship request", %{store: store} do
      TestHTTP.stub(:put, "https://discord.com/api/v10/users/@me/relationships/#{@target_id}", %{
        status: 204,
        body: ""
      })

      payload = friends_payload("block", [%{"name" => "user", "value" => to_string(@target_id)}])
      assert {:ephemeral, content} = FriendsCommand.handle(payload, opts(store))
      assert content =~ "Blocked"
      assert [%{method: :put, body: body}] = TestHTTP.calls()
      assert Jason.decode!(body) == %{"type" => 2}
    end

    test "requires a stored token", %{store: store} do
      UserTokenStore.delete(@user_id, store)
      payload = friends_payload("list")
      assert {:ephemeral, content} = FriendsCommand.handle(payload, opts(store))
      assert content =~ "https://install.acw.rest/"
    end
  end

  describe "/friends panel" do
    test "opens on the person you are DMing", %{store: store} do
      stub_panel()

      assert {:payload, panel} = FriendsCommand.handle(dm_payload(nil), opts(store))

      assert panel.flags == 64 + 32_768
      assert "friends:do:remove:#{@target_id}" in custom_ids(panel)
      refute String.contains?(texts(panel), "Pick who this is about")
      assert texts(panel) =~ "Target"
    end

    test "offers a picker in a group DM instead of guessing", %{store: store} do
      stub_panel()

      channel = %{
        "type" => 3,
        "recipients" => [
          %{"id" => to_string(@target_id), "global_name" => "Target"},
          %{"id" => to_string(@target_id + 1), "global_name" => "Other"}
        ]
      }

      assert {:payload, panel} =
               FriendsCommand.handle(dm_payload(nil, [], %{channel: channel}), opts(store))

      assert texts(panel) =~ "Several people are in this DM"
      assert custom_ids(panel) == ["friends:target"]
      assert length(select_options(panel)) == 2
    end

    test "a DM with the bot has no counterpart", %{store: store} do
      channel = %{"type" => 1, "recipients" => [%{"id" => "999"}]}

      assert {:payload, panel} =
               FriendsCommand.handle(
                 dm_payload(nil, [], %{context: 1, channel: channel}),
                 opts(store)
               )

      assert texts(panel) =~ "/friends panel user:"
      assert custom_ids(panel) == []
    end

    test "a server invocation asks for a user", %{store: store} do
      payload = friends_payload("panel")
      assert {:payload, panel} = FriendsCommand.handle(payload, opts(store))
      assert texts(panel) =~ "/friends panel user:"
    end

    test "the panel can be aimed with a user argument", %{store: store} do
      stub_panel()

      payload = friends_payload("panel", [%{"name" => "user", "value" => to_string(@target_id)}])
      assert {:payload, panel} = FriendsCommand.handle(payload, opts(store))
      assert "friends:do:remove:#{@target_id}" in custom_ids(panel)
    end

    test "a click on a destructive action asks before acting", %{store: store} do
      stub_panel()

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:do:remove:#{@target_id}"),
                 opts(store)
               )

      assert "friends:confirm:remove:#{@target_id}" in custom_ids(panel)
      assert "friends:cancel:#{@target_id}" in custom_ids(panel)
      assert texts(panel) =~ "Remove Target from your friends?"
      assert TestHTTP.calls() |> Enum.filter(&(&1.method == :delete)) == []
    end

    test "confirming removes the friend", %{store: store} do
      stub_panel()
      stub_delete_relationship()

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:confirm:remove:#{@target_id}"),
                 opts(store)
               )

      assert texts(panel) =~ "Removed <@#{@target_id}>"
      assert [%{method: :delete}] = Enum.filter(TestHTTP.calls(), &(&1.method == :delete))
    end

    test "cancelling drops the confirmation", %{store: store} do
      stub_panel()

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:cancel:#{@target_id}"),
                 opts(store)
               )

      refute "friends:confirm:remove:#{@target_id}" in custom_ids(panel)
      assert "friends:do:remove:#{@target_id}" in custom_ids(panel)
    end

    test "the picker switches the panel to the chosen person", %{store: store} do
      stub_panel()

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:target", [to_string(@target_id)]),
                 opts(store)
               )

      assert "friends:do:remove:#{@target_id}" in custom_ids(panel)
    end

    test "block and ignore run from the panel", %{store: store} do
      stub_panel()

      TestHTTP.stub(:put, "https://discord.com/api/v10/users/@me/relationships/#{@target_id}", %{
        status: 204,
        body: ""
      })

      TestHTTP.stub(
        :put,
        "https://discord.com/api/v10/users/@me/relationships/#{@target_id}/ignore",
        %{status: 204, body: ""}
      )

      assert {:payload, blocked} =
               FriendsCommand.handle_component(
                 component_payload("friends:confirm:block:#{@target_id}"),
                 opts(store)
               )

      assert texts(blocked) =~ "Blocked"

      assert {:payload, ignored} =
               FriendsCommand.handle_component(
                 component_payload("friends:do:ignore:#{@target_id}"),
                 opts(store)
               )

      assert texts(ignored) =~ "Ignoring"

      urls = Enum.map(TestHTTP.calls(), & &1.url)
      assert "https://discord.com/api/v10/users/@me/relationships/#{@target_id}" in urls
      assert "https://discord.com/api/v10/users/@me/relationships/#{@target_id}/ignore" in urls
    end

    test "a failed action stays in the panel and explains why", %{store: store} do
      stub_panel()

      TestHTTP.stub(
        :delete,
        "https://discord.com/api/v10/users/@me/relationships/#{@target_id}",
        %{
          status: 400,
          body: %{"message" => "Already friends with that user"}
        }
      )

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:confirm:remove:#{@target_id}"),
                 opts(store)
               )

      assert texts(panel) =~ "Already friends with that user"
      assert "friends:do:remove:#{@target_id}" in custom_ids(panel)
    end

    test "a stale custom id degrades to a hint", %{store: store} do
      assert {:ephemeral, content} =
               FriendsCommand.handle_component(
                 component_payload("friends:do:remove"),
                 opts(store)
               )

      assert content =~ "no longer valid"
    end

    test "a non-member still sees the panel with the access notice", %{store: store} do
      stub_panel()

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:do:remove:#{@target_id}"),
                 Keyword.put(opts(store), :authorized, false)
               )

      assert texts(panel) =~ "Only members of the configured Discord server"
      assert "friends:do:remove:#{@target_id}" in custom_ids(panel)
    end

    test "read-only scope can browse but not mutate", %{store: store} do
      put_scope(store, "relationships.read")
      stub_panel()

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:cancel:#{@target_id}"),
                 opts(store)
               )

      assert "friends:do:remove:#{@target_id}" in custom_ids(panel)

      assert {:ephemeral, content} =
               FriendsCommand.handle_component(
                 component_payload("friends:do:ignore:#{@target_id}"),
                 opts(store)
               )

      assert content =~ "missing required scopes"
    end
  end

  describe "/friends modals" do
    test "nickname opens a modal and saves the value", %{store: store} do
      stub_panel()

      TestHTTP.stub(
        :patch,
        "https://discord.com/api/v10/users/@me/relationships/#{@target_id}",
        %{status: 204, body: ""}
      )

      assert {:modal, modal} =
               FriendsCommand.handle_component(
                 component_payload("friends:do:nickname:#{@target_id}"),
                 opts(store)
               )

      assert modal.custom_id == "friends_nickname_modal:#{@target_id}"

      assert {:payload, panel} =
               FriendsCommand.handle_modal_submit(
                 modal_submit_payload(modal.custom_id, "friends_nickname", "buddy"),
                 opts(store)
               )

      assert texts(panel) =~ "buddy"

      assert [%{method: :patch, body: body}] =
               Enum.filter(TestHTTP.calls(), &(&1.method == :patch))

      assert Jason.decode!(body) == %{"nickname" => "buddy"}
    end

    test "an empty nickname clears it", %{store: store} do
      stub_panel()

      TestHTTP.stub(
        :patch,
        "https://discord.com/api/v10/users/@me/relationships/#{@target_id}",
        %{status: 204, body: ""}
      )

      assert {:payload, panel} =
               FriendsCommand.handle_modal_submit(
                 modal_submit_payload(
                   "friends_nickname_modal:#{@target_id}",
                   "friends_nickname",
                   ""
                 ),
                 opts(store)
               )

      assert texts(panel) =~ "Cleared the nickname"
      assert [%{body: body}] = Enum.filter(TestHTTP.calls(), &(&1.method == :patch))
      assert Jason.decode!(body) == %{"nickname" => nil}
    end

    test "report offers Discord's reasons and sends the chosen one", %{store: store} do
      stub_panel()

      TestHTTP.stub(:get, "https://discord.com/api/v10/report?user_id=#{@target_id}", %{
        status: 200,
        body: [
          %{"reason" => 2, "label" => "Spam or Phishing Links", "description" => "Fake links"},
          %{"reason" => 7, "label" => "Other", "description" => "Anything else"}
        ]
      })

      TestHTTP.stub(:post, "https://discord.com/api/v10/report", %{
        status: 201,
        body: %{"id" => "1"}
      })

      assert {:modal, modal} =
               FriendsCommand.handle_component(
                 component_payload("friends:do:report:#{@target_id}"),
                 opts(store)
               )

      assert modal.custom_id == "friends_report_modal:#{@target_id}"
      assert String.length(modal.title) <= 45

      assert {:payload, panel} =
               FriendsCommand.handle_modal_submit(
                 modal_submit_payload(modal.custom_id, "friends_report_reason", "2"),
                 opts(store)
               )

      assert texts(panel) =~ "Reported"

      assert [%{method: :post, body: body}] = Enum.filter(TestHTTP.calls(), &(&1.method == :post))
      assert Jason.decode!(body) == %{"user_id" => @target_id, "reason" => 2}
    end

    test "report falls back to a plain confirmation when reasons fail", %{store: store} do
      stub_panel()

      TestHTTP.stub(:get, "https://discord.com/api/v10/report?user_id=#{@target_id}", %{
        status: 500,
        body: %{"message" => "boom"}
      })

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:do:report:#{@target_id}"),
                 opts(store)
               )

      assert "friends:confirm:report:#{@target_id}" in custom_ids(panel)
    end

    test "confirming a fallback report still reports without a reason", %{store: store} do
      stub_panel()

      TestHTTP.stub(:post, "https://discord.com/api/v10/report", %{
        status: 201,
        body: %{"id" => "1"}
      })

      assert {:payload, panel} =
               FriendsCommand.handle_component(
                 component_payload("friends:confirm:report:#{@target_id}"),
                 opts(store)
               )

      assert texts(panel) =~ "Reported"
      assert [%{body: body}] = Enum.filter(TestHTTP.calls(), &(&1.method == :post))
      assert Jason.decode!(body) == %{"user_id" => @target_id}
    end
  end

  describe "/friends subcommands without a user argument" do
    test "remove acts on the DM counterpart", %{store: store} do
      stub_delete_relationship()

      assert {:ephemeral, content} = FriendsCommand.handle(dm_payload("remove"), opts(store))
      assert content =~ "Removed"
      assert [%{method: :delete, url: url}] = TestHTTP.calls()
      assert url == "https://discord.com/api/v10/users/@me/relationships/#{@target_id}"
    end

    test "an explicit user still wins", %{store: store} do
      TestHTTP.stub(:put, "https://discord.com/api/v10/users/@me/relationships/#{@target_id}", %{
        status: 204,
        body: ""
      })

      payload = dm_payload("block", [%{"name" => "user", "value" => "<@#{@target_id}>"}])
      assert {:ephemeral, content} = FriendsCommand.handle(payload, opts(store))
      assert content =~ "Blocked"
    end

    test "ignore and unignore use the ignore routes", %{store: store} do
      TestHTTP.stub(
        :put,
        "https://discord.com/api/v10/users/@me/relationships/#{@target_id}/ignore",
        %{status: 204, body: ""}
      )

      TestHTTP.stub(
        :delete,
        "https://discord.com/api/v10/users/@me/relationships/#{@target_id}/ignore",
        %{status: 204, body: ""}
      )

      assert {:ephemeral, content} = FriendsCommand.handle(dm_payload("ignore"), opts(store))
      assert content =~ "Ignoring <@#{@target_id}>"

      assert {:ephemeral, content} = FriendsCommand.handle(dm_payload("unignore"), opts(store))
      assert content =~ "No longer ignoring"

      methods = Enum.map(TestHTTP.calls(), & &1.method)
      assert methods == [:put, :delete]
    end

    test "report picks Discord's spam reason automatically", %{store: store} do
      TestHTTP.stub(:get, "https://discord.com/api/v10/report?user_id=#{@target_id}", %{
        status: 200,
        body: [
          %{"reason" => 7, "label" => "Other"},
          %{"reason" => 2, "label" => "Spam or Phishing Links"}
        ]
      })

      TestHTTP.stub(:post, "https://discord.com/api/v10/report", %{
        status: 201,
        body: %{"id" => "1"}
      })

      assert {:ephemeral, content} = FriendsCommand.handle(dm_payload("report"), opts(store))
      assert content =~ "Reported"

      assert [%{body: body}] = Enum.filter(TestHTTP.calls(), &(&1.method == :post))
      assert Jason.decode!(body)["reason"] == 2
    end

    test "a group DM without a choice asks for a user", %{store: store} do
      channel = %{
        "type" => 3,
        "recipients" => [%{"id" => to_string(@target_id)}, %{"id" => to_string(@target_id + 1)}]
      }

      assert {:ephemeral, content} =
               FriendsCommand.handle(dm_payload("remove", [], %{channel: channel}), opts(store))

      assert content =~ "nobody obvious"
      assert content =~ "`user:`"
    end

    test "status reports the relationship", %{store: store} do
      stub_panel()

      assert {:ephemeral, content} = FriendsCommand.handle(dm_payload("status"), opts(store))
      assert content =~ "friends"
      assert content =~ "Target"
    end
  end

  describe "scope checks" do
    test "sdk.social_layer umbrella grants the Social SDK scopes" do
      assert DiscordUserApi.has_scope?("sdk.social_layer", [
               "dm_channels.messages.read",
               "dm_channels.messages.write"
             ])

      assert DiscordUserApi.has_scope?("sdk.social_layer", ["relationships.read"])
    end

    test "explicit scopes require every requested scope" do
      assert DiscordUserApi.has_scope?(
               "dm_channels.messages.read dm_channels.messages.write",
               ["dm_channels.messages.read", "dm_channels.messages.write"]
             )

      refute DiscordUserApi.has_scope?("dm_channels.messages.read", [
               "dm_channels.messages.read",
               "dm_channels.messages.write"
             ])
    end

    test "sdk.social_layer_presence only covers relationship scopes" do
      assert DiscordUserApi.has_scope?("sdk.social_layer_presence", ["relationships.read"])
      refute DiscordUserApi.has_scope?("sdk.social_layer_presence", ["dm_channels.messages.read"])
    end
  end

  describe "other-DM /purge" do
    test "uses the official 1:1 Social SDK endpoint when a recipient is present", %{store: store} do
      channel_id = 777_000_000_000_000_123
      parent = self()
      now = DateTime.utc_now() |> DateTime.to_iso8601()

      get_dm_fun = fn recipient_id, 200 ->
        send(parent, {:get_dm, recipient_id})

        {:ok,
         [
           %{
             "id" => "42",
             "author" => %{"id" => to_string(@user_id)},
             "timestamp" => now
           },
           %{
             "id" => "41",
             "author" => %{"id" => to_string(@target_id)},
             "timestamp" => now
           }
         ]}
      end

      delete_dm_fun = fn recipient_id, message_id ->
        send(parent, {:delete_dm, recipient_id, message_id})
        :ok
      end

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "context" => 2,
        "channel_id" => to_string(channel_id),
        "channel" => %{
          "type" => 1,
          "recipients" => [%{"id" => to_string(@target_id)}]
        },
        "user" => %{"id" => to_string(@user_id)}
      }

      opts =
        opts(store) ++
          [
            user_api: FakeUserApi,
            get_dm_fun: get_dm_fun,
            delete_dm_fun: delete_dm_fun,
            companion_jobs: FakeCompanionJobs,
            companion_timeout_ms: 1,
            companion_interval_ms: 1
          ]

      assert {:ephemeral, content} = Commands.handle("purge", payload, opts)
      assert content =~ "Deleted 1 message of yours"
      assert content =~ "last 72 hours"
      assert_receive {:get_dm, @target_id}
      assert_receive {:delete_dm, @target_id, 42}
      refute_receive {:delete_dm, @target_id, 41}
      refute_receive {:companion_enqueue, _, _, _}
    end

    test "group DMs fall back to the browser companion", %{store: store} do
      Process.put(:test_pid, self())

      Process.put(
        :companion_await_result,
        {:ok,
         %{status: "completed", result: %{"deleted" => 2, "already_gone" => 1, "failed" => 0}}}
      )

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "context" => 2,
        "channel_id" => "777000000000000123",
        "channel" => %{"type" => 3},
        "user" => %{"id" => to_string(@user_id)}
      }

      opts =
        opts(store) ++
          [
            user_api: FakeUserApi,
            get_dm_fun: fn _, _ -> flunk("official endpoint must not run for a group DM") end,
            delete_dm_fun: fn _, _ -> flunk("official delete must not run for a group DM") end,
            companion_jobs: FakeCompanionJobs,
            companion_timeout_ms: 1,
            companion_interval_ms: 1
          ]

      assert {:ephemeral, content} = Commands.handle("purge", payload, opts)
      assert content =~ "Deleted 2 messages of yours"
      assert content =~ "1 was already gone"
      assert_receive {:companion_enqueue, @user_id, 777_000_000_000_000_123, [action: "purge"]}
      assert_receive {:companion_await, "job_1", _opts}
    end

    test "falls back to the companion when the official endpoint rejects the DM", %{store: store} do
      Process.put(:test_pid, self())

      Process.put(
        :companion_await_result,
        {:ok,
         %{status: "completed", result: %{"deleted" => 1, "already_gone" => 0, "failed" => 0}}}
      )

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "context" => 2,
        "channel_id" => "777000000000000123",
        "channel" => %{
          "type" => 1,
          "recipients" => [%{"id" => to_string(@target_id)}]
        },
        "user" => %{"id" => to_string(@user_id)}
      }

      opts =
        opts(store) ++
          [
            user_api: FakeUserApi,
            get_dm_fun: fn _, _ -> {:error, {:discord_http, 404, "Unknown Channel"}} end,
            delete_dm_fun: fn _, _ -> flunk("delete must not run after a failed read") end,
            companion_jobs: FakeCompanionJobs,
            companion_timeout_ms: 1,
            companion_interval_ms: 1
          ]

      assert {:ephemeral, content} = Commands.handle("purge", payload, opts)
      assert content =~ "Deleted 1 message of yours"
      assert_receive {:companion_enqueue, @user_id, 777_000_000_000_000_123, _opts}
    end

    test "reports a queued companion job with resolution paths on timeout", %{store: store} do
      Process.put(:test_pid, self())
      Process.put(:companion_await_result, {:error, :timeout})

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "context" => 2,
        "channel_id" => "777000000000000123",
        "channel" => %{"type" => 3},
        "user" => %{"id" => to_string(@user_id)}
      }

      opts =
        opts(store) ++
          [
            companion_jobs: FakeCompanionJobs,
            companion_timeout_ms: 1,
            companion_interval_ms: 1
          ]

      assert {:ephemeral, content} = Commands.handle("purge", payload, opts)
      assert content =~ "Purge queued as `job_1`"
      assert content =~ "https://install.acw.rest/companion"
      assert content =~ "https://dash.acw.rest/dash/connections"
      assert content =~ "https://install.acw.rest/"
    end

    test "reports a companion error with resolution paths", %{store: store} do
      Process.put(:test_pid, self())

      Process.put(
        :companion_await_result,
        {:ok, %{status: "error", error: "Discord rejected the browser session (HTTP 401)."}}
      )

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "context" => 2,
        "channel_id" => "777000000000000123",
        "channel" => %{"type" => 3},
        "user" => %{"id" => to_string(@user_id)}
      }

      opts =
        opts(store) ++
          [
            companion_jobs: FakeCompanionJobs,
            companion_timeout_ms: 1,
            companion_interval_ms: 1
          ]

      assert {:ephemeral, content} = Commands.handle("purge", payload, opts)
      assert content =~ "Browser companion purge failed"
      assert content =~ "Discord rejected the browser session"
      assert content =~ "Open https://discord.com/channels/@me in Chrome"
      assert content =~ "https://install.acw.rest/companion"
    end

    test "requires the install flow and lists every resolution path", %{store: store} do
      UserTokenStore.delete(@user_id, store)

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "context" => 2,
        "channel_id" => "777000000000000123",
        "channel" => %{"type" => 3},
        "user" => %{"id" => to_string(@user_id)}
      }

      assert {:ephemeral, content} = Commands.handle("purge", payload, opts(store))
      assert content =~ "No Discord authorization is stored"
      assert content =~ "https://install.acw.rest/"
      assert content =~ "https://dash.acw.rest/dash/connections"
      assert content =~ "https://install.acw.rest/companion"
    end

    test "rejects an install missing DM scopes", %{store: store} do
      UserTokenStore.put(
        %{
          discord_user_id: to_string(@user_id),
          username: "member",
          global_name: nil,
          access_token: "access-token",
          refresh_token: "refresh-token",
          expires_at: @future,
          scope: "relationships.read"
        },
        store
      )

      payload = %{
        "type" => 2,
        "data" => %{"name" => "purge"},
        "context" => 2,
        "channel_id" => "777000000000000123",
        "channel" => %{"type" => 3},
        "user" => %{"id" => to_string(@user_id)}
      }

      assert {:ephemeral, content} = Commands.handle("purge", payload, opts(store))
      assert content =~ "missing DM/relationship scopes"
      assert content =~ "https://install.acw.rest/"
    end
  end

  describe "/member" do
    test "shows member info with roles", %{store: store} do
      TestDiscordApi.configure(
        get_member: {:ok, %Member{user_id: @target_id, roles: [@guild_id, 902]}}
      )

      payload = member_payload("info", "0")
      assert {:ephemeral, content} = MemberCommand.handle(payload, opts(store))
      assert content =~ "<@&#{@guild_id}>"
      assert content =~ "<@&902>"
    end

    test "kicks a member with the KICK_MEMBERS permission", %{store: store} do
      TestDiscordApi.configure(kick_member: :ok)

      payload = member_payload("kick", "2")
      assert {:ephemeral, content} = MemberCommand.handle(payload, opts(store))
      assert content =~ "Kicked"
      assert [{:kick_member, [@guild_id, @target_id, _reason]}] = TestDiscordApi.calls()
    end
  end

  defp opts(store) do
    [store: store, http: TestHTTP, now: DateTime.utc_now(), authorized: true, log: false]
  end

  defp friends_payload(subcommand, extra_options \\ []) do
    %{
      "type" => 2,
      "data" => %{
        "name" => "friends",
        "options" => [%{"name" => subcommand, "type" => 1, "options" => extra_options}]
      },
      "member" => %{"user" => %{"id" => to_string(@user_id)}}
    }
  end

  defp dm_payload(subcommand, extra_options \\ [], overrides \\ %{}) do
    base = %{
      "type" => 2,
      "context" => Map.get(overrides, :context, 2),
      "channel_id" => "777000000000000123",
      "channel" =>
        Map.get(overrides, :channel, %{
          "type" => 1,
          "recipients" => [%{"id" => to_string(@target_id), "global_name" => "Target"}]
        }),
      "user" => %{"id" => to_string(@user_id)}
    }

    options =
      if subcommand do
        [%{"name" => subcommand, "type" => 1, "options" => extra_options}]
      else
        []
      end

    Map.put(base, "data", %{"name" => "friends", "options" => options})
  end

  defp component_payload(custom_id, values \\ [], overrides \\ %{}) do
    dm_payload(nil, [], overrides)
    |> Map.put("type", 3)
    |> Map.put("data", %{"custom_id" => custom_id, "values" => values})
  end

  defp modal_submit_payload(custom_id, field_id, value) do
    dm_payload(nil)
    |> Map.put("type", 5)
    |> Map.put("data", %{
      "custom_id" => custom_id,
      "components" => [
        %{
          "type" => 18,
          "component" => %{"type" => 4, "custom_id" => field_id, "value" => value}
        }
      ]
    })
  end

  defp stub_panel(relationship_type \\ 1) do
    TestHTTP.stub(:get, "https://discord.com/api/v10/users/@me/relationships", %{
      status: 200,
      body: [
        %{
          "id" => to_string(@target_id),
          "type" => relationship_type,
          "user" => %{"id" => to_string(@target_id), "global_name" => "Target"}
        }
      ]
    })

    TestHTTP.stub(:get, "https://discord.com/api/v10/users/#{@target_id}", %{
      status: 200,
      body: %{"id" => to_string(@target_id), "global_name" => "Target"}
    })
  end

  defp stub_delete_relationship do
    TestHTTP.stub(:delete, "https://discord.com/api/v10/users/@me/relationships/#{@target_id}", %{
      status: 204,
      body: ""
    })
  end

  defp put_scope(store, scope) do
    record = UserTokenStore.get(@user_id, store)
    UserTokenStore.put(%{record | scope: scope}, store)
  end

  defp custom_ids(payload) do
    payload
    |> walk()
    |> Enum.flat_map(fn component -> List.wrap(Map.get(component, :custom_id)) end)
  end

  defp select_options(payload) do
    payload
    |> walk()
    |> Enum.flat_map(fn component -> List.wrap(Map.get(component, :options)) end)
  end

  defp texts(payload) do
    payload
    |> walk()
    |> Enum.filter(&(Map.get(&1, :type) == 10))
    |> Enum.map_join("\n", &Map.get(&1, :content, ""))
  end

  defp walk(component) when is_map(component) do
    children =
      List.wrap(Map.get(component, :components)) ++
        List.wrap(Map.get(component, :components_inner)) ++
        List.wrap(component |> Map.get(:accessory) |> List.wrap())

    [component | Enum.flat_map(children, &walk/1)]
  end

  defp walk(_component), do: []

  defp member_payload(action, permissions) do
    %{
      "type" => 2,
      "data" => %{
        "name" => "member",
        "options" => [
          %{"name" => "action", "value" => action},
          %{"name" => "user", "value" => to_string(@target_id)}
        ]
      },
      "guild_id" => to_string(@guild_id),
      "member" => %{
        "user" => %{"id" => to_string(@user_id)},
        "permissions" => permissions
      }
    }
  end
end

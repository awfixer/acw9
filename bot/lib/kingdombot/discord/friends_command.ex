defmodule Kingdombot.Discord.FriendsCommand do
  @moduledoc """
  `/friends` user-install command: manages the invoking user's Discord
  relationships with their stored OAuth token (Social SDK scopes).

  Run bare in a DM with another user, `/friends` opens an ephemeral
  `FriendsPanel` for that person, so every action is one click. The subcommands
  stay for scripts and for DMs with the bot, where there is no counterpart.

  Relationships are only ever changed in response to a user action, as Discord
  asks. Destructive actions coming from the panel ask for confirmation first;
  the `custom_id` carries both the action and the target so a click never needs
  stored state, and the target is re-derived from the interaction's channel so a
  forwarded message cannot move someone else's relationships.
  """

  alias Kingdombot.Discord.{
    Access,
    DiscordUserApi,
    FriendsPanel,
    InteractionChannel,
    Owner,
    Resolution,
    UserTokenStore
  }

  @read_scope ["relationships.read"]
  @write_scope ["relationships.write"]

  @panel_prefix "friends:"
  @nickname_modal_prefix "friends_nickname_modal:"
  @report_modal_prefix "friends_report_modal:"

  @confirmation_actions ["remove", "block", "report"]

  @user_option %{
    name: "user",
    description: "User ID or mention.",
    type: 3,
    required: false,
    max_length: 32
  }

  @options [
    %{
      name: "panel",
      description: "Open the friend panel for whoever you're DMing.",
      type: 1,
      options: [
        %{
          name: "user",
          description: "Username or user ID, when not in a 1:1 DM.",
          type: 3,
          required: false,
          max_length: 100
        }
      ]
    },
    %{
      name: "status",
      description: "Show your relationship with a user.",
      type: 1,
      options: [@user_option]
    },
    %{name: "list", description: "List your Discord friends.", type: 1, options: []},
    %{
      name: "request",
      description: "Send a Discord friend request.",
      type: 1,
      options: [
        %{
          name: "user",
          description: "Username or user ID.",
          type: 3,
          required: false,
          max_length: 100
        },
        %{
          name: "note",
          description: "Optional note (max 120 chars).",
          type: 3,
          required: false,
          max_length: 120
        }
      ]
    },
    %{
      name: "accept",
      description: "Accept a pending friend request.",
      type: 1,
      options: [@user_option]
    },
    %{
      name: "reject",
      description: "Reject an incoming friend request.",
      type: 1,
      options: [@user_option]
    },
    %{
      name: "cancel",
      description: "Cancel an outgoing friend request.",
      type: 1,
      options: [@user_option]
    },
    %{
      name: "remove",
      description: "Remove an existing friend.",
      type: 1,
      options: [@user_option]
    },
    %{
      name: "ignore",
      description: "Ignore a user (keep the friendship, move their DMs aside).",
      type: 1,
      options: [@user_option]
    },
    %{
      name: "unignore",
      description: "Stop ignoring a user.",
      type: 1,
      options: [@user_option]
    },
    %{name: "block", description: "Block a user.", type: 1, options: [@user_option]},
    %{name: "unblock", description: "Unblock a user.", type: 1, options: [@user_option]},
    %{
      name: "report",
      description: "Report a user to Discord for spam.",
      type: 1,
      options: [@user_option]
    },
    %{
      name: "nickname",
      description: "Set a friend nickname (1-32 characters).",
      type: 1,
      options: [
        %{
          name: "user",
          description: "User ID or mention.",
          type: 3,
          required: true,
          max_length: 32
        },
        %{
          name: "nickname",
          description: "Nickname (1-32 characters).",
          type: 3,
          required: true,
          max_length: 32
        }
      ]
    }
  ]

  @type result ::
          {:ephemeral, String.t()} | {:payload, map()} | {:modal, map()}

  @spec options() :: [map()]
  def options, do: @options

  @spec handle(map() | struct(), keyword()) :: result()
  def handle(interaction, opts \\ []) do
    with_user(interaction, opts, &execute(&1, interaction, opts))
  end

  @doc "Handles a click on the friend panel."
  @spec handle_component(map() | struct(), keyword()) :: result()
  def handle_component(interaction, opts \\ []) do
    user_id = Owner.interaction_user_id(interaction)

    case parse_component(interaction) do
      {:ok, mode, action, target_id} when not is_nil(user_id) ->
        scope =
          if mode == :target or action in ["panel", "cancel"], do: @read_scope, else: @write_scope

        with_token(user_id, scope, opts, fn request_opts ->
          if Access.authorized?(user_id, opts) do
            run_component(mode, action, target_id, interaction, user_id, request_opts)
          else
            panel_response(
              panel_state(target_id, interaction, user_id, request_opts, access_message())
            )
          end
        end)

      _other ->
        {:ephemeral, "`[friends]` This button is no longer valid. Run `/friends` again."}
    end
  end

  @doc "Handles the nickname and report modals opened from the panel."
  @spec handle_modal_submit(map() | struct(), keyword()) :: result()
  def handle_modal_submit(interaction, opts \\ []) do
    user_id = Owner.interaction_user_id(interaction)
    custom_id = modal_custom_id(interaction) || ""
    request_opts = Keyword.put(opts, :user_id, user_id) |> Keyword.put(:store, store(opts))

    cond do
      is_nil(user_id) ->
        {:ephemeral, "`[friends]` Couldn't identify your Discord user."}

      not Access.authorized?(user_id, opts) ->
        {:ephemeral, access_message()}

      String.starts_with?(custom_id, @nickname_modal_prefix) ->
        with {:ok, target} <- modal_target(custom_id, @nickname_modal_prefix) do
          nickname_submitted(interaction, target, request_opts)
        else
          _other -> {:ephemeral, "`[friends]` This modal is no longer supported."}
        end

      String.starts_with?(custom_id, @report_modal_prefix) ->
        with {:ok, target} <- modal_target(custom_id, @report_modal_prefix) do
          report_submitted(interaction, target, request_opts)
        else
          _other -> {:ephemeral, "`[friends]` This modal is no longer supported."}
        end

      true ->
        {:ephemeral, "`[friends]` This modal is no longer supported."}
    end
  end

  defp with_user(interaction, opts, fun) do
    user_id = Owner.interaction_user_id(interaction)

    cond do
      is_nil(user_id) ->
        {:ephemeral,
         Resolution.message(
           "friends",
           "Couldn't identify your Discord user.",
           [
             "Retry `/friends` from Discord after updating the app commands at #{Resolution.install_url()}."
           ]
         )}

      not Access.authorized?(user_id, opts) ->
        {:ephemeral, access_message()}

      true ->
        fun.(user_id)
    end
  end

  defp access_message do
    Resolution.message(
      "friends",
      "Only members of the configured Discord server can use `/friends`.",
      [
        "Join the configured Discord server with this Discord account, then retry.",
        "Reinstall the user app at #{Resolution.install_url()} if the command is missing."
      ]
    )
  end

  defp execute(user_id, interaction, opts) do
    {subcommand, options} = parse_command(interaction)

    case subcommand do
      "panel" ->
        with_token(user_id, @read_scope, opts, fn request_opts ->
          open_panel(interaction, user_id, options, request_opts)
        end)

      "list" ->
        with_token(user_id, @read_scope, opts, &perform("list", options, &1))

      subcommand ->
        with_token(user_id, @write_scope, opts, fn request_opts ->
          case resolve_target(options, interaction, user_id) do
            {:ok, target_id} ->
              perform(subcommand, Map.put(options, "target", target_id), request_opts)

            {:error, message} ->
              {:ephemeral, message}
          end
        end)
    end
  end

  defp with_token(user_id, required_scope, opts, fun) do
    store = Keyword.get(opts, :store, UserTokenStore)
    request_opts = Keyword.put(opts, :user_id, user_id) |> Keyword.put(:store, store)

    case UserTokenStore.get(user_id, store) do
      nil ->
        reauth_message()

      record ->
        if DiscordUserApi.has_scope?(record.scope, required_scope) do
          fun.(request_opts)
        else
          reauth_message("Your stored Discord authorization is missing required scopes.")
        end
    end
  end

  # --- panel ----------------------------------------------------------------

  defp open_panel(interaction, user_id, options, opts) do
    recipients = InteractionChannel.recipients(interaction, user_id)

    context = InteractionChannel.context(interaction)

    case panel_target(options, interaction, user_id) do
      {:ok, target_id} ->
        panel_response(panel_state(target_id, interaction, user_id, opts))

      :choose ->
        panel_response(
          panel_state(nil, interaction, user_id, opts)
          |> Map.put(:hint, targetless_hint(context, recipients))
        )
    end
  end

  defp targetless_hint(:bot_dm, _recipients) do
    "You're in a DM with me, so there's nobody to point at. Use `/friends panel user:@name`."
  end

  defp targetless_hint(_context, [_single, _second | _rest]) do
    "Several people are in this DM. Pick who this is about below."
  end

  defp targetless_hint(:private_channel, _recipients) do
    "Couldn't read who's in this DM. Use `/friends panel user:@name`."
  end

  defp targetless_hint(_context, _recipients) do
    "Pick who this is about with `/friends panel user:@name`."
  end

  defp panel_target(%{"user" => value}, _interaction, _user_id)
       when is_binary(value) and value != "" do
    case parse_user_id(value) do
      {:ok, id} -> {:ok, id}
      :error -> :choose
    end
  end

  defp panel_target(_options, interaction, user_id) do
    case InteractionChannel.peer(interaction, user_id) do
      {:ok, id} -> {:ok, id}
      {:group, [id]} -> {:ok, id}
      _other -> :choose
    end
  end

  defp run_component(:target, _action, target_id, interaction, user_id, opts) do
    panel_response(panel_state(target_id, interaction, user_id, opts))
  end

  defp run_component(_mode, action, target_id, interaction, user_id, opts)
       when action in ["panel", "cancel"] do
    panel_response(panel_state(target_id, interaction, user_id, opts))
  end

  defp run_component(mode, "nickname", target_id, _interaction, user_id, opts)
       when mode in [:do, :confirm] do
    {:modal, nickname_modal(target_id, user_id, opts)}
  end

  defp run_component(:do, "report", target_id, _interaction, user_id, opts) do
    report_modal(target_id, user_id, opts)
  end

  defp run_component(:do, action, target_id, interaction, user_id, opts)
       when action in @confirmation_actions do
    panel_response(%{
      panel_state(target_id, interaction, user_id, opts)
      | confirm: action
    })
  end

  defp run_component(_mode, action, target_id, interaction, user_id, opts) do
    case apply_action(action, target_id, opts) do
      {:ok, notice} ->
        panel_response(panel_state(target_id, interaction, user_id, opts, notice))

      {:error, reason} ->
        panel_response(
          panel_state(target_id, interaction, user_id, opts, nil, error_text(action, reason))
        )
    end
  end

  # --- modal submissions ----------------------------------------------------

  defp nickname_submitted(interaction, target, request_opts) do
    nickname = interaction |> modal_fields() |> Map.get("friends_nickname")

    nickname =
      case nickname do
        value when is_binary(value) -> value |> String.trim() |> nil_if_empty()
        _other -> nil
      end

    case DiscordUserApi.set_nickname(target, nickname, request_opts) do
      {:ok, _body} ->
        notice =
          if nickname do
            "`[saved]` Nickname for <@#{target}> is now #{nickname}."
          else
            "`[saved]` Cleared the nickname for <@#{target}>."
          end

        panel_response(panel_for(target, request_opts, [], notice))

      {:error, reason} ->
        panel_response(panel_for(target, request_opts, [], nil, error_text("nickname", reason)))
    end
  end

  defp report_submitted(interaction, target, request_opts) do
    reason = interaction |> modal_fields() |> Map.get("friends_report_reason") |> selected_value()

    case DiscordUserApi.report_user(target, parse_reason(reason), request_opts) do
      {:ok, _body} ->
        panel_response(report_notice(target, request_opts))

      {:error, reason} ->
        panel_response(panel_for(target, request_opts, [], nil, error_text("report", reason)))
    end
  end

  defp report_notice(target, opts) do
    content =
      "`[reported]` Reported <@#{target}> to Discord. Reports are anonymous.\n" <>
        "-# If Discord's form expects more detail, right-click the DM and pick Report Spam."

    panel_for(target, opts, [], content)
  end

  defp report_modal(target, user_id, opts) do
    request_opts = Keyword.put(opts, :user_id, user_id) |> Keyword.put(:store, store(opts))

    case DiscordUserApi.report_reasons(target, request_opts) do
      {:ok, reasons} when reasons != [] ->
        {:modal, report_modal_data(target, reasons)}

      _other ->
        panel_response(%{panel_for(target, opts, []) | confirm: "report"})
    end
  end

  defp report_modal_data(target, reasons) do
    options =
      reasons
      |> Enum.with_index()
      |> Enum.map(fn {reason, index} ->
        %{
          label: Resolution.truncate(reason_field(reason, "label") || "Reason #{index}", 100),
          value: to_string(reason_field(reason, "reason") || index + 1),
          description: Resolution.truncate(reason_field(reason, "description") || "", 100)
        }
      end)

    %{
      custom_id: @report_modal_prefix <> to_string(target),
      title: Resolution.truncate("Report <@#{target}>", 45),
      components: [
        %{
          type: 18,
          label: "Reason",
          description: "Sent to Discord's Trust and Safety team",
          component: %{
            type: 3,
            custom_id: "friends_report_reason",
            placeholder: "Choose the closest reason",
            min_values: 1,
            max_values: 1,
            required: true,
            options: options
          }
        }
      ]
    }
  end

  defp nickname_modal(target, user_id, opts) do
    request_opts = Keyword.put(opts, :user_id, user_id) |> Keyword.put(:store, store(opts))
    label = FriendsPanel.target_label(%{target: target, user: fetch_user(target, request_opts)})

    %{
      custom_id: @nickname_modal_prefix <> to_string(target),
      title: Resolution.truncate("Nickname #{label}", 45),
      components: [
        %{
          type: 18,
          label: "Nickname",
          description: "1-32 characters. Leave empty to clear it.",
          component: %{
            type: 4,
            custom_id: "friends_nickname",
            style: 1,
            required: false,
            max_length: 32
          }
        }
      ]
    }
  end

  # --- subcommands ----------------------------------------------------------

  defp perform("list", _options, opts) do
    case DiscordUserApi.list_relationships(opts) do
      {:ok, relationships} when is_list(relationships) ->
        {:ephemeral, format_relationships(relationships)}

      {:ok, _other} ->
        {:ephemeral, "`[friends]` Discord returned an unexpected relationship list."}

      {:error, reason} ->
        error_message(reason)
    end
  end

  defp perform("status", %{"target" => target_id}, opts) do
    state = relationship_state(target_id, opts)
    user = fetch_user(target_id, opts)

    {:ephemeral, "`[friends]` <@#{target_id}> (`#{target_id}`)\n#{status_text(state, user)}"}
  end

  defp perform("request", %{"target" => target_id} = options, opts) do
    note = Map.get(options, "note")

    case DiscordUserApi.send_friend_request(to_string(target_id), note, opts) do
      {:ok, _} -> {:ephemeral, "`[friends]` Friend request sent to <@#{target_id}>."}
      {:error, reason} -> error_message(reason)
    end
  end

  defp perform("report", %{"target" => target_id}, opts) do
    case DiscordUserApi.report_reasons(target_id, opts) do
      {:ok, reasons} when is_list(reasons) ->
        case DiscordUserApi.report_user(target_id, spam_reason(reasons), opts) do
          {:ok, _} ->
            {:ephemeral,
             "`[reported]` Reported <@#{target_id}> to Discord. Reports are anonymous."}

          {:error, reason} ->
            error_message(reason)
        end

      _other ->
        case DiscordUserApi.report_user(target_id, nil, opts) do
          {:ok, _} ->
            {:ephemeral,
             "`[reported]` Reported <@#{target_id}> to Discord. Reports are anonymous."}

          {:error, reason} ->
            error_message(reason)
        end
    end
  end

  defp perform(subcommand, %{"target" => target_id} = options, opts) do
    result =
      case subcommand do
        "accept" -> DiscordUserApi.accept_friend_request(target_id, opts)
        "reject" -> DiscordUserApi.remove_relationship(target_id, opts)
        "cancel" -> DiscordUserApi.remove_relationship(target_id, opts)
        "remove" -> DiscordUserApi.remove_relationship(target_id, opts)
        "block" -> DiscordUserApi.block_user(target_id, opts)
        "unblock" -> DiscordUserApi.remove_relationship(target_id, opts)
        "ignore" -> DiscordUserApi.ignore_user(target_id, opts)
        "unignore" -> DiscordUserApi.unignore_user(target_id, opts)
        "nickname" -> nickname_request(target_id, Map.get(options, "nickname"), opts)
      end

    case result do
      {:ok, _} -> {:ephemeral, "`[friends]` #{success_text(subcommand, target_id)}"}
      {:error, reason} -> error_message(reason)
    end
  end

  defp apply_action("add", target_id, opts) do
    case DiscordUserApi.send_friend_request(to_string(target_id), nil, opts) do
      {:ok, _} -> {:ok, "`[sent]` Friend request sent to <@#{target_id}>."}
      {:error, reason} -> {:error, reason}
    end
  end

  defp apply_action("remove", target_id, opts) do
    case DiscordUserApi.remove_relationship(target_id, opts) do
      {:ok, _} -> {:ok, "`[removed]` Removed <@#{target_id}> from your friends."}
      {:error, reason} -> {:error, reason}
    end
  end

  defp apply_action("block", target_id, opts) do
    case DiscordUserApi.block_user(target_id, opts) do
      {:ok, _} -> {:ok, "`[blocked]` Blocked <@#{target_id}>."}
      {:error, reason} -> {:error, reason}
    end
  end

  defp apply_action("unblock", target_id, opts) do
    case DiscordUserApi.remove_relationship(target_id, opts) do
      {:ok, _} -> {:ok, "`[unblocked]` Unblocked <@#{target_id}>."}
      {:error, reason} -> {:error, reason}
    end
  end

  defp apply_action("ignore", target_id, opts) do
    case DiscordUserApi.ignore_user(target_id, opts) do
      {:ok, _} -> {:ok, "`[ignored]` Ignoring <@#{target_id}>."}
      {:error, reason} -> {:error, reason}
    end
  end

  defp apply_action("unignore", target_id, opts) do
    case DiscordUserApi.unignore_user(target_id, opts) do
      {:ok, _} -> {:ok, "`[unignored]` No longer ignoring <@#{target_id}>."}
      {:error, reason} -> {:error, reason}
    end
  end

  defp apply_action("report", target_id, opts) do
    case DiscordUserApi.report_user(target_id, nil, opts) do
      {:ok, _} -> {:ok, "`[reported]` Reported <@#{target_id}> to Discord."}
      {:error, reason} -> {:error, reason}
    end
  end

  # --- panel state ----------------------------------------------------------

  defp panel_for(target_id, opts, recipients, notice \\ nil, error \\ nil)

  defp panel_for(target_id, opts, recipients, notice, error) when is_integer(target_id) do
    user =
      Enum.find(recipients, &(to_string(Map.get(&1, "id")) == to_string(target_id))) ||
        fetch_user(target_id, opts)

    state =
      target_id
      |> relationship_state(opts)
      |> Map.merge(%{
        target: target_id,
        user: user,
        recipients: recipients,
        notice: notice || error,
        confirm: nil
      })

    state
  end

  defp panel_for(nil, _opts, recipients, notice, error) do
    %{
      target: nil,
      user: %{},
      recipients: recipients,
      relationship: :unknown,
      ignored: false,
      since: nil,
      spam: false,
      notice: notice || error,
      confirm: nil
    }
  end

  defp panel(state), do: FriendsPanel.payload(state)

  defp panel_state(target_id, interaction, user_id, opts, notice \\ nil, error \\ nil) do
    panel_for(
      target_id,
      opts,
      InteractionChannel.recipients(interaction, user_id),
      notice,
      error
    )
    |> Map.put(:context, InteractionChannel.context(interaction))
  end

  defp panel_response(state), do: {:payload, panel(state)}

  defp relationship_state(target_id, opts) do
    case DiscordUserApi.list_relationships(opts) do
      {:ok, list} when is_list(list) ->
        lookup_relationship(list, target_id)

      _other ->
        %{relationship: :unknown, ignored: false, since: nil, spam: false}
    end
  end

  defp lookup_relationship(list, target_id) do
    case Enum.find(list, &(to_string(Map.get(&1, "id")) == to_string(target_id))) do
      nil ->
        %{relationship: :none, ignored: false, since: nil, spam: false}

      relationship ->
        %{
          relationship: relationship_atom(Map.get(relationship, "type")),
          ignored: Map.get(relationship, "user_ignored") == true,
          since: Map.get(relationship, "since"),
          spam: Map.get(relationship, "is_spam_request") == true
        }
    end
  end

  defp relationship_atom(1), do: :friend
  defp relationship_atom(2), do: :blocked
  defp relationship_atom(type) when type in [3, 4, 5], do: :other
  defp relationship_atom(_type), do: :none

  defp status_text(%{relationship: :friend} = state, user) do
    name = InteractionChannel.label(user)

    base = "You're friends#{if name, do: " with #{name}"}."

    cond do
      state.ignored -> base <> "\n`[ignored]` Their DMs sit outside your main list."
      state.spam -> base <> "\nDiscord flagged a pending request as spam."
      true -> base
    end
  end

  defp status_text(%{relationship: :blocked}, _user), do: "You've blocked them."
  defp status_text(%{relationship: :other}, _user), do: "There's a pending friend request."

  defp status_text(_state, _user),
    do: "Not on your friends list. An OAuth2 token only reports friends, so a block may not show."

  defp fetch_user(target_id, opts) do
    case DiscordUserApi.request(:get, "/users/#{target_id}", nil, opts) do
      {:ok, user} when is_map(user) -> user
      _other -> %{}
    end
  end

  # --- helpers --------------------------------------------------------------

  defp store(opts), do: Keyword.get(opts, :store, UserTokenStore)

  defp resolve_target(options, interaction, user_id) do
    case Map.get(options, "user") do
      value when is_binary(value) and value != "" ->
        case parse_user_id(value) do
          {:ok, id} -> {:ok, id}
          :error -> {:error, invalid_user_message()}
        end

      _other ->
        case InteractionChannel.peer(interaction, user_id) do
          {:ok, id} -> {:ok, id}
          {:group, [id]} -> {:ok, id}
          {:group, _ids} -> {:error, ambiguous_message(interaction, "the people in this DM")}
          :bot_dm -> {:error, ambiguous_message(interaction, "a DM with me")}
          :unknown -> {:error, ambiguous_message(interaction, "this channel")}
        end
    end
  end

  defp ambiguous_message(_interaction, where) do
    Resolution.message("friends", "There's nobody obvious to act on in #{where}.", [
      "Pass `user:` with a user ID or mention.",
      "Or run bare `/friends` to open the panel and pick someone."
    ])
  end

  defp invalid_user_message do
    Resolution.message("friends", "Provide a valid Discord user ID.", [
      "Pass a numeric user ID or mention such as `<@123456789012345678>`.",
      "Use `/friends list` to see IDs of your current relationships."
    ])
  end

  defp error_text(action, reason) do
    "`[#{action}]` Didn't apply: #{Resolution.truncate(error_summary(reason), 160)}"
  end

  defp error_summary({:discord_http, _status, message}) when is_binary(message), do: message
  defp error_summary({:rate_limited, _message}), do: "Discord is rate limiting requests."
  defp error_summary({:network, _reason}), do: "Couldn't reach Discord."
  defp error_summary(other), do: inspect(other)

  defp spam_reason(reasons) do
    reasons
    |> Enum.find(fn reason -> (reason_field(reason, "label") || "") =~ ~r/spam/i end)
    |> case do
      nil -> nil
      reason -> reason_field(reason, "reason")
    end
  end

  defp parse_reason(value) when is_binary(value) do
    case Integer.parse(value) do
      {reason, ""} -> reason
      _other -> nil
    end
  end

  defp parse_reason(_value), do: nil

  defp reason_field(reason, key) when is_map(reason) do
    case Map.get(reason, key) do
      value when is_binary(value) -> value
      value when is_integer(value) -> value
      _other -> nil
    end
  end

  defp reason_field(_reason, _key), do: nil

  defp selected_value([value | _rest]) when is_binary(value), do: value
  defp selected_value(value) when is_binary(value), do: value
  defp selected_value(_value), do: nil

  defp nil_if_empty(""), do: nil
  defp nil_if_empty(value), do: value

  defp modal_target(custom_id, prefix) do
    custom_id |> String.replace_prefix(prefix, "") |> parse_user_id()
  end

  defp modal_custom_id(%{"data" => %{"custom_id" => id}}) when is_binary(id), do: id
  defp modal_custom_id(%{data: %{custom_id: id}}) when is_binary(id), do: id
  defp modal_custom_id(_interaction), do: nil

  defp parse_component(interaction) do
    custom_id = modal_custom_id(interaction)

    with true <- is_binary(custom_id),
         true <- String.starts_with?(custom_id, @panel_prefix),
         ["friends" | rest] <- String.split(custom_id, ":"),
         {:ok, mode, action, target_id} <- parse_action_parts(rest, interaction) do
      {:ok, mode, action, target_id}
    else
      _other -> :error
    end
  end

  defp parse_action_parts(["target"], interaction) do
    with {:ok, id} <- select_value(interaction) do
      {:ok, :target, "target", id}
    end
  end

  defp parse_action_parts([verb, action, target], _interaction) do
    with {:ok, mode} <- parse_mode(verb),
         {:ok, target_id} <- parse_user_id(target) do
      {:ok, mode, action, target_id}
    end
  end

  defp parse_action_parts([action, target], _interaction) do
    with {:ok, target_id} <- parse_user_id(target) do
      {:ok, :do, action, target_id}
    end
  end

  defp parse_action_parts(_rest, _interaction), do: :error

  defp parse_mode("do"), do: {:ok, :do}
  defp parse_mode("confirm"), do: {:ok, :confirm}
  defp parse_mode(_verb), do: :error

  defp select_value(interaction) do
    values =
      case interaction do
        %{"data" => %{"values" => values}} when is_list(values) -> values
        %{data: %{values: values}} when is_list(values) -> values
        _other -> []
      end

    case values do
      [value | _rest] -> parse_user_id(value)
      _other -> :error
    end
  end

  defp modal_fields(interaction) do
    components =
      case interaction do
        %{"data" => %{"components" => components}} when is_list(components) -> components
        %{data: %{components: components}} when is_list(components) -> components
        _other -> []
      end

    collect_components(components, %{})
  end

  defp collect_components(components, acc) when is_list(components) do
    Enum.reduce(components, acc, &collect_component/2)
  end

  defp collect_component(%{} = component, acc) do
    custom_id = field(component, :custom_id)
    values = field(component, :values)
    value = field(component, :value)

    acc =
      cond do
        is_binary(custom_id) and is_list(values) -> Map.put(acc, custom_id, values)
        is_binary(custom_id) and not is_nil(value) -> Map.put(acc, custom_id, value)
        true -> acc
      end

    nested = field(component, :components)
    inner = field(component, :component)

    cond do
      is_list(nested) -> collect_components(nested, acc)
      is_map(inner) -> collect_component(inner, acc)
      true -> acc
    end
  end

  defp collect_component(_component, acc), do: acc

  defp field(%{} = map, key) do
    case Map.fetch(map, key) do
      {:ok, value} -> value
      :error -> Map.get(map, Atom.to_string(key))
    end
  end

  # --- command parsing ------------------------------------------------------

  defp parse_command(%{"data" => %{"options" => [option | _rest]}}) when is_map(option),
    do: split_command(option)

  defp parse_command(%{data: %{options: [option | _rest]}}) when is_map(option),
    do: split_command(option)

  defp parse_command(_interaction), do: {"panel", %{}}

  defp split_command(option) do
    name = field(option, :name) |> to_string()

    if field(option, :type) == 1 or name in subcommand_names() do
      {name, options_map(field(option, :options) || [])}
    else
      {"panel", options_map([option])}
    end
  end

  defp subcommand_names, do: Enum.map(@options, & &1.name)

  defp options_map(options) when is_list(options) do
    Map.new(options, fn option ->
      name =
        case option do
          %{"name" => name} -> name
          %{name: name} -> to_string(name)
          _ -> nil
        end

      value =
        case option do
          %{"value" => value} -> value
          %{value: value} -> value
          _ -> nil
        end

      {name, value}
    end)
  end

  defp options_map(_options), do: %{}

  defp parse_user_id(value) when is_binary(value) do
    trimmed = String.trim(value)

    cond do
      match = Regex.run(~r/^<@!?(\d+)>$/, trimmed) ->
        parse_snowflake(Enum.at(match, 1))

      Regex.match?(~r/^\d{15,21}$/, trimmed) ->
        parse_snowflake(trimmed)

      true ->
        :error
    end
  end

  defp parse_user_id(_value), do: :error

  defp parse_snowflake(value) do
    case Integer.parse(value) do
      {id, ""} when id > 0 -> {:ok, id}
      _other -> :error
    end
  end

  # --- presentation ---------------------------------------------------------

  defp format_relationships(relationships) do
    if relationships == [] do
      "`[friends]` You have no Discord relationships to show."
    else
      groups =
        relationships
        |> Enum.group_by(fn relationship -> relationship_type(Map.get(relationship, "type")) end)
        |> Enum.sort_by(fn {type, _} -> type end)

      lines =
        Enum.flat_map(groups, fn {type, entries} ->
          header = "**#{type}**"

          entries =
            entries |> Enum.map(&relationship_line/1) |> Enum.reject(&is_nil/1) |> Enum.sort()

          if entries == [], do: [], else: [header | entries]
        end)

      text = Enum.join(lines, "\n")

      truncated =
        if String.length(text) > 1900, do: String.slice(text, 0, 1897) <> "…", else: text

      "`[friends]` " <> truncated
    end
  end

  defp relationship_line(%{"id" => id} = relationship) do
    user = Map.get(relationship, "user") || %{}

    username =
      Map.get(user, "global_name") || Map.get(user, "username") ||
        Map.get(relationship, "username")

    cond do
      is_binary(username) and username != "" -> "- #{username} (`#{id}`)"
      is_binary(id) -> "- `#{id}`"
      true -> nil
    end
  end

  defp relationship_line(_relationship), do: nil

  defp relationship_type(1), do: "Friends"
  defp relationship_type(2), do: "Blocked"
  defp relationship_type(3), do: "Incoming requests"
  defp relationship_type(4), do: "Outgoing requests"
  defp relationship_type(5), do: "Implicit"
  defp relationship_type(6), do: "Suggestions"
  defp relationship_type(_), do: "Other"

  defp success_text("accept", id), do: "Accepted the friend request from <@#{id}>."
  defp success_text("reject", id), do: "Rejected the friend request from <@#{id}>."
  defp success_text("cancel", id), do: "Cancelled the friend request to <@#{id}>."
  defp success_text("remove", id), do: "Removed <@#{id}> from your friends."
  defp success_text("block", id), do: "Blocked <@#{id}>."
  defp success_text("unblock", id), do: "Unblocked <@#{id}>."
  defp success_text("ignore", id), do: "Ignoring <@#{id}>."
  defp success_text("unignore", id), do: "No longer ignoring <@#{id}>."
  defp success_text("nickname", id), do: "Updated the nickname for <@#{id}>."

  defp nickname_request(id, nickname, opts) when is_binary(nickname) do
    trimmed = String.trim(nickname)

    if String.length(trimmed) in 1..32 do
      DiscordUserApi.set_nickname(id, trimmed, opts)
    else
      {:error, {:invalid_nickname, "Nickname must be 1-32 characters."}}
    end
  end

  defp nickname_request(_id, _nickname, _opts),
    do: {:error, {:invalid_nickname, "Nickname must be 1-32 characters."}}

  defp reauth_message(
         prefix \\ "Connect your Discord account with the required Social SDK scopes"
       ) do
    {:ephemeral,
     Resolution.message("friends", prefix <> ".", [
       "Run the Discord install flow at #{Resolution.install_url()} and approve the Social SDK permissions.",
       "Verify your ACW account has Discord linked at #{Resolution.connections_url()}.",
       "Then run `/friends` again."
     ])}
  end

  defp error_message(:not_installed), do: reauth_message()
  defp error_message(:reauth_required), do: reauth_message("Reconnect your Discord account")

  defp error_message({:invalid_nickname, message}),
    do:
      {:ephemeral,
       Resolution.message("friends", message, ["Choose a nickname between 1 and 32 characters."])}

  defp error_message({:discord_http, 403, message}),
    do:
      {:ephemeral,
       Resolution.message(
         "friends",
         "Discord refused the request (HTTP 403: #{Resolution.truncate(message, 120)}). Your account may lack the required scopes.",
         [
           "Reinstall the Discord app at #{Resolution.install_url()} and approve the Social SDK relationship permissions.",
           "Make sure the friend request or relationship still exists in Discord, then retry."
         ]
       )}

  defp error_message({:discord_http, 400, message}),
    do:
      {:ephemeral,
       Resolution.message(
         "friends",
         "Discord didn't apply that: #{Resolution.truncate(message, 140)}.",
         [
           "Check the current state with `/friends status` or by opening `/friends` again.",
           "Friend limit 1,000 per account; blocked users must be unblocked first."
         ]
       )}

  defp error_message({:discord_http, status, message}),
    do:
      {:ephemeral,
       Resolution.message(
         "friends",
         "Discord returned HTTP #{status}: #{Resolution.truncate(message, 160)}.",
         [
           "Retry in a moment.",
           "If this persists, reconnect at #{Resolution.install_url()} and check Discord's status."
         ]
       )}

  defp error_message({:rate_limited, _message}),
    do:
      {:ephemeral,
       Resolution.message(
         "friends",
         "Discord is rate limiting requests.",
         ["Wait a minute and try again. Avoid sending repeated requests in a row."]
       )}

  defp error_message({:network, _reason}),
    do:
      {:ephemeral,
       Resolution.message(
         "friends",
         "Couldn't reach Discord.",
         [
           "Try again in a moment. If it keeps failing, check the bot's connection status at https://status.acw.rest/."
         ]
       )}

  defp error_message(other),
    do:
      {:ephemeral,
       Resolution.message(
         "friends",
         "Unexpected failure: #{Resolution.truncate(inspect(other), 160)}",
         [
           "Retry the command.",
           "If it keeps failing, reconnect at #{Resolution.install_url()}."
         ]
       )}
end

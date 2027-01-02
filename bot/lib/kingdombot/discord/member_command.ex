defmodule Kingdombot.Discord.MemberCommand do
  @moduledoc """
  Unified `/member` moderator command for the configured server.

  Actions: `info`, `add_role`, `remove_role`, `timeout`, `remove_timeout`,
  `kick`, `ban`, `unban`, `quarantine`, `unquarantine`. Each action checks
  the invoking member's Discord permission (or configured owner).
  """

  import Bitwise

  alias Kingdombot.Discord.{
    Access,
    DiscordApi,
    Ids,
    ModerationCommands,
    ModerationLog,
    Owner,
    Quarantine,
    Resolution
  }

  @manage_roles_bit 1 <<< 28
  @moderate_members_bit 1 <<< 40
  @kick_members_bit 1 <<< 1
  @ban_members_bit 1 <<< 2

  @options [
    %{
      name: "action",
      description: "Member action to perform.",
      type: 3,
      required: true,
      choices: [
        %{name: "Info", value: "info"},
        %{name: "Add role", value: "add_role"},
        %{name: "Remove role", value: "remove_role"},
        %{name: "Timeout", value: "timeout"},
        %{name: "Remove timeout", value: "remove_timeout"},
        %{name: "Kick", value: "kick"},
        %{name: "Ban", value: "ban"},
        %{name: "Unban", value: "unban"},
        %{name: "Quarantine", value: "quarantine"},
        %{name: "Unquarantine", value: "unquarantine"}
      ]
    },
    %{
      name: "user",
      description: "Target user ID or mention.",
      type: 3,
      required: true,
      max_length: 32
    },
    %{
      name: "role",
      description: "Role ID or mention (for role actions).",
      type: 3,
      required: false,
      max_length: 32
    },
    %{
      name: "duration_minutes",
      description: "Timeout length in minutes (1-40320).",
      type: 4,
      required: false,
      min_value: 1,
      max_value: 40_320
    },
    %{name: "reason", description: "Audit log reason.", type: 3, required: false, max_length: 500}
  ]

  @spec options() :: [map()]
  def options, do: @options

  @spec handle(map() | struct(), keyword()) :: {:ephemeral, String.t()}
  def handle(interaction, opts \\ []) do
    user_id = Owner.interaction_user_id(interaction)
    options = options_map(interaction)
    action = Map.get(options, "action")

    cond do
      is_nil(user_id) ->
        {:ephemeral,
         Resolution.message("member", "Couldn't identify your Discord user.", [
           "Retry `/member` from the server after updating the app commands at #{Resolution.install_url()}."
         ])}

      not Access.authorized?(user_id, opts) ->
        {:ephemeral,
         Resolution.message(
           "member",
           "Only members of the configured Discord server can use `/member`.",
           [
             "Join the configured Discord server with this Discord account, then retry.",
             "Reinstall the server app at #{Resolution.install_url()} if the command is missing."
           ]
         )}

      not is_binary(action) ->
        {:ephemeral,
         Resolution.message("member", "Choose a `/member` action.", [
           "Pick one of the available actions such as `info`, `kick`, `ban`, or `timeout`.",
           "Update the command definitions by reinstalling at #{Resolution.install_url()}."
         ])}

      not permitted?(interaction, action) ->
        {:ephemeral,
         Resolution.message(
           "member",
           "You need the required Discord permission for `#{action}`.",
           [
             "Ask a server administrator to grant the matching permission in this server.",
             "Discord requires Manage Roles for role changes, Kick Members for kicks, Ban Members for bans, and Moderate Members for timeouts/quarantine."
           ]
         )}

      true ->
        execute(action, interaction, options, opts)
    end
  end

  defp permitted?(_interaction, "info"), do: true

  defp permitted?(interaction, action) do
    mask =
      case action do
        value when value in ["add_role", "remove_role"] -> @manage_roles_bit
        "kick" -> @kick_members_bit
        value when value in ["ban", "unban"] -> @ban_members_bit
        _other -> @moderate_members_bit
      end

    ModerationCommands.authorized?(interaction, mask)
  end

  defp execute(action, interaction, options, opts) do
    with {:ok, guild_id} <- guild_id(interaction),
         {:ok, target_id} <- parse_id(Map.get(options, "user")) do
      reason = Map.get(options, "reason") || "Action via /member"
      actor_id = Owner.interaction_user_id(interaction)

      case action do
        "info" -> member_info(guild_id, target_id, opts)
        "add_role" -> role_action(:add, guild_id, target_id, options, reason, opts)
        "remove_role" -> role_action(:remove, guild_id, target_id, options, reason, opts)
        "timeout" -> timeout_action(guild_id, target_id, options, reason, actor_id, opts)
        "remove_timeout" -> remove_timeout_action(guild_id, target_id, reason, actor_id, opts)
        "kick" -> kick_action(guild_id, target_id, reason, actor_id, opts)
        "ban" -> ban_action(guild_id, target_id, reason, actor_id, opts)
        "unban" -> unban_action(guild_id, target_id, reason, opts)
        "quarantine" -> quarantine_action(guild_id, target_id, options, reason, actor_id, opts)
        "unquarantine" -> unquarantine_action(guild_id, target_id, reason, actor_id, opts)
        _other -> {:ephemeral, "`[member]` Unknown action."}
      end
    else
      :error ->
        {:ephemeral,
         Resolution.message("member", "Provide a valid target user ID or mention.", [
           "Pass a numeric Discord user ID or mention such as `<@123456789012345678>`.",
           "Make sure the user is in this server before running `/member`."
         ])}
    end
  end

  defp member_info(guild_id, user_id, opts) do
    api = api(opts)

    case api.get_member(guild_id, user_id) do
      {:ok, member} ->
        roles = Map.get(member, :roles) || []
        role_text = if roles == [], do: "none", else: Enum.map_join(roles, ", ", &"<@&#{&1}>")
        username = member_username(member)
        {:ephemeral, "`[member]` #{username} (`#{user_id}`)\n`[roles]` #{role_text}"}

      {:error, reason} ->
        action_failed(reason)

      other ->
        unexpected_failure(other)
    end
  end

  defp role_action(action, guild_id, user_id, options, reason, opts) do
    api = api(opts)

    with {:ok, role_id} <- parse_id(Map.get(options, "role")) do
      result =
        case action do
          :add -> api.add_member_role(guild_id, user_id, role_id, reason)
          :remove -> api.remove_member_role(guild_id, user_id, role_id, reason)
        end

      case result do
        value when value in [:ok, {:ok}] ->
          text = if action == :add, do: "Added", else: "Removed"
          {:ephemeral, "`[member]` #{text} role <@&#{role_id}> for <@#{user_id}>."}

        {:ok, _value} ->
          text = if action == :add, do: "Added", else: "Removed"
          {:ephemeral, "`[member]` #{text} role <@&#{role_id}> for <@#{user_id}>."}

        {:error, reason} ->
          action_failed(reason)

        other ->
          unexpected_failure(other)
      end
    else
      :error ->
        {:ephemeral,
         Resolution.message("member", "Provide a valid role ID or mention.", [
           "Pass a numeric Discord role ID or mention such as `<@&123456789012345678>`.",
           "Use `/member info` to confirm the target user exists in this server."
         ])}
    end
  end

  defp timeout_action(guild_id, user_id, options, reason, actor_id, opts) do
    api = api(opts)

    case Map.get(options, "duration_minutes") do
      minutes when is_integer(minutes) and minutes in 1..40_320 ->
        seconds = minutes * 60

        case api.timeout_member(guild_id, user_id, seconds, reason) do
          value when value in [:ok, {:ok}] or (is_tuple(value) and elem(value, 0) == :ok) ->
            maybe_log_timeout(user_id, seconds, reason, actor_id, opts)
            {:ephemeral, "`[member]` Timed out <@#{user_id}> for #{minutes} minute(s)."}

          {:error, reason} ->
            action_failed(reason)

          other ->
            unexpected_failure(other)
        end

      _other ->
        {:ephemeral,
         Resolution.message("member", "Provide duration_minutes between 1 and 40320.", [
           "Use minutes from 1 (one minute) up to 40320 (one week).",
           "For longer removals, use a temporary ban through `/exclude`."
         ])}
    end
  end

  defp remove_timeout_action(guild_id, user_id, reason, actor_id, opts) do
    api = api(opts)

    case api.remove_timeout(guild_id, user_id, reason) do
      value when value in [:ok, {:ok}] or (is_tuple(value) and elem(value, 0) == :ok) ->
        maybe_log(
          "**Timeout removed**\n\n**User:** <@#{user_id}> (`#{user_id}`)\n**Moderator:** <@#{actor_id}>",
          opts
        )

        {:ephemeral, "`[member]` Removed timeout from <@#{user_id}>."}

      {:error, reason} ->
        action_failed(reason)

      other ->
        unexpected_failure(other)
    end
  end

  defp kick_action(guild_id, user_id, reason, actor_id, opts) do
    api = api(opts)

    case api.kick_member(guild_id, user_id, reason) do
      value when value in [:ok, {:ok}] or (is_tuple(value) and elem(value, 0) == :ok) ->
        maybe_log(
          "**Member kicked**\n\n**User:** <@#{user_id}> (`#{user_id}`)\n**Moderator:** <@#{actor_id}>\n**Reason:** #{reason}",
          opts
        )

        {:ephemeral, "`[member]` Kicked <@#{user_id}>."}

      {:error, reason} ->
        action_failed(reason)

      other ->
        unexpected_failure(other)
    end
  end

  defp ban_action(guild_id, user_id, reason, actor_id, opts) do
    api = api(opts)

    case api.ban_member(guild_id, user_id, reason) do
      value when value in [:ok, {:ok}] or (is_tuple(value) and elem(value, 0) == :ok) ->
        maybe_log(
          "**Member banned**\n\n**User:** <@#{user_id}> (`#{user_id}`)\n**Moderator:** <@#{actor_id}>\n**Reason:** #{reason}",
          opts
        )

        {:ephemeral, "`[member]` Banned <@#{user_id}>."}

      {:error, reason} ->
        action_failed(reason)

      other ->
        unexpected_failure(other)
    end
  end

  defp unban_action(guild_id, user_id, reason, opts) do
    api = api(opts)

    case api.unban_member(guild_id, user_id, reason) do
      value when value in [:ok, {:ok}] or (is_tuple(value) and elem(value, 0) == :ok) ->
        {:ephemeral, "`[member]` Unbanned `#{user_id}`."}

      {:error, reason} ->
        action_failed(reason)

      other ->
        unexpected_failure(other)
    end
  end

  defp quarantine_action(guild_id, user_id, options, reason, actor_id, opts) do
    duration =
      case Map.get(options, "duration_minutes") do
        minutes when is_integer(minutes) and minutes in 1..40_320 -> minutes * 60
        _other -> nil
      end

    quarantine_opts =
      opts
      |> Keyword.put(:reason, reason)
      |> Keyword.put(:moderator_id, actor_id)
      |> maybe_put_duration(duration)

    case Quarantine.quarantine(guild_id, user_id, quarantine_opts) do
      {:ok, record} ->
        {:ephemeral,
         "`[member]` Quarantined <@#{user_id}> and saved #{length(record.previous_roles)} role(s)."}

      {:error, :already_quarantined} ->
        {:ephemeral,
         Resolution.message("member", "<@#{user_id}> is already quarantined.", [
           "Use `/member unquarantine` first if you need to reset the quarantine.",
           "Check the quarantine record before applying another timeout."
         ])}

      {:error, reason} ->
        action_failed(reason)
    end
  end

  defp unquarantine_action(guild_id, user_id, reason, actor_id, opts) do
    case Quarantine.release(
           guild_id,
           user_id,
           opts |> Keyword.put(:reason, reason) |> Keyword.put(:moderator_id, actor_id)
         ) do
      {:ok, record} ->
        {:ephemeral,
         "`[member]` Released <@#{user_id}> and restored #{length(record.previous_roles)} role(s)."}

      {:error, :not_quarantined} ->
        {:ephemeral,
         Resolution.message("member", "<@#{user_id}> is not quarantined.", [
           "Confirm the user ID with `/member info`.",
           "Use `/member quarantine` first if you intended to quarantine this member."
         ])}

      {:error, reason} ->
        action_failed(reason)
    end
  end

  defp action_failed(reason) do
    {:ephemeral,
     Resolution.message("member", "Failed: #{format_error(reason)}", [
       "Check the bot's role position and permissions in Server Settings → Roles; it must be above the target.",
       "Verify the target user and role IDs still exist in this server.",
       "Review Discord's error above, then retry the action."
     ])}
  end

  defp unexpected_failure(other) do
    {:ephemeral,
     Resolution.message(
       "member",
       "Unexpected failure: #{Resolution.truncate(inspect(other), 160)}",
       [
         "Retry the action.",
         "If it keeps failing, check the bot status at https://status.acw.rest/."
       ]
     )}
  end

  defp maybe_log_timeout(user_id, seconds, reason, actor_id, opts) do
    if Keyword.get(opts, :log, true) do
      ModerationLog.timeout_applied(user_id, seconds, reason, moderator_id: actor_id)
    end

    :ok
  end

  defp maybe_log(text, opts) do
    if Keyword.get(opts, :log, true), do: ModerationLog.log(text, opts)
    :ok
  end

  defp member_username(member) do
    case Map.get(member, :user) do
      %{username: username} when is_binary(username) and username != "" -> username
      %{"username" => username} when is_binary(username) and username != "" -> username
      _other -> "unknown"
    end
  end

  defp guild_id(%{"guild_id" => id}), do: parse_id(id)
  defp guild_id(%{guild_id: id}), do: parse_id(id)
  defp guild_id(_interaction), do: :error

  defp parse_id(value) do
    value =
      case value do
        %{"id" => id} -> id
        %{id: id} -> id
        other -> other
      end

    trimmed = if is_binary(value), do: String.trim(value), else: value

    if is_binary(trimmed) do
      case Regex.run(~r/^<@!?(\d+)>$/, trimmed) do
        [_, id] -> parse_ids(id)
        _other -> parse_ids(trimmed)
      end
    else
      :error
    end
  end

  defp parse_ids(value) do
    case Ids.parse(value) do
      {:ok, id} when is_integer(id) and id > 0 -> {:ok, id}
      _other -> :error
    end
  end

  defp options_map(%{"data" => %{"options" => options}}) when is_list(options),
    do: to_map(options)

  defp options_map(%{data: %{options: options}}) when is_list(options), do: to_map(options)
  defp options_map(_interaction), do: %{}

  defp to_map(options) do
    Map.new(options, fn option ->
      name =
        case option do
          %{"name" => name} -> name
          %{name: name} -> to_string(name)
          _other -> nil
        end

      value =
        case option do
          %{"value" => value} -> value
          %{value: value} -> value
          _other -> nil
        end

      {name, value}
    end)
  end

  defp maybe_put_duration(opts, nil), do: opts
  defp maybe_put_duration(opts, seconds), do: Keyword.put(opts, :duration_seconds, seconds)

  defp api(opts),
    do: Keyword.get(opts, :api, Application.get_env(:kingdombot, :discord_api, DiscordApi))

  defp format_error(%Nostrum.Error.ApiError{status_code: status, response: response}) do
    message =
      case response do
        %{message: message} when is_binary(message) -> message
        %{"message" => message} when is_binary(message) -> message
        _other -> nil
      end

    if message, do: "HTTP #{status} (#{message})", else: "HTTP #{status}"
  end

  defp format_error(reason) when is_binary(reason), do: reason
  defp format_error(reason), do: inspect(reason)
end

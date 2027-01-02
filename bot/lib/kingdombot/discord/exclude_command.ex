defmodule Kingdombot.Discord.ExcludeCommand do
  @moduledoc """
  Self-service server exclusion via `/exclude`.

  `/exclude` opens a modal where the invoking member picks `Timeout` or
  `Temporary ban`. Because Discord cannot open a modal directly from a modal
  submission, the action submission answers with an ephemeral message and a
  button that opens the action-specific duration modal (`exclude_timeout_modal`
  or `exclude_temp_ban_modal`). Both durations are limited to at most one week.

  Timeouts use Discord's native timeout. Temporary bans are stored in
  `ExcludeStore` so `sweep/2` unbans the member once the deadline passes.
  """

  require Logger

  alias Kingdombot.Discord.{DiscordApi, ExcludeStore, Ids, ModerationLog, Owner}

  @action_modal_id "exclude_action_modal"
  @timeout_modal_id "exclude_timeout_modal"
  @temp_ban_modal_id "exclude_temp_ban_modal"
  @duration_button_prefix "exclude_duration:"
  @max_seconds 7 * 24 * 60 * 60
  @min_seconds 60

  @durations [
    %{label: "10 minutes", value: "600"},
    %{label: "1 hour", value: "3600"},
    %{label: "6 hours", value: "21600"},
    %{label: "12 hours", value: "43200"},
    %{label: "1 day", value: "86400"},
    %{label: "3 days", value: "259200"},
    %{label: "7 days", value: "604800"}
  ]

  @type result :: {:ephemeral, String.t()} | {:modal, map()}

  @doc "Returns the action-choice modal data for `/exclude`."
  @spec action_modal() :: map()
  def action_modal do
    %{
      custom_id: @action_modal_id,
      title: "Self-exclude",
      components: [
        label(
          "Action",
          "Choose to time yourself out or temporarily ban yourself.",
          %{
            type: 3,
            custom_id: "exclude_action",
            placeholder: "Choose timeout or temporary ban",
            min_values: 1,
            max_values: 1,
            required: true,
            options: [
              %{
                label: "Timeout",
                value: "timeout",
                description: "Time yourself out for up to one week."
              },
              %{
                label: "Temporary ban",
                value: "temp_ban",
                description: "Ban yourself for up to one week, then automatically unban."
              }
            ]
          }
        )
      ]
    }
  end

  @doc "Returns the duration modal for a chosen action (`timeout` or `temp_ban`)."
  @spec duration_modal(String.t()) :: map()
  def duration_modal("timeout") do
    %{
      custom_id: @timeout_modal_id,
      title: "Timeout duration",
      components: [
        label(
          "Duration",
          "Pick how long you want to be timed out (maximum one week).",
          duration_select()
        )
      ]
    }
  end

  def duration_modal("temp_ban") do
    %{
      custom_id: @temp_ban_modal_id,
      title: "Temporary ban duration",
      components: [
        label(
          "Duration",
          "Pick how long you want to be banned (maximum one week).",
          duration_select()
        )
      ]
    }
  end

  defp duration_select do
    %{
      type: 3,
      custom_id: "exclude_duration",
      placeholder: "Choose a duration (up to 7 days)",
      min_values: 1,
      max_values: 1,
      required: true,
      options: @durations
    }
  end

  @doc "Handles the `/exclude` slash command by opening the action modal."
  @spec handle(map() | struct(), keyword()) :: result()
  def handle(interaction, _opts \\ []) do
    if guild_id(interaction) != :error do
      {:modal, action_modal()}
    else
      {:ephemeral, "`[exclude]` This command can only be used in the server."}
    end
  end

  @doc "Handles the `Set duration` button that opens the action-specific modal."
  @spec handle_component(map() | struct(), keyword()) :: result()
  def handle_component(interaction, _opts \\ []) do
    custom_id = component_custom_id(interaction)

    with true <- is_binary(custom_id),
         true <- String.starts_with?(custom_id, @duration_button_prefix),
         rest <- String.trim_leading(custom_id, @duration_button_prefix),
         [action_string, user_id_string] <- String.split(rest, ":", parts: 2),
         {:ok, action} <- parse_action(action_string),
         {:ok, expected_user_id} <- parse_id(user_id_string),
         user_id when is_integer(user_id) <- Owner.interaction_user_id(interaction) do
      if user_id == expected_user_id do
        {:modal, duration_modal(action)}
      else
        {:ephemeral, "`[exclude]` Only the member who ran /exclude can use this button."}
      end
    else
      _other -> {:ephemeral, "`[exclude]` This button is no longer valid."}
    end
  end

  @doc """
  Handles the `/exclude` modals. The action modal returns an ephemeral message
  with the action-specific duration button; duration modals execute the
  timeout or temporary ban.
  """
  @spec handle_modal_submit(map() | struct(), keyword()) :: tuple()
  def handle_modal_submit(interaction, opts \\ []) do
    case modal_custom_id(interaction) do
      @action_modal_id -> action_submitted(interaction)
      @timeout_modal_id -> duration_submitted(interaction, "timeout", opts)
      @temp_ban_modal_id -> duration_submitted(interaction, "temp_ban", opts)
      _other -> {:ephemeral, "`[exclude]` This modal is no longer supported."}
    end
  end

  defp action_submitted(interaction) do
    action = interaction |> modal_fields() |> Map.get("exclude_action") |> selected_value()

    with {:ok, action} <- parse_action(action),
         {:ok, _guild_id} <- guild_id(interaction),
         user_id when is_integer(user_id) <- Owner.interaction_user_id(interaction) do
      button = %{
        type: 1,
        components: [
          %{
            type: 2,
            style: 1,
            label: "Set duration",
            custom_id: "#{@duration_button_prefix}#{action}:#{user_id}"
          }
        ]
      }

      {:ephemeral,
       "`[exclude]` #{action_label(action)} selected. Choose how long it should last.", [button]}
    else
      _other -> {:ephemeral, "`[exclude]` Choose timeout or temporary ban."}
    end
  end

  defp duration_submitted(interaction, action, opts) do
    duration = interaction |> modal_fields() |> Map.get("exclude_duration") |> selected_value()

    with {:ok, seconds} <- parse_duration(duration),
         {:ok, guild_id} <- guild_id(interaction),
         user_id when is_integer(user_id) <- Owner.interaction_user_id(interaction) do
      apply_exclusion(action, guild_id, user_id, seconds, opts)
    else
      {:error, message} -> {:ephemeral, "`[exclude]` #{message}"}
      _other -> {:ephemeral, "`[exclude]` Choose a duration up to one week."}
    end
  end

  defp apply_exclusion("timeout", guild_id, user_id, seconds, opts) do
    api = api(opts)
    reason = "Self-timeout via /exclude"

    case api.timeout_member(guild_id, user_id, seconds, reason) do
      result when result in [:ok, {:ok}] ->
        timeout_success(guild_id, user_id, seconds, opts)

      {:ok, _member} ->
        timeout_success(guild_id, user_id, seconds, opts)

      {:error, reason} ->
        {:ephemeral, "`[exclude]` Couldn't time you out: #{format_error(reason)}"}

      other ->
        {:ephemeral, "`[exclude]` Couldn't time you out: #{inspect(other)}"}
    end
  end

  defp apply_exclusion("temp_ban", guild_id, user_id, seconds, opts) do
    api = api(opts)
    store = Keyword.get(opts, :store, ExcludeStore)
    now = Keyword.get(opts, :now, DateTime.utc_now())
    expires_at = DateTime.add(now, seconds, :second)
    reason = "Temporary self-ban via /exclude"

    case api.ban_member(guild_id, user_id, reason) do
      result when result in [:ok, {:ok}] ->
        ExcludeStore.put(guild_id, user_id, expires_at, store)
        ban_success(guild_id, user_id, seconds, expires_at, opts)

      {:ok, _body} ->
        ExcludeStore.put(guild_id, user_id, expires_at, store)
        ban_success(guild_id, user_id, seconds, expires_at, opts)

      {:error, reason} ->
        {:ephemeral, "`[exclude]` Couldn't ban you: #{format_error(reason)}"}

      other ->
        {:ephemeral, "`[exclude]` Couldn't ban you: #{inspect(other)}"}
    end
  end

  defp timeout_success(guild_id, user_id, seconds, opts) do
    maybe_log(
      "**Self-timeout**\n\n**User:** <@#{user_id}> (`#{user_id}`)\n**Duration:** #{duration_text(seconds)}",
      opts
    )

    Kingdombot.Sentry.count("discord.exclude_command", %{action: "timeout", outcome: "success"})

    Logger.info("Member self-timed-out",
      discord_guild_id: guild_id,
      discord_user_id: user_id,
      duration_seconds: seconds
    )

    {:ephemeral, "`[exclude]` Timed yourself out for #{duration_text(seconds)}."}
  end

  defp ban_success(guild_id, user_id, seconds, expires_at, opts) do
    maybe_log(
      "**Self temporary ban**\n\n**User:** <@#{user_id}> (`#{user_id}`)\n**Duration:** #{duration_text(seconds)}\n**Unban:** <t:#{DateTime.to_unix(expires_at, :second)}:f>",
      opts
    )

    Kingdombot.Sentry.count("discord.exclude_command", %{action: "temp_ban", outcome: "success"})

    Logger.info("Member self-temporarily-banned",
      discord_guild_id: guild_id,
      discord_user_id: user_id,
      duration_seconds: seconds,
      expires_at: DateTime.to_iso8601(expires_at)
    )

    {:ephemeral,
     "`[exclude]` Temporarily banned yourself for #{duration_text(seconds)}. You'll be unbanned automatically <t:#{DateTime.to_unix(expires_at, :second)}:R>."}
  end

  @doc """
  Unbans members whose self-imposed temporary ban has expired.

  Returns `%{due, unbanned, errors}`. Failed unbans stay in the store and are
  retried on the next sweep; an already-absent ban (`404` / `10026`) counts as
  complete.
  """
  @spec sweep(DateTime.t(), keyword()) :: %{
          due: non_neg_integer(),
          unbanned: non_neg_integer(),
          errors: non_neg_integer()
        }
  def sweep(now \\ DateTime.utc_now(), opts \\ []) do
    api = api(opts)
    store = Keyword.get(opts, :store, ExcludeStore)
    limit = Keyword.get(opts, :limit, 100)
    due = ExcludeStore.list_due(now, limit, store)
    initial = %{due: length(due), unbanned: 0, errors: 0}

    Enum.reduce(due, initial, fn record, acc ->
      case api.unban_member(record.guild_id, record.user_id, "Temporary self-ban expired") do
        result when result in [:ok, {:ok}] ->
          ExcludeStore.delete(record.guild_id, record.user_id, store)
          %{acc | unbanned: acc.unbanned + 1}

        {:ok, _body} ->
          ExcludeStore.delete(record.guild_id, record.user_id, store)
          %{acc | unbanned: acc.unbanned + 1}

        {:error, reason} ->
          if not_found_error?(reason) do
            ExcludeStore.delete(record.guild_id, record.user_id, store)
            %{acc | unbanned: acc.unbanned + 1}
          else
            Logger.warning(
              "Could not unban self-excluded member #{record.user_id} in guild #{record.guild_id}: #{inspect(reason)}"
            )

            %{acc | errors: acc.errors + 1}
          end

        other ->
          Logger.warning(
            "Unexpected unban response for member #{record.user_id}: #{inspect(other)}"
          )

          %{acc | errors: acc.errors + 1}
      end
    end)
  end

  defp label(label, description, component) do
    %{
      type: 18,
      label: label,
      description: description,
      component: component
    }
  end

  defp api(opts) do
    Keyword.get(opts, :api, Application.get_env(:kingdombot, :discord_api, DiscordApi))
  end

  defp maybe_log(text, opts) do
    if Keyword.get(opts, :log, true) do
      ModerationLog.log(text, opts)
    end

    :ok
  end

  defp parse_action(value) when value in ["timeout", "temp_ban"], do: {:ok, value}
  defp parse_action(_value), do: :error

  defp parse_duration(value) when is_binary(value) do
    case Integer.parse(value) do
      {seconds, ""} when seconds >= @min_seconds and seconds <= @max_seconds -> {:ok, seconds}
      _other -> {:error, "Choose a duration between 1 minute and one week."}
    end
  end

  defp parse_duration(_value), do: {:error, "Choose a duration up to one week."}

  defp duration_text(seconds) when is_integer(seconds) do
    cond do
      rem(seconds, 86_400) == 0 -> pluralize(div(seconds, 86_400), "day")
      rem(seconds, 3600) == 0 -> pluralize(div(seconds, 3600), "hour")
      rem(seconds, 60) == 0 -> pluralize(div(seconds, 60), "minute")
      true -> "#{seconds} seconds"
    end
  end

  defp pluralize(1, unit), do: "1 #{unit}"
  defp pluralize(count, unit), do: "#{count} #{unit}s"

  defp action_label("timeout"), do: "Timeout"
  defp action_label("temp_ban"), do: "Temporary ban"

  defp selected_value([value | _rest]) when is_binary(value), do: value
  defp selected_value(value) when is_binary(value), do: value
  defp selected_value(_value), do: nil

  defp guild_id(%{"guild_id" => id}), do: parse_id_result(id)
  defp guild_id(%{guild_id: id}), do: parse_id_result(id)
  defp guild_id(_interaction), do: :error

  defp parse_id_result(value) do
    case Ids.parse(value) do
      {:ok, id} when is_integer(id) -> {:ok, id}
      _other -> :error
    end
  end

  defp parse_id(value) do
    case Ids.parse(value) do
      {:ok, id} -> {:ok, id}
      :error -> :error
    end
  end

  defp modal_custom_id(%{"data" => %{"custom_id" => id}}) when is_binary(id), do: id
  defp modal_custom_id(%{data: %{custom_id: id}}) when is_binary(id), do: id
  defp modal_custom_id(_interaction), do: nil

  defp component_custom_id(%{"data" => %{"custom_id" => id}}) when is_binary(id), do: id
  defp component_custom_id(%{data: %{custom_id: id}}) when is_binary(id), do: id
  defp component_custom_id(_interaction), do: nil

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
      {:ok, value} ->
        value

      :error ->
        Map.get(map, Atom.to_string(key))
    end
  end

  defp not_found_error?(%Nostrum.Error.ApiError{status_code: 404}), do: true

  defp not_found_error?(%Nostrum.Error.ApiError{response: response}) do
    error_code(response) in [10_026, 10_007]
  end

  defp not_found_error?({:error, :not_found}), do: true
  defp not_found_error?(:not_found), do: true
  defp not_found_error?(_reason), do: false

  defp error_code(%{code: code}), do: code
  defp error_code(%{"code" => code}), do: code
  defp error_code(_response), do: nil

  defp format_error(%Nostrum.Error.ApiError{status_code: status}) when is_integer(status) do
    "Discord returned HTTP #{status}"
  end

  defp format_error(reason) when is_binary(reason), do: reason
  defp format_error(reason), do: reason |> inspect() |> String.slice(0, 200)
end

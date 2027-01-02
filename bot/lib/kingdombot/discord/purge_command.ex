defmodule Kingdombot.Discord.PurgeCommand do
  @moduledoc """
  Handles `/purge`.

  The command is registered twice under the same name in two Discord scopes:

    * Global, DM context (DM with the bot): deletes the invoking user's own
      messages from the last 14 days.
    * Guild-scoped in the configured server: a nuclear purge of every message
      in the current channel from every author (requires `MANAGE_MESSAGES`).

  The handler also branches on the interaction's guild ID, so a guild-context
  invocation can never fall back to the DM behavior and vice versa.

  Discord's bulk-delete endpoint only works in guild channels and fails when
  any message is older than 14 days, so messages are deleted one by one. Page
  fetches run at 100 messages per request and overlap with concurrent deletes;
  Nostrum's rate limiter handles Discord's per-route buckets. Messages that
  are already gone (404/10008) count as already cleaned up.
  """

  import Bitwise
  require Logger

  alias Kingdombot.Discord.{
    Access,
    CompanionJobs,
    DiscordApi,
    DiscordUserApi,
    Ids,
    InteractionChannel,
    ModerationCommands,
    Owner,
    Resolution,
    UserTokenStore
  }

  @page_size 100
  @max_age_days 14
  @max_age_seconds @max_age_days * 24 * 60 * 60
  @default_concurrency 10
  @delete_timeout_ms 60_000
  @manage_messages_bit 1 <<< 13

  @type summary :: %{
          deleted: non_neg_integer(),
          already_gone: non_neg_integer(),
          failed: non_neg_integer(),
          fetch_error: term() | nil,
          cutoff: DateTime.t() | nil,
          target: :self | :channel
        }

  @doc "Synchronous command handler returning an ephemeral response."
  @spec handle(map() | struct(), keyword()) :: {:ephemeral, String.t()}
  def handle(interaction, opts \\ []) do
    case interaction_guild_id(interaction) do
      {:ok, _guild_id} -> handle_guild_purge(interaction, opts)
      :error -> handle_dm_purge(interaction, opts)
    end
  end

  @doc "Server-only `/selfpurge`: deletes the invoking user's own messages in this channel."
  @spec handle_self_purge(map() | struct(), keyword()) :: {:ephemeral, String.t()}
  def handle_self_purge(interaction, opts \\ []) do
    with {:ok, _guild_id} <- interaction_guild_id(interaction),
         {:ok, user_id} <- interaction_user_id(interaction),
         {:ok, channel_id} <- interaction_channel_id(interaction) do
      summary = purge(channel_id, user_id, opts)
      {:ephemeral, summary_message(summary)}
    else
      :error ->
        {:ephemeral,
         Resolution.message(
           "purge",
           "This command can only be used in the server.",
           [
             "Run `/selfpurge` inside the server channel whose messages you want to clean up.",
             "DM `/purge` only works in a direct message with the bot or another conversation."
           ]
         )}
    end
  end

  defp handle_dm_purge(interaction, opts) do
    with {:ok, user_id} <- interaction_user_id(interaction),
         {:ok, channel_id} <- interaction_channel_id(interaction) do
      cond do
        not Access.authorized?(user_id, opts) ->
          {:ephemeral,
           Resolution.message(
             "purge",
             "Only members of the configured Discord server can use `/purge` in DMs.",
             [
               "Join the configured Discord server with this Discord account.",
               "If you believe this is wrong, retry after rejoining."
             ]
           )}

        private_channel_context?(interaction) ->
          purge_private_channel(interaction, channel_id, user_id, opts)

        true ->
          summary = purge(channel_id, user_id, opts)
          {:ephemeral, summary_message(summary)}
      end
    else
      :error ->
        {:ephemeral,
         Resolution.message(
           "purge",
           "Couldn't identify your user or this conversation.",
           [
             "Retry from a direct message or group DM.",
             "If it keeps failing, update the app commands by reinstalling at #{Resolution.install_url()}."
           ]
         )}
    end
  end

  defp purge_private_channel(interaction, channel_id, user_id, opts) do
    store = Keyword.get(opts, :store, UserTokenStore)

    case UserTokenStore.get(user_id, store) do
      nil ->
        install_required_message("No Discord authorization is stored for your account.")

      record ->
        if DiscordUserApi.has_scope?(record.scope, [
             "dm_channels.messages.read",
             "dm_channels.messages.write"
           ]) do
          request_opts =
            opts
            |> Keyword.put(:user_id, user_id)
            |> Keyword.put(:store, store)

          case try_official_dm_purge(interaction, user_id, request_opts, opts) do
            {:ok, content} ->
              {:ephemeral, content}

            :fallback ->
              enqueue_companion_purge(channel_id, user_id, opts)
          end
        else
          install_required_message(
            "The stored Discord authorization is missing DM/relationship scopes (granted: #{record.scope})."
          )
        end
    end
  end

  defp try_official_dm_purge(interaction, user_id, request_opts, opts) do
    case dm_recipient(interaction, user_id) do
      {:ok, recipient_id} ->
        user_api = Keyword.get(opts, :user_api, DiscordUserApi)

        case user_api.get_dm_messages(recipient_id, 200, request_opts) do
          {:ok, messages} when is_list(messages) ->
            targets =
              messages
              |> Enum.filter(fn message -> author_id(message) == user_id end)
              |> Enum.map(&message_id/1)
              |> Enum.filter(&is_integer/1)

            {deleted, already_gone, failed} =
              Enum.reduce(targets, {0, 0, 0}, fn message_id, {deleted, gone, failed} ->
                case user_api.delete_dm_message(recipient_id, message_id, request_opts) do
                  :ok ->
                    {deleted + 1, gone, failed}

                  {:error, {:discord_http, 404, _message}} ->
                    {deleted, gone + 1, failed}

                  {:error, _reason} ->
                    {deleted, gone, failed + 1}
                end
              end)

            now = Keyword.get(opts, :now, DateTime.utc_now())

            summary = %{
              deleted: deleted,
              already_gone: already_gone,
              failed: failed,
              fetch_error: nil,
              cutoff: DateTime.add(now, -@max_age_seconds, :second),
              target: :self
            }

            note =
              "\n`[note]` Discord's official 1:1 DM endpoint only returns the last 72 hours (max 200 messages). " <>
                "For older messages or group DMs, use the browser companion: #{Resolution.companion_url()}"

            content =
              if failed > 0 do
                Resolution.message(
                  "purge",
                  "Official 1:1 purge deleted #{deleted} message(s); #{failed} couldn't be deleted.",
                  [
                    "Open #{Resolution.discord_url()} in Chrome and run /purge again to use the browser companion.",
                    "Reinstall advanced permissions at #{Resolution.install_url()} if authorization expired.",
                    "Discord's official endpoint only covers the last 72 hours (max 200 messages); the companion handles older messages and group DMs."
                  ]
                )
              else
                summary_message(summary) <> note
              end

            {:ok, content}

          {:error, _reason} ->
            :fallback
        end

      _other ->
        :fallback
    end
  end

  defp enqueue_companion_purge(channel_id, user_id, opts) do
    jobs = Keyword.get(opts, :companion_jobs, CompanionJobs)
    timeout_ms = Keyword.get(opts, :companion_timeout_ms, 25_000)
    interval_ms = Keyword.get(opts, :companion_interval_ms, 500)

    case jobs.enqueue(user_id, channel_id, action: "purge") do
      {:ok, job_id} ->
        case jobs.await(job_id, timeout_ms: timeout_ms, interval_ms: interval_ms) do
          {:ok, %{status: "completed", result: result}} ->
            companion_result_message(result)

          {:ok, %{status: "error", error: error}} ->
            {:ephemeral, companion_error_message(error)}

          {:error, :timeout} ->
            {:ephemeral, companion_queued_message(job_id, div(timeout_ms, 1000))}

          {:error, reason} ->
            {:ephemeral,
             companion_error_message(
               "Could not read the companion job result: #{inspect(reason)}"
             )}
        end

      {:error, reason} ->
        {:ephemeral,
         companion_error_message("Could not queue the browser companion job: #{inspect(reason)}")}
    end
  end

  defp companion_result_message(result) when is_map(result) do
    deleted = result_int(result, "deleted")
    gone = result_int(result, "already_gone")
    failed = result_int(result, "failed")
    error = result_string(result, "error")

    cond do
      is_binary(error) and error != "" ->
        {:ephemeral, companion_error_message(error)}

      failed > 0 ->
        {:ephemeral,
         Resolution.message(
           "purge",
           "Browser companion deleted #{deleted} message(s); #{failed} couldn't be deleted.",
           [
             "Keep the Discord tab open in Chrome and retry /purge for the remaining messages.",
             "If Discord rejected the session, log in again at https://discord.com/login and reload the tab.",
             "Reconnect the extension at #{Resolution.companion_url()} if the authorization expired."
           ]
         )}

      true ->
        summary = %{
          deleted: deleted,
          already_gone: gone,
          failed: failed,
          fetch_error: nil,
          cutoff: DateTime.add(DateTime.utc_now(), -@max_age_seconds, :second),
          target: :self
        }

        {:ephemeral, summary_message(summary)}
    end
  end

  defp companion_result_message(_other),
    do: {:ephemeral, companion_error_message("The browser companion returned an invalid result.")}

  defp result_int(result, key) do
    value = Map.get(result, key) || Map.get(result, String.to_atom(key), 0)
    if is_integer(value) and value >= 0, do: value, else: 0
  end

  defp result_string(result, key) do
    value = Map.get(result, key) || Map.get(result, String.to_atom(key))
    if is_binary(value), do: value, else: nil
  end

  defp companion_queued_message(job_id, seconds) do
    Resolution.message(
      "purge",
      "Purge queued as `#{job_id}` but the browser companion did not respond within #{seconds}s.",
      [
        "Keep a Discord tab open in Chrome with the ACW Discord Companion extension enabled.",
        "Open #{Resolution.companion_url()} from the extension popup to connect/reconnect.",
        "Ensure your ACW account has Discord linked: #{Resolution.connections_url()}",
        "Ensure advanced permissions are installed: #{Resolution.install_url()}",
        "The queued job stays valid for 15 minutes and will run when the companion is online."
      ]
    )
  end

  defp companion_error_message(error) do
    Resolution.message(
      "purge",
      "Browser companion purge failed: #{Resolution.truncate(to_string(error), 300)}",
      [
        "Open #{Resolution.discord_url()} in Chrome and keep the tab open while retrying.",
        "Install/enable the ACW Discord Companion from `Extensions/Discord` in chrome://extensions.",
        "Connect the extension at #{Resolution.companion_url()} while signed in to your ACW account.",
        "Verify your ACW account has Discord linked at #{Resolution.connections_url()}.",
        "Run the advanced install at #{Resolution.install_url()} if prompted, then run /purge again."
      ]
    )
  end

  defp install_required_message(why) do
    {:ephemeral,
     Resolution.message("purge", why, [
       "Run the Discord install flow at #{Resolution.install_url()} to grant advanced DM permissions.",
       "Sign in to your ACW account at https://accounts.acw.rest/login and link Discord at #{Resolution.connections_url()}.",
       "Open the ACW Discord Companion from `Extensions/Discord` and connect it at #{Resolution.companion_url()}.",
       "Then run /purge again."
     ])}
  end

  defp dm_recipient(interaction, user_id) do
    case InteractionChannel.peer(interaction, user_id) do
      {:ok, recipient_id} -> {:ok, recipient_id}
      {:group, _ids} -> :group
      _other -> :unknown
    end
  end

  defp private_channel_context?(interaction),
    do: InteractionChannel.context(interaction) == :private_channel

  defp handle_guild_purge(interaction, opts) do
    cond do
      not ModerationCommands.authorized?(interaction, @manage_messages_bit) ->
        {:ephemeral,
         Resolution.message(
           "purge",
           "You need the Manage Messages permission to purge this channel.",
           [
             "Ask a server moderator for Manage Messages in this channel.",
             "Or use `/selfpurge` to delete only your own messages from the last 14 days."
           ]
         )}

      true ->
        with {:ok, channel_id} <- interaction_channel_id(interaction) do
          opts = Keyword.put_new(opts, :max_age_seconds, nil)
          summary = purge(channel_id, nil, opts)
          {:ephemeral, summary_message(summary)}
        else
          :error ->
            {:ephemeral,
             Resolution.message(
               "purge",
               "Couldn't identify this channel.",
               [
                 "Run `/purge` again from the server channel you want to clean up.",
                 "If it keeps failing, reinstall the app at #{Resolution.install_url()}."
               ]
             )}
        end
    end
  end

  @doc """
  Deletes messages in `channel_id` from the last 14 days.

  When `user_id` is an integer, only messages authored by that user are
  deleted and the summary describes a personal purge. When `user_id` is `nil`,
  every author's messages are deleted (the nuclear server purge) and, unless
  `:max_age_seconds` is supplied, the whole channel history is scanned.

  Options are intended for callers/tests: `:api` (Discord API module),
  `:fetch_page` (`fn channel_id, limit, before_id -> result end`),
  `:delete_message` (`fn channel_id, message_id -> result end`), `:now`,
  `:max_age_seconds`, and `:concurrency`.
  """
  @spec purge(integer(), integer() | nil, keyword()) :: summary()
  def purge(channel_id, user_id, opts \\ [])
      when is_integer(channel_id) and (is_integer(user_id) or is_nil(user_id)) do
    api = Keyword.get(opts, :api, Application.get_env(:kingdombot, :discord_api, DiscordApi))

    fetch_page =
      Keyword.get(opts, :fetch_page, fn channel_id, limit, before_id ->
        api.get_channel_messages_page(channel_id, limit, before_id)
      end)

    delete_message =
      Keyword.get(opts, :delete_message, fn channel_id, message_id ->
        api.delete_message(channel_id, message_id)
      end)

    now = Keyword.get(opts, :now, DateTime.utc_now())

    max_age_seconds =
      cond do
        Keyword.has_key?(opts, :max_age_seconds) ->
          Keyword.get(opts, :max_age_seconds)

        is_nil(user_id) ->
          nil

        true ->
          @max_age_seconds
      end

    cutoff = cutoff(now, max_age_seconds)
    concurrency = opts |> Keyword.get(:concurrency, @default_concurrency) |> max(1)

    initial = %{
      deleted: 0,
      already_gone: 0,
      failed: 0,
      fetch_error: nil,
      cutoff: cutoff,
      target: if(is_nil(user_id), do: :channel, else: :self)
    }

    stream = message_stream(channel_id, user_id, cutoff, fetch_page, opts)

    summary =
      stream
      |> Task.async_stream(
        fn
          {:delete, message_id} -> {:delete, safe_delete(delete_message, channel_id, message_id)}
          {:fetch_error, reason} -> {:fetch_error, reason}
        end,
        max_concurrency: concurrency,
        ordered: false,
        timeout: @delete_timeout_ms,
        on_timeout: :kill_task
      )
      |> Enum.reduce(initial, fn
        {:ok, {:delete, result}}, acc ->
          classify_delete(result, acc, channel_id)

        {:ok, {:fetch_error, reason}}, acc ->
          %{acc | fetch_error: acc.fetch_error || reason}

        {:exit, reason}, acc ->
          Logger.warning("Purge delete task exited for channel #{channel_id}: #{inspect(reason)}")

          %{acc | failed: acc.failed + 1}
      end)

    log_outcome(summary, user_id, channel_id)
    summary
  end

  @doc "Formats a human-readable summary for the interaction response."
  @spec summary_message(summary()) :: String.t()
  def summary_message(%{target: :channel} = summary), do: channel_summary_message(summary)
  def summary_message(summary), do: self_summary_message(summary)

  defp self_summary_message(%{deleted: 0, already_gone: 0, failed: 0, fetch_error: nil}) do
    "`[purge]` You have no messages from the last #{@max_age_days} days to delete here."
  end

  defp self_summary_message(%{fetch_error: reason} = summary) when not is_nil(reason) do
    progress = progress_text_self(summary)

    if progress == "" do
      "`[purge]` Couldn't read this conversation's message history: #{format_error(reason)}."
    else
      "`[purge]` #{progress}, then couldn't read older message history: #{format_error(reason)}."
    end
  end

  defp self_summary_message(summary) do
    "`[purge]` #{progress_text_self(summary)}."
  end

  defp channel_summary_message(%{deleted: 0, already_gone: 0, failed: 0, fetch_error: nil}) do
    "`[purge]` There are no messages to delete here."
  end

  defp channel_summary_message(%{fetch_error: reason} = summary) when not is_nil(reason) do
    progress = progress_text_channel(summary)

    if progress == "" do
      "`[purge]` Couldn't read this channel's message history: #{format_error(reason)}."
    else
      "`[purge]` #{progress}, then couldn't read older message history: #{format_error(reason)}."
    end
  end

  defp channel_summary_message(summary) do
    "`[purge]` #{progress_text_channel(summary)}."
  end

  defp progress_text_self(%{deleted: deleted, already_gone: already_gone, failed: failed}) do
    deleted_text = "Deleted #{pluralize(deleted, "message")} of yours"

    case progress_parts(deleted, already_gone, failed, deleted_text) do
      [] -> ""
      parts -> Enum.join(parts, "; ") <> " (last #{@max_age_days} days)"
    end
  end

  defp progress_text_channel(%{deleted: deleted, already_gone: already_gone, failed: failed}) do
    deleted_text = "Deleted #{pluralize(deleted, "message")}"

    case progress_parts(deleted, already_gone, failed, deleted_text) do
      [] -> ""
      parts -> Enum.join(parts, "; ")
    end
  end

  defp progress_parts(deleted, already_gone, failed, deleted_text) do
    [
      deleted > 0 && deleted_text,
      already_gone > 0 &&
        "#{already_gone} #{if already_gone == 1, do: "was", else: "were"} already gone",
      failed > 0 && "#{failed} couldn't be deleted"
    ]
    |> Enum.filter(& &1)
  end

  defp pluralize(1, word), do: "1 #{word}"
  defp pluralize(count, word), do: "#{count} #{word}s"

  defp cutoff(_now, nil), do: nil
  defp cutoff(now, seconds) when is_integer(seconds), do: DateTime.add(now, -seconds, :second)

  defp message_stream(channel_id, user_id, cutoff, fetch_page, opts) do
    Stream.resource(
      fn -> {:fetch, nil} end,
      fn
        {:done, _} ->
          {:halt, {:done, nil}}

        {:fetch, before_id} ->
          case safe_fetch(fetch_page, channel_id, @page_size, before_id) do
            {:ok, messages} when is_list(messages) and messages != [] ->
              candidates =
                messages
                |> Enum.filter(&(author_matches?(&1, user_id) and within_window?(&1, cutoff)))
                |> Enum.map(&message_id/1)
                |> Enum.filter(&is_integer/1)
                |> Enum.map(&{:delete, &1})

              next_state = next_page_state(messages, cutoff, opts)
              {candidates, next_state}

            {:ok, []} ->
              {:halt, {:done, nil}}

            {:error, reason} ->
              {[{:fetch_error, reason}], {:done, nil}}

            other ->
              {[{:fetch_error, {:unexpected_response, other}}], {:done, nil}}
          end
      end,
      fn _ -> :ok end
    )
  end

  defp author_matches?(_message, nil), do: true
  defp author_matches?(message, user_id), do: author_id(message) == user_id

  defp safe_delete(delete_message, channel_id, message_id) do
    try do
      delete_message.(channel_id, message_id)
    rescue
      exception -> {:error, exception}
    catch
      kind, reason -> {:error, {kind, reason}}
    end
  end

  defp safe_fetch(fetch_page, channel_id, limit, before_id) do
    try do
      fetch_page.(channel_id, limit, before_id)
    rescue
      exception -> {:error, exception}
    catch
      kind, reason -> {:error, {kind, reason}}
    end
  end

  defp next_page_state(messages, cutoff, opts) do
    oldest = List.last(messages)
    page_size = Keyword.get(opts, :page_size, @page_size)

    cond do
      length(messages) < page_size ->
        {:done, nil}

      not within_window?(oldest, cutoff) ->
        {:done, nil}

      true ->
        case message_id(oldest) do
          id when is_integer(id) -> {:fetch, id}
          _ -> {:done, nil}
        end
    end
  end

  defp classify_delete(:ok, acc, _channel_id), do: %{acc | deleted: acc.deleted + 1}
  defp classify_delete({:ok}, acc, _channel_id), do: %{acc | deleted: acc.deleted + 1}
  defp classify_delete({:ok, _}, acc, _channel_id), do: %{acc | deleted: acc.deleted + 1}

  defp classify_delete({:error, reason}, acc, _channel_id) do
    if not_found_error?(reason) do
      %{acc | already_gone: acc.already_gone + 1}
    else
      %{acc | failed: acc.failed + 1}
    end
  end

  defp classify_delete(other, acc, _channel_id) do
    Logger.warning("Unexpected delete response during purge: #{inspect(other)}")
    %{acc | failed: acc.failed + 1}
  end

  defp not_found_error?(%Nostrum.Error.ApiError{status_code: 404}), do: true

  defp not_found_error?(%Nostrum.Error.ApiError{response: response}) do
    error_code(response) == 10008
  end

  defp not_found_error?({:error, :not_found}), do: true
  defp not_found_error?(:not_found), do: true
  defp not_found_error?({:discord_http, 404, _message}), do: true
  defp not_found_error?(_reason), do: false

  defp error_code(%{code: 10_008}), do: 10_008
  defp error_code(%{"code" => 10_008}), do: 10_008
  defp error_code(_response), do: nil

  defp within_window?(_message, nil), do: true

  defp within_window?(message, cutoff) do
    case message_timestamp(message) do
      %DateTime{} = timestamp -> DateTime.compare(timestamp, cutoff) != :lt
      _ -> false
    end
  end

  defp message_timestamp(message) do
    case field(message, :timestamp) do
      %DateTime{} = timestamp ->
        timestamp

      %NaiveDateTime{} = timestamp ->
        DateTime.from_naive!(timestamp, "Etc/UTC")

      value when is_binary(value) ->
        case DateTime.from_iso8601(value) do
          {:ok, timestamp, _offset} -> timestamp
          _ -> snowflake_timestamp(message)
        end

      _ ->
        snowflake_timestamp(message)
    end
  end

  defp snowflake_timestamp(message) do
    case message_id(message) do
      id when is_integer(id) and id > 0 ->
        id
        |> Bitwise.bsr(22)
        |> Kernel.+(1_420_070_400_000)
        |> DateTime.from_unix!(:millisecond)

      _ ->
        nil
    end
  end

  defp author_id(%{author: %{id: id}}), do: parse_id(id)
  defp author_id(%{author: %{"id" => id}}), do: parse_id(id)
  defp author_id(%{"author" => %{"id" => id}}), do: parse_id(id)
  defp author_id(%{"author" => %{id: id}}), do: parse_id(id)
  defp author_id(_message), do: nil

  defp message_id(message), do: message |> field(:id) |> parse_id()

  defp parse_id(value) do
    case Ids.parse(value) do
      {:ok, id} -> id
      :error -> nil
    end
  end

  defp field(%Nostrum.Struct.Message{} = message, key), do: Map.get(message, key)

  defp field(map, key) when is_map(map) do
    case Map.fetch(map, key) do
      {:ok, value} -> value
      :error -> Map.get(map, Atom.to_string(key))
    end
  end

  defp field(_value, _key), do: nil

  defp interaction_user_id(interaction) do
    case Owner.interaction_user_id(interaction) do
      nil -> :error
      id -> {:ok, id}
    end
  end

  defp interaction_channel_id(interaction) do
    value =
      case interaction do
        %{"channel_id" => channel_id} -> channel_id
        %Nostrum.Struct.Interaction{channel_id: channel_id} -> channel_id
        _ -> nil
      end

    case Ids.parse(value) do
      {:ok, id} -> {:ok, id}
      :error -> :error
    end
  end

  defp interaction_guild_id(%Nostrum.Struct.Interaction{guild_id: nil}), do: :error

  defp interaction_guild_id(%Nostrum.Struct.Interaction{guild_id: id}) do
    case Ids.parse(id) do
      {:ok, guild_id} -> {:ok, guild_id}
      :error -> :error
    end
  end

  defp interaction_guild_id(%{"guild_id" => nil}), do: :error

  defp interaction_guild_id(%{"guild_id" => id}) do
    case Ids.parse(id) do
      {:ok, guild_id} -> {:ok, guild_id}
      :error -> :error
    end
  end

  defp interaction_guild_id(_interaction), do: :error

  defp format_error(%Nostrum.Error.ApiError{status_code: status, response: response})
       when is_integer(status) do
    case error_message(response) do
      nil -> "Discord returned HTTP #{status}"
      message -> "Discord returned HTTP #{status} (#{message})"
    end
  end

  defp format_error(reason) when is_binary(reason), do: reason
  defp format_error(reason), do: reason |> inspect() |> String.slice(0, 200)

  defp error_message(%{message: message}) when is_binary(message), do: message
  defp error_message(%{"message" => message}) when is_binary(message), do: message
  defp error_message(_response), do: nil

  defp log_outcome(summary, user_id, channel_id) do
    Kingdombot.Sentry.count("discord.purge_command", %{
      outcome: if(summary.fetch_error, do: "fetch_error", else: "completed"),
      target: Atom.to_string(summary.target)
    })

    Logger.info(
      "Purged messages in channel #{channel_id} for user #{inspect(user_id)}: " <>
        "deleted=#{summary.deleted} already_gone=#{summary.already_gone} failed=#{summary.failed} fetch_error=#{inspect(summary.fetch_error)}"
    )
  end
end

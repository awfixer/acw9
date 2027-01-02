defmodule Kingdombot.Discord.CompanionJobs do
  @moduledoc """
  Queue and await browser-companion jobs (`bot_companion_jobs`).

  The Chromium extension claims pending jobs through install.acw.rest and
  executes Discord requests from inside the user's discord.com browser tab.
  Jobs are scoped to the Discord user id and expire automatically so an
  offline browser cannot act on stale requests.
  """

  alias Kingdombot.DB

  @default_ttl_seconds 900
  @default_timeout_ms 25_000
  @default_interval_ms 500

  @spec enqueue(integer() | String.t(), integer() | String.t(), keyword()) ::
          {:ok, String.t()} | {:error, term()}
  def enqueue(discord_user_id, channel_id, opts \\ []) do
    action = Keyword.get(opts, :action, "purge")
    ttl = Keyword.get(opts, :ttl_seconds, @default_ttl_seconds)
    now = Keyword.get(opts, :now, DateTime.utc_now())
    expires_at = DateTime.add(now, ttl, :second)
    id = "job_" <> Base.url_encode64(:crypto.strong_rand_bytes(18), padding: false)

    case db(opts).query(
           """
           INSERT INTO bot_companion_jobs
             (id, discord_user_id, channel_id, action, status, requested_at, expires_at)
           VALUES ($1, $2, $3, $4, 'pending', $5, $6)
           """,
           [id, to_string(discord_user_id), to_string(channel_id), action, now, expires_at],
           db_opts(opts)
         ) do
      {:ok, _result} -> {:ok, id}
      {:error, reason} -> {:error, reason}
      other -> {:error, other}
    end
  end

  @spec get(String.t(), keyword()) :: {:ok, map()} | :not_found | {:error, term()}
  def get(job_id, opts \\ []) when is_binary(job_id) do
    case db(opts).query(
           "SELECT status, result, error FROM bot_companion_jobs WHERE id = $1",
           [job_id],
           db_opts(opts)
         ) do
      {:ok, %{rows: [[status, result, error]]}} ->
        {:ok, %{status: status, result: decode_result(result), error: error}}

      {:ok, %{rows: []}} ->
        :not_found

      {:ok, []} ->
        :not_found

      {:error, reason} ->
        {:error, reason}

      other ->
        {:error, other}
    end
  end

  @doc """
  Waits for a queued job to finish. Returns `{:ok, job}` for completed or
  error jobs, and `{:error, :timeout}` while still pending/claimed.
  """
  @spec await(String.t(), keyword()) :: {:ok, map()} | {:error, :timeout | term()}
  def await(job_id, opts \\ []) do
    timeout_ms = Keyword.get(opts, :timeout_ms, @default_timeout_ms)
    interval_ms = Keyword.get(opts, :interval_ms, @default_interval_ms)
    deadline = System.monotonic_time(:millisecond) + timeout_ms
    do_await(job_id, deadline, interval_ms, opts)
  end

  defp do_await(job_id, deadline, interval_ms, opts) do
    case get(job_id, opts) do
      {:ok, %{status: status} = job} when status in ["completed", "error"] ->
        {:ok, job}

      {:ok, %{status: status}} when status == "expired" ->
        {:ok, %{status: "error", result: nil, error: "The browser companion job expired."}}

      {:ok, _job} ->
        wait_or_timeout(job_id, deadline, interval_ms, opts)

      :not_found ->
        {:error, :not_found}

      {:error, reason} ->
        {:error, reason}
    end
  end

  defp wait_or_timeout(job_id, deadline, interval_ms, opts) do
    if System.monotonic_time(:millisecond) >= deadline do
      {:error, :timeout}
    else
      Process.sleep(interval_ms)
      do_await(job_id, deadline, interval_ms, opts)
    end
  end

  defp db(opts), do: Keyword.get(opts, :db, DB)
  defp db_opts(opts), do: Keyword.get(opts, :db_opts, [])

  defp decode_result(nil), do: nil
  defp decode_result(result) when is_map(result), do: result

  defp decode_result(result) when is_binary(result) do
    case Jason.decode(result) do
      {:ok, map} when is_map(map) -> map
      _other -> nil
    end
  end

  defp decode_result(_other), do: nil
end

defmodule Kingdombot.Discord.ExcludeStore do
  @moduledoc """
  Pending automatic unbans for self-imposed temporary bans (`/exclude`).

  In production every read/write uses the shared Neon Postgres
  `bot_self_exclusions` table so any Fly Machine can run the unban sweep;
  tests and local dev use memory or a JSON file.
  """

  use GenServer

  require Logger

  alias Kingdombot.Discord.Ids

  @type entry :: %{
          guild_id: integer(),
          user_id: integer(),
          expires_at: DateTime.t()
        }

  @spec start_link(keyword()) :: GenServer.on_start()
  def start_link(opts \\ []) do
    name = Keyword.get(opts, :name, __MODULE__)
    store = resolve_store(opts)
    file = Keyword.get(opts, :file, Application.get_env(:kingdombot, :exclude_file))
    db = Keyword.get(opts, :db, Kingdombot.DB)
    db_server = Keyword.get(opts, :db_server, Kingdombot.DB)

    GenServer.start_link(
      __MODULE__,
      %{store: store, file: file, db: db, db_server: db_server},
      name: name
    )
  end

  defp resolve_store(opts) do
    cond do
      Keyword.has_key?(opts, :store) ->
        Keyword.fetch!(opts, :store)

      Keyword.has_key?(opts, :file) ->
        if Keyword.get(opts, :file), do: :file, else: :memory

      Application.get_env(:kingdombot, :exclude_store) == :postgres ->
        :postgres

      true ->
        if Application.get_env(:kingdombot, :exclude_file), do: :file, else: :memory
    end
  end

  @doc "Stores or replaces a pending unban deadline."
  @spec put(integer(), integer(), DateTime.t(), GenServer.server()) :: :ok
  def put(guild_id, user_id, %DateTime{} = expires_at, server \\ __MODULE__) do
    GenServer.call(server, {:put, normalize_id(guild_id), normalize_id(user_id), expires_at})
  end

  @doc "Returns the pending unban record for a member, or `nil`."
  @spec get(integer(), integer(), GenServer.server()) :: entry() | nil
  def get(guild_id, user_id, server \\ __MODULE__) do
    GenServer.call(server, {:get, normalize_id(guild_id), normalize_id(user_id)})
  end

  @doc "Deletes a member's pending unban record."
  @spec delete(integer(), integer(), GenServer.server()) :: :ok
  def delete(guild_id, user_id, server \\ __MODULE__) do
    GenServer.call(server, {:delete, normalize_id(guild_id), normalize_id(user_id)})
  end

  @doc "Lists pending unbans whose deadline is at or before `now`."
  @spec list_due(DateTime.t(), pos_integer(), GenServer.server()) :: [entry()]
  def list_due(%DateTime{} = now, limit \\ 100, server \\ __MODULE__) do
    GenServer.call(server, {:list_due, now, limit})
  end

  @doc "Returns the number of pending unban records."
  @spec count(GenServer.server()) :: non_neg_integer()
  def count(server \\ __MODULE__) do
    GenServer.call(server, :count)
  end

  @impl true
  def init(%{store: :postgres} = config) do
    {:ok, %{store: :postgres, db: config.db, db_server: config.db_server}}
  end

  def init(%{store: store, file: file}) do
    {:ok, %{store: store, file: file, records: load_records(file)}}
  end

  @impl true
  def handle_call({:put, guild_id, user_id, expires_at}, _from, %{store: :postgres} = state) do
    case db_query(
           state,
           """
           INSERT INTO bot_self_exclusions (guild_id, user_id, expires_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (guild_id, user_id) DO UPDATE SET
             expires_at = EXCLUDED.expires_at
           """,
           [guild_id, user_id, expires_at]
         ) do
      {:ok, _result} ->
        {:reply, :ok, state}

      {:error, reason} ->
        Logger.warning("Could not persist self-exclusion to Postgres: #{inspect(reason)}")
        {:reply, :ok, state}
    end
  end

  def handle_call({:put, guild_id, user_id, expires_at}, _from, state) do
    record = %{guild_id: guild_id, user_id: user_id, expires_at: expires_at}
    new_state = %{state | records: Map.put(state.records, {guild_id, user_id}, record)}
    persist(new_state)
    {:reply, :ok, new_state}
  end

  def handle_call({:get, guild_id, user_id}, _from, %{store: :postgres} = state) do
    record =
      case db_query(
             state,
             """
             SELECT guild_id, user_id, expires_at
             FROM bot_self_exclusions
             WHERE guild_id = $1 AND user_id = $2
             """,
             [guild_id, user_id]
           ) do
        {:ok, [row]} ->
          row_to_record(row)

        {:ok, _rows} ->
          nil

        {:error, reason} ->
          Logger.warning("Could not load self-exclusion from Postgres: #{inspect(reason)}")
          nil
      end

    {:reply, record, state}
  end

  def handle_call({:get, guild_id, user_id}, _from, state) do
    {:reply, Map.get(state.records, {guild_id, user_id}), state}
  end

  def handle_call({:delete, guild_id, user_id}, _from, %{store: :postgres} = state) do
    case db_query(
           state,
           "DELETE FROM bot_self_exclusions WHERE guild_id = $1 AND user_id = $2",
           [guild_id, user_id]
         ) do
      {:ok, _result} ->
        {:reply, :ok, state}

      {:error, reason} ->
        Logger.warning("Could not delete self-exclusion from Postgres: #{inspect(reason)}")
        {:reply, :ok, state}
    end
  end

  def handle_call({:delete, guild_id, user_id}, _from, state) do
    new_state = %{state | records: Map.delete(state.records, {guild_id, user_id})}
    persist(new_state)
    {:reply, :ok, new_state}
  end

  def handle_call({:list_due, now, limit}, _from, %{store: :postgres} = state) do
    records =
      case db_query(
             state,
             """
             SELECT guild_id, user_id, expires_at
             FROM bot_self_exclusions
             WHERE expires_at <= $1
             ORDER BY expires_at
             LIMIT $2
             """,
             [now, limit]
           ) do
        {:ok, rows} ->
          Enum.map(rows, &row_to_record/1)

        {:error, reason} ->
          Logger.warning("Could not list self-exclusions from Postgres: #{inspect(reason)}")
          []
      end

    {:reply, records, state}
  end

  def handle_call({:list_due, now, limit}, _from, state) do
    records =
      state.records
      |> Map.values()
      |> Enum.filter(&(DateTime.compare(&1.expires_at, now) != :gt))
      |> Enum.sort_by(& &1.expires_at, DateTime)
      |> Enum.take(limit)

    {:reply, records, state}
  end

  def handle_call(:count, _from, %{store: :postgres} = state) do
    count =
      case db_query(state, "SELECT count(*) FROM bot_self_exclusions", []) do
        {:ok, [[count]]} when is_integer(count) -> count
        _other -> 0
      end

    {:reply, count, state}
  end

  def handle_call(:count, _from, state) do
    {:reply, map_size(state.records), state}
  end

  defp db_query(state, sql, params) do
    case state.db.query(sql, params, server: state.db_server) do
      {:ok, %{rows: rows}} -> {:ok, rows}
      {:ok, rows} when is_list(rows) -> {:ok, rows}
      {:error, reason} -> {:error, reason}
      other -> {:error, other}
    end
  end

  defp row_to_record([guild_id, user_id, expires_at]) do
    %{
      guild_id: normalize_id(guild_id),
      user_id: normalize_id(user_id),
      expires_at: normalize_datetime(expires_at)
    }
  end

  defp normalize_id(id) do
    case Ids.parse(id) do
      {:ok, integer} -> integer
      :error -> id
    end
  end

  defp normalize_datetime(%DateTime{} = datetime), do: datetime

  defp normalize_datetime(%NaiveDateTime{} = datetime),
    do: DateTime.from_naive!(datetime, "Etc/UTC")

  defp normalize_datetime(value) when is_binary(value) do
    case DateTime.from_iso8601(value) do
      {:ok, datetime, _offset} -> datetime
      _other -> DateTime.utc_now()
    end
  end

  defp normalize_datetime(_value), do: DateTime.utc_now()

  defp load_records(nil), do: %{}

  defp load_records(file) do
    case File.read(file) do
      {:ok, contents} ->
        case Jason.decode(contents) do
          {:ok, %{"exclusions" => entries}} when is_list(entries) ->
            Enum.reduce(entries, %{}, fn entry, acc ->
              guild_id = normalize_id(entry["guild_id"])
              user_id = normalize_id(entry["user_id"])

              if is_integer(guild_id) and is_integer(user_id) do
                record = %{
                  guild_id: guild_id,
                  user_id: user_id,
                  expires_at: normalize_datetime(entry["expires_at"])
                }

                Map.put(acc, {guild_id, user_id}, record)
              else
                acc
              end
            end)

          _other ->
            %{}
        end

      {:error, :enoent} ->
        %{}

      {:error, reason} ->
        Logger.warning("Could not read exclusions file #{file}: #{inspect(reason)}")
        %{}
    end
  end

  defp persist(%{file: nil}), do: :ok

  defp persist(%{file: file, records: records}) do
    payload = %{
      "exclusions" =>
        records
        |> Map.values()
        |> Enum.sort_by(&{&1.guild_id, &1.user_id})
        |> Enum.map(fn record ->
          %{
            "guild_id" => Integer.to_string(record.guild_id),
            "user_id" => Integer.to_string(record.user_id),
            "expires_at" => DateTime.to_iso8601(record.expires_at)
          }
        end)
    }

    case Kingdombot.Persistence.write(file, Jason.encode!(payload)) do
      :ok ->
        :ok

      {:error, reason} ->
        Logger.warning("Could not persist exclusions to #{file}: #{inspect(reason)}")
        :ok
    end
  end
end

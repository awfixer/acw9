defmodule Kingdombot.Discord.UserTokenStore do
  @moduledoc """
  Stores Discord user OAuth tokens captured by install.acw.rest.

  Production uses the shared Neon Postgres `bot_discord_user_tokens` table
  written by the install Worker. Tokens are encrypted at rest with
  `Kingdombot.Discord.UserTokenVault`; this store encrypts on write and
  decrypts on read. Local dev/tests can use memory or a JSON file.
  """

  use GenServer

  require Logger

  alias Kingdombot.Discord.UserTokenVault

  @type entry :: %{
          discord_user_id: String.t(),
          username: String.t(),
          global_name: String.t() | nil,
          access_token: String.t(),
          refresh_token: String.t() | nil,
          expires_at: DateTime.t(),
          scope: String.t()
        }

  @spec start_link(keyword()) :: GenServer.on_start()
  def start_link(opts \\ []) do
    name = Keyword.get(opts, :name, __MODULE__)
    store = resolve_store(opts)
    file = Keyword.get(opts, :file, Application.get_env(:kingdombot, :discord_token_file))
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

      Application.get_env(:kingdombot, :discord_token_store) == :postgres ->
        :postgres

      true ->
        if Application.get_env(:kingdombot, :discord_token_file), do: :file, else: :memory
    end
  end

  @doc "Stores encrypted OAuth tokens for a Discord user."
  @spec put(entry(), GenServer.server()) :: :ok
  def put(record, server \\ __MODULE__) do
    GenServer.call(server, {:put, normalize_record(record)})
  end

  @doc "Returns decrypted OAuth tokens for a Discord user, or `nil`."
  @spec get(integer() | String.t(), GenServer.server()) :: entry() | nil
  def get(discord_user_id, server \\ __MODULE__) do
    case normalize_user_id(discord_user_id) do
      nil -> nil
      id -> GenServer.call(server, {:get, id})
    end
  end

  @spec delete(integer() | String.t(), GenServer.server()) :: :ok
  def delete(discord_user_id, server \\ __MODULE__) do
    case normalize_user_id(discord_user_id) do
      nil -> :ok
      id -> GenServer.call(server, {:delete, id})
    end
  end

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
  def handle_call({:put, record}, _from, %{store: :postgres} = state) do
    with {:ok, encrypted_access} <- encrypt(record.access_token),
         {:ok, encrypted_refresh} <- encrypt_optional(record.refresh_token) do
      case db_query(
             state,
             """
             INSERT INTO bot_discord_user_tokens
               (discord_user_id, username, global_name, access_token, refresh_token, token_expires_at, scope, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, now())
             ON CONFLICT (discord_user_id) DO UPDATE SET
               username = EXCLUDED.username,
               global_name = EXCLUDED.global_name,
               access_token = EXCLUDED.access_token,
               refresh_token = EXCLUDED.refresh_token,
               token_expires_at = EXCLUDED.token_expires_at,
               scope = EXCLUDED.scope,
               updated_at = now()
             """,
             [
               record.discord_user_id,
               record.username,
               record.global_name,
               encrypted_access,
               encrypted_refresh,
               record.expires_at,
               record.scope
             ]
           ) do
        {:ok, _result} ->
          {:reply, :ok, state}

        {:error, reason} ->
          Logger.warning("Could not persist Discord user tokens to Postgres: #{inspect(reason)}")
          {:reply, :ok, state}
      end
    else
      {:error, reason} ->
        Logger.warning("Could not encrypt Discord user tokens: #{inspect(reason)}")
        {:reply, :ok, state}
    end
  end

  def handle_call({:put, record}, _from, state) do
    with {:ok, encrypted_access} <- encrypt(record.access_token),
         {:ok, encrypted_refresh} <- encrypt_optional(record.refresh_token) do
      stored = %{
        record
        | access_token: encrypted_access,
          refresh_token: encrypted_refresh
      }

      new_state = %{state | records: Map.put(state.records, record.discord_user_id, stored)}
      persist(new_state)
      {:reply, :ok, new_state}
    else
      {:error, reason} ->
        Logger.warning("Could not encrypt Discord user tokens: #{inspect(reason)}")
        {:reply, :ok, state}
    end
  end

  def handle_call({:get, discord_user_id}, _from, %{store: :postgres} = state) do
    record =
      case db_query(
             state,
             """
             SELECT discord_user_id, username, global_name, access_token, refresh_token, token_expires_at, scope
             FROM bot_discord_user_tokens
             WHERE discord_user_id = $1
             """,
             [discord_user_id]
           ) do
        {:ok, [row]} ->
          row_to_record(row)

        {:ok, _rows} ->
          nil

        {:error, reason} ->
          Logger.warning("Could not load Discord user tokens from Postgres: #{inspect(reason)}")
          nil
      end

    {:reply, record, state}
  end

  def handle_call({:get, discord_user_id}, _from, state) do
    record =
      state.records
      |> Map.get(discord_user_id)
      |> decrypt_record()

    {:reply, record, state}
  end

  def handle_call({:delete, discord_user_id}, _from, %{store: :postgres} = state) do
    case db_query(
           state,
           "DELETE FROM bot_discord_user_tokens WHERE discord_user_id = $1",
           [discord_user_id]
         ) do
      {:ok, _result} ->
        {:reply, :ok, state}

      {:error, reason} ->
        Logger.warning("Could not delete Discord user tokens from Postgres: #{inspect(reason)}")
        {:reply, :ok, state}
    end
  end

  def handle_call({:delete, discord_user_id}, _from, state) do
    new_state = %{state | records: Map.delete(state.records, discord_user_id)}
    persist(new_state)
    {:reply, :ok, new_state}
  end

  def handle_call(:count, _from, %{store: :postgres} = state) do
    count =
      case db_query(state, "SELECT count(*) FROM bot_discord_user_tokens", []) do
        {:ok, [[count]]} when is_integer(count) -> count
        _other -> 0
      end

    {:reply, count, state}
  end

  def handle_call(:count, _from, state) do
    {:reply, map_size(state.records), state}
  end

  defp encrypt(nil), do: {:ok, nil}

  defp encrypt(token) when is_binary(token) do
    case UserTokenVault.encrypt(token) do
      {:ok, encrypted} -> {:ok, encrypted}
      {:error, reason} -> {:error, reason}
    end
  end

  defp encrypt_optional(nil), do: {:ok, nil}
  defp encrypt_optional(token), do: encrypt(token)

  defp decrypt_optional(nil), do: {:ok, nil}

  defp decrypt_optional(token) when is_binary(token) do
    case UserTokenVault.decrypt(token) do
      {:ok, plaintext} -> {:ok, plaintext}
      :error -> :error
    end
  end

  defp decrypt_record(nil), do: nil

  defp decrypt_record(
         %{access_token: encrypted_access, refresh_token: encrypted_refresh} = record
       ) do
    with {:ok, access_token} <- decrypt_optional(encrypted_access),
         {:ok, refresh_token} <- decrypt_optional(encrypted_refresh) do
      %{record | access_token: access_token, refresh_token: refresh_token}
    else
      :error ->
        Logger.warning("Could not decrypt Discord user tokens for #{record.discord_user_id}")
        nil
    end
  end

  defp db_query(state, sql, params) do
    case state.db.query(sql, params, server: state.db_server) do
      {:ok, %{rows: rows}} -> {:ok, rows}
      {:ok, rows} when is_list(rows) -> {:ok, rows}
      {:error, reason} -> {:error, reason}
      other -> {:error, other}
    end
  end

  defp row_to_record([
         discord_user_id,
         username,
         global_name,
         access_token,
         refresh_token,
         expires_at,
         scope
       ]) do
    record = %{
      discord_user_id: normalize_user_id(discord_user_id) || to_string(discord_user_id),
      username: username || "",
      global_name: global_name,
      access_token: access_token,
      refresh_token: refresh_token,
      expires_at: normalize_datetime(expires_at),
      scope: scope || ""
    }

    decrypt_record(record)
  end

  defp normalize_record(record) when is_map(record) do
    raw_id = fetch(record, :discord_user_id)

    %{
      discord_user_id: normalize_user_id(raw_id) || to_string(raw_id),
      username: normalize_string(fetch(record, :username), ""),
      global_name: normalize_string(fetch(record, :global_name), nil),
      access_token: normalize_string(fetch(record, :access_token), ""),
      refresh_token: normalize_string(fetch(record, :refresh_token), nil),
      expires_at:
        normalize_datetime(fetch(record, :expires_at) || fetch(record, :token_expires_at)),
      scope: normalize_string(fetch(record, :scope), "")
    }
  end

  defp fetch(map, key, default \\ nil) do
    case Map.fetch(map, key) do
      {:ok, value} -> value
      :error -> Map.get(map, Atom.to_string(key), default)
    end
  end

  defp normalize_string(value, _default) when is_binary(value), do: value
  defp normalize_string(_value, default), do: default

  defp normalize_user_id(id) when is_integer(id) and id > 0, do: Integer.to_string(id)

  defp normalize_user_id(id) when is_binary(id),
    do: if(String.trim(id) != "", do: String.trim(id), else: nil)

  defp normalize_user_id(_id), do: nil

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
          {:ok, %{"tokens" => entries}} when is_list(entries) ->
            Enum.reduce(entries, %{}, fn entry, acc ->
              record = normalize_record(entry)
              Map.put(acc, record.discord_user_id, record)
            end)

          _other ->
            %{}
        end

      {:error, :enoent} ->
        %{}

      {:error, reason} ->
        Logger.warning("Could not read Discord user tokens file #{file}: #{inspect(reason)}")
        %{}
    end
  end

  defp persist(%{file: nil}), do: :ok

  defp persist(%{file: file, records: records}) do
    payload = %{
      "tokens" =>
        records
        |> Map.values()
        |> Enum.sort_by(& &1.discord_user_id)
        |> Enum.map(fn record ->
          %{
            "discord_user_id" => record.discord_user_id,
            "username" => record.username,
            "global_name" => record.global_name,
            "access_token" => record.access_token,
            "refresh_token" => record.refresh_token,
            "expires_at" => DateTime.to_iso8601(record.expires_at),
            "scope" => record.scope
          }
        end)
    }

    case Kingdombot.Persistence.write(file, Jason.encode!(payload)) do
      :ok ->
        :ok

      {:error, reason} ->
        Logger.warning("Could not persist Discord user tokens to #{file}: #{inspect(reason)}")
        :ok
    end
  end
end

defmodule Kingdombot.Discord.DiscordUserApi do
  @moduledoc """
  Discord REST client using a user's OAuth bearer token captured by
  install.acw.rest.

  Used for actions a bot token cannot perform: the official Social SDK 1:1
  DM endpoints and managing Discord relationships. Tokens are refreshed
  automatically and persisted back to `UserTokenStore`.
  """

  alias Kingdombot.Discord.UserTokenStore
  alias Kingdombot.HTTP

  @api_base "https://discord.com/api/v10"
  @token_url "https://discord.com/api/oauth2/token"
  @refresh_margin_seconds 60
  @max_rate_limit_retries 2

  @doc "Returns the install URL where users authorize Discord account access."
  @spec install_url() :: String.t()
  def install_url do
    Application.get_env(:kingdombot, :install_url, "https://install.acw.rest/")
  end

  @doc """
  Returns true when the stored scope grants every required scope.

  The Social SDK umbrella `sdk.social_layer` grants all Social SDK
  capabilities. `sdk.social_layer_presence` only covers the relationship
  scopes.
  """
  @spec has_scope?(String.t() | nil, [String.t()]) :: boolean()
  def has_scope?(scope, required) when is_binary(scope) and is_list(required) do
    granted = scope |> String.split(" ", trim: true) |> MapSet.new()

    cond do
      MapSet.member?(granted, "sdk.social_layer") ->
        true

      MapSet.member?(granted, "sdk.social_layer_presence") and
          Enum.all?(required, &(&1 in ["relationships.read", "relationships.write"])) ->
        true

      required == [] ->
        true

      true ->
        Enum.all?(required, &MapSet.member?(granted, &1))
    end
  end

  def has_scope?(_scope, _required), do: false

  @doc """
  Returns a valid access token for the Discord user, refreshing it when it is
  near expiry. Returns `{:error, :not_installed}` when the user has not
  completed the install flow, and `{:error, :reauth_required}` when the token
  can no longer be refreshed.
  """
  @spec access_token(integer() | String.t(), keyword()) ::
          {:ok, %{access_token: String.t(), scope: String.t()}} | {:error, term()}
  def access_token(user_id, opts \\ []) do
    store = Keyword.get(opts, :store, UserTokenStore)
    now = Keyword.get(opts, :now, DateTime.utc_now())

    case UserTokenStore.get(user_id, store) do
      nil ->
        {:error, :not_installed}

      record ->
        if fresh?(record.expires_at, now) do
          {:ok, %{access_token: record.access_token, scope: record.scope}}
        else
          refresh(record, store, opts)
        end
    end
  end

  defp fresh?(%DateTime{} = expires_at, %DateTime{} = now) do
    DateTime.diff(expires_at, now, :second) > @refresh_margin_seconds
  end

  defp force_refresh(user_id, opts) do
    store = Keyword.get(opts, :store, UserTokenStore)

    case UserTokenStore.get(user_id, store) do
      nil -> {:error, :not_installed}
      record -> refresh(record, store, opts)
    end
  end

  defp refresh(record, store, opts) do
    case record.refresh_token do
      token when is_binary(token) and token != "" ->
        case refresh_request(token, opts) do
          {:ok, tokens} ->
            next_refresh = tokens.refresh_token || token
            now = Keyword.get(opts, :now, DateTime.utc_now())
            expires_at = DateTime.add(now, tokens.expires_in, :second)

            updated = %{
              record
              | access_token: tokens.access_token,
                refresh_token: next_refresh,
                expires_at: expires_at,
                scope: if(tokens.scope == "", do: record.scope, else: tokens.scope)
            }

            UserTokenStore.put(updated, store)
            {:ok, %{access_token: updated.access_token, scope: updated.scope}}

          {:error, :invalid_grant} ->
            {:error, :reauth_required}

          {:error, reason} ->
            {:error, reason}
        end

      _other ->
        {:error, :reauth_required}
    end
  end

  defp refresh_request(refresh_token, opts) do
    http = Keyword.get(opts, :http, HTTP)
    client_id = client_id(opts)
    client_secret = client_secret(opts)

    if is_binary(client_id) and client_id != "" and is_binary(client_secret) and
         client_secret != "" do
      params = %{
        client_id: client_id,
        client_secret: client_secret,
        grant_type: "refresh_token",
        refresh_token: refresh_token
      }

      headers = [
        {"accept", "application/json"},
        {"content-type", "application/x-www-form-urlencoded"}
      ]

      case http.request(:post, @token_url, headers, URI.encode_query(params), timeout: 5_000) do
        {:ok, %{status: 200, body: body}} ->
          parse_token_response(body)

        {:ok, %{status: status, body: body}} ->
          case error_code(body) do
            "invalid_grant" -> {:error, :invalid_grant}
            code -> {:error, {:oauth_error, status, code}}
          end

        {:error, reason} ->
          {:error, {:network, reason}}
      end
    else
      {:error, :not_configured}
    end
  end

  defp parse_token_response(body) do
    with {:ok, map} <- decode_json(body),
         access_token when is_binary(access_token) and access_token != "" <-
           map["access_token"],
         expires_in when is_integer(expires_in) and expires_in > 0 <- map["expires_in"] do
      {:ok,
       %{
         access_token: access_token,
         refresh_token: text_or_nil(map["refresh_token"]),
         expires_in: expires_in,
         scope: text_or_nil(map["scope"]) || ""
       }}
    else
      _other -> {:error, :invalid_token_response}
    end
  end

  @doc "Reads up to 200 recent messages from a 1:1 DM using the Social SDK DM endpoint."
  @spec get_dm_messages(integer() | String.t(), pos_integer(), keyword()) ::
          {:ok, [map()]} | {:error, term()}
  def get_dm_messages(recipient_id, limit \\ 200, opts \\ []) when is_integer(limit) do
    limit = limit |> max(1) |> min(200)

    case request(:get, "/users/#{recipient_id}/messages?limit=#{limit}", nil, opts) do
      {:ok, messages} when is_list(messages) -> {:ok, messages}
      {:ok, _other} -> {:error, :unexpected_response}
      {:error, reason} -> {:error, reason}
    end
  end

  @doc "Deletes a message authored by the invoking user in a 1:1 DM."
  @spec delete_dm_message(integer() | String.t(), integer() | String.t(), keyword()) ::
          :ok | {:error, term()}
  def delete_dm_message(recipient_id, message_id, opts \\ []) do
    case request(:delete, "/users/#{recipient_id}/messages/#{message_id}", nil, opts) do
      {:ok, _body} -> :ok
      {:error, reason} -> {:error, reason}
    end
  end

  @spec list_relationships(keyword()) :: {:ok, [map()]} | {:error, term()}
  def list_relationships(opts \\ []) do
    request(:get, "/users/@me/relationships", nil, opts)
  end

  @spec send_friend_request(String.t(), String.t() | nil, keyword()) ::
          {:ok, term()} | {:error, term()}
  def send_friend_request(query, note \\ nil, opts \\ []) do
    case parse_user_reference(query) do
      {:ok, user_id} ->
        body = %{} |> maybe_put("note", note)
        request(:put, "/users/@me/relationships/#{user_id}", body, opts)

      :error ->
        body = %{"username" => String.trim_leading(query, "@")} |> maybe_put("note", note)
        request(:post, "/users/@me/relationships", body, opts)
    end
  end

  @spec accept_friend_request(integer() | String.t(), keyword()) ::
          {:ok, term()} | {:error, term()}
  def accept_friend_request(user_id, opts \\ []) do
    with {:ok, id} <- parse_user_reference(to_string(user_id)) do
      request(:put, "/users/@me/relationships/#{id}", %{"type" => 1}, opts)
    end
  end

  @spec remove_relationship(integer() | String.t(), keyword()) :: {:ok, term()} | {:error, term()}
  def remove_relationship(user_id, opts \\ []) do
    with {:ok, id} <- parse_user_reference(to_string(user_id)) do
      request(:delete, "/users/@me/relationships/#{id}", nil, opts)
    end
  end

  @spec block_user(integer() | String.t(), keyword()) :: {:ok, term()} | {:error, term()}
  def block_user(user_id, opts \\ []) do
    with {:ok, id} <- parse_user_reference(to_string(user_id)) do
      request(:put, "/users/@me/relationships/#{id}", %{"type" => 2}, opts)
    end
  end

  @spec set_nickname(integer() | String.t(), String.t() | nil, keyword()) ::
          {:ok, term()} | {:error, term()}
  def set_nickname(user_id, nickname, opts \\ []) do
    with {:ok, id} <- parse_user_reference(to_string(user_id)) do
      request(:patch, "/users/@me/relationships/#{id}", %{"nickname" => nickname}, opts)
    end
  end

  @doc """
  Ignores a user: their DMs move out of the main list while the friendship
  stays. This endpoint is documented by the community, not Discord.
  """
  @spec ignore_user(integer() | String.t(), keyword()) :: {:ok, term()} | {:error, term()}
  def ignore_user(user_id, opts \\ []) do
    with {:ok, id} <- parse_user_reference(to_string(user_id)) do
      request(:put, "/users/@me/relationships/#{id}/ignore", nil, opts)
    end
  end

  @doc "Undoes `ignore_user/2`."
  @spec unignore_user(integer() | String.t(), keyword()) :: {:ok, term()} | {:error, term()}
  def unignore_user(user_id, opts \\ []) do
    with {:ok, id} <- parse_user_reference(to_string(user_id)) do
      request(:delete, "/users/@me/relationships/#{id}/ignore", nil, opts)
    end
  end

  @doc "Lists Discord's report reasons for a user. Undocumented endpoint."
  @spec report_reasons(integer() | String.t(), keyword()) :: {:ok, [map()]} | {:error, term()}
  def report_reasons(user_id, opts \\ []) do
    with {:ok, id} <- parse_user_reference(to_string(user_id)) do
      case request(:get, "/report?user_id=#{id}", nil, opts) do
        {:ok, reasons} when is_list(reasons) -> {:ok, reasons}
        {:ok, _other} -> {:error, :unexpected_response}
        {:error, reason} -> {:error, reason}
      end
    end
  end

  @doc """
  Reports a user to Discord. `reason` is one of the identifiers from
  `report_reasons/2`; without one Discord reports the account generically.
  Undocumented endpoint.
  """
  @spec report_user(integer() | String.t(), integer() | nil, keyword()) ::
          {:ok, term()} | {:error, term()}
  def report_user(user_id, reason \\ nil, opts \\ []) do
    with {:ok, id} <- parse_user_reference(to_string(user_id)) do
      body = %{"user_id" => id} |> maybe_put("reason", reason)
      request(:post, "/report", body, opts)
    end
  end

  @doc "Runs an authenticated Discord REST request for the user."
  @spec request(:get | :post | :put | :patch | :delete, String.t(), map() | nil, keyword()) ::
          {:ok, term()} | {:error, term()}
  def request(method, path, body \\ nil, opts \\ []) do
    with {:ok, token} <- access_token(Keyword.fetch!(opts, :user_id), opts) do
      do_request(method, path, body, token.access_token, opts, false)
    end
  end

  defp do_request(method, path, body, access_token, opts, retried_auth?) do
    http = Keyword.get(opts, :http, HTTP)
    url = api_base(opts) <> path

    headers =
      [
        {"authorization", "Bearer " <> access_token},
        {"accept", "application/json"}
      ] ++ if(is_map(body), do: [{"content-type", "application/json"}], else: [])

    payload = if is_map(body), do: Jason.encode!(body), else: nil

    case http.request(method_name(method), url, headers, payload, timeout: 10_000) do
      {:ok, %{status: status, body: response_body}} when status in 200..299 ->
        if status == 204 or response_body in [nil, ""] do
          {:ok, nil}
        else
          decode_api_body(response_body)
        end

      {:ok, %{status: 401}} when not retried_auth? ->
        case force_refresh(Keyword.fetch!(opts, :user_id), opts) do
          {:ok, new_token} ->
            do_request(method, path, body, new_token.access_token, opts, true)

          {:error, reason} ->
            {:error, reason}
        end

      {:ok, %{status: 429, body: response_body}} ->
        retry_rate_limit(method, path, body, access_token, opts, retried_auth?, response_body)

      {:ok, %{status: status, body: response_body}} ->
        {:error, {:discord_http, status, error_message(response_body)}}

      {:error, reason} ->
        {:error, {:network, reason}}
    end
  end

  defp retry_rate_limit(method, path, body, access_token, opts, retried_auth?, response_body) do
    attempt = Keyword.get(opts, :rate_limit_attempt, 0)

    if attempt < @max_rate_limit_retries do
      delay_ms =
        case decode_json(response_body) do
          {:ok, %{"retry_after" => value}} when is_number(value) ->
            min(round(value * 1000), 5_000)

          _other ->
            1_000
        end

      sleep_fun = Keyword.get(opts, :sleep, &Process.sleep/1)
      sleep_fun.(delay_ms)
      opts = Keyword.put(opts, :rate_limit_attempt, attempt + 1)
      do_request(method, path, body, access_token, opts, retried_auth?)
    else
      {:error, {:rate_limited, error_message(response_body)}}
    end
  end

  defp decode_api_body(body) when is_binary(body) do
    case decode_json(body) do
      {:ok, decoded} -> {:ok, decoded}
      {:error, _reason} -> {:ok, body}
    end
  end

  defp decode_api_body(other), do: {:ok, other}

  defp decode_json(body) when is_binary(body) do
    case Jason.decode(body) do
      {:ok, map} when is_map(map) or is_list(map) -> {:ok, map}
      _other -> {:error, :invalid_json}
    end
  end

  defp decode_json(_other), do: {:error, :invalid_json}

  defp error_code(body) do
    case decode_json(body) do
      {:ok, %{"error" => error}} when is_binary(error) -> error
      _other -> nil
    end
  end

  defp error_message(body) do
    case decode_json(body) do
      {:ok, %{"message" => message}} when is_binary(message) -> message
      {:ok, %{"error_description" => message}} when is_binary(message) -> message
      {:ok, %{"error" => message}} when is_binary(message) -> message
      _other -> "Discord request failed"
    end
  end

  defp parse_user_reference(value) when is_binary(value) do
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

  defp parse_snowflake(value) do
    case Integer.parse(value) do
      {id, ""} when id > 0 -> {:ok, id}
      _other -> :error
    end
  end

  defp maybe_put(map, _key, nil), do: map
  defp maybe_put(map, _key, ""), do: map
  defp maybe_put(map, key, value), do: Map.put(map, key, value)

  defp text_or_nil(value) when is_binary(value) and value != "", do: value
  defp text_or_nil(_value), do: nil

  defp method_name(:get), do: :get
  defp method_name(:post), do: :post
  defp method_name(:put), do: :put
  defp method_name(:patch), do: :patch
  defp method_name(:delete), do: :delete

  defp api_base(opts), do: Keyword.get(opts, :api_base, @api_base)

  defp client_id(opts),
    do: Keyword.get(opts, :client_id, Application.get_env(:kingdombot, :discord_client_id))

  defp client_secret(opts),
    do:
      Keyword.get(opts, :client_secret, Application.get_env(:kingdombot, :discord_client_secret))
end

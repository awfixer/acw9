defmodule KingdombotWeb.Api.BotController do
  use KingdombotWeb, :controller

  alias Kingdombot.{Accounts, BotApi, DB, Music, Status}
  alias Kingdombot.Accounts.Providers
  alias Kingdombot.Discord.{DiscordApi, DiscordUserApi, Ids, UserTokenStore}

  @doc "Public runtime status (same shape as /health)."
  def status(conn, _params) do
    conn
    |> put_resp_header("cache-control", "no-store")
    |> json(Status.summary())
  end

  @doc """
  Dashboard snapshot for one Discord user: guild membership, linked provider
  summaries, and the current Spotify playback summary. Called by the
  dashboard Worker after Better Auth + passkey step-up.
  """
  def show_user(conn, %{"discord_id" => discord_id}) do
    with {:ok, user_id} <- Ids.parse(discord_id) do
      {member_state, profile} = membership(user_id)
      providers = providers(discord_id)
      {now_playing, playback_state} = playback(discord_id)

      json(conn, %{
        discord_id: discord_id,
        member_state: member_state,
        profile: profile,
        providers: providers,
        now_playing: now_playing,
        playback_state: playback_state,
        discord_install: discord_install(discord_id),
        companion_connected: companion_connected?(discord_id)
      })
    else
      :error -> json_error(conn, 400, "Invalid Discord user id.")
    end
  end

  def show_user(conn, _params), do: json_error(conn, 400, "Missing Discord user id.")

  @doc "Starts a bot-owned OAuth flow with a stateless signed state token."
  def start_link(conn, %{"discord_id" => discord_id, "provider" => provider_id}) do
    with {:ok, user_id} <- Ids.parse(discord_id),
         {:ok, provider} <- provider(provider_id),
         true <- provider.module.configured?(),
         {:ok, state} <- BotApi.sign_state(to_string(user_id), provider.id),
         {:ok, url} <- provider.module.authorize_url(state) do
      json(conn, %{provider: provider.id, authorize_url: url})
    else
      :error ->
        json_error(conn, 400, "Invalid Discord user id or provider.")

      false ->
        json_error(conn, 503, "That provider is not configured on the bot.")

      {:error, :not_configured} ->
        json_error(conn, 503, "That provider is not configured on the bot.")

      {:error, _reason} ->
        json_error(conn, 502, "Could not start that connection.")
    end
  end

  def start_link(conn, _params), do: json_error(conn, 400, "Invalid link request.")

  @doc "Removes a bot-owned provider link for a Discord user."
  def delete_link(conn, %{"discord_id" => discord_id, "provider" => provider_id}) do
    with {:ok, user_id} <- Ids.parse(discord_id),
         {:ok, provider} <- provider(provider_id) do
      Accounts.delete_link(to_string(user_id), provider.key)
      json(conn, %{ok: true})
    else
      _other -> json_error(conn, 400, "Invalid Discord user id or provider.")
    end
  end

  def delete_link(conn, _params), do: json_error(conn, 400, "Invalid unlink request.")

  defp discord_install(discord_id) do
    case UserTokenStore.get(discord_id) do
      nil ->
        %{"installed" => false, "advanced_permissions" => false}

      record ->
        %{
          "installed" => true,
          "advanced_permissions" =>
            DiscordUserApi.has_scope?(record.scope, [
              "dm_channels.messages.read",
              "dm_channels.messages.write"
            ])
        }
    end
  end

  defp companion_connected?(discord_id) do
    if DB.configured?() do
      case DB.query(
             """
             SELECT count(*)
             FROM bot_companion_tokens
             WHERE discord_user_id = $1 AND expires_at > now()
             """,
             [to_string(discord_id)]
           ) do
        {:ok, %{rows: [[count]]}} when is_integer(count) -> count > 0
        _other -> false
      end
    else
      false
    end
  end

  defp provider(provider_id) do
    case Providers.get(provider_id) do
      {:ok, provider} -> {:ok, provider}
      :error -> :error
    end
  end

  defp membership(user_id) do
    with {:ok, guild_id} <- configured_guild_id() do
      api = Application.get_env(:kingdombot, :discord_api, DiscordApi)

      case api.get_member(guild_id, user_id) do
        {:ok, member} ->
          {"member", profile_for(api, user_id, member)}

        {:error, %Nostrum.Error.ApiError{status_code: 404}} ->
          {"not_member", nil}

        {:error, _reason} ->
          {"failed", nil}

        _other ->
          {"failed", nil}
      end
    else
      :error -> {"not_configured", nil}
    end
  end

  defp configured_guild_id do
    case Application.get_env(:kingdombot, :discord_guild_id) do
      id when is_binary(id) ->
        case Ids.parse(id) do
          {:ok, integer} -> {:ok, integer}
          :error -> :error
        end

      id when is_integer(id) and id > 0 ->
        {:ok, id}

      _other ->
        :error
    end
  end

  defp profile_for(api, user_id, member) do
    case api.get_user(user_id) do
      {:ok, user} -> profile_from_user(user, field(member, :nick))
      {:error, _reason} -> nil
      _other -> nil
    end
  end

  defp profile_from_user(user, nick) do
    username = text(field(user, :username))
    global_name = text(field(user, :global_name))
    display_name = text(nick) || global_name || username

    if is_binary(username) or is_binary(display_name) do
      %{
        "username" => username,
        "display_name" => display_name,
        "avatar_url" => avatar_url(field(user, :id), field(user, :avatar))
      }
    else
      nil
    end
  end

  defp avatar_url(id, avatar) when is_binary(avatar) and avatar != "" do
    extension = if String.starts_with?(avatar, "a_"), do: "gif", else: "png"
    "https://cdn.discordapp.com/avatars/#{id}/#{avatar}.#{extension}?size=64"
  end

  defp avatar_url(nil, _avatar), do: nil

  defp avatar_url(id, _avatar) do
    case Integer.parse(to_string(id)) do
      {integer, _rest} ->
        index = rem(div(integer, 4_194_304), 6)
        "https://cdn.discordapp.com/embed/avatars/#{index}.png"

      :error ->
        nil
    end
  end

  defp providers(discord_id) do
    links = Accounts.get_links(discord_id)

    Enum.map(Providers.all(), fn provider ->
      link = Map.get(links, provider.key)

      %{
        id: provider.id,
        label: provider.label,
        description: provider.description,
        configured: provider.module.configured?(),
        connected: is_map(link),
        display_name: link_display_name(link)
      }
    end)
  end

  defp link_display_name(link) when is_map(link) do
    text(Map.get(link, :display_name)) ||
      text(Map.get(link, :login)) ||
      text(Map.get(link, :name))
  end

  defp link_display_name(_link), do: nil

  defp playback(discord_id) do
    case Music.current_playback(discord_id) do
      {:ok, playback} ->
        {now_playing(playback), "ok"}

      :nothing_playing ->
        {nil, "nothing_playing"}

      :not_shareable ->
        {nil, "not_shareable"}

      {:error, :not_linked} ->
        {nil, "not_linked"}

      {:error, :reauth_required} ->
        {nil, "reauth_required"}

      {:error, :forbidden} ->
        {nil, "forbidden"}

      {:error, {:quota_exceeded, _retry_after}} ->
        {nil, "quota_exceeded"}

      {:error, :spotify_not_configured} ->
        {nil, "not_configured"}

      {:error, _reason} ->
        {nil, "error"}
    end
  end

  defp now_playing(playback) do
    artists =
      playback
      |> Map.get(:artists, [])
      |> Enum.filter(&is_map/1)
      |> Enum.map(fn artist ->
        %{"name" => Map.get(artist, :name, "Unknown artist"), "url" => Map.get(artist, :url)}
      end)

    album =
      case Map.get(playback, :album) do
        %{name: name} = album when is_binary(name) ->
          %{"name" => name, "url" => Map.get(album, :url)}

        _other ->
          nil
      end

    %{
      name: Map.get(playback, :name, "Unknown track"),
      type: playback |> Map.get(:type, :track) |> to_string(),
      url: Map.get(playback, :url),
      image_url: Map.get(playback, :image_url),
      album: album,
      artists: artists,
      is_playing: Map.get(playback, :is_playing) == true
    }
  end

  defp field(map, key) when is_map(map), do: Map.get(map, key) || Map.get(map, to_string(key))
  defp field(_map, _key), do: nil

  defp text(value) when is_binary(value) and value != "", do: value
  defp text(_value), do: nil

  defp json_error(conn, status, message) do
    conn
    |> put_status(status)
    |> json(%{error: message})
  end
end

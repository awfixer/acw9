defmodule Kingdombot.Discord.Access do
  @moduledoc """
  Gate for user-account commands (other-DM purge, friend management, member
  commands).

  Currently only members of the configured Discord server may use them. The
  `check/2` function is the single seam where subscription-tier gating will be
  added when the tier source is wired in.
  """

  alias Kingdombot.Discord.{DiscordApi, Ids}

  @doc "Returns true when the Discord user may use gated commands."
  @spec authorized?(integer() | String.t() | nil, keyword()) :: boolean()
  def authorized?(user_id, opts \\ []) do
    case Keyword.fetch(opts, :authorized) do
      {:ok, value} when is_boolean(value) -> value
      _other -> check(user_id, opts)
    end
  end

  defp check(nil, _opts), do: false

  defp check(user_id, opts) do
    with {:ok, user_id} <- parse_id(user_id),
         {:ok, guild_id} <- configured_guild_id(opts) do
      api = Keyword.get(opts, :api, Application.get_env(:kingdombot, :discord_api, DiscordApi))

      case api.get_member(guild_id, user_id) do
        {:ok, _member} ->
          # Future: subscription tier check goes here.
          true

        {:error, _reason} ->
          false

        _other ->
          false
      end
    else
      _other -> false
    end
  end

  defp configured_guild_id(opts) do
    value =
      Keyword.get_lazy(opts, :guild_id, fn ->
        Application.get_env(:kingdombot, :discord_guild_id)
      end)

    case Ids.parse(value) do
      {:ok, guild_id} when is_integer(guild_id) and guild_id > 0 -> {:ok, guild_id}
      _other -> :error
    end
  end

  defp parse_id(value) do
    case Ids.parse(value) do
      {:ok, id} when is_integer(id) and id > 0 -> {:ok, id}
      _other -> :error
    end
  end
end

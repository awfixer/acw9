defmodule Kingdombot.Discord.InteractionChannel do
  @moduledoc """
  Reads the context and channel of an interaction payload.

  User-installed commands can run in a DM or group DM between users, where the
  bot is not a member. Discord still sends a partial `channel` object for those
  interactions, including `recipients`, and that is the only way to learn who
  the invoking user is talking to. In a DM with the bot itself the channel is
  also a DM, but its only recipient is the bot, so callers must branch on
  `context/1` rather than the channel type or commands end up acting on the
  bot's own account.

  Payloads that carry no `context` (older gateway structs, tests) are treated as
  guild interactions.
  """

  alias Kingdombot.Discord.Ids

  @guild 0
  @bot_dm 1
  @private_channel 2

  @dm_type 1
  @group_dm_type 3

  @type context :: :guild | :bot_dm | :private_channel | :unknown
  @type peer :: {:ok, integer()} | {:group, [integer()]} | :bot_dm | :unknown

  @doc "Returns the interaction context, defaulting to the guild when unset."
  @spec context(map() | struct()) :: context()
  def context(%{"context" => value}) when is_integer(value), do: classify(value)
  def context(%{context: value}) when is_integer(value), do: classify(value)

  def context(interaction) do
    if guild?(interaction), do: :guild, else: :unknown
  end

  @doc "Returns the channel type, or `nil` when the payload has no channel."
  @spec channel_type(map() | struct()) :: integer() | nil
  def channel_type(interaction) do
    case channel(interaction) do
      nil -> nil
      channel -> channel |> field(:type) |> as_integer()
    end
  end

  @doc """
  Returns the other people in the interaction's DM channel, excluding the
  invoking user. Group DMs keep every recipient; nothing is filtered to one.
  """
  @spec recipients(map() | struct(), integer() | nil) :: [map()]
  def recipients(interaction, user_id) do
    interaction
    |> channel()
    |> recipients_field()
    |> Enum.filter(fn recipient ->
      recipient |> field(:id) |> parse_id() |> is_integer() and
        recipient |> field(:id) |> parse_id() != user_id
    end)
  end

  @doc """
  Resolves who the invoking user is talking to.

  `{:ok, id}` for a 1:1 DM with another user, `{:group, ids}` for a group DM,
  `:bot_dm` in a DM with the bot (where there is no counterpart), and
  `:unknown` when the payload carries no usable channel.
  """
  @spec peer(map() | struct(), integer() | nil) :: peer()
  def peer(interaction, user_id) do
    ids =
      interaction
      |> recipients(user_id)
      |> Enum.map(&(&1 |> field(:id) |> parse_id()))

    case context(interaction) do
      :private_channel -> private_peer(channel_type(interaction), ids)
      :bot_dm -> :bot_dm
      _other -> :unknown
    end
  end

  @doc "Returns the display label for a partial user object."
  @spec label(map()) :: String.t() | nil
  def label(recipient) when is_map(recipient) do
    case field(recipient, :global_name) || field(recipient, :username) do
      value when is_binary(value) and value != "" -> value
      _other -> nil
    end
  end

  @doc "Returns the avatar CDN URL for a user ID and avatar hash, defaulting to the placeholder."
  @spec avatar_url(integer() | String.t() | nil, String.t() | nil) :: String.t()
  def avatar_url(user_id, avatar_hash) when is_binary(avatar_hash) and avatar_hash != "" do
    "https://cdn.discordapp.com/avatars/#{user_id}/#{avatar_hash}.png?size=64"
  end

  def avatar_url(user_id, _avatar_hash) do
    index =
      case parse_id(user_id) do
        id when is_integer(id) -> rem(Bitwise.bsr(id, 22), 6)
        _other -> 0
      end

    "https://cdn.discordapp.com/embed/avatars/#{index}.png"
  end

  defp private_peer(@group_dm_type, [_ | _] = ids), do: {:group, ids}
  defp private_peer(@dm_type, [id | _rest]), do: {:ok, id}
  defp private_peer(_type, _ids), do: :unknown

  defp classify(@guild), do: :guild
  defp classify(@bot_dm), do: :bot_dm
  defp classify(@private_channel), do: :private_channel
  defp classify(_value), do: :unknown

  defp guild?(%{"guild_id" => id}) when is_binary(id), do: true
  defp guild?(%{guild_id: id}) when is_integer(id), do: true
  defp guild?(_interaction), do: false

  defp channel(%{"channel" => channel}) when is_map(channel), do: channel
  defp channel(%{channel: channel}) when is_map(channel), do: channel
  defp channel(_interaction), do: nil

  defp recipients_field(nil), do: []

  defp recipients_field(channel) do
    case field(channel, :recipients) do
      recipients when is_list(recipients) -> Enum.filter(recipients, &is_map/1)
      _other -> []
    end
  end

  defp parse_id(value) do
    case Ids.parse(value) do
      {:ok, id} -> id
      :error -> nil
    end
  end

  defp as_integer(value) when is_integer(value), do: value

  defp as_integer(value) when is_binary(value) do
    case Integer.parse(value) do
      {integer, ""} -> integer
      _other -> nil
    end
  end

  defp as_integer(_value), do: nil

  defp field(%{} = map, key) do
    case Map.fetch(map, key) do
      {:ok, value} -> value
      :error -> Map.get(map, Atom.to_string(key))
    end
  end

  defp field(_map, _key), do: nil
end

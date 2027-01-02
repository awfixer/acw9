defmodule Kingdombot.Discord.InteractionChannelTest do
  use ExUnit.Case, async: true

  alias Kingdombot.Discord.InteractionChannel

  @user 500
  @peer 600_000_000_000_000_000
  @other 600_000_000_000_000_001

  defp payload(context, channel) do
    %{"type" => 3, "data" => %{}, "context" => context, "channel" => channel}
  end

  test "reads the interaction context" do
    assert InteractionChannel.context(%{"context" => 0}) == :guild
    assert InteractionChannel.context(%{context: 1}) == :bot_dm
    assert InteractionChannel.context(%{"context" => 2}) == :private_channel
    assert InteractionChannel.context(%{"context" => 9}) == :unknown
  end

  test "payloads without a context are guild interactions" do
    assert InteractionChannel.context(%{"guild_id" => "100"}) == :guild
    assert InteractionChannel.context(%{guild_id: 100}) == :guild
    assert InteractionChannel.context(%{}) == :unknown
  end

  test "a 1:1 DM resolves to the other user" do
    interaction = payload(2, %{"type" => 1, "recipients" => [%{"id" => to_string(@peer)}]})

    assert InteractionChannel.peer(interaction, @user) == {:ok, @peer}
  end

  test "a group DM keeps every recipient but the invoker" do
    interaction =
      payload(2, %{
        "type" => 3,
        "recipients" => [%{"id" => to_string(@peer)}, %{"id" => to_string(@other)}]
      })

    assert InteractionChannel.peer(interaction, @user) == {:group, [@peer, @other]}
  end

  test "recipients exclude the invoking user" do
    interaction =
      payload(2, %{
        "type" => 3,
        "recipients" => [%{"id" => to_string(@user)}, %{"id" => to_string(@peer)}]
      })

    assert [%{"id" => recipient}] = InteractionChannel.recipients(interaction, @user)
    assert recipient == to_string(@peer)
  end

  test "a DM with the bot has no counterpart even though it has a recipient" do
    interaction = payload(1, %{"type" => 1, "recipients" => [%{"id" => "999"}]})

    assert InteractionChannel.peer(interaction, @user) == :bot_dm
  end

  test "a DM without recipients is unknown" do
    assert InteractionChannel.peer(payload(2, %{"type" => 1}), @user) == :unknown
    assert InteractionChannel.peer(%{}, @user) == :unknown
  end

  test "a group DM without recipients is unknown" do
    assert InteractionChannel.peer(payload(2, %{"type" => 3, "recipients" => []}), @user) ==
             :unknown
  end

  test "labels prefer the display name and fall back to the username" do
    assert InteractionChannel.label(%{"global_name" => "Bee", "username" => "bee"}) == "Bee"
    assert InteractionChannel.label(%{"username" => "bee"}) == "bee"
    assert InteractionChannel.label(%{}) == nil
  end

  test "avatar URLs use the hash when present and a placeholder otherwise" do
    assert InteractionChannel.avatar_url(@peer, "abc") =~
             "https://cdn.discordapp.com/avatars/#{@peer}/abc.png"

    assert InteractionChannel.avatar_url(@peer, nil) =~
             "https://cdn.discordapp.com/embed/avatars/"
  end
end

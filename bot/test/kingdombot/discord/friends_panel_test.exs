defmodule Kingdombot.Discord.FriendsPanelTest do
  use ExUnit.Case, async: true

  alias Kingdombot.Discord.FriendsPanel

  @target 600_000_000_000_000_000

  defp base_state do
    %{
      target: @target,
      user: %{"id" => to_string(@target), "global_name" => "Target", "avatar" => "hash"},
      recipients: [],
      relationship: :friend,
      ignored: false,
      since: "2025-01-22T00:26:18.616000+00:00",
      spam: false,
      notice: nil,
      confirm: nil
    }
  end

  defp walk(component) when is_map(component) do
    children =
      List.wrap(Map.get(component, :components)) ++ List.wrap(Map.get(component, :accessory))

    [component | Enum.flat_map(children, &walk/1)]
  end

  defp walk(_component), do: []

  defp components(payload), do: Enum.flat_map(payload.components, &walk/1)

  test "is ephemeral and a components V2 message" do
    payload = FriendsPanel.payload(base_state())

    assert Bitwise.band(payload.flags, 64) == 64
    assert Bitwise.band(payload.flags, 32_768) == 32_768
    assert payload.allowed_mentions == %{parse: []}
  end

  test "stays inside the 40 component budget when everything is shown" do
    state = %{
      base_state()
      | ignored: true,
        spam: true,
        confirm: "block",
        notice: "`[blocked]` Blocked"
    }

    assert length(components(FriendsPanel.payload(state))) <= 40
  end

  test "a confirmation offers exactly confirm and cancel" do
    payload = FriendsPanel.payload(%{base_state() | confirm: "remove"})

    ids =
      payload
      |> components()
      |> Enum.flat_map(fn component -> List.wrap(Map.get(component, :custom_id)) end)

    assert ids == ["friends:confirm:remove:#{@target}", "friends:cancel:#{@target}"]

    texts =
      payload
      |> components()
      |> Enum.filter(&(Map.get(&1, :type) == 10))
      |> Enum.map_join("\n", &Map.get(&1, :content, ""))

    assert texts =~ "Remove Target from your friends?"
  end

  test "adds a picker only when someone else is in the channel" do
    single = %{base_state() | recipients: [%{"id" => "1", "username" => "a"}]}
    refute Enum.any?(components(FriendsPanel.payload(single)), &(Map.get(&1, :type) == 3))

    many = %{base_state() | target: nil, recipients: [%{"id" => "1"}, %{"id" => "2"}]}
    assert Enum.count(components(FriendsPanel.payload(many)), &(Map.get(&1, :type) == 3)) == 1
  end

  test "custom ids and labels fit Discord's limits" do
    payload = FriendsPanel.payload(%{base_state() | ignored: true})

    Enum.each(components(payload), fn component ->
      case Map.get(component, :custom_id) do
        nil -> :ok
        custom_id -> assert String.length(custom_id) <= 100
      end

      case Map.get(component, :label) do
        nil -> :ok
        label -> assert String.length(label) <= 80
      end
    end)
  end

  test "labels the target without a display name by mention" do
    state = %{base_state() | user: %{}}
    assert FriendsPanel.target_label(state) == "<@#{@target}>"
    assert FriendsPanel.target_label(%{state | target: nil}) == "nobody yet"
  end

  test "uses no container accent color" do
    [container | _rest] = components(FriendsPanel.payload(base_state()))
    assert Map.get(container, :accent_color) == nil
  end
end

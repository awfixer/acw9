defmodule Kingdombot.Discord.FriendsPanel do
  @moduledoc """
  Builds the Components V2 friend-management panel.

  The panel is an ephemeral message so only the invoking user sees it, and every
  control carries its target and action in the `custom_id` (`friends:do:remove`
  plus the user ID), so a click never depends on stored state. The relationship
  status is best-effort: an OAuth2 relationship list only returns friends, so
  "blocked" and "pending" are not visible and the panel offers those actions
  unconditionally instead of guessing.

  Layout follows the repo design language: no container accent color, brackets
  for state labels, native Discord components only.
  """

  alias Kingdombot.Discord.InteractionChannel

  import Bitwise

  @ephemeral_flag 64
  @components_v2_flag 32_768

  @action_row 1
  @button 2
  @string_select 3
  @section 9
  @text_display 10
  @thumbnail 11
  @separator 14
  @container 17

  @primary 1
  @secondary 2
  @danger 4

  @doc "Builds the panel payload for the given state."
  @spec payload(map()) :: map()
  def payload(state) do
    %{
      flags: @ephemeral_flag ||| @components_v2_flag,
      allowed_mentions: %{parse: []},
      components: [container(state)]
    }
  end

  @doc "Returns the target's display label, falling back to a mention."
  @spec target_label(map()) :: String.t()
  def target_label(%{target: nil}), do: "nobody yet"

  def target_label(state) do
    user = Map.get(state, :user) || %{}

    cond do
      label = InteractionChannel.label(user) -> label
      is_integer(state.target) -> "<@#{state.target}>"
      true -> "that account"
    end
  end

  defp container(state) do
    %{
      type: @container,
      components:
        List.flatten([
          notice_block(state),
          header_block(state),
          confirm_block(state),
          action_block(state),
          picker_block(state)
        ])
    }
  end

  defp notice_block(%{notice: notice}) when is_binary(notice) and notice != "" do
    [%{type: @text_display, content: notice}, %{type: @separator, divider: true, spacing: 1}]
  end

  defp notice_block(_state), do: []

  defp header_block(%{target: nil} = state) do
    hint = Map.get(state, :hint) || "Pick who this is about."

    [
      %{type: @text_display, content: "**[friends]** #{hint}"},
      %{type: @separator, divider: true, spacing: 1}
    ]
  end

  defp header_block(state) do
    user = Map.get(state, :user) || %{}
    label = InteractionChannel.label(user) || "user"
    subtitle = subtitle(state)

    section = %{
      type: @section,
      components: [
        %{
          type: @text_display,
          content: "**[friends]** #{label} <@#{state.target}>\n#{subtitle}"
        }
      ],
      accessory: %{
        type: @thumbnail,
        media: %{
          url: InteractionChannel.avatar_url(state.target, Map.get(user, "avatar"))
        }
      }
    }

    [section, %{type: @separator, divider: true, spacing: 1}]
  end

  defp subtitle(state) do
    status =
      case Map.get(state, :relationship) do
        :friend -> "`[friend]`"
        :none -> "`[not a friend]`"
        _other -> "`[unknown]` Discord didn't return a relationship state"
      end

    status
    |> append_since(Map.get(state, :since))
    |> append_flag(Map.get(state, :ignored), "`[ignored]` their DMs sit outside your main list")
    |> append_flag(Map.get(state, :spam), "Discord flagged a pending request as spam")
  end

  defp append_since(text, since) when is_binary(since) do
    case DateTime.from_iso8601(since) do
      {:ok, datetime, _offset} -> text <> " since <t:#{DateTime.to_unix(datetime, :second)}:R>"
      _other -> text
    end
  end

  defp append_since(text, _since), do: text

  defp append_flag(text, true, flag), do: text <> "\n" <> flag
  defp append_flag(text, _value, _flag), do: text

  defp confirm_block(%{confirm: nil}), do: []

  defp confirm_block(%{confirm: "report"} = state) do
    [
      %{type: @text_display, content: "Report #{target_label(state)} to Discord for spam?"},
      confirm_row("report", state.target)
    ]
  end

  defp confirm_block(%{confirm: "block"} = state) do
    [
      %{
        type: @text_display,
        content:
          "Block #{target_label(state)}? This also removes the friendship and cancels any pending request."
      },
      confirm_row("block", state.target)
    ]
  end

  defp confirm_block(%{confirm: "remove"} = state) do
    [
      %{type: @text_display, content: "Remove #{target_label(state)} from your friends?"},
      confirm_row("remove", state.target)
    ]
  end

  defp confirm_block(_state), do: []

  defp confirm_row(action, user_id) do
    %{
      type: @action_row,
      components: [
        button("Confirm", "friends:confirm:#{action}:#{user_id}", @danger),
        button("Cancel", "friends:cancel:#{user_id}", @secondary)
      ]
    }
  end

  defp action_block(%{confirm: confirm}) when is_binary(confirm), do: []

  defp action_block(%{target: nil}), do: []

  defp action_block(state) do
    primary =
      if Map.get(state, :relationship) == :friend do
        button("Remove", "friends:do:remove:#{state.target}", @primary)
      else
        button("Add friend", "friends:do:add:#{state.target}", @primary)
      end

    ignore =
      if Map.get(state, :ignored) do
        button("Unignore", "friends:do:unignore:#{state.target}", @secondary)
      else
        button("Ignore", "friends:do:ignore:#{state.target}", @secondary)
      end

    [
      %{
        type: @action_row,
        components: [
          primary,
          ignore,
          button("Block", "friends:do:block:#{state.target}", @secondary),
          button("Unblock", "friends:do:unblock:#{state.target}", @secondary)
        ]
      },
      %{
        type: @action_row,
        components: [
          button("Report spam", "friends:do:report:#{state.target}", @secondary),
          button("Nickname", "friends:do:nickname:#{state.target}", @secondary),
          button("Refresh", "friends:do:panel:#{state.target}", @secondary)
        ]
      }
    ]
  end

  defp picker_block(%{context: :bot_dm}), do: []

  defp picker_block(%{target: target, recipients: recipients})
       when not is_nil(target) and length(recipients) < 2,
       do: []

  defp picker_block(%{recipients: [_ | _] = recipients}) do
    options =
      recipients
      |> Enum.take(25)
      |> Enum.map(fn recipient ->
        id = recipient |> Map.get("id")

        %{
          label: InteractionChannel.label(recipient) || "user #{id}",
          value: to_string(id)
        }
      end)

    [
      %{
        type: @action_row,
        components: [
          %{
            type: @string_select,
            custom_id: "friends:target",
            placeholder: "Choose who this is about",
            min_values: 1,
            max_values: 1,
            options: options
          }
        ]
      }
    ]
  end

  defp picker_block(_state), do: []

  defp button(label, custom_id, style) do
    %{type: @button, style: style, label: label, custom_id: custom_id}
  end
end

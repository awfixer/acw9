defmodule Kingdombot.Discord.Resolution do
  @moduledoc """
  Formats actionable Discord error messages with a concise cause and
  resolution links.
  """

  alias Kingdombot.Discord.DiscordUserApi

  @max_length 1900

  @spec install_url() :: String.t()
  def install_url, do: DiscordUserApi.install_url()

  @spec companion_url() :: String.t()
  def companion_url do
    install_url() |> String.trim_trailing("/") |> Kernel.<>("/companion")
  end

  @spec connections_url() :: String.t()
  def connections_url, do: "https://dash.acw.rest/dash/connections"

  @spec discord_url() :: String.t()
  def discord_url, do: "https://discord.com/channels/@me"

  @doc "Builds an ephemeral response with cause and resolution steps."
  @spec message(String.t(), String.t(), [String.t()]) :: String.t()
  def message(tag, why, fixes) when is_binary(tag) and is_binary(why) and is_list(fixes) do
    fix_lines =
      fixes
      |> Enum.reject(&(&1 in [nil, ""]))
      |> Enum.map(&"- #{&1}")
      |> Enum.join("\n")

    body =
      if fix_lines == "" do
        "`[#{tag}]` #{why}"
      else
        "`[#{tag}]` #{why}\n**How to fix:**\n#{fix_lines}"
      end

    if String.length(body) > @max_length do
      String.slice(body, 0, @max_length - 1) <> "…"
    else
      body
    end
  end

  @spec truncate(String.t(), pos_integer()) :: String.t()
  def truncate(value, max) when is_binary(value) and is_integer(max) and max > 0 do
    if String.length(value) > max, do: String.slice(value, 0, max - 1) <> "…", else: value
  end

  def truncate(value, _max), do: to_string(value)
end

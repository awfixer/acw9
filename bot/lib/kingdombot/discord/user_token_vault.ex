defmodule Kingdombot.Discord.UserTokenVault do
  @moduledoc """
  AES-256-GCM encryption for Discord user OAuth tokens captured by
  install.acw.rest.

  Format matches `workers/install/src/index.ts`: `v1.<base64url(iv)>.<base64url(ct||tag)>`
  with a key of SHA-256(`DISCORD_OAUTH_TOKEN_KEY`) and no additional
  authenticated data.
  """

  @prefix "v1."
  @iv_size 12
  @tag_size 16

  @spec encrypt(String.t()) :: {:ok, String.t()} | {:error, :no_key}
  def encrypt(plaintext) when is_binary(plaintext) do
    with {:ok, key} <- key() do
      iv = :crypto.strong_rand_bytes(@iv_size)

      {ciphertext, tag} =
        :crypto.crypto_one_time_aead(:aes_256_gcm, key, iv, plaintext, <<>>, true)

      {:ok,
       @prefix <>
         Base.url_encode64(iv, padding: false) <>
         "." <> Base.url_encode64(ciphertext <> tag, padding: false)}
    end
  end

  @spec decrypt(term()) :: {:ok, String.t()} | :error
  def decrypt(@prefix <> rest) when is_binary(rest) do
    with [iv_b64, ct_b64] <- String.split(rest, ".", parts: 2),
         {:ok, iv} when byte_size(iv) == @iv_size <- Base.url_decode64(iv_b64, padding: false),
         {:ok, data} when byte_size(data) > @tag_size <-
           Base.url_decode64(ct_b64, padding: false),
         ct_size = byte_size(data) - @tag_size,
         ciphertext = binary_part(data, 0, ct_size),
         tag = binary_part(data, ct_size, @tag_size),
         {:ok, key} <- key(),
         plaintext when is_binary(plaintext) <-
           :crypto.crypto_one_time_aead(:aes_256_gcm, key, iv, ciphertext, <<>>, tag, false) do
      {:ok, plaintext}
    else
      _ -> :error
    end
  end

  def decrypt(_other), do: :error

  @doc "Encrypts if a key is configured; otherwise returns an error."
  @spec encrypt!(String.t()) :: String.t()
  def encrypt!(plaintext) do
    case encrypt(plaintext) do
      {:ok, token} -> token
      {:error, :no_key} -> raise "DISCORD_OAUTH_TOKEN_KEY is not configured"
    end
  end

  defp key do
    case Application.get_env(:kingdombot, :discord_oauth_token_key) do
      secret when is_binary(secret) and byte_size(secret) >= 32 ->
        {:ok, :crypto.hash(:sha256, secret)}

      _other ->
        {:error, :no_key}
    end
  end
end

# MR0C Manager — SSH Owner Login

## Roles

- **Server Owner** signs in with the dedicated main Ed25519 SSH key configured as `MR0C_ROOT_SSH_PUBLIC_KEY`.
- **Owner** signs in with the separate secondary Ed25519 public key registered on their Owner account.
- **Modder** continues to sign in with their username and password.

The browser signs a short-lived, one-use challenge locally. The private key is not uploaded to the server. Only the public key is stored by MR0C Manager.

## Configure the Server Owner main key

On the Server Owner's trusted device (Termux is supported), generate a dedicated key pair:

```sh
ssh-keygen -t ed25519 -C "mroc-server-main" -f ~/.ssh/mroc_server_main -N ""
cat ~/.ssh/mroc_server_main.pub
```

Copy the entire output of the `.pub` file into the Vercel environment variable `MR0C_ROOT_SSH_PUBLIC_KEY`. Set `MR0C_ROOT_AUTH_EMAIL` to the email address of the existing Supabase Auth user whose `app_metadata.role` is `admin`. Keep the private file `~/.ssh/mroc_server_main` on the Server Owner's device. Do not put it in GitHub, Vercel environment variables, or the Owner form.

Redeploy the Vercel project after adding or changing environment variables.

## Create a secondary key for each Owner

Each Owner should generate a separate key pair on their own trusted device:

```sh
ssh-keygen -t ed25519 -C "mroc-owner-USERNAME" -f ~/.ssh/mroc_owner_USERNAME -N ""
cat ~/.ssh/mroc_owner_USERNAME.pub
```

The Server Owner creates the Owner account and registers the full `.pub` line in **Quản lý Owner**. Give the Owner their username and let them keep the matching private key. Never ask them to send the private key.

## Browser compatibility and key format

The current web signer supports an unencrypted OpenSSH Ed25519 private-key file. It does not support RSA, ECDSA, PEM PKCS#8 files, or OpenSSH keys protected by a passphrase. Use a dedicated key only for MR0C Manager, keep the device protected, and replace/revoke the public key immediately if the private key may have been exposed.

SSH challenge lifetime is 90 seconds and each challenge can be used only once. Owner account deactivation blocks new SSH logins. Existing Supabase sessions should be signed out when an Owner is deactivated or removed.

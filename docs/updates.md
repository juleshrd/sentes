# Updates

## Two channels

| Channel | What you get | For whom |
| --- | --- | --- |
| `stable` | Numbered versions, published once they have run on `experimental` for a while | Everyone, this is the default |
| `experimental` | Every change, minutes after it is made | Those who want it first and accept a bug now and then |

Each channel follows the branch of the same name. Choose with `SENTES_VERSION` in `.env`: `stable`, `experimental`, an exact version such as `1.2.0` to stay on it, or `1.2` to get its fixes only. Then:

```sh
docker compose pull && docker compose up -d
```

Add `--profile https` after `docker compose` in the second command if you use the built-in proxy. On a platform such as Coolify, deploy the image `ghcr.io/juleshrd/sentes:stable` and redeploy to update.

Moving from `experimental` to `stable` only works once `stable` has caught up with your database. Until then, the app refuses to start and says so.

On `stable`, the app looks for a new version once a day and shows what it brings. It never updates by itself, which would mean giving it control of Docker on your server.

## What protects your data

- When a version needs to change the database, it first copies it to `/data/backups`. The last five copies are kept.
- The change is made in full or not at all. If it fails, your data is as it was and you can start the previous version again.
- A version refuses to open a database changed by a newer one, instead of damaging it.

These copies are on the same disk as the app. They do not replace [a backup kept elsewhere](../README.md#update-and-back-up).

## Going back to the previous version

If the database did not change between the two versions, set `SENTES_VERSION` to the previous one and run the update command. Otherwise the app stops with “updated by a newer version”, and you need the copy too. What you or your assistant entered since the update is lost; watch data syncs again.

1. Stop the app and list the copies. The name gives the date and time, in UTC.

   ```sh
   docker compose stop sentes
   docker compose run --rm --no-deps sentes ls /data/backups
   ```

2. Put one back. The current database moves to `/data/set-aside`.

   ```sh
   docker compose run --rm --no-deps sentes sh -c '
     cd /data && mkdir -p set-aside && mv sentes.db* set-aside/ &&
     cp backups/THE-COPY.db sentes.db'
   ```

3. Set `SENTES_VERSION` to the previous version in `.env`, then `docker compose up -d`.

## Restoring a backup

This puts back the `backup` folder made with the command in the [README](../README.md#update-and-back-up), on the same server or on a new one. On a new one, copy `compose.yaml` and your `.env` first. The version has to be the one that made the backup, or a later one.

```sh
docker compose stop sentes
(cd backup && tar c sentes.db*) | docker compose run --rm --no-deps -T sentes sh -c '
  cd /data && mkdir -p set-aside &&
  for f in sentes.db*; do [ ! -e "$f" ] || mv "$f" set-aside/; done && tar x'
docker compose up -d
```

What was there moves to `/data/set-aside`. Do not use `docker compose cp` to put files back: they would belong to another user, and the app could not write to them.

With another `SENTES_SECRET`, everything is there except the access to your watch and the notifications: connect the watch and turn them on again in the settings.

To try a backup without touching your instance, do the same in another folder, with its own `compose.yaml` on another port and its own project name (`docker compose -p sentes-try`).

## Skills and tools of your assistant

A skill installed in an assistant is a copy that nobody updates. Each one carries a version, and Sentes gives the current ones at the start of a conversation: an assistant with an outdated copy reads the new text from Sentes and offers to update yours.

After an update that adds tools, open a new conversation. One that is already open keeps the list of tools it started with.

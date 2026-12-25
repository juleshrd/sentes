# Security

Sentes holds health data, GPS traces and the access to a Garmin or COROS account. Please report anything that could expose them.

## Report a problem

Use [private vulnerability reporting](https://github.com/juleshrd/sentes/security/advisories/new), not a public issue. Say what an attacker could do, how to reproduce it, and which version you run (Settings, Version). Try it with the demo data (`DEMO=1`), and leave out real keys, health data and traces.

Sentes is maintained by one person in their spare time. Expect a first answer within about a week. You will be told when a fix is out, and credited in the advisory if you want to be.

## Supported version

The latest published version, and the latest commit on `experimental`. Fixes are not backported to older versions.

## In scope

- Getting in without the password, or claiming an instance that already has an owner
- The OAuth flow, and what an assistant can do through `/mcp`
- Reading the Garmin key or the COROS access, or recovering them from a copy of the database without `SENTES_SECRET`
- Exposing personal data: exports, shared images that reveal a hidden start or finish, files kept offline
- A crafted FIT file, plan import or web page that attacks the app

## Out of scope

- An attacker who already controls the server, or holds both the database and `SENTES_SECRET`
- An instance served without HTTPS
- Problems in Garmin or COROS, in an assistant, or in a map service: report those to them

## If you host an instance

Serve it over HTTPS, keep `SENTES_SECRET` out of your backups of `/data`, and [update](docs/updates.md) to get fixes. Training and health data are stored unencrypted in the database, so protect those backups. If you think a Garmin key or a COROS access has leaked, revoke it from your account with them.

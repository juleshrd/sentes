<div align="center">
  <img src="static/icon.svg" width="88" alt="">
  <h1>Sentes</h1>
  <p><strong>The training app you run in tandem with your AI.</strong><br>
  You talk to your assistant. Sentes gives it your real data, and shows you the result.</p>
  <p>
    <a href="https://github.com/juleshrd/sentes/actions/workflows/ci.yml"><img src="https://github.com/juleshrd/sentes/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-12805a" alt="License: AGPL-3.0"></a>
    <a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/MCP-built_in-12805a" alt="MCP built in"></a>
  </p>
  <p><a href="#how-the-tandem-works">How it works</a> · <a href="#run-it-at-home">Run it at home</a> · <a href="#good-to-know">Good to know</a> · <a href="CONTRIBUTING.md">Contribute</a></p>
</div>

![A chat with an assistant about a long run, next to the session and nutrition screens it filled in](docs/images/tandem.webp)

## How the tandem works

Sentes is a self-hosted web app for runners, on the road and on trails. There is no mode to choose: a flat run leads with its pace, a hilly one with its climbs. It reads your Garmin or COROS watch and has an [MCP](https://modelcontextprotocol.io) server built in, so Claude, ChatGPT or Mistral can read your training and write in it. Neither half is much use alone: the assistant would know nothing about you, and the app would be one more dashboard.

| You say | Your assistant | Sentes shows |
| --- | --- | --- |
| “I have a 50 km race on May 30.” | Asks about your past, your week and your terrain, then builds the plan | The race, a countdown, every session |
| “Long run done, 8/10, two scoops and a gel.” | Logs it, works out your carbs per hour, gives feedback | The session, your fuelling curve, the next step |
| “My knee hurts.” | Tracks the pain and suggests a lighter week | The change, waiting for your yes or no |
| *A photo of a gel’s label* | Reads the carbs, sodium and caffeine | The product, its stock, how your stomach took it |

Two rules keep you in charge: the assistant proposes plan changes and **you accept them**, and the watch never overwrites what you entered.

The assistant also learns the job. Sentes comes with [seven skills](skills/en) for getting started, debriefs, coaching, strength, nutrition, race sheets and the morning check-in.

## Why I built it

Garmin Connect is a maze: menus inside menus, and hundreds of numbers that never tell you what to do today. I wanted something nicer to open, and I was already talking to an AI about my training. So I gave the two of them a place to meet.

## What’s inside

![Today, calendar, fitness and race screens on a phone](docs/images/screens.webp)

- **Today**: recovery, sleep, the day’s session
- **Plan**: week by week up to race day, with strength circuits to follow on screen
- **Sessions**: GPS maps, kilometre by kilometre or climb by climb, repetitions against their target pace, GPX export, a map that uncovers itself as you run, images to share
- **Nutrition**: carbs per hour, test after test, until your stomach is ready for race day
- **Race times**: how long each planned race would take you today, as an honest range that narrows as you train, and how it changed. On the road, from 5 km to the marathon, with or without a race planned
- **Race sheet**: on the road, the pace to hold, your splits and your gels. On trails, give the GPX to your assistant and get passing times, aid stations, cut-offs and what to eat between them, based on your own tests. It opens without a network
- **Rewards**: levels taken from your own plan (longer, steeper, better fuelled) to pass on the way to race day, and planned rest never breaks a streak

**Best on your phone’s home screen**: [add it there](#5-put-it-on-your-phone) and it opens full screen, like any other app. It has a proper desktop layout too.

## Run it at home

You need a server with Docker, a domain name pointing to it, a Garmin or COROS watch and an AI assistant that accepts custom MCP connectors.

**Just looking?** Run it with made-up data and open http://localhost:3000 (password: `demo-sentes`):

```sh
docker run --rm -p 127.0.0.1:3000:3000 -e DEMO=1 -e LOCALE=en -e ORIGIN=http://localhost:3000 ghcr.io/juleshrd/sentes:stable
```

### 1. Start the app

Use your own domain and time zone in `.env`:

```sh
mkdir sentes && cd sentes
curl -O https://raw.githubusercontent.com/juleshrd/sentes/stable/compose.yaml

cat > .env <<EOF
ORIGIN=https://sentes.example.com
SENTES_SECRET=$(openssl rand -hex 32)
TZ=Europe/Paris
EOF

docker compose --profile https up -d
docker compose logs sentes
```

The log prints a first-launch path, `/accueil?code=…`: open it on your domain and choose a password.

The `https` profile runs [Caddy](https://caddyserver.com), which gets a certificate for you and needs ports 80 and 443. It also compresses pages and data (gzip, zstd), which makes the app noticeably faster on a slow connection. Already have a reverse proxy, or a platform like Coolify? Leave the profile out and send traffic to port 3000. **Turn compression on in your proxy** (gzip or Brotli): without it, every page and its data cross the network in full. Some platforms do it already. HTTPS is required either way, because assistants refuse to connect without it.

### 2. Connect your watch

- **Garmin**: [create a personal API key](https://connect.garmin.com/app/settings/personalApiToken) in Garmin Connect and paste it in the app. It is read-only. Sentes then reads your whole history, back to your first day: the last four months at once, the rest little by little in the background.
- **COROS** (beta): press *Continue with COROS*, sign in on their website and accept.

Either way, the access is stored encrypted on your server.

### 3. Connect your assistant

Add `https://your-domain/mcp` as a custom connector, sign in to Sentes and accept. The app shows the steps for each assistant, and you can cut the access in the settings at any time.

### 4. Say hello

The app gives you a first message to paste. Your assistant gets to know you, then suggests a plan. From there, you just talk.

### 5. Put it on your phone

Sentes is at its best from your home screen: full screen, one tap away, with a notification when a session comes in. No app store involved, your browser does it:

- **iPhone**: open your Sentes address in Safari, tap **Share**, then **Add to Home Screen**.
- **Android**: open it in Chrome, tap the **⋮** menu, then **Install app** or **Add to Home screen**.

Then open Sentes from its new icon and turn notifications on in the settings. On iPhone, they only work from that icon, not in a Safari tab.

### Update and back up

The app tells you when a new version is out, and what it brings. Leave `--profile https` out if you use your own proxy:

```sh
docker compose pull && docker compose --profile https up -d
```

Sentes copies its database before changing it, and [docs/updates.md](docs/updates.md) shows how to go back. The same page explains the `experimental` channel, for those who want every change as soon as it is made.

Everything lives in one SQLite file. To copy it safely:

```sh
docker compose stop sentes && docker compose cp sentes:/data ./backup && docker compose start sentes
```

Keep a copy of `.env` too, but somewhere else: with both, anyone could use your watch access. Without `SENTES_SECRET`, you only have to connect your watch and turn notifications on again. The rest of the database is not encrypted, so protect the backup. [Putting it back](docs/updates.md#restoring-a-backup) takes one command: try it once, before you need it.

## Good to know

- **One instance, one runner.** There are no accounts. A friend who wants in runs their own.
- **Garmin.** Personal API keys last from 30 days to a year, then you create a new one.
- **COROS is in beta.** It goes through [their official MCP server](https://github.com/coroslab/COROS-MCP), and nobody has tried it with a real watch yet: if something is missing or looks wrong, please [open an issue](https://github.com/juleshrd/sentes/issues/new/choose). COROS gives no heart-rate zones, so the share of easy running stays empty, and it hands out 50 recordings a day, so older routes and elevation arrive over a few days.
- **One watch at a time.** Changing brand keeps what is already there. Sentes only reads: it cannot send workouts to your watch.
- **Assistants.** Sentes is used day to day with Claude. ChatGPT and Mistral should work through the same standard, but nobody has confirmed them end to end yet. What you can do also depends on your assistant’s plan.
- **Language.** The app speaks English and French. You choose during setup, and can switch later in Settings.
- **Not medical advice.** The recovery score is [a simple formula](docs/architecture.md#formulas), not a diagnosis.

**Your data** stays on your server, with no analytics. What leaves it: whatever your assistant reads goes to its provider, and the map providers ([OpenFreeMap](https://openfreemap.org), or IGN in France) see your IP address and the area on screen, never your track. To name the places and streets you run along, the server also asks OpenFreeMap for the map squares around your paths, about 2 km wide. When your assistant gives it the address of a race’s GPX file, the server downloads that file. If you turn notifications on, they go through your browser’s push service (Apple, Google or Mozilla), encrypted so that it cannot read them. Once a day the server asks GitHub for the latest version number, which you can turn off in the settings.

## Contributing

Bug reports, ideas and pull requests are welcome. Pull requests go to the `experimental` branch, not `stable`. [CONTRIBUTING.md](CONTRIBUTING.md) gets you set up, and [docs/architecture.md](docs/architecture.md) shows where things live. Tried it with ChatGPT or Mistral? Tell us how it went. Found a security problem? See [SECURITY.md](SECURITY.md).

## License

[AGPL-3.0-or-later](LICENSE). Use it, change it, host it. If you offer a modified version as an online service, share its source code.

Sentes is an independent project, not affiliated with or endorsed by Garmin or COROS. Garmin and Garmin Connect are trademarks of Garmin Ltd. or its subsidiaries. COROS is a trademark of its owner.

# Use Asch away from home

Your key and your work should never travel where others can read them. There are
three ways to reach Asch from another device.

| | Where it works | Encrypted | Who can open it |
|---|---|---|---|
| `python run.py --anywhere` | everywhere | yes | only your own devices |
| `python run.py --host 0.0.0.0` | on your wifi | no | everyone you let in |
| your own domain | everywhere | yes | everyone who has a key |

Nobody just walks in. Your own computer doesn't need a login, other devices have
to knock and you let them in, see [identity.md](identity.md#knock). Your own
domain needs a login for everyone: run `python run.py --login` once.

## Your own devices: `--anywhere`

1. Install [Tailscale](https://tailscale.com/download) on your computer and your
   phone, and sign in with the same account. It's free for personal,
   non-commercial use.
2. Start Asch with `python run.py --anywhere`. The first time, Tailscale can
   show a link where you turn on https certificates.
3. Open the Overview page, press **Connect phone** and scan the code.

Asch still only listens on your own computer. Tailscale passes the connection on
and encrypts it all the way, so nobody in between can read it, Tailscale
included. Tailscale does know which devices you have. The address is made with a
public certificate, so the name of your computer ends up in a public list. Give
it a boring name if you don't want that.

Stop Asch with Ctrl+C and the address is gone too.

## Only at home: `--host 0.0.0.0`

Fine on your own wifi. Don't use it at a school, in a café or a hostel: someone
on the same wifi could read your key on the way.

## A team or an organization: your own domain

Put a proxy with https in front of Asch. `deploy/workspace/Caddyfile` shows how
with Caddy, which gets the certificate for you. Then set
`ASCH_PUBLIC_URL=https://asch.example.org` in `.env`, so the code for the phone
has the right address, and invite people under Account.

## What the phone app does

- It never sends your key to an internet address without https.
- On plain http your server first has to sign something, so another computer on
  the same address doesn't get your login. Plain http still isn't encrypted: use
  `--anywhere` if you don't trust everyone on your wifi.
- The phone's secret key is in its own safe storage. Lost your phone? Remove it
  under Account on another device, and it's out right away. How accounts work is
  in [identity.md](identity.md).

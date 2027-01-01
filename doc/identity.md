# Accounts

Asch has its own accounts. There's no outside service, no password, no email and
no SMS. The code is in `core/identity.py`, `api/routers/identity.py`,
`dashboard/src/lib/keys.js` and `asch-mobile/src/keys.js`.

## How you sign in

Every device makes two keys that belong together. The **secret key** stays on the
device. The **public key** goes to your server.

1. Your device asks the server for a question. It's random and works once, for
   two minutes.
2. The device signs it with its secret key.
3. The server checks the signature with the public key.

The server has nothing to steal that can sign in. A login lasts a day. After that
the phone gets a new one by itself, and in the browser you press one button.

## Knock

You don't have to set anything up. Start Asch so other devices can reach it:

```bash
python run.py --host 0.0.0.0     # or --anywhere
```

- **The computer Asch runs on** goes right in.
- **Every other device** has to knock. It shows a number with four digits, and
  you type that number on a computer that's in. Then it makes its own key and can
  come back by itself, also after a restart.

Say **It's mine** and the device is one more device of yours. Say **It's someone
else's** and it's a new person who can only look, until you change that under
Account. You type the number instead of just pressing "yes", so a stranger who
knocks at the same moment doesn't get in by accident.

"The computer itself" means the connection comes from there, the address in the
browser is `localhost` or its own number, and no proxy is in between. If you put
your own proxy in front of Asch, use `--login`: some proxies hide that they are
there.

## With a login for everyone

For a server that more people use, or without a screen:

```bash
python run.py --login
```

Now every device needs a key, also the computer itself. Sign in with the access key it shows you. Asch offers to make this device your
key, and you stay the same person, with your chats, tasks and profile. Then:

- **Write down the recovery code.** If you lose all your devices, it's the only
  way back in. Nobody can send you a new one.
- **Phone:** press **Connect phone** and scan the code.
- **Other people:** Account > People > **Make a link**. New people can only look
  unless you choose something else.
- **Lost or stolen device:** remove it under Account. It's out right away. If it
  was unlocked, also make a new recovery code.

Keep the access key somewhere safe as a spare, or take it out of `ASCH_API_KEYS`
when you have a recovery code.

On `https` and on the computer itself the browser locks the key away, so not even
our own code can read it. On plain http browsers don't do that, and the key is
only saved in the browser. A key belongs to one address, so `localhost` and
`127.0.0.1` are two devices.

## What it protects against

| Someone... | What happens |
|---|---|
| steals the database | it has public keys and hashed codes, nothing that signs in |
| records a login and plays it back | every question works once |
| shows you a fake Asch page | a browser only uses a key on the address where it was made, and the phone checks the server's own signature |
| steals a login token | it ends within a day, and can't add a device, invite anyone or change the recovery code. Those need a fresh signature |
| finds an old invite or phone code | they work once, for 7 days and 10 minutes |
| is blocked, or has a removed device | is out at the next click, also with an access key |
| sends you a link with their own code | the page asks first if that's really you |

Who joined, which device was added and who changed a role is in the audit log.

The one who started the server can't be blocked out: their own computer or their
access key always works, because they could make a new one anyway.

## What it doesn't protect against

- **Your unlocked device.** Whoever holds it is you. Use a screen lock.
- **A login with an access key.** It can add devices and invite people without
  asking again. So make this device your
  key and use that.
- **A virus on your device**, or a changed copy of Asch.
- **Losing everything.** No device and no recovery code means the account is gone.
  Whoever runs the server can make a new access key, but not open your account.
- **Fake names.** A key shows that someone is the same person as before, not who
  they are.
- **Whoever runs the server.** They can read the database and change roles.
- **Plain http.** Someone who can change what goes over your wifi can take over a
  login. Use `python run.py --anywhere`, see [away-from-home.md](away-from-home.md).

Nobody outside this project has checked this code yet. Get that done before
people you don't know depend on it.

## For developers

Keys and signatures are Ed25519 (RFC 8032), from `cryptography` in Python, Web
Crypto in the browser and `@noble/curves` on the phone. Don't replace them with
your own. All three sign this text, with one line for each part:

```
asch, v1, purpose, server key, question, device key, extra
```

The purpose and the server key make sure a signature can't be used for something
else or on another server. `extra` is the other key or the role, when there is
one. All three test suites check the same example.

The recovery code is 160 random bits. Its secret key is
`SHA-256("asch-recovery-v1\n" + code)`. The server's key comes from
`ASCH_JWT_SECRET`, so if you change that, everyone is signed out and phones have
to be connected again.

Devices are in `data/identity.sqlite3` (`ASCH_IDENTITY_DB`). Back it up together
with `.env`.

## Planned

- Sign votes, reviews and research records with these keys, so anyone can check
  who said what. [Blind checks](blind-checks.md) are already signed by each group.
- Get back in with the help of four of seven people you chose.

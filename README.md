# Morkrum

**▶ Try it: [morkrum.siavol.workers.dev](https://morkrum.siavol.workers.dev)**

A chat that behaves like two linked teletypes: one shared sheet, no send button,
every key you press prints for everyone right away.

<p align="center"><img src="docs/screenshot.png" alt="Three people typing on one Morkrum sheet on a phone, each in their own ink" width="360"></p>

## How to play

1. Open a room and send the link to a friend.
2. Type. There's no Enter-to-send: letters just appear on everyone's sheet.
3. Type at the same time if you like. Your letters interleave.
4. No Backspace. Typos are part of the conversation.
5. Click your name to rename yourself. Everyone prints in their own ink.

Go quiet for a couple of minutes and the sheet stamps the time.
Sheets stay around for 30 days after the last keystroke, so you can come back later and carry on.

## Why "Morkrum"?

The Morkrum Company started building printing telegraphs in 1906, the ancestors of the teletype.
This is a small homage.

## Hacking

```sh
npm install
npm run dev   # http://localhost:8787
npm test      # plain-English specs, run in real browsers
```

More in [How it works](docs/how-it-works.md) and [Running it](docs/operations.md).

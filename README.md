# Base Taking War

A 3D multiplayer game for the browser. Build a base, earn money, hide it, and rob everybody else.

## Play

Open `index.html`. There is nothing to install or build.

Everyone who opens the game while online lands in the same world, without a code. If nobody is there, you play with bots and others can join you at any time. If the connection fails, the game carries on offline.

Optional endings for the address:

- `?room=ourgang` a private world for whoever uses the same word
- `?solo` offline, only bots

To play with friends on other devices, put this whole folder on any static web host (for example GitHub Pages) and share the link.

## How it works

- Generators make money. Walk up to your own to collect it; rob other people's with `E`.
- Chests and safes keep money and weapons when you get knocked out. What you carry drops on the ground.
- Build whole houses, rooms, forts and bunkers at once, or single walls, traps and stairs.
- Break someone's Base Core to take the base.
- Stand alone next to a market outpost for 7 seconds to capture it.
- Progress is saved in the browser on this device. Reset it under Menu.

## Controls

| Key | Action |
| --- | --- |
| WASD, Space | run, jump |
| C, Z | sneak (slides while running), crawl |
| Q, F | roll, kick |
| G (hold) | grab someone, let go to throw |
| Left, right click, X | first, second, third attack |
| Shift with those three | fourth, fifth, sixth attack (many weapons have them) |
| E, R | use or rob, reload or turn a building |
| B, P, U, O | build, shop, upgrades, looks and hats |
| M, Tab, T, H | map, players, chat, emotes |
| V, K, L | camera, go limp, drop 10% of your cash |

Phones and tablets get on-screen controls.

## Files

`js/catalog.js` holds every weapon, material, trap, house, upgrade and hat, so that is the place to change prices and add things. The special effects behind the stranger weapons, walls and traps are in `js/tricks.js`. The character is in `js/actor.js`, the look of the world in `js/render.js` and `js/fx.js`, and the multiplayer part in `js/net.js` and `js/game.js`. Weather is in `js/weather.js`.

Characters are blocky by default; under Looks anyone can switch to the human body. The blocks are listed in `BOX` in `js/actor.js`. `js/body.js` is the human shape and is generated: to change it, edit `tools/make-body.mjs` and run `node tools/make-body.mjs`.

One player's browser runs the world for the others. When that player leaves, another one takes over after about ten seconds. There is no server checking for cheats.

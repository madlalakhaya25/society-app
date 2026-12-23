# Screens check

Opens every member and admin page at phone width with made-up data, saves full-page screenshots and checks the mobile rules.
It never talks to the real server: `mock.cjs` answers every call from `fixture.cjs` (invented members, `example.com` emails).

```sh
# from the repo root
(cd web && python3 -m http.server 8770 --bind 127.0.0.1) &
NODE_PATH=$(npm root -g) W=360 node tests/screens/shoot.cjs   # also run with W=320
```

Screenshots land in `tests/screens/out/` (ignored by git). Look at the ones for the pages you changed.

## Rules it checks

| Rule | Fails the run |
| --- | --- |
| Nothing wider than the screen (sideways scrolling inside a strip or table is allowed) | yes |
| Button labels on **one line**; **two at most** (badges, grey descriptions and the `›` arrow are not counted) | more than two lines |
| Tap targets at least 40px tall | no, listed as "small targets" |
| The page throws no error | yes |

## Adding a screen

Add the view name to the list in `shoot.cjs`. If the screen calls a server action that is not in `fixture.cjs`, the run lists it under
"answered with {ok:true} by default": add a realistic reply to `actions` in `fixture.cjs` (copy the shape from the action's `return` in
`supabase/functions/api/lib/`).

## Back navigation check

`node tests/screens/nav.cjs` (same server as above) checks that every member and admin inner screen has a Back button and that the phone's
Back button returns to the screen before. It runs in CI beside the screens check.

## Looks

`LOOK=night W=360 node tests/screens/shoot.cjs` shows every screen in that look (`shweshwe`, `shweshwe-gold`, `indigo`, `night`, `ember`, `clear`).

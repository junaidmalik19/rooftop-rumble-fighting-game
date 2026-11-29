[![make.fun · best-two-player-fighting-game-20261129-1200](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)
[![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/junaidmalik19/rooftop-rumble-fighting-game/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)
[![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/junaidmalik19/rooftop-rumble-fighting-game/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)
# Rooftop Rumble

[![make.fun](https://img.shields.io/badge/make.fun-bounty-blue)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

An original 2-player fighting game for the make.fun bounty
[Make the best two-player fighting game](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200).

**Volt** (cyan) vs **Ember** (orange) duel on a city rooftop at dusk.
Best of 3 rounds, 60-second timer, health + meter bars, round pips.

## Controls

| | Move | Jump | Block | Punch | Kick | Special |
|---|---|---|---|---|---|---|
| Player 1 | A / D | W | S | F | G | H |
| Player 2 | Arrow keys | Up | Down | , | . | / |

Punch is short and fast, kick reaches further and hits harder, and the
special fires a long-range energy blast for 30 meter. Blocking takes almost
no damage. First to 2 round wins takes the match.

## Play

Open `game/index.html` in a desktop browser, or serve `game/` with any
static server. Press Enter or click to start; R or Enter after a match for a
rematch. `?demo=1` runs both fighters on AI (attract mode).

All art is drawn in code and all sound is synthesised with WebAudio.
No network requests, no external files.

## Entry program

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to the output directory and writes `dossier.json`:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots in `screenshots/` are real renders of the game's own code.

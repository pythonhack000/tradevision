# Your own sounds

Audio files here are local only: `.gitignore` keeps them out of the repo and the GitHub Pages build.
Use only audio you have the right to use.

Short effects (pick which file plays for each event in Settings → Звуки):

menu-select.wav, menu-move.wav, menu-back.wav, sfx-001.mp3 … sfx-073.mp3, here-we-go-again.mp3

Radio stations (the "Радио" button on the Capital screen):

| File              | Station |
|-------------------|---------|
| radio-theme.mp3   | Тема    |
| radio-welcome.mp3 | Welcome |
| radio-intro.mp3   | Интро   |
| store-hum.mp3     | 24/7    |

HUD font: put `pricedown.ttf` into `public/fonts/` and the capital counter switches to it.
Missing files fall back to the built-in synth and the Anton font. A missing radio station plays a built-in
original lo-fi loop instead (portfolio/sound/synthRadio.ts), so the deployed site always has music.

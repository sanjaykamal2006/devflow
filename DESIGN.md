# DevFlow design rules

Read this before changing any screen. It exists so a future redesign
does not drift back into generic AI-looking UI.

## The look

- Flat near-black (`#09090b`), hairline borders (`white/8%`), white
  primary buttons. Colour only where it means something: status dots
  (todo zinc, in progress sky, in review amber, done emerald).
- IBM Plex Sans for UI, IBM Plex Mono for issue keys and code.
- One column on the landing page. The product surface is the demo
  issue list itself, not a screenshot of it.
- Copy is first person and specific ("I kept losing track of my own
  bugs"), never "welcome to the future of" anything.

## Not allowed

- Gradients, glass, glow, 3D, tilt cards, particle backgrounds.
- Sparkle icons, emoji feature icons, confetti celebrations.
- Three-box feature rows, pill clouds, fake metrics, fake presence.
- A second call to action that repeats the hero button in the nav.

## Motion

- One effect at a time, and only if it stays invisible on touch:
  currently a 4% white spotlight wash on the landing demo board.
- Everything respects `prefers-reduced-motion`.

## Before shipping a UI change

- Check it at phone width (~360px) and desktop, not just in code.
- Buttons at least 44px tall, header with breathing room, one
  scrollbar, nothing crowded.
- If it looks like a template, subtract until it does not.

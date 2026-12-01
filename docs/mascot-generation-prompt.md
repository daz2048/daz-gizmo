# Example mascot generation prompt

Use this prompt with Gemini or ChatGPT to request an original mascot. Review the generated
art before adding it to the repository: it must be original or clearly usable under a
compatible licence, with no copied characters or third-party branding.

---

Create a **single-file animated SVG mascot** of an original Shiba Inu-style dog for a flashcard study app called **Julia Studyfox**.

**Visual style**

- Friendly, intelligent, energetic, and lightly mischievous
- Warm cream and orange-red fur with a white muzzle and tail tip
- Compact Shiba proportions: triangular ears, curled tail, soft curl of fur, slightly upward eyes
- Clear, rounded shapes with a consistent warm palette
- Friendly vector illustration with expressive eyes and subtle dimensional shading
- Suitable for iconography, not a realistic or photographic dog

**Animation**

- A calming idle loop with blinking, tiny breathing movement, ear twitches, and a slowly wagging curled tail
- Optional 2–3 second actions: a quick wave, celebratory hop, or book-reading pose
- Smooth motion with a short, natural resting interval
- `prefers-reduced-motion` must reduce motion or produce a static pose

**Technical requirements**

- Standalone SVG with embedded CSS; no external fonts, images, scripts, or dependencies
- Transparent background
- Viewable and recognisable at 64px, 128px, and 256px
- Export clean SVG paths or groups with descriptive IDs
- Provide the complete SVG source, not an image description
- Include an inline `aria-label="Animated Shiba Inu mascot"`
- Do not bake text, logos, trademarks, watermarks, or URLs into the artwork

**Repository integration**

- Place the final asset under `mascots/` and name it in lowercase with hyphens
- Add a matching entry to `mascots/mascots.json` with a human-readable name, `animated: true`,
  category, and accurate credit/licence fields
- Keep scripts out of the SVG; the app renders built-in mascots through an image element
- Treat the supplied static fallback as the reduced-motion or canvas-rendering fallback

**Composition**

- Full-body mascot on a transparent canvas
- Centered with clear outlines and no clip-path overflow
- Leave some breathing room around the character
- Make it feel like an app mascot, not a screenshot or a full illustration

**Do not include**

- Any text, logos, badges, memes, or third-party characters
- Realistic fur, external assets, gradients with unreadable contrast, or excessive detail
- A fixed square card background, unless requested

**Deliver**

1. The complete animated SVG
2. A static fallback
3. A list of the main animation groups and colours
4. Brief guidance for embedding it in an existing React/TypeScript app

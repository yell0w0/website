# Thomas McGill: personal site

Personal site: projects, contact, a page for
[pigeon-cli](https://github.com/yell0w0/pigeon-cli), and a private **vault**
(`vault.html`) that unlocks by playing a secret sequence of moves on a
chessboard.

There is no server and no login database. The private content is stored
**encrypted** in `vault.json`, and your moves are the key. Your browser does
all the work, so the site can be hosted anywhere that serves static files
(GitHub Pages, Cloudflare Pages, Netlify…).

---

## Using it

### First time: create your vault

1. Open the **vault** page, then **More options → Create a new vault**.
2. Play your secret moves (at least 6; 8 or more is better), then press **Next**.
3. Play the same moves again to confirm.
4. Write your notes, add any files, and press **Encrypt & download vault.json**.
5. Upload `vault.json` to the root of this repository, next to `index.html`.
   On GitHub: **Add file → Upload files**, then commit.

No one else ever sees your moves, including whoever helped you build the site.

### Unlocking

Play your moves and press **Unlock**. The moves don't need to follow chess
rules: any piece can go to any square. Only the order of the from→to squares
matters.

### Updating your content

Unlock, press **Edit**, change things, then **Encrypt & download vault.json**,
and upload the new file over the old one. **Change position** (in the editor)
lets you pick new moves; they take effect in the file you download next.

### Testing locally

Run this in the repository folder:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/vault.html>. If you open `index.html` by double-clicking
it, the page can't fetch `vault.json` on its own. Use **More options → Open a
vault file…** instead.

---

## How it works

```
your moves  ──►  "g1f3 b8c6 d2d4 …"            (the password)
                        │
          + random salt ▼
                 PBKDF2-SHA256 × 600,000        (slow on purpose)
                        │
                        ▼
                  256-bit AES key
                        │
    + random IV +       ▼
    your content ──► AES-256-GCM ──► vault.json  (public, but unreadable)
```

1. **Moves become a password.** Each move is written as its start and end
   squares, e.g. `e2e4`. The sequence joined with spaces is the password
   (`assets/board.js`).
2. **The password becomes a key** through PBKDF2, run 600,000 times. A real
   visitor waits about half a second. Someone guessing positions has to pay
   that cost for *every* guess. The random **salt** means identical moves
   give a different key in every vault, so precomputed tables are useless.
3. **The key encrypts the content** with AES-256-GCM. GCM also verifies the
   result, so wrong moves produce a clean "wrong password" error rather than
   garbage. This is how the site knows you got it right without ever storing
   the moves anywhere.
4. The salt, IV and iteration count are stored in `vault.json` in plain view.
   They aren't secret: they just let the browser repeat the same steps
   (`assets/vault-crypto.js`).

All of this uses the browser's built-in Web Crypto API. No third-party code
touches your secrets.

### Files

| File | What it does |
|---|---|
| `index.html` | Landing page: intro, projects, contact |
| `pigeon.html` | pigeon-cli project page |
| `vault.html` | The vault: chessboard, content view, editor |
| `assets/pigeon.js` | Draws and animates the pixel pigeon |
| `assets/theme.js` | Light/dark toggle; remembers your choice, else follows your device |
| `assets/pigeon-frames.js` | Pigeon frames, generated from pigeon-cli's `sprite.ts` |
| `assets/board.js` | Clickable board; records moves |
| `assets/vault-crypto.js` | Key derivation, encryption, decryption |
| `assets/markdown.js` | Small, safe Markdown renderer for your notes |
| `assets/app.js` | Connects it all; handles the create/unlock/edit flow |
| `assets/style.css` | Styling, light and dark mode |
| `vault.json` | Your encrypted content (you add this) |
| `.nojekyll` | Tells GitHub Pages to serve files as-is |

---

## How secure is it?

- **Strong against casual snooping.** Without the moves, `vault.json` is
  random-looking bytes, even though anyone can download it.
- **The weak point is guessing.** Anyone can download `vault.json` and try
  move sequences offline, as fast as their computer can run PBKDF2. There's no
  "3 wrong attempts" lockout on a static site. Your protection is having
  enough moves that guessing is hopeless:
  - Each free move has hundreds of possibilities, so 8 unpredictable moves is
    far beyond brute force.
  - Famous openings, puzzles, or "a real game I played" are the first things an
    attacker would try. Odd, meaningless moves are best.
- **Forgetting your moves means the content is gone.** There is no reset.
  Keep your own copy of anything important.
- **Old versions live on in git history.** Each `vault.json` you commit stays
  in the history, encrypted with whatever moves it used then. After changing
  your moves, old copies still open with the old moves.
- Fine for work-in-progress and personal notes. Not suitable for passwords,
  financial details, or anything you couldn't stand to have leak.

---

## Hosting on GitHub Pages

1. Push this repository to GitHub.
2. **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   choose `main` and `/ (root)`, then **Save**.
3. After a minute the site is at `https://<username>.github.io/website/`.

On a free GitHub account, Pages needs a public repository. That's fine:
everything private is inside the encrypted `vault.json`. Just never commit
your notes or files unencrypted.

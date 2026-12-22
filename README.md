# Candle Clash

**A collectible card game where every card is a real asset, and it fights with that asset's live price.**

Open packs, build a 3-card deck from SOL, BTC, ETH, BONK and PEPE, call each card LONG or SHORT, and
duel a bot for 60 seconds. Damage is the real market move of each asset, read on-chain from
MagicBlock's Pricing Oracle inside an Ephemeral Rollup. Whoever deals more damage takes the pot.

Live play uses **cUSDC**, a devnet test SPL token. Packs, stakes, payouts and card sales move it
inside the Ephemeral Rollup via MagicBlock's Ephemeral SPL Token. Cash out to your wallet after
the duel, or practice for free on recorded prices in **Arcade**.

> Program: [`3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6`](https://explorer.solana.com/address/3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6?cluster=devnet)
> on Solana **devnet**. All addresses are under [Deployment](#deployment-devnet).

Built for **Solana Blitz v11 (MagicBlock) · theme: Play the Market**.

## Try it

**Live demo: <https://candle-clash-two.vercel.app>** (free, devnet only, no real money)

The public demo includes Arcade, the three-chapter tutorial and the **3D combat**: the 3D lobby,
enlarged arena, guardian powers and net results. **2D Classic** stays available under Graphics.
**World Boss is disabled**: its program passed local MagicSVM tests but still needs an
authorized upgrade and a live devnet test.

![Aurum vs NEXUS in Nexus Core, with BTC, SOL and ETH price calls](docs/arcade-fight.webp)

[Home](docs/arcade-home.webp) · [Lobby](docs/arcade-lobby.webp) ·
[Golden Sun](docs/arcade-power.webp) · [Gold rush](docs/arcade-ultimate.webp) ·
[Combat at 320 px](docs/arcade-fight-320.webp) · [Victory](docs/arcade-result.webp) ·
[Defeat at 320 px](docs/arcade-defeat-320.webp) · [Fight report](docs/arcade-analysis.webp)

### Start without Phantom

- **Play free** opens the **Arcade lobby**. Pick a mode and press **Play**, or customize the
  guardian on the platform, visit your profile or preview an attack. Drag the guardian to
  rotate it. The chosen appearance follows that card into practice. Scroll down the home
  page to try LONG or SHORT against NEXUS, explore arenas and pairs, check market prices
  or connect to devnet.
- **Learn** opens the optional tutorial. Start with a $10 coin, predict
  up or down for Solana, then learn the terms LONG and SHORT. Use **Continue** at each step.
  SOL and ETH are already set to Up for the 15-second match against NEXUS. Try **Help** or
  **Pause**, then review the result. Use **Try again** to change BTC:
  LONG gives your team 5.84 points, SHORT gives 9.60, and NEXUS scores 8.60 either way.
- **Skills** opens chapter two directly or after the first result. Eleven self-paced drills
  teach card selection, energy, defense, attacks and the final decision. Chapter three starts
  a real practice match against NEXUS using the same cards, with optional pauses for tips.
- **Watch demo** is a separate replay with fixed decks: one recorded minute at 4× speed.
  The demo and first two chapters award no XP or virtual dollars. Chapter three counts
  as a practice match.
- Tap the center card on the home screen to see one of its four attacks. Use the arrows
  or the market prices to switch guardians.
- **Arcade → Attack gallery** lets you preview all 72 moves: four attacks and a victory
  sequence per guardian (including NEXUS), eleven pairs and Triple Synergy. **Combos** also
  previews the ten playable guardian synergies and their effects. Enable sound in the top
  bar to hear each move. Tap the scene or press Escape to skip.

### Arcade

Arcade matches have **no stakes, payouts or ranked wins**. Try **3D Duel** (or **2D Duel** in Classic),
the **Daily challenge** (same round for everyone each UTC day), **Survival** (five
increasingly rare decks), **Draft** (pick three of six) or **Bosses** (seven legendary opponents).

All five solo modes work without Phantom. At 1× each market second takes 1.4 seconds:
about 90 seconds per match including halftime, plus pauses and cut-ins. Historical rounds
offer 2× and 4×, returning to 1× for warnings, halftime and the finish.
**3D Duel → MagicBlock · Live** instead waits for 60 fresh oracle observations after opening.
The clock advances by one per sample; pauses and delayed quotes can extend the match. This
is a local simulation, independent of the staked program.

Pick three cards and call each LONG or SHORT. Every asset has a permanent guardian:
SOL → Helion, BTC → Aurum, ETH → Etherion, BONK → Blitz, PEPE → Virox. Rarity changes
their armor. In training you can try five cosmetic styles without changing power or skills.
Defeat Frostfang, Venom, Raijin, Titan, Nyx or Kitsu in **Bosses** to unlock their
local avatar. Choose Neon District, Solar Forge, Crystal Palace, Toxic Jungle, Void Dimension
or Nexus Core before fighting.

**Virtual dollars** track your simulated net in Arcade. The mode shows the amount before
you start. A win adds it, a loss subtracts it, and a draw moves nothing. The running total
starts at zero and can go negative without locking you out of play.

| Mode | Virtual change per win / loss |
|---|---:|
| Duel (recorded or live practice), friendly PvP | ±$100 |
| Daily challenge, Draft | ±$150 |
| Survival, per round | ±$200 |
| Bosses | ±$250 |

The result screen shows the net change and running total. **View analysis** opens the
points, replay and card breakdown separately. The lobby and profile use the same local
record. Reopening a signed PvP result does not earn another reward. Virtual dollars have
no cash value and never move cUSDC. The demo and introductory drills do not count.

- Tap a card to activate its guardian. Ready skills glow with fire; the ring shows the
  cooldown. Hover, focus or long-press an orb for details, or open **?** for the guide.
  Use the expand button next to the rival for fullscreen. Energy starts at 30,
  recharges by 3 per tick and caps at 100. Falling 5 points behind at a five-second checkpoint
  grants a one-time 15 energy boost.
- Shield, boost, flip while behind or use one ultimate per team. The gold ring shows
  progress toward **45 energy**. Without spending, you can cast by market tick 5
  (about seven real seconds at 1×). Switching cards changes the ultimate, but doesn't
  reset its single use. **More** reveals freeze and card power.
  Two positive cards unlock Combo. At 30 seconds choose a free flip or hold.
- Block or counter the three incoming strikes. Each missed strike costs 1.5 points.
  For the last ten seconds, protect or double both future gains and losses.
- For a **pair synergy**, select a card → **More** → choose a different asset. All ten pairs
  work in either order, even when behind. For example, **Golden Sun** absorbs 75% of SOL's
  new losses and adds 75% to BTC's new gains. **Vault** absorbs 75% of losses on both BTC and
  PEPE. Each pair costs 35 energy, lasts six ticks and shares a 12-tick cooldown with team
  Combo. The bonus uses each card's net move in that window and caps at 2.5 points per card.
- The **fight report** compares both scores and each opening prediction with actual damage.
  Scrub the chart or replay the last lead change. Try reversing one opening call or removing
  a skill: the replay rechecks energy and later moves. Individual impacts need not add up.
  Event rows show how the margin changed during that interval, not points awarded by the event.
  Missing quotes leave gaps; unverified closes show the official total with limited analysis.

Fighters close the gap and trade blows even when prices are flat. Each has a signature
effect, from Aurum's charging bull to Etherion's lightning dragon and NEXUS's singularity.
These animations do not award points. **On fire** marks a card
worth at least three points and more than half its team's positive contributions for two
successive samples. The leading team can trigger up to two cut-ins during play. Tactical
practice waits for each cut-in to finish or be skipped. The final MVP
requires a positive contribution on the winning side and a verified result. Reduced motion
keeps the badges and suppresses automatic cut-ins.

| Card | Card power (20 energy) | Ultimate (45 energy, 8 ticks) |
|---|---|---|
| SOL · Helion | Rebirth: halve losses | Rebirth: add 1.5 points and turn half of any loss into a gain |
| BTC · Aurum | Stampede: gains ×1.5 | Gold rush: gains ×3 |
| ETH · Etherion | Inversion: reverse direction | Mirror: score in either direction |
| BONK · Blitz | Overload: gains and losses ×2 | Rocket: gains ×4 and losses ×2 |
| PEPE · Virox | Toxic shield: absorb up to 5 points of loss per segment | Venom: add 0.5 points per tick |

- **PvP** is for friendly, asynchronous challenges. Enter a friend's Solana address, sign three
  picks with Phantom and send the invitation link. Your friend signs their picks and sends the
  result link back. You both replay the same historical minute without powers or turns. Phantom
  signs messages only: no transactions, funds or game account required.
- **Spectate** is read-only. Follow live devnet duels or view recent results until the Arena
  reuses their slots. No wallet required.
- **My profile** tracks XP, levels, daily missions, achievements, cosmetics, streaks, card stats
  and the last 50 Arcade and live matches. Progress stays in this browser, separately for guests
  and each wallet. Watching a duel earns no progress.

### What moves the arena?

The detector uses the last four observed changes across the five feeds. It announces an
event three ticks ahead, runs it for six and waits eight before another warning. A sustained
signal must ease before it can trigger again. One basis point (bp) is 0.01%.

| Event | Trigger, in priority order | Tactical Arcade effect |
|---|---|---|
| Trend Reversal | Two consecutive four-tick median moves change sign, each ≥ 0.75 bp in magnitude | Flip for 10 energy even when ahead |
| Volatility Storm | Highest minus lowest move ≥ 6 bp, or back-and-forth movement ≥ 1 bp per step | Regenerate 5 energy per tick instead of 3 |
| Market Freeze | Mean absolute step ≤ 0.24 bp | Shield or Freeze for 8 energy |
| Bull Rally | Median move ≥ 1.75 bp | Boost LONG for 10 energy |
| Bear Strike | Median move ≤ −1.75 bp | Boost SHORT for 10 energy |

The guided tutorial skips market events. Ordinary training includes them even with tips.
Across 1,326 overlapping historical minutes, `check-market.mjs` detected 3,297 events.
Passive scores matched exactly. With the same scripted inputs, 505 scores changed and
wins went from 952 to 963. This comparison tests one fixed strategy.
In **staked duels** the signals and combo animations are informational. The signed calls,
on-chain scoring and Hydra settlement determine the result; no skill or visual effect changes it.

### Cooperative World Boss · local verification only

The optional NEXUS event uses separate delegated accounts, with **12,000 shared HP**, three
phases and at most 12 rounds. VRF selects three assets and an attack (Weak spot, Shield or
Fury). Each wallet locks three calls before Hydra captures common start and end prices.
Rust calculates damage, apportions the last HP, and credits event XP, a cosmetic badge at
1,000 cumulative damage and a top five of synced players. No stakes or cUSDC accounts.

The [program contract](docs/world-boss.md) and [operator runbook](docs/world-boss-client.md)
cover the upgrade, concurrent smoke test, receipt audit and Phantom verification. The
client checks delegation and the ER account before allowing actions. It has no simulated boss
fallback. Keep `VITE_WORLD_BOSS_EVENT` unset until a separate test event passes on devnet.

### Play live

Choose **Connect · Devnet** in the home page's Explore bar for a 60-second devnet duel against NEXUS. Setup takes about two minutes.
Quick calls during a staked duel award 5 local XP per correct prediction on completion; they do
not change the signed opening hand, score or payout. The separate [Rust practice prototype](docs/tactical-devnet.md)
is not deployed and is not required for browser play.

1. **Switch Phantom to devnet:** Settings → Developer Settings → Testnet Mode → Solana Devnet.
   Set this in both the extension and the mobile app. On mainnet, Phantom cannot simulate devnet
   transactions and may block them. On a phone, choose **Open in Phantom**.
2. **Connect.** Entry costs about 0.02 devnet SOL. If needed, choose **Get 1 devnet SOL** or use
   [faucet.solana.com](https://faucet.solana.com).
3. **Sign and enter.** Review the base-layer transactions in Phantom. Setup creates your player,
   delegates it to the rollup, authorizes a 24 h session key and deposits **100 test cUSDC** from
   the faucet into your game account. Packs and duels need no further wallet prompts.
4. **Collection:** start with SOL, BTC and ETH. Compare two cards by multiplier and sale price.
   **Open pack** (optional, 10 cUSDC) deals three cards by VRF. The collection holds 16 cards.
   **Sell cards** burns a card for 1/3/8/25 cUSDC by rarity; you must keep three and cannot sell
   during a duel. Expected resale per pack is about 6.5 cUSDC.
5. **Duel:** check recent prices and volatility, pick three cards and call each LONG or SHORT.
   Save up to three decks. Set a stake (0.1–100 cUSDC) and choose **Start battle**. Calls are
   final: no Arcade powers or turns. Expand **MagicBlock Live** to check oracle freshness, VRF,
   session status, Hydra settlement and transaction links.
6. **Review the result.** The headline is the **net change in test cUSDC**, with stake and gross
   payout below. A 5 cUSDC stake pays 10 on a win (net +5), 0 on a loss (net −5), or 5 on
   a tie or void (net 0; an expired stake may require a claim). Open **View analysis** to
   check each card's prices and damage, see the MVP and try reversing one
   call in the what-if analysis. Save or share the result card, or choose **Rematch** to review
   the deck and stake before starting again.
7. **Funds → Cash out** brings the table balance back to your wallet: ~5–8 s.
   **Get 100 test cUSDC** tops up again: 3 claims per wallet, 10 minutes apart.
8. **Ranking:** every player of the program by wins, losses, ties and win rate, your row highlighted.
   It reads the Player accounts straight from the chain (ER, plus base for the full list), no indexer.

The top bar switches EN / ES and controls audio. Use the arrow beside **Music** to set
the volume of music and effects together; **0%** silences both. The eight original tracks cover the lobby, collection,
selection, battle, bosses, final stretch, victory and defeat. Regenerate the local MP3s with
`uv run app/scripts/music.py` and FFmpeg on PATH. The UI respects reduced motion. The original
character illustrations live in `art-src/`; the app ships local WebP artwork, fonts and sounds.
See `app/public/audio/LICENSE.txt`, `app/public/fx/LICENSE.txt` and `app/public/licenses/` for credits.

## The problem

Trading games are either fake (simulated prices, off-chain scores) or slow and expensive (every tick
is a transaction on the base layer, every action a wallet popup). A 60-second duel on live prices
needs fresh prices on-chain every second, instant moves, provable randomness for packs and decks,
and no wallet popup per click. On plain L1 that is too slow, too costly and too noisy for a game.

## Why Solana

- Fast, cheap base layer where ownership lives: the player's account (cards, stats) is a Solana PDA,
  the money is a regular SPL token in the player's own token account, and the program is a regular
  Anchor program on devnet.
- A composable ecosystem: Pyth Lazer prices, VRF, session keys and cranks all plug into one program.
- Ephemeral Rollups extend Solana itself: the same program and the same accounts, delegated to a
  rollup while the game is played.

## Why MagicBlock

| Feature | What Candle Clash uses it for |
|---|---|
| **Ephemeral Rollup** (devnet-as, ~10 ms slots, no fees) | The Player and the shared Arena are delegated to the ER. Packs, duels, scoring and settlement all run there in real time. |
| **Pricing Oracle on the ER** | Pyth Lazer feeds for 5 assets, updated inside the ER. The program reads start prices when a duel starts and end prices when it settles, checking the feed address, owner, feed id, freshness (≤ 10 s) and a plausible price range ([why](#when-the-oracle-is-wrong)). The UI polls the same accounts every second for the live chart. |
| **VRF** | Pack contents (3 cards, rarity 70 / 22 / 7 / 1 %) and the bot's deck come from verifiable randomness, delivered by a callback bound to a request id. A late or repeated callback fails, and a missing one can be refunded after 30 s. |
| **Hydra crank** | When a duel starts, the program creates a crank that settles it right after the 60 s, with the Arena as sponsor. Nobody has to send a settle transaction; on devnet it settled 0 s after the duel ended. |
| **Ephemeral SPL Token** | The player's cUSDC and the table vault are delegated token accounts: the ER projects them as normal SPL accounts, so the program moves stakes and payouts with plain SPL Token CPIs in real time. Deposit and cash out use the eSPL shuttle (3–5 s each way on devnet). |
| **Session keys** (`SessionTokenV2`) | During setup the player authorizes a 24 h session key. Packs, duels, sales and the cash out's ER step are then signed by the session key: no wallet popups while playing. The session key holds **no token authority**: the player's cUSDC sits in a game account owned by a program PDA, so the key can only act through the program's rules, and cash out can only pay the wallet's own account. |

## Live scoring and card power

The live score is an estimate. After settlement the UI recomputes it from the on-chain end prices
and checks it against the program's result.

**Scoring.** For each card: `move_cbps = (end − start) × 1 000 000 / start` (the move in hundredths
of a basis point, 0.0001 %, so sub-bps moves in a quiet minute still count), and
`damage = move_cbps × direction × power / 10 000`, in hundredths of a point (shown as points with two
decimals). All integer, checked math. A deck's score is the sum of its three cards. The higher
score wins `2 × stake`; a tie refunds the stake. Both scores can be negative: then the side that lost
less wins.

**Power by asset and rarity.** A volatile asset moves more in 60 s, so it gets a smaller multiplier.
Power is inversely proportional to each asset's typical 60 s move, with the most volatile (PEPE)
anchored at ×1.00; rarity keeps the 1 : 1.25 : 1.5 : 2 ratio. Derivation, data and simulations:
[analysis/REPORT.md](analysis/REPORT.md).

| Asset | Common | Rare | Epic | Legendary |
|---|---|---|---|---|
| SOL | ×1.44 | ×1.80 | ×2.16 | ×2.88 |
| BTC | ×1.42 | ×1.77 | ×2.13 | ×2.83 |
| ETH | ×1.40 | ×1.75 | ×2.10 | ×2.80 |
| BONK | ×1.04 | ×1.30 | ×1.56 | ×2.09 |
| PEPE | ×1.00 | ×1.25 | ×1.50 | ×2.00 |

The program reads this table when it scores (`POWER_BPS_TABLE` in `state.rs`), not the power stored
on the card, so cards minted earlier and the bot's cards follow it too.

## Balancing by volatility

With the same power for every asset, memecoins dominated: in 60 s PEPE and BONK move ~40 % more than
SOL, BTC and ETH, so their cards decided more duels. We measured each asset's typical 60 s move
from four sources (CoinGecko 30 d and 90 d hourly, 1 d at 5 min, and 25 minutes recorded at 1 Hz from
the ER oracle itself), took the median factor across them, and set power ∝ 1 / typical move.

![Share of duels each card decides, uniform vs balanced power](analysis/charts/readme_decisive.svg)

- **Validation:** 200,000 simulated duels per table and data source, with the program's exact integer
  math. On the real ER price windows, the share of duels each card decides goes from 22–32 % to
  26–28 % (spread 9.8 → 2.6 percentage points). On 30 d of hourly data: 23–36 % → 26–31 %.
- **Precision:** moves are scored in hundredths of a basis point. With whole bps, 7–15 % of cards
  dealt 0 damage in a quiet minute; now 0–4 % (only when the feed price did not change at all), and
  ties dropped from 3.9–4.8 % to 1.3 % (the structural floor: both decks with the same assets and calls).
- Reproducible: `python3 analysis/volatility.py --offline` (data in `analysis/data/`), chart with
  `python3 analysis/readme_chart.py`. Full report (Spanish): [analysis/REPORT.md](analysis/REPORT.md).

## Architecture

**Browser.** React loads `Arcade.tsx` on demand. `app/src/lib/arcade.ts` selects gap-free windows
from `app/src/data/arcade.json` (1 Hz MagicBlock capture from `analysis/data/er_samples.csv`).
Practice and live duels share `LiveDuel.tsx` and integer scoring in `prices.ts`. The fixed demo
uses `replay.json` (CSV rows 1281–1341), also the labeled fallback for Market Pulse.

`challenge.ts` verifies Ed25519 signatures in `#clash=` links and hashes both signatures to select
the PvP minute. The invitation exposes the host's picks, so PvP is non-competitive.
`progress.ts` and `ProfileContext.tsx` keep profiles and saved decks in `localStorage`.

**Rendering.** `FighterStage` feeds the same battle state to the classic renderer or
`app/src/three/`. The 3D view loads Three.js and selected GLBs on demand, shares geometry,
clones skeletons and materials, and reuses at most one idle renderer for 15 seconds.
Each of the 12 original models has 15 bones, three skinned meshes and 21 runtime motions.
The arena fills the width of the window. The side camera frames the fighters between
the floating decks, above the skill dock, and zooms at contact. On phones in landscape
the cards move to short side rails so the abilities stay within reach.
Summons and trails share geometry batches. Cut-ins use a separate camera
and the original audio clock. Rendering never supplies prices, damage or a settlement trigger.

Use **Arcade → Graphics** for Auto, High, Battery saver or Classic. Auto adjusts the
internal resolution based on sustained frame times. On phones and touch-first screens
it starts with lighter scenery, up to 360,000 pixels and at most one render pixel per
CSS pixel. Choose High for more detail. Combat targets 60 FPS, portraits
and Battery saver target 30. Paused, offscreen and covered arenas suspend the animation
loop until a visible change or resume. The first successful WebGL2
draw replaces the fallback. Failed imports, missing models and context loss restore 2D.
Reduced motion uses static poses and manual report stepping. The initial home screen
and explicit Classic mode fetched no Three.js or GLBs in the production preview. Opening
the 3D lobby loads the selected guardian; other models load as needed.

The current 12 GLBs total 4,457,084 bytes (1,315,771 with local gzip).
**Measured locally, 19 Dec 2026:** In the production preview on Chromium and AMD Radeon,
the arena filled **1440×825**
of a 1440×900 window, up from 1258×641. Auto varied the internal render size between
1053×603 and 1386×794. In the same Aurum vs NEXUS scenario, active median FPS rose
from **56.8 to 60.0** and the 10th percentile from **47.8 to 56.8**. The main canvas
averaged **55.4 FPS** including interruptions, up from 49.2. Phone layouts were
checked in a desktop browser. [Method, sample counts and limits](PITCH_FACTS.md).

**Live play on devnet**

```mermaid
flowchart LR
    subgraph Browser
        UI[React app<br/>Vite]
        SK[(Session key<br/>localStorage)]
    end
    Phantom[[Phantom]]

    subgraph Base["Solana devnet (base layer)"]
        PRG[candle_clash program]
        PB[Player PDA]
        AB[Arena PDA]
        TOK[SessionTokenV2]
        DLP[Delegation Program]
    end

    subgraph ER["MagicBlock Ephemeral Rollup (devnet-as)"]
        P[Player]
        A[Arena · 8 duel slots]
        ORA[Pricing Oracle<br/>SOL BTC ETH BONK PEPE]
        VRF[VRF oracle]
        CR[Hydra crank]
    end

    UI -- "entry: player + delegation, session key, faucet + deposit" --> Phantom
    Phantom --> PRG
    PRG --> PB & TOK
    PB -- delegate --> DLP
    DLP -. clone .-> P
    AB -. clone .-> A

    UI -- "open_pack / start_duel_vs_bot<br/>(signed by the session key)" --> P
    SK --- UI
    P -- request --> VRF
    VRF -- callback: cards / bot deck --> P & A
    A -- start prices --> ORA
    A -- creates --> CR
    CR -- "crank_settle_duel at t+60 s" --> A
    ORA -- end prices --> A
    UI -- "poll prices every ~1 s" --> ORA
    TV[(Table vault<br/>cUSDC)]
    PT[(Game account<br/>cUSDC of PDA game,wallet)]
    UI -- "eSPL deposit" --> PT
    PT -- "cash_out (to the wallet only) + eSPL withdraw" --> UI
    P -- "stake, pack (program, PDA signature)" --> TV
    TV -- "payout, sale" --> PT
```

**Accounts**

- `Player` (`[b"player", wallet]`): up to 16 cards, stats, pending pack, active duel slot, and `owed`
  (cUSDC the vault owes after an expired duel).
- `Arena` (`[b"arena"]`): `committed` (2 × stake per pending/running duel, plus all outstanding
  `Player.owed` balances and one pack price per pending pack) and 8 duel
  slots. Each slot keeps a snapshot of both decks, the stake, the start prices, the scores and the
  crank allowed to settle it.
- Player money on the table: the **game account**, the cUSDC token account (ATA) of the
  `[b"game", wallet]` PDA, delegated to the ER through eSPL. Only the program can move it (PDA
  signature): to the vault for packs and stakes, and to the wallet's own token account on cash out.
  Neither the wallet nor the session key has any SPL authority over it.
- Table vault: the token account of the `[b"table_vault"]` PDA, the bot's bankroll plus the stakes in
  play. Only the program can pay out of it (PDA signature); every duel start checks that the vault
  covers the promised payouts and refunds ([how the reserves work](programs/candle-clash/UPGRADE.md), in Spanish).
- Faucet: the token account of the `[b"faucet"]` PDA, and a `FaucetClaim` (`[b"faucet_claim", wallet]`)
  per wallet with its claim count and last claim time.

**Duel lifecycle**

1. `start_duel_vs_bot(picks, stake)` (ER, session key): moves the stake from the player's game
   account to the vault (signed by the game PDA), commits 2 × stake of the vault and requests VRF.
   Status `PENDING_VRF`.
2. `bot_deck_callback` (VRF oracle): builds the bot deck, reads the start prices **now**, and creates
   the Hydra crank. Status `RUNNING`.
3. `crank_settle_duel` (Hydra, authenticated through the instructions sysvar): after 60 s it reads
   the end prices, scores both decks, pays out of the vault (2 × stake on a win, the stake on a tie)
   and logs the end prices. Status `RESOLVED`.
4. Fallbacks: anyone can `settle_duel` within a 10 s grace window. After it the duel is void and the
   stake is refunded, so a crank failure never punishes the player. If the VRF callback never
   arrives, `cancel_pending_duel` refunds after 30 s. A duel nobody settled within 5 minutes can be
   voided by anyone with `expire_duel`, which frees the slot and credits the stake to `owed`
   (`claim_owed` pays it), so a player whose game account left the ER cannot lock a slot.
5. Abnormal prices void the duel and refund the stake, at the start or at the settle. See
   [When the oracle is wrong](#when-the-oracle-is-wrong).

**Instructions**

| Layer | Instructions |
|---|---|
| Base | `init_player`, `delegate_player`, `init_arena`, `delegate_arena`, `claim_faucet` (100 cUSDC, 3 per wallet, 10 min apart) |
| ER | `open_pack`, `open_pack_callback`, `cancel_pack`, `sell_card`, `start_duel_vs_bot`, `bot_deck_callback`, `crank_settle_duel`, `settle_duel`, `cancel_pending_duel`, `expire_duel`, `claim_owed`, `reserve_legacy_refunds`, `cash_out`, `read_prices` |
| Client (eSPL, base) | deposit into the game account (shuttle), open the wallet's own account on the ER (init + delegate its eATA, first cash out only), withdraw (shuttle) |

`open_pack`, `start_duel_vs_bot`, `cancel_pack`, `cancel_pending_duel`, `sell_card`, `claim_owed` and
`cash_out` accept the wallet **or** a session key (`#[session_auth_or]`): a token bound to this
program, the session key and the wallet, with on-chain expiry.

**What the wallet signs for cUSDC play.** Only base-layer transactions, and never an SPL `Approve`, `Revoke` or
`SetAuthority` (Phantom blocks those as a drainer pattern): entry (player + session; faucet + game
account + deposit) and cash out (first time: open its own account on the ER; then the eSPL
withdraw). `node app/scripts/check-wallet-txs.mjs --simulate` builds every one of them with the app's
code, fails on any ER transaction, SPL Token instruction, unknown program, foreign eATA or foreign
deposit/withdraw destination, and simulates them on devnet checking the inner instructions and that
the wallet's token account ends with no delegate. Its self-test feeds it the old approve transaction.
The gated World Boss client uses a separate flow: base registration and direct ER signatures
for event actions. Phantom compatibility for that flow still needs a live test.

**Cash out.** The session key signs `cash_out(amount)` on the ER, which moves cUSDC from the game
account to the ER copy of the wallet's own token account (the program fixes that destination); the
wallet then signs the eSPL withdraw on base. If that withdraw fails, the cUSDC wait on the wallet's
ER copy: the app shows them as "on their way" and the next cash out brings them back.

## When the oracle is wrong

On 17 December 2026 the devnet oracle program was upgraded twice, and for a while the BONK and PEPE
feeds on the ER held raw prices 100× too small, although Pyth had signed the right BONK price. The
second version reached the ER 12 seconds before one of our duels settled. BONK went from a raw `191`
([start](https://explorer.solana.com/tx/3eVZRzNZs5AHZQFKVZBKLc8XBanC8HFVHqKwMmVUgy1v4zUEX5atMV77aW4CD1q17px7U6mSpQcW2aCYax2kYgmi?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F), 14:06:47 UTC) to `19129`
([settle](https://explorer.solana.com/tx/5ERd6rt7vMKMvoy14DDGX6Xhi7fYnJwfcy6rJ29BcGYJ5Coi8CwMi8CzBcBT1saFdjPGsUfhnQgWyj9bQphXXxsg?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F), 14:07:47 UTC), a "+9915 %" move that the program scored.
With consistent prices the same side would have won, so the payout was right, but only by luck.

The program checked the feed's address, owner, id and age, not whether the price made sense. Now it
fails closed (`oracle.rs`):

- **Price bands.** Each asset has a plausible range, roughly a tenth to ten times its price that day.
  A price whose scale shifts by 100× always leaves its band.
- **Move limit.** No asset may move more than 5 % during a duel. The largest 60 s move in our recorded
  ER samples is 0.42 %.
- **Void and refund.** At the settle the stake is paid back directly. At the start the duel never runs:
  the stake is credited to `Player.owed` and the app claims it. A voided duel does not count in the
  record, and the app says why.

All five feeds must pass, even those not in either deck. The cost of failing closed: if an asset really
trades outside its band, every duel is voided until the band is widened with a program upgrade.
The tests replay the incident with its real on-chain prices.

## Deployment (devnet)

| | Address |
|---|---|
| Program | [`3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6`](https://explorer.solana.com/address/3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6?cluster=devnet) |
| IDL (Program Metadata) | [`AVCwQY16RE2hn1s6mtZYRTKyp7ZkzkqHiNE6fgrAo87f`](https://explorer.solana.com/address/AVCwQY16RE2hn1s6mtZYRTKyp7ZkzkqHiNE6fgrAo87f?cluster=devnet) |
| Arena PDA | [`CevjSWqib4ksPMA2kjWcVnsN8dYtKZPU96uDVCoqwk9C`](https://explorer.solana.com/address/CevjSWqib4ksPMA2kjWcVnsN8dYtKZPU96uDVCoqwk9C?cluster=devnet) (delegated; live state on the ER) |
| cUSDC mint | [`7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr`](https://explorer.solana.com/address/7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr?cluster=devnet) (6 decimals, test token, no freeze authority; Metaplex metadata "cUSDC") |
| Table vault | PDA `6ijRR4p3iCLvYCF2pg42h5euYvGXmS7Az4UyHoHWMwi4`, token account [`85qJvDdz…`](https://explorer.solana.com/address/85qJvDdzb9fQYBsp3skWzbAAY1sDzYNmbdnEbbDvKDFS?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F) (10 000 cUSDC on the ER) |
| Faucet | PDA `TfAWnJHaevn8r5wg332m8ndYsc7WaPhU2E246PKph5S`, token account [`8wS4U4cX…`](https://explorer.solana.com/address/8wS4U4cXzZfTzFkUhtHy6pyXeoUGvMbzgv1WPciKUjzc?cluster=devnet) (30 000 cUSDC) |
| Previous version (chips, no longer used by the app) | [`5jyXbPZm6ZMt4uz3zPBCRGPUE1N5h6KNs8bFKU274UNC`](https://explorer.solana.com/address/5jyXbPZm6ZMt4uz3zPBCRGPUE1N5h6KNs8bFKU274UNC?cluster=devnet) |
| … its IDL | [`C6rVgJh31emAec6QekWNZhyvDv5nKzKYyFDEMnXxCPnd`](https://explorer.solana.com/address/C6rVgJh31emAec6QekWNZhyvDv5nKzKYyFDEMnXxCPnd?cluster=devnet) |
| … its Arena PDA | [`Fiz2s7vFdr7dqLxR8NU8gEmxwg9HKx6uCovUGgK3LjUN`](https://explorer.solana.com/address/Fiz2s7vFdr7dqLxR8NU8gEmxwg9HKx6uCovUGgK3LjUN?cluster=devnet) (delegated; live state on the ER) |
| ER endpoint | `https://devnet-as.magicblock.app/` (validator `MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57`) |
| Base RPC | `https://rpc.magicblock.app/devnet` |
| Pricing Oracle feeds (ER) | SOL [`ENYweb…`](https://explorer.solana.com/address/ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F), BTC [`71wtTR…`](https://explorer.solana.com/address/71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F), ETH [`5vaYr1…`](https://explorer.solana.com/address/5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F), BONK [`4WWpu2…`](https://explorer.solana.com/address/4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F), PEPE [`4vNPKf…`](https://explorer.solana.com/address/4vNPKfsD743Qixa993s4woso36m69H3uuqcnj6GMdH7x?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F) |

ER transactions are shown by the explorer with a custom cluster URL (the app's activity panel links
each one). Example settle by the Hydra crank:
[`3rsxmegD…`](https://explorer.solana.com/tx/3rsxmegDueXdFGiMx4XHc7L6MQMkP3mFPVnSMUaRBmNVyBy5vLUqZwQ3uiRLVnv5sMcNAiJ3nm3EaAU39LPwkau2?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F).

## Run it locally

For the frontend, use Node 24 and Yarn 1. Run these commands from the repository root.
Live play and Spectate connect to the deployed devnet program.

```sh
yarn --cwd app install --frozen-lockfile
yarn --cwd app dev                 # http://localhost:5173
```

```sh
# Frontend checks (from the repository root)
node app/scripts/check-arcade.mjs  # offline: tutorial, modes, powers, turn, attacks, MVP, decks, XP and signed PvP
node app/scripts/forge-check.mjs   # GLB skin weights, bind poses, clone independence and all 21 clips
node app/scripts/check-market.mjs  # event timing, fair replay, pair caps, 1,326 historical windows
node app/scripts/check-fight-report.mjs  # verified totals, gaps, counterfactuals, EN/ES
node app/scripts/check-wallet-txs.mjs    # 70 static cUSDC wallet cases
yarn --cwd app build               # type-check and bundle

# Optional asset regeneration (the binaries are checked in)
node app/scripts/forge.mjs         # 3D models; append 1 5 to regenerate just Aurum and NEXUS
node app/scripts/fighters.mjs      # classic 2D fallback

# Only when the oracle capture changes: regenerate app/src/data/arcade.json
node app/scripts/arcade-prices.mjs
```

Optional environment variables for the app: `VITE_BASE_RPC`, `VITE_ER_RPC`, `VITE_ER_VALIDATOR`.
`VITE_COMBAT_3D=off` forces Classic mode at build time. `VITE_WORLD_BOSS_EVENT` is reserved
for the verified public event ID (positive decimal `u64`).
They are public (Vite inlines every `VITE_*` value into the bundle): never put a secret in them.

**Deploy to Vercel:** import the repo, set **Root Directory** to `app` (Vite is detected; `app/vercel.json`
pins install, build and output), no environment variables needed. `yarn build` in `app/` produces the
same `dist/` locally.

The program build requires Rust 1.89, Anchor 1.0.2 and Solana platform-tools v1.56.
Deployment also requires the Agave 4.5.0 CLI (see `scripts/`).

```sh
# Program (from the repository root)
yarn build          # IDL + SBPF v3 .so (scripts/build-sbf.sh)
yarn test           # 52 MagicSVM integration tests (base + ER, VRF, Hydra, session keys, cUSDC, co-op)
cargo test --locked --lib  # 32 native tests
node app/scripts/smoke-world-boss.mjs --check-idl  # offline against the generated IDL
node app/scripts/smoke-world-boss.mjs --preflight  # read-only devnet binary, capacity, authority and rent
```

The following commands are for **financial setup and testing**, separate from the
[World Boss upgrade](docs/world-boss-client.md).

```sh
# Deploy the cUSDC program and set up the Arena, faucet and table vault (asks before sending)
bash scripts/deploy-devnet.sh

# End-to-end on devnet (funds a fresh player from ~/keys/devnet-dev.json): faucet, deposit into
# the game account, pack, duel, sale and cash out
node app/scripts/smoke-devnet.mjs

# cUSDC wallet transactions: base only, no SPL approvals (+ devnet simulation)
node app/scripts/check-wallet-txs.mjs --simulate

# The app's eSPL instruction builders match the official SDK byte for byte
node spikes/cusdc/check-espl.mjs
```

The MagicSVM suite runs the base layer and the ER in-process with the real oracle, VRF, Hydra and
session-keys programs. It covers scoring, payouts and ties, the settle window, void duels and abnormal oracle prices, spoofed
and late VRF callbacks, crank authentication, pack odds and limits, selling cards, session tokens that are
expired, belong to another wallet, or are missing, and the cUSDC rules: stake limits, vault coverage,
the game account (no key can move it with a raw SPL transfer, nobody can spend another player's),
`cash_out` (only to the wallet's own account, only up to the balance, never for another wallet), the
faucet limits and expired duels. The two-player World Boss test uses a controlled clock,
prices and VRF delivery to check Hydra, receipt conservation, ranking, rewards and financial isolation.

## Project layout

```
programs/candle-clash/   Anchor program (lib.rs, duel.rs scoring, oracle.rs feeds, state.rs)
tests-magicsvm-rs/       MagicSVM integration tests
app/                     Vite + React frontend (live play, tutorial, Arcade, profiles)
app/src/three/           rig playback, contact effects, scenery, presentation and WebGL lifecycle
app/public/rigs/         original skinned GLBs, generated by app/scripts/forge.mjs
app/scripts/             Arcade data and checks, devnet smoke test, arena setup, wallet and ranking checks
scripts/                 SBPF v3 build and devnet deploy
analysis/                volatility study and recorded oracle samples
art-src/                 SVG sources of the six characters
```

## Status and roadmap

Working on devnet: onboarding in one step, packs with VRF, duels vs the bot with live prices,
automatic settlement by the crank, the live duel screen, cash out and a leaderboard.

Next:

- Upgrade and verify World Boss on devnet before enabling a public event.
- Commit the Player back to Solana periodically (`commit_player`). While delegated, the
  authoritative state lives on the ER.
- Competitive on-chain PvP with live prices and stakes. The local Arcade supports friendly challenges.
- cUSDC won per player on the leaderboard (needs a counter in the Player account).
- A real stablecoin instead of the test token on mainnet, with the same flow.
- Close exhausted crank accounts to recover their rent.

## Team

- **Jean Luka Terrazo** ([@JeanLuka17](https://github.com/JeanLuka17)): the Solana program (Arena, duels
  vs the bot, oracle scoring, VRF decks and packs, Hydra settlement, session keys), cUSDC with the
  Ephemeral SPL Token and the game-account vault, devnet deployment and smoke tests, the first Vite +
  React frontend (live duel, leaderboard, mobile layout, tutorial, language selector, sounds), the
  oracle anomaly guard, the volatility analysis, and the README, `PROGRESS.md` and `PITCH_FACTS.md`.
- **Steve Ricapa** ([@steve-ricapa](https://github.com/steve-ricapa)): the visual redesign and the vault's
  refund reserves, the Arcade expansion, the 3D combat (Three.js, twelve original skinned GLB models,
  six arenas, cinematics, the 3D lobby and the 2D Classic fallback), market phases, guardian synergies
  and skills, the post-fight report, the World Boss program and client, mobile performance, and the
  3D docs and gameplay captures.

## Credits

- **Visual redesign** (screens, cards, characters, animations and the wallet-free replay) and the
  vault's refund reserves: **Steve Ricapa** ([@steve-ricapa](https://github.com/steve-ricapa)).
- **Character illustrations:** AI-generated SVGs under Steve Ricapa's art direction, with sources in
  [`art-src/`](art-src/) and WebP versions in the app. The AI tool and model are unconfirmed.
- **Backgrounds:** `city.webp`, `arena.webp` and `vault.webp` were added in
  [the visual redesign](https://github.com/JeanLuka17/candle-clash/commit/6762db81073fef188f58ae25b93139e0aa820367).
  The repository contains the WebP files, but no source files or documented creation workflow for them.
- **3D fighters:** the project's [Node.js forge](app/scripts/forge.mjs) generates all 12 skinned
  glTF 2.0 binaries from procedural geometry, materials and skeletons. Three.js loads and renders
  them in the app, with animations defined in [`app/src/three/motion.ts`](app/src/three/motion.ts).
- **Sound effects and particles:** edited from [Kenney](https://kenney.nl)'s CC0 packs
  ([audio](app/public/audio/LICENSE.txt), [particles](app/public/fx/LICENSE.txt)). The original
  MP3 soundtrack is generated with `app/scripts/music.py` and mixed by `app/src/lib/soundtrack.ts`.
- **Fonts:** Exo 2, Oxanium and Space Grotesk, all under the SIL Open Font License 1.1
  ([notices and upstream sources](app/public/licenses/)).
- **UI icons:** [Lucide](https://lucide.dev/) (ISC; includes portions from Feather under MIT).

## License

[MIT](LICENSE). The project started from MagicBlock's
[`binary-prediction`](https://github.com/magicblock-labs/magicblock-examples/tree/main/binary-prediction)
example (MIT, © MagicBlock Pte. Ltd.).
